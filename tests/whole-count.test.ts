/**
 * The count of paid calls after somebody else tried to break it: a mark is nothing without a whole number, two people
 * may open at the same moment, and what is said about it is true. No service is asked here.
 */
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { NotOpened, openCount } from "../scripts/open-count.ts";
import { type CountStore, FileCounts, MemoryCounts } from "../src/counts.ts";
import { Credits, dayCount, EVENT, OPEN } from "../src/credits.ts";
import { GATE } from "../src/gate.ts";
import { purseOf } from "../src/purse.ts";
import { CallError } from "../src/reliability.ts";
import { createApp } from "../src/server.ts";
import { VisitorLimit } from "../src/visitors.ts";
import { setup } from "./helpers.ts";
import { standIn } from "./stand-in.ts";

const LIMITS = { daily: 60, event: 300, plain: 20 };
const HOUR = 3_600_000;
const process_ = (store: CountStore, limits = LIMITS, now?: () => number) => new Credits(store, limits, now, GATE);
const isStop = (e: unknown) => e instanceof CallError && e.kind === "budget";
const file = () => join(mkdtempSync(join(tmpdir(), "takenby-")), "credits.json");
async function made(credits: Credits, most = 400): Promise<number> {
  for (let n = 0; n < most; n++) {
    try {
      await (await credits.begin()).end("ok");
    } catch (error) {
      assert.ok(isStop(error), String(error));
      return n;
    }
  }
  return most;
}
const open: { close(): void }[] = [];
after(() => open.forEach((s) => s.close()));
async function start(store: CountStore, limits = LIMITS) {
  const credits = process_(store, limits);
  const { checker, sent } = setup({ credits });
  const server = createApp({ checker, credits, counts: store, visitorCredits: 1000 });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  open.push(server);
  const get = async (path: string) => {
    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`);
    return { status: response.status, body: await response.json() as any };
  };
  return { get, credits, paid: () => sent.filter((s) => /^(exa|tavily|firecrawl|companyenrich):/.test(s.route_id)).length };
}

/** Passes every step on to a store that may be another one after step `at`. */
function changing(first: CountStore, at: number, then: () => CountStore) {
  let step = 0;
  let store = first;
  let changed = false;
  const next = () => {
    if (step++ === at) { store = then(); changed = true; }
    return store;
  };
  const passing: CountStore = {
    add: async (...a) => next().add(...a), read: async (...a) => next().read(...a), claim: async (...a) => next().claim(...a),
    release: async (...a) => next().release(...a), replace: async (...a) => next().replace(...a), text: async (...a) => next().text(...a),
  };
  return { passing, changed: () => changed, now: () => store };
}
/** What is left when only the counts are lost. */
const onlyMark = () => {
  const store = new MemoryCounts();
  void store.claim(OPEN, null);
  return store;
};

test("Q17 the mark opens nothing without a whole number of 0 or more beside it", async () => {
  const store = await standIn();
  const credits = process_(await store.connect());
  for (const number of [undefined, "-1", "-250", "1.5", "none", ""]) {
    store.wipe();
    store.kept.set(OPEN, { value: "1", until: Infinity });
    if (number !== undefined) store.kept.set(EVENT, { value: number, until: Infinity });
    assert.equal(await made(credits, 3), 0, `number ${number}`);
    // The store itself refuses to count on from something that is no whole number.
    const why = number === undefined || /^-\d+$/.test(number) ? "our count of limited lookups is empty, so none is made until we have opened it again"
      : "the store that counts limited lookups refuses to count, so none is made. Waiting does not help: we have to repair it";
    assert.deepEqual(await credits.left(), { left: 0, why }, `number ${number}`);
    const { get, paid } = await start(await store.connect());
    assert.match((await get("/healthz")).body.paidLookups, /^resting: /);
    await get("/api/check?name=Zuvaqen");
    assert.equal(paid(), 0);
    assert.equal(store.kept.get(EVENT)?.value, number, "the app does not repair it");
  }
  store.kept.set(EVENT, { value: "298", until: Infinity });
  assert.equal(await made(credits), 2);
});

test("Q17 the numbers are lost at any step on the way to a call, and the mark is not: that call is not made, nor the next", async () => {
  for (const used of [0, 40]) {
    for (let at = 0; ; at++) {
      assert.ok(at < 200);
      const first = new MemoryCounts();
      await openCount(first, used, 0);
      const { passing, changed } = changing(first, at, onlyMark);
      const credits = process_(passing);
      const passed = await credits.begin().then(() => true, () => false);
      if (!changed()) {
        assert.ok(passed);
        break;
      }
      assert.ok(!passed, `${used} used, step ${at}`);
      assert.equal(await made(credits), 0, `${used} used, step ${at}: the next one`);
    }
  }
});

test("Q17 a call that gives its count back never makes a number that was not there, and none below 0", async () => {
  for (const store of [new MemoryCounts(), new FileCounts(file()), await (await standIn()).connect()]) {
    assert.equal(await store.add("a", -1, null, true), undefined);
    assert.equal(await store.add("a", 1, null, true), undefined);
    assert.equal(await store.read("a"), undefined);
    assert.equal(await store.add("a", 1, null), 1);
    assert.equal(await store.add("a", 2, null, true), 3);
    assert.equal(await store.add("a", -5, null, true), 0);
  }
  // Begun before midnight and given back after it: the new day has nothing to give back.
  let now = Date.parse("2026-12-30T23:59:59Z");
  const store = new MemoryCounts(() => now);
  await openCount(store, 0, 0, now);
  const credits = process_(store, LIMITS, () => now);
  const call = await credits.begin();
  now += 2000;
  await call.end("not_run");
  assert.equal(await store.read(dayCount(now).key), undefined);
  assert.equal(await made(credits), 60);
});

test("Q18 a store that is emptied, or loses its numbers, at any step of the opening never ends up open with too low a number", async () => {
  for (const [what, left] of [["emptied", () => new MemoryCounts()], ["numbers lost", onlyMark]] as const) {
    for (let at = 0; ; at++) {
      assert.ok(at < 50);
      const { passing, changed, now } = changing(new MemoryCounts(), at, left);
      const told = await openCount(passing, 250, 0, undefined, 0).then((n) => n.used, (error) => {
        assert.ok(error instanceof NotOpened, String(error));
        return null;
      });
      if (!changed()) {
        assert.equal(told, 250);
        break;
      }
      const calls = await made(process_(now(), { daily: 400, event: 300, plain: 0 }));
      assert.ok(told === null ? calls === 0 : calls <= 50, `${what} at step ${at}: told ${told}, then ${calls} calls`);
    }
  }
});

test("Q18 the command says that the number was lost, and leaves the count closed", async () => {
  const store = new MemoryCounts();
  const losing: CountStore = Object.assign(Object.create(store) as CountStore, {
    add: store.add.bind(store), read: store.read.bind(store), claim: store.claim.bind(store), release: store.release.bind(store),
    replace: async (changes: Parameters<CountStore["replace"]>[0]) => {
      const done = await store.replace(changes);
      await store.add(EVENT, -240, null, true);
      return done;
    },
  });
  await assert.rejects(openCount(losing, 250, 0, undefined, 0), (e: Error) => e instanceof NotOpened && /holds 10 now, not 250.*is closed/.test(e.message));
  assert.equal(await store.read(OPEN), undefined);
  assert.equal(await made(process_(store)), 0);
});

test("Q19 two people open at the same moment: the higher number stands, and both are told it", async () => {
  const rounds = async (n: number, make: () => Promise<[CountStore, CountStore]>) => {
    await Promise.all(Array.from({ length: n }, async (_, i) => {
      const [one, two] = await make();
      const numbers = i % 2 ? [300, 100] : [100, 300];
      const told = await Promise.allSettled([openCount(one, numbers[0]!, undefined, undefined, 500), openCount(two, numbers[1]!, undefined, undefined, 500)]);
      assert.equal(await one.read(EVENT), 300);
      assert.notEqual(await one.read(OPEN), undefined);
      for (const t of told) {
        if (t.status === "fulfilled") assert.equal(t.value.used, 300);
        else assert.match(String(t.reason), /300 paid calls/);
      }
    }));
  };
  await rounds(60, async () => { const store = new MemoryCounts(); return [store, store]; });
  await rounds(30, async () => { const store = await standIn(); return [await store.connect(), await store.connect()]; });
  await rounds(20, async () => { const at = file(); return [new FileCounts(at), new FileCounts(at)]; });
});

test("Q19 opening while the app counts: no call is lost, and the number never falls", async () => {
  const store = await standIn();
  await openCount(await store.connect(), 10, 0);
  const credits = process_(await store.connect(), { daily: 400, event: 400, plain: 0 });
  const [calls] = await Promise.all([made(credits, 40), openCount(await store.connect(), 100, 0)]);
  assert.equal(calls, 40);
  const stands = Number(store.kept.get(EVENT)!.value);
  assert.ok(stands >= 100 && stands <= 140, String(stands));
});

test("Q19 one file, several programs at once: nothing is counted twice or forgotten", async () => {
  const at = file();
  const counts = new URL("../src/counts.ts", import.meta.url).href;
  const adding = `import { FileCounts } from ${JSON.stringify(counts)}; const store = new FileCounts(${JSON.stringify(at)}); for (let i = 0; i < 60; i++) await store.add("a", 1, null);`;
  await Promise.all(Array.from({ length: 4 }, () => new Promise<void>((resolve, reject) => {
    execFile(process.execPath, ["--disable-warning=ExperimentalWarning", "--input-type=module", "-e", adding], (error) => (error ? reject(error) : resolve()));
  })));
  assert.equal(await new FileCounts(at).read("a"), 240);
  assert.ok(!existsSync(`${at}.lock`));
});

test("Q20 the reason that has no end wins: the event before the day, and the day before the visitor", async () => {
  const event = "the limited lookups in this event are used up";
  const day = "the limited lookups today are used up; they start again at midnight UTC";
  const thrown = async (credits: Credits) => credits.begin().then(() => null, (e: CallError & { startsAgain?: string | null }) => [e.message, e.startsAgain ?? null]);
  const store = new MemoryCounts();
  await openCount(store, 300, 60);
  const both = await start(store);
  assert.deepEqual(await both.credits.left(), { left: 0, why: event });
  assert.deepEqual([await both.credits.startsAgain(), await thrown(both.credits)], [null, [event, null]]);
  assert.equal((await both.get("/healthz")).body.paidLookups, `resting: ${event}`);
  const { body } = await both.get("/api/check?name=Zuvaqen");
  assert.deepEqual([body.checks.web.why, body.checks.web.startsAgain], [event, null]);
  assert.doesNotMatch(JSON.stringify(body.verdict), /midnight/);
  const list = (await both.get("/api/shortlist?names=Zuvaqen,Tolvarin")).body;
  assert.match(list.names[0].notRun, /in this event are used up/);
  assert.doesNotMatch(JSON.stringify(list), /midnight/);
  // Failures of the last day end too, so the event still wins, and of two ends the later one is told.
  const failed = Math.floor(Date.now() / HOUR);
  await store.add(`takenby:failed:${failed}`, 8, null);
  assert.deepEqual([(await both.credits.left()).why, await thrown(both.credits)], [event, [event, null]]);
  const daily = new MemoryCounts();
  await openCount(daily, 60, 60);
  const today = process_(daily);
  assert.equal((await thrown(today))![0], day);
  await daily.add(`takenby:failed:${failed}`, 8, null);
  const [why, again] = (await thrown(today))!;
  assert.match(why!, /failed in the last 24 hours/);
  assert.equal(again, new Date((failed + 25) * HOUR).toISOString());
  assert.deepEqual([(await today.left()).why, await today.startsAgain()], [why, again]);
  // The router's credits have no known end either.
  await daily.claim("takenby:out", null);
  assert.match((await thrown(today))![0]!, /credits at the router are used up/);

  // A visitor without a share left hears of the day or the event first.
  const visitor = async (credits: Credits) => purseOf("someone", new VisitorLimit(0), credits, false).checks.begin(0).then(() => "", (e: Error) => e.message);
  const room = new MemoryCounts();
  await openCount(room, 0);
  assert.match(await visitor(process_(room)), /^you have used your share/);
  const full = new MemoryCounts();
  await openCount(full, 60, 60);
  assert.equal(await visitor(process_(full)), day);
  const over = new MemoryCounts();
  await openCount(over, 300, 60);
  assert.equal(await visitor(process_(over)), event);
  assert.match(await visitor(process_(new MemoryCounts())), /is empty, so none is made/);
});

test("Q21 /healthz answers within about a second, however slow the store is", async () => {
  const slow = await standIn();
  await openCount(await slow.connect(), 0);
  const { get } = await start(await slow.connect());
  slow.faults.delayMs = 400; // each answer in time, and all of them together far too late
  const silent = await start(await (await standIn(true)).connect());
  for (const ask of [get, silent.get]) {
    const started = performance.now();
    const { status, body } = await ask("/healthz");
    assert.ok(performance.now() - started < 1400, `${performance.now() - started} ms`);
    assert.deepEqual([status, body.ok], [200, true]);
    assert.match(body.paidLookups, /^resting: the store that counts limited lookups does not answer/);
  }
  for (const text of ["README.md", "docs/DETAILS.md", "src/server.ts"].map((file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8"))) assert.doesNotMatch(text,/without asking any service|Asks no service/);
});

test("Q23 a folder that cannot be written closes paid calls, and /healthz says so", async () => {
  const at = file();
  const store = new FileCounts(at);
  await openCount(store, 0);
  const folder = join(at, "..");
  chmodSync(folder, 0o555);
  try {
    const { get } = await start(store);
    assert.match((await get("/healthz")).body.paidLookups, /^resting: our count of limited lookups cannot be read or written/);
    assert.match(store.problem!, /cannot be written/);
  } finally {
    chmodSync(folder, 0o755);
  }
  assert.equal(store.problem, null);
  rmSync(folder, { recursive: true });
});

const COMMAND = ["--disable-warning=ExperimentalWarning", new URL("../scripts/open-count.ts", import.meta.url).pathname];
const run = (args: string[], env: Record<string, string>, typed = "") => new Promise<{ code: number | null; said: string }>((resolve) => {
  const child = spawn(process.execPath, [...COMMAND, ...args], { env: { PATH: process.env.PATH, ...env } });
  let said = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => { said += chunk; });
  child.on("close", (code) => resolve({ code, said }));
  child.stdin.end(typed);
});

test("Q24 when the store's answer to the opening comes late, the command does not claim that nothing was opened", async () => {
  const store = await standIn();
  store.faults.late = "takenby:open"; // the read of the mark is in time below, the writing is not
  const late = await store.connect();
  const slowly: CountStore = {
    add: late.add.bind(late), release: late.release.bind(late), claim: late.claim.bind(late), replace: late.replace.bind(late), text: late.text.bind(late),
    read: async (key) => (store.kept.get(key) ? Number(store.kept.get(key)!.value) : undefined),
  };
  await assert.rejects(openCount(slowly, 12, 0), (e: Error) => e instanceof NotOpened && /not known whether the count is open now\. Run the command again/.test(e.message));
  assert.ok(store.kept.has(OPEN), "it was opened");
});

test("Q24 the store's address can be typed where nobody sees it, and is never printed", async () => {
  const store = await standIn();
  const asked = await run(["--used", "12", "--store"], {}, `${store.address}\n`);
  assert.equal(asked.code, 0, asked.said);
  assert.match(asked.said, /The count is open: 12 paid calls used in the event/);
  assert.equal(store.kept.get(EVENT)!.value, "12");
  const none = await run(["--used", "12", "--store"], {}, "\n");
  assert.equal(none.code, 1);
  assert.match(none.said, /No address was given, so nothing was opened/);
  for (const { said } of [asked, none]) assert.doesNotMatch(said, /redis:|127\.0\.0\.1/);
  const [readme, details] = ["README.md", "docs/DETAILS.md"].map((file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8")) as [string, string];
  assert.match(details, /npm run open-count -- --used 0 --store/);
  assert.doesNotMatch(readme + details,/COUNT_STORE_URL=redis/, "an address with a password does not belong into the shell's history");
});
