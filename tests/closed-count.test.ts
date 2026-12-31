/**
 * No working store, no paid call. A store that is empty, away or broken never gives a fresh allowance, whatever
 * is restarted: only a person opens a count. No service is asked here; all answers are recorded or invented.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { NotOpened, openCount } from "../scripts/open-count.ts";
import { type CountStore, countStore, FileCounts, MemoryCounts } from "../src/counts.ts";
import { Credits, EVENT, OPEN } from "../src/credits.ts";
import { GATE } from "../src/gate.ts";
import { CallError } from "../src/reliability.ts";
import { createApp } from "../src/server.ts";
import { setup } from "./helpers.ts";
import { standIn } from "./stand-in.ts";
import { ownFile } from "./temp.ts";

const DAY = 86_400_000;
const LIMITS = { daily: 60, event: 300, plain: 20 };
const PAID = /^(exa|tavily|firecrawl|companyenrich):/;
const isStop = (e: unknown) => e instanceof CallError && e.kind === "budget";
/** As main.ts makes it: one web process. */
const process_ = (store: CountStore, limits = LIMITS, now?: () => number) => new Credits(store, limits, now, GATE);

/** How many paid calls may go out, one after another. */
async function made(credits: Credits, most = 100): Promise<number> {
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
    return { status: response.status, body: response.headers.get("content-type")?.includes("json") ? await response.json() as any : await response.text() };
  };
  return { get, credits, paid: () => sent.filter((s) => PAID.test(s.route_id)).length };
}
const file = () => ownFile();
const COMMAND = "npm run open-count -- --used";

test("Q2 a store wiped while the app runs closes paid calls at once, and stays closed on every later day", async () => {
  const store = await standIn();
  let now = Date.now();
  const running = process_(await store.connect(), LIMITS, () => now);
  await openCount(await store.connect(), 0);
  assert.equal(await made(running, 7), 7);
  store.wipe();
  assert.equal(await made(running), 0);
  const { left, why, order } = await running.left();
  assert.deepEqual([left, why], [0, "our count of limited lookups is empty, so none is made until we have opened it again"]);
  assert.match(order!, /open-count -- --used 0 --store/);
  assert.equal(await running.startsAgain(), null, "nobody knows when");
  now += DAY;
  assert.equal(await made(running), 0, "nor on the next day");
  assert.equal(store.kept.get(OPEN), undefined, "the app never writes the mark");
});

test("Q2 wiped at any step on the way to a call: that call is not made, and the next one neither", async () => {
  const wipedAfterCounting: number[] = [];
  for (let at = 0; ; at++) {
    assert.ok(at < 200, "every step was tried");
    let step = 0;
    let countedBefore = false;
    let emptied = false;
    const inner = new MemoryCounts();
    let store: CountStore = inner;
    await openCount(inner, 0);
    const next = (key: string, adds = false) => {
      if (step++ === at) { store = new MemoryCounts(); emptied = true; }
      if (adds && key === EVENT && !emptied) countedBefore = true;
      return store;
    };
    const wiped: CountStore = {
      add: async (key, ...rest) => next(key, true).add(key, ...rest), read: async (key) => next(key).read(key),
      claim: async (key, until) => next(key).claim(key, until), release: async (key) => next(key).release(key), replace: async (changes) => next("").replace(changes), text: async (key) => next(key).text(key),
    };
    const credits = process_(wiped);
    const passed = await credits.begin().then(() => true, () => false);
    if (!emptied) {
      assert.ok(passed, "without a wipe it is made");
      break;
    }
    assert.ok(!passed, `step ${at}`);
    if (countedBefore) wipedAfterCounting.push(at);
    assert.equal(await made(credits), 0, `step ${at}: the next one is refused`);
    assert.equal(await store.read(OPEN), undefined);
  }
  assert.ok(wipedAfterCounting.length > 0, "the wipe also came after the count, or this test proves too little");
});

test("Q2 calls that were under way when the store was wiped do not give back into the empty one", async () => {
  const at = file();
  const store = new FileCounts(at);
  await openCount(store, 0);
  const credits = process_(store);
  const call = await credits.begin();
  rmSync(at);
  await call.end("not_run");
  assert.equal(store.problem, null, "no count below 0, which would read as a damaged file");
  assert.equal(await made(credits), 0);
});

test("Q4 a store wiped, and then the app restarted: nothing is given, not today and not later", async () => {
  const store = await standIn();
  await openCount(await store.connect(), 0);
  assert.equal(await made(process_(await store.connect()), 5), 5);
  store.wipe();
  for (const later of [0, DAY, 40 * DAY]) assert.equal(await made(process_(await store.connect(), LIMITS, () => Date.now() + later)), 0);
  // A person says how many were used, and it goes on from there.
  await openCount(await store.connect(), 297, 0);
  assert.equal(await made(process_(await store.connect())), 3);
});

test("Q5 a store that is down at the start, or takes connections and never answers: free checks only, and the page says why", async () => {
  const away = await standIn();
  const refusing = await away.connect();
  away.stop();
  const silent = await (await standIn(true)).connect();
  for (const store of [refusing, silent]) {
    const { get, paid } = await start(store);
    const { status, body } = await get("/api/check?name=Zuvaqen");
    assert.equal(status, 200);
    assert.equal(paid(), 0);
    for (const id of ["domains", "legal", "encyclopedia", "code"]) assert.equal(body.checks[id].state, "answered", id);
    for (const id of ["companies", "web"]) {
      assert.deepEqual([body.checks[id].state, body.checks[id].resting, body.checks[id].startsAgain], ["failed", true, null]);
      assert.equal(body.checks[id].why, "the store that counts limited lookups does not answer, so none is made until it does");
    }
    assert.match(body.verdict.notRun, /^Not checked: companies and web pages\. The reason: the store that counts limited lookups does not answer/);
    assert.notEqual(body.verdict.advice, "Take it");
  }
});

test("Q10 a store that goes down between two calls: the first is made, the second is not", async () => {
  const store = await standIn();
  await openCount(await store.connect(), 0);
  const credits = process_(await store.connect());
  const first = await credits.begin();
  store.stop();
  await first.end("ok");
  await assert.rejects(credits.begin(), (e: CallError) => isStop(e) && /does not answer, so none is made/.test(e.message));
  assert.equal(await made(credits), 0);
  assert.equal(await credits.mayTryAgain(), false);
});

test("Q11 ten restarts in a row with the store down make no paid call at all, whatever is set", async () => {
  Object.assign(process.env, { START_CREDITS: "3", FIRST_DAY: new Date().toISOString().slice(0, 10) });
  let paid = 0;
  for (let i = 0; i < 10; i++) {
    const store = await standIn();
    const down = await store.connect();
    store.stop();
    const app = await start(down);
    await app.get(`/api/check?name=Zuvaqen${"abcdefghij"[i]}`);
    paid += app.paid() + await made(app.credits);
  }
  assert.equal(paid, 0);
  for (const name of ["START_CREDITS", "FIRST_DAY"]) delete process.env[name];
  // The old settings are gone everywhere.
  const root = new URL("..", import.meta.url);
  const files = ["render.yaml", ".env.example", "README.md", "docs/DETAILS.md",...["src", "scripts"].flatMap((folder) => readdirSync(new URL(folder, root)).map((f) => `${folder}/${f}`))];
  for (const f of files) assert.doesNotMatch(readFileSync(new URL(f, root), "utf8"), /START_CREDITS|FIRST_DAY|takenby:since/, f);
});

test("Q12 a count is opened once; after that only a higher number is taken", async () => {
  const store = new MemoryCounts();
  assert.deepEqual(await openCount(store, 0), { used: 0, today: 0 });
  await assert.rejects(openCount(store, 0), (e: Error) => e instanceof NotOpened && /open already, with 0 paid calls used/.test(e.message));
  const credits = process_(store);
  assert.equal(await made(credits, 10), 10);
  for (const lower of [0, 9, 10]) await assert.rejects(openCount(store, lower), /with 10 paid calls used\. It can only be set to a higher number/);
  assert.equal(await made(credits, 1), 1, "a refusal changes nothing");
  assert.deepEqual(await openCount(store, 50), { used: 50, today: 50 });
  assert.equal((await credits.left()).left, 10, "of 60 a day");
  for (const [used, today] of [[-1], [1.5], [NaN], [60, 61]] as [number, number?][]) await assert.rejects(openCount(store, used, today), NotOpened);
  // A count from before this rule has numbers and no mark: closed, and never opened below them.
  const old = new MemoryCounts();
  await old.add(EVENT, 153, null);
  assert.equal(await made(process_(old)), 0);
  await assert.rejects(openCount(old, 0), /still holds a count of 153 paid calls/);
  assert.deepEqual(await openCount(old, 153), { used: 153, today: 0 });
  // Two people at the same moment: never lower than either said.
  const both = new MemoryCounts();
  await Promise.allSettled([openCount(both, 40), openCount(both, 90)]);
  assert.ok((await both.read(EVENT))! >= 90);
});

test("Q12 the command does the same from another computer, and never prints the store's address", async () => {
  const store = await standIn();
  const run = (args: string[], env: Record<string, string> = {}) => new Promise<{ code: number; said: string }>((resolve) => {
    execFile(process.execPath, ["--disable-warning=ExperimentalWarning", new URL("../scripts/open-count.ts", import.meta.url).pathname, ...args],
      { env: { PATH: process.env.PATH, COUNT_STORE_URL: store.address, ...env } }, (error, out, err) => resolve({ code: error ? Number(error.code) : 0, said: out + err }));
  });
  const nothing = await run([]);
  assert.deepEqual([nothing.code, /--used 0/.test(nothing.said), store.kept.size], [1, true, 0]);
  const first = await run(["--used", "12", "--today", "2"]);
  assert.deepEqual([first.code, first.said], [0, "The count is open: 12 paid calls used in the event, 2 of them today. A running server sees it at its next check.\n"]);
  const second = await run(["--used", "0"]);
  assert.equal(second.code, 1);
  assert.match(second.said, /open already, with 12 paid calls used/);
  const gone = await standIn();
  gone.stop();
  const answers = await Promise.all([run(["--used", "0"], { COUNT_STORE_URL: gone.address }), run(["--used", "0"], { COUNT_STORE_URL: "", NODE_ENV: "production" }), run(["--used", "x"]), run(["--usd", "0"])]);
  for (const { code } of answers) assert.equal(code, 1);
  assert.match(answers[0]!.said, /does not answer, so nothing was opened/);
  assert.match(answers[1]!.said, /COUNT_STORE_URL/);
  for (const { said } of [first, second, ...answers]) assert.doesNotMatch(said, /redis:|127\.0\.0\.1/);
});

test("Q13 fifty requests at the same moment with 5 calls left: 5 are made, never 6", async () => {
  // The step itself, from two processes with connections of their own, and with a file.
  const store = await standIn();
  await openCount(await store.connect(), 55);
  const two = [process_(await store.connect()), process_(await store.connect())];
  const all = await Promise.allSettled(Array.from({ length: 50 }, (_, i) => two[i % 2]!.spend()));
  assert.equal(all.filter((r) => r.status === "fulfilled").length, 5);
  assert.equal(store.kept.get(EVENT)!.value, "60");
  const kept = new FileCounts(file());
  await openCount(kept, 55);
  const local = process_(kept);
  assert.equal((await Promise.allSettled(Array.from({ length: 50 }, () => local.spend()))).filter((r) => r.status === "fulfilled").length, 5);
  // The whole way, from 50 web requests to what is sent to the router.
  const again = await standIn();
  await openCount(await again.connect(), 55);
  const { get, paid } = await start(await again.connect());
  const answers = await Promise.all(Array.from({ length: 50 }, (_, i) => get(`/api/check?name=Zuvaqen${String.fromCharCode(97 + (i % 26), 97 + Math.floor(i / 26))}`)));
  assert.ok(answers.every(({ status }) => status === 200));
  assert.equal(paid(), 5);
  assert.equal(again.kept.get(EVENT)!.value, "60");
});

test("Q14 on the hosted page a file is not a store, and an address that cannot be read stops nothing but paid calls", async () => {
  const at = file();
  await openCount(new FileCounts(at), 0);
  assert.ok(countStore({}, at) instanceof FileCounts);
  for (const env of [{ NODE_ENV: "production" }, { NODE_ENV: "production", COUNT_STORE_URL: " " }, { COUNT_STORE_URL: "not an address, with a secret" }, { COUNT_STORE_URL: "https://a.example/secret" }]) {
    const { get, credits, paid } = await start(countStore(env, at));
    assert.equal(await made(credits), 0);
    const { body } = await get("/api/check?name=Zuvaqen");
    assert.equal(paid(), 0);
    assert.equal(body.checks.web.why, "this server has no lasting store to count limited lookups in, so none is made");
    assert.doesNotMatch(JSON.stringify(body), /a secret|a\.example/);
  }
});

test("Q15 on one's own computer a missing, lost or damaged file closes paid calls and says how to open them", async () => {
  const at = file();
  const store = new FileCounts(at);
  const app = await start(store);
  const why = async () => (await app.get("/api/check?name=Zuvaqen")).body.checks.web.why as string;
  /** A visitor reads why, and only we read what to do. */
  const forUs = async (what: string) => {
    assert.doesNotMatch(await why(), /npm|--used|\.cache/, what);
    assert.ok((await app.get("/healthz")).body.paidLookups.includes(`${COMMAND} 0`), what);
  };
  await forUs("a new copy");
  assert.equal(app.paid(), 0);
  await openCount(store, 0);
  assert.equal(await made(app.credits, 4), 4);
  rmSync(at);
  assert.equal(await made(app.credits), 0, "lost");
  assert.match(await why(), /^our count of limited lookups is not open, so none is made until we have opened it$/);
  writeFileSync(at, "{ damaged");
  assert.equal(await made(app.credits), 0, "damaged");
  assert.match(await why(), /cannot be read or written, so none is made until we have repaired it$/);
  await forUs("damaged");
  assert.ok(store.problem!.includes(COMMAND), "the log says it too");
  await assert.rejects(openCount(store, 4), /cannot be read/);
  assert.equal(readFileSync(at, "utf8"), "{ damaged", "it is left for a person to look at");
  rmSync(at);
  await openCount(store, 4);
  assert.equal(await made(app.credits, 1), 1);
  assert.ok(existsSync(at));
});

test("Q16 /healthz stays green and says in one field whether paid lookups rest; the saved runs open whatever the store does", async () => {
  const none = countStore({ NODE_ENV: "production" });
  const empty = await standIn();
  const silent = await (await standIn(true)).connect();
  const used = new MemoryCounts();
  await openCount(used, 60);
  const states: [CountStore, RegExp][] = [[none, /^resting: this server has no lasting store/], [await empty.connect(), /^resting: our count .* is empty/], [silent, /^resting: the store .* does not answer/], [used, /^resting: the limited lookups today are used up/]];
  for (const [store, said] of states) {
    const { get } = await start(store);
    const { status, body } = await get("/healthz");
    assert.deepEqual([status, body.ok, Object.keys(body)], [200, true, ["ok", "paidLookups"]]);
    assert.match(body.paidLookups, said);
    for (const path of ["/", "/saved.json", "/saved-run", "/saved-run.json", "/caused-failure.json", "/saved-comparison.json", "/saved-one-kind.json", "/saved-other-kind.json"]) assert.equal((await get(path)).status, 200, path);
  }
  assert.equal(empty.commands.filter(([name]) => /^(SET|INCRBY|DEL)$/i.test(name!)).length, 0, "a look at /healthz writes nothing");
  // Within one look after a wipe, and green again once a person has opened it.
  const store = await standIn();
  const { get } = await start(await store.connect());
  await openCount(await store.connect(), 0);
  assert.equal((await get("/healthz")).body.paidLookups, "open");
  store.wipe();
  assert.match((await get("/healthz")).body.paidLookups, /^resting/);
  await openCount(await store.connect(), 10);
  assert.equal((await get("/healthz")).body.paidLookups, "open");
});
