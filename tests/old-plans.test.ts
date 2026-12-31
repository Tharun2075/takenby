/** Plans of a quiet page: used at once when they are not too old, renewed for the next visitor, and always with their own time. Search answers are recorded or made up. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import { Checker } from "../src/checker.ts";
import type { Answer, SearchRow } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { Planner } from "../src/planner.ts";
import { RouterClient } from "../src/router.ts";
import { recordedSearch, reply, type Sent, setup } from "./helpers.ts";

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
  for (const row of next) assert.deepEqual([row.source, row.old, row.searchedAt], ["kept", undefined, new Date(START + 11 * MINUTE).toISOString()], row.part);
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
  assert.ok(q.state.most <= 2, String(q.state.most));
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
