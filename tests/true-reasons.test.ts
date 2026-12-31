/**
 * The count of paid calls after a third person tried to break it: a call that is given back never touches a number that a
 * person has just set, and a leftover lock file or a store that refuses to count is told as what it is. No service is
 * asked here.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { NotOpened, openCount } from "../scripts/open-count.ts";
import { type CountStore, FileCounts, MemoryCounts } from "../src/counts.ts";
import { Credits, dayCount, EVENT, OPEN } from "../src/credits.ts";
import { GATE } from "../src/gate.ts";
import { createApp } from "../src/server.ts";
import { setup } from "./helpers.ts";
import { standIn } from "./stand-in.ts";
import { ownFile } from "./temp.ts";

const LIMITS = { daily: 200, event: 300, plain: 20 };
const file = () => ownFile();
/** The number of a process that has ended. */
const gone = () => spawnSync(process.execPath, ["-e", ""]).pid;
const creditsOn =(store: CountStore, now?: () => number) => new Credits(store, LIMITS, now, GATE);
/** The three kinds of store, each as one that a server and a person share. */
const STORES: [string, () => Promise<[CountStore, CountStore]>][] = [
  ["memory", async () => { const store = new MemoryCounts(); return [store, store]; }],
  ["file", async () => { const at = file(); return [new FileCounts(at), new FileCounts(at)]; }],
  ["outside store", async () => { const store = await standIn(); return [await store.connect(), await store.connect()]; }],
];
/** Passes every step on, and does something before or after one of them. */
function around(store: CountStore, more: Partial<CountStore>): CountStore {
  return {
    add: store.add.bind(store), read: store.read.bind(store), claim: store.claim.bind(store), release: store.release.bind(store), replace: store.replace.bind(store), text: store.text.bind(store), ...more,
  };
}
const open: { close(): void }[] = [];
after(() => open.forEach((s) => s.close()));
async function start(store: CountStore) {
  const credits = creditsOn(store);
  const { checker, sent } = setup({ credits });
  const server = createApp({ checker, credits, counts: store, visitorCredits: 1000 });
  open.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const get = async (path: string) => {
    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`);
    return { status: response.status, body: await response.json() as any };
  };
  return { get, credits, paid: () => sent.filter((s) => /^(exa|tavily|firecrawl|companyenrich):/.test(s.route_id)).length };
}

// ---- A number that a person has just set ------------------------------------

test("Q25 a call that is given back while a person raises the count never lowers the new number, and the count stays open", async () => {
  for (const [what, make] of STORES) {
    for (const how of ["not_run", "empty"] as const) {
      const [servers, persons] = await make();
      await openCount(persons, 41, 0);
      const call = await creditsOn(servers).begin();
      assert.equal(await persons.read(EVENT), 42);
      // It ends after the number was written and before it is read again.
      const during = around(persons, { replace: async (changes) => {
        const done = await persons.replace(changes);
        await call.end(how);
        return done;
      } });
      assert.equal((await openCount(during, 170)).used, 170, `${what}, ${how}`);
      assert.deepEqual([await persons.read(EVENT), (await persons.read(OPEN)) !== undefined], [170, true], `${what}, ${how}`);
    }
  }
});

test("Q25 the same for a call under way that ends much later, and for one that found no room", async () => {
  for (const [what, make] of STORES) {
    const [servers, persons] = await make();
    await openCount(persons, 41, 0);
    const late = await creditsOn(servers).begin();
    await openCount(persons, 170, 0);
    await late.end("not_run");
    // Of today's it was one when the person came, and it stays one: too high is safe.
    assert.deepEqual([await persons.read(EVENT), await persons.read(dayCount(Date.now()).key)], [170, 1], what);

    // Full: the call is counted, does not fit and is taken off again. The person comes in between.
    const [server, person] = await make();
    await openCount(person, 300, 0);
    let raised = false;
    const between = around(server, { add: async (key, n, ...rest) => {
      const total = await server.add(key, n, ...rest);
      if (key === EVENT && n > 0 && !raised) {
        raised = true;
        await openCount(person, 310);
      }
      return total;
    } });
    await assert.rejects(creditsOn(between).spend());
    assert.ok(raised && (await person.read(EVENT))! >= 310, `${what}: ${await person.read(EVENT)}`);
  }
});

test("Q25 a store that was emptied and opened again gets nothing back from a call of before", async () => {
  const store = new MemoryCounts();
  await openCount(store, 41, 0);
  const call = await creditsOn(store).begin();
  for (const key of [OPEN, EVENT, dayCount(Date.now()).key]) await store.release(key);
  await new Promise((resolve) => setTimeout(resolve, 5)); // nobody opens it twice within a millisecond
  await openCount(store, 42);
  await call.end("not_run");
  assert.deepEqual([await store.read(EVENT), await store.read(dayCount(Date.now()).key)], [42, 42]);
});

test("Q25 without a person in between a call that was not made is given back whole, on the day it was counted", async () => {
  for (const [what, make] of STORES) {
    const [store] = await make();
    await openCount(store, 10, 3);
    const credits = creditsOn(store);
    const calls = await Promise.all(Array.from({ length: 4 }, () => credits.begin(false, 2000)));
    await Promise.all(calls.map((c) => c.end("not_run")));
    assert.deepEqual([await store.read(EVENT), await store.read(dayCount(Date.now()).key)], [10, 3], what);
  }
  let now = Date.parse("2026-12-30T23:59:58Z");
  const store = new MemoryCounts(() => now);
  await openCount(store, 5, 5, now);
  const credits = creditsOn(store, () => now);
  const call = await credits.begin();
  now += 4000;
  await credits.spend(); // the first of the new day
  await call.end("not_run");
  assert.deepEqual([await store.read(EVENT), await store.read(dayCount(now).key)], [6, 1], "a call of yesterday is not taken off today");
});

// ---- A lock file that was left behind ----------------------------------------

test("Q26 a lock file left behind is told as the reason, by its name, in /healthz, in the log and by the command, and the page only says that the count is locked", async () => {
  const at = file();
  const store = new FileCounts(at);
  await openCount(store, 0);
  const { get, credits, paid } = await start(store);
  assert.equal((await get("/healthz")).body.paidLookups, "open");
  writeFileSync(`${at}.lock`, String(gone()));
  // A running call holds it for a moment. That is no fault.
  assert.deepEqual([(await get("/healthz")).body.paidLookups, store.problem], ["open", null]);
  const old = new Date(Date.now() - 60_000);
  utimesSync(`${at}.lock`, old, old);
  const health = await get("/healthz");
  assert.equal(health.status, 200);
  assert.match(health.body.paidLookups, /^resting: our count of limited lookups is locked, so none is made until we have unlocked it\. The lock file, .*credits\.json\.lock, was left behind by a program that stopped\. Delete that file if no other TakenBy is running\.$/);
  assert.equal((await credits.left()).left, 0);
  assert.match(store.problem!, /credits\.json\.lock was left behind/);
  const { body } = await get("/api/check?name=Zuvaqen");
  assert.match(body.verdict.notRun, /is locked, so none is made until we have unlocked it/);
  assert.doesNotMatch(JSON.stringify(body), /credits\.json|Delete|move it away/, "what we have to do is not told to a visitor");
  assert.doesNotMatch(health.body.paidLookups, /move it away/, "the count itself is whole");
  assert.equal(paid(), 0);
  await assert.rejects(openCount(new FileCounts(at), 5), (e: Error) => /credits\.json\.lock was left behind/.test(e.message));
  assert.match(readFileSync(new URL("../docs/DETAILS.md", import.meta.url), "utf8"), /credits\.json\.lock/);
});

test("Q28 a lock that a living process holds for longer than a moment is not called left behind, nobody deletes it, and it opens again by itself", async () => {
  const at = file();
  const store = new FileCounts(at);
  await openCount(store, 0);
  const { get, paid } = await start(store);
  const lock = `${at}.lock`;
  const old = new Date(Date.now() - 60_000);
  const seen = async (holder: string) => {
    writeFileSync(lock, holder);
    utimesSync(lock, old, old);
    const { status, body } = await get("/healthz");
    assert.equal(status, 200);
    await get("/api/check?name=Zuvaqen");
    assert.equal(paid(), 0);
    assert.equal(readFileSync(lock, "utf8"), holder, "never deleted by us");
    return body.paidLookups as string;
  };
  assert.match(await seen(String(gone())), /credits\.json\.lock, was left behind by a program that stopped/);
  const held = await seen(String(process.pid));
  assert.match(held, new RegExp(`^resting: another program holds our count of limited lookups, so none is made until it lets go\\. The lock file, .*credits\\.json\\.lock, has been held for longer than a moment by process ${process.pid}, which still runs\\. Delete that file only if process ${process.pid} is no TakenBy\\.$`));
  assert.doesNotMatch(held, /left behind|stopped/);
  // Nobody can tell whose it is.
  assert.doesNotMatch(await seen(""), /was left behind by a program that stopped|still runs/);
  rmSync(lock);
  assert.equal((await get("/healthz")).body.paidLookups, "open");
  await get("/api/check?name=Zuvaqena");
  assert.ok(paid() > 0);
});

test("Q28 a lock says which process holds it", async () => {
  const at = file();
  let inside = "";
  class Watched extends FileCounts {
    protected override save(kept: Parameters<FileCounts["save"]>[0]): void {
      inside = readFileSync(`${at}.lock`, "utf8");
      super.save(kept);
    }
  }
  await openCount(new Watched(at), 0);
  assert.equal(inside, String(process.pid));
});

// ---- A store that answers and refuses ------------------------------------------

test("Q27 a store that refuses to count is told as that: /healthz is not open, and nobody is told to wait", async (t) => {
  const today = dayCount(Date.now()).key;
  const cases: [string, string, (s: Awaited<ReturnType<typeof standIn>>) => void][] = [
    ["scripts forbidden", "NOPERM", (s) => { s.faults.refuse = "NOPERM User default has no permissions to run the 'eval' command"; }],
    ["no memory left", "OOM", (s) => { s.faults.refuse = "OOM command not allowed when used memory > 'maxmemory'."; }],
    ["a number in another form", "ERR", (s) => { s.kept.set(EVENT, { value: "007", until: Infinity }); }],
    ["the day's in another form", "ERR", (s) => { s.kept.set(today, { value: "007", until: Infinity }); }],
    ["a list instead of a number", "WRONGTYPE", (s) => { s.faults.list = EVENT; }],
    ["a list instead of the day's", "WRONGTYPE", (s) => { s.faults.list = today; }],
    ["a list instead of the mark", "WRONGTYPE", (s) => { s.faults.list = OPEN; }],
  ];
  for (const [what, word, spoil] of cases) {
    const store = await standIn();
    await openCount(await store.connect(), 7, 7);
    const { get, paid } = await start(await store.connect());
    assert.equal((await get("/healthz")).body.paidLookups, "open", what);
    spoil(store);
    const log = t.mock.method(console, "error", () => {});
    const health = await get("/healthz");
    const { body } = await get("/api/check?name=Zuvaqen");
    const said = log.mock.calls.map((c) => c.arguments.join(" "));
    log.mock.restore();
    assert.equal(health.status, 200, what);
    assert.match(health.body.paidLookups, /^resting: the store that counts limited lookups refuses to count, so none is made\. Waiting does not help/, what);
    assert.match(body.checks.web.why, /refuses to count/, what);
    assert.equal(body.checks.web.startsAgain, null, what);
    assert.doesNotMatch(JSON.stringify(body.verdict), /until it does|does not answer/, what);
    assert.equal(paid(), 0, what);
    assert.equal(said.length, 1, `${what}: ${said.join(" | ")}`);
    assert.match(said[0]!, new RegExp(`refuses to count \\(${word}\\)`), what);
    assert.doesNotMatch(said[0]!, /redis:|127\.0\.0\.1|'eval'/, what);
  }
});

test("Q27 it opens again by itself once the store counts, and one that is only busy is not called broken", async (t) => {
  const store = await standIn();
  await openCount(await store.connect(), 7, 7);
  const { get, paid } = await start(await store.connect());
  const log = t.mock.method(console, "error", () => {});
  store.faults.refuse = "NOPERM no";
  await get("/healthz");
  store.faults.refuse = "BUSY the store is busy running a script";
  assert.match((await get("/healthz")).body.paidLookups, /does not answer, so none is made until it does/);
  store.faults.refuse = "";
  assert.equal((await get("/healthz")).body.paidLookups, "open");
  await get("/api/check?name=Zuvaqen");
  assert.ok(paid() > 0);
  log.mock.restore();
});

test("Q27 a look at the count writes nothing into it, and the command names the refusal", async (t) => {
  const store = await standIn();
  await openCount(await store.connect(), 7, 7);
  const { get } = await start(await store.connect());
  const before = JSON.stringify([...store.kept]);
  await get("/healthz");
  assert.equal(JSON.stringify([...store.kept]), before);
  const empty = await standIn();
  await (await start(await empty.connect())).get("/healthz");
  assert.equal(empty.kept.size, 0);
  const log = t.mock.method(console, "error", () => {});
  store.faults.refuse = "NOPERM no";
  await assert.rejects(openCount(await store.connect(), 50), (e: Error) => !(e instanceof NotOpened) && /refuses to count \(NOPERM\)/.test(e.message));
  log.mock.restore();
});
