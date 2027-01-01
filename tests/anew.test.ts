/** One search of the router during every check, for the free check whose plan is the oldest. Search answers are recorded or made up, and no service is asked. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import { Checker } from "../src/checker.ts";
import { MemoryCounts } from "../src/counts.ts";
import { Credits } from "../src/credits.ts";
import type { Answer, SearchRow } from "../src/facts.ts";
import { CODE_PLACE, needOf, type NeedId } from "../src/needs.ts";
import { anewSaid } from "../src/page-lines.ts";
import { Planner, searchScript } from "../src/planner.ts";
import { RouterClient } from "../src/router.ts";
import { createApp } from "../src/server.ts";
import { opened, recordedSearch, type Sent, setup } from "./helpers.ts";

const PAID = /^(exa|tavily|firecrawl|companyenrich):/;
const { answerTo } = setup();
/** So long, or until that has happened. */
const later = (ms: number | Promise<void>) => (typeof ms === "number" ? new Promise<void>((resolve) => setTimeout(resolve, ms)) : ms);
const open: { close(): void }[] = [];
after(() => open.forEach((s) => s.close()));
const clock = (iso: string) => iso.slice(11, 16);
const HOUR = 3_600_000;
const START = Date.parse("2026-12-30T12:00:00Z");

/** A warm app. `oldest` was searched a minute before the others. `search` answers what is asked from then on. */
async function warm({ oldest = "legal", search = recordedSearch, takes = 5, paidTakes = 60, limits = { daily: 1000, event: 1000 }, credits, answer = answerTo }: {
  oldest?: NeedId; search?: (script: string) => unknown; takes?: number | Promise<void>; paidTakes?: number | Promise<void>; limits?: { daily: number; event: number }; credits?: Credits; answer?: (s: Sent) => unknown;
} = {}) {
  let now = START;
  let live = false;
  const count = credits ?? new Credits(opened(new MemoryCounts()), limits);
  const state = { searches: [] as string[], running: 0, most: 0, sent: [] as string[], paidAt: [] as number[], searchEnded: 0, search, takes };
  const router = new RouterClient({ credits: count, policy: { sleep: async () => {} }, tools: { run: async (tool, code) => {
    if (tool === "search") {
      if (!live) return recordedSearch(code);
      state.searches.push(code);
      state.most = Math.max(state.most, ++state.running);
      await later(state.takes);
      state.running--;
      state.searchEnded = performance.now();
      return state.search(code);
    }
    const call = JSON.parse(code.slice(code.indexOf("(", 12) + 1, -1)) as Sent;
    state.sent.push(call.route_id);
    if (PAID.test(call.route_id)) {
      state.paidAt.push(performance.now());
      await later(paidTakes);
    }
    return answer({ ...call, route_id: call.route_id.replace(/^otherreg:/, "gleif:") });
  } } });
  const planner = new Planner(router, () => now);
  await planner.plan(oldest, oldest === "code" ? CODE_PLACE : undefined);
  now += 60_000;
  const checker = new Checker({ router, planner, cache: new AnswerCache(), spacingMs: 0 });
  await checker.warm();
  now += 60_000;
  live = true;
  const server = createApp({ checker, credits: count, visitorCredits: 1000 });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  open.push(server);
  const get = async (path: string): Promise<any> => (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`)).json();
  return { state, checker, planner, get, credits: count, pass: (ms: number) => { now += ms; } };
}
const rows = (a: Answer) => a.ran.filter((r): r is SearchRow => r.step === "search");
const anewIn = (a: Answer) => rows(a).filter((r) => r.anew);
const moment = (iso: string) => iso.slice(0, 16);
const said = (a: Answer) => anewIn(a).map((r) => anewSaid(r, clock, moment)!.replace(/\d+\.\d s/, "N s"));
const ONE = "/api/check?name=Zuvaqen";
/** The recorded answer about the register, from another service. */
const other = (script: string) => JSON.parse(JSON.stringify(recordedSearch(script)).replaceAll("gleif", "otherreg"));
type Found = { result: { routes: { service: string; routeId: string; auth: string }[]; services: string[]; closed: string[] } };

test("AN1 a check makes one new search, for the free check whose plan is the oldest, and the new answer chooses its call", async () => {
  for (const oldest of ["domains", "legal", "code"] as const) {
    const w = await warm({ oldest });
    const answer = await w.get(ONE);
    assert.deepEqual(w.state.searches, [searchScript(needOf(oldest))], "one search, and for this one");
    const [row, ...more] = anewIn(answer);
    assert.deepEqual([more.length, row!.part, row!.source, row!.anew!.came, row!.searchedAt], [0, oldest, "live", "used", new Date(START + 120_000).toISOString()]);
    const { chosen, before, offered } = row!.anew!;
    assert.equal(chosen, before);
    assert.deepEqual(said(answer), [`Asked Produck's search during this check, N s: ${offered} routes offered, ${chosen} chosen, as before.`]);
    assert.equal(answer.checks[oldest].state, "answered");
    // The next one is for another check, whose plan is now the oldest.
    w.pass(1);
    await w.get("/api/check?name=Tavoriq");
    assert.equal(w.state.searches.length, 2);
    assert.notEqual(w.state.searches[1], w.state.searches[0]);
  }
});

test("AN2 late, failed or empty: the plan that was there chooses the call, and the page says so with its time", async () => {
  const useless = () => ({ result: { services: ["nobody"], closed: ["nobody"], routes: [] }, error: null });
  const cases: [string, Parameters<typeof warm>[0], string][] = [
    ["late", { takes: 250 }, "no answer yet"],
    ["failed", { search: () => ({ result: null, error: { status: 500 } }) }, "it failed"],
    ["failed", { search: () => ({ result: { odd: true }, error: null }) }, "it failed"],
    ["empty", { search: useless }, "no route in it fits"],
  ];
  for (const [came, options, why] of cases) {
    const w = await warm(options);
    const before = w.planner.look("legal")!.plan;
    const answer = await w.get(ONE);
    const [row] = anewIn(answer);
    assert.deepEqual([row!.anew!.came, row!.source, row!.searchedAt], [came, "kept", before.searchedAt]);
    assert.deepEqual(said(answer), [`Asked Produck's search during this check, N s: ${why}, so its answer of 12:00 was used.`]);
    assert.equal(answer.checks.legal.state, "answered");
    await later(300);
    // A late one serves the next visitor. A failure takes nothing away.
    assert.equal(w.planner.look("legal")!.plan.searchedAt === before.searchedAt, came !== "late", came);
  }
});

test("AN3 when another service is chosen it is said which, and one that needs a login is passed over", async () => {
  const swapped = await warm({ search: other });
  const answer = await swapped.get(ONE);
  assert.match(said(answer)[0]!, /: \d+ routes offered, otherreg chosen, where it was gleif before\.$/);
  assert.ok(swapped.state.sent.some((r) => r.startsWith("otherreg:")) && !swapped.state.sent.some((r) => r.startsWith("gleif:")));

  const locked = (script: string) => {
    const found = structuredClone(recordedSearch(script)) as Found;
    const more = other(script) as Found;
    for (const r of found.result.routes) if (r.service === "gleif") r.auth = "connect_required";
    found.result.services.push("otherreg");
    found.result.routes.push(...more.result.routes.filter((r) => r.service === "otherreg"));
    return found;
  };
  const login = await warm({ search: locked });
  const second = await login.get(ONE);
  assert.match(said(second)[0]!, /otherreg chosen, where it was gleif before/);
  assert.ok(!login.state.sent.some((r) => r.startsWith("gleif:")));
  assert.ok(anewIn(second)[0]!.passedOver.some((p) => p.routeId.startsWith("gleif:") && /needs an account/.test(p.why)));

  // With nobody else to ask, the plan that was there stays.
  const only = await warm({ search: (script) => { const found = locked(script); found.result.routes = found.result.routes.filter((r) => r.service !== "otherreg"); return found; } });
  assert.match(said(await only.get(ONE))[0]!, /no route in it fits, so its answer of 12:00 was used/);
});

test("AN4 no paid call waits for it, and no price or count changes because of it", async () => {
  // The same route, but now it would cost a paid call: then the free plan is used.
  const paid = (script: string) => { const found = structuredClone(recordedSearch(script)) as Found; for (const r of found.result.routes) if (r.service === "gleif") r.auth = "instant"; return found; };
  const w = await warm({ search: paid });
  const answer = await w.get(ONE);
  assert.match(said(answer)[0]!, /what fits first there would have been a paid lookup, so its answer of 12:00 was used/);
  assert.equal(1000 - (await w.credits.left()).left, w.state.sent.filter((r) => PAID.test(r)).length);
  assert.equal(w.state.sent.filter((r) => PAID.test(r)).length, 3, "companies, web and the UK register, as without it");

  const slow = await warm({ takes: 150, paidTakes: 200 });
  const { paid: price } = await slow.get("/api/shortlist/cost?names=Zuvaqen,Tavoriq");
  assert.equal(slow.state.searches.length, 0, "a price asks nobody");
  await slow.get(ONE);
  assert.ok(slow.state.paidAt.length === 3 && slow.state.paidAt.slice(0, 2).every((at) => at < slow.state.searchEnded), "both were sent before the search had ended");
  assert.equal(price, 4);
});

test("AN5 two visitors at once make one search, and the second uses its answer and says so", async () => {
  // The search ends when the second has asked for it too, however late that is on a busy computer. Two seconds are the end of it: then it failed.
  const second = Promise.withResolvers<void>();
  const asked = Promise.race([second.promise, later(2000)]);
  const w = await warm({ takes: asked, paidTakes: asked.then(() => later(60)) });
  const { anew } = w.planner;
  w.planner.anew = (...of) => { const search = anew.apply(w.planner, of); if (search.joined) second.resolve(); return search; };
  const both = await Promise.all([w.get(ONE), w.get("/api/check?name=Tavoriq")]);
  assert.equal(w.state.searches.length, 1);
  const lines = both.flatMap(said).sort();
  assert.match(lines[0]!, /^Asked Produck's search during this check, N s: \d+ routes offered, gleif chosen, as before\.$/);
  assert.match(lines[1]!, /^Used a search of Produck's that was already under way, N s: \d+ routes offered, gleif chosen, as before\.$/);
  assert.deepEqual(both.map((a) => anewIn(a)[0]!.source).sort(), ["kept", "live"]);
});

test("AN6 five names compared make one search together, and what the page asks a second time by itself makes none", async () => {
  const w = await warm();
  const names = "Zuvaqen,Tavoriq,Orlivane,Tolvarin,Zindle";
  const list = await w.get(`/api/shortlist?names=${names}`);
  assert.equal(list.names.length, 5);
  assert.equal(w.state.searches.length, 1);
  await w.get("/api/check?name=Marlowick&finish=1");
  assert.equal(w.state.searches.length, 1);
});

test("AN7 with the limit used up or the store closed the search runs too, as it costs nothing", async () => {
  const closed = new Credits({ ...opened(new MemoryCounts()), add: async () => { throw new Error("closed"); }, read: async () => { throw new Error("closed"); } } as never, { daily: 10, event: 10 });
  for (const options of [{ limits: { daily: 0, event: 0 } }, { credits: closed }]) {
    const w = await warm(options);
    const answer = await w.get(ONE);
    assert.equal(w.state.sent.filter((r) => PAID.test(r)).length, 0);
    assert.equal(w.state.searches.length, 1);
    assert.equal(anewIn(answer).length, 1);
    assert.equal(answer.checks.web.state, "failed");
  }
});

test("AN8 it is waited for at most 1.5 s for the domains, and never when a name has nothing free to ask or a search is made anyway", async () => {
  const w = await warm({ oldest: "domains", takes: 2500, paidTakes: 2200 });
  const answer = await w.get(ONE);
  const [row] = anewIn(answer);
  assert.equal(row!.anew!.came, "late");
  assert.ok(row!.anew!.ms >= 1450 && row!.anew!.ms < 1900, String(row!.anew!.ms));
  assert.ok(answer.checks.domains.ms < 2100);
  const before = w.state.searches.length;
  await w.get(ONE);
  assert.equal(w.state.searches.length, before, "all its answers are saved");
  // After 7 hours every plan is looked for in the check itself, and once.
  const cold = await warm();
  cold.pass(7 * HOUR);
  const again = await cold.get(ONE);
  assert.equal(anewIn(again).length, 0);
  assert.equal(new Set(cold.state.searches).size, cold.state.searches.length, "none of them twice");
});

test("AN10 after a quiet time the oldest plan is waited for in the same way, and the others are searched for the next visitor", async () => {
  const w = await warm();
  w.pass(5 * HOUR);
  const answer = await w.get(ONE);
  const [row, ...more] = anewIn(answer);
  assert.deepEqual([more.length, row!.part, row!.anew!.came, row!.source, row!.old], [0, "legal", "used", "live", undefined]);
  assert.equal(row!.anew!.joined, undefined, "nobody else had asked for it");
  assert.ok(rows(answer).filter((r) => r !== row).every((r) => r.old), "the others use the plan that is there");
  await later(100);
  assert.equal(new Set(w.state.searches).size, w.state.searches.length, "none is made twice");

  const failing = await warm({ search: () => ({ result: null, error: { status: 500 } }) });
  failing.pass(5 * HOUR);
  const old = await failing.get(ONE);
  assert.deepEqual(said(old), ["Asked Produck's search during this check, N s: it failed, so its answer of 2026-12-30T12:00 was used."], "with its day");
  assert.equal(anewIn(old)[0]!.old, true);
  assert.equal(old.checks.legal.state, "answered");
});

test("AN11 a comparison after a quiet time waits for one too, and nobody is said to have asked before", async () => {
  const w = await warm();
  w.pass(5 * HOUR);
  const list = await w.get("/api/shortlist?names=Zuvaqen,Tavoriq");
  const all = (list.shortlist as { ran: SearchRow[] }[] | undefined)?.flatMap((n) => n.ran ?? []) ?? [];
  assert.ok(all.every((r) => !r.anew?.joined));
  await later(100);
  assert.equal(w.state.searches.filter((s) => s === searchScript(needOf("legal"))).length, 1);
});

test("AN9 the page shows it in the tile of its check, above what the search was asked", () => {
  const page = readFileSync(new URL("../web/app.ts", import.meta.url), "utf8");
  assert.match(page, /const anew = anewSaid\(row, clock, moment\);\s+const lines: Node\[\] = \[\.\.\.\(anew \? \[anew\] : \[\]\), \.\.\.searchedSaid/);
});
