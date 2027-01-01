/** How many paid calls may be on their way at once, and when they rest because too many failed. All answers are invented or recorded. */
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { type CountStore, FileCounts, MemoryCounts } from "../src/counts.ts";
import { Credits, NO_ANSWER } from "../src/credits.ts";
import { EMPTY_MS, Gate, NO_TURN, NOT_FOR_COMPANIES } from "../src/gate.ts";
import { parseName } from "../src/names.ts";
import type { CallError } from "../src/reliability.ts";
import { RouterClient } from "../src/router.ts";
import { createApp } from "../src/server.ts";
import { judge } from "../src/verdict.ts";
import { opened, recordedSearch, reply, type Sent, setup } from "./helpers.ts";
import { AnswerCache } from "../src/cache.ts";
import { Checker } from "../src/checker.ts";
import { Planner } from "../src/planner.ts";
import { ownFile } from "./temp.ts";

const PAID = /^(exa|tavily|firecrawl|companyenrich):/;
const HOUR = 3_600_000;
const NOON = Date.parse("2026-12-30T12:00:00Z");
const LIMITS = { daily: 1000, event: 1000 };
const GATE = { atOnce: 5, balance: 200 };
const { answerTo } = setup();

/** Credits whose count is known, over a store that others may share. */
async function gated(store: CountStore = new MemoryCounts(), gate = GATE, now: () => number = Date.now): Promise<Credits> {
  return new Credits(opened(store), LIMITS, now, gate);
}
/** The pipeline with services that take some time, and a count of the paid calls that are on their way together. */
function timed(credits: Credits, ms: number, answer: (sent: Sent) => unknown = answerTo) {
  const seen = { now: 0, most: 0, paid: 0 };
  const router = new RouterClient({ credits, policy: { sleep: async () => {} }, tools: { run: async (tool, code) => {
    if (tool === "search") return recordedSearch(code);
    const call = JSON.parse(code.slice(code.indexOf("(", 12) + 1, -1)) as Sent;
    if (!PAID.test(call.route_id)) return answer(call);
    seen.paid++;
    seen.most = Math.max(seen.most, ++seen.now);
    await new Promise((resolve) => setTimeout(resolve, ms));
    seen.now--;
    return answer(call);
  } } });
  return { seen, router, checker: new Checker({ router, planner: new Planner(router), cache: new AnswerCache(), spacingMs: 0 }) };
}
const CALL = { service: "exa", routeId: "exa:post:/search", timeoutMs: 1000, paid: true };
const isKind = (kind: string) => (e: CallError) => e.kind === kind;

const open: { close(): void }[] = [];
after(() => open.forEach((s) => s.close()));
async function start(checker: Checker, credits: Credits) {
  const server = createApp({ checker, credits, visitorCredits: 1000, addressHeader: "cf-connecting-ip" });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  open.push(server);
  return async (path: string, from = "203.0.113.1") =>
    (await (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { headers: { "cf-connecting-ip": from } })).json()) as any;
}

test("C1 ten visitors at once have at most five paid calls on their way, and all of them get their answers", async () => {
  const credits = await gated();
  const { checker, seen } = timed(credits, 40);
  const get = await start(checker, credits);
  const all = await Promise.all(Array.from({ length: 10 }, (_, i) => get(`/api/check?name=Zuvaqen${"abcdefghij"[i]}`, `203.0.113.${i}`)));
  assert.equal(seen.most, 5);
  assert.equal(seen.paid, 30, "companies, web and the UK register for each");
  for (const { checks } of all) assert.deepEqual([checks.companies.state, checks.web.state], ["answered", "answered"]);
});

test("C1 a call that gets no turn in time is not checked, says why, and is not counted", async () => {
  const credits = await gated(undefined, { atOnce: 1, balance: 200 });
  const { router, seen } = timed(credits, 300);
  const before = (await credits.left()).left;
  const until = () => performance.now() + 5600; // a paid call needs 5.5 s, so it may wait for 0.1 s
  const [first, second] = await Promise.allSettled([router.call({ ...CALL, until: until() + 5000 }), new Promise((r) => setTimeout(r, 20)).then(() => router.call({ ...CALL, until: until() }))]);
  assert.equal(first.status, "fulfilled");
  assert.ok(second.status === "rejected" && second.reason.kind === "busy" && second.reason.message === NO_TURN && second.reason.paid === 0);
  assert.equal(seen.paid, 1);
  assert.equal((await credits.left()).left, before - 1);
});

test("C1 a slot is given back however a call ends, and also when the process dies", async () => {
  const endings: [string, () => unknown][] = [
    ["ok", () => reply(200, { results: [] })], ["error status", () => reply(500, null)], ["refused", () => reply(401, null)],
    ["broken answer", () => ({ nonsense: true })], ["thrown", () => { throw new Error("gone"); }], ["never", () => new Promise(() => {})],
    ["no credits", () => reply(402, { error: "out_of_credits" })],
  ];
  for (const [what, answer] of endings) {
    const store = new MemoryCounts();
    const { router } = timed(await gated(store, { atOnce: 1, balance: 1000 }), 1, answer);
    await router.call({ ...CALL, timeoutMs: 30 }).catch(() => {});
    assert.equal(await store.read("takenby:slot:0"), undefined, what);
  }
  // A process that took all slots and died: nobody gives them back, and they end by themselves.
  let now = NOON;
  const store = new MemoryCounts(() => now);
  const dead = new Gate(store, GATE, () => now);
  for (let i = 0; i < 5; i++) await dead.enter(0);
  const other = new Gate(store, GATE, () => now);
  await assert.rejects(other.enter(0), isKind("busy"));
  now += 31_000;
  assert.equal(await other.enter(0), 0);
});

test("C2 each paid call that ended badly counts for 24 hours; one that was refused for lack of credits does not", async () => {
  const left = async (answer: () => unknown, read = (v: any) => v) => {
    const store = new MemoryCounts();
    const credits = await gated(store);
    const { router } = timed(credits, 1, answer);
    await router.call({ ...CALL, timeoutMs: 30 }).then(read).catch(() => {});
    return (await store.read(`takenby:failed:${Math.floor(Date.now() / HOUR)}`)) ?? 0;
  };
  assert.equal(await left(() => reply(200, { results: [] })), 0);
  assert.equal(await left(() => reply(401, null)), 1);
  assert.equal(await left(() => reply(500, null)), 2, "and its second try");
  assert.equal(await left(() => new Promise(() => {})), 2, "ended by us, and its second try: one service alone is no outage");
  assert.equal(await left(() => ({ nonsense: true })), 1);
  assert.equal(await left(() => reply(402, { error: "out_of_credits" })), 0);
  assert.equal(await left(() => reply(200, "no list"), async (v) => { await v.broke(); await v.broke(); }), 1, "an answer that could not be used, once");
});

test("C3 failures up to the limit stop paid calls and leave the free checks working; a day later it opens again", async () => {
  let now = NOON;
  const store = new MemoryCounts(() => now);
  const credits = await gated(store, GATE, () => now);
  const { checker, seen } = timed(credits, 1, (s) => (PAID.test(s.route_id) ? reply(401, null) : answerTo(s)));
  for (const name of ["Zuvaqena", "Zuvaqenb", "Zuvaqenc", "Zuvaqend"]) await checker.check(parseName(name));
  assert.equal(seen.paid, 8, "8 failures of 25 are 200, and one more call would be over it");
  const get = await start(checker, credits);
  const body = await get("/api/check?name=Zuvaqen");
  assert.equal(seen.paid, 8);
  for (const id of ["domains", "legal", "encyclopedia", "code"]) assert.equal(body.checks[id].state, "answered", id);
  assert.match(body.checks.web.why, /^8 failures of limited lookups were counted in the last 24 hours, all of them because the paid services or the router refused us, so we send no more until some of them are a day old$/);
  assert.equal(body.checks.web.startsAgain, "2026-12-31T13:00:00.000Z");
  assert.equal((await credits.left()).left, 0, "so a comparison is told beforehand");

  now = NOON + 23 * HOUR;
  await assert.rejects(credits.begin(), isKind("budget"));
  now = NOON + 25 * HOUR;
  await (await credits.begin()).end("ok");
});

test("C3 calls on their way count too, so near the limit fewer are sent at once", async () => {
  const store = new MemoryCounts();
  const credits = await gated(store);
  for (let i = 0; i < 6; i++) await credits.broke();
  const first = await credits.begin();
  const second = await credits.begin();
  await assert.rejects(credits.begin(), isKind("busy"), "6 failed, 2 on their way, and 1 more would be 225");
  await first.end("ok");
  await (await credits.begin()).end("ok");
  await second.end("ok");
});

test("C3 a restart does not lose the count", async () => {
  const file = ownFile();
  const before = await gated(new FileCounts(file));
  for (let i = 0; i < 8; i++) await (await before.begin()).end("failed");
  await assert.rejects((await gated(new FileCounts(file))).begin(), isKind("budget"));
});

test("C4 with fewer than 3 more failures left a paid call gets no second try", async () => {
  for (const [failed, tries] of [[4, 2], [5, 1]] as const) {
    const credits = await gated();
    for (let i = 0; i < failed; i++) await credits.broke();
    const { router, seen } = timed(credits, 1, () => reply(500, null));
    await assert.rejects(router.call(CALL), isKind("server_error"));
    assert.equal(seen.paid, tries, `${failed} failed before`);
  }
});

test("C5 after a refusal for lack of credits all paid calls rest, and then a single one finds out", async () => {
  let now = NOON;
  let empty = true;
  const store = new MemoryCounts(() => now);
  const credits = await gated(store, GATE, () => now);
  const { router, seen } = timed(credits, 30, () => (empty ? reply(402, { error: "out_of_credits" }) : reply(200, { results: [] })));
  await assert.rejects(router.call(CALL), isKind("out_of_credits"));
  await assert.rejects(router.call(CALL), (e: CallError) => e.kind === "budget" && e.startsAgain === null && /credits at the router are used up/.test(e.message));
  assert.equal(seen.paid, 1);

  const three = () => Promise.allSettled([1, 2, 3].map(() => router.call({ ...CALL, until: performance.now() + 7000 })));
  now += EMPTY_MS + 1;
  await three();
  assert.equal(seen.paid, 2, "still none: one asked, and the others rest again");
  now += EMPTY_MS + 1;
  empty = false;
  seen.most = 0;
  assert.ok((await three()).every((r) => r.status === "fulfilled"));
  assert.equal(seen.paid, 5);
  assert.ok(seen.most <= 2, "one went first, and the others followed when it was through");
});

test("C6 what did not run is said first, by name, and no name reads as free or without a match because of it", async () => {
  const credits = await gated();
  for (let i = 0; i < 8; i++) await credits.broke();
  const { checker } = timed(credits, 1);
  const verdict = judge(await checker.check(parseName("Zuvaqen"), undefined, ["etsy.com"]));
  assert.match(verdict.notRun!, /^Not checked: companies, .+ and the search on etsy\.com\. The reason: 8 failures of limited lookups were counted .*\. What they would have found is not known\.$/);
  assert.equal(verdict.label, null);
  assert.equal(verdict.advice, "Look closer");
  assert.match(verdict.reason, /^No page with exactly this name was found, but companies, .+ and etsy\.com were not checked\.$/);
  assert.doesNotMatch(verdict.line, /is free|No exact match/);

  // The six checks are all there, and only the website was not searched.
  const cache = new AnswerCache();
  const whole = setup({ cache });
  await whole.checker.check(parseName("Zuvaqen"));
  const onlyPlace = judge(await setup({ cache, credits }).checker.check(parseName("Zuvaqen"), undefined, ["etsy.com"]));
  assert.deepEqual([onlyPlace.label, onlyPlace.advice, onlyPlace.missing.length], [null, "Look closer", 0]);
  assert.match(onlyPlace.notRun!, /^Not checked: the search on etsy\.com\./);
  assert.equal(judge(await setup({ cache }).checker.check(parseName("Zuvaqen"))).notRun, null);
});

/** A store that answers late, now and then very late. */
const slow = (store: CountStore): CountStore => new Proxy(store, { get: (of, key) => {
  const value = Reflect.get(of, key) as unknown;
  if (typeof value !== "function") return value;
  const wait = () => new Promise((done) => setTimeout(done, Math.random() * (Math.random() < 0.15 ? 30 : 2)));
  return async (...given: unknown[]) => {
    await wait();
    const got: unknown = await value.apply(of, given);
    await wait();
    return got;
  };
} });

// A caller that may wait for 2.5 s only gives up when the computer is busy, and then the room is not used. So each waits until it is sent or told that calls rest.
test("C7 with a slow store 14 callers never make more than 8 failures, also when the answers are 200 and unreadable", async () => {
  const round = async (answer: () => unknown) => {
    const store = new MemoryCounts();
    opened(store);
    const both = [0, 1].map(() => new Credits(slow(store), LIMITS, Date.now, GATE));
    let sent = 0;
    const routers = both.map((credits) => new RouterClient({ credits, policy: { sleep: async () => {} }, tools: { run: async () => {
      sent++;
      await new Promise((done) => setTimeout(done, Math.random() * 15));
      return answer();
    } } }));
    await Promise.all(Array.from({ length: 14 }, (_, i) => routers[i % 2]!.call({ ...CALL, until: performance.now() + 60_000, isUseless: ({ body }) => (body as { odd?: true }).odd === true }).then((got) => got.broke(), () => {})));
    const failed = (await store.read(`takenby:failed:${Math.floor(Date.now() / HOUR)}`)) ?? 0;
    assert.equal(failed, sent, "each is written down once");
    return failed;
  };
  for (const answer of [() => reply(200, { odd: true }), () => reply(401, null)]) {
    const failed = await Promise.all(Array.from({ length: 40 }, () => round(answer)));
    assert.ok(Math.max(...failed) <= 8, `${Math.max(...failed)} failures`);
    assert.ok(Math.max(...failed) === 8, "and the room is used");
  }
});

test("C7 in a check the failure of an unreadable answer is written down before its place is given back, and once", async () => {
  const steps: string[] = [];
  const store = new MemoryCounts();
  const [add, release] = [store.add.bind(store), store.release.bind(store)];
  store.add = async (key, n, ...rest) => { if (key.startsWith("takenby:failed:")) steps.push("failed"); return add(key, n, ...rest); };
  store.release = async (key) => { if (key.startsWith("takenby:slot:")) steps.push("free"); return release(key); };
  // All other paid services answer later, so that between an odd answer and its end nothing else happens.
  const { checker } = timed(await gated(store), 1, async (sent) => {
    if (sent.route_id.startsWith("tavily:")) return steps.push("odd"), reply(200, { odd: true });
    if (PAID.test(sent.route_id)) await new Promise((done) => setTimeout(done, 80));
    return answerTo(sent);
  });
  const { ran } = await checker.check(parseName("Zuvaqen"));
  const odd = ran.filter((r) => r.step === "call" && r.outcome === "unreadable").length;
  assert.ok(odd > 0);
  assert.equal(steps.filter((s) => s === "failed").length, odd);
  steps.forEach((s, i) => { if (s === "odd") assert.deepEqual(steps.slice(i, i + 3), ["odd", "failed", "free"]); });
});

/** Paid calls rest, and say until when. */
const isResting = (e: CallError & { onlyThis?: boolean }) => {
  assert.equal(e.message, "8 failures of limited lookups were counted in the last 24 hours (an outage counts as one), so we send no more until some of them are a day old");
  assert.deepEqual([e.kind, e.noMorePaid, e.onlyThis], ["budget", true, false]);
  assert.match(e.startsAgain ?? "", /^20\d\d-.*Z$/);
  return true;
};
const CALLERS = [["a companies call", NOT_FOR_COMPANIES], ["a web call", 0]] as const;

test("C8 when the 8th failure is written between two looks at the count, a call says that paid calls rest and until when", async () => {
  const hour = `takenby:failed:${Math.floor(Date.now() / HOUR)}`;
  /** `failed` are there. The rest up to 8 is written just before the count is looked at for the time `look`. */
  const at = async (failed: number, look: number, keep: number, waitMs = 0, taken = 0) => {
    const store = new MemoryCounts();
    const gate = new Gate(store, GATE);
    for (let i = 0; i < taken; i++) await gate.enter(0);
    for (let i = 0; i < failed; i++) await gate.failed();
    const read = store.read.bind(store);
    let looks = 0;
    store.read = async (key) => {
      if (key === hour && ++looks === look) await store.add(hour, 8 - failed, Date.now() + HOUR);
      return read(key);
    };
    const ended = await gate.enter(waitMs, keep).then(() => null, (e: CallError) => e);
    return { ended, looks };
  };
  for (const [who, keep] of CALLERS) for (const failed of [7, 5, 2]) {
    const { ended } = await at(failed, 2, keep);
    assert.ok(ended && isResting(ended), `${who}, ${failed} before`);
  }

  // At the end of the waiting time. The places are taken, and the last look is the one that gives the reason.
  for (const [who, keep] of CALLERS) for (const [failed, taken] of [[3, 5], [5, 1], [5, 3]] as const) {
    if (keep === 0 && 8 - failed > taken) continue; // it would get a place
    const { ended, looks } = await at(failed, 0, keep, 0, taken);
    assert.equal(ended?.kind, "busy", `${who}: at first it only waits`);
    assert.ok(isResting((await at(failed, looks, keep, 0, taken)).ended!), `${who}, ${failed} failed and ${taken} on the way`);
    if (keep > 0 && taken === 1) {
      assert.match(ended!.message, /^5 failures of limited lookups were counted in the last 24 hours \(an outage counts as one\), and others may still have been running, so we keep the rest for other questions$/);
    } else assert.equal(ended!.message, NO_TURN);
  }
});

test("C8 the words on what is kept are said only while something is, with the number of that moment", async () => {
  for (const failed of [0, 2, 3, 5, 6, 7, 8, 9]) for (const taken of [0, 1, 2, 3, 5]) for (const [who, keep] of CALLERS) {
    const gate = new Gate(new MemoryCounts(), GATE);
    let onWay = 0;
    for (let i = 0; i < taken; i++) await gate.enter(0).then(() => onWay++);
    for (let i = 0; i < failed; i++) await gate.failed();
    const what = `${who}, ${failed} failed, ${onWay} on the way`;
    const ended = await gate.enter(0, keep).then(() => null, (e: CallError) => e);
    if (failed >= 8) assert.match(ended!.message, new RegExp(`^${failed} failures of limited lookups were counted .* so we send no more until`), what);
    else if (8 - failed <= keep) assert.equal(ended!.message, `${failed} failures of limited lookups were counted in the last 24 hours (an outage counts as one), so we keep the rest for other questions`, what);
    else if (onWay < Math.min(5, 8 - failed - keep)) assert.equal(ended, null, what);
    else if (onWay >= Math.min(5, 8 - failed)) assert.equal(ended!.message, NO_TURN, what);
    else assert.equal(ended!.message, `${failed} failures of limited lookups were counted in the last 24 hours (an outage counts as one), and others may still have been running, so we keep the rest for other questions`, what);
  }
});

test("C9 a lookup that failed is not counted a second time as one that is running, while its place is being given back", async () => {
  const store = new MemoryCounts();
  const credits = new Credits(opened(store), LIMITS, Date.now, GATE);
  const gate = new Gate(store, GATE);
  for (let i = 0; i < 4; i++) await gate.failed();
  // The failure is written, and the store takes its time to give the place back.
  let giveBack = () => {};
  let isHeld = () => {};
  const held = new Promise<void>((resolve) => { isHeld = resolve; });
  const release = store.release.bind(store);
  store.release = async (key) => {
    if (key.startsWith("takenby:slot:")) {
      isHeld();
      await new Promise<void>((resolve) => { giveBack = resolve; });
    }
    return release(key);
  };
  const router = new RouterClient({ credits, policy: { retries: 0 }, tools: { run: async () => reply(500, null) } });
  const failing = router.call(CALL).catch(() => {});
  await held;
  const during = await credits.begin(false, 0, NOT_FOR_COMPANIES).then(() => null, (e: CallError) => e);
  assert.equal(during?.message, "5 failures of limited lookups were counted in the last 24 hours (an outage counts as one), and others may still have been running, so we keep the rest for other questions");
  assert.deepEqual(during!.message.match(/\d+/g), ["5", "24"], "5 failed and none was running, so no other number is said");
  giveBack();
  await failing;
  const after = await credits.begin(false, 0, NOT_FOR_COMPANIES).then(() => "sent", (e: CallError) => e.message);
  assert.equal(after, "sent", "the counting is as it was");
});

test("C8 the waiting always ends with a true reason: the store fails at any look, is late, or tells another number each time", async () => {
  for (const [who, keep] of CALLERS) {
    // It fails from the look with this number on.
    let failedAt = 0;
    for (let from = 1; from < 200; from++) {
      const store = opened(new MemoryCounts());
      const credits = new Credits(store, LIMITS, Date.now, GATE);
      const taken = await Promise.all(Array.from({ length: 5 }, () => credits.begin()));
      assert.equal(taken.length, 5);
      const read = store.read.bind(store);
      let looks = 0;
      store.read = async (key) => { if (++looks >= from) throw new Error("away"); return read(key); };
      const ended = await credits.begin(false, 0, keep).then(() => null, (e: CallError) => e);
      if (looks < from) break;
      failedAt++;
      assert.deepEqual([ended?.kind, ended?.message], ["budget", NO_ANSWER], `${who}, away from look ${from}`);
    }
    assert.ok(failedAt > 50, "each look was tried");

    // Each answer takes 40 ms.
    const late = new MemoryCounts();
    const gate = new Gate(late, GATE);
    for (let i = 0; i < 5; i++) await gate.enter(0);
    const read = late.read.bind(late);
    late.read = async (key) => { await new Promise((done) => setTimeout(done, 40)); return read(key); };
    const start = performance.now();
    await assert.rejects(gate.enter(200, keep), (e: CallError) => e.kind === "busy" && e.message === NO_TURN);
    assert.ok(performance.now() - start < 2000, who);

    // 7 and 8 in turn, so that no two looks agree.
    const store = new MemoryCounts();
    const now = store.read.bind(store);
    let n = 0;
    store.read = async (key) => (key === `takenby:failed:${Math.floor(Date.now() / HOUR)}` ? 7 + (n++ % 2) : now(key));
    await assert.rejects(new Gate(store, GATE).enter(300, keep), isResting);
  }
});
