import assert from "node:assert/strict";
import { test } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import type { Answer, CallRow, CheckId, FactsOf, Part, SearchRow } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { needOf } from "../src/needs.ts";
import { encyclopediaPage } from "../src/readers.ts";
import { answers, noCodeSearch, reply, repoBody, setup } from "./helpers.ts";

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
  assert.deepEqual([entry.title, entry.kind, entry.exact], ["Linearity", "unknown", false]);
  const companies = facts(answer, "companies").companies;
  assert.deepEqual(companies.map((c) => c.domain), ["linear.app", "lineardesign.com", "linearstatus.com", "linear.finance", "linear.health"]);
  const code = facts(answer, "code");
  assert.deepEqual(code.repos.map((r) => r.path), ["linear/linear", "someone-3/linear"]);
  const web = facts(answer, "web");
  assert.equal(web.site?.url, "https://linear.app/");
  assert.equal(web.entry?.title, "Linear (company)");
});

test("K1 the encyclopedia's own description says whether its main entry is a holder of the name", () => {
  const kind = (description: string) => encyclopediaPage.read(
    { type: "standard", title: "Acme", description, extract: "", content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Acme" } } }, parseName("Acme"), needOf("encyclopedia").ways[0]!).entry!.kind;
  for (const text of ["Swedish audio streaming service", "American messaging app", "German car manufacturer", "Online marketplace"]) {
    assert.equal(kind(text), "organisation", text);
  }
  assert.equal(kind("Chain of coffee shops owned by a company"), "made");
  for (const text of ["Type of online service", "River in Canada", "2010 film"]) assert.equal(kind(text), "word", text);
  for (const text of ["Soft tissue in bones", "Rocky pool on a seashore"]) assert.equal(kind(text), "unknown", text);
});

test("K2 K3 a made-up name: real nothing-found answers, and near names are never counted", async () => {
  const answer = await setup().checker.check(MADE_UP);
  assert.equal(facts(answer, "encyclopedia").entry, null);
  assert.deepEqual(facts(answer, "legal").entities, []);
  assert.deepEqual(facts(answer, "companies").companies, []);
  assert.deepEqual(facts(answer, "code"), { repos: [], account: null, nearNames: 0 }, "the code host's own search has no near names here");
  assert.deepEqual(facts(answer, "web"), { site: null, entry: null, mentions: [], nearNames: 10 });
  const com = facts(answer, "domains").domains[0]!;
  assert.deepEqual([com.state, com.price, com.years], ["free", 11.9, 1]);
  assert.equal(answer.followUps.repo, null);
  assert.equal(answer.followUps.variants, null, ".com is free, so no variants are priced");
});

test("K2 an empty or strangely shaped answer is a failure, never nothing found", async () => {
  for (const id of ["domains", "legal", "encyclopedia", "companies", "code", "web"] as const) {
    const prefix = { domains: "vercel", legal: "gleif", encyclopedia: "wikipedia", companies: "companyenrich", code: "", web: "" }[id];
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

test("K5 a check moves to the next service the router returned when the first fails, and says so", async () => {
  for (const [id, first, second] of [["web", "tavily", "exa"], ["code", "github", "tavily"]] as const) {
    const answer = await setup({ fail: `${first}:500` }).checker.check(LINEAR);
    assert.equal(answer.checks[id].state, "answered");
    assert.equal(answer.checks[id].service, second);
    assert.deepEqual(calls(answer, id).map((r) => [r.service, r.outcome, r.attempts.length, r.switchedFrom, r.caused]),
      [[first, "server_error", 2, undefined, true], [second, "ok", 1, first, undefined]]);
  }
});

const calls = (answer: Answer, part: Part) => answer.ran.filter((r) => r.step === "call" && r.part === part) as CallRow[];
const searches = (answer: Answer, part: Part) => answer.ran.filter((r) => r.step === "search" && r.part === part) as SearchRow[];

test("D1 the record says which services a live search found, what was picked and why", async () => {
  const answer = await setup({ override: noCodeSearch }).checker.check(LINEAR);
  for (const part of ["domains", "legal", "encyclopedia", "companies", "code", "web", "repo"] as const) {
    const [search] = searches(answer, part);
    assert.equal(search!.source, "live", part);
    assert.equal(search!.attempts.length, 1);
    assert.equal(search!.pinnedBecause, null);
    const known = search!.picked.filter((p) => p.why === "it is written down in our code as the last resort");
    const found = search!.picked.filter((p) => !known.includes(p));
    assert.ok(found.length > 0, part);
    for (const pick of found) {
      assert.ok(search!.servicesFound.includes(pick.service));
      assert.match(pick.why, /^(it belongs to github\.com itself, and )?the router ranked it \d of \d for this goal(, and it is the (first|next) one that we may call and that takes our question)?$/);
      assert.match(pick.detail, /^route \d+ of \d+ from \w+; [\w' ]+; access is (public|instant); takes ./);
    }
  }
  const web = searches(answer, "web")[0]!;
  assert.deepEqual(web.picked.map((p) => p.service), web.servicesFound.filter((s) => ["exa", "tavily"].includes(s)), "the router's order, not ours");
  assert.ok(web.passedOver.some((p) => p.why === "none of its routes answers without an account"));
});

test("D2 a plan or answer that was not made in this run is never shown as live", async () => {
  const { checker } = setup();
  const first = await checker.check(LINEAR);
  assert.deepEqual([searches(first, "variants")[0]!.source, searches(first, "variants")[0]!.attempts], ["kept", []]);
  const second = await checker.check(LINEAR);
  assert.deepEqual(calls(second, "web").map((r) => [r.source, r.attempts.length]), [["saved", 0]]);
  assert.equal(searches(second, "web").length, 0);
});

test("D2 a check that waited for another one says so", async () => {
  const { checker } = setup();
  const [, second] = await Promise.all([checker.check(MADE_UP), checker.check(MADE_UP)]);
  assert.deepEqual(calls(second!, "web").map((r) => [r.source, r.service, r.attempts.length]), [["shared", "tavily", 0]]);
});

test("D3 every try is in the record, with what happened and how long we waited", async () => {
  const answer = await setup({ fail: "gleif:429" }).checker.check(LINEAR);
  const [call] = calls(answer, "legal");
  assert.deepEqual(call!.attempts.map((a) => [a.outcome, a.status, a.waitedMs]), [["rate_limited", 429, 0], ["rate_limited", 429, 1000]]);
});

test("D4 when search fails the record shows its tries and that the route was written down", async () => {
  const answer = await setup({ fail: "search:500" }).checker.check(LINEAR);
  const [search] = searches(answer, "legal");
  assert.match(search!.pinnedBecause!, /search failed/);
  assert.equal(search!.attempts.length, 2);
  assert.deepEqual(search!.servicesFound, []);
  assert.equal(answer.checks.legal.state, "answered");
});

test("K6 GitHub's rate limit gives a plain note and never fails the check", async () => {
  const answer = await setup({ override: noCodeSearch }).checker.check(LINEAR); // the recorded answer is that 403
  assert.deepEqual(answer.followUps.repo, { state: "failed", path: "linear/linear", why: "details not available right now, because github is limiting us (403)" });
  assert.equal(answer.checks.code.state, "answered");
  assert.equal(calls(answer, "repo")[0]!.attempts.length, 1);
});

test("K6 the details that the search itself told are used, and nothing more is asked", async () => {
  const { checker, sent } = setup();
  const answer = await checker.check(LINEAR);
  assert.ok(!sent.some((s) => s.route_id.startsWith("github:get:/repos/")));
  assert.deepEqual(answer.followUps.repo, { state: "answered", path: "linear/linear", url: "https://github.com/linear/linear", stars: 1728, pushedAt: "2026-12-30T03:15:19Z", archived: false, life: "alive" });
});

test("K6 when the code host limits us, its reset time is respected if short, and else another found service is asked", async () => {
  const limited = (inSeconds: number) => ({ result: { status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + inSeconds) }, body: { message: "API rate limit exceeded" }, body_truncated: false, validation_warnings: [] }, error: null });
  const run = async (inSeconds: number) => {
    let asked = 0;
    const { checker } = setup({ override: (s) => (s.route_id === "github:get:/search/repositories" && ++asked === 1 ? limited(inSeconds) : undefined) });
    return calls(await checker.check(LINEAR), "code");
  };
  assert.deepEqual((await run(2)).map((r) => [r.service, r.outcome, r.attempts.length]), [["github", "ok", 2]]);
  const long = await run(1800);
  assert.deepEqual(long.map((r) => [r.service, r.outcome, r.attempts.length, r.switchedFrom]), [["github", "rate_limited", 1, undefined], ["tavily", "ok", 1, "github"]]);
  assert.equal(long[0]!.note, "github is limiting us (403)");
});

test("the top repository's details say whether it is alive", async () => {
  const cases = [
    [{}, "alive"], [{ archived: true }, "abandoned"],
    [{ pushed_at: "2025-06-01T00:00:00Z" }, "quiet"], [{ pushed_at: "2023-01-01T00:00:00Z" }, "abandoned"],
  ] as const;
  for (const [over, life] of cases) {
    const { checker } = setup({ override: (s) => (s.route_id.startsWith("github:get:/repos/") ? reply(200, repoBody(over)) : noCodeSearch(s)) });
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
  assert.deepEqual(sent.slice(before).map((s) => s.route_id.split(":")[0]), ["gleif"], "only the failure is asked again");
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
  const { checker } = setup({ override: (s) => (s.route_id.startsWith("tavily")
    ? reply(200, { results: [{ title: "Linear", url: "javascript:alert(1)" }, { title: "Linear", url: "https://ok.example/linear" }] }) : undefined) });
  const web = facts(await checker.check(LINEAR), "web");
  assert.deepEqual(web.mentions.map((m) => m.url), ["https://ok.example/linear"]);
});
