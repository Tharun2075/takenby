/** Close names already in use: what is close, where they come from, and what the page says of them. Names and answers are invented or recorded. */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { after, test } from "node:test";
import { closeNames, closeness, closeOnly, MOST_TRIED, NONE_SEEN, NOT_ADVICE, NOT_EVERY, pickClose, rowsOfPage, rowsOnPlace, spellingsNear } from "../src/close-names.ts";
import type { Answer, CloseRow } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { CLOSE_ALONE, NOT_ALL_CLOSE } from "../src/page-lines.ts";
import { type FullAnswer, presentRules, type SavedRun, type StreamLine, withClose } from "../src/server.ts";
import { CAUTION, CAUTION_CLOSE, judge } from "../src/verdict.ts";
import { browser, found, pause } from "./browser.ts";
import { answers, isSecond, reply, type Sent, setup } from "./helpers.ts";
import { invented, type WorldOptions } from "./holders.ts";

const row = (name: string, over: Partial<CloseRow> = {}): CloseRow => ({ name, source: "company records", link: `https://${name.toLowerCase().replace(/\W/g, "")}.example/`, ...over });
const names = (typed: string, rows: CloseRow[], kind = "") => pickClose(typed, rows, kind).map((n) => n.name);

test("E1 what is close: one letter, two swapped, a letter doubled or the same sound; another way to write the name is not", () => {
  const close: [string, string][] = [
    ["Ghosty", "Ghostty"], ["Addidas", "Adidas"], ["Notoin", "Notion"], ["Spotifi", "Spotify"], ["Basekamp", "Basecamp"], ["Obsidan", "Obsidian"], ["Foton", "Photon"], ["Krazy", "Crazy"],
    ["Zerox", "Serox"], ["Kwik", "Quick"], ["Lyft", "Lift"], ["Skyp", "Skype"], ["Shoppe", "Shop"], ["Gogle", "Google"], ["Flickr", "Flicker"], ["Calibre", "Caliber"], ["Linear", "LinearB"],
  ];
  const not: [string, string][] = [
    ["Ghostty", "ghostty"], ["Ghost-ty", "Ghostty"], ["Stack Overflow", "stackoverflow"], ["Müller", "Mueller"], ["Linear", "Linear A"], ["Studio 54", "Studio 55"], ["Rocky IV", "Rocky VI"],
    ["Slack", "Black"], ["Ghost", "Ghosts"], ["Base", "Bass"], ["Notion", "Motions"], ["Ghostty", "Ghostty Config"], ["Zuvaqen", "Obsidian"],
  ];
  assert.equal(close.length + not.length, 30);
  for (const [a, b] of close) assert.ok(closeness(a, b) !== null && closeness(b, a) !== null, `${a}, ${b}`);
  for (const [a, b] of not) assert.ok(closeness(a, b) === null && closeness(b, a) === null, `${a}, ${b}`);
});

test("E2 a name under 4 letters has no close name, and one of 4 or 5 only by a doubled letter or its sound", () => {
  for (const [a, b] of [["Kik", "Kick"], ["Arc", "Ark"], ["Zed", "Zedd"]] as const) assert.equal(closeness(a, b), null, `${a}, ${b}`);
  assert.deepEqual([closeness("Figma", "Figmma"), closeness("Figma", "Figna"), closeness("Trelo", "Trello"), closeness("Canva", "Kanva")], [0, null, 0, 1]);
  assert.deepEqual([spellingsNear("kik"), spellingsNear("")], [[], []]);
  for (const name of ["ghosty", "ghostty", "spotify", "phototype", "linear", "book", "stackoverflow"]) {
    const all = spellingsNear(name);
    assert.ok(all.length > 0 && all.length <= MOST_TRIED && all.every((other) => closeness(name, other) !== null), `${name}: ${all}`);
  }
  assert.equal(spellingsNear("ghosty")[0], "ghostty", "the likeliest first");
  assert.equal(spellingsNear("ghostty")[0], "ghosty");
});

test("E11 a name typed with its legal ending is close to what it is close to without it; a taken address goes by the spelling that was asked", () => {
  const found = [row("CASCADIAN LIMITED"), row("CASCADIA LTD"), row("Cascadia"), row("CASCADIA HOLDINGS LTD")];
  for (const typed of ["Cascadia", "Cascadia Ltd", "Cascadia Limited", "Cascadia LLC", "Cascadia, Inc.", "Cascadia GmbH", "Cascadia PLC", "Cascadia Co., Ltd."]) {
    assert.deepEqual(names(typed, found), ["CASCADIAN LIMITED"], typed);
    assert.deepEqual(closeOnly(found, typed).close?.map((r) => r.name), ["CASCADIAN LIMITED"], typed);
  }
  assert.deepEqual(names("Cascadian Ltd", found), ["CASCADIA LTD"], "the other way round, each name once");
  // "cascadialdt.com" is nearly "cascadialtd.com", and "cascadian.com" is not. Without the ending it is the other way round.
  const taken = ["cascadialdt.com", "cascadian.com", "cascadialtd.com", "cascadia.com"].map((name) => row(name, { taken: true }));
  assert.deepEqual([names("Cascadia Ltd", taken), names("Cascadia", taken)], [["cascadialdt.com"], ["cascadian.com"]]);
});
test("E11 a name that is only a legal ending, or hardly more, finds no odd close name and breaks nothing", async () => {
  const rows = ["LIMITED", "LIMITED LTD", "INC", "INC LTD", "INK LTD", "LTD", "CO LTD", "COO LTD", "KICK LTD", "GMBH", "PLC LIMITED", "ACME LTD", "Ltd Inc"].map((name) => row(name));
  for (const typed of ["Limited", "Inc", "Ltd", "PLC", "GmbH", "Inc Ltd", "Co Ltd", "Ltd Limited", "Limited Inc", "Kik Ltd", "A Ltd", "Inc."]) {
    assert.deepEqual([names(typed, rows), closeOnly(rows, typed)], [[], {}], typed);
    const close = closeNames({ ...(await checked("Zuvaqen")), name: typed }, { spellings: [], rows });
    assert.doesNotMatch(plain(close), /undefined|Close names can confuse/, typed);
  }
});

/** A UK company with this name. */
const uk = (name: string) => row(name, { source: "UK Companies House" });
const PAIRS: [string, string, boolean][] = [
  // The last word only looks like an ending, so it counts too, also written together and with a real ending behind it.
  ["Golden Spa", "GOLDEN SPAS LIMITED", true], ["Golden Spa", "GOLDENSPAS LIMITED", true], ["Golden Spa Ltd", "GOLDEN SPAS LIMITED", true], ["Golden Spa Ltd", "GOLDENSPAS LIMITED", true],
  ["Marrow Company", "MARROW COMPANYS LIMITED", true], ["Art Spa", "ART SPAS LIMITED", true], ["Golden Spa", "GOLDENS LIMITED", true],
  // The name itself, however it is written, and another name.
  ["Solutions SE", "Solutionsse", false], ["Solutions SE", "SOLUTIONS LTD", false], ["Solutions SE Ltd", "SOLUTIONSSE LTD", false], ["Golden Spa", "GOLDEN SPA LIMITED", false], ["Golden Spa", "GOLDENSPA LTD", false], ["Golden Spa", "SILVER SPAS LIMITED", false],
  ["Ace", "ACES LIMITED", false], ["Ace Ltd", "ACES LIMITED", false], ["Ace Ltd", "ACELTD", false],
];
test("E13 a name is compared without its legal ending first, and then with its last words; the name itself is never close", () => {
  for (const [typed, company, isClose] of PAIRS) {
    assert.deepEqual(names(typed, [uk(company)]), isClose ? [company] : [], `${typed}, ${company}`);
    assert.equal(closeOnly([uk(company)], typed).close !== undefined, isClose, `${typed}, ${company}`);
  }
});
test("E13 we saw none is never said beside a close name, and a short name says that we did not look", async () => {
  const answer = await checked("Zuvaqen");
  const said = (typed: string, company: string) => closeNames({ ...answer, name: typed }, { spellings: [], rows: [uk(company)] });
  for (const [typed, company, isClose] of PAIRS) if (isClose) assert.equal(said(typed, company).said[0], NOT_ADVICE, `${typed}, ${company}`);
  const why = "because a name of fewer than 4 letters is close to too many others.";
  assert.deepEqual(said("Ace", "ACES LIMITED").said, [`We did not look for close names, ${why}`]);
  assert.deepEqual(said("Ace Ltd", "ACES LIMITED").said, [`We did not look for close names of “Ace”, ${why}`]);
  // "Art Spa" has more letters, so the sentence says which name is meant.
  assert.deepEqual(said("Art Spa", "ACES LIMITED").said, [`We did not look for close names of “Art”, ${why}`]);
});

const SAMPLE: CloseRow[] = [
  row("Ghostty", { source: "github.com", link: "https://github.com/ghostty-org/ghostty", stars: 30_000, about: "A fast terminal emulator" }), row("Ghostly"), row("Ghostty config"), row("Ghost"), row("Obsidian"), row("Ghosty"),
];
test("E3 Ghosty finds Ghostty with its link, and Ghostty does not find itself", () => {
  assert.deepEqual(pickClose("Ghosty", SAMPLE)[0], { name: "Ghostty", source: "github.com", link: "https://github.com/ghostty-org/ghostty" });
  assert.ok(!names("Ghosty", SAMPLE).includes("Ghosty"));
  assert.ok(!names("Ghostty", SAMPLE).includes("Ghostty"));
});

/** The recorded check of an invented name, and of a known one. */
const checked = async (name: string): Promise<Answer> => setup().checker.check(parseName(name));
const TRIED = { spellings: ["zuvaken"], rows: [] };
const plain = (close: { said: string[] }) => close.said.join(" ");

test("E4 nothing found, failed and not run are three texts, and only the first says that none was seen", async () => {
  const answer = { ...(await checked("Marlowe")), name: "Marlowe" };
  const none = closeNames(answer, TRIED);
  const broke = closeNames(answer, { ...TRIED, missing: "the service did not answer in time" });
  const idle = closeNames(answer, { ...TRIED, missing: "there was no time left for it", notRun: true });
  assert.equal(plain(none), `${NONE_SEEN} ${NOT_EVERY}`);
  assert.equal(plain(broke), "We could not look for close names, because the service did not answer in time. That does not mean that there are none.");
  assert.equal(plain(idle), "We did not look for close names, because there was no time left for it. That does not mean that there are none.");
  for (const close of [broke, idle]) assert.ok(close.state === "failed" && !/we saw no/i.test(plain(close)));
  // What was found stands, and the gap beside it.
  const part = closeNames(answer, { ...TRIED, rows: [row("Marlow")], missing: "it failed" });
  assert.ok(part.state === "answered" && part.names.length === 1 && /because it failed\. So there may be more\./.test(plain(part)));
  assert.match(plain(closeNames({ ...answer, name: "Kik" }, TRIED)), /^We did not look for close names, because a name of fewer than 4 letters/);
  const gap = { ...answer, checks: { ...answer.checks, web: { ...answer.checks.web, state: "failed" as const, why: "x" } } } as Answer;
  assert.match(plain(closeNames(gap, TRIED)), /^We saw no close name in the sources that answered in this check\./);
});

test("E5 the advice, the reasons and the order stay as they are, whatever close names there are", async () => {
  const all = [await checked("Zuvaqen"), await checked("Linear"), ...["saved-run", "one-kind", "other-kind", "caused-failure"].map((file) => savedAnswer(file))];
  for (const answer of all) {
    const before = judge(answer);
    const close = closeNames(answer, { spellings: [], rows: [`${answer.name}s`, `${answer.name}${answer.name.at(-1)}`].map((name) => row(name, { stars: 90_000 })) });
    assert.ok(close.state === "answered" && close.names.length > 0, answer.name);
    const now = withClose({ ...answer, verdict: before, about: "" }, close).verdict;
    const { caution: _a, notChecked: _b, lines: { lacks: _c, next, ...lines }, ...rest } = now;
    const { caution: _d, notChecked: _e, lines: { lacks: _f, next: nextBefore, ...linesBefore }, ...restBefore } = before;
    assert.deepEqual([rest, lines], [restBefore, linesBefore], answer.name);
    assert.equal(next, before.advice === "Take it" ? `Look at the close names below first. ${nextBefore}` : nextBefore);
    assert.deepEqual([now.caution, now.notChecked.includes(NOT_ALL_CLOSE), now.notChecked.length], [CAUTION_CLOSE, true, before.notChecked.length]);
  }
});

test("E5 under “Take it” the next step says to look at the close names first, and not when there are none", async () => {
  const w = await world({ override: (s) => (isProjects(s) ? GHOSTTY : undefined) });
  const { answer, close } = await w.check("name=Tamberlo");
  const last = close.at(-1) as Extract<StreamLine, { type: "close" }>;
  assert.equal(last.verdict.advice, answer.verdict.advice);
  const free: Answer = { ...(await checked("Zuvaqen")) };
  const quiet: Answer = { ...free, checks: { ...free.checks, domains: { ...free.checks.domains, state: "answered", facts: { domains: ["com", "dev", "io", "app", "ai"].map((end) => ({ domain: `zuvaqen.${end}`, state: "free" as const, price: 1, renewal: 1, years: 1, premium: false, url: "https://x.example" })) } } } } as Answer;
  assert.equal(judge(quiet).advice, "Take it");
  const next = (rows: CloseRow[]) => judge({ ...quiet, followUps: { ...quiet.followUps, close: closeNames(quiet, { spellings: [], rows }) } }).lines.next;
  assert.match(next([row("Zuvaken")]), /^Look at the close names below first\. /);
  const clean = { ...quiet, checks: { ...quiet.checks, code: { ...quiet.checks.code, facts: { repos: [], account: null, nearNames: 0 } } } } as Answer;
  assert.doesNotMatch(judge({ ...clean, followUps: { ...clean.followUps, close: closeNames(clean, TRIED) } }).lines.next, /close names/);
});

test("E6 at most 5, each name once, the same kind first and then the closest; no ordinary word from a title, no person, no project that nobody knows", () => {
  const many = [..."bcdefghi"].map((letter) => row(`Velmora${letter}`));
  const got = pickClose("Velmora", [...many, row("Velmorra"), row("velmorra", { source: "b.example" }), row("Velmola", { about: "A board game for two" })], "board game");
  assert.equal(got.length, 5);
  assert.deepEqual(got.slice(0, 2).map((n) => n.name), ["Velmola", "Velmorra"]);
  // "Server" is the title of any page, and the name of a company.
  assert.deepEqual([names("Serwer", [row("Server", { title: true })]), names("Serwer", [row("Server")])], [[], ["Server"]]);
  assert.deepEqual(names("Velmora", [row("Velmorra", { stars: 3 })]), []);
  for (const url of ["https://linkedin.com/in/velmorra", "https://forum.example/users/velmorra", "https://site.example/@velmorra", "https://github.com/velmorra"]) {
    assert.deepEqual([...rowsOfPage({ title: "Velmorra", url: new URL(url) }), ...rowsOnPlace({ title: "Velmorra", url: new URL(url), place: new URL(url).hostname })].filter((r) => r.name === "Velmorra"), [], url);
  }
  // An address alone is told only while there is no real name, and never fills the list.
  const taken = ["velmorra.com", "velmorah.com", "felmora.com", "velmoraa.com"].map((name) => row(name, { taken: true }));
  assert.deepEqual(names("Velmora", [...taken, row("Velmola")]), ["Velmola"]);
  assert.deepEqual(names("Velmora", taken), ["velmorra.com", "velmoraa.com"]);
  // A project's address has no capitals, and its own website shows how it is written.
  assert.deepEqual(names("Velmora", [row("velmorra", { stars: 9000 }), row("Velmorra")]), ["Velmorra"]);
});

const savedRun = (file: string) => JSON.parse(readFileSync(new URL(`../runs/${file}.json`, import.meta.url), "utf8")) as SavedRun;
function savedAnswer(file: string): Answer {
  return (savedRun(file).lines.at(-1) as Extract<StreamLine, { type: "done" }>).answer;
}
test("E7 a run that was saved before this step keeps its words, and nothing is said of a step that it did not have", () => {
  for (const file of ["saved-run", "one-kind", "other-kind", "caused-failure"]) {
    const last = presentRules(savedRun(file)).lines.at(-1)!;
    assert.ok(last.type === "done" && last.answer.followUps.close === undefined);
    const { verdict } = last.answer;
    assert.deepEqual([verdict.caution, verdict.lines.lacks.endsWith(CAUTION), verdict.notChecked.includes("Similar names are not searched, only this exact one.")], [CAUTION, true, true], file);
  }
});

const open: { close(): void }[] = [];
after(() => open.forEach((w) => w.close()));
async function world(options: WorldOptions = {}) {
  const w = await invented({ limits: { daily: 1000, event: 1000, visitor: 1000 }, ...options });
  open.push(w);
  return w;
}
const isProjects = (s: Sent) => s.route_id === "github:get:/search/repositories" && / OR /.test(String(s.query.q));
const isAddresses = (s: Sent) => s.route_id.startsWith("vercel") && s.body.domains.every((d: string) => d.endsWith(".com"));
const GHOSTTY = reply(200, { total_count: 1, items: [{ name: "ghostty", full_name: "ghostty-org/ghostty", html_url: "https://github.com/ghostty-org/ghostty", stargazers_count: 30_000, pushed_at: "2026-12-20T00:00:00Z", archived: false, description: "A fast terminal emulator" }] });
/** Nobody has Ghosty. The search for its close spellings finds the terminal. */
const ghosty = (s: Sent): unknown => (isProjects(s) ? GHOSTTY : s.route_id === "github:get:/search/repositories" && /ghosty/i.test(String(s.query.q)) ? reply(200, { total_count: 0, items: [] })
  : isAddresses(s) ? reply(200, { results: s.body.domains.map((domain: string) => ({ domain, available: false })) })
  : s.route_id.startsWith("vercel") ? reply(200, { results: s.body.domains.map((domain: string) => ({ ...answers.zuvaqen.domains.result.body.results[0], domain, available: true, price: 9, renewalPrice: 9, years: 1, premium: false })) })
  : /^"Ghosty"/.test(s.body?.query ?? "") ? reply(200, { results: [{ title: "Ghostty: a fast terminal", url: "https://ghostty.org/" }, { title: "Ghost stories", url: "https://stories.example/ghosts" }] }) : undefined);

test("E8 no paid call more than before, at most two free ones, both after everything else; saved for the next visitor, and none for several names", async () => {
  for (const [query, paid] of [["name=Ghosty", 2], ["name=Velmora&step=1", 9]] as const) {
    const w = await world({ override: ghosty });
    await w.check(query);
    const own = w.sent.filter((s) => isProjects(s) || isAddresses(s));
    assert.deepEqual([w.paid().filter((s) => !isSecond(s)).length, own.length], [paid, 2], query);
    assert.ok(w.sent.filter((s) => !isSecond(s)).slice(-2).every((s) => own.includes(s)) || query.includes("step"), "they come last");
    const sent = w.sent.length;
    const { close } = await w.check(query);
    assert.deepEqual([w.sent.length, close.at(-1)!.type], [sent, "close"], "the answers are saved");
  }
  const w = await world({ override: ghosty });
  const list = await (await fetch(`${w.base}/api/shortlist?names=Ghosty,Tamberly`)).json() as { caution: string };
  assert.ok(!w.sent.some((s) => isProjects(s) || isAddresses(s)));
  assert.equal(list.caution, `${CAUTION} ${CLOSE_ALONE}`);
});

test("E8 a free service that asks us to wait is not replaced by a paid one, and the check itself is not held back by it", async () => {
  const w = await world({ override: (s) => (isProjects(s) ? reply(429, {}) : ghosty(s)) });
  const { close } = await w.check("name=Ghosty");
  const { result } = close.at(-1) as Extract<StreamLine, { type: "close" }>;
  assert.ok(result.state === "answered" && result.missing !== undefined && result.names[0]!.name === "Ghostty", "what the web search held is still told");
  assert.equal(w.paid().filter((s) => !isSecond(s)).length, 2);
  const { answer } = await w.check("name=Tamberly");
  assert.ok(answer.checks.code.state === "answered" && answer.checks.code.service === "github");
});

test("E3 the JSON answer holds the same list as the stream", async () => {
  const w = await world({ override: ghosty });
  const json = await (await fetch(`${w.base}/api/check?name=Ghosty`)).json() as Answer & { closing?: true };
  const { close } = await w.check("name=Ghosty");
  const { result } = close.at(-1) as Extract<StreamLine, { type: "close" }>;
  assert.deepEqual(json.followUps.close, result);
  assert.equal(json.closing, undefined);
  assert.ok(result.state === "answered");
  assert.deepEqual(result.names[0], { name: "Ghostty", source: "github.com", link: "https://github.com/ghostty-org/ghostty" });
  assert.ok(result.names.length <= 5 && result.said[0] === NOT_ADVICE);
});

const skip = found ? false : "no browser here";
/** Set CLOSE_SHOTS to a folder to look at the page. */
const shots = process.env.CLOSE_SHOTS;
for (const width of [1280, 375]) test(`E9 at ${width} px the close names stand after the next step and before the details, with links, and a saved run has none`, { skip }, async () => {
  const w = await world({ override: ghosty });
  const page = await browser();
  const until = async (what: string) => { for (let i = 0; i < 400; i++) { if (await page.js(what)) return; await pause(25); } assert.fail(`never: ${what}; the page says: ${await page.js("document.querySelector('main').innerText.slice(0, 900)")}`); };
  try {
    await page.open(`${w.base}/?name=Ghosty`, width);
    await until(`/legal advice/.test(document.getElementById("close").innerText)`);
    const block: string = await page.js(`document.getElementById("close").innerText`);
    assert.match(block, /^Close names already in use\s+Ghostty, seen on github\.com/);
    assert.doesNotMatch(block, /cannot be registered/, "an address says nothing beside a real name");
    assert.match(block, /Close names can confuse people\. This is a list of what we saw, not legal advice\.\s+We tried one changed letter and sound-alikes, not every close name\.$/);
    assert.equal(await page.js(`document.querySelector("#close-list a").href`), "https://github.com/ghostty-org/ghostty");
    assert.ok(await page.js(`(() => { const t = (id) => document.getElementById(id).getBoundingClientRect().top; return t("next") < t("close") && t("close") < t("basic-fold"); })()`));
    assert.ok(await page.js(`document.querySelectorAll("#close-list li").length <= 5 && document.documentElement.scrollWidth <= innerWidth`));
    assert.match(await page.js(`document.getElementById("lacks").innerText`), /Trademark registers and some similar names were not checked\.$/);
    assert.match(await page.js(`document.getElementById("not-line").innerText`), /other similar names/);
    if (shots) {
      mkdirSync(shots, { recursive: true });
      writeFileSync(`${shots}/ghosty-${width}.png`, Buffer.from((await page.send("Page.captureScreenshot", { captureBeyondViewport: true, format: "png" })).data, "base64"));
    }
    await page.open(`${w.base}/saved-run`, width);
    await until(`/Who holds it/.test(document.getElementById("who").innerText)`);
    assert.deepEqual(await page.js(`[document.getElementById("close").hidden, /Similar names and trademark registers were not checked\\.$/.test(document.getElementById("lacks").innerText)]`), [true, true]);
  } finally {
    await page.close();
  }
});

test("E10 a UK company with a close name is told, one that has ended is not, and the register's own name for it stays", async () => {
  const uk = (name: string, number: string, state: string) => `### [${name}](/company/${number})\n\n${number} - ${state}\n\n1 Invented Street, Testtown, ZZ1 1ZZ\n\n`;
  const w = await world({ override: (s) => (/company-information/.test(s.body?.url ?? "")
    ? reply(200, { success: true, data: { markdown: `# Search results\n\n${uk("ZUVAQENN LTD", "13976585", "Incorporated on 15 March 2022")}${uk("ZUVAKEN LTD", "08277524", "Dissolved on 15 January 2019")}${uk("GHOST TYRES LTD", "14176881", "Incorporated on 16 June 2022")}`, metadata: { statusCode: 200, title: "", url: s.body.url } } }) : undefined) });
  const { close } = await w.check("name=Zuvaqen");
  const { result } = close.at(-1) as Extract<StreamLine, { type: "close" }>;
  assert.ok(result.state === "answered");
  assert.deepEqual(result.names, [{ name: "ZUVAQENN LTD", source: "UK Companies House", link: "https://find-and-update.company-information.service.gov.uk/company/13976585" }]);
  assert.doesNotMatch(JSON.stringify(result), /Invented Street/);
});
test("E12 a short name typed with its legal ending says like the name alone that we did not look, and then nothing was looked up; a longer one is looked for as before", async () => {
  const w = await world();
  const asked = async (typed: string) => {
    const from = w.sent.length;
    const { close } = await w.check(`name=${encodeURIComponent(typed)}`);
    const { result } = close.at(-1) as Extract<StreamLine, { type: "close" }>;
    const json = await (await fetch(`${w.base}/api/check?name=${encodeURIComponent(typed)}`, { headers: { "x-visitor": "203.0.113.7" } })).json() as FullAnswer;
    assert.deepEqual(json.followUps.close, result, typed);
    return { result, looked: w.sent.slice(from).filter((s) => isProjects(s) || (isAddresses(s) && s.body.domains.length > 1)).length, told: json.ran.filter((r) => r.part === "close").length };
  };
  const kik = await asked("Kik");
  assert.deepEqual([kik.result.said, kik.looked, kik.told], [["We did not look for close names, because a name of fewer than 4 letters is close to too many others."], 0, 0]);
  const short = { ...kik, result: { ...kik.result, said: ["We did not look for close names of “Kik”, because a name of fewer than 4 letters is close to too many others."] } };
  for (const typed of ["Kik Ltd", "Kik Limited", "Kik Inc"]) assert.deepEqual(await asked(typed), short, typed);
  for (const [typed, tried] of [["Cascadia Ltd", ["cascaddialtd", "kascadialtd", "cascadyaltd", "cazcadialtd"]], ["Limited", ["limitted", "limmited", "limyted", "limiteed"]]] as const) {
    const { result, looked, told } = await asked(typed);
    assert.ok(result.state === "answered", typed);
    assert.deepEqual([result.tried, result.said, looked, told], [tried, [NONE_SEEN, NOT_EVERY], 2, 2], typed);
  }
});
