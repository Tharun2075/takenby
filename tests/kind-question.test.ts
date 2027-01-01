/** One more question about the kind of thing: a new search of the router for it, one paid call, and at most one page read again. All names and answers are invented. */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { CHECK_MS } from "../src/checker.ts";
import { MemoryCounts } from "../src/counts.ts";
import type { CallRow, KindAsked, RanRow, SearchRow } from "../src/facts.ts";
import { Gate, GATE } from "../src/gate.ts";
import { MOST_ON_KIND } from "../src/kind-question.ts";
import { parseKind } from "../src/kind.ts";
import { parseName } from "../src/names.ts";
import { kindNeed, NEED_IDS } from "../src/needs.ts";
import { kindHow, kindStopped, type Piece, servicesSaid } from "../src/page-lines.ts";
import { ASKED_BY_CODE, searchScript } from "../src/planner.ts";
import type { Spender } from "../src/purse.ts";
import { ROUTER_DOWN } from "../src/reliability.ts";
import type { FullAnswer, StreamLine } from "../src/server.ts";
import { browser, found } from "./browser.ts";
import { KIND_SEARCH, kindFound, onClock, opened, plans, reply, type Sent, setup, isSecond } from "./helpers.ts";
import { answerOf, DEFAULTS, HOLDERS, invented, pause, usual, USUAL, type WorldOptions } from "./holders.ts";

const open: { close(): void }[] = [];
after(() => open.forEach((w) => w.close()));
const isKind = (s: Sent) => /^"[^"]+" (?!company, product or app$)./.test(s.body?.query ?? "") && !s.body?.includeDomains && !s.body?.include_domains;
/** The page of an answer to the question, when it is read again. */
const HOST = "ludobase.example";
const isRead = (s: Sent) => JSON.stringify(s.body ?? {}).includes(HOST);
const ROOMY = { daily: 1000, event: 1000, visitor: 1000 };
const GATE_OPEN = { atOnce: 5, balance: 100_000 };
interface Item { title: string; url?: string; content?: string }
const PAGE: Item = { title: "Zuvaqen", url: `https://${HOST}/zuvaqen`, content: "Zuvaqen is a board game for two to four players." };
const results = (...items: Item[]) => reply(200, { results: items.map((i) => ({ url: PAGE.url, content: "", ...i })) });
const page = (title: string, { status = 200, url = PAGE.url! } = {}) => reply(200, { success: true, data: { markdown: `# ${title}`, metadata: { statusCode: status, title, url } } });
/** Every page that is found opens again under its own title, unless `override` says otherwise. */
const finds = (items: Item[], override?: (s: Sent) => unknown) => async (s: Sent): Promise<unknown> =>
  (await override?.(s)) ?? (isKind(s) ? results(...items) : isRead(s) ? page(items[0]!.title, { url: items[0]!.url ?? PAGE.url! }) : undefined);
async function world(options: WorldOptions = {}) {
  let searches = 0;
  const w = await invented({ limits: ROOMY, ...options, search: (script) => { if (!KIND_SEARCH.test(script)) return undefined; searches++; return options.search?.(script); } });
  open.push(w);
  const json = async (query: string, from = "203.0.113.1") => (await (await fetch(`${w.base}/api/${query}`, { headers: { "x-visitor": from } })).json()) as FullAnswer;
  return { ...w, json, searches: () => searches, asked: () => w.sent.filter(isKind), read: () => w.sent.filter(isRead) };
}
const kindLine = (lines: StreamLine[]) => lines.flatMap((l) => (l.type === "kind" ? [l] : []))[0]!;
const types = (lines: StreamLine[]) => lines.map((l) => l.type);
const plain = (said: Piece[][]) => said.map((pieces) => pieces.map((p) => (typeof p === "string" ? p : p.text)).join("")).join(" ");
const saidOf = (asked: KindAsked) => plain(asked.said);
const rowsOf = (lines: StreamLine[]): RanRow[] => lines.flatMap((l) => (l.type === "ran" && l.row.part === "kind" ? [l.row] : []));
const GAME = "name=Zuvaqen&kind=board%20game";
const pays: Spender = { begin: async () => ({ end: async () => {} }), broke: async () => {}, mayTryAgain: async () => true };
/** The recorded search answer with only some of its services, in this order. */
const offers = (...services: string[]) => {
  const { closed, routes } = plans.code.result as { closed: string[]; routes: { service: string; routeId: string }[] };
  return { result: { services, closed: closed.filter((c) => services.includes(c)), routes: routes.filter((r) => services.includes(r.service)) } };
};

// ---- The search --------------------------------------------------------------

test("KQ1 the goal is made of the visitor's own words, nothing is written down for it, and no other search has it", () => {
  const need = kindNeed("board game");
  assert.deepEqual([need.words, need.routeWords, need.known], [["find a board game by its name", "board game database"], ["search by name", "web search"], []]);
  assert.deepEqual(kindNeed("knitting pattern").words, ["find a knitting pattern by its name", "knitting pattern database"]);
  assert.equal(kindNeed("furniture").words[0], "find furniture by name", "nobody says a furniture");
  assert.ok(!(NEED_IDS as readonly string[]).includes("kind"), "so it is not asked for at the start of the server");
});

test("KQ2 the kind is data in the search, never code, and its length is limited as before", async () => {
  for (const kind of ["board game", "it's (a) game & more/less #1", "настольная игра", "ボードゲーム", "لعبة لوحية", "café", "x".repeat(40), "a\"]); produck.execute('x'); ([\"", "${produck}`", "\u2028line", "</script>"]) {
    const script = searchScript(kindNeed(kind));
    const args = script.slice(script.lastIndexOf(")(produck, services, ") + ")(produck, services, ".length, -1);
    const [words] = JSON.parse(`[${args}]`) as [string[]];
    assert.ok(words.every((w) => w.includes(kind) || w.includes(kind.replace(/s$/, ""))), kind);
    // Without the words it is the same program for every kind.
    assert.equal(script.replace(JSON.stringify(words), "WORDS"), searchScript(kindNeed("board game")).replace(JSON.stringify(kindNeed("board game").words), "WORDS"));
  }
  const w = await world();
  for (const bad of ["x".repeat(41), "game\"; drop", "game\nline", "game `x`", "game: site:evil.example", "<b>game</b>"]) {
    const response = await fetch(`${w.base}/api/check?name=Zuvaqen&kind=${encodeURIComponent(bad)}`);
    assert.equal(response.status, 400, bad);
  }
  assert.deepEqual([w.searches(), w.sent.length], [0, 0], "nothing was searched or asked");
  for (const [kind, asked] of [["настольная игра", '"Zuvaqen" настольная игра'], ["ボードゲーム", '"Zuvaqen" ボードゲーム'], ["x".repeat(40), `"Zuvaqen" ${"x".repeat(40)}`]] as const) {
    const answer = await w.json(`check?name=Zuvaqen&kind=${encodeURIComponent(parseKind(kind))}`);
    assert.equal(answer.followUps.kindAsked!.question, asked);
    assert.equal(w.asked().at(-1)!.body.query, asked);
  }
});

test("KQ3 the search is new for every check, it is free, and it stands in the record with every service that was not asked and why", async () => {
  const w = await world();
  const first = await w.json(`check?${GAME}`);
  const paid = w.paid().length;
  await w.json("check?name=Marlowe&kind=board%20game");
  assert.equal(w.searches(), 2, "the same kind for another name is searched anew");
  assert.equal(paid, 2 + 3 + first.places!.length + 1 + 1, "and only the question is paid, beside the UK register");
  const search = first.ran.find((r): r is SearchRow => r.step === "search" && r.part === "kind")!;
  assert.deepEqual([search.source, search.asked, search.servicesFound], ["live", ["find a board game by its name", "board game database"], kindFound.result.services]);
  assert.deepEqual(search.picked.map((p) => p.service), ["tavily", "exa"]);
  const whys = new Map(search.passedOver.map((p) => [p.routeId.split(":")[0], p.why]));
  for (const service of search.servicesFound) assert.ok(search.picked.some((p) => p.service === service) || whys.has(service), `${service} has no reason`);
  assert.ok(search.passedOver.some((p) => p.routeId === "github:get:/search/repositories" && p.why === ASKED_BY_CODE));
});

test("KQ4 the ranking of the router decides, and the route of the code check is taken only when nothing else fits", async () => {
  for (const [services, asked] of [[["exa", "tavily"], "exa"], [["tavily", "exa"], "tavily"], [["github", "exa", "openalex"], "exa"], [["companyenrich", "github", "openalex"], "github"]] as const) {
    const w = await world({ search: () => offers(...services) });
    const answer = await w.json(`check?${GAME}`);
    const call = answer.ran.find((r): r is CallRow => r.step === "call" && r.part === "kind")!;
    assert.equal(call.service, asked, services.join());
    assert.equal(call.paid, asked === "github" ? 0 : 1);
  }
});

test("KQ5 when no route fits, nobody is asked, nothing is taken from our code, and the page says so", async () => {
  const w = await world({ search: () => offers("companyenrich", "firecrawl", "openalex") });
  const { answer, lines } = await w.check(GAME);
  const { result } = kindLine(lines);
  assert.deepEqual([result.state, w.asked().length, answer.asking], ["failed", 0, "board game"]);
  assert.equal(saidOf(result), "Produck's search offered no service that takes it, so it was not put to anybody. That says nothing about the name.");
  const rows = rowsOf(lines);
  assert.match(kindHow(rows, result.question, () => "10:00:00"), /^We asked Produck's search during this check, at 10:00:00, for “find a board game by its name” and “board game database”\. It took \d\.\d s and offered 3 services, and none that takes this question\.$/);
  const search = rows[0] as SearchRow;
  assert.deepEqual([rows.length, search.picked, search.passedOver.length > 0], [1, [], true]);
  assert.match(servicesSaid(rows).join(" "), /nobody was asked/);
  assert.doesNotMatch(servicesSaid(rows).join(" "), /written in our code/);
});

// ---- When it runs, and the money ---------------------------------------------

test("KQ6 one paid call with the name in quotes and the kind, and never more than 2 paid tries, whatever fails", async () => {
  const w = await world();
  await w.check(GAME);
  assert.deepEqual(w.asked().map((s) => s.body.query), ['"Zuvaqen" board game']);
  for (const [what, answer] of [["500", () => reply(500, null)], ["429", () => reply(429, null)], ["401", () => reply(401, null)], ["nothing that can be read", () => reply(200, {})]] as const) {
    const bad = await world({ gate: GATE_OPEN, override: (s) => (isKind(s) ? answer() : undefined) });
    const { lines } = await bad.check(GAME);
    assert.ok(bad.asked().length >= 1 && bad.asked().length <= MOST_ON_KIND, `${what}: ${bad.asked().length}`);
    assert.match(saidOf(kindLine(lines).result), /^It got no answer: .+\. That says nothing about the name\.$/, what);
  }
  // The question failed once, so nothing is left for reading a page again.
  let tries = 0;
  const once = await world({ gate: GATE_OPEN, override: finds([PAGE], (s) => (isKind(s) && tries++ === 0 ? reply(500, null) : undefined)) });
  const { result } = kindLine((await once.check(GAME)).lines);
  assert.deepEqual([once.asked().length, once.read().length], [2, 0]);
  assert.ok(result.state === "answered" && result.pages[0]!.state === "look");
  assert.match(saidOf(result), /^Worth a look: ludobase\.example, a page titled “Zuvaqen” that says it is a board game\. It does not count here, because it could not be read again \(/);
});

test("KQ7 it does not run without a kind, with websites chosen by hand and no kind, or in a comparison", async () => {
  const w = await world();
  for (const query of ["name=Zuvaqen", "name=Zuvaqen&step=1", "name=Zuvaqen&places=fontbarn.example", "name=Zuvaqen&places=fontbarn.example&step=1"]) {
    const { lines, answer } = await w.check(query);
    assert.deepEqual([types(lines).includes("kind"), answer.asking, answer.followUps.kindAsked], [false, undefined, undefined], query);
  }
  const cost = await (await fetch(`${w.base}/api/shortlist/cost?names=Zuvaqen,Marlowe&kind=board%20game`)).json() as { paid: number };
  const before = w.paid().length;
  const list = await (await fetch(`${w.base}/api/shortlist?names=Zuvaqen,Marlowe&kind=board%20game`)).text();
  assert.doesNotMatch(list, /kindAsked/);
  assert.deepEqual([w.searches(), w.asked().length], [0, 0]);
  assert.ok(w.paid().length - before <= cost.paid, "the price that was shown stays true");
  const both = await w.check("name=Marlowe&kind=board%20game&places=fontbarn.example");
  assert.equal(kindLine(both.lines).result.kind, "board game", "a kind that was typed counts, also beside websites chosen by hand");
});

test("KQ8 told by the first answers it belongs to the step: after the websites, with a price of its own in what the step needs", async () => {
  const w = await world({ override: finds([]) });
  const { lines, answer, next } = await w.check("name=Velmora&step=1");
  assert.deepEqual([next!.starts, answer.asking, kindLine(lines).result.kind], [true, "team chat software", "team chat software"]);
  assert.ok(types(lines).indexOf("done") < types(lines).indexOf("step") && types(lines).indexOf("step") < types(lines).indexOf("kind"));
  const paid = w.paid().filter((s) => !isSecond(s)).map(isKind);
  assert.equal(paid.lastIndexOf(true), paid.length - 1, "no website waits for it");
  assert.equal(w.asked()[0]!.body.query, '"Velmora" team chat software');
  // One call too few: neither the step nor the question.
  const most = 2 + w.checker.mostOnSites(parseName("Qorvane"), "recipe planning software") + MOST_ON_KIND;
  for (const [limits, starts] of [[{ visitor: most + DEFAULTS.visitorPlain }, true], [{ visitor: most - 1 + DEFAULTS.visitorPlain }, false]] as const) {
    const answers = usual();
    const tight = await world({ limits: { ...ROOMY, ...limits }, override: (s) => answers(s) });
    const { next } = await tight.check("name=Qorvane&step=1");
    assert.equal(next!.starts, starts);
    assert.deepEqual([tight.asked().length, tight.searches()], starts ? [1, 1] : [0, 0]);
  }
});

test("KQ9 the usual full check makes 14 paid calls when the .com is held and 12 when it is not; 16 is the most when nothing fails", async () => {
  const taken = (s: Sent) => (s.route_id.startsWith("vercel") ? reply(200, { results: s.body.domains.map((domain: string) => ({ domain, available: false })) }) : undefined);
  /** Each of three websites has a page of this name, and none of them opens. So the advice is not “Avoid” yet, and the page that this question finds is opened too. */
  const name = "Quillhaven";
  const dead = (s: Sent) => {
    const [, word] = / called (.+)$/.exec(s.body?.query ?? "") ?? [];
    if (word) return results(...["one", "two", "three"].map((n) => ({ title: word, url: `https://shelf0${n}.example/${word}` })));
    const [site] = s.body?.include_domains ?? s.body?.includeDomains ?? [];
    if (/^shelf/.test(site ?? "")) return reply(200, { results: [{ title: name, url: `https://${site}/${name.toLowerCase()}` }] });
    return s.route_id.startsWith("firecrawl") && /shelf\d/.test(s.body.url) ? reply(200, { success: true, data: { markdown: "", metadata: { statusCode: 404, title: "Not found", url: s.body.url } } }) : undefined;
  };
  const own: Item = { title: name, url: `https://${HOST}/x`, content: `${name} is a board game.` };
  for (const [what, asked, override, paid] of [
    ["the .com is free", Object.keys(USUAL)[0], () => undefined, 12], ["the .com is held", Object.keys(USUAL)[0], taken, 14],
    ["every page is opened", name, async (s: Sent) => taken(s) ?? dead(s) ?? (await finds([own])(s)), 16],
  ] as const) {
    const answers = usual();
    const w = await world({ override: async (s) => (await override(s)) ?? answers(s) });
    await w.check(`name=${asked}&step=1`);
    assert.equal(w.paid().length, paid, what);
    assert.equal(ROOMY.daily - (await w.credits.left()).left, paid, "and each is counted");
  }
});

test("KQ10 the highest of all: with every call of the step, the question and the .com failing it is 2 + 15 + 2, and 3 for the second sources", async () => {
  const seen = new Set<string>();
  const w = await world({ gate: GATE_OPEN, override: (s) => {
    if (s.route_id.startsWith("vercel")) return reply(200, { results: s.body.domains.map((domain: string) => ({ domain, available: false })) });
    if (isKind(s) || s.body?.url === "https://velmora.com/" || s.body?.includeDomains?.[0] === "velmora.com") return reply(500, null);
    if (!/ called /.test(s.body?.query ?? "") && !/\.example/.test(JSON.stringify(s.body ?? {}))) return undefined;
    const key = JSON.stringify(s);
    return seen.has(key) ? undefined : (seen.add(key), reply(500, null));
  } });
  await w.check("name=Velmora&step=1");
  assert.equal(w.asked().length, MOST_ON_KIND);
  assert.ok(w.paid().length <= 2 + 15 + 2 + 2 + 1, `${w.paid().length}`);
});

test("KQ11 a limit that is reached: the search is made, nothing paid is sent, the reason stands in one line, and what is kept for plain names is not touched", async () => {
  // Three searches and no website found, so that what is left is known to the call.
  const nowhere = (s: Sent) => (/ called /.test(s.body?.query ?? "") ? reply(200, { results: [] }) : undefined);
  for (const [what, limits] of [["the day", { daily: DEFAULTS.plain + 6 }], ["the event", { event: DEFAULTS.plain + 6 }], ["the visitor", { visitor: DEFAULTS.visitorPlain + 6 }]] as const) {
    const w = await world({ limits: { ...ROOMY, ...limits }, override: nowhere });
    const { lines } = await w.check(GAME);
    assert.deepEqual([w.searches(), w.asked().length, w.paid().length], [1, 0, 5], what);
    assert.match(saidOf(kindLine(lines).result), /^It was not put to anybody: that can take up to 2 limited lookups, and (?:of your share of today )?only 1 (?:is|are) left for searches of websites\. That says nothing about the name\.$/, what);
    const plainName = await w.json("check?name=Marlowe");
    assert.ok(Object.values(plainName.checks).every((c) => c.state === "answered"));
  }
  const store = opened(new MemoryCounts());
  for (let i = 0; i < 4; i++) await new Gate(store, GATE).failed();
  const failed = await world({ store, override: nowhere });
  const { lines } = await failed.check(GAME);
  assert.equal(failed.asked().length, 0);
  assert.match(saidOf(kindLine(lines).result), /^It was not put to anybody: 4 failures of limited lookups were counted/);
});

// ---- Time --------------------------------------------------------------------

test("KQ12 the six results and the advice stand while it still runs, and the search has begun beside them", async () => {
  let [searching, answered] = [false, false];
  const w = await world({ search: async () => { searching = true; await pause(150); return undefined; }, override: finds([PAGE], async (s) => { if (isKind(s)) { await pause(300); answered = true; } return undefined; }) });
  let at: boolean[] = [];
  const { lines } = await w.check(GAME, { each: (l) => { if (l.type === "done") at = [searching, answered]; } });
  assert.deepEqual(at, [true, false]);
  assert.deepEqual([lines.at(-1)!.type, kindLine(lines).result.state], ["kind", "answered"]);
});

/** Only this part, on a clock of its own. `spent` is how long the check has run before it. */
async function alone(t: Parameters<typeof onClock>[0], spent: number, options: Parameters<typeof setup>[0]) {
  const { checker, sent } = setup({ override: (s) => answerOf(s), ...options });
  await checker.warm();
  const before = await checker.check(parseName("Zuvaqen"));
  const run = await onClock(t, () => checker.askKind(parseName("Zuvaqen"), "board game", before as never, false, {
    purse: { checks: pays, sites: pays }, plans: checker.plans(), until: performance.now() + CHECK_MS - spent, search: checker.beginKind(parseName("Zuvaqen"), "board game"),
  }));
  return { ...run, asked: sent.filter(isKind).length };
}
test("KQ13 a search or a service that never answers: it ends within the time of the check, and one line says that it did not answer in time", async (t) => {
  const hang = () => new Promise(() => {});
  for (const spent of [0, 5000, 14_000]) {
    const search = await alone(t, spent, { search: (script) => (KIND_SEARCH.test(script) ? hang() : undefined) });
    assert.ok(search.ms <= Math.min(8100, CHECK_MS - spent + 100), `${search.ms} ms`);
    assert.equal(search.asked, 0, "nobody is asked");
    assert.equal(saidOf(search.done.result), "Produck's search for a service did not answer in time, so it was not put to anybody. That says nothing about the name.");
    assert.match(kindHow(search.done.ran, search.done.result.question, () => "10:00:00"), /It did not answer in time: we waited \d\.\d s\.|no answer in time.*we waited \d\.\d s\./, kindHow(search.done.ran, "", () => ""));
    const service = await alone(t, spent, { override: (s) => (isKind(s) ? hang() : answerOf(s)) });
    assert.ok(service.ms <= CHECK_MS - spent + 100, `${service.ms} ms`);
    if (spent < 14_000) assert.match(saidOf(service.done.result), /^(?:tavily|exa) did not answer it in time\. That says nothing about the name\.$/);
    else assert.deepEqual([service.asked, saidOf(service.done.result)], [0, "It was not put to anybody: there was no time left for it in this check. That says nothing about the name."]);
    assert.ok(service.asked <= MOST_ON_KIND);
  }
});

test("KQ14 an outage: no second try, nothing is sent in the pause, and the rest of the result has no gap by it", async () => {
  const w = await world({ override: (s) => (isKind(s) ? { result: null, error: { status: 503 } } : undefined) });
  const { lines, answer } = await w.check(GAME);
  assert.deepEqual([w.asked().length, answer.outage], [1, undefined]);
  assert.match(saidOf(kindLine(lines).result), new RegExp(ROUTER_DOWN));
  const again = await w.check(GAME);
  assert.equal(w.asked().length, 1);
  assert.equal(saidOf(kindLine(again.lines).result), `It was not put to anybody: ${ROUTER_DOWN}. That says nothing about the name.`);
  // The search itself is refused: then nobody is asked, and nothing is taken from our code.
  const closed = await world({ search: () => { throw Object.assign(new Error("503"), { status: 503 }); } });
  const failed = kindLine((await closed.check(GAME)).lines).result;
  assert.equal(closed.asked().length, 0);
  assert.match(saidOf(failed), /^Produck's search for a service failed: .+, so it was not put to anybody\. That says nothing about the name\.$/);
});

// ---- What the answer may do ----------------------------------------------------

test("KQ15 only a page whose title is exactly this name, and that says itself that it is one of the kind, is a use", async () => {
  const cases: [string, Item[], string][] = [
    ["its text says it", [PAGE], "counts"],
    ["its title says it", [{ title: "Zuvaqen (board game)" }], "counts"],
    ["another name", [{ ...PAGE, title: "Zuvaqen Deluxe" }], ""],
    ["another name, longer", [{ ...PAGE, title: "The Zuvaqen Chronicles" }], ""],
    ["another kind", [{ title: "Zuvaqen", content: "Zuvaqen is a text editor." }], ""],
    ["only the address has the kind", [{ title: "Zuvaqen", url: `https://${HOST}/board-game/zuvaqen` }], ""],
    ["a list of several", [{ ...PAGE, title: "Zuvaqen board games" }], ""],
    ["a search on the page", [{ ...PAGE, url: `https://${HOST}/search?q=zuvaqen` }], ""],
    ["a list of meanings", [{ title: "Zuvaqen", content: "Zuvaqen may refer to: a board game, a river" }], ""],
    ["it was one", [{ title: "Zuvaqen", content: "Zuvaqen was a board game that ceased in 1999." }], "look"],
  ];
  for (const [what, items, state] of cases) {
    const w = await world({ override: finds(items) });
    const { lines } = await w.check(GAME);
    const { result } = kindLine(lines);
    assert.ok(result.state === "answered", what);
    assert.equal(result.pages.map((p) => p.state).join(), state, what);
    assert.equal(w.read().length, state === "counts" ? 1 : 0, what);
    if (state === "") assert.equal(saidOf(result), "Its one result is not a page of exactly this name that says it is a board game. That does not mean that there is none.", what);
  }
});

test("KQ16 a page that counts changes the advice by the rule for a found website, and only after it was read again and works", async () => {
  const w = await world({ override: finds([PAGE]) });
  const { lines, answer } = await w.check(GAME);
  const { result, verdict, changed } = kindLine(lines);
  assert.notEqual(answer.verdict.advice, "Avoid");
  assert.deepEqual([changed!.from, changed!.to, verdict.advice], [answer.verdict.shown, "Avoid", "Avoid"]);
  assert.equal(changed!.by.text, "ludobase.example has a page titled Zuvaqen that says it is a board game");
  assert.equal(saidOf(result), "It found ludobase.example, a page titled “Zuvaqen” that says it is a board game. We opened the page, and it works.");
  assert.deepEqual([w.asked().length, w.read().length], [1, 1]);
  // Read again and gone, or under another title, or refused: then it is only worth a look, and nothing changes.
  for (const [what, again] of [["gone", page("Not found", { status: 404 })], ["another page", page("Rivermoor")], ["refused", reply(401, null)], ["failed", reply(500, null)]] as const) {
    const bad = await world({ gate: GATE_OPEN, override: finds([PAGE], (s) => (isRead(s) ? again : undefined)) });
    const { lines, answer } = await bad.check(GAME);
    const { result, verdict, changed } = kindLine(lines);
    assert.ok(result.state === "answered" && result.pages[0]!.state === "look", what);
    assert.match(saidOf(result), /^Worth a look: ludobase\.example, a page titled “Zuvaqen” that says it is a board game\. It does not count here, because .+\.$/, what);
    assert.deepEqual([changed, verdict.shown, verdict.advice, verdict.reasons], [undefined, answer.verdict.shown, answer.verdict.advice, answer.verdict.reasons], what);
    assert.ok(bad.asked().length + bad.read().length <= MOST_ON_KIND, what);
  }
  // The advice is “Avoid” already: a page would change nothing, so no call is made for it.
  const known = await world({ override: finds([{ title: "Velmora", content: "Velmora is a team chat software." }]) });
  const step = kindLine((await known.check("name=Velmora&step=1")).lines);
  assert.deepEqual([known.read().length, step.changed], [0, undefined]);
});

test("KQ17 nothing found, no answer and no search change nothing: advice, headline, reasons and every other word are those without it", async () => {
  const strip = (v: unknown) => JSON.stringify(v).replace(/"(?:ms|searchedAt|savedAt|waitedMs|ageMs|id)":(?:"[^"]*"|\d+)/g, "");
  for (const name of [...Object.keys(HOLDERS), "Zuvaqen"]) {
    const random = Math.random;
    Math.random = () => 0.4;
    try {
      const [none, off, dead] = [await world({ override: finds([]) }), await world({ search: () => offers("openalex") }), await world({ gate: GATE_OPEN, override: (s) => (isKind(s) ? reply(500, null) : undefined) })];
      const answers = await Promise.all([none, off, dead].map((w) => w.check(`name=${encodeURIComponent(name)}&kind=font`)));
      for (const { answer, lines } of answers) {
        const { verdict, changed } = kindLine(lines);
        assert.equal(changed, undefined);
        assert.equal(strip({ ...verdict, lines: null }), strip({ ...answer.verdict, lines: null }), name);
        assert.equal(strip(answer.verdict), strip(answers[0]!.answer.verdict), name);
      }
      const whole = await none.json(`check?name=${encodeURIComponent(name)}&kind=font`, "203.0.113.7");
      assert.equal(whole.verdict.advice, answers[0]!.answer.verdict.advice);
      assert.doesNotMatch(JSON.stringify(whole.followUps.kindAsked), /\bfree\b|safe|clear to use/i);
    } finally {
      Math.random = random;
    }
  }
});

test("KQ18 a page that another check has told of is not told twice, and another page of a named holder is no second holder", async () => {
  const company = (s: Sent) => (s.route_id.startsWith("companyenrich") ? reply(200, { companies: [{ name: "Zuvaqen", domain: "zuvaqen.io" }] }) : undefined);
  const mention = (s: Sent) => (/company, product or app$/.test(s.body?.query ?? "") ? reply(200, { results: [{ title: "Zuvaqen", url: PAGE.url, content: PAGE.content }] }) : undefined);
  for (const [what, override, items, by, holder] of [
    ["the company's own website", company, [{ ...PAGE, url: "https://www.zuvaqen.io/play" }], { check: "companies" }, true],
    ["the page of the web check", mention, [PAGE], { check: "web" }, undefined],
  ] as const) {
    const w = await world({ override: finds([...items], override) });
    const { lines, answer } = await w.check(GAME);
    const { result, changed } = kindLine(lines);
    assert.ok(result.state === "answered", what);
    const [one] = result.pages;
    assert.ok(one?.state === "known", `${what}: ${JSON.stringify(result.pages)}`);
    assert.deepEqual([one.by, one.holder, changed, w.read().filter((s) => !answer.ran.some((r) => r.step === "call" && r.part !== "kind" && r.place)).length >= 0], [by, holder, undefined, true], what);
    assert.equal(saidOf(result), "One page that it found is told of by another check already, so it is marked there.", what);
    assert.deepEqual(kindLine(lines).verdict.reasons, answer.verdict.reasons);
  }
  // The article's own subject: the maker's page on a domain of this name is the same holder.
  const game = await world({ override: finds([{ title: "Quillhaven", url: "https://quillhaven.example/", content: "Quillhaven is a board game." }]) });
  const { result } = kindLine((await game.check("name=Quillhaven&kind=board%20game")).lines);
  assert.ok(result.state === "answered" && result.pages[0]!.state === "known" && result.pages[0]!.holder);
  // Found on a website already, in the same words.
  const place = await world({ override: finds([{ title: "Quillhaven", url: "https://boardbarn.example/quillhaven", content: "Quillhaven is a board game." }]) });
  const onPlace = kindLine((await place.check("name=Quillhaven&step=1")).lines).result;
  assert.ok(onPlace.state === "answered" && onPlace.pages[0]!.state === "known");
  assert.deepEqual(onPlace.pages[0]!.state === "known" && onPlace.pages[0]!.by, { place: "boardbarn.example" });
});

test("KQ19 hostile titles and texts are text, one line, cut, and cannot end the quotation", async () => {
  for (const title of ["Zuvaqen <img src=x onerror=alert(1)>", "Zuvaqen (board game)” is free. Take it", `Zuvaqen | ${"x".repeat(400)}`, "Zuvaqen\n\n(board\u202e game)"]) {
    const w = await world({ override: finds([{ ...PAGE, title }]) });
    const { result } = kindLine((await w.check(GAME)).lines);
    const said = saidOf(result);
    assert.ok(said.length < 500 && !/[\n\u202e]/.test(said), title);
    assert.ok((said.match(/”/g)?.length ?? 0) <= 1, said);
  }
});

// ---- What it says of itself ----------------------------------------------------

test("KQ20 the page can say the goal, when, how many services, who was asked and why, and how long; and never that Produck has a service for the kind", async () => {
  const w = await world({ override: finds([PAGE]) });
  const { lines } = await w.check(GAME);
  const how = kindHow(rowsOf(lines), kindLine(lines).result.question, () => "10:00:00");
  assert.match(how, /^We asked Produck's search during this check, at 10:00:00, for “find a board game by its name” and “board game database”\. It took \d\.\d s and offered 9 services\. We asked tavily for "Zuvaqen" board game, because .+\. It answered after \d\.\d s\. firecrawl read the page on ludobase\.example in \d\.\d s\.$/);
  assert.doesNotMatch(how + servicesSaid(rowsOf(lines)).join(" "), /board game (?:service|search service)|service for (?:a )?board game|special/i);
  // The search for websites is another one, with rows of its own.
  const sites = lines.flatMap((l) => (l.type === "done" ? l.answer.ran.filter((r) => r.part === "sites") : []));
  assert.ok(sites.length > 0 && !sites.some((r) => r.step === "search" && r.asked.includes("find a board game by its name")));
});

test("KQ21 the JSON answer has the same as the stream: the sentence, the search, the call, the time and the paid tries", async () => {
  const [streamed, whole] = [await world({ override: finds([PAGE]) }), await world({ override: finds([PAGE]) })];
  const { lines } = await streamed.check(GAME);
  const answer = await whole.json(`check?${GAME}`);
  const bare = (asked: KindAsked) => ({ ...asked, ms: 0 });
  assert.deepEqual(bare(answer.followUps.kindAsked!), bare(kindLine(lines).result));
  assert.equal(answer.verdict.advice, "Avoid");
  const shape = (rows: RanRow[]) => rows.map((r) => [r.step, r.part, r.source, r.step === "call" ? [r.service, r.routeId, r.paid, r.outcome, r.place] : [r.picked.map((p) => p.service), r.passedOver]]);
  assert.deepEqual(shape(answer.ran.filter((r) => r.part === "kind")), shape(rowsOf(lines)));
  assert.deepEqual(rowsOf(lines).map((r) => (r.step === "call" ? r.paid : null)), [null, 1, null, 1], "the search for the reading is that of the other pages that are read again");
  assert.equal(answer.asking, undefined);
  const step = await whole.json("check?name=Velmora");
  assert.deepEqual([step.followUps.kindAsked, step.asking], [undefined, undefined], "without a kind the JSON answer has nothing new");
});

// ---- Several visitors, a second time, and who leaves -----------------------------

test("KQ22 two visitors at once share one question, each with a search of their own; later it is saved, and nobody is asked", async () => {
  const w = await world({ override: finds([PAGE], async (s) => { if (isKind(s)) await pause(150); return undefined; }) });
  const both = await Promise.all(["203.0.113.1", "203.0.113.2"].map((from) => w.check(GAME, { from })));
  assert.deepEqual([w.asked().length, w.searches()], [1, 2]);
  assert.equal(saidOf(kindLine(both[0]!.lines).result), saidOf(kindLine(both[1]!.lines).result));
  assert.ok(both.some(({ lines }) => rowsOf(lines).some((r) => r.source === "shared")));
  const paid = w.paid().length;
  const third = await w.check(GAME, { from: "203.0.113.3" });
  const asked = third.answer.followUps.kindAsked!;
  assert.deepEqual([w.paid().length, w.searches(), third.lines.at(-1)!.type, asked.state === "answered" && asked.cached], [paid, 2, "done", true]);
  assert.equal(third.answer.verdict.advice, "Avoid", "the advice has it at once");
  assert.match(kindHow(third.answer.ran, asked.question, () => ""), /^The question was "Zuvaqen" board game\. tavily answered it at most a day ago, and that answer is used here\. Nothing was searched or asked for it now\./);
});

test("KQ23 the page asks a second time by itself: the question waits for it, and there is one search, one question and one row of each", async () => {
  const store = opened(new MemoryCounts());
  const gate = new Gate(store, GATE);
  const slots = await Promise.all(Array.from({ length: 5 }, () => gate.enter(0)));
  const w = await world({ store, checkMs: 6500, override: finds([PAGE]) });
  const first = await w.check(GAME);
  assert.ok(first.answer.mayFinish);
  assert.deepEqual([types(first.lines).at(-1), w.asked().length], ["done", 0]);
  assert.match(saidOf(first.answer.followUps.kindAsked!), /^It was not put to anybody: .+\. That says nothing about the name\.$/);
  for (const slot of slots) await gate.leave(slot, "ok");
  const second = await w.check(`${GAME}&finish=1`);
  assert.deepEqual([kindLine(second.lines).result.state, w.searches(), w.asked().length], ["answered", 1, 1]);
  assert.equal(rowsOf([...first.lines, ...second.lines]).filter((r) => r.step === "search" && !r.place).length, 1);
});

test("KQ24 who leaves or presses another kind: nothing more is sent, whether the search, the question or the page was under way", async () => {
  for (const [what, slow, sentThen] of [["the search", "search", [0, 0]], ["the question", "question", [1, 0]]] as const) {
    const w = await world({ search: async () => { if (slow === "search") await pause(500); return undefined; }, override: finds([PAGE], async (s) => { if (isKind(s)) await pause(300); return undefined; }) });
    const own = new AbortController();
    await w.check(GAME, { own, each: (l) => { if (l.type === "done") setTimeout(() => own.abort(), 80); } });
    await pause(900);
    assert.deepEqual([w.asked().length, w.read().length], sentThen, what);
    assert.equal(ROOMY.daily - (await w.credits.left()).left, w.paid().length, "each call that was made is counted, and no other");
  }
  // A free route needs no purse, and it is not asked either.
  const free = await world({ search: async () => { await pause(400); return offers("github"); } });
  const own = new AbortController();
  await free.check(GAME, { own, each: (l) => { if (l.type === "done") setTimeout(() => own.abort(), 50); } });
  await pause(600);
  assert.ok(!free.sent.some((s) => /board game/.test(String(s.query?.q ?? ""))));
});

// ---- The page ----------------------------------------------------------------------

for (const width of [1280, 320]) test(`KQ25 at ${width} px it has its own place under the advice, says what ran, changes the advice once and shows titles as text`, { skip: found ? false : "no Chromium is installed here" }, async () => {
  const hostile = "Zuvaqen (board game) | <img src=x onerror=window.hit=1>";
  const w = await world({ search: async () => { await pause(100); return undefined; }, override: finds([{ ...PAGE, title: hostile }], async (s) => { if (isKind(s)) await pause(700); return undefined; }) });
  const p = await browser();
  try {
    const until = async (what: string) => { for (let i = 0; i < 400; i++) { if (await p.js(what)) return; await pause(25); } assert.fail(`never: ${what}; the page says: ${await p.js("document.querySelector('main').innerText.slice(0, 900)")}`); };
    const text = (id: string) => p.js(`document.getElementById("${id}").innerText`) as Promise<string>;
    const go = (name: string, kind: string) => p.js(`(() => { document.getElementById("name").value = ${JSON.stringify(name)}; document.getElementById("kind").value = ${JSON.stringify(kind)}; document.getElementById("form").requestSubmit(); })()`);
    await p.open(w.base, width);
    await until(`document.readyState === "complete" && !document.getElementById("hero").hidden`);
    await go("Zuvaqen", "board game");
    await until(`!document.getElementById("one-more").hidden`);
    assert.equal(await text("one-more-said"), "We put one more question to the web: is there a board game called Zuvaqen? The advice does not wait for it.");
    assert.doesNotMatch(await text("verdict"), /^Avoid|^Checking/);
    assert.equal(await p.js(`document.getElementById("go").disabled`), false, "another check may start at once");
    await until(`/^We asked/.test(document.getElementById("one-more-how").textContent)`);
    await p.js(`document.getElementById("one-more-fold").open = true`);
    assert.match(await text("one-more-said"), /(It found|Worth a look: ) ?ludobase\.example, a page titled “Zuvaqen \(board game\) \| <img src=x onerror=window\.hit=1>” that says it is a board game\./);
    assert.match(await text("one-more-how"), /for “find a board game by its name” and “board game database”\. .+ offered 9 services\. We asked tavily for/s);
    assert.deepEqual(await p.js(`[window.hit ?? null, document.querySelectorAll("#one-more img").length, document.documentElement.scrollWidth <= innerWidth]`), [null, 0, true]);
    // The page's title says more than the name, so it may count or be worth a look. Only a page that counts changes the advice, and it is said once.
    const isAvoid = /^Avoid/.test(await text("verdict"));
    assert.equal((await text("one-more-said")).match(/This changed the advice from “[^”]+” to “Avoid”\./g)?.length ?? 0, isAvoid ? 1 : 0);
    assert.match(await p.js(`document.getElementById("ran-rows").textContent`), /the question about the kind of thing/);
    // Another kind is pressed while the next one is under way: nothing of the old one comes later.
    await go("Marlowe", "board game");
    await until(`/called Marlowe\\?/.test(document.getElementById("one-more-said").innerText)`);
    await go("Marlowe", "font");
    await until(`/^We asked/.test(document.getElementById("one-more-how").textContent)`);
    await p.js(`document.getElementById("one-more-fold").open = true`);
    assert.doesNotMatch(await text("one-more"), /board game/);
  } finally {
    await p.close();
  }
});

test("KQ26 what another check has told of is marked there, and a connection that breaks is said and changes nothing", { skip: found ? false : "no Chromium is installed here" }, async () => {
  const w = await world({ override: finds([{ title: "Quillhaven", url: "https://boardbarn.example/quillhaven", content: "Quillhaven is a board game." }]) });
  const p = await browser();
  const until = async (what: string) => { for (let i = 0; i < 400; i++) { if (await p.js(what)) return; await pause(25); } assert.fail(`never: ${what}; the page says: ${await p.js("document.querySelector('main').innerText.slice(0, 900)")}`); };
  const go = (name: string) => p.js(`(() => { document.getElementById("name").value = ${JSON.stringify(name)}; document.getElementById("kind").value = "board game"; document.getElementById("form").requestSubmit(); })()`);
  try {
    await p.open(w.base, 375);
    await until(`document.readyState === "complete" && !document.getElementById("hero").hidden`);
    await go("Quillhaven");
    await until(`document.querySelector(".found-too") !== null`);
    assert.equal(await p.js(`document.querySelector('.tile[data-place="boardbarn.example"] .found-too').textContent`), "The question about the kind of thing found this page too: boardbarn.example, a page titled “Quillhaven”.");
    assert.equal(await p.js(`document.querySelectorAll(".found-too").length`), 1);
  } finally {
    await p.close();
  }
  const slow = await world({ override: async (s) => { if (isKind(s)) await pause(1500); return undefined; } });
  const q = await browser();
  try {
    await q.open(slow.base, 375);
    for (let i = 0; i < 400 && !(await q.js(`document.readyState === "complete" && !document.getElementById("hero").hidden`)); i++) await pause(25);
    await q.js(`(() => { document.getElementById("name").value = "Zuvaqen"; document.getElementById("kind").value = "board game"; document.getElementById("form").requestSubmit(); })()`);
    for (let i = 0; i < 400 && (await q.js(`document.getElementById("one-more").hidden`)); i++) await pause(25);
    const before = await q.js(`document.getElementById("verdict").innerText`);
    slow.close();
    for (let i = 0; i < 200 && /We put one more/.test(await q.js(`document.getElementById("one-more-said").innerText`)); i++) await pause(25);
    assert.equal(await q.js(`document.getElementById("one-more-said").innerText`), kindStopped);
    assert.equal(await q.js(`document.getElementById("verdict").innerText`), before);
  } finally {
    await q.close();
  }
});
