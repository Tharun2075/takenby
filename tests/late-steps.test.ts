/** The two steps after the advice have time of their own. The whole server on a clock of ours, over invented answers that take as long as we say. */
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { after, test, type TestContext } from "node:test";
import { CHECK_MS, LATE_MS } from "../src/checker.ts";
import { comNext, kindNext } from "../src/page-lines.ts";
import { ROUTER_DOWN } from "../src/reliability.ts";
import type { FullAnswer, StreamLine } from "../src/server.ts";
import { KIND_SEARCH, onClock, reply, type Sent } from "./helpers.ts";
import { DEFAULTS, invented, pause, type WorldOptions } from "./holders.ts";

const open: { close(): void }[] = [];
after(() => open.forEach((w) => w.close()));
const HOST = "ludobase.example";
const KIND = "name=Zuvaqen&kind=board%20game";
const isKind = (s: Sent) => /^"[^"]+" board game$/.test(s.body?.query ?? "");
const isCom = (s: Sent) => /^https:\/\/[\w-]+\.com\/$/.test(s.body?.url ?? "") || (/^[\w-]+\.com$/.test(s.body?.includeDomains?.[0] ?? "") && s.body?.contents !== undefined);
const isRead = (s: Sent) => JSON.stringify(s.body ?? {}).includes(HOST);
const isPlace = (s: Sent) => /(?:board|game).*\.example$/.test((s.body?.include_domains ?? s.body?.includeDomains ?? [])[0] ?? "");
const isSites = (s: Sent) => / called /.test(s.body?.query ?? "");
const loaded = (title: string, url: string) => reply(200, { success: true, data: { markdown: "", metadata: { statusCode: 200, title, url } } });
const never = () => new Promise(() => {});

/** How long each thing takes, in ms. `Infinity` never answers. */
interface Slow { sites?: number; place?: number; search?: number; kind?: number; com?: number; read?: number; free?: number }
/** What a page finds in a real check: a slow search for the websites, two slow ones on them, and a .com that is held. */
const REAL: Required<Omit<Slow, "free">> = { sites: 7000, place: 6800, search: 5200, kind: 3000, com: 4000, read: 1500 };
const wait = (ms = 0) => (ms === Infinity ? never() : ms > 0 ? pause(ms) : undefined);

async function world(slow: Slow, options: WorldOptions = {}) {
  const w = await invented({
    limits: { daily: 1000, event: 1000, visitor: 1000 }, ...options,
    search: async (script) => { if (KIND_SEARCH.test(script)) await wait(slow.search); return options.search?.(script); },
    override: async (s) => {
      const own = await options.override?.(s);
      if (own !== undefined) return own;
      if (isCom(s)) return (await wait(slow.com), loaded("Zuvaqen: garden tools", "https://zuvaqen.com/"));
      if (isKind(s)) return (await wait(slow.kind), reply(200, { results: [{ title: "Zuvaqen", url: `https://${HOST}/zuvaqen`, content: "Zuvaqen is a board game for two to four players." }] }));
      if (isRead(s)) return (await wait(slow.read), loaded("Zuvaqen", `https://${HOST}/zuvaqen`));
      if (isSites(s)) return void (await wait(slow.sites));
      if (isPlace(s)) return void (await wait(slow.place));
      if (s.route_id.startsWith("vercel")) return reply(200, { results: s.body.domains.map((domain: string) => ({ domain, available: false })) });
      return void (await wait(slow.free));
    },
  });
  open.push(w);
  const sentAt: { at: number; what: string; s: Sent }[] = [];
  const push = w.sent.push.bind(w.sent);
  let began = 0;
  w.sent.push = (...all) => { for (const s of all) sentAt.push({ at: Math.round(performance.now() - began), what: isCom(s) ? "com" : isKind(s) ? "kind" : isRead(s) ? "read" : "", s }); return push(...all); };
  /** One check from its request to its end, on our clock, with the time of each line. `leaveAt` is when the visitor goes. */
  const run = async (t: TestContext, query = KIND, { leaveAt, streamed = true }: { leaveAt?: number; streamed?: boolean } = {}) => {
    const { left } = await w.credits.left();
    const lines: { at: number; line: StreamLine }[] = [];
    let [whole, ms] = ["", 0];
    await onClock(t, () => new Promise<void>((done) => {
      began = performance.now();
      const response = Object.assign(new EventEmitter(), {
        destroyed: false, writable: true, headersSent: false,
        writeHead: () => { response.headersSent = true; },
        write: (text: string) => { lines.push({ at: Math.round(performance.now() - began), line: JSON.parse(text) as StreamLine }); },
        // The clock runs on after the end, so that nothing sent or counted later is missed.
        end: (text = "") => { whole = text; ms = Math.round(performance.now() - began); response.writable = false; setTimeout(done, 3000); },
      });
      if (leaveAt !== undefined) setTimeout(() => { Object.assign(response, { destroyed: true, writable: false }); response.emit("close"); }, leaveAt);
      w.server.emit("request", { method: "GET", url: `/api/check?${query}`, headers: { ...(streamed && { accept: "application/x-ndjson" }), "x-visitor": "203.0.113.1" }, socket: {} }, response);
    }));
    const of = <T extends StreamLine["type"]>(type: T) => lines.find((l) => l.line.type === type) as { at: number; line: Extract<StreamLine, { type: T }> } | undefined;
    return { ms, lines, whole, sentAt, done: of("done"), kind: of("kind"), com: of("com"), counted: left - (await w.credits.left()).left };
  };
  return { ...w, run };
}
const saidOf = (r: { kind?: { line: Extract<StreamLine, { type: "kind" }> } | undefined }) => (r.kind?.line.result.said ?? []).map((ps) => ps.map((p) => (typeof p === "string" ? p : p.text)).join("")).join(" ");

const comOf = (r: { com?: { line: Extract<StreamLine, { type: "com" }> } | undefined }) => r.com?.line.result.said;
type Ran = Awaited<ReturnType<Awaited<ReturnType<typeof world>>["run"]>>;
const late = (r: Ran) => r.sentAt.flatMap(({ at, what }) => (what ? [{ at, what }] : []));
const NO_TIME = "there was no time left for it in this check";
/** Each call that was sent is counted once, and none was sent once the page had its end or without time for an answer. */
function isClean(r: Ran, paid: number, what: string) {
  assert.equal(r.counted, paid, `${what}: sent and counted`);
  assert.ok(late(r).every((s) => s.at <= r.ms), `${what}: ${JSON.stringify(late(r))}, the end at ${r.ms}`);
  assert.ok(r.lines.every((l) => l.at <= r.ms) && r.lines.at(-1)!.at === r.ms, `${what}: the last line is the end`);
  const [asking, over] = [r.lines.flatMap(({ line }) => (line.type === "asking" ? [line.id] : [])), r.lines.flatMap(({ line }) => (line.type === "over" ? [line.id] : []))];
  assert.deepEqual(asking.sort((a, b) => a - b), over.sort((a, b) => a - b), `${what}: nothing is left as under way`);
}

test("LT1 a slow day on which nothing fails: a place search of 6.8 s and a kind search of 5.2 s, and both late steps are sent and answered", async (t) => {
  const w = await world(REAL);
  const r = await w.run(t);
  // Less was left of the 18.5 s than the 5.5 that a paid call needs.
  assert.equal(r.done!.at, REAL.sites + REAL.place);
  assert.ok(CHECK_MS - r.done!.at < 5500);
  assert.deepEqual(late(r), [{ at: r.done!.at, what: "kind" }, { at: r.done!.at, what: "com" }, { at: r.done!.at + REAL.kind, what: "read" }], "side by side, at once");
  assert.equal(comOf(r), "zuvaqen.com opens a page titled “Zuvaqen: garden tools”.");
  assert.equal(saidOf(r), "It found ludobase.example, a page titled “Zuvaqen” that says it is a board game. We opened the page, and it works.");
  isClean(r, w.paid().length, "a slow day");
  // The whole JSON answer has the same. It is the other place from which they start.
  const other = await world(REAL);
  const json = await other.run(t, KIND, { streamed: false });
  const answer = JSON.parse(json.whole) as FullAnswer;
  assert.deepEqual([answer.followUps.com?.state, answer.followUps.kindAsked?.state, answer.verdict.advice, json.ms], ["answered", "answered", "Avoid", r.ms]);
});

test("LT2 the same when all of the 18.5 s are used up, also after the step for websites", async (t) => {
  const full = await world({ ...REAL, sites: 7000, place: 7000, free: 4500 });
  const r = await full.run(t);
  assert.equal(r.done!.at, CHECK_MS);
  assert.deepEqual([r.com!.line.result.state, r.kind!.line.result.state], ["answered", "answered"]);
  assert.ok(r.ms <= CHECK_MS + LATE_MS);
  isClean(r, full.paid().length, "all used");
  const step = await world({ ...REAL, sites: 7500, free: 1000 }, { override: (s) => (/chatlist|teamtools|softbarn/.test(JSON.stringify(s.body ?? {})) ? pause(6500).then(() => undefined) : /^"Velmora" team chat/.test(s.body?.query ?? "") ? pause(3000).then(() => reply(200, { results: [] })) : undefined) });
  const after = await step.run(t, "name=Velmora&step=1");
  const stepped = after.lines.find((l) => l.line.type === "step")!;
  console.log(`with the step: the advice at ${after.done!.at} ms, the step at ${stepped.at}, the end at ${after.ms}`);
  assert.ok(CHECK_MS - (stepped.at - after.done!.at) < 5500, `${stepped.at - after.done!.at}`);
  assert.deepEqual([after.com!.line.result.state, after.kind!.line.result.state], ["answered", "answered"]);
  isClean(after, step.paid().length, "after the step");
});

test("LT3 a service that hangs or is slow in a late step: at most 10 s more, all together, and each is said plainly", async (t) => {
  const cases: [string, Slow][] = [
    ["the question hangs", { kind: Infinity }], ["the .com hangs", { com: Infinity }], ["both hang", { kind: Infinity, com: Infinity }], ["the page read again hangs", { read: Infinity }],
    ...[[9000, 12_000], [12_000, 9000], [9000, 9000], [12_000, 12_000]].map(([kind, com]): [string, Slow] => [`both places take 7 s, the question ${kind! / 1000} s, the .com ${com! / 1000} s`, { place: 7000, kind: kind!, com: com! }]),
  ];
  for (const [what, slow] of cases) {
    const w = await world({ ...REAL, ...slow });
    const r = await w.run(t);
    console.log(`${what}: the advice at ${r.done!.at} ms, the end at ${r.ms}, ${r.ms - r.done!.at} ms after it`);
    assert.equal(r.done!.at, REAL.sites + (slow.place ?? REAL.place), `${what}: the advice does not wait`);
    assert.ok(r.ms <= r.done!.at + LATE_MS, `${what}: ${r.ms}`);
    isClean(r, w.paid().length, what);
    if (slow.kind) assert.equal(saidOf(r), "tavily did not answer it in time. That says nothing about the name.", what);
    if (slow.com === 9000) assert.equal(r.com!.line.result.state, "answered", what);
    else if (slow.com) assert.equal(comOf(r), "The page at zuvaqen.com could not be read: no answer within 10 s. That tells nothing about the name.", what);
    if (slow.kind || slow.read) assert.equal(r.kind!.line.changed, undefined, what);
  }
});

test("LT4 one after the other, when not enough is left for both: they share the 10 s, and what has no time keeps its sentence", async (t) => {
  // 7 are used before, so 3 are left, and both may cost 4.
  const w = await world({ ...REAL, kind: Infinity }, { limits: { daily: 1000, event: 1000, visitor: DEFAULTS.visitorPlain + 10 } });
  const r = await w.run(t);
  isClean(r, w.paid().length, "one after the other");
  assert.ok(r.ms <= r.done!.at + LATE_MS, `${r.ms}`);
  assert.deepEqual(late(r).map((s) => s.what), ["kind"], `${saidOf(r)} ${comOf(r)}`);
  assert.equal(saidOf(r), "tavily did not answer it in time. That says nothing about the name.");
  assert.equal(comOf(r), `The page at zuvaqen.com was not read: ${NO_TIME}. That tells nothing about the name.`);
});

test("LT5 no time is added while the router or a service behind it is silent, or paid calls are paused", async (t) => {
  const silent = await world({ ...REAL, place: Infinity });
  const r = await silent.run(t);
  assert.deepEqual([late(r), r.ms], [[], r.done!.at], "a service was silent, so both end at once");
  assert.equal(saidOf(r), `It was not put to anybody: ${NO_TIME}. That says nothing about the name.`);
  assert.equal(comOf(r), `The page at zuvaqen.com was not read: ${NO_TIME}. That tells nothing about the name.`);
  isClean(r, silent.paid().length, "a silent service");
  // The router answers nothing at all.
  let isDown = false; // the server found its routes before that
  const none = await world({}, { override: never, search: () => (isDown ? never() : undefined) });
  isDown = true;
  const down = await none.run(t);
  assert.ok(down.ms <= CHECK_MS + 100, `${down.ms}`);
  assert.deepEqual(late(down), []);
  // A pause that another check has begun.
  const paused = await world({ ...REAL, free: 4000 });
  await paused.credits.outage.begin("made by the test");
  const rest = await paused.run(t);
  assert.deepEqual([late(rest), paused.paid().length], [[], 0]);
  assert.ok(rest.ms <= CHECK_MS, `the free lookups of close names stay inside the time of the check: ${rest.ms}`);
  assert.equal(comOf(rest), `The page at zuvaqen.com was not read: ${ROUTER_DOWN}. That tells nothing about the name.`);
});

test("LT6 a visitor who leaves in the late part stops them: nothing more is sent, and each call is counted once", async (t) => {
  const w = await world(REAL, { override: (s) => (isCom(s) ? pause(REAL.com).then(() => reply(500, null)) : undefined) });
  const r = await w.run(t, KIND, { leaveAt: REAL.sites + REAL.place + 1000 });
  assert.deepEqual(late(r).map((s) => s.what), ["kind", "com"], "neither the page read again nor a second try");
  assert.equal(r.counted, w.paid().length);
  // With the visitor there, both would have been sent.
  const stays = await world(REAL, { override: (s) => (isCom(s) ? pause(REAL.com).then(() => reply(500, null)) : undefined) });
  assert.deepEqual(late(await stays.run(t)).map((s) => s.what), ["kind", "com", "read", "com"]);
});

test("LT7 the advice comes at the same moment whatever the late steps do, says that they still run, and is changed by a late finding with its reason", async (t) => {
  const at: number[] = [];
  for (const slow of [{ kind: 0, com: 0, read: 0 }, {}, { kind: Infinity, com: Infinity }]) {
    const r = await (await world({ ...REAL, ...slow })).run(t);
    const { reading, asking, name } = r.done!.line.answer;
    assert.deepEqual([comNext(reading!), kindNext(name, asking!)], ["We quote here what the page at zuvaqen.com calls itself, as soon as it is read. The advice does not wait for it.", "We put one more question to the web: is there a board game called Zuvaqen? The advice does not wait for it."]);
    at.push(r.done!.at);
  }
  assert.deepEqual(at, Array(3).fill(REAL.sites + REAL.place));
  const { kind, done } = await (await world(REAL)).run(t);
  assert.ok(kind!.at > CHECK_MS - 1000 && done!.line.answer.verdict.advice === "Look closer");
  assert.deepEqual([kind!.line.changed!.from, kind!.line.changed!.to, kind!.line.verdict.advice], ["Look closer", "Avoid", "Avoid"]);
  assert.equal(kind!.line.changed!.by.text, "ludobase.example has a page titled Zuvaqen that says it is a board game");
});

// ---- UK Companies House, a slow register -----------------------------------------

const target = (s: Sent): string => s.body?.url ?? s.body?.urls?.[0] ?? "";
const isUk = (s: Sent) => target(s).includes("company-information.service.gov.uk");
const isRegistry = (s: Sent) => target(s).startsWith("https://rdap.verisign.com/");
/** A page as the service that was asked gives it: one page, or a list of pages. */
const pageOf = (s: Sent, text: string) => reply(200, s.body.url ? { success: true, data: { markdown: text, metadata: { statusCode: 200, title: "", url: s.body.url } } } : { results: [{ url: target(s), title: "", raw_content: text }] });
const COMPANY = "### [ZUVAQEN LIMITED](/company/01234567)\n\n01234567 - Incorporated on 1 May 2001\n\n1 Invented Street, Testtown, ZZ1 1ZZ";
const ENTRY = JSON.stringify({ ldhName: "ZUVAQEN.COM", events: [{ eventAction: "registration", eventDate: "2001-05-01T00:00:00Z" }] });
/** `uk` answers call after call; the last one goes on. What gives nothing is the page with the company. */
async function withUk(slow: Slow, ...uk: ((s: Sent) => unknown)[]) {
  let n = 0;
  return world(slow, { override: async (s) => (isUk(s) ? (await uk[Math.min(n++, uk.length - 1)]!(s)) ?? pageOf(s, COMPANY) : isRegistry(s) ? pause(2800).then(() => pageOf(s, ENTRY)) : undefined) });
}
/** After a quick check more than 10 s are left, and on a slow day just these. */
const DAYS: [string, Slow, string][] = [["a quick check", { com: 2000 }, "name=Zuvaqen"], ["a slow day", REAL, KIND]];
const askedUk = (r: Ran) => r.sentAt.filter(({ s }) => isUk(s)).map(({ s }) => s.route_id.split(":")[0]);
const line = <T extends StreamLine["type"]>(r: Ran, type: T) => r.lines.find((l) => l.line.type === type)!.line as Extract<StreamLine, { type: T }>;
const ukSaid = (r: Ran) => line(r, "uk").result.said.map((ps) => ps.map((p) => (typeof p === "string" ? p : p.text)).join("")).join(" ");
const READ = /^ZUVAQEN LIMITED, company 01234567, registered 1 May 2001/;

for (const [day, slow, query] of DAYS) {
  for (const ms of [6000, 8000]) test(`LT8 ${day}, and the UK register answers after ${ms / 1000} s: it is read with one paid call, within the 10 s`, async (t) => {
    const w = await withUk(slow, () => pause(ms));
    const r = await w.run(t, query);
    assert.deepEqual(askedUk(r), ["firecrawl"]);
    assert.match(ukSaid(r), READ);
    assert.ok(r.ms <= r.done!.at + LATE_MS, `${r.ms - r.done!.at} ms after the advice`);
    isClean(r, w.paid().length, day);
  });
  test(`LT9 ${day}, and the UK register never answers: one paid call, the page says that it was not read and why, within the 10 s`, async (t) => {
    const w = await withUk(slow, never);
    const r = await w.run(t, query);
    assert.deepEqual(askedUk(r), ["firecrawl"]);
    assert.equal(ukSaid(r), "UK Companies House was not read: no answer within 9 s. That says nothing about the name.");
    const at = r.lines.find((l) => l.line.type === "uk")!.at - r.done!.at;
    console.log(`${day}: the UK register was given up ${at} ms after the advice, the end at ${r.ms - r.done!.at}`);
    assert.ok(at <= LATE_MS && r.ms <= r.done!.at + LATE_MS, `${at}, ${r.ms - r.done!.at}`);
    isClean(r, w.paid().length, day);
  });
  test(`LT10 ${day}, and the first service fails: early, a second call is made and read, also one that takes 5 s; late, nobody is paid for nothing`, async (t) => {
    const slowly = () => pause(5000);
    for (const [what, first, want] of [
      ["500 at once", () => reply(500, null), ["firecrawl", "firecrawl"]], ["400 at once", () => reply(400, null), ["firecrawl", "tavily"]], ["another shape at once", () => reply(200, { hello: 1 }), ["firecrawl", "tavily"]],
      ["400 after 3.5 s", () => pause(3500).then(() => reply(400, null)), ["firecrawl", "tavily"]],
    ] as [string, () => unknown, string[]][]) {
      const w = await withUk(slow, first, slowly);
      const r = await w.run(t, query);
      assert.deepEqual(askedUk(r), want, what);
      assert.match(ukSaid(r), READ, what);
      assert.ok(r.ms <= r.done!.at + LATE_MS, what);
      isClean(r, w.paid().length, what);
    }
    for (const status of [400, 500]) {
      const w = await withUk(slow, () => pause(5000).then(() => reply(status, null)), slowly);
      const r = await w.run(t, query);
      assert.deepEqual(askedUk(r), ["firecrawl"], `${status} after 5 s`);
      assert.match(ukSaid(r), /^UK Companies House was not read: .+\. That says nothing about the name\.$/);
      assert.ok(r.ms <= r.done!.at + LATE_MS);
      isClean(r, w.paid().length, `${status} after 5 s`);
    }
  });
  test(`LT11 ${day}: whatever the UK register does, the other late steps are sent at the same moment and answered, and the .com registry is read`, async (t) => {
    const seen = [];
    // With the page read again still under way when 5.5 s are left, the registry has no place. That was so before, with any register that takes more than 4 s.
    const others = { ...slow, ...(slow === REAL && { com: 3400, read: 500 }) };
    for (const uk of [() => undefined, () => pause(8000), never]) {
      const r = await (await withUk(others, uk)).run(t, query);
      assert.equal(line(r, "registry").result.state, "answered");
      const sent = late(r).map(({ at, what }) => [what, at - r.done!.at]);
      seen.push([sent, r.com!.at - r.done!.at, r.com!.line.result.state, r.kind && [r.kind.at - r.done!.at, r.kind.line.result.state]]);
    }
    console.log(`${day}: ${JSON.stringify(seen[0])}`);
    assert.deepEqual(seen.slice(1), [seen[0], seen[0]]);
  });
}
