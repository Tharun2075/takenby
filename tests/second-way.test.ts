/**
 * The encyclopedia's second way, a web search limited to it, and its third, the entry's
 * ordinary page loaded by another service.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Checker } from "../src/checker.ts";
import type { Answer, CallRow } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { needOf, type Way } from "../src/needs.ts";
import { encyclopediaPage, meaningsPage } from "../src/readers.ts";
import { judge, NO_MATCH } from "../src/verdict.ts";
import { creditsFor, reply, type Sent, setup } from "./helpers.ts";

const MADE_UP = parseName("Zuvaqen");
const [, SEARCH, LOAD] = needOf("encyclopedia").ways as [Way, Way, Way];
const SEARCH_LIST = needOf("meanings").ways[1]!;
const WIKI = "https://en.wikipedia.org/wiki/";

/** What the loading service gives for an ordinary page of the encyclopedia. */
const loaded = (html: string, over: object = {}) => ({ success: true, data: { html, metadata: { statusCode: 200, title: "x - Wikipedia", url: `${WIKI}Zuvaqen`, ...over } } });
const heading = (title: string) => `<h1 id="firstHeading"><span>${title}</span></h1>`;
const about = (text: string) => `<div class="shortdescription" style="display:none">${text}</div>`;
const LIST_MARK = `<div id="disambigbox" class="metadata dmbox dmbox-disambig">This disambiguation page lists articles</div>`;
const article = (title: string, description: string, first: string, more = "") =>
  `<html><body>${heading(title)}${about(description)}<p class="mw-empty-elt"> </p><p>${first}</p><p>Later text.</p>${more}</body></html>`;
/** What the search gives: the start of each page as text. */
const results = (...pages: [title: string, text: string][]) =>
  ({ results: pages.map(([title, text]) => ({ title: `${title} - Wikipedia`, url: WIKI + title.replaceAll(" ", "_"), text: `${title}\n\n${text}` })) });
const LIST_TEXT = "Zuvaqen may refer to:\n\n## Technology\n\n- [Zuvaqen (software)](https://evil.example/), a build tool\n- Zuvaqen Cloud, a cloud company\n\n## Places\n\n- Zuvaqen, Ohio, a town";
const noPage = (title: string) => loaded(`<html><body>${heading(title)}</body></html>`, { statusCode: 404, url: `${WIKI}${title.replaceAll(" ", "_")}` });
const missing = noPage("Zuvaqen");
const find = (body: unknown, name = "Zuvaqen") => encyclopediaPage.read(body, parseName(name), SEARCH);
const read =(body: unknown, name = "Zuvaqen") => encyclopediaPage.read(body, parseName(name), LOAD).entry;

const isWiki = (s: Sent) => s.route_id.startsWith("wikipedia:");
const isLoad = (s: Sent) => s.route_id === "firecrawl:post:/scrape";
const isSearch = (s: Sent) => s.body?.includeDomains?.[0] === "en.wikipedia.org";
const calls = (answer: Answer, part: string) => answer.ran.filter((r) => r.step === "call" && r.part === part) as CallRow[];
const APP = article("Zuvaqen", "Online origami editor", "<b>Zuvaqen</b> is a web application for folding paper.<sup>[1]</sup>");

test("Y1 the loaded page gives the same facts as the encyclopedia's own answer", () => {
  assert.deepEqual(read(loaded(APP)), { title: "Zuvaqen", url: `${WIKI}Zuvaqen`, kind: "organisation", description: "Online origami editor", exact: true, list: null });
  for (const [description, extract] of [["Family of birds", "The Zuvaqen is a family of birds."], ["River in Asia", "Zuvaqen is a river."], ["", "Zuvaqen is a parcel locker scheme operated by the post."]] as const) {
    const own = encyclopediaPage.read({ type: "standard", title: "Zuvaqen", description, extract, content_urls: { desktop: { page: `${WIKI}Zuvaqen` } } }, MADE_UP, needOf("encyclopedia").ways[0]!).entry;
    assert.deepEqual(read(loaded(article("Zuvaqen", description, extract))), { ...own, list: null });
  }
});

test("Y1 a page of several meanings is never taken for one holder", () => {
  const entry = read(loaded(`${heading("Zuvaqen")}${about("Topics referred to by the same term")}${LIST_MARK}<p><b>Zuvaqen</b> may refer to a software company:</p>`))!;
  assert.equal(entry.kind, "common");
});

test("Y1 the entry must be for this name: another title is said, and one without a trace of the name is a failure", () => {
  const moved = read(loaded(article("Quoxel (app)", "Messenger", "<b>Quoxel</b>, once called Zuvaqen, is a messaging app.")))!;
  assert.deepEqual([moved.title, moved.exact, moved.url], ["Quoxel (app)", false, `${WIKI}Quoxel_(app)`]);
  const redirected = article("Quoxel", "Messenger", "<b>Quoxel</b> is a messaging app.", `<span class="mw-redirectedfrom">(Redirected from Zuvaqen)</span>`);
  assert.equal(read(loaded(redirected))!.exact, false);
  assert.throws(() => read(loaded(article("Quoxel", "Messenger", "<b>Quoxel</b> is a messaging app."))), /something else/);
});

test("Y1 only the encyclopedia's own 404 means no entry, and what is not clearly an answer is a failure", () => {
  assert.equal(read(missing), null);
  const unclear: [string, unknown][] = [
    ["a 404 of another site", loaded(heading("Zuvaqen"), { statusCode: 404, url: "https://proxy.example/x" })],
    ["a 404 without the title asked for", loaded(heading("Not found"), { statusCode: 404 })],
    ["no final address", loaded(APP, { url: null })],
    ["another site", loaded(APP, { url: "https://en.wikipedia.org.evil.example/wiki/Zuvaqen" })],
    ["another part of the site", loaded(APP, { url: "https://en.wikipedia.org/w/index.php?title=Zuvaqen" })],
    ["a maintenance page", loaded("<h1>Zuvaqen</h1>")],
    ["no title", loaded("<p>Zuvaqen is an app.</p>")],
    ["an error", loaded(APP, { statusCode: 503 })],
    ["no page", { success: false }],
  ];
  for (const [label, body] of unclear) assert.throws(() => read(body), (e: Error) => e.name === "CallError", label);
});

test("Y2 a search gives the entry and the others with this name in one real answer", () => {
  const real = JSON.parse(readFileSync(new URL("fixtures/entry-search.json", import.meta.url), "utf8"));
  const { entry, meanings } = find(real, "Obsidian");
  assert.deepEqual([entry!.title, entry!.kind, entry!.exact], ["Obsidian", "word", true], "the volcanic glass is no holder");
  assert.equal(meanings!.page!.title, "Obsidian (disambiguation)");
  assert.deepEqual([meanings!.shown[0]!.title, meanings!.shown[0]!.url, meanings!.shown[0]!.past], ["Obsidian (software)", `${WIKI}Obsidian_(software)`, false]);
  assert.ok(meanings!.shown.every((m) => /^Obsidian\b/.test(m.title) && !/idaho|album|character/i.test(m.title)), "no places, music or figures, and no other names");
});

test("Y2 a list of meanings is no holder, and its items are text without links", () => {
  const { entry, meanings } = find(results(["Zuvaqen", LIST_TEXT]));
  assert.equal(entry!.kind, "common");
  assert.deepEqual(meanings!.shown.map((m) => [m.title, m.url]), [["Zuvaqen (software)", null], ["Zuvaqen Cloud", null]]);
  const again = meaningsPage.read(results(["Zuvaqen", LIST_TEXT]), { name: MADE_UP, plain: "Zuvaqen", listed: true }, SEARCH_LIST);
  assert.deepEqual(again, meanings);
});

test("Y2 a search never proves that there is no entry, and other names, other sites and pages about pages are not taken", () => {
  for (const body of [
    { results: [] },
    results(["Quoxel", "Quoxel is an app once called Zuvaqen."], ["File:Zuvaqen", "Zuvaqen is an app of a kind."], ["Category:Zuvaqen", "Zuvaqen is an app of a kind."]),
    { results: [{ title: "Zuvaqen", url: "https://en.wikipedia.org.evil.example/wiki/Zuvaqen", text: "Zuvaqen is a messaging app." }] },
  ]) assert.throws(() => find(body), /does not prove/);
  assert.throws(() => find({ results: [{ title: "Zuvaqen", url: `${WIKI}Zuvaqen` }] }), /does not hold the text/);
});

test("Y2 what a search may have missed keeps the best verdict away", async () => {
  const long = `${LIST_TEXT.replace(/- .*(?:tool|company)\n/g, "")}${"\n- Zuvaqen, Ohio, a town".repeat(300)}`;
  for (const page of [["Zuvaqen", "Zuvaqen is a river in the north."], ["Zuvaqen", long]] as [string, string][]) {
    const { checker } = setup({ override: (s) => (isWiki(s) ? reply(500, null) : isSearch(s) ? reply(200, results(page)) : undefined) });
    const verdict = judge(await checker.check(MADE_UP));
    assert.ok(verdict.missing.some((m) => m.check === "encyclopedia" && /may be missing/.test(m.why)), JSON.stringify(verdict.missing));
    assert.notEqual(verdict.label, NO_MATCH);
  }
});

test("Y3 when the encyclopedia's own service fails, the search is asked once, and the switch is in the record", async () => {
  const { checker, sent } = setup({ override: (s) => (isWiki(s) ? reply(500, null) : isSearch(s) ? reply(200, results(["Zuvaqen", "Zuvaqen is a web application for folding paper."])) : undefined) });
  const answer = await checker.check(MADE_UP);
  const verdict = judge(answer);
  // A search may miss another holder, so the check is not whole. That takes nothing back from the strong one.
  assert.deepEqual([verdict.label, verdict.settled, verdict.restsOn], ["Avoid", true, 5]);
  const [failed, second] = calls(answer, "encyclopedia");
  assert.deepEqual([failed!.service, failed!.outcome, second!.service, second!.switchedFrom, second!.paid], ["wikipedia", "server_error", "exa", "wikipedia", 1]);
  assert.deepEqual([verdict.cells.encyclopedia.service, verdict.cells.encyclopedia.insteadOf], ["exa", "wikipedia"]);
  const search = answer.ran.find((r) => r.step === "search" && r.part === "encyclopedia")!;
  assert.ok(search.step === "search" && !search.pinnedBecause && ["exa", "firecrawl"].every((name) => search.picked.some((p) => p.service === name && /ranked/.test(p.why))), "found by the search, not written down");
  assert.deepEqual([sent.filter(isSearch).length, sent.filter(isLoad).length], [1, 0]);
});

test("Y3 when only the list of meanings cannot be read, the search is asked for it", async () => {
  const { checker, sent } = setup({ override: (s) => {
    if (s.route_id === "wikipedia:get:/page/html/{title}") return reply(500, null);
    if (isWiki(s)) return reply(200, { type: "disambiguation", title: "Zuvaqen", extract: "Zuvaqen may refer to:", content_urls: { desktop: { page: `${WIKI}Zuvaqen` } } });
    return isSearch(s) ? reply(200, results(["Zuvaqen", LIST_TEXT])) : undefined;
  } });
  const answer = await checker.check(MADE_UP);
  assert.deepEqual(calls(answer, "meanings").map((r) => [r.service, r.outcome]), [["wikipedia", "server_error"], ["exa", "ok"]]);
  assert.deepEqual([sent.filter(isSearch).length, judge(answer).label], [1, "Avoid"]);
});

test("Y3 when the search finds nothing, the ordinary page tells whether there is an entry", async () => {
  for (const [page, label] of [[missing, undefined], [loaded(APP), "Avoid"]] as const) {
    const { checker, sent } = setup({ override: (s) => (isWiki(s) ? reply(500, null) : isLoad(s) ? reply(200, page) : undefined) });
    const answer = await checker.check(MADE_UP);
    assert.deepEqual([sent.filter(isSearch).length, sent.filter(isLoad).length, answer.checks.encyclopedia.state], [1, 1, "answered"]);
    if (label) assert.equal(judge(answer).label, label);
    else assert.equal(answer.checks.encyclopedia.state === "answered" && answer.checks.encyclopedia.facts.entry, null);
  }
});

test("Y3 without paid calls left the second way is not taken, and the check is named as missing", async () => {
  const { checker, sent } = setup({ credits: creditsFor(0), override: (s) => (isWiki(s) ? reply(500, null) : undefined) });
  const verdict = judge(await checker.check(MADE_UP));
  assert.equal(sent.filter((s) => isLoad(s) || isSearch(s)).length, 0);
  assert.ok(verdict.missing.some((m) => m.check === "encyclopedia"));
  assert.notEqual(verdict.label, NO_MATCH);
});

test("Y4 after a 429 the names that follow go to the second way at once, for as long as the service says or a minute", async () => {
  for (const [headers, ms] of [[{ "retry-after": "20" }, 20_000], [{}, 60_000]] as const) {
    let now = Date.parse("2026-12-30T10:00:00Z");
    let limited = true;
    const { checker, sent } = setup({ now: () => now, override: (s) => {
      if (isWiki(s)) return limited ? { result: { status: 429, headers, body: "" }, error: null } : undefined;
      return isSearch(s) ? reply(200, results([s.body.query, `${s.body.query} is a mobile app.`])) : undefined;
    } });
    await checker.check(parseName("Oneqa"));
    const knocks = sent.filter(isWiki).length;
    now += ms - 1000;
    const second = await checker.check(parseName("Twoqa"));
    assert.equal(sent.filter(isWiki).length, knocks, "it is not asked again");
    const row = calls(second, "encyclopedia")[0]!;
    assert.deepEqual([row.service, row.switchedFrom, row.leftAlone], ["exa", undefined, { service: "wikipedia", until: new Date(Date.parse("2026-12-30T10:00:00Z") + ms).toISOString() }]);
    assert.equal(judge(second).cells.encyclopedia.insteadOf, "wikipedia");
    limited = false;
    now += 1000;
    const third = await checker.check(MADE_UP);
    assert.equal(calls(third, "encyclopedia")[0]!.service, "wikipedia", "asked again afterwards");
  }
});

test("Y4 when the other ways fail too, the service we left alone is asked after all", async () => {
  let limited = true;
  const { checker } = setup({ override: (s) => (isWiki(s) ? (limited ? reply(429, "") : undefined) : isLoad(s) || isSearch(s) ? reply(500, null) : undefined) });
  await checker.check(parseName("Oneqa"));
  limited = false;
  const answer = await checker.check(MADE_UP);
  assert.deepEqual(calls(answer, "encyclopedia").map((r) => [r.service, r.outcome, r.switchedFrom]), [["exa", "server_error", undefined], ["firecrawl", "server_error", "exa"], ["wikipedia", "ok", "firecrawl"]]);
});

test("Y4 the cost said before a comparison counts the second way while the first is left alone", async () => {
  const { checker } = setup({ override: (s) => (isWiki(s) ? reply(429, "") : undefined) });
  const before = (await checker.cost(MADE_UP)).paid;
  await checker.check(parseName("Oneqa"));
  assert.equal((await checker.cost(MADE_UP)).paid, before + 1, "one search gives the entry and the others with this name");
});

test("Y5 a title is sent once in a check, also when the visitor chose the encyclopedia's website", async () => {
  const { checker, sent } = setup();
  const answer = await checker.check(MADE_UP, undefined, ["wikipedia.org"]);
  const asked = sent.filter(isWiki).map((s) => `${s.route_id} ${s.path_params.title}`);
  assert.deepEqual(asked, [...new Set(asked)]);
  assert.equal(answer.places![0]!.state, "answered");
  assert.ok(calls(answer, "places").concat(calls(answer, "encyclopedia")).some((r) => r.source === "shared"));
});

test("Y5 calls to the encyclopedia start a little apart, whichever names they are for", async () => {
  const at: number[] = [];
  const { checker } = setup({ spacingMs: 60, override: (s) => { if (isWiki(s)) at.push(performance.now()); return undefined; } });
  assert.ok(checker instanceof Checker);
  await Promise.all(["Oneqa", "Twoqa", "Threeqa"].map((n) => checker.check(parseName(n))));
  assert.ok(at.length >= 3);
  // Counted from the first: a busy machine starts one call late, and the next one is still on time.
  for (let i = 1; i < at.length; i++) assert.ok(at[i]! - at[0]! >= i * 60 - 30, `call ${i + 1} after ${at[i]! - at[0]!} ms`);
});
