/** The second service of the companies check. It is a spare. Its answers were recorded on 31 December 2026: tests/fixtures/company-search.json. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import type { Answer, CallRow, SearchRow } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { needOf } from "../src/needs.ts";
import { noCompany } from "../src/page-lines.ts";
import { chosenSaid } from "../src/place-said.ts";
import { choose, Planner, searchScript } from "../src/planner.ts";
import { companiesByName } from "../src/readers.ts";
import { judge } from "../src/verdict.ts";
import { creditsFor, plans, recordedSearch, reply, type Sent, setup } from "./helpers.ts";

const recorded = JSON.parse(readFileSync(new URL("fixtures/company-search.json", import.meta.url), "utf8"));
const NEED = needOf("companies");
const SPARE = NEED.ways[1]!;
const isFirst = (s: Sent) => s.route_id.startsWith("companyenrich:");
const isSpare = (s: Sent) => s.route_id === "exa:post:/search" && s.body.category !== undefined;
const read = (name: string) => companiesByName.read(recorded[name], parseName(name), SPARE);
const calls = (answer: Answer) => answer.ran.filter((r): r is CallRow => r.step === "call" && r.part === "companies");
const failing = (name: string, first: () => unknown = () => reply(401, null), spare: () => unknown = () => reply(200, recorded[name])) =>
  ({ override: (s: Sent) => (isFirst(s) ? first() : isSpare(s) ? spare() : undefined) });
const check = async (name: string, options: Parameters<typeof setup>[0]) => {
  const { checker, sent } = setup(options);
  const answer = await checker.check(parseName(name));
  return { answer, sent, verdict: judge(answer), line: chosenSaid(answer.ran.filter((r) => r.part === "companies")) };
};

test("CS1 the spare is never asked when the usual service answered, also when that answer was none", async () => {
  for (const [name, companies] of [["Zuvaqen", 0], ["Linear", 5]] as const) {
    const { answer, sent } = await check(name, {});
    assert.ok(answer.checks.companies.state === "answered");
    assert.equal(answer.checks.companies.facts.companies.length, companies);
    assert.deepEqual([sent.filter(isFirst).length, sent.filter(isSpare).length], [1, 0], name);
    assert.deepEqual(calls(answer).map((c) => c.service), ["companyenrich"]);
  }
});

test("CS1 it comes last whatever place the router gives it, and also when the usual service was not offered at all", async () => {
  const facts = structuredClone(plans.companies.result);
  facts.services = ["exa", ...facts.services.filter((s: string) => s !== "exa")];
  assert.deepEqual(choose(NEED, facts).routes.map((r) => [r.service, r.way.spare]), [["companyenrich", undefined], ["exa", true]]);
  const without = structuredClone(plans.companies);
  without.result.services = ["exa"];
  without.result.routes = without.result.routes.filter((r: { service: string }) => r.service === "exa");
  const none = structuredClone(plans.companies);
  none.result.services = none.result.services.filter((s: string) => s !== "exa");
  none.result.routes = none.result.routes.filter((r: { service: string }) => r.service !== "exa");
  for (const [plan, pinned] of [[without, ["companyenrich"]], [none, ["exa"]]] as const) {
    const planner = new Planner({ search: async (script: string) => ({ value: (script === searchScript(NEED) ? plan : recordedSearch(script) as typeof plan).result, attempts: [] }) } as never);
    const { plan: made } = await planner.plan("companies");
    assert.deepEqual(made.routes.map((r) => r.service), ["companyenrich", "exa"]);
    assert.deepEqual(made.routes.filter((r) => r.origin === "pinned").map((r) => r.service), pinned);
  }
});

test("CS2 the usual service fails and the spare answers: Alphabet, Tidepool, Spotify and Marrow", async () => {
  const expected = {
    // "Alphabet Inc." is the same name by the rule of the company register. The record "Alphabet" has a deeper page only.
    Alphabet: [["Alphabet Inc.", "abc.xyz"]],
    Tidepool: [["Tidepool", "tidepool.org"], ["TIDEPOOL", "tidepool.kr"]],
    Spotify: [["Spotify", "lifeatspotify.com"]],
    Marrow: [["Marrow", "marrow.bio"], ["Marrow", "onmarrow.com"], ["Marrow", "marrowmn.com"]],
  };
  for (const [name, companies] of Object.entries(expected)) {
    const { answer, verdict, line, sent } = await check(name, failing(name));
    const { companies: result } = answer.checks;
    assert.ok(result.state === "answered", name);
    assert.deepEqual(result.facts.companies.map((c) => [c.name, c.domain]), companies);
    assert.equal(result.service, "exa");
    assert.deepEqual(sent.filter(isSpare).map((s) => s.body), [{ query: name, category: "company", numResults: 10 }]);
    assert.deepEqual(calls(answer).map((c) => [c.service, c.outcome, c.paid]), [["companyenrich", "auth", 1], ["exa", "ok", 1]]);
    assert.ok(!verdict.missing.some((m) => m.check === "companies"), "with the exact name found the check counts as normal");
    assert.deepEqual([verdict.cells.companies.state, verdict.cells.companies.insteadOf], ["clash", "companyenrich"], name);
    assert.match(line, /^Produck's search offered 7 services, we took companyenrich\. Searched .+\. It failed \(the service refused access \(401\)\), so we asked our spare, exa, which the search offered too\.$/);
  }
});

test("CS2 who holds marrow.com by another name is no company of this name", () => {
  assert.ok(!JSON.stringify(read("Marrow")).includes("\"marrow.com\""));
});

test("CS3 without the exact name nothing is held, and the check is read only in part", async () => {
  for (const name of ["Everdell", "Quorvanteliq"]) {
    const { answer, verdict } = await check(name, failing(name));
    assert.ok(answer.checks.companies.state === "answered");
    const { facts } = answer.checks.companies;
    assert.deepEqual(facts.companies, [], name);
    assert.equal(noCompany(facts), "No company with exactly this name found here. The usual service failed, and this one searches by meaning and may miss companies.");
    assert.ok(verdict.missing.some((m) => m.check === "companies" && m.why === "the usual service failed, and the one asked in its place may miss some"));
    assert.equal(verdict.cells.companies.state, "unknown");
    assert.notEqual(verdict.label, "No exact match found");
    assert.doesNotMatch(JSON.stringify([verdict.line, verdict.rest]), /All 6 checks/);
  }
  const cache = new AnswerCache();
  const { sent } = await check("Everdell", { ...failing("Everdell"), cache });
  const again = await check("Everdell", { cache });
  assert.deepEqual([sent.filter(isFirst).length, again.sent.filter(isFirst).length, again.sent.filter(isSpare).length], [1, 1, 0], "it is not kept, so the usual service is asked next time");
});

test("CS4 a page of the search itself, a profile and a deeper page are no website of a company", async () => {
  const company = (name: string, url: string) => ({ title: name, url, entities: [{ type: "company", properties: { name } }] });
  const one = (...results: object[]) => companiesByName.read({ results }, parseName("Zuvaqen"), SPARE);
  for (const url of ["https://exa.ai/library/organization/x", "https://exa.ai/", "https://www.exa.ai/", "https://linkedin.com/company/zuvaqen", "https://zuvaqen.com/investor", "https://careers.zuvaqen.com/", "https://zuvaqen.com/?id=1"]) {
    assert.deepEqual(one(company("Zuvaqen", url)).companies, [{ name: "Zuvaqen", domain: "", url: "" }], url);
  }
  assert.deepEqual(one(company("Zuvaqen", "https://linkedin.com/company/z"), company("Zuvaqen GmbH", "https://www.zuvaqen.de/"), company("ZUVAQEN", "https://zuvaqen.de/")).companies.map((c) => c.domain), ["zuvaqen.de"], "one company is one entry");
  for (const name of ["Spotify", "Tidepool", "Alphabet", "Marrow", "Everdell", "Quorvanteliq"]) assert.doesNotMatch(JSON.stringify(read(name)), /exa\.ai|linkedin/, name);

  // Without a website the name is still held, and no address is made up for it.
  const { answer, verdict } = await check("Zuvaqen", failing("", undefined, () => reply(200, { results: [company("Zuvaqen", "https://linkedin.com/company/zuvaqen")] })));
  const reason = verdict.reasons.find((r) => r.check === "companies")!;
  assert.deepEqual([reason.level, reason.text, reason.source], ["clash", "There is a company called Zuvaqen. We picked out no website of its own from the source", ""]);
  assert.doesNotMatch(JSON.stringify([verdict, answer.checks.companies]), /linkedin/);
  assert.ok(!verdict.missing.some((m) => m.check === "companies"));
});

test("CS4 a name that is only spelled nearly so is said as that, and is no holder", () => {
  const facts = companiesByName.read({ results: [{ title: "x", url: "https://caliber.com/", entities: [{ type: "company", properties: { name: "Caliber" } }] }] }, parseName("Calibre"), SPARE);
  assert.deepEqual([facts.companies, facts.similar], [[], ["Caliber"]]);
  assert.match(readFileSync(new URL("../web/app.ts", import.meta.url), "utf8"), /Similar spelling, not this name: \$\{facts\.similar\.join/);
});

test("CS5 a refusal and an answer of another shape are failures of the spare, and never read as none", async () => {
  const plain = { results: [{ title: "Zuvaqen", url: "https://zuvaqen.com/" }] };
  for (const [what, spare, outcome] of [["refused", () => reply(403, null), "auth"], ["the category is gone", () => reply(400, null), "bad_request"], ["no company in it", () => reply(200, plain), "unreadable"], ["nothing at all", () => reply(200, { results: [] }), "unreadable"], ["another shape", () => reply(200, { data: [] }), "unreadable"]] as const) {
    const { answer, verdict } = await check("Zuvaqen", failing("", undefined, spare));
    assert.deepEqual(calls(answer).slice(0, 2).map((c) => [c.service, c.outcome]), [["companyenrich", "auth"], ["exa", outcome]], what);
    assert.equal(answer.checks.companies.state, "failed", what);
    assert.ok(verdict.missing.some((m) => m.check === "companies"), what);
  }
});

test("CS6 the second call is counted before it is made, and its failure is held like any other", async () => {
  const left = async (options: ReturnType<typeof failing>) => {
    const credits = creditsFor(60);
    const { sent } = await check("Zuvaqen", { ...options, credits });
    const paid = sent.filter((s) => /^(?:exa|tavily|firecrawl|companyenrich):/.test(s.route_id)).length;
    assert.equal(60 - (await credits.left()).left, paid);
    return paid;
  };
  const usual = await left({ override: () => undefined });
  // The spare, and as it knows no company of this name the question to the web.
  assert.equal(await left(failing("Tidepool")), usual + 2);
  // Nothing may be paid for any more after the first call: the spare is not sent, and the check says why the first failed.
  const { answer, sent } = await check("Zuvaqen", { ...failing("Tidepool"), credits: creditsFor(1), cache: new AnswerCache() });
  assert.ok(sent.filter(isSpare).length + sent.filter(isFirst).length <= 1);
  assert.equal(answer.checks.companies.state, "failed");
});

test("CS6 when the usual service only had to wait, or no time is left, the spare is not asked", async () => {
  const { CallError } = await import("../src/reliability.ts");
  let n = 0;
  const begin = async () => { if (n++ < 9) throw new CallError("busy", "too many checks were running at once"); return { end: async () => {} }; };
  const { answer, sent } = await check("Zuvaqen", { credits: { begin } as never });
  assert.equal(sent.filter(isSpare).length, 0);
  assert.ok(answer.checks.companies.state === "failed" && answer.checks.companies.waited);
  const { RouterClient } = await import("../src/router.ts");
  let asked = 0;
  const router = new RouterClient({ tools: { run: async () => { asked++; return reply(200, recorded.Tidepool); } } });
  const late = router.call({ service: "exa", routeId: "exa:post:/search", paid: true, timeoutMs: SPARE.timeoutMs!, until: performance.now() + 5400 });
  await assert.rejects(late, (e: InstanceType<typeof CallError>) => e.unsent);
  assert.equal(asked, 0);
});

test("CS7 the line claims no choice between the two, and says when the spare is only written down by us", () => {
  const row = (over: object): SearchRow => ({ step: "search", part: "companies", source: "live", searchedAt: "", asked: [], servicesFound: ["companyenrich", "gleif"], passedOver: [], pinnedBecause: null, ms: 1, attempts: [],
    picked: [{ service: "companyenrich", routeId: "a", why: "", detail: "" }, { service: "exa", routeId: "b", why: "", detail: "", spare: true, ...over }] });
  const call = (service: string, outcome: CallRow["outcome"] = "ok"): CallRow => ({ step: "call", part: "companies", source: "live", service, routeId: "", outcome, status: null, ms: 1, attempts: [], paid: 1, note: "it broke" });
  assert.equal(chosenSaid([row({ pinned: true }), call("companyenrich")]), "Produck's search offered 2 services, only companyenrich fits. Searched during this check.");
  assert.equal(chosenSaid([row({}), call("companyenrich")]), "Produck's search offered 2 services, we took companyenrich. exa, offered too, is only our spare for when that fails. Searched during this check.");
  assert.match(chosenSaid([row({ pinned: true }), call("companyenrich", "auth"), call("exa")]), /so we asked our spare, exa, which is written in our code\.$/);
  for (const over of [{}, { pinned: true }]) assert.doesNotMatch(chosenSaid([row(over), call("companyenrich")]), /first one|chose|next/);
});

/** A web search about companies of this name finds a page with exactly this name. Made up. */
const onWeb = (name: string) => (s: Sent) => (/company official website$/.test(s.body?.query ?? "") ? reply(200, { results: [{ title: name, url: `https://${name.toLowerCase()}.example/` }] }) : undefined);
const near = (name: string) => ({ results: [{ title: `${name} Fitness`, url: "https://fitness.example/", entities: [{ type: "company", properties: { name: `${name} Fitness` } }] }] });
const withWeb = (name: string, spare: () => unknown = () => reply(200, recorded[name] ?? near(name))) => ({ override: (s: Sent) => failing(name, undefined, spare).override(s) ?? onWeb(name)(s) });
const asksWeb = (sent: Sent[]) => sent.filter((s) => /company official website$/.test(s.body?.query ?? ""));

test("CS8 the spare finds nothing exact: the web is asked as after a failure, its page is shown, and the check stays in part", async () => {
  const { answer, sent, verdict, line } = await check("Everdell", withWeb("Everdell"));
  assert.deepEqual(asksWeb(sent).map((s) => s.route_id), ["tavily:post:/search"], "once, and not the service that has just answered in part");
  const again = answer.followUps.again!.companies!;
  assert.ok(again.state === "answered" && again.page?.url === "https://everdell.example/");
  assert.ok(verdict.uses.some((u) => u.url === "https://everdell.example/"));
  const gap = verdict.missing.find((m) => m.check === "companies")!;
  assert.match(`${gap.why} ${gap.then}`, /may miss some So we asked a new question, "Everdell" company official website: tavily found "Everdell", which does not replace this check/);
  assert.equal(answer.checks.companies.state, "answered");
  assert.match(line, /Asked anew, the search gave tavily\. Its answer does not replace this check\.$/);
});

test("CS8 with the exact name the web is not asked, and when both fail it is asked once as before", async () => {
  for (const name of ["Tidepool", "Alphabet"]) {
    const { answer, sent } = await check(name, withWeb(name));
    assert.deepEqual([asksWeb(sent).length, answer.followUps.again], [0, undefined], name);
  }
  const { answer, sent } = await check("Everdell", withWeb("Everdell", () => reply(500, null)));
  assert.equal(asksWeb(sent).length, 1);
  assert.equal(answer.checks.companies.state, "failed");
  assert.ok(answer.followUps.again!.companies!.state === "answered");
});

test("CS8 the question about the web goes through the same count: at the limit it is not asked, and that is said", async () => {
  const cache = new AnswerCache();
  const all = setup({ ...withWeb("Everdell"), credits: creditsFor(60) });
  await all.checker.check(parseName("Everdell"));
  const paid = all.sent.filter((s) => /^(?:exa|tavily|firecrawl|companyenrich):/.test(s.route_id));
  const before = paid.findIndex((s) => asksWeb([s]).length > 0);
  assert.equal(before, paid.length - 1, "it is the last paid call here");
  const { answer, sent, verdict } = await check("Everdell", { ...withWeb("Everdell"), credits: creditsFor(before), cache });
  assert.equal(asksWeb(sent).length, 0);
  const again = answer.followUps.again!.companies!;
  assert.ok(again.state === "failed" && /used up/.test(again.why), JSON.stringify(again));
  assert.match(verdict.missing.find((m) => m.check === "companies")!.then!, /used up/);
});

test("CS9 beside the code of step-7d the visitor never sees less when the usual service refuses", async () => {
  const { about: _, ...before } = JSON.parse(readFileSync(new URL("fixtures/before-spare.json", import.meta.url), "utf8")) as { about: string } & Record<string, { advice: string; missing: string[]; companies: string[] }>;
  assert.deepEqual(Object.keys(before), ["Everdell", "Basecamp", "Tidepool", "Alphabet", "Marrow", "Spotify"]);
  for (const [name, then] of Object.entries(before)) {
    const { answer, verdict } = await check(name, withWeb(name));
    assert.equal(verdict.advice, then.advice, name);
    assert.ok(verdict.missing.every((m) => then.missing.includes(m.check)), `${name}: nothing more is missing`);
    const shown = [...verdict.reasons.map((r) => `${r.text} | ${r.source}`), ...verdict.uses.map((u) => `${u.title} | ${u.url}`)];
    const { companies } = answer.checks;
    // The page that was found is still there, or there is a company of exactly this name in its place.
    assert.ok(then.companies.every((line) => shown.includes(line)) || (companies.state === "answered" && companies.facts.companies.length > 0), name);
  }
});

test("CS11 a usual service that had asked us to wait has not failed: it was not asked, and that is said", async () => {
  const tooMany = () => reply(429, null);
  const { checker, sent } = setup({ override: (s: Sent) => (isFirst(s) ? tooMany() : isSpare(s) ? reply(200, recorded.Everdell) : undefined) });
  const whyOf = async (name: string) => {
    const before = sent.filter(isFirst).length;
    const answer = await checker.check(parseName(name));
    const { companies } = answer.checks;
    assert.ok(companies.state === "answered", name);
    return { asked: sent.filter(isFirst).length - before, tile: noCompany(companies.facts), gap: judge(answer).missing.find((m) => m.check === "companies")!.why, line: chosenSaid(answer.ran.filter((r) => r.part === "companies")) };
  };
  const failed = await whyOf("Zuvaqen");
  assert.ok(failed.asked > 0);
  assert.match(failed.tile, /The usual service failed, and this one searches by meaning/);
  assert.match(failed.gap, /^the usual service failed, and the one asked in its place may miss some$/);
  const waits = await whyOf("Quorvanteliq");
  assert.equal(waits.asked, 0);
  assert.equal(waits.tile, "No company with exactly this name found here. The usual service had asked us to wait, so it was not asked, and this one searches by meaning and may miss companies.");
  assert.equal(waits.gap, "the usual service had asked us to wait, so it was not asked, and the one asked in its place may miss some");
  assert.match(waits.line, /companyenrich had asked us to wait/);
  assert.doesNotMatch(JSON.stringify(waits), /usual service failed/);
});

test("CS12 when the spare names no company at all, the reason still says that the usual service failed", async () => {
  const none = () => reply(200, { results: [{ title: "Marrow, a page", url: "https://a.example/" }] });
  const { answer, verdict } = await check("Marrow", failing("Marrow", undefined, none));
  assert.ok(answer.checks.companies.state === "failed");
  assert.equal(answer.checks.companies.why, "the usual service failed, and the one asked in its place answered, but we picked out no company from the answer, which does not prove that there is none");
  assert.match(verdict.missing.find((m) => m.check === "companies")!.why, /^the usual service failed/);
});
