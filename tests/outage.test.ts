/** The router itself is down. No paid call is sent for a minute, then one goes first, and all failures of one outage count once. Over the real client and a stand-in on this computer. */
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import { Checker } from "../src/checker.ts";
import { type CountStore, MemoryCounts } from "../src/counts.ts";
import { Credits, dayCount, EVENT } from "../src/credits.ts";
import type { FullAnswer, FullShortlist } from "../src/server.ts";
import { failuresIn, GATE, HOUR } from "../src/gate.ts";
import { Heard } from "../src/heard.ts";
import { McpTools } from "../src/mcp.ts";
import { Planner } from "../src/planner.ts";
import { CallError, ROUTER_DOWN } from "../src/reliability.ts";
import { RouterClient } from "../src/router.ts";
import { createApp } from "../src/server.ts";
import { LIMITS } from "../src/settings.ts";
import { browser, found, type Page, pause } from "./browser.ts";
import { opened, recordedSearch, reply, type Sent, setup } from "./helpers.ts";
import { answerOf, PAID } from "./holders.ts";
import { type Does, standInRouter } from "./stand-in-router.ts";

const closing: (() => void)[] = [];
after(() => closing.forEach((close) => close()));

/** What is down. "calls": all but the searches. */
type Mode = "up" | "all" | "calls" | "paid";
/** The app at the public limits, before a router whose state may change. The clock of the counts may be put forward. */
async function world({ store, instances = 1 }: { store?: CountStore; instances?: number } = {}) {
  const w = { mode: "up" as Mode, ahead: 0, /** Called with each call. */ seen: (_: Sent) => {}, wait: async () => {} };
  const now = () => Date.now() + w.ahead;
  const counts = store ?? opened(new MemoryCounts(now));
  const router = await standInRouter(async (sent): Promise<Does | undefined> => {
    await w.wait();
    w.seen(sent);
    return w.mode === "calls" || (w.mode === "paid" && PAID.test(sent.route_id)) ? { router: 503 } : undefined;
  }, () => (w.mode === "all" ? 503 : undefined));
  const log: string[] = [];
  const bases: string[] = [];
  const start = async () => {
    const credits = new Credits(counts, LIMITS, now, GATE, (text) => log.push(text));
    const client = new RouterClient({ tools: new McpTools(router.address, "no real key"), credits, log: (text) => log.push(text) });
    const checker = new Checker({ router: client, planner: new Planner(client), cache: new AnswerCache(), spacingMs: 0 });
    const server = createApp({ checker, credits, counts, visitorCredits: LIMITS.visitor, visitorChecks: 100, addressHeader: "x-visitor" });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    closing.push(() => { server.closeAllConnections(); server.close(); });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    bases.push(base);
    return async <T = FullAnswer>(path: string, visitor = "203.0.113.1"): Promise<T> => (await (await fetch(`${base}${path}`, { headers: { "x-visitor": visitor } })).json()) as T;
  };
  closing.push(router.close);
  const gets = await Promise.all(Array.from({ length: instances }, start));
  return Object.assign(w, {
    get: gets[0]!, gets, start, log, base: bases[0]!, paid: () => router.paid().length,
    failures: async () => (await failuresIn(counts, now())).reduce((sum, { n }) => sum + n, 0),
    counted: async () => [(await counts.read(dayCount(now()).key)) ?? 0, (await counts.read(EVENT)) ?? 0],
  });
}
const ONE = "/api/check?name=Velmora";
const THREE = "/api/shortlist?names=Velmora,Zuvaqen,Marlowe";
const failed = (a: FullAnswer) => Object.values(a.checks).filter((c) => c.state === "failed");
/** The page has a sentence, a time and no number of an error for it. */
function saidWell(answer: FullAnswer): void {
  assert.ok(answer.outage && answer.outage.seconds > 50 && answer.outage.seconds <= 60, JSON.stringify(answer.outage));
  for (const c of failed(answer)) assert.ok(c.state === "failed" && c.why === ROUTER_DOWN && !c.resting, JSON.stringify(c));
  const { line, reason, rest, notRun } = answer.verdict;
  assert.doesNotMatch([line, reason, rest, notRun].join(" "), /503|error|24 hours/);
}

test("OT1 down for everything: one name, then three names and two visitors, use no failure, and nothing paid leaves", async () => {
  const w = await world();
  w.mode = "all";
  const answer = await w.get(ONE);
  saidWell(answer);
  assert.equal(answer.verdict.unchecked?.line, "Velmora could not be checked now. This says nothing about the name.");
  assert.equal(answer.verdict.unchecked?.reason, `The reason: ${ROUTER_DOWN}.`);
  const [list] = await Promise.all([w.get<FullShortlist>(THREE), w.get("/api/check?name=Tamberly", "203.0.113.2")]);
  assert.ok(list.outage && list.unchecked?.reason === `The reason: ${ROUTER_DOWN}.`);
  assert.deepEqual([w.paid(), await w.failures()], [0, 0]);
});

test("OT2 down for every call but not the searches: at most the paid calls that were on their way are used, and they count once", async () => {
  const w = await world();
  w.mode = "calls";
  saidWell(await w.get(ONE));
  assert.ok(w.paid() <= 2, `${w.paid()} paid calls`);
  assert.ok((await w.failures()) <= 1, `${await w.failures()}`);
});

test("OT3 down only for paid calls: what the free checks found stays, and one failure counts", async () => {
  const w = await world();
  w.mode = "paid";
  const answer = await w.get(ONE);
  saidWell(answer);
  for (const id of ["domains", "legal", "encyclopedia", "code"] as const) assert.equal(answer.checks[id].state, "answered", id);
  assert.ok(w.paid() >= 1 && w.paid() <= 2, `${w.paid()} paid calls, no second try and no spare`);
  assert.equal(await w.failures(), 1);
  assert.deepEqual(await w.counted(), [w.paid(), w.paid()], "each that was sent counts for the day and the event");
});

test("OT4 down halfway through a check: what was answered stays, and no more than one failure counts", async () => {
  const w = await world();
  let calls = 0;
  w.seen = () => { if (++calls === 3) w.mode = "all"; };
  const answer = await w.get(`${ONE}&kind=board%20game`);
  assert.ok(answer.outage);
  assert.ok(Object.values(answer.checks).some((c) => c.state === "answered"));
  assert.ok(w.paid() <= 5 && (await w.failures()) <= 1, `${w.paid()} paid, ${await w.failures()} failures`);

  // Down from the moment the first paid call is on its way: that one ends as it does, and no other is sent after it but those that were on their way too.
  const later = await world();
  later.seen = (sent) => { if (PAID.test(sent.route_id)) later.mode = "calls"; };
  assert.ok((await later.get(`${ONE}&kind=board%20game`)).outage);
  assert.ok(later.paid() >= 1 && later.paid() <= 5, `${later.paid()} paid`);
  assert.equal(await later.failures(), 1);
});

test("OT5 three names at once, and two visitors in the same second: one outage is one failure", async () => {
  const three = await world();
  three.mode = "paid";
  const list = await three.get<FullShortlist>(THREE);
  assert.ok(list.outage && list.names.every((n) => n.missing.length > 0));
  assert.ok(three.paid() <= 5, `${three.paid()} paid calls`);
  assert.equal(await three.failures(), 1);

  const two = await world();
  two.mode = "paid";
  await Promise.all([two.get(ONE), two.get("/api/check?name=Tamberly", "203.0.113.2")]);
  assert.ok(two.paid() <= 5, `${two.paid()} paid calls`);
  assert.equal(await two.failures(), 1);
  assert.deepEqual(await two.counted(), [two.paid(), two.paid()]);
});

test("OT6 up again after 30 seconds the pause still holds and asking again spends nothing; after 70 the rest is asked for, and only that", async () => {
  const w = await world();
  w.mode = "paid";
  await w.get(ONE);
  const before = w.paid();
  w.mode = "up";
  w.ahead = 30_000;
  const held = await w.get(`${ONE}&finish=1`);
  assert.equal(w.paid(), before, "pressed in the pause: zero paid calls");
  assert.ok(held.outage!.seconds > 20 && held.outage!.seconds <= 30, `${held.outage!.seconds}`);
  assert.match(await w.get<{ paidLookups: string }>("/healthz").then((h) => h.paidLookups), /paused: the router or some of the services behind it did not answer, since 2\d{3}-.+Z; one paid call goes first at 2\d{3}-/);

  w.ahead = 70_000;
  assert.match(await w.get<{ paidLookups: string }>("/healthz").then((h) => h.paidLookups), /the next paid call goes first, and the others follow when it is answered$/);
  const routes: string[] = [];
  let [running, most] = [0, 0];
  w.seen = (sent) => { routes.push(sent.route_id); running++; most = Math.max(most, running); };
  const whole = await w.get(`${ONE}&finish=1`);
  assert.deepEqual([failed(whole), whole.outage], [[], undefined]);
  assert.ok(routes.length > 0 && routes.every((route) => PAID.test(route)), `only what was missing: ${routes}`);
  assert.equal(await w.failures(), 1);
  assert.equal((await w.get<{ paidLookups: string }>("/healthz")).paidLookups, "open");
  assert.equal(w.log.filter((text) => /^Paid calls are answered again\.$/.test(text)).length, 1);
});

test("OT7 when the one that goes first fails too, the pause starts anew and the count does not rise; the others wait for it", async () => {
  const w = await world();
  w.mode = "paid";
  await w.get(ONE);
  for (let i = 1; i <= 10; i++) {
    const before = w.paid();
    w.ahead += 61_000;
    const [answer] = await Promise.all([w.get("/api/check?name=Tamberly"), w.get("/api/check?name=Quillhaven", "203.0.113.2"), w.get(THREE, "203.0.113.3")]);
    assert.equal(w.paid(), before + 1, `round ${i}: one goes first`);
    assert.ok(answer.outage!.seconds > 50);
  }
  assert.equal(await w.failures(), 1, "ten minutes of it do not close the paid part");
  assert.equal((await w.counted())[0], w.paid());
});

test("OT8 a second outage after an answered call counts as a second failure", async () => {
  const w = await world();
  w.mode = "paid";
  await w.get(ONE);
  w.mode = "up";
  w.ahead = 61_000;
  assert.equal((await w.get(ONE)).outage, undefined);
  assert.equal(await w.failures(), 1);
  w.mode = "paid";
  await Promise.all([w.get("/api/check?name=Tamberly"), w.get("/api/check?name=Quillhaven", "203.0.113.2")]);
  assert.equal(await w.failures(), 2);
});

test("OT9 two instances, and one started anew in the pause, send no burst: they share the pause and the one that goes first", async () => {
  const w = await world({ instances: 2 });
  w.mode = "paid";
  await w.gets[0]!(ONE);
  const before = w.paid();
  const anew = await w.start();
  await Promise.all([w.gets[1]!("/api/check?name=Tamberly"), anew("/api/check?name=Quillhaven", "203.0.113.2")]);
  assert.equal(w.paid(), before, "nothing in the pause");
  w.ahead = 61_000;
  await Promise.all([w.gets[1]!("/api/check?name=Tamberly"), anew("/api/check?name=Quillhaven", "203.0.113.2"), w.gets[0]!("/api/check?name=Orbelin", "203.0.113.3")]);
  assert.equal(w.paid(), before + 1, "and one after it, from all three");
  assert.equal(await w.failures(), 1);
});

test("OT10 an error of one service inside a good answer of the router keeps its second try and its spare, and starts no pause", async () => {
  const router = await standInRouter((sent) => (sent.route_id.startsWith("tavily") ? { service: reply(500, null) } : undefined));
  closing.push(router.close);
  const store = opened(new MemoryCounts());
  const credits = new Credits(store, LIMITS, undefined, GATE);
  const client = new RouterClient({ tools: new McpTools(router.address, "no real key"), credits });
  const checker = new Checker({ router: client, planner: new Planner(client), cache: new AnswerCache(), spacingMs: 0 });
  const { web } = (await checker.check((await import("../src/names.ts")).parseName("Velmora"))).checks;
  assert.equal(web.state, "answered");
  assert.equal(router.paid().filter((s) => s.route_id.startsWith("tavily")).length, 2);
  assert.equal(await client.outage(), null);
  assert.equal((await failuresIn(store, Date.now())).reduce((sum, { n }) => sum + n, 0), 2, "as before");
});

test("OT11 when 8 failures are the reason, that is what is said, also while the router is down", async () => {
  const store = opened(new MemoryCounts());
  await store.add(`takenby:failed:${Math.floor(Date.now() / HOUR)}`, 8, null);
  const w = await world({ store });
  w.mode = "calls";
  const answer = await w.get(ONE);
  assert.equal(w.paid(), 0);
  const { web } = answer.checks;
  assert.ok(web.state === "failed" && web.resting && /^8 failures of limited lookups were counted in the last 24 hours/.test(web.why), JSON.stringify(web));
});

/** The real app on a clock that runs 20 times as fast, before services of which some never answer. The clock of the counts may be put forward. */
async function hanging(never: RegExp, work: (h: { get: <T = FullAnswer>(path: string) => Promise<T>; health: () => Promise<string>; sent: Sent[]; failures: () => Promise<number>; later: (ms: number) => void; only: (never: RegExp) => void }) => Promise<void>): Promise<void> {
  const FASTER = 20;
  const { setTimeout: timer } = globalThis;
  const now = performance.now.bind(performance);
  let [ahead, silent] = [0, never];
  const clock = () => Date.now() + ahead;
  const store = opened(new MemoryCounts(clock));
  const credits = new Credits(store, LIMITS, clock, GATE);
  const { answerTo } = setup();
  const sent: Sent[] = [];
  const client = new RouterClient({ credits, tools: { run: async (tool, code) => {
    if (tool === "search") return recordedSearch(code);
    const call = JSON.parse(code.slice(code.indexOf("(", 12) + 1, -1)) as Sent;
    sent.push(call);
    return silent.test(call.route_id) ? new Promise(() => {}) : answerOf(call) ?? answerTo(call);
  } } });
  const checker = new Checker({ router: client, planner: new Planner(client), cache: new AnswerCache(), spacingMs: 0 });
  const server = createApp({ checker, credits, counts: store, visitorCredits: 1000, visitorChecks: 100 });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const get = async <T,>(path: string) => (await (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`)).json()) as T;
  const start = now();
  globalThis.setTimeout = Object.assign((run: (...args: unknown[]) => void, ms = 0, ...args: unknown[]) => timer(run, ms / FASTER, ...args), timer) as unknown as typeof setTimeout;
  performance.now = () => start + (now() - start) * FASTER;
  try {
    await work({ get, sent, health: async () => (await get<{ paidLookups: string }>("/healthz")).paidLookups, later: (ms) => { ahead += ms; }, only: (never) => { silent = never; },
      failures: async () => (await failuresIn(store, clock())).reduce((sum, { n }) => sum + n, 0) });
  } finally {
    globalThis.setTimeout = timer;
    performance.now = now;
    server.closeAllConnections();
    server.close();
  }
}
const calls = (sent: Sent[], service: string) => sent.filter((s) => s.route_id.startsWith(`${service}:`)).length;

test("OT14 only the first web search service hangs: the second one answers, no pause and no word about Produck, and paid calls rest at 8 failures with the true reason", () => hanging(/^tavily:/, async ({ get, health, sent, failures, later }) => {
  const list = await get<FullShortlist>(THREE);
  assert.equal(list.outage, undefined);
  assert.ok(calls(sent, "tavily") >= 3 && calls(sent, "exa") >= 3, `${calls(sent, "tavily")} and ${calls(sent, "exa")}`);
  const said = [JSON.stringify(list)];
  let rested = false;
  for (const name of ["Tamberly", "Quillhaven", "Orbelin", "Zindlebarn", "Farrowmere"]) {
    later(70_000);
    const before = await failures();
    const [timedOut, answered] = [calls(sent, "tavily"), calls(sent, "exa")];
    const answer = await get(`/api/check?name=${name}`);
    said.push(JSON.stringify(answer));
    assert.equal(answer.outage, undefined, name);
    assert.equal(await failures(), before + calls(sent, "tavily") - timedOut, "each time-out is a failure of its own");
    const { web } = answer.checks;
    if (before < 7) assert.ok(web.state === "answered" && calls(sent, "exa") > answered, `${name}: ${before} failures, ${JSON.stringify(web)}`);
    if (before >= 8) {
      rested = true;
      assert.ok(web.state === "failed" && web.resting && /^8 failures of limited lookups were counted in the last 24 hours \(an outage counts as one\), so we send no more/.test(web.why), JSON.stringify(web));
    }
    assert.doesNotMatch(await health(), /paused|no answer/, name);
  }
  assert.ok(rested);
  assert.equal(await failures(), 8);
  assert.match(await health(), /^resting: 8 failures of limited lookups were counted/);
  assert.doesNotMatch(said.join(), new RegExp(`${ROUTER_DOWN}|the router or some of the services behind it did not answer`));
}));

test("OT15 all paid calls hang: a pause and the true sentence, and all time-outs of the row are one failure, also those before it was clear", () => hanging(PAID, async ({ get, health, sent, failures, later, only }) => {
  const list = await get<FullShortlist>(THREE);
  assert.ok(list.outage && list.names.every((n) => n.missing.length > 0));
  assert.ok(JSON.stringify(list).includes(ROUTER_DOWN));
  assert.match(await health(), /paused: the router or some of the services behind it did not answer/);
  assert.ok(sent.filter((s) => PAID.test(s.route_id)).length >= 3);
  assert.equal(await failures(), 1);
  for (const name of ["Tamberly", "Quillhaven", "Orbelin", "Zindlebarn"]) {
    later(70_000);
    assert.ok((await get(`/api/check?name=${name}`)).outage, name);
    assert.equal(await failures(), 1, name);
  }
  only(/^$/);
  later(70_000);
  assert.equal((await get("/api/check?name=Farrowmere")).outage, undefined);
  assert.deepEqual([await health(), await failures()], ["open", 1]);
}));

test("OT17 when all paid calls hung and then only one service goes on hanging, the pauses end by themselves", () => hanging(PAID, async ({ get, health, later, only }) => {
  await get(ONE);
  assert.match(await health(), /paused/);
  only(/^tavily:/);
  let rounds = 0;
  for (; rounds < 5 && (await health()) !== "open"; rounds++) {
    later(70_000);
    await get(`/api/check?name=${["Tamberly", "Quillhaven", "Orbelin", "Zindlebarn", "Farrowmere"][rounds]}`);
  }
  assert.ok(rounds <= 4, `${rounds}: ${await health()}`);
}));

test("OT16 time-outs speak for the router when three in a row went to more than one service or to its search, never when one service alone is silent", () => {
  const late = new CallError("timeout", "no answer within 8 s");
  const last = (...to: string[]) => { const heard = new Heard(); return to.map((service) => heard.tell(service ? "paid" : "search", late, service)).at(-1); };
  assert.deepEqual([last("a", "a", "a", "a", "a"), last("a", "b"), last("a", "a", "b"), last("", "", ""), last("b", "a", "a", "a")], [false, false, true, true, false]);
});

const skip = found ? false : "no Chromium is installed here";
async function until(page: Page, what: string): Promise<void> {
  for (let i = 0; i < 400; i++) { if (await page.js(what)) return; await pause(25); }
  assert.fail(`never: ${what}; the page says: ${await page.js(`[...document.querySelectorAll("#outcome, #compared")].filter((n) => n.checkVisibility()).map((n) => n.innerText).join(" ## ").slice(0, 1500)`)}`);
}
const top = (id: string) => `Math.round(document.getElementById("${id}").getBoundingClientRect().top + scrollY)`;
/** A real press on the button. */
async function pressAgain(page: Page): Promise<void> {
  // The page brings a new answer up by itself. A visitor presses when it stands still.
  for (let still = 0, was = -1; still < 4; await pause(50)) { const now = await page.js(top("again")) - await page.js("Math.round(scrollY)"); still = now === was ? still + 1 : 0; was = now; }
  const [x, y] = await page.js(`(() => { const b = document.getElementById("again"); b.scrollIntoView({ block: "center", behavior: "instant" }); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  await page.press(x, y, 1);
}
const shown = (id: string) => `(document.getElementById("${id}").checkVisibility() ? document.getElementById("${id}").innerText : "")`;
/** The page's own clock goes forward too, so that nobody waits a minute. */
const LATER = "performance.now = ((now) => () => now() + 61_000)(performance.now.bind(performance))";

for (const width of [1280, 375, 320]) test(`OT12 at ${width} px "Try again" says when it can work, spends nothing before, and then brings the full result while what was found stays`, { skip }, async () => {
  const w = await world();
  w.mode = "paid";
  const page = await browser();
  try {
    await page.open(`${w.base}/?name=Velmora`, width, width === 375);
    await until(page, `${shown("outage")} !== ""`);
    assert.equal(await page.js(shown("outage-said")), `${ROUTER_DOWN}. That says nothing about the name.`);
    assert.equal(await page.js(shown("outage-parts")), "Checked: domains, the company register, the encyclopedia and code projects. Not checked: companies, web pages and the websites where such things are listed.");
    assert.match(await page.js(shown("again-when")), /^It can work from \d\d:\d\d:\d\d\.$/);
    const advice = await page.js(shown("verdict"));
    assert.match(advice, /^Avoid\. Velmora is already well known/);
    assert.doesNotMatch(await page.js(shown("outcome")), /503|24 hours/);
    assert.equal(await page.js(`document.documentElement.scrollWidth <= innerWidth && document.querySelectorAll("#outage button").length === 1`), true);

    // Too early: it says for how long, asks nobody, and nothing moves.
    const [before, at] = [w.paid(), await page.js(top("known"))];
    await pressAgain(page);
    await until(page, `/^Not yet/.test(${shown("again-when")})`);
    assert.match(await page.js(shown("again-when")), /^Not yet: it can work in \d\d seconds\. Nothing was used up\.$/);
    await pause(150);
    assert.deepEqual([w.paid(), await page.js(top("known"))], [before, at]);

    w.mode = "up";
    w.ahead = 61_000;
    w.wait = async () => { await pause(300); };
    const routes: string[] = [];
    w.seen = (sent) => routes.push(sent.route_id);
    await page.js(LATER);
    await pressAgain(page);
    await until(page, `/^Asking again for what is missing/.test(${shown("again-when")})`);
    await pause(150);
    assert.deepEqual([await page.js(shown("verdict")), await page.js(top("known"))], [advice, at], "what was found stays meanwhile");
    await until(page, `${shown("outage")} === "" && document.getElementById("step-said").textContent !== ""`);
    assert.match(await page.js(shown("verdict-rest")), /^All 6 checks answered\./);
    assert.equal(await page.js(`document.querySelectorAll('.tile[data-state="failed"], .tile[data-state="waiting"]').length`), 0);
    assert.ok(routes.length > 0 && routes.every((route) => PAID.test(route)), `only what was missing: ${routes}`);
    assert.equal(await w.failures(), 1);
  } finally {
    await page.close();
  }
});

test("OT13 in the comparison of three names the button asks again for what is missing, and when nothing at all answered too", { skip }, async () => {
  for (const mode of ["paid", "all"] as const) {
    const w = await world();
    w.mode = mode;
    const page = await browser();
    try {
      await page.open(`${w.base}/?names=Velmora,Zuvaqen,Tamberly`, 375);
      await until(page, `${shown("start")} !== ""`);
      await page.js(`document.getElementById("start").click()`);
      await until(page, `${shown("outage")} !== ""`);
      if (mode === "paid") assert.equal(await page.js(shown("outage-parts")), "Not checked for any of the names: companies and web pages.");
      else {
        assert.match(await page.js(shown("verdict")), /could not be checked now\. This says nothing about the names\.$/);
        assert.equal(await page.js(shown("outage-parts")), "Nothing was checked.");
        await until(page, `${shown("hero")} !== ""`); // the saved dated result stays under it
      }
      Object.assign(w, { mode: "up", ahead: 61_000 });
      await page.js(LATER);
      await page.js(`document.getElementById("again").click()`);
      await until(page, `${shown("outage")} === "" && ${shown("order")} !== "" && !/could not|Could not/.test(${shown("shortlist")})`);
      assert.match(await page.js(shown("shortlist")), /Velmora: Avoid\./, "what is drawn is seen");
      assert.equal(await page.js(shown("hero")), "", "the saved result went with the outage");
      assert.ok((await w.failures()) <= 1);
    } finally {
      await page.close();
    }
  }
});
