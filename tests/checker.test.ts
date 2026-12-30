import assert from "node:assert/strict";
import { test } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import type { Answer, CheckId, FactsOf } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { answers, reply, repoBody, setup } from "./helpers.ts";

const LINEAR = parseName("Linear");
const MADE_UP = parseName("Zuvaqen");

function facts<Id extends CheckId>(answer: Answer, id: Id): FactsOf[Id] {
  const result = answer.checks[id];
  assert.equal(result.state, "answered", `${id}: ${result.state === "failed" ? result.why : ""}`);
  return (result as { facts: FactsOf[Id] }).facts;
}

test("K1 recorded answers for a well-known name give holders with evidence links", async () => {
  const answer = await setup().checker.check(LINEAR);
  const domains = facts(answer, "domains").domains;
  assert.equal(domains.find((d) => d.domain === "linear.com")!.state, "held");
  assert.equal(domains.find((d) => d.domain === "linear.in")!.state, "unknown", ".in is never confirmed by this service");
  const legal = facts(answer, "legal");
  assert.deepEqual(legal.entities.map((e) => [e.name, e.active, e.country]), [["LINEAR S.R.L.", true, "IT"]]);
  assert.match(legal.entities[0]!.url, /^https:\/\/search\.gleif\.org\/#\/record\/\w{20}$/);
  assert.deepEqual([legal.read, legal.total], [50, 70]);
  const entry = facts(answer, "encyclopedia").entry!;
  assert.deepEqual([entry.title, entry.kind, entry.exact], ["Linearity", "word", false]);
  const companies = facts(answer, "companies").companies;
  assert.deepEqual(companies.map((c) => c.domain), ["linear.app", "lineardesign.com", "linearstatus.com", "linear.finance", "linear.health"]);
  const code = facts(answer, "code");
  assert.deepEqual(code.repos.map((r) => r.path), ["linear/linear", "linear/linear-release", "linear/linear-node-sdk"]);
  const web = facts(answer, "web");
  assert.equal(web.site?.url, "https://linear.app/");
  assert.equal(web.entry?.title, "Linear (company)");
});

test("K2 K3 a made-up name: real nothing-found answers, and near names are never counted", async () => {
  const answer = await setup().checker.check(MADE_UP);
  assert.equal(facts(answer, "encyclopedia").entry, null);
  assert.deepEqual(facts(answer, "legal").entities, []);
  assert.deepEqual(facts(answer, "companies").companies, []);
  assert.deepEqual(facts(answer, "code"), { repos: [], account: null, nearNames: 10 });
  assert.deepEqual(facts(answer, "web"), { site: null, entry: null, mentions: [], nearNames: 10 });
  const com = facts(answer, "domains").domains[0]!;
  assert.deepEqual([com.state, com.price, com.years], ["free", 11.9, 1]);
  assert.equal(answer.followUps.repo, null);
  assert.equal(answer.followUps.variants, null, ".com is free, so no variants are priced");
});

test("K2 an empty or strangely shaped answer is a failure, never nothing found", async () => {
  for (const id of ["domains", "legal", "encyclopedia", "companies", "code", "web"] as const) {
    const prefix = { domains: "vercel", legal: "gleif", encyclopedia: "wikipedia", companies: "companyenrich", code: "exa", web: "" }[id];
    for (const body of [null, {}, { unexpected: [] }]) {
      const { checker } = setup({ override: (s) => (s.route_id.startsWith(prefix) ? reply(200, body) : undefined) });
      const answer = await checker.check(LINEAR);
      assert.equal(answer.checks[id].state, "failed", `${id} ${JSON.stringify(body)}`);
    }
  }
});

test("K4 one failing service leaves the others intact and says why", async () => {
  for (const mode of ["500", "429", "empty", "closed"]) {
    const answer = await setup({ fail: `gleif:${mode}` }).checker.check(LINEAR);
    const { legal, ...others } = answer.checks;
    assert.equal(legal.state, "failed");
    assert.ok(legal.state === "failed" && legal.why.length > 10);
    assert.ok(Object.values(others).every((c) => c.state === "answered"));
  }
});

test("K5 web mentions move to the second service when the first fails", async () => {
  const answer = await setup({ fail: "exa:500" }).checker.check(LINEAR);
  assert.equal(answer.checks.code.state, "failed");
  assert.equal(answer.checks.web.state, "answered");
  assert.equal(answer.checks.web.service, "tavily");
  assert.ok(facts(answer, "web").mentions.length > 0);
  const rows = answer.ran.filter((r) => r.need === "web" && r.step === "call");
  assert.deepEqual(rows.map((r) => [r.service, r.outcome, r.tries]), [["exa", "server_error", 3], ["tavily", "ok", 1]]);
});

test("K6 GitHub's rate limit gives a plain note and never fails the check", async () => {
  const answer = await setup().checker.check(LINEAR); // the recorded answer is that 403
  assert.deepEqual(answer.followUps.repo, { state: "failed", path: "linear/linear", why: "details not available right now" });
  assert.equal(answer.checks.code.state, "answered");
  assert.equal(answer.ran.find((r) => r.need === "repo" && r.step === "call")!.tries, 1);
});

test("the top repository's details say whether it is alive", async () => {
  const cases = [
    [{}, "alive"], [{ archived: true }, "abandoned"],
    [{ pushed_at: "2025-06-01T00:00:00Z" }, "quiet"], [{ pushed_at: "2023-01-01T00:00:00Z" }, "abandoned"],
  ] as const;
  for (const [over, life] of cases) {
    const { checker } = setup({ override: (s) => (s.route_id.startsWith("github") ? reply(200, repoBody(over)) : undefined) });
    const repo = (await checker.check(LINEAR)).followUps.repo;
    assert.ok(repo?.state === "answered");
    assert.deepEqual([repo.stars, repo.life], [1500, life]);
  }
});

test("K7 a taken .com gives the 3 cheapest free variants, priced in one call", async () => {
  const price = (domain: string, n: number) => ({ domain, available: true, years: 1, price: n, renewalPrice: n, premium: false });
  const { checker, sent } = setup({ override: (s) => (s.body?.domains?.[0] === "getlinear.com"
    ? reply(200, { results: [price("getlinear.com", 30), price("trylinear.com", 11), price("linearhq.com", 20), price("linearapp.com", 12)] }) : undefined) });
  const { variants } = (await checker.check(LINEAR)).followUps;
  assert.ok(variants?.state === "answered");
  assert.deepEqual(variants.free.map((v) => v.domain), ["trylinear.com", "linearapp.com", "linearhq.com"]);
  assert.equal(sent.filter((s) => s.body?.domains?.[0] === "getlinear.com").length, 1);
});

test("K7 no free variant is said plainly, and a failure is not", async () => {
  const none = (await setup().checker.check(LINEAR)).followUps.variants; // recorded: none free
  assert.deepEqual(none, { state: "answered", tried: ["getlinear.com", "trylinear.com", "linearhq.com", "linearapp.com"], free: [] });
  const broken = setup({ override: (s) => (s.body?.domains?.[0] === "getlinear.com" ? reply(500, null) : undefined) });
  assert.equal((await broken.checker.check(LINEAR)).followUps.variants?.state, "failed");
});

test("K8 good answers are cached, failures are not", async () => {
  let broken = true;
  const { checker, sent } = setup({ override: (s) => (broken && s.route_id.startsWith("gleif") ? reply(400, null) : undefined) });
  await checker.check(LINEAR);
  broken = false;
  const before = sent.length;
  const second = await checker.check(LINEAR);
  // Only the two failures are asked again: the legal register and GitHub.
  assert.deepEqual(sent.slice(before).map((s) => s.route_id.split(":")[0]).sort(), ["github", "gleif"]);
  assert.equal(second.checks.web.cached, true);
  assert.equal(second.checks.legal.state, "answered");
});

test("R9 a saved answer does not hide a failure that is switched on", async () => {
  const cache = new AnswerCache();
  await setup({ cache }).checker.check(LINEAR);
  const answer = await setup({ cache, fail: "gleif:500" }).checker.check(LINEAR);
  assert.equal(answer.checks.legal.state, "failed");
  assert.equal(answer.checks.encyclopedia.cached, true);
});

test("results arrive one by one, and the end carries everything", async () => {
  const seen: string[] = [];
  const answer = await setup().checker.check(LINEAR, (e) => seen.push(e.type === "check" ? e.result.id : e.type));
  assert.deepEqual(seen.filter((s) => s in answer.checks).sort(), ["code", "companies", "domains", "encyclopedia", "legal", "web"]);
  assert.ok(seen.includes("repo") && seen.includes("variants") && seen.includes("ran"));
});

test("a name without Latin letters skips domains and companies, and says so", async () => {
  const { checker, sent } = setup({ override: () => answers.zuvaqen.web });
  const answer = await checker.check(parseName("名前"));
  assert.equal(answer.checks.domains.state, "failed");
  assert.equal(answer.checks.companies.state, "failed");
  assert.ok(!sent.some((s) => s.route_id.startsWith("vercel")));
});

test("links from services are only kept when they are web links", async () => {
  const { checker } = setup({ override: (s) => (s.route_id.startsWith("exa")
    ? reply(200, { results: [{ title: "Linear", url: "javascript:alert(1)" }, { title: "Linear", url: "https://ok.example/linear" }] }) : undefined) });
  const web = facts(await checker.check(LINEAR), "web");
  assert.deepEqual(web.mentions.map((m) => m.url), ["https://ok.example/linear"]);
});
