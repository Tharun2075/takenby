/** Plans of a quiet page: used at once when they are not too old, renewed for the next visitor, and always with their own time. Search answers are recorded or made up. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import { Checker } from "../src/checker.ts";
import { MemoryCounts } from "../src/counts.ts";
import { Credits } from "../src/credits.ts";
import type { Answer, SearchRow } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { needOf } from "../src/needs.ts";
import { searchedSaid } from "../src/page-lines.ts";
import { Planner, searchScript } from "../src/planner.ts";
import { RouterClient } from "../src/router.ts";
import { createApp } from "../src/server.ts";
import { opened, recordedSearch, reply, type Sent, setup } from "./helpers.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const START = Date.parse("2026-12-30T12:00:00Z");
const NAME = parseName("Zuvaqen");
const PAID = /^(exa|tavily|firecrawl|companyenrich):/;
const { answerTo } = setup();
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

/** `search` answers a search, `held` keeps every search waiting until it is let go. */
function quiet(search: (script: string) => unknown = recordedSearch, answer: (sent: Sent) => unknown = answerTo) {
  let now = START;
  const state = { searches: [] as string[], most: 0, running: 0, search, paid: 0, held: null as Promise<void> | null };
  const router = new RouterClient({ policy: { sleep: async () => {} }, tools: { run: async (tool, code) => {
    if (tool === "execute") {
      const call = JSON.parse(code.slice(code.indexOf("(", 12) + 1, -1)) as Sent;
      if (PAID.test(call.route_id)) state.paid++;
      return answer(call);
    }
    state.searches.push(code);
    state.most = Math.max(state.most, ++state.running);
    if (state.held) await state.held;
    state.running--;
    return state.search(code);
  } } });
  const planner = new Planner(router, () => now);
  const hold = () => {
    let letGo = () => {};
    state.held = new Promise<void>((resolve) => { letGo = () => { state.held = null; resolve(); }; });
    return letGo;
  };
  /** Each check is that of a new visitor: nothing is saved. */
  const check = (places: string[] = []) => new Checker({ router, planner, cache: new AnswerCache(), spacingMs: 0, now: () => now }).check(NAME, undefined, places);
  return { state, planner, hold, check, pass: (ms: number) => { now += ms; } };
}
const searchRows = (a: Answer) => a.ran.filter((r): r is SearchRow => r.step === "search");
const broken = () => ({ result: null, error: { status: 500 } });

test("S15 after 11 quiet minutes a visitor is answered without waiting for a search, and the plan names its own time", async () => {
  const q = quiet();
  const first = await q.check();
  assert.ok(searchRows(first).every((r) => !r.old && r.searchedAt === new Date(START).toISOString()));
  const before = q.state.searches.length;
  q.pass(11 * MINUTE);
  const letGo = q.hold(); // no search ends from here on
  const answer = await q.check();
  assert.ok(Object.values(answer.checks).every((c) => c.state === "answered"));
  const rows = searchRows(answer).filter((r) => ["domains", "legal", "encyclopedia", "companies", "code", "web"].includes(r.part));
  assert.equal(rows.length, 6);
  for (const row of rows) assert.deepEqual([row.source, row.old, row.searchedAt, row.attempts, row.ms], ["kept", true, new Date(START).toISOString(), [], 0], row.part);
  letGo();
  await settle();
  assert.equal(q.state.searches.length, before + new Set(searchRows(answer).map((r) => r.part)).size, "each was looked for once more in the background");
  assert.ok(q.state.most <= 6, "the first check asked six side by side");

  // The next visitor gets the new ones, with their time.
  const next = searchRows(await q.check());
  assert.deepEqual(next.filter((r) => r.anew).map((r) => [r.source, r.anew!.came]), [["live", "used"]], "but for the one search that every check makes");
  for (const row of next.filter((r) => !r.anew)) assert.deepEqual([row.source, row.old, row.searchedAt], ["kept", undefined, new Date(START + 11 * MINUTE).toISOString()], row.part);
});

test("S15 a plan of 5 hours 59 minutes is still used, and after 7 hours it is searched again before it is used", async () => {
  for (const [age, old] of [[6 * HOUR - MINUTE, true], [6 * HOUR, false], [7 * HOUR, false]] as const) {
    const q = quiet();
    await q.planner.plan("web");
    q.pass(age);
    const letGo = q.hold();
    const plan = q.planner.plan("web");
    const waited = await Promise.race([plan.then(() => false), settle().then(() => true)]);
    assert.equal(waited, !old, String(age));
    letGo();
    const { reused, old: isOld, plan: { searchedAt } } = await plan;
    assert.deepEqual([reused, isOld, searchedAt], [old, old, new Date(old ? START : START + age).toISOString()]);
    await settle();
    assert.equal(q.state.searches.length, 2);
  }
});

test("S16 two visitors at once cause one search in the background, and so do twenty; few run side by side", async () => {
  const q = quiet();
  await q.check(["producthunt.com"]);
  const asked = [...q.state.searches];
  q.pass(11 * MINUTE);
  q.state.most = 0;
  const letGo = q.hold();
  await Promise.all(Array.from({ length: 2 }, () => q.check(["producthunt.com"])));
  await Promise.all(Array.from({ length: 18 }, () => q.planner.plan("web")));
  letGo();
  await settle();
  const again = q.state.searches.slice(asked.length);
  assert.equal(again.length, new Set(again).size, "no question is searched twice");
  assert.deepEqual([...again].sort(), [...asked].sort());
  assert.ok(q.state.most <= 3, `two in the background and the one that is waited for, not ${q.state.most}`);
});

test("S17 a search that fails in the background leaves the old plan in use, and is not repeated for 10 minutes", async () => {
  const useless = () => ({ result: { services: ["nobody"], closed: ["nobody"], routes: [] }, error: null });
  for (const bad of [broken, () => ({ result: { odd: true }, error: null }), useless]) {
    const q = quiet();
    const { plan } = await q.planner.plan("web");
    q.pass(11 * MINUTE);
    q.state.search = bad;
    await q.planner.plan("web");
    await settle();
    const tried = q.state.searches.length;
    assert.ok(tried > 1);
    for (let i = 0; i < 50; i++) {
      q.pass(10_000); // more than 8 minutes of visitors
      const now = await q.planner.plan("web");
      assert.deepEqual([now.old, now.plan.searchedAt, now.plan.routes, now.plan.pinnedBecause], [true, plan.searchedAt, plan.routes, undefined]);
    }
    await settle();
    assert.equal(q.state.searches.length, tried, "no storm");
    q.pass(3 * MINUTE);
    q.state.search = recordedSearch;
    await q.planner.plan("web");
    await settle();
    assert.equal(q.state.searches.length, tried + 1);
    assert.equal((await q.planner.plan("web")).old, false);
  }
});

test("S18 a failed search, a route that failed and one that was refused keep the rule of 10 minutes", async () => {
  // The search itself failed: forgotten after 30 seconds, as before.
  const failed = quiet(broken);
  assert.ok((await failed.planner.plan("web")).plan.pinnedBecause);
  failed.pass(31_000);
  failed.state.search = recordedSearch;
  const now = await failed.planner.plan("web");
  assert.deepEqual([now.reused, now.old, now.plan.pinnedBecause], [false, false, undefined]);

  for (const status of [401, 403, 429, 500]) {
    const q = quiet(recordedSearch, (s) => (s.route_id.startsWith("tavily") ? reply(status, null) : answerTo(s)));
    await q.check();
    q.pass(9 * MINUTE);
    assert.equal((await q.planner.plan("web")).reused, true);
    q.pass(2 * MINUTE);
    assert.deepEqual([(await q.planner.plan("web")).reused, (await q.planner.plan("legal")).old], [false, true], `${status}: only the plan with that route is made again first`);
  }
});

test("S19 a request uses the plan it was priced with, also when a newer search ends meanwhile", async () => {
  const q = quiet();
  await q.planner.plan("web");
  q.pass(11 * MINUTE);
  const mine = q.planner.forOne();
  const priced = await mine.plan("web");
  // The newer search finds the same routes in another order.
  q.state.search = (script) => {
    const found = structuredClone(recordedSearch(script)) as { result: { services: string[] } };
    found.result.services.reverse();
    return found;
  };
  await settle();
  const later = quietly((await q.planner.plan("web")).plan);
  const used = await mine.plan("web");
  assert.deepEqual([used.plan, used.reused, used.old], [priced.plan, true, true]);
  assert.equal(quietly(used.plan).searchedAt, new Date(START).toISOString());
  assert.equal(later.searchedAt, new Date(START + 11 * MINUTE).toISOString());
});
const quietly = ({ searchedAt, services }: { searchedAt: string; services: string[] }) => ({ searchedAt, services });

test("S19 when one of two searches behind a plan must be waited for, both are made in this run", async () => {
  const q = quiet();
  await q.planner.plan("places", "producthunt.com");
  q.pass(11 * MINUTE);
  const other = await q.planner.plan("places", "etsy.com");
  assert.deepEqual([other.reused, other.old, other.plan.searchedAt], [false, false, new Date(START + 11 * MINUTE).toISOString()]);
  assert.equal(q.state.searches.length, 4, "the general search was made again beside that of the website");
});

test("S18 a route that fails while a newer search is under way stays in doubt when that search ends", async () => {
  for (const status of [401, 500]) {
    let down = false;
    const q = quiet(recordedSearch, (s) => (down && s.route_id.startsWith("tavily") ? reply(status, null) : answerTo(s)));
    await q.check();
    q.pass(11 * MINUTE);
    const letGo = q.hold();
    down = true;
    await q.check(); // uses the old plan while the search for a newer one runs
    letGo();
    await settle();
    assert.equal((await q.planner.plan("web")).old, false, "the newer one is there");
    q.pass(11 * MINUTE);
    const [web, legal] = [await q.planner.plan("web"), await q.planner.plan("legal")];
    assert.deepEqual([web.reused, web.old, legal.reused, legal.old], [false, false, true, true], `${status}: searched again before it is used`);
  }
});

test("S18 a doubt from before a search is gone when that search has found routes", async () => {
  const q = quiet();
  const { keys } = await q.planner.plan("web");
  q.planner.failed(keys);
  q.pass(11 * MINUTE);
  assert.equal((await q.planner.plan("web")).reused, false);
  q.pass(11 * MINUTE);
  assert.equal((await q.planner.plan("web")).old, true);
});

test("S19 a plan that rests on two searches gives each its own time", async () => {
  const at = (ms: number) => new Date(START + ms).toISOString();
  const site = "etsy.com";
  const words = needOf("places", site).shared!.words;
  const q = quiet();
  assert.equal((await q.planner.plan("places", site)).beside, undefined, "made together: one time for both");
  q.pass(5 * HOUR);
  const other = await q.planner.plan("places", "producthunt.com"); // looks for the shared one again in the background
  await settle();
  q.pass(MINUTE);
  const again = await q.planner.plan("places", site);
  assert.deepEqual([again.old, again.plan.searchedAt], [true, at(0)]);
  assert.deepEqual(again.beside, { words, searchedAt: at(5 * HOUR), reused: true, old: false, failed: false });

  // Every route of another website fails, those of the shared search too, and then both searches fail.
  q.planner.failed(other.keys);
  q.pass(11 * MINUTE);
  q.state.search = broken;
  await settle();
  q.planner.failed(other.keys);
  const now = await q.planner.plan("places", site);
  assert.deepEqual([now.reused, now.old, now.beside], [false, false, undefined], "both were searched in this run");
  q.pass(5000);
  const next = await q.planner.plan("places", site);
  assert.deepEqual([next.reused, next.old, next.plan.searchedAt], [true, true, new Date(Date.parse(next.plan.searchedAt)).toISOString()], "never as kept for 10 minutes");
  assert.ok(Date.parse(next.plan.searchedAt) < START + 5 * HOUR + 12 * MINUTE);
  assert.deepEqual([next.beside!.old, next.beside!.failed], [false, true]);
});

test("S19 the page says when each of the two was made, and one sentence when they were made together", async () => {
  const q = quiet();
  const row = async () => searchRows(await q.check(["etsy.com"])).find((r) => r.place === "etsy.com")!;
  const [clock, moment] = [(iso: string) => iso.slice(11, 16), (iso: string) => iso.slice(0, 16)];
  const [own, shared] = [needOf("places", "etsy.com").words, needOf("places", "etsy.com").shared!.words].map((all) => all.map((w) => `“${w}”`).join(" and "));
  assert.deepEqual(searchedSaid(await row(), clock, moment), [`Asked the router's search in this run for ${own} and ${shared}`]);
  q.pass(5 * HOUR);
  await q.check(["producthunt.com"]);
  await settle();
  q.pass(MINUTE);
  assert.deepEqual(searchedSaid(await row(), clock, moment), [
    `Asked the router's search on 2026-12-30T12:00 (used for at most 6 hours) for ${own}`, `Asked the router's search at 17:00 (kept for 10 minutes) for ${shared}`,
  ]);
  const failed = { asked: ["x"], source: "kept" as const, searchedAt: "2026-12-30T17:00:00Z", failed: true as const };
  assert.equal(searchedSaid({ source: "live", searchedAt: "", asked: ["a"], beside: failed }, clock, moment)[1], "Asked the router's search at 17:00 for “x”, without an answer");
});

/** A server whose plans are not there yet. `slow` tells how long the router's search takes for a question. */
async function cold(slow: (script: string) => Promise<void>, checkMs = 20_000, answer: (sent: Sent) => unknown = answerTo) {
  const credits = new Credits(opened(new MemoryCounts()), { daily: 100, event: 100 });
  const log: string[] = [];
  const router = new RouterClient({ credits, tools: { run: async (tool, code) => {
    if (tool === "search") {
      await slow(code);
      return recordedSearch(code);
    }
    const call = JSON.parse(code.slice(code.indexOf("(", 12) + 1, -1)) as Sent;
    const counted = 100 - (await credits.left()).left;
    log.push(call.route_id);
    if (PAID.test(call.route_id)) assert.ok(counted >= log.filter((r) => PAID.test(r)).length, "each paid call is counted before it is made");
    return answer(call);
  } } });
  const checker = new Checker({ router, planner: new Planner(router), cache: new AnswerCache(), spacingMs: 0, checkMs });
  const server = createApp({ checker, credits, visitorCredits: 100 });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  open.push(server);
  /** Each line with the time at which it came. */
  const lines = async (path: string) => {
    const started = performance.now();
    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { headers: { accept: "application/x-ndjson" } });
    const all: { at: number; line: any }[] = [];
    let rest = "";
    for await (const chunk of response.body!.pipeThrough(new TextDecoderStream())) {
      const parts = (rest + chunk).split("\n");
      rest = parts.pop()!;
      for (const part of parts) all.push({ at: performance.now() - started, line: JSON.parse(part) });
    }
    return all;
  };
  return { lines, log, credits, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}
const open: { close(): void }[] = [];
after(() => open.forEach((s) => s.close()));
const later = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const isFor = (id: "web" | "companies" | "legal", script: string) => script === searchScript(needOf(id));

test("S20 with no plan ready one line says at once what is waited for, and each free check begins when its own plan is there", async () => {
  // Long enough that a busy computer does not blur what comes before the first plan, after it and after the last.
  const [FIRST, LAST] = [500, 2500];
  const c = await cold((script) => later(isFor("web", script) ? LAST : FIRST));
  const lines = await c.lines("/api/check?name=Zuvaqen");
  assert.deepEqual([lines[0]!.line.type, lines[0]!.line.part, lines[0]!.line.service], ["asking", "plans", null]);
  assert.ok(lines[0]!.at < FIRST - 10, `after ${lines[0]!.at} ms`);
  const at = (is: (line: any) => boolean) => lines.find(({ line }) => is(line))!.at;
  const checked = (id: string) => at((l) => l.type === "check" && l.result.id === id);
  for (const id of ["domains", "legal", "encyclopedia", "code"]) assert.ok(checked(id) < LAST - 200, `${id} after ${checked(id)} ms`);
  // The paid ones wait until all is priced. Then the line goes.
  const over = at((l) => l.type === "over" && l.id === lines[0]!.line.id);
  assert.ok(over >= LAST - 10, `the line went after ${over} ms`);
  for (const id of ["companies", "web"]) assert.ok(checked(id) >= LAST - 10, `${id} after ${checked(id)} ms`);
  assert.equal(lines.filter(({ line }) => line.type === "asking" && line.service === null && line.part !== "plans" && line.part !== "variants" && line.part !== "register" && line.part !== "close").length, 0, "one line for all of them");
  const { answer } = lines.findLast(({ line }) => line.type === "done")!.line;
  assert.ok(Object.values(answer.checks).every((r: any) => r.state === "answered"));
  assert.equal(100 - (await c.credits.left()).left, c.log.filter((r) => PAID.test(r)).length);
});

test("S20 no paid call is made before everything is priced, and then they go in the order of a warm start", async () => {
  const order = async (slow: (script: string) => Promise<void>) => {
    let searching = 0;
    const c = await cold(async (script) => { searching++; await slow(script); searching--; }, 20_000, (sent) => {
      if (PAID.test(sent.route_id) && !/shorter|variants/.test(JSON.stringify(sent))) paid.push([sent.route_id, searching]);
      return answerTo(sent);
    });
    const paid: [string, number][] = [];
    await c.lines("/api/check?name=Zuvaqen&kind=zindle");
    return paid;
  };
  const warm = await order(async () => {});
  // The companies' search is the quickest here, and the one for websites the slowest.
  const cold1 = await order((script) => later(isFor("companies", script) ? 20 : isFor("web", script) ? 300 : 120));
  assert.ok(cold1.length >= 4);
  assert.deepEqual(cold1.slice(0, 5).map(([route]) => route), warm.slice(0, 5).map(([route]) => route));
});

test("S20 with every plan ready nothing says that a search is waited for", async () => {
  const c = await cold(async () => {});
  await c.lines("/api/check?name=Zuvaqen");
  assert.ok((await c.lines("/api/check?name=Tavoriq")).every(({ line }) => line.part !== "plans"));
  assert.deepEqual((await c.lines("/api/shortlist/cost?names=Orlivane,Tavoriq")).map(({ line }) => line.type), ["done"]);
});

test("S20 a comparison is priced first, says what it waits for, and gives the same price as before", async () => {
  const c = await cold(() => later(150));
  const lines = (await c.lines("/api/shortlist/cost?names=Zuvaqen,Tavoriq")).map(({ line }) => line);
  assert.deepEqual(lines.map((l) => [l.type, l.part]), [["asking", "plans"], ["over", undefined], ["done", undefined]]);
  const plain = await (await fetch(`${c.base}/api/shortlist/cost?names=Zuvaqen,Tavoriq`)).json();
  assert.deepEqual(lines.at(-1).cost, plain);
  assert.equal(c.log.length, 0, "a price calls nobody");
});

test("S20 the page says it in one sentence with the seconds", () => {
  const script = readFileSync(new URL("../web/app.ts", import.meta.url), "utf8");
  assert.match(script, /if \(part === "plans"\) return "Asking Produck's search which services can do this";/);
  assert.match(script, /item\(`\$\{w\.text\}, \$\{secs\(w\.since\)\}`\)/);
  assert.match(script, /readStream<CostLine>[\s\S]{0,700}startClock\("cost-text"\)/);
});

test("S20 the time of a check counts from when its routes are known, so a cold start cuts nothing off", async () => {
  const slow = async (s: Sent) => { if (s.route_id.startsWith("gleif")) await later(900); return answerTo(s); };
  const c = await cold((script) => later(isFor("legal", script) ? 800 : 10), 1300, slow);
  const { answer } = (await c.lines("/api/check?name=Zuvaqen")).findLast(({ line }) => line.type === "done")!.line;
  assert.equal(answer.checks.legal.state, "answered", answer.checks.legal.why);
});

test("S20 a name whose answers are saved waits for no plan", async () => {
  const cache = new AnswerCache();
  await setup({ cache }).checker.check(NAME);
  const router = new RouterClient({ tools: { run: () => new Promise(() => {}) } });
  const checker = new Checker({ router, planner: new Planner(router), cache });
  assert.equal(await checker.isSaved(NAME), true);
  assert.equal(await checker.isSaved(parseName("Tavoriq")), false);
});

test("S20 over HTTP with searches of 3 seconds the first line comes within half a second, for a check and for a comparison", async () => {
  await Promise.all(["/api/check?name=Zuvaqen", "/api/check?name=Zuvaqen&kind=zindle", "/api/shortlist?names=Zuvaqen,Tavoriq", "/api/shortlist/cost?names=Zuvaqen,Tavoriq"].map(async (path) => {
    const c = await cold(() => later(3000));
    const started = performance.now();
    const response = await fetch(`${c.base}${path}`, { headers: { accept: "application/x-ndjson" } });
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    const { value } = await reader.read();
    const took = performance.now() - started;
    const { type, part, service } = JSON.parse(value!.split("\n")[0]!);
    assert.deepEqual([type, part, service], ["asking", "plans", null], path);
    assert.ok(took < 500, `${path}: ${took} ms`);
    assert.equal(c.log.filter((r) => PAID.test(r)).length, 0);
    await reader.cancel();
  }));
});
