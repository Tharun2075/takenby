/** A page of exactly this name that comes after the checks, at the .com or by the question about the kind: no sentence denies it. */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { FullAnswer, StreamLine } from "../src/server.ts";
import { besideChecks, chosenLine, foundLater, noPage, type Piece, stepSaid } from "../src/page-lines.ts";
import { sitesSaid } from "../src/kind.ts";
import type { ComPage, KindPage, PlaceResult, SitesResult } from "../src/facts.ts";
import { judge, type Verdict } from "../src/verdict.ts";
import { browser, found } from "./browser.ts";
import { reply, type Sent } from "./helpers.ts";
import { invented, pause, type WorldOptions } from "./holders.ts";

const open: { close(): void }[] = [];
after(() => open.forEach((w) => w.close()));
const ROOMY = { limits: { daily: 1000, event: 1000, visitor: 1000 }, gate: { atOnce: 5, balance: 100_000 } };
const COM = "https://www.zuvaqen.com/";
const HOST = "ludobase.example";
const isCom = (s: Sent) => /^https:\/\/[\w-]+\.com\/$/.test(s.body?.url ?? "");
const isKind = (s: Sent) => /^"[^"]+" (?!company, product or app$)./.test(s.body?.query ?? "") && !s.body?.includeDomains && !s.body?.include_domains;
const loaded = (title: string, { status = 200, url = COM } = {}) => reply(200, { success: true, data: { markdown: "", metadata: { statusCode: status, title, url } } });
/** The .com is held unless `free`, and the page there has this title. */
async function world(com: unknown, { free = false, override, ...options }: { free?: boolean; override?: (s: Sent) => unknown } & Omit<WorldOptions, "override"> = {}) {
  const w = await invented({ ...ROOMY, ...options, override: async (s) => (await override?.(s)) ?? (isCom(s) ? (typeof com === "string" ? loaded(com) : com)
    : s.route_id.startsWith("vercel") && !free ? reply(200, { results: s.body.domains.map((domain: string) => ({ domain, available: false })) }) : undefined) });
  open.push(w);
  const json = async (query: string) => (await (await fetch(`${w.base}/api/check?${query}`, { headers: { "x-visitor": "203.0.113.9" } })).json()) as FullAnswer;
  return { ...w, json };
}
const text = (pieces: Piece[]) => pieces.map((p) => (typeof p === "string" ? p : p.text)).join("");
const lineOf = <T extends StreamLine["type"]>(lines: StreamLine[], type: T) => lines.flatMap((l) => (l.type === type ? [l as Extract<StreamLine, { type: T }>] : []))[0]!;
/** Says that there is none, and does not name the page that came later. "No holder found" on the card of the company register speaks of companies only. */
const DENIES = /no page with exactly this name (?:was )?found(?! on |, apart from| by this search)|nobody with exactly this name|no exact page found(?!, apart from)|(?:no page|first \d+ pages) found has exactly|\bonly one small use/i;
/** Everything of the result that the page shows in words. */
const saidBy = (v: Verdict, answer: FullAnswer) => [v.line, v.reason, v.rest, text(v.lines.who), v.lines.found, v.lines.lacks, v.lines.next, v.cells.web.word, ...v.reasons.map((r) => r.text),
  ...(answer.checks.web.state === "answered" && answer.checks.web.facts.mentions.length === 0 ? [noPage(answer.checks.web.facts, besideChecks(answer.followUps).apart !== "")] : [])].join("\n");
const advice = ({ label, advice, shown, reasons, uses, taken, missing, tiles }: Verdict) => ({ label, advice, shown, reasons, uses, taken, missing, tiles });
const OWN = "zuvaqen.com: the page there has this name in its title.";
const APART = "Look closer. zuvaqen.com cannot be registered, but no page with exactly this name was found, apart from the one at the .com.";
const BEFORE = "Look closer. zuvaqen.com cannot be registered, but no page with exactly this name was found in the checks that answered.";

test("ND1 a page at the .com with exactly this name: the headline changes when its line arrives, and the advice, the reasons and the order stay", async () => {
  const w = await world("Zuvaqen: garden tools");
  const { answer, lines } = await w.check("name=Zuvaqen");
  assert.equal(answer.verdict.line, BEFORE, "while it is still being read");
  assert.equal(answer.reading, "zuvaqen.com");
  const { verdict } = lineOf(lines, "com");
  assert.equal(verdict.line, APART);
  assert.equal(text(verdict.lines.who), OWN);
  assert.deepEqual(advice(verdict), advice(answer.verdict));
  assert.deepEqual([verdict.cells.web.word, answer.verdict.cells.web.word, verdict.cells.legal.word], ["No holder found here", "No holder found", "No holder found"]);
  // The second check of the same name has it from the saved page, and the whole JSON answer is the same.
  const again = await w.check("name=Zuvaqen");
  assert.equal(lineOf(again.lines, "com"), undefined);
  for (const [what, saved] of [["saved", again.answer], ["not streamed", await w.json("name=Zuvaqen")], ["not streamed, first", await (await world("Zuvaqen: garden tools")).json("name=Zuvaqen")]] as const) {
    assert.deepEqual([saved.verdict.line, text(saved.verdict.lines.who)], [APART, OWN], what);
    assert.deepEqual(advice(saved.verdict), advice(verdict), what);
    assert.doesNotMatch(saidBy(saved.verdict, saved), DENIES, what);
    assert.deepEqual(judge(saved).line, saved.verdict.line, "the rules give the same from the whole answer");
  }
});

test("ND2 with a failed check, with a weak find, and with a kind and the step beside it, nothing denies the page either", async () => {
  const down = (s: Sent) => (/^companyenrich/.test(s.route_id) || /company, product or app$/.test(s.body?.query ?? "") ? reply(500, null) : undefined);
  const weak = (s: Sent) => (/company, product or app$/.test(s.body?.query ?? "") ? reply(200, { results: [{ title: "Zuvaqen", url: "https://notes.example/zuvaqen", content: "" }] }) : undefined);
  for (const [what, query, override, line] of [
    ["a failed check", "name=Zuvaqen", down, /^Look closer\. /],
    ["a weak find", "name=Zuvaqen", weak, /and one small use was found/],
    ["a kind", "name=Zuvaqen&kind=board%20game", undefined, /apart from the one at the \.com/],
    ["the step", "name=Tamberly&step=1", undefined, /^Look closer\. /], ["the step of a holder", "name=Quillhaven&step=1", undefined, /./],
  ] as const) {
    const name = /name=(\w+)/.exec(query)![1]!;
    const go = (title: string) => world(loaded(title, { url: `https://${name.toLowerCase()}.com/` }), { ...(override && { override }) });
    const { answer, lines, step } = await (await go(`${name}: garden tools`)).check(query);
    const { result, verdict } = lineOf(lines, "com");
    assert.ok(result.state === "answered" && result.from !== "companies" && result.holder, what);
    const all = { ...answer, followUps: { ...answer.followUps, com: result } };
    assert.match(verdict.line, line, what);
    assert.doesNotMatch(saidBy(verdict, all), DENIES, what);
    const stood = step?.changed ? step.verdict : answer.verdict;
    assert.deepEqual([verdict.label, verdict.shown, verdict.reasons.map((r) => r.text)], [stood.label, stood.shown, stood.reasons.map((r) => r.text)], what);
    // Without the name in its title every sentence is the one that stood before.
    const plain = await (await go("Garden tools")).check(query);
    const other = plain.step?.changed ? plain.step.verdict : plain.answer.verdict;
    const late = lineOf(plain.lines, "com").verdict;
    assert.deepEqual([late.line, late.lines, late.cells, late.rest], [other.line, other.lines, other.cells, other.rest], what);
  }
});

test("ND3 a title without the name, a page that was not read, a parked page and an offer to sell change no sentence", async () => {
  for (const [what, com] of [["no name", "Garden tools"], ["another name", "Zuvaqens of the world"], ["not read", reply(500, null)], ["refused", loaded("Zuvaqen", { status: 403 })], ["parked", "Zuvaqen.com is parked"], ["for sale", "Zuvaqen.com is for sale"], ["robot check", "Just a moment..."], ["empty", ""]] as const) {
    const w = await world(com);
    const { answer, lines } = await w.check("name=Zuvaqen");
    const { result, verdict } = lineOf(lines, "com");
    assert.ok(result.state === "failed" || (result.from === "page" && !result.holder), what);
    assert.deepEqual(verdict, answer.verdict, what);
    assert.equal(verdict.line, BEFORE, what);
    assert.equal(text(verdict.lines.who), "Nobody with exactly this name was found.", what);
  }
});

const PAGE = { title: "Zuvaqen", url: `https://${HOST}/zuvaqen`, content: "Zuvaqen is a board game for two to four players." };
const GAME = "name=Zuvaqen&kind=board%20game";
/** What the question about the kind finds, and what comes when a page of it is opened again. */
const kindFinds = (items: object[], again: unknown) => (s: Sent) => (isKind(s) ? reply(200, { results: items }) : /ludobase|second/.test(JSON.stringify(s.body ?? {})) ? again : undefined);
const SECOND = { ...PAGE, url: "https://second.example/zuvaqen" };
/** [why it is only worth a look, what the question finds, the answer for the page itself, how many it is] */
const LOOKS: [string, object[], unknown, string][] = [
  ["refused", [PAGE], loaded("Zuvaqen", { status: 403, url: PAGE.url }), "one"],
  ["could not be read", [PAGE], reply(500, null), "one"],
  ["speaks of the past", [{ ...PAGE, content: "Zuvaqen was a board game that is no longer published." }], undefined, "one"],
  ["not opened, and one refused", [PAGE, SECOND], loaded("Zuvaqen", { status: 403, url: PAGE.url }), "2"],
];
test("ND4 a page worth a look of exactly this name is not denied, with and without a page at the .com, and the advice stays", async () => {
  for (const [why, items, again, many] of LOOKS) {
    const alone = await (await world("", { free: true, override: kindFinds(items, again) })).check(GAME);
    const { result, verdict } = lineOf(alone.lines, "kind");
    assert.ok(result.state === "answered" && result.pages.length === items.length && result.pages.every((p) => p.state === "look" && p.exact), `${why}: ${JSON.stringify(result)}`);
    assert.equal(alone.answer.verdict.line, "No exact page found. No page with exactly this name was found in the checks that answered, and zuvaqen.com can be registered.", why);
    assert.equal(verdict.line, `No exact page found, apart from ${many} worth a look, and zuvaqen.com can be registered.`, why);
    assert.equal(verdict.reason, `No page with exactly this name was found, apart from ${many} worth a look, and zuvaqen.com can be registered.`, why);
    assert.equal(text(verdict.lines.who), "Not clear yet. Open the page that was found and see for yourself.", why);
    assert.deepEqual(advice(verdict), advice(alone.answer.verdict), why);
    assert.doesNotMatch(saidBy(verdict, { ...alone.answer, followUps: { ...alone.answer.followUps, kindAsked: result } }), DENIES, why);

    const both = await (await world("Zuvaqen: garden tools", { override: kindFinds(items, again) })).check(GAME);
    const last = both.lines.filter((l) => l.type === "com" || l.type === "kind").at(-1)!;
    assert.ok(last.type === "com" || last.type === "kind");
    assert.equal(last.verdict.line, `Look closer. zuvaqen.com cannot be registered, but no page with exactly this name was found, apart from the one at the .com and ${many} worth a look.`, why);
    assert.equal(text(last.verdict.lines.who), `Not clear yet. Open the page that was found and see for yourself. And ${OWN}`, why);
    assert.deepEqual(advice(last.verdict), advice(both.answer.verdict), why);
    // Beside a .com that says nothing only the page worth a look is named.
    const beside = await (await world("Garden tools", { override: kindFinds(items, again) })).json(GAME);
    assert.equal(beside.verdict.line, `Look closer. zuvaqen.com cannot be registered, but no page with exactly this name was found, apart from ${many} worth a look.`, why);
  }
});

test("ND5 a page whose title says more than the name is no page of exactly this name, so the headline stays", async () => {
  const longer = { ...PAGE, title: "Zuvaqen: The Harvest Expansion" };
  for (const com of ["", "Garden tools"]) {
    const w = await world(com, { free: com === "", override: kindFinds([longer], loaded(longer.title, { url: PAGE.url })) });
    const { answer, lines } = await w.check(GAME);
    const { result, verdict } = lineOf(lines, "kind");
    assert.ok(result.state === "answered");
    assert.deepEqual(result.pages.map((p) => [p.state, p.state === "look" && p.why, p.state === "look" && p.exact]), [["look", "its title says more than the name", undefined]]);
    assert.deepEqual(verdict, answer.verdict);
  }
});

test("ND6 with a gap beside it both are said, and the gap stays in the headline", async () => {
  const w = await world("", { free: true, override: (s) => (s.route_id.startsWith("gleif") ? reply(500, null) : isKind(s) && !/board game/.test(s.body.query) ? reply(200, { results: [] }) : kindFinds([PAGE], loaded("", { status: 403, url: PAGE.url }))(s)) });
  const { lines, answer } = await w.check(GAME);
  assert.match(answer.verdict.line, /^No exact page found, but /);
  assert.equal(lineOf(lines, "kind").verdict.line, answer.verdict.line.replace("found, but", "found, apart from one worth a look, but"));
});

test("ND7 a website where our own search found nothing and another question found a page does not say that there is none", async () => {
  const at = { ...PAGE, url: "https://boardbarn.example/zuvaqen" };
  const refused = (s: Sent) => (isKind(s) ? reply(200, { results: [at] }) : (s.body?.url ?? "").includes("boardbarn") ? loaded("Zuvaqen", { status: 403, url: at.url }) : undefined);
  const w = await world("", { free: true, override: refused });
  const answer = await w.json(GAME);
  const places = answer.places!;
  assert.deepEqual(foundLater(places, answer.followUps), ["boardbarn.example"]);
  assert.match(answer.verdict.rest, /No page with exactly this name was found on gameshelf\.example\./);
  assert.match(answer.verdict.lines.found, /Not found on gameshelf\.example\./);
  assert.match(chosenLine(answer), /no page with exactly this name found by this search/);
  assert.match(sitesSaid(answer.sites!, "Zuvaqen", places, foundLater(places, answer.followUps)).join(" "), /found on gameshelf\.example\. On boardbarn\.example this search found no such page\./);
  const without = { ...answer, followUps: { ...answer.followUps, kindAsked: undefined } };
  assert.match(chosenLine(without as unknown as FullAnswer), /no page with exactly this name found;/);
  // The sentence of the step, when a website did not answer.
  const down: PlaceResult = { ...places[1]!, state: "failed", why: "no answer" } as PlaceResult;
  assert.match(stepSaid("Zuvaqen", { sites: answer.sites as SitesResult, places: [places[0]!, down] }, [], answer.followUps), /found by this search/);
  // The .com that a visitor chose by hand as a website.
  const hand = await (await world("Zuvaqen: garden tools")).json("name=Zuvaqen&places=zuvaqen.com");
  assert.deepEqual(foundLater(hand.places!, hand.followUps), ["zuvaqen.com"]);
  assert.match(chosenLine(hand), /found by this search/);
});

test("ND8 the same page at the .com and by the question is one page", () => {
  const com = { domain: "zuvaqen.com", state: "answered", from: "page", service: "a", cached: false, title: "Zuvaqen", url: COM, says: "title", status: 200, holder: true, said: "" } as ComPage;
  const look = (url: string): KindPage => ({ title: "Zuvaqen", url, site: "x", state: "look", why: "y", exact: true });
  const asked = (...pages: KindPage[]) => ({ kind: "game", question: "", said: [], state: "answered" as const, service: "a", ms: 1, cached: false, results: 1, pages });
  assert.equal(besideChecks({ com, kindAsked: asked(look(COM)) }).apart, "the one at the .com");
  assert.equal(besideChecks({ com, kindAsked: asked(look(PAGE.url), look(SECOND.url)) }).apart, "the one at the .com and 2 worth a look");
  assert.deepEqual(besideChecks({}), { apart: "", hasLook: false });
});

test("ND9 no sentence of the whole visible page denies the page at the .com or the one worth a look, live and from the saved answer", { skip: found ? false : "no Chromium is installed here" }, async () => {
  const p = await browser();
  const until = async (what: string) => { for (let i = 0; i < 400; i++) { if (await p.js(what)) return; await pause(25); } assert.fail(`never: ${what}`); };
  const whole = () => p.js(`(() => { for (const d of document.querySelectorAll("main details")) d.open = true; return document.querySelector("main").innerText; })()`) as Promise<string>;
  const headline = () => p.js(`document.getElementById("verdict").innerText`) as Promise<string>;
  const go = (kind: string) => p.js(`(() => { document.getElementById("name").value = "Zuvaqen"; document.getElementById("kind").value = ${JSON.stringify(kind)}; document.getElementById("form").requestSubmit(); })()`);
  const start = async (base: string) => { await p.open(base, 375); await until(`document.readyState === "complete" && !document.getElementById("hero").hidden && location.origin === "${base}"`); };
  try {
    const w = await world("", { override: async (s) => { if (isCom(s)) { await pause(500); return loaded("Zuvaqen: garden tools"); } return undefined; } });
    await start(w.base);
    await go("");
    await until(`/as soon as it is read/.test(document.getElementById("com").innerText)`);
    const look = () => p.js(`[document.getElementById("verdict").querySelector(".word, span")?.className, document.querySelector("#verdict").className]`);
    const [before, colour] = [await headline(), await look()];
    assert.match(before, /in the checks that answered/);
    await until(`/opens a page titled/.test(document.getElementById("com").innerText)`);
    assert.match(await headline(), /apart from the one at the \.com/);
    assert.deepEqual(await look(), colour);
    const live = await whole();
    assert.equal(await p.js(`document.querySelector('[data-check="web"] .state').innerText`), "No holder found here");
    assert.match(live, /No page found by this search has exactly this name in its title|None of the first \d+ pages found by this search/);
    assert.doesNotMatch(live, DENIES);
    await go("");
    await until(`/opens a page titled/.test(document.getElementById("com").innerText) && /apart from/.test(document.getElementById("verdict").innerText)`);
    assert.doesNotMatch(await whole(), DENIES);

    const refused = { title: "Zuvaqen", url: "https://boardbarn.example/zuvaqen", content: PAGE.content };
    const k = await world("", { free: true, override: (s) => (isKind(s) ? reply(200, { results: [refused] }) : (s.body?.url ?? "").includes("boardbarn") ? loaded("Zuvaqen", { status: 403, url: refused.url }) : undefined) });
    await start(k.base);
    await go("board game");
    await until(`/Worth a look/.test(document.getElementById("one-more").innerText)`);
    assert.match(await headline(), /^No exact page found, apart from one worth a look, and zuvaqen\.com can be registered\.$/);
    const said = await whole();
    assert.doesNotMatch(said, DENIES);
    assert.match(said, /On boardbarn\.example this search found no such page/);
  } finally {
    await p.close();
  }
});
