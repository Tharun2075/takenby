/** The count of paid calls must outlast this process, and nobody may slip past it. */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { type AddressInfo, createServer, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { type CountStore, DamagedCount, FileCounts, MemoryCounts, RedisCounts, takeFrom } from "../src/counts.ts";
import { Credits } from "../src/credits.ts";
import { CallError } from "../src/reliability.ts";
import { VisitorLimit } from "../src/visitors.ts";

const NOON = Date.parse("2026-12-30T12:00:00Z");
const LIMITS = { daily: 60, event: 300, atStart: 3 };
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
/** A store whose count began before today. */
async function known(store: CountStore = new MemoryCounts(() => NOON)): Promise<CountStore> {
  await store.first("takenby:since", 0);
  return store;
}

/** A small stand-in for a Redis compatible store: the real client speaks to it over a real socket. */
const closing: (() => void)[] = [];
after(() => closing.forEach((close) => close()));
async function standIn(silent = false) {
  const kept = new Map<string, { value: string; until: number }>();
  const commands: string[][] = [];
  const sockets = new Set<Socket>();
  const answer = ([name = "", key = "", ...rest]: string[]): string => {
    const now = Date.now();
    if ((kept.get(key)?.until ?? Infinity) <= now) kept.delete(key);
    switch (name.toUpperCase()) {
      case "SET": {
        const at = rest.findIndex((r) => r.toUpperCase() === "PXAT");
        if (rest.some((r) => r.toUpperCase() === "NX") && kept.has(key)) return "$-1\r\n";
        kept.set(key, { value: rest[0]!, until: at < 0 ? Infinity : Number(rest[at + 1]) });
        return "+OK\r\n";
      }
      case "INCRBY": {
        const old = kept.get(key);
        const value = Number(old?.value ?? 0) + Number(rest[0]);
        kept.set(key, { value: String(value), until: old?.until ?? Infinity });
        return `:${value}\r\n`;
      }
      case "GET": {
        const found = kept.get(key);
        return found ? `$${found.value.length}\r\n${found.value}\r\n` : "$-1\r\n";
      }
      case "DEL": return kept.delete(key) ? ":1\r\n" : ":0\r\n";
      default: return "+OK\r\n";
    }
  };
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => {});
    let text = "";
    socket.on("data", (chunk) => {
      text += chunk.toString("latin1");
      while (!silent) {
        const count = /^\*(\d+)\r\n/.exec(text);
        if (!count) return;
        let rest = text.slice(count[0].length);
        const words: string[] = [];
        for (let i = 0; i < Number(count[1]); i++) {
          const size = /^\$(\d+)\r\n/.exec(rest);
          if (!size || rest.length < size[0].length + Number(size[1]) + 2) return;
          words.push(rest.slice(size[0].length, size[0].length + Number(size[1])));
          rest = rest.slice(size[0].length + Number(size[1]) + 2);
        }
        text = rest;
        commands.push(words);
        socket.write(answer(words));
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const stop = () => {
    server.close();
    sockets.forEach((s) => s.destroy());
  };
  closing.push(stop);
  /** One web process with its own connection. */
  const connect = async () => {
    const store = new RedisCounts(`redis://127.0.0.1:${port}`);
    closing.push(() => store.close());
    for (let i = 0; i < 100 && !silent; i++) {
      try {
        await store.read("ready?");
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    }
    return store;
  };
  return { connect, stop, kept, commands };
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

test("Q2 ten restarts that each lose the count spend at most 3 each", async () => {
  let spent = 0;
  for (let i = 0; i < 10; i++) spent += await spendAll(new Credits(new MemoryCounts(() => NOON), { ...LIMITS, atStart: 15 }, () => NOON));
  assert.equal(spent, 30, "3 at most, although 15 was set");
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

test("Q4 a store that is away or silent allows 3 calls and no more, and the reason is said", async () => {
  const away = await standIn();
  const store = await away.connect();
  away.stop();
  const silent = await (await standIn(true)).connect();
  for (const down of [store, silent]) {
    const credits = new Credits(down, LIMITS);
    assert.deepEqual(await credits.left(), { left: 3, why: "the store that counts limited lookups does not answer, so only 3 may be made for this until it does" });
    assert.equal(await spendAll(credits), 3);
    assert.equal((await credits.left()).left, 0);
    await assert.rejects(credits.spend(), (e: CallError) => /does not answer, so only 3/.test(e.message));
  }
});

test("Q5 an empty store has lost its count or is new: 3 calls that day, and all from the next day on", async () => {
  let now = NOON;
  const store = new MemoryCounts(() => now);
  const credits = new Credits(store, LIMITS, () => now);
  assert.match((await credits.left()).why!, /new or was lost in a restart, so only 3 may be made/);
  assert.equal(await spendAll(credits), 3);
  assert.equal(await spendAll(new Credits(store, LIMITS, () => now)), 0, "a restart gives no more");
  now += 86_400_000;
  assert.deepEqual(await credits.left(), { left: 60, why: null });
  // Unless the owner says that this very day is the first one.
  assert.equal(await spendAll(new Credits(new MemoryCounts(() => NOON), { ...LIMITS, firstDay: "2026-12-30" }, () => NOON)), 60);
  assert.equal(await spendAll(new Credits(new MemoryCounts(() => NOON), { ...LIMITS, firstDay: "2026-12-29" }, () => NOON)), 3);
});

test("Q6 the event has a limit of its own, over all days", async () => {
  let now = NOON;
  const store = await known(new MemoryCounts(() => now));
  let spent = 0;
  for (let day = 0; day < 8; day++, now += 86_400_000) spent += await spendAll(new Credits(store, LIMITS, () => now));
  assert.equal(spent, 300);
  await assert.rejects(new Credits(store, LIMITS, () => now).spend(), (e: CallError) => /lookups in this event are used up/.test(e.message));
});

test("Q7 the file of an earlier version is read on, and a damaged one is left alone and stops paid calls", async () => {
  const at = file();
  writeFileSync(at, JSON.stringify({ day: "2026-12-30", used: 56 }));
  assert.equal(await spendAll(new Credits(new FileCounts(at, () => NOON), LIMITS, () => NOON)), 4);
  for (const damaged of ["", "{", "[]", "null", '{"day":"2026-12-30"}', '{"a":{"n":-4,"until":null}}']) {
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
