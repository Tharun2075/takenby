/** A refusal is not hidden by a second try that never began, and what only had to wait is asked for once more by the page. No service is asked here. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import { Checker } from "../src/checker.ts";
import { MemoryCounts } from "../src/counts.ts";
import { Credits } from "../src/credits.ts";
import type { Answer, CallRow } from "../src/facts.ts";
import { FINISHING, finishOnce, joined, joinedList, type MayFinish, onlyWaited } from "../src/finish.ts";
import { NO_TURN } from "../src/gate.ts";
import { sitesSaid } from "../src/kind.ts";
import { parseName } from "../src/names.ts";
import { Planner } from "../src/planner.ts";
import { CallError } from "../src/reliability.ts";
import { RouterClient } from "../src/router.ts";
import { type AppOptions, createApp, type FullAnswer, type FullShortlist, type StreamLine } from "../src/server.ts";
import { judge } from "../src/verdict.ts";
import { opened, recordedSearch, reply, type Sent, setup } from "./helpers.ts";

const PAID = /^(exa|tavily|firecrawl|companyenrich):/;
const HOUR = 3_600_000;
const LIMITS = { daily: 1000, event: 1000 };
const NAME = parseName("Zuvaqen");
const { answerTo } = setup();
const open: { close(): void }[] = [];
after(() => open.forEach((s) => s.close()));

// ---- 1. A refusal must not be hidden --------------------------------------

const BAD: [string, () => unknown, string, RegExp][] = [
  ["429", () => reply(429, null), "rate_limited", /^tavily is limiting us \(429\)$/],
  ["500", () => reply(500, null), "server_error", /^the service had an error \(500\)$/],
  ["time-out", () => new Promise(() => {}), "timeout", /^no answer within /],
];
const failuresKept = async (store: MemoryCounts) => (await store.read(`takenby:failed:${Math.floor(Date.now() / HOUR)}`)) ?? 0;

test("R11 a second try that never began does not hide what the first one met: a 429, a 500 and a time-out, without a turn and at our own limit", async () => {
  for (const [what, answer, kind, why] of BAD) for (const reason of ["busy", "budget"] as const) {
    const store = new MemoryCounts();
    const credits = new Credits(opened(store), { daily: reason === "budget" ? 1 : 1000, event: 1000 }, Date.now, { atOnce: 1, balance: 1000 });
    let sent = 0;
    // Between the two tries another visitor takes the only turn.
    const sleep = async () => { if (reason === "busy") await credits.begin(); };
    const router = new RouterClient({ credits, policy: { sleep }, tools: { run: async () => { sent++; return answer(); } } });
    const call = router.call({ service: "tavily", routeId: "tavily:post:/search", timeoutMs: 30, paid: true, until: performance.now() + 6000 });
    await assert.rejects(call, (e: CallError) => {
      assert.equal(e.kind, kind, `${what}, ${reason}`);
      assert.match(e.message, why);
      assert.deepEqual(e.attempts.map((a) => a.outcome), [kind, reason], "all attempts are in it");
      assert.deepEqual([e.paid, e.unsent, e.noMorePaid], [1, false, false]);
      return true;
    });
    assert.equal(sent, 1);
    assert.equal(await failuresKept(store), 1, `${what}: the first try goes on counting as a failed paid call`);
  }
});

test("R11 the visitor reads the refusal, also when the next service was the one that got no turn or met our limit", async () => {
  for (const reason of ["busy", "budget"] as const) for (const from of [1, 2]) {
    // The web check's first paid call is sent; from then on none is. With `from` 2 its second try is sent too.
    let calls = 0;
    const begin = async () => {
      if (calls >= from) throw new CallError(reason, reason === "busy" ? NO_TURN : "today's limited lookups are used up");
      calls++;
      return { end: async () => {} };
    };
    const { checker, sent } = setup({ credits: { begin } as unknown as Credits, override: (s: Sent) => (s.route_id.startsWith("tavily") ? reply(429, null) : undefined), cache: await without("web") });
    const answer = await checker.check(NAME);
    const { web } = answer.checks;
    assert.equal(sent.filter((s) => PAID.test(s.route_id)).length, from);
    assert.ok(web.state === "failed");
    assert.deepEqual([web.why, web.notRun, web.waited, web.resting], ["tavily is limiting us (429)", undefined, undefined, undefined], `${reason}, ${from}`);
    // The new question after it is another one, and may say so of itself.
    assert.doesNotMatch(JSON.stringify({ ...judge(answer), missing: [] }), /at once|used up/);
    assert.equal(judge(answer).advice, "Look closer");
  }
});

test("R11 our own limit of one visitor still leaves another one, who asks the same, their own try", async () => {
  let calls = 0;
  const begins = (most: number) => ({ begin: async () => {
    if (calls >= most) throw new CallError("budget", "this visitor has no more");
    calls++;
    return { end: async () => {} };
  }, broke: async () => {}, mayTryAgain: async () => true });
  const { checker } = setup({ override: (s) => (s.route_id.startsWith("tavily") && calls < 2 ? new Promise((r) => setTimeout(() => r(reply(500, null)), 30)) : undefined), cache: await without("web") });
  const purse = (most: number) => ({ checks: begins(most), sites: begins(most) });
  const [one, two] = await Promise.all([checker.check(NAME, undefined, [], undefined, purse(1)), checker.check(NAME, undefined, [], undefined, purse(99))]);
  assert.ok(one!.checks.web.state === "failed" && /500/.test(one!.checks.web.why));
  assert.equal(two!.checks.web.state, "answered");
});

/** Saved answers for the name, all but those of one check. */
async function without(id: string): Promise<AnswerCache> {
  const cache = new AnswerCache();
  const { set } = cache;
  cache.set = function (key, ...rest) { if (!key.startsWith(`${id}:`)) set.call(this, key, ...rest); };
  await setup({ cache }).checker.check(NAME);
  cache.set = set;
  return cache;
}

// ---- 2. Finish by itself what had to wait ---------------------------------

const SITES = ["a.example", "b.example", "c.example"];
/** Recorded answers, and three invented websites for an invented kind. The page found on `works` works. */
function answering(sent: Sent, works = ""): unknown {
  if (/ called /.test(String(sent.body?.query))) return reply(200, { results: SITES.map((host) => ({ title: `one on ${host}`, url: `https://${host}/one` })) });
  const [site] = sent.body?.includeDomains ?? sent.body?.include_domains ?? [];
  if (SITES.includes(site)) return reply(200, { results: [{ title: sent.body.query, url: `https://${site}/${String(sent.body.query).toLowerCase()}` }] });
  if (works && sent.route_id.startsWith("firecrawl") && String(sent.body.url).includes(works)) {
    return reply(200, { success: true, data: { markdown: "# Zuvaqen", metadata: { statusCode: 200, title: "Zuvaqen, a zindle", url: sent.body.url } } });
  }
  return answerTo(sent);
}

interface World { /** Whether the paid call with this number, from 0, gets a turn. */ turn?: (n: number) => boolean; answer?: (sent: Sent) => unknown; limits?: { daily: number; event: number }; app?: Partial<AppOptions>; cache?: AnswerCache; gate?: { atOnce: number; balance: number } }
async function world({ turn = () => true, answer = answering, limits = LIMITS, app = {}, cache = new AnswerCache(), gate = { atOnce: 5, balance: 1000 } }: World = {}) {
  const credits = new Credits(opened(new MemoryCounts()), limits, Date.now, gate);
  let asked = 0;
  const begin = credits.begin.bind(credits);
  credits.begin = async (...given) => {
    if (!turn(asked++)) throw new CallError("busy", NO_TURN);
    return begin(...given);
  };
  const { checker, sent } = setup({ credits, cache, override: answer });
  const get = await serve(checker, { credits, ...app });
  return { get, sent, credits, paid: () => sent.filter((s) => PAID.test(s.route_id)).map((s) => JSON.stringify(s)) };
}
async function serve(checker: Checker, app: Partial<AppOptions>) {
  const server = createApp({ checker, visitorCredits: 1000, addressHeader: "cf-connecting-ip", ...app });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  open.push(server);
  return async <T = FullAnswer>(path: string, from = "203.0.113.1"): Promise<T> =>
    (await (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { headers: { "cf-connecting-ip": from } })).json()) as T;
}
const ONE = "/api/check?name=Zuvaqen";
const KIND = `${ONE}&kind=zindle`;
const missingIn = (a: Answer) => [...Object.values(a.checks), ...(a.places ?? []), ...(a.places ?? []).map((p) => (p.state === "answered" ? p.readBack : null)), a.sites].filter((p) => p?.state === "failed").length;
/** What was found, without how long it took and whether it was saved. */
const facts = (a: Answer) => ({
  checks: Object.values(a.checks).map((c) => (c.state === "answered" ? c.facts : null)), sites: a.sites?.state === "answered" ? a.sites.sites : null,
  places: a.places?.map((p) => (p.state === "answered" ? { place: p.place, page: p.page, exact: p.exact, titled: p.titled, readBack: p.readBack } : { place: p.place })), 
});

test("W10 a check that is partly answered, asked again: only the missing paid calls are made, and what was there stays the same", async () => {
  const whole = await world();
  const all = await whole.get(KIND);
  assert.equal(whole.paid().length, 13, "2 checks, 3 searches for websites, 3 websites, 3 pages, one question about the kind and the UK register");
  assert.equal(all.mayFinish, undefined);

  let offered = 0;
  // One call gets no turn, or two of them, or none from a certain one on.
  const cases: [string, (n: number) => boolean][] = Array.from({ length: 11 }, (_, i) => [
    ...Array.from({ length: 11 - i }, (_, k): [string, (n: number) => boolean] => [`${i} and ${i + k}`, (n) => n === i || n === i + k]),
    [`from ${i} on`, (n: number) => n >= i] as [string, (n: number) => boolean],
  ]).flat();
  await Promise.all(cases.map(async ([waits, waiting]) => {
    let crowded = true;
    const w = await world({ turn: (n) => !crowded || !waiting(n) });
    const first = await w.get(KIND);
    const before = w.paid();
    const used = LIMITS.daily - (await w.credits.left()).left;
    assert.equal(used, before.length);
    // Then another service took over, or two of the three searches for websites were enough, or a call went wrong.
    if (!first.mayFinish) return assert.ok(missingIn(first) === 0 || first.ran.some((r) => r.step === "call" && r.outcome === "unreadable"), waits);
    offered++;
    assert.ok(missingIn(first) > 0);
    crowded = false;
    const second = await w.get(`${KIND}&finish=1`);
    const now = w.paid().slice(before.length);
    assert.equal(missingIn(second), 0, `${waits}`);
    assert.equal(second.mayFinish, undefined);
    assert.equal(LIMITS.daily - (await w.credits.left()).left, used + now.length, "each is counted");
    // No question is paid for a second time.
    assert.equal(new Set([...before, ...now]).size, before.length + now.length, `${waits}: ${now}`);
    // A check without an answer was followed by a new question. That is one more, the first time only.
    const newQuestions = first.ran.filter((r) => r.step === "call" && r.paid > 0 && Object.values(first.followUps.again ?? {}).some((a) => a.question === r.about)).length;
    const lostSearch = first.sites!.state === "answered" && first.sites!.of === 2 ? 1 : 0;
    assert.equal(now.length, 13 - lostSearch - (before.length - newQuestions), `${waits}: exactly those that were missing`);
    // Everything that was there the first time is there again, word for word.
    const [then, later] = [facts(first), facts(second)];
    then.checks.forEach((c, i) => { if (c) assert.deepEqual(later.checks[i], c); });
    if (then.sites) assert.deepEqual(later.sites, then.sites);
    for (const p of then.places ?? []) {
      const same = later.places!.find((o) => o.place === p.place) as typeof p;
      if ("page" in p) assert.deepEqual([same.page, same.exact], [p.page, p.exact]);
      if (p.readBack?.state === "answered") assert.deepEqual(same.readBack, p.readBack);
    }
    if (!lostSearch) assert.deepEqual([later.sites, later.places, judge(second).line], [facts(all).sites, facts(all).places, judge(all).line]);
  }));
  assert.ok(offered >= 20, String(offered));
});

test("W10 a page that settled it the first time settles it again, and no other page is read for it", async () => {
  for (const works of SITES) for (let wait = 0; wait < 11; wait++) {
    let crowded = true;
    const w = await world({ turn: (n) => !crowded || n < wait, answer: (s) => answering(s, works) });
    const first = await w.get(KIND);
    if (!first.mayFinish) continue;
    const before = w.paid();
    const spared = first.places?.filter((p) => p.state === "answered" && p.readBack?.state === "spared").map((p) => p.place) ?? [];
    crowded = false;
    const second = await w.get(`${KIND}&finish=1`);
    assert.equal(missingIn(second), 0);
    for (const p of second.places!) if (spared.includes(p.place)) assert.equal(p.state === "answered" && p.readBack?.state, "spared", `${works}, ${wait}`);
    assert.equal(new Set(w.paid()).size, w.paid().length);
    if (spared.length > 0) assert.ok(!w.paid().slice(before.length).some((c) => c.startsWith('{"route_id":"firecrawl')), "no page is read again when one had settled it");
  }
});

test("W11 the server allows it only when all that is missing had to wait", async () => {
  // The check of companies waits, and its new question is answered.
  const noTurn = (n: number) => n !== 1;
  assert.equal((await (await world({ turn: noTurn })).get(ONE)).mayFinish, true);
  const never: [string, World, string?][] = [
    ["nothing is missing", {}],
    ["a paid call was refused, and another one waited", { turn: noTurn, answer: (s) => (PAID.test(s.route_id) ? reply(401, null) : answering(s)) }],
    ["a paid call failed", { turn: noTurn, answer: (s) => (PAID.test(s.route_id) ? reply(500, null) : answering(s)) }],
    ["a free call failed", { turn: noTurn, answer: (s) => (s.route_id.startsWith("gleif") ? reply(500, null) : answering(s)) }],
    ["a call failed and the next service answered", { turn: noTurn, answer: (s) => (s.route_id === "github:get:/search/repositories" ? reply(500, null) : answering(s)) }],
    ["an answer could not be used", { turn: noTurn, answer: (s) => (s.route_id.startsWith("vercel") ? reply(200, "nonsense") : answering(s)) }],
    ["no visitor may make another paid call", { turn: noTurn, limits: { daily: 2, event: 1000 } }],
    ["the event has none left", { turn: noTurn, limits: { daily: 1000, event: 2 } }],
    ["paid checks are closed", { turn: noTurn, limits: { daily: 0, event: 0 } }],
    ["this visitor has used their share", { turn: noTurn, app: { visitorCredits: 2 } }],
    ["this visitor may check no more new names today", { turn: noTurn, app: { visitorChecks: 1 } }],
    ["fewer are left than are missing", { turn: () => false, limits: { daily: 1, event: 1000 } }],
    ["the name fits no domain, which waiting does not change", { turn: noTurn }, "/api/check?name=%E5%90%8D%E5%89%8D"],
  ];
  await Promise.all(never.map(async ([what, options, path = ONE]) => {
    const answer = await (await world(options)).get(path);
    assert.ok(!("mayFinish" in answer), what);
  }));
});

test("W11 a call whose second try answered has failed once, and a time-out or our own limit is no waiting", async () => {
  let n = 0;
  const once = await world({ turn: (i) => i !== 1, answer: (s) => (s.route_id.startsWith("gleif") && n++ === 0 ? reply(500, null) : answering(s)) });
  const answer = await once.get(ONE);
  assert.equal(answer.checks.legal.state, "answered");
  assert.ok(missingIn(answer) > 0 && !answer.mayFinish);

  const good = await (await world({ turn: (i) => i !== 1 })).get(ONE);
  assert.equal(onlyWaited([good]), true);
  const call = good.ran.find((r): r is CallRow => r.step === "call" && r.outcome === "ok")!;
  for (const outcome of ["timeout", "network", "rate_limited", "server_error", "auth", "bad_request", "unreadable", "budget", "out_of_credits"] as const) {
    assert.equal(onlyWaited([{ ...good, ran: [...good.ran, { ...call, outcome }] }]), false, outcome);
    assert.equal(onlyWaited([{ ...good, ran: [...good.ran, { ...call, attempts: [{ outcome, ms: 1, waitedMs: 0 }, { outcome: "ok", ms: 1, waitedMs: 0 }] }] }]), false, `${outcome}, then an answer`);
    assert.equal(onlyWaited([good], [{ ...call, part: "sites", outcome }]), false, `${outcome} in the search for websites of all names`);
  }
  const lost = { ...good, followUps: { ...good.followUps, repo: { state: "failed" as const, path: "a/b", why: "gone" } } };
  assert.equal(onlyWaited([lost]), false, "a detail that is missing for another reason");
  assert.equal(onlyWaited([good, lost]), false, "or in another name of the comparison");
});

test("W12 at most once: the second time is never followed by a third, also when it ends the same way", async () => {
  const w = await world({ turn: () => false });
  const first = await w.get(ONE);
  const second = await w.get(`${ONE}&finish=1`);
  assert.deepEqual([first.mayFinish, second.mayFinish, w.paid().length], [true, undefined, 0]);
  assert.equal(second.verdict.notRun, first.verdict.notRun, "what is still missing is said as before");
  assert.match(second.verdict.notRun!, /^Not checked: companies .+ The reason: too many checks were running at once/);
  const list = "/api/shortlist?names=Zuvaqen,Zuvaqen%20Two";
  assert.deepEqual([(await w.get<FullShortlist>(list)).mayFinish, (await w.get<FullShortlist>(`${list}&finish=1`)).mayFinish], [true, undefined]);

  // The page's own side of it. Even a server that would allow it again is asked only once.
  let asked = 0;
  const said: string[] = [];
  await finishOnce<MayFinish>({ mayFinish: true }, { current: () => true, say: (t) => said.push(t), show: () => {}, ask: async () => { asked++; return { mayFinish: true }; } });
  assert.equal(asked, 1);
  assert.deepEqual(said, [FINISHING, ""], "said once, and taken away once");
  assert.equal(FINISHING, "Finishing the checks that had to wait.");
});

test("W12 the page asks only when the server allows it, and never for a visitor who left or started another check", async () => {
  const run = async (first: MayFinish, current: (step: number) => boolean, ask: () => Promise<string> = async () => "whole") => {
    const seen = { asked: 0, said: [] as string[], shown: [] as string[] };
    let step = 0;
    await finishOnce(first, { current: () => current(step++), say: (t) => seen.said.push(t), show: (d) => seen.shown.push(d), ask: async () => { seen.asked++; return ask(); } });
    return seen;
  };
  const nothing = { asked: 0, said: [], shown: [] };
  assert.deepEqual(await run({}, () => true), nothing);
  assert.deepEqual(await run({ mayFinish: "yes" as unknown as true }, () => true), nothing);
  assert.deepEqual(await run({ mayFinish: true }, () => false), nothing, "gone before it began");
  assert.deepEqual(await run({ mayFinish: true }, (step) => step === 0), { asked: 1, said: [FINISHING], shown: [] }, "gone while it ran: nothing is drawn over the new check");
  assert.deepEqual(await run({ mayFinish: true }, () => true), { asked: 1, said: [FINISHING, ""], shown: ["whole"] });
  assert.deepEqual(await run({ mayFinish: true }, () => true, async () => { throw new Error("away"); }), { asked: 1, said: [FINISHING, ""], shown: [] }, "the first result stays");

  // What the page itself does, read from its source: it was also looked at in a browser.
  const page = readFileSync(new URL("../web/app.ts", import.meta.url), "utf8");
  assert.match(page, /addEventListener\("pagehide", newTurn\)/);
  assert.match(page, /form\.addEventListener\("submit"[\s\S]+?newTurn\(\);[\s\S]+?void check\(/);
  assert.equal(page.match(/&finish=1/g)!.length, 1);
  assert.equal(page.match(/finishOnce/g)!.length, 2, "imported, and used in one place");
  assert.doesNotMatch(page, /did not come in time|no time left|NO_TURN/, "it reads no sentence to find out");
  for (const id of ["finishing", "list-finishing"]) assert.match(readFileSync(new URL("../web/index.html", import.meta.url), "utf8"), new RegExp(`<p id="${id}" class="finishing" role="status"></p>`));
});

test("W16 the price of a comparison holds for whichever paid call has to wait: the page then asks a second time, and the sentence says so", async () => {
  const names = "names=Aqo,Bqo&kind=zindle";
  const count = async (...wait: number[]) => {
    let first = true;
    // The recorded answer about domains is given for the name that is asked.
    const answer = (s: Sent) => (s.route_id.startsWith("vercel") ? JSON.parse(JSON.stringify(answerTo(s)).replaceAll("zuvaqen", s.body.domains[0].split(".")[0])) : answering(s));
    const w = await world({ answer, turn: (n) => !first || !wait.includes(n) });
    const { paid, text } = await w.get<{ paid: number; text: string }>(`/api/shortlist/cost?${names}`);
    const list = await w.get<FullShortlist>(`/api/shortlist?${names}`);
    first = false;
    let last: FullShortlist = list;
    await finishOnce<FullShortlist>(list, { current: () => true, say: () => {}, show: (l) => { last = l; }, ask: () => w.get<FullShortlist>(`/api/shortlist?${names}&finish=1`) });
    return { said: paid, text, used: w.paid().length, waited: last !== list, failed: last.failures.length };
  };
  const smooth = await count();
  assert.ok(smooth.used <= smooth.said, `${smooth.used} of ${smooth.said}`);
  const all = await Promise.all(Array.from({ length: smooth.used }, (_, i) => count(i)));
  const more = all.flatMap(({ used, said }, i) => (used > said ? [i] : []));
  assert.ok(more.length > 1, "a check that waits may cost more");
  all.push(await count(...more));
  assert.equal(all.at(-1)!.used, smooth.said + more.length, "one more for each");
  for (const { said, text, used, waited, failed } of all) {
    assert.match(text, new RegExp(`may use ${said} limited lookups, and more only if a service fails or a check has to wait, and is asked again\\.`));
    assert.ok(used <= said || (waited && failed === 0), `${used} of ${said}, and nothing had to wait`);
  }
});

test("W17 the page keeps what is being read in its place, and does not write the same sentence twice", () => {
  const page = readFileSync(new URL("../web/app.ts", import.meta.url), "utf8");
  assert.match(page, /const heading = get\("why"\);\s+if \(heading\.textContent !== why\) setHeading\("why"/);
  assert.match(page, /show: \(lines\) => stayingPut\(/);
  assert.match(page, /scrollBy\(\{ top: tops\.get\(same\.name\)! - same\.top, behavior: "instant" \}\)/, "measured in a browser, NOTES.md");
});

test("W13 both times together are shown as one check: each call once, and an answer used again as the answer of this check", async () => {
  const stream = async (path: string, w: { checker: Checker; app: Partial<AppOptions> }) => {
    const server = createApp({ checker: w.checker, visitorCredits: 1000, ...w.app });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    open.push(server);
    const text = await (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { headers: { accept: "application/x-ndjson" } })).text();
    return text.trim().split("\n").map((l) => JSON.parse(l) as StreamLine);
  };
  const credits = new Credits(opened(new MemoryCounts()), LIMITS);
  const begin = credits.begin.bind(credits);
  let n = 0;
  credits.begin = async (...given) => { if (n++ === 0) throw new CallError("busy", NO_TURN); return begin(...given); };
  const w = { checker: setup({ credits, override: answering }).checker, app: { credits } };
  const first = await stream(KIND, w);
  const second = await stream(`${KIND}&finish=1`, w);
  const both = joined(first, second);
  const rows = both.flatMap((l) => (l.type === "ran" && l.row.step === "call" ? [l.row] : []));
  assert.ok(rows.every((r) => r.source === "live"), "no row says that an answer of a moment ago was saved from an earlier check");
  assert.equal(rows.filter((r) => r.outcome === "busy").length, 1);
  assert.equal(rows.reduce((sum, r) => sum + r.paid, 0), LIMITS.daily - (await credits.left()).left);
  const end = both.at(-1)!;
  assert.ok(end.type === "done" && both.filter((l) => l.type === "done").length === 1);
  assert.ok(Object.values(end.answer.checks).every((c) => c.state === "answered" && !c.cached && !c.savedAt));
  assert.ok(end.answer.places!.every((p) => !p.cached && !/saved answer/i.test(p.how)));
  assert.deepEqual(end.answer.verdict, (second.findLast((l) => l.type === "done") as { answer: FullAnswer }).answer.verdict);
  assert.ok(both.findIndex((l) => l.type === "sites") < both.findIndex((l) => l.type === "ran"), "the tiles are there before their record");
});

test("W13 websites that were found the first time are not said to come from an earlier check, in a comparison too", async () => {
  let crowded = true;
  const w = await world({ turn: (n) => !crowded || n < 5 });
  const path = "/api/shortlist?names=Zuvaqen,Zuvaqen%20Two&kind=zindle";
  const first = await w.get<FullShortlist>(path);
  crowded = false;
  const second = await w.get<FullShortlist>(`${path}&finish=1`);
  assert.deepEqual([first.mayFinish, first.sites!.cached, second.sites!.cached], [true, false, true]);
  const shown = joinedList(first, second);
  assert.match(sitesSaid(second.sites!, "", [])[0]!, /An earlier check/);
  assert.doesNotMatch(sitesSaid(shown.sites!, "", []).join(" "), /earlier check|kept for a day/);
  assert.deepEqual([shown.names, shown.why], [second.names, second.why]);
});

test("W14 a check that had to wait for nothing is answered as before, and so is the page that shows it", async () => {
  const w = await world();
  const answer = await w.get(KIND);
  assert.doesNotMatch(JSON.stringify(answer), /mayFinish|"waited"/);
  const seen: string[] = [];
  await finishOnce(answer, { current: () => true, say: (t) => seen.push(t), show: () => seen.push("shown"), ask: async () => { seen.push("asked"); } });
  assert.deepEqual(seen, []);
});

test("W15 two visitors with two names each at 5 at once: all four names complete without a press", async () => {
  const credits = new Credits(opened(new MemoryCounts()), LIMITS, Date.now, { atOnce: 5, balance: 200 });
  const seen = { now: 0, most: 0, paid: [] as string[] };
  // The first calls hold their places until the companies or the web check of a name was turned away for want of one.
  // No time is left then for another service, so that check has to wait, however fast or slow the machine is.
  const turnedAway = Promise.withResolvers<void>();
  const router = new RouterClient({ credits, tools: { run: async (tool, code) => {
    if (tool === "search") return recordedSearch(code);
    const call = JSON.parse(code.slice(code.indexOf("(", 12) + 1, -1)) as Sent;
    // The recorded answer about domains is given for the name that is asked.
    if (call.route_id.startsWith("vercel")) return JSON.parse(JSON.stringify(answerTo(call)).replaceAll("zuvaqen", call.body.domains[0].split(".")[0]));
    if (!PAID.test(call.route_id)) return answering(call);
    seen.paid.push(JSON.stringify(call));
    seen.most = Math.max(seen.most, ++seen.now);
    await turnedAway.promise;
    await new Promise((resolve) => setTimeout(resolve, 250));
    seen.now--;
    return answering(call);
  } } });
  const call = router.call.bind(router);
  router.call = (asked) => call(asked).catch((error: CallError) => {
    const isCheck = asked.service === "companyenrich" || / company, product or app$/.test((asked.args?.body as { query?: string } | undefined)?.query ?? "");
    if (error.kind === "busy" && isCheck) turnedAway.resolve();
    throw error;
  });
  // A paid call is not begun with less than 5.5 s left, so each check may wait for 3 s. The first request spends them on
  // waiting, and the second has the same time for the other 25 calls of 250 ms at 5 at once, which take 1.3 s.
  const checker = new Checker({ router, planner: new Planner(router), cache: new AnswerCache(), spacingMs: 0, checkMs: 8500 });
  const get = await serve(checker, { credits });
  const visit = async (names: string, from: string) => {
    const path = `/api/shortlist?names=${names}&kind=zindle`;
    const first = await get<FullShortlist>(path, from);
    let last = first;
    let asked = 1;
    await finishOnce<FullShortlist>(first, { current: () => true, say: () => {}, show: (list) => { last = list; }, ask: () => { asked++; return get<FullShortlist>(`${path}&finish=1`, from); } });
    return { first, last, asked };
  };
  const gapsOf = (list: FullShortlist) => list.names.flatMap((n) => [...n.missing.map((m) => m.check), ...(n.places ?? []).filter((p) => p.state === "failed" || p.readBack?.state === "failed").map((p) => p.place)]);
  const both = await Promise.all([visit("Zuvaqen,Tavoriq", "203.0.113.1"), visit("Orlivane,Tolvarin", "198.51.100.1")]);
  assert.ok(both.some(({ first }) => gapsOf(first).length > 0), "at first some had to wait");
  assert.ok(both.some(({ first, asked }) => first.mayFinish === true && asked === 2), "and the page asked once more by itself");
  for (const { last, asked } of both) {
    assert.deepEqual([gapsOf(last), last.sites?.state, last.ranked], [[], "answered", true]);
    assert.ok(asked <= 2);
  }
  assert.ok(seen.most <= 5);
  assert.equal(new Set(seen.paid).size, seen.paid.length, "and nothing is paid for twice");
});
