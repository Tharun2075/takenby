/** The count of paid calls must outlast this process, and nobody may slip past it. See also closed-count.test.ts. */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openCount } from "../scripts/open-count.ts";
import { type CountStore, DamagedCount, FileCounts, MemoryCounts, takeFrom } from "../src/counts.ts";
import { Credits } from "../src/credits.ts";
import { CallError } from "../src/reliability.ts";
import { VisitorLimit } from "../src/visitors.ts";
import { standIn } from "./stand-in.ts";

const NOON = Date.parse("2026-12-30T12:00:00Z");
const LIMITS = { daily: 60, event: 300 };
const file = () => join(mkdtempSync(join(tmpdir(), "takenby-")), "credits.json");
const isStop = (e: unknown) => e instanceof CallError && e.kind === "budget";
/** Spends until it is refused. */
async function spendAll(credits: Credits, most = 1000): Promise<number> {
  for (let n = 0; n < most; n++) {
    try {
      await credits.spend();
    } catch (error) {
      assert.ok(isStop(error));
      return n;
    }
  }
  return most;
}
/** A store that a person has opened. */
async function known(store: CountStore = new MemoryCounts(() => NOON)): Promise<CountStore> {
  await openCount(store, 0);
  return store;
}

test("Q1 ten restarts in one day stay inside the daily limit, with a file and with a store outside", async () => {
  const at = file();
  await known(new FileCounts(at, () => NOON));
  let spent = 0;
  for (let i = 0; i < 10; i++) spent += await spendAll(new Credits(new FileCounts(at, () => NOON), LIMITS, () => NOON), 9);
  assert.equal(spent, 60);

  const outside = await standIn();
  await known(await outside.connect());
  spent = 0;
  for (let i = 0; i < 10; i++) spent += await spendAll(new Credits(await outside.connect(), LIMITS), 9);
  assert.equal(spent, 60);
});

test("Q3 two calls at the same moment cannot both take the last credit, not even from two processes", async () => {
  const both = async (one: Credits, two: Credits) =>
    (await Promise.allSettled([one.spend(), two.spend(), one.spend(), two.spend()])).filter((r) => r.status === "fulfilled").length;
  const limits = { ...LIMITS, daily: 1 };
  const memory = await known();
  assert.equal(await both(new Credits(memory, limits, () => NOON), new Credits(memory, limits, () => NOON)), 1);
  const outside = await standIn();
  await known(await outside.connect());
  assert.equal(await both(new Credits(await outside.connect(), limits), new Credits(await outside.connect(), limits)), 1);
});

test("Q8 two processes share the slots for paid calls and the failures of a day in the store outside", async () => {
  const outside = await standIn();
  await known(await outside.connect());
  const gate = { atOnce: 2, balance: 100 };
  const [one, two] = [new Credits(await outside.connect(), LIMITS, undefined, gate), new Credits(await outside.connect(), LIMITS, undefined, gate)];
  const [a, b] = [await one.begin(), await two.begin()];
  await assert.rejects(one.begin(), (e: CallError) => e.kind === "busy");
  await assert.rejects(two.begin(), (e: CallError) => e.kind === "busy");
  await a.end("ok");
  await (await two.begin()).end("failed");
  await b.end("failed");
  for (let i = 0; i < 2; i++) await (await one.begin()).end("failed");
  await assert.rejects(two.begin(), isStop, "4 failures of 25 use up 100");
  assert.ok([...outside.kept].filter(([key]) => /slot|failed/.test(key)).every(([, { until }]) => until < Infinity), "each of them ends by itself");
});

test("Q6 the event has a limit of its own, over all days", async () => {
  let now = NOON;
  const store = await known(new MemoryCounts(() => now));
  let spent = 0;
  for (let day = 0; day < 8; day++, now += 86_400_000) spent += await spendAll(new Credits(store, LIMITS, () => now));
  assert.equal(spent, 300);
  await assert.rejects(new Credits(store, LIMITS, () => now).spend(), (e: CallError) => /lookups in this event are used up/.test(e.message));
});

test("Q7 a damaged file is left alone and stops paid calls", async () => {
  const at = file();
  for (const damaged of ["", "{", "[]", "null", '{"day":"2026-12-30","used":56}', '{"a":{"n":-4,"until":null}}']) {
    writeFileSync(at, damaged);
    const store = new FileCounts(at, () => NOON);
    assert.ok(store.problem?.includes("cannot be read"), damaged);
    await assert.rejects(store.read("x"), DamagedCount);
    const credits = new Credits(store, LIMITS, () => NOON);
    assert.equal((await credits.left()).left, 0);
    assert.equal(await spendAll(credits), 0, damaged);
    assert.equal(readFileSync(at, "utf8"), damaged, "the file is left for a person to look at");
  }
});

test("Q8 a visitor's address is never in the store, and the count is forgotten within a day", async () => {
  const outside = await standIn();
  const limit = new VisitorLimit(30, await outside.connect(), "a secret");
  assert.equal(await limit.take("203.0.113.7", 5), 0);
  assert.equal(await limit.left("203.0.113.7"), 25);
  assert.ok(!JSON.stringify([...outside.kept, outside.commands]).includes("203.0.113"));
  const visitors = [...outside.kept].filter(([key]) => key.startsWith("takenby:visitor:"));
  assert.equal(visitors.length, 1);
  assert.ok(visitors[0]![1].until <= Date.now() + 86_400_000);
  const again = new VisitorLimit(30, await outside.connect(), "a secret");
  assert.equal(await again.left("203.0.113.7"), 25, "a restart does not start the count again");
  assert.equal(await new VisitorLimit(30, await outside.connect(), "another").left("203.0.113.7"), 30, "without the secret nobody can look an address up");
});

test("Q9 when one counter is full, nothing is added to the others", async () => {
  const store = new MemoryCounts(() => NOON);
  const counters = [{ key: "a", most: 10, until: null }, { key: "b", most: 1, until: null }];
  assert.equal(await takeFrom(store, counters, 1), null);
  assert.equal((await takeFrom(store, counters, 1))?.key, "b");
  assert.deepEqual([await store.read("a"), await store.read("b")], [1, 1]);
});
