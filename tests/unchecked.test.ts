/**
 * Nothing at all can be asked: five cases, each with a test of its own, over HTTP and on the page in a real browser. The
 * router is a small server on this computer that the real client speaks to. Nothing is paid.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { after, test, type TestContext } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import { CHECK_MS, Checker } from "../src/checker.ts";
import { MemoryCounts } from "../src/counts.ts";
import { Credits, EVENT } from "../src/credits.ts";
import { GATE } from "../src/gate.ts";
import { Heard } from "../src/heard.ts";
import { McpTools } from "../src/mcp.ts";
import { parseName } from "../src/names.ts";
import { Planner } from "../src/planner.ts";
import { errorFromStatus, outOfCredits, CallError } from "../src/reliability.ts";
import { RouterClient } from "../src/router.ts";
import { createApp, runCheck, type SavedRun } from "../src/server.ts";
import { LIMITS } from "../src/settings.ts";
import { judge } from "../src/verdict.ts";
import { browser, found } from "./browser.ts";
import { onClock, opened, recordedSearch, type Sent, setup } from "./helpers.ts";
import { answerOf, PAID } from "./holders.ts";
import { standInRouter } from "./stand-in-router.ts";
import { freePort, ownCopy } from "./temp.ts";

const sleep = globalThis.setTimeout;
/** Also real while a test has a faster clock. */
const pause = (ms: number) => new Promise((done) => sleep(done, ms));

const closing: (() => void)[] = [];
after(() => closing.forEach((close) => close()));

type Closed = NonNullable<Parameters<typeof standInRouter>[1]>;
interface App { base: string; log: string[] }
/** The app as main.ts makes it, before a router that treats everything alike. `closed.now` may change later. */
async function app(closed: Closed | undefined, does?: Parameters<typeof standInRouter>[0]) {
  const router = await standInRouter(does, closed);
  const log: string[] = [];
  const store = opened(new MemoryCounts());
  const credits = new Credits(store, LIMITS, undefined, GATE, (text) => log.push(text));
  let address = router.address;
  const client = new RouterClient({ tools: { run: (...call) => tools().run(...call) }, credits, log: (text) => log.push(text) });
  const open = new Map<string, McpTools>();
  const tools = () => { if (!open.has(address)) open.set(address, new McpTools(address, "no real key")); return open.get(address)!; };
  const checker = new Checker({ router: client, planner: new Planner(client), cache: new AnswerCache(), spacingMs: 0 });
  const server = createApp({ checker, credits, counts: store, visitorCredits: 1000, addressHeader: "x-visitor" });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  closing.push(() => { server.closeAllConnections(); server.close(); router.close(); });
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, log, store, router, moveTo: (other: string) => { address = other; } };
}
const get = async (base: string, path: string) => { const response = await fetch(`${base}${path}`); return { status: response.status, body: (await response.json()) as any }; };

const ONE = "name=Velmora";
const THREE = "names=Velmora,Zuvaqen,Marlowe";
const PLACES = "name=Velmora&places=shop.example,list.example";
const LINE = "Velmora could not be checked now. This says nothing about the name.";
const LINE_3 = "Velmora, Zuvaqen and Marlowe could not be checked now. This says nothing about the names.";
/** What only we have to do. A visitor never reads any of it. */
const FOR_US = /npm |PRODUCK_|COUNT_STORE|--used|\.cache|dashboard|your-key/;
const NOTHING_FOUND = /No exact (?:page|match) found|No holder found|\b0 of \d|\b0 checks|Take it|Look closer|is free\b|can be registered/;

const run = JSON.parse(readFileSync(new URL("../runs/one-kind.json", import.meta.url), "utf8")) as SavedRun;
const DAY = new Date(run.recordedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** All that must hold whatever the reason is. */
async function holds({ base, log }: App, { reason, health, logged }: { reason: RegExp; health: RegExp; logged: RegExp }): Promise<void> {
  const [one, three, places] = await Promise.all([get(base, `/api/check?${ONE}`), get(base, `/api/shortlist?${THREE}`), get(base, `/api/check?${PLACES}`)]);
  for (const [{ status, body }, line] of [[one, LINE], [three, LINE_3], [places, LINE]] as const) {
    const said = status === 503 ? body : body.verdict ?? body;
    assert.equal(said.unchecked.line, line);
    assert.match(said.unchecked.reason, reason);
    assert.equal(status === 503 ? body.error : body.why ?? `${said.line} ${said.reason}`, `${line} ${said.unchecked.reason}`);
    assert.doesNotMatch(JSON.stringify(body), FOR_US);
    if (status === 503) continue;
    // "No holder found", the word of a cell, must not stand there either.
    assert.doesNotMatch(JSON.stringify(body.names ?? said), NOTHING_FOUND);
    for (const { label, advice, notRun, missing } of body.names ?? [said]) assert.deepEqual([label, advice, notRun, missing.length], [null, null, null, 6]);
    assert.deepEqual([body.next, body.mayFinish, body.top?.length ?? 0], [undefined, undefined, 0]);
  }
  const { body } = await get(base, "/healthz");
  assert.equal(body.ok, true);
  assert.match(body.paidLookups, health);
  assert.doesNotMatch(body.paidLookups, /open$/);
  if (found) {
    const page = await browser();
    try {
      for (const width of [1280, 375]) for (const [query, line] of [[ONE, LINE], [THREE, LINE_3], [PLACES, LINE]] as const) await looksRight(page, base, width, query, line, reason);
      // Before anybody has typed, the saved results stand alone.
      await page.open(`${base}/`, 1280);
      await until(page, `!document.getElementById("hero").hidden && !document.getElementById("compared").hidden`);
      await pause(50);
      assert.deepEqual(await page.js(`[document.getElementById("notice").textContent, document.getElementById("outcome").hidden]`), ["", true]);
      assert.doesNotMatch(await page.js(`document.querySelector("main").innerText`), FOR_US);
    } finally {
      await page.close();
    }
  }
  assert.equal(log.join("\n").split("\n").filter((text) => logged.test(text)).length, 1, `once in the log: ${log.join("\n")}`);
}
type Page = Awaited<ReturnType<typeof browser>>;
async function until(page: Page, what: string): Promise<void> {
  for (let i = 0; i < 600; i++) { if (await page.js(what)) return; await pause(25); }
  assert.fail(`never: ${what}; the page says: ${await page.js(`document.querySelector("main").innerText.slice(0, 900)`)}`);
}
async function looksRight(page: Page, base: string, width: number, query: string, line: string, reason: RegExp): Promise<void> {
  const what = `${query} at ${width} px`;
  await page.open(`${base}/?${query}`, width);
  // A comparison says its price first, and waits for a press when something could be paid.
  await until(page, `(() => { const start = document.getElementById("start"); if (!document.getElementById("cost").hidden && !start.hidden) start.click(); return /could not be checked now/.test(document.getElementById("verdict").textContent) && !document.getElementById("hero").hidden && !document.getElementById("saved").hidden; })()`);
  await pause(50);
  const seen = await page.js(`(() => { const $ = (id) => document.getElementById(id); const shows = (id) => $(id).getClientRects().length > 0; return {
    head: $("verdict").innerText, under: $("verdict-rest").innerText, all: document.querySelector("main").innerText, outcome: $("outcome").innerText,
    order: [$("outcome"), $("hero"), $("compared")].map((n) => n.getBoundingClientRect().top), label: $("hero-label").innerText, saved: $("saved").textContent, folded: !$("compared").open,
    hero: ["hero-asked", "hero-found", "hero-how", "hero-sites", "hero-other"].map((id) => shows(id) && $(id).innerText.length > 10),
    hidden: ["known", "step", "say-kind", "kinds", "missing", "rest", "now", "basic-fold", "chosen-fold", "sites", "cost", "lines", "meaning", "ran", "not-run"].filter(shows), notice: $("notice").textContent, wide: document.documentElement.scrollWidth <= innerWidth, busy: $("go").disabled }; })()`);
  assert.equal(seen.head, line, what);
  assert.match(seen.under, reason, what);
  const own = `${seen.outcome} ${seen.notice}`;
  assert.doesNotMatch(own, NOTHING_FOUND, what);
  assert.doesNotMatch(seen.all, FOR_US, what);
  assert.doesNotMatch(seen.all, /No exact page found, but|0 of 6/, what);
  assert.deepEqual([seen.hidden, seen.notice, seen.wide, seen.busy, seen.folded], [[], "", true, false, true], what);
  // Each reason is said once.
  const sentences = own.split(/(?<=\.)\s+/).filter((s) => s.length > 20);
  assert.equal(new Set(sentences).size, sentences.length, `${what}: ${own}`);
  assert.equal(own.match(/refused access|are used up|gave no answer|did not answer|no key/g)?.length, 1, `${what}: ${own}`);
  // The saved result of the first screen stands under it in full.
  assert.deepEqual([seen.hero, seen.label], [[true, true, true, true, true], `Saved result, not live, ${DAY}`], what);
  assert.ok(seen.order[0] < seen.order[1] && seen.order[1] < seen.order[2], `${what}: ${seen.order}`);
}

const REFUSED = /^The reason: the router refused access \(401\)\. Every check goes through Produck’s router\.$/;
const HEALTH = /refused: the router refused access \(401\), since 2\d{3}-\d\d-\d\dT[\d:.]+Z$/;
const LOGGED = /No paid call can run: the router refused access \(401\)\. Look at the key \(PRODUCK_API_KEY\)/;

test("UC1 no key: started as it is, the page says that this server has none, and only the log and /healthz say how to add one", async () => {
  const folder = ownCopy("takenby-nokey-");
  const port = await freePort();
  const child = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", "src/main.ts"], { cwd: folder, stdio: ["ignore", "pipe", "pipe"], env: { PATH: process.env.PATH, PORT: String(port), NODE_OPTIONS: `--import=${new URL("only-local.ts", import.meta.url)}` } });
  const ended = new Promise((done) => child.once("exit", done));
  const log: string[] = [];
  for (const out of [child.stdout, child.stderr]) out.on("data", (part) => log.push(String(part)));
  try {
    for (let i = 0; !/no Produck key/.test(log.join("")); i++) { assert.ok(child.exitCode === null && i < 1000, log.join("")); await pause(20); }
    await holds({ base: `http://127.0.0.1:${port}`, log }, { reason: /^The reason: this server has no key for the router\. Every check goes through Produck’s router\.$/, health: /^resting: This copy has no Produck key, so it cannot check a new name\. To add one, start it with: PRODUCK_API_KEY=your-key npm start$/, logged: /start it with: PRODUCK_API_KEY=your-key npm start/ });
    assert.equal(existsSync(join(folder, ".cache/credits.json")), false, "nothing was counted");
  } finally {
    child.kill("SIGKILL");
    await ended;
  }
});

test("UC2 the key is refused at the connection (401)", async () => {
  await holds(await app(401), { reason: REFUSED, health: HEALTH, logged: LOGGED });
});

test("UC3 the credits are at 0: the router's own answer for it", async () => {
  await holds(await app({ answer: { result: null, error: { status: 402, code: "out_of_credits", message: "secret detail" } } }), {
    reason: /^The reason: our credits at the router are used up\. Every check goes through Produck’s router\.$/, health: /refused: our credits at the router are used up, since 2\d{3}-/, logged: /No paid call can run: our credits at the router are used up\./,
  });
});

test("UC4 the router takes the connection and never answers: the check ends within its time, and what the free checks found stays", async (t) => {
  await onFastClock(async () => {
    const hanging = await app("never");
    const from = performance.now();
    await get(hanging.base, `/api/shortlist?${THREE}`);
    // On this clock a busy computer costs whole seconds. The exact time is measured below.
    assert.ok(performance.now() - from < 32_000, `${performance.now() - from} ms for three names`);
    await holds(hanging, { reason: /^The reason: Produck, the service we search through, or some of the services behind it did not answer just now\.$/, health: /no answer: the router or some of the services behind it do not answer, since 2\d{3}-/, logged: /No paid call can run: the router or some of the services behind it do not answer\. None is sent for a while\./ });
  });
  // Nothing at all comes back; only the calls hang, with routes that are known; only the paid calls hang.
  for (const mode of ["all", "calls", "paid"] as const) {
    const { done, ms, sent } = await hangs(t, mode);
    assert.ok(ms <= CHECK_MS + 50, `${mode}: ${ms} ms`);
    if (mode !== "paid") {
      assert.deepEqual([done.verdict.line, done.verdict.reason], [LINE, "The reason: Produck, the service we search through, or some of the services behind it did not answer just now."], mode);
      if (mode === "all") assert.equal(sent.length, 0, "no paid call is sent when it could not end in time");
      continue;
    }
    for (const id of ["domains", "legal", "encyclopedia", "code"] as const) assert.equal(done.checks[id].state, "answered", id);
    assert.match(done.verdict.line, /^Avoid\. Velmora is already well known: Team chat software/);
    assert.match(done.verdict.rest, /^4 of 6 checks answered in full\./);
  }
});

test("UC5 a refusal inside the router's answer", async () => {
  await holds(await app({ answer: { result: null, error: { status: 401 } } }), { reason: REFUSED, health: HEALTH, logged: LOGGED });
});

/** One check on a made-up clock, over a router that never answers a part of the calls. */
async function hangs(t: TestContext, mode: "all" | "calls" | "paid") {
  const { answerTo } = setup();
  const sent: Sent[] = [];
  const credits = new Credits(opened(new MemoryCounts()), LIMITS, undefined, GATE);
  const never = new Promise<never>(() => {});
  const router = new RouterClient({ credits, tools: { run: async (tool, code) => {
    if (tool === "search") return mode === "all" ? never : recordedSearch(code);
    const call = JSON.parse(code.slice(code.indexOf("(", 12) + 1, -1)) as Sent;
    sent.push(call);
    return mode === "calls" || PAID.test(call.route_id) ? never : answerOf(call) ?? answerTo(call);
  } } });
  const checker = new Checker({ router, planner: new Planner(router), cache: new AnswerCache(), spacingMs: 0 });
  const name = parseName("Velmora");
  return { sent, ...(await onClock(t, () => { const plans = checker.plans(); return runCheck(checker, name, [], undefined, "", undefined, false, plans, checker.cost(name, [], undefined, plans)); })) };
}
/** Real servers and a real browser, and a clock that runs 20 times as fast, so nobody waits. */
async function onFastClock(work: () => Promise<void>): Promise<void> {
  const FASTER = 20;
  const { setTimeout: timer } = globalThis;
  const now = performance.now.bind(performance);
  const start = now();
  globalThis.setTimeout = Object.assign((run: (...args: unknown[]) => void, ms = 0, ...args: unknown[]) => timer(run, ms / FASTER, ...args), timer) as unknown as typeof setTimeout;
  performance.now = () => start + (now() - start) * FASTER;
  try {
    await work();
  } finally {
    globalThis.setTimeout = timer;
    performance.now = now;
  }
}

test("UC6 with one good answer all reads as before, also in a comparison in which another name got none", async () => {
  const { base } = await app(undefined, (sent) => (sent.route_id.startsWith("gleif") && /zuvaqen/i.test(JSON.stringify(sent)) ? undefined : { router: 401 }));
  const { body } = await get(base, "/api/check?name=Zuvaqen");
  assert.equal(body.verdict.line, "No exact page found, but domains, the encyclopedia, companies, code projects and web pages could not be checked.");
  assert.deepEqual([body.verdict.unchecked, body.verdict.advice, body.verdict.restsOn, body.verdict.rest], [undefined, "Look closer", 1, "1 of 6 checks answered in full."]);
  const list = (await get(base, "/api/shortlist?names=Zuvaqen,Velmora")).body;
  assert.deepEqual([list.unchecked, list.names[0].shown, list.names[1].line, list.names[1].rest.includes("0 of 6")], [undefined, "No exact page found", LINE, false]);
  assert.match(list.why, /^No winner: the names were not checked equally\./);
});

test("UC7 /healthz says since when we are refused and is open again after the next good answer; it closes nothing, opens nothing and asks nobody", async () => {
  const shut = await app(401);
  const { base, store, log } = shut;
  await get(base, "/api/check?name=Zuvaqen");
  const first = (await get(base, "/healthz")).body.paidLookups as string;
  assert.match(first, HEALTH);
  const counted = await store.read(EVENT);
  await get(base, "/api/check?name=Zuvaqena");
  assert.equal((await get(base, "/healthz")).body.paidLookups.split("since ")[1], first.split("since ")[1], "since the first refusal, not the last");
  assert.ok((await store.read(EVENT))! >= counted!, "checks are still tried");
  const works = await standInRouter();
  closing.push(works.close);
  shut.moveTo(works.address);
  const before = await store.read(EVENT);
  assert.match((await get(base, "/healthz")).body.paidLookups, HEALTH, "nothing has answered yet");
  assert.deepEqual([works.sent.length, await store.read(EVENT)], [0, before], "a look asks nobody and counts nothing");
  await get(base, "/api/check?name=Marlowe");
  assert.doesNotMatch((await get(base, "/healthz")).body.paidLookups, /refused:/);
  assert.equal(log.at(-1), "Calls through the router are answered again.");
});

test("UC8 what the last answers mean: a free answer does not open what is closed for paid calls, one refusing service or one slow call closes nothing", () => {
  const log: string[] = [];
  let at = 0;
  const heard = () => new Heard((text) => log.push(text), () => ++at);
  const outer = errorFromStatus(401, "outer");
  const inner = errorFromStatus(401, "inner");
  const late = new CallError("timeout", "no answer within 8 s");

  const plan = heard();
  plan.tell("search", null);
  plan.tell("paid", outer);
  plan.tell("free", null);
  plan.tell("search", null);
  assert.deepEqual(plan.trouble(), { kind: "refused", why: "the router refused access (401)", since: 1 }, "closed for paid calls only");
  plan.tell("paid", null);
  assert.equal(plan.trouble(), null);

  const key = heard();
  for (const channel of ["search", "free", "paid"] as const) key.tell(channel, outer);
  key.tell("search", null);
  assert.equal(key.trouble(), null, "all were refused for one reason, so any good answer ends it");

  const credits = heard();
  credits.tell("paid", outOfCredits());
  assert.equal(credits.trouble()!.why, "our credits at the router are used up");

  const services = heard();
  for (let i = 0; i < 4; i++) services.tell("paid", inner, "one");
  services.tell("free", inner, "other");
  assert.equal(services.trouble(), null, "one service alone");
  services.tell("paid", inner, "two");
  assert.equal(services.trouble()!.why, "the service refused access (401)");
  services.tell("paid", errorFromStatus(500, "inner"), "three");
  assert.notEqual(services.trouble(), null, "a fault is no good answer");
  services.tell("paid", null, "three");
  assert.equal(services.trouble(), null);

  const slow = heard();
  for (let i = 0; i < 2; i++) slow.tell("paid", late, "one");
  assert.equal(slow.trouble(), null);
  slow.tell("free", null);
  slow.tell("paid", late, "one");
  assert.equal(slow.trouble(), null, "one service alone, however often");
  slow.tell("paid", late, "two");
  assert.equal(slow.trouble()!.why, "the router or some of the paid services behind it do not answer");
  slow.tell("paid", errorFromStatus(500, "inner"));
  assert.equal(slow.trouble(), null);
});

test("UC9 reasons that differ are each said once, with what they stand behind; when it is the router itself, that is the whole reason", () => {
  const failed = (why: string) => ({ service: "", ms: 0, cached: false, state: "failed" as const, why });
  const reason = (free: string) => {
    const checks = Object.fromEntries((["domains", "legal", "encyclopedia", "companies", "code", "web"] as const).map((id) => [id, { id, ...failed(id === "companies" || id === "web" ? "8 failures of limited lookups were counted" : free) }]));
    return judge({ name: "Velmora", checks: checks as any, followUps: { meanings: null, repo: null, variants: null }, ran: [] }).reason;
  };
  assert.equal(reason("the service had an error (500)"), "For domains, the company register, the encyclopedia and code projects: the service had an error (500). For companies and web pages: 8 failures of limited lookups were counted.");
  assert.equal(reason("the router refused access (401)"), "The reason: the router refused access (401). Every check goes through Produck’s router.");
});
