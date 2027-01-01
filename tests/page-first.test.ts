/** What a result says first, and that nothing odd stands there. In a real browser where one is installed. Ghostty and Everdell are recorded, all other names and answers are invented. */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { readCom } from "../src/com-page.ts";
import type { Answer, CallRow, KindPage, RanRow } from "../src/facts.ts";
import { NOT_NEEDED, pagesSaid } from "../src/kind-question.ts";
import { parseName } from "../src/names.ts";
import { alreadySaid, answeredIn, answeredSaid, longerSaid, outcomeSaid, pageFoundWord, steppedSaid } from "../src/page-first.ts";
import { kindHow } from "../src/page-lines.ts";
import type { FullAnswer, SavedRun } from "../src/server.ts";
import { judge } from "../src/verdict.ts";
import { browser, found, type Page, pause } from "./browser.ts";
import { answers, reply, type Sent, setup } from "./helpers.ts";
import { invented, type WorldOptions } from "./holders.ts";

const skip = found ? false : "no Chromium is installed here";
const read = (file: string) => JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8"));
const RUNS = ["saved-run", "caused-failure", "one-kind", "other-kind"];
const runs = new Map(RUNS.map((file) => [file, read(`../runs/${file}.json`) as SavedRun]));
const answerIn = (file: string) => (runs.get(file)!.lines.at(-1) as { answer: FullAnswer }).answer;
const ROOMY = { daily: 1000, event: 1000, visitor: 1000 };
type World = { base: string; close: () => void };

/** The recorded answers of Everdell as they would come today, for a page that is not a saved one. */
async function everdell(): Promise<World> {
  const w = await invented({ limits: ROOMY });
  const answer = answerIn("one-kind");
  const lines = runs.get("one-kind")!.lines.filter((l) => l.type !== "early").map((l) => (l.type === "done" ? { ...l, answer: { ...answer, verdict: judge(answer) } } : l));
  const server = createServer(async (request, response) => {
    if (request.url!.startsWith("/api/check")) return void response.writeHead(200, { "content-type": "application/x-ndjson" }).end(lines.map((l) => `${JSON.stringify(l)}\n`).join(""));
    const from = await fetch(w.base + request.url);
    response.writeHead(from.status, { "content-type": from.headers.get("content-type")! }).end(Buffer.from(await from.arrayBuffer()));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => { server.closeAllConnections(); server.close(); w.close(); } };
}
/** What a live check of Ghostty showed on 31 December 2026 (A-live.png). Which longer names were free did not stand there, so none is. */
const PROJECT = { name: "ghostty", full_name: "ghostty-org/ghostty", html_url: "https://github.com/ghostty-org/ghostty", stargazers_count: 65_627, pushed_at: "2026-12-31T00:00:00Z", archived: false, description: "👻 Ghostty is a fast, feature-rich, and cross-platform terminal emulator that uses platform-native UI and GPU acceleration." };
const PAGES = [["Ghostty: Terminal con GPU para Founders Tech | 2026 – El Ecosistema Startup", "https://ecosistemastartup.com/ghostty"], ["Warp vs Ghostty in 2026: an AI development environment vs a pure terminal", "https://crystl.dev/warp-vs-ghostty"], ["ghostty | The Open Source Drop", "https://opensourcedrop.com/ghostty"], ["Ghostty Review 2026: Pricing, Alternatives | Mindber", "https://mindber.com/ghostty"]];
let asked = 0;
const ghostty = async ({ route_id: route, body }: Sent): Promise<unknown> => {
  if (route.startsWith("companyenrich")) await pause(900); // as in life, the page has brought the result up before it is there
  if (route.includes("/page/")) return reply(404, {});
  if (route.startsWith("firecrawl")) return reply(500, null); // what stands at ghostty.com was not recorded
  if (route.startsWith("vercel")) return reply(200, { results: body.domains.map((domain: string) => (domain === "ghostty.ai" ? { ...answers.zuvaqen.domains.result.body.results[0], domain, purchasePrice: 160, renewalPrice: 160, years: 2 } : { domain, available: false })) });
  if (route.startsWith("companyenrich")) return reply(200, { companies: [{ name: "Ghostty", domain: "ghostty.org" }] });
  if (route === "github:get:/search/repositories") return reply(200, { total_count: 1, items: [PROJECT] });
  if (route.startsWith("github")) return reply(200, PROJECT);
  if (/ called /.test(body?.query ?? "")) return reply(200, { results: asked++ % 3 < 2 ? [{ title: "r/terminals", url: "https://www.reddit.com/r/terminals" }] : [] });
  if (/^(tavily|exa):/.test(route)) return reply(200, { results: body.include_domains || body.includeDomains || /terminal emulator/.test(body.query) ? [] : PAGES.map(([title, url]) => ({ title, url })) });
  return undefined;
};
const world = (options: WorldOptions) => () => invented({ limits: ROOMY, ...options }) as Promise<World>;

const DONE = `document.getElementById("lines")?.getClientRects().length > 0 && (document.getElementById("step").hidden || document.getElementById("step-said").textContent !== "")`;
const WATCH = `window.wrong = []; addEventListener("error", (e) => wrong.push(e.message)); addEventListener("unhandledrejection", (e) => wrong.push(String(e.reason)));`;
async function onPage(make: () => Promise<World>, work: (page: Page, go: (query: string, width?: number) => Promise<void>) => Promise<void>): Promise<void> {
  const [w, page] = await Promise.all([make(), browser()]);
  try {
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: WATCH });
    await work(page, async (query, width = 1280) => {
      await page.open("about:blank", width);
      await page.open(w.base + query, width);
      for (let i = 0; i < 400; i++) { if (await page.js(`location.origin === "${w.base}" && ${DONE}`)) return void await pause(150); await pause(25); }
      assert.fail(`no result for ${query}`);
    });
    assert.deepEqual(await page.js("wrong"), [], "no script error");
  } finally {
    await page.close();
    w.close();
  }
}
const text = (id: string) => `document.getElementById("${id}").textContent`;
const IS_OPEN = `document.getElementById("basic-fold").open`;
const EVERDELL = "/?name=Everdell&kind=board%20game";
const GHOSTTY = "/?name=Ghostty";

test("C1 a result says in this order: the advice, who holds it, what to do next, what we could not check, what was found, and then the rest", { skip }, () => onPage(everdell, async (page, go) => {
  for (const width of [1280, 375]) {
    await go(EVERDELL, width);
    const tops: number[] = await page.js(`["verdict", "who", "next", "lacks", "reasons", "verdict-rest", "answered", "basic-fold"].map((id) => document.getElementById(id).getBoundingClientRect().top)`);
    assert.deepEqual(tops, [...tops].sort((a, b) => a - b), `${width} px`);
    assert.deepEqual(await page.js(`[...document.querySelectorAll("#lines > li")].map((n) => n.id)`), ["who", "listed", "next", "lacks", "com"]);
  }
}));

test("C2 the six tiles are folded when all have answered, open when one failed or rests, and a link to a tile opens them", { skip }, async () => {
  const broken = (s: Sent) => (/^(companyenrich|exa)/.test(s.route_id) && !/ called /.test(s.body?.query ?? "") ? reply(500, null) : undefined);
  await Promise.all([
    onPage(world({}), async (page, go) => {
      await go("/?name=Velmora");
      assert.deepEqual([await page.js(IS_OPEN), await page.js(`document.querySelectorAll("#tiles .tile").length`)], [false, 6]);
      await page.js(`location.hash = "#check-code"`);
      await pause(200);
      assert.deepEqual([await page.js(IS_OPEN), await page.js(`document.getElementById("check-code").checkVisibility()`)], [true, true]);
    }),
    onPage(world({ override: broken }), async (page, go) => {
      await go("/?name=Velmora");
      assert.equal(await page.js(IS_OPEN), true, "a check failed");
    }),
    onPage(world({ limits: { ...ROOMY, daily: 0 } }), async (page, go) => {
      await go("/?name=Velmora");
      assert.match(await page.js(text("tiles")), /Resting, not checked/);
      assert.equal(await page.js(IS_OPEN), true, "a check rests");
    }),
  ]);
});

const calls = (ran: RanRow[]) => ran.filter((r): r is CallRow => r.step === "call");
test("C3 the line above the tiles counts the services that answered in this run, and no other", async () => {
  for (const file of RUNS) {
    const { ran } = answerIn(file);
    const own = new Set<string>();
    for (const r of calls(ran)) if (r.source === "live" && ["ok", "not_found"].includes(r.outcome)) own.add(r.service);
    assert.deepEqual(new Set(answeredIn(ran)), own, file);
    const said = answeredSaid(ran);
    assert.ok(said.startsWith(`${own.size} different services answered in this check: `), said);
    for (const service of own) assert.ok(said.includes(service), `${file}: ${service}`);
  }
  const { ran } = answerIn("caused-failure");
  assert.doesNotMatch(answeredSaid(ran), /tavily/, "it failed");
  assert.match(answeredSaid(answerIn("other-kind").ran), /^2 different services answered in this check: exa and tavily\. Produck's search offered and ranked them\. Other answers were saved earlier\.$/);
  const saved = ran.map((r) => ({ ...r, source: r.step === "call" ? "saved" : "kept" })) as RanRow[];
  assert.equal(answeredSaid(saved), "No service answered just now. What stands here was saved earlier.");
  const notOffered = ran.map((r) => (r.step === "search" ? { ...r, servicesFound: r.servicesFound.filter((s) => s !== "wikipedia") } : r));
  assert.match(answeredSaid(notOffered), /offered and ranked them, except for wikipedia, which we took from our own code\.$/);
  assert.equal(answeredSaid([]), "");
});

test("C4 when another service stepped in, one line says so, from the record, and otherwise there is none", { skip }, async () => {
  assert.equal(steppedSaid(answerIn("caused-failure").ran), "We made tavily fail on purpose, so exa stepped in.");
  for (const file of ["saved-run", "one-kind", "other-kind"]) assert.equal(steppedSaid(answerIn(file).ran), "", file);
  const as = (outcome: CallRow["outcome"]) => steppedSaid(answerIn("caused-failure").ran.map((r) => { const { caused: _, ...row } = r as CallRow; return r.step === "call" && r.caused ? { ...row, outcome } : r; }));
  assert.deepEqual([as("server_error"), as("timeout"), as("auth")], ["tavily did not answer, so exa stepped in.", "tavily did not answer in time, so exa stepped in.", "tavily refused us, so exa stepped in."]);
  const fails = (s: Sent) => (s.route_id.startsWith("tavily") && !/ called /.test(s.body?.query ?? "") ? reply(500, null) : undefined);
  await Promise.all([[fails, "tavily did not answer, so exa stepped in."], [() => undefined, ""]].map(([override, said]) => onPage(world({ override: override as WorldOptions["override"] & {} }), async (page, go) => {
    await go("/?name=Zuvaqen");
    assert.equal(await page.js(text("stepped")), said);
    assert.equal(await page.js(`document.getElementById("stepped").hidden`), said === "");
  })));
});

test("C5a a page that was not opened, as the advice stands without it, is told as that", async () => {
  const w = await invented({ limits: ROOMY, override: (s) => (s.body?.query === '"Velmora" board game' ? reply(200, { results: [{ title: "Velmora (board game)", url: "https://ludobase.example/velmora", content: "Velmora is a board game.", text: "Velmora is a board game." }] }) : undefined) });
  try {
    const { lines } = await w.check("name=Velmora&kind=board%20game");
    const asked = lines.flatMap((l) => (l.type === "kind" ? [l.result] : []))[0]!;
    const said = asked.said.map((all) => all.map((p) => (typeof p === "string" ? p : p.text)).join("")).join(" ");
    assert.match(said, /that says it is a board game\. We found it and did not open it, as the advice stands without it\.$/);
  } finally {
    w.close();
  }
  const page = { title: "Zuvaqen", url: "https://a.example/z", site: "a.example", state: "look" } as const;
  const last = (why: string) => pagesSaid("board game", [{ ...page, why } as KindPage], 1)[0]!.at(-1);
  assert.doesNotMatch(String(last(NOT_NEEDED)), /does not count|Avoid/);
  assert.match(String(last("its text speaks of the past")), /It does not count here, because its text speaks of the past\.$/);
});

test("C5b the question about the kind is in the fold, and has no doubled quotation marks", { skip }, async () => {
  const row = (source: CallRow["source"]) => [{ step: "call", part: "kind", source, service: "exa", outcome: "ok", ms: 900, attempts: [], note: "" }] as unknown as RanRow[];
  assert.match(kindHow(row("saved"), '"Cascadia" board game', () => ""), /^The question was "Cascadia" board game\. exa answered it at most a day ago/);
  for (const source of ["saved", "live", "shared"] as const) assert.doesNotMatch(kindHow(row(source), '"Cascadia" board game', () => ""), /[“”"]{2}/, source);
  await onPage(world({}), async (page, go) => {
    await go("/?name=Velmora&kind=board%20game");
    for (let i = 0; i < 200 && (await page.js(`document.getElementById("one-more-fold").hidden`)); i++) await pause(25);
    assert.deepEqual(await page.js(`[document.getElementById("one-more-fold").hidden, document.getElementById("one-more-how").checkVisibility(), document.getElementById("one-more-said").checkVisibility()]`), [false, false, true]);
  });
});

test("C5c the heading above a page that does not count says what we did with it", () => {
  const word = (readBack: unknown) => pageFoundWord({ readBack } as Parameters<typeof pageFoundWord>[0]);
  for (const not of [null, { state: "spared", by: "a.example" }, { state: "failed", why: "x", notRun: true }]) assert.equal(word(not), "Page found, not opened");
  for (const not of [{ state: "failed", why: "x" }, { state: "answered", works: false, why: "x" }]) assert.equal(word(not), "Page found, not confirmed");
  assert.equal(word({ state: "answered", works: true }), "Page found, look yourself", "it was opened, so nothing else may be said");
});

test("C5d companies are checked in part when the spare answered or the list was cut, and could not be checked when nobody answered", async () => {
  const wordWith = async (override: (s: Sent) => unknown) => judge(await setup({ override }).checker.check(parseName("Zuvaqen"))).cells.companies.word;
  const noUsual = (s: Sent) => (s.route_id.startsWith("companyenrich") ? reply(500, null) : undefined);
  const spare = (s: Sent) => noUsual(s) ?? (s.route_id.startsWith("exa") && s.body.category !== undefined ? reply(200, read("fixtures/company-search.json").Quorvanteliq) : undefined);
  const others = Array.from({ length: 10 }, (_, i) => ({ name: `Other ${i}`, domain: `other${i}.example` }));
  assert.deepEqual(await Promise.all([spare, (s: Sent) => (s.route_id.startsWith("companyenrich") ? reply(200, { companies: others }) : undefined),
    (s: Sent) => noUsual(s) ?? (s.route_id.startsWith("exa") ? reply(500, null) : undefined), () => undefined].map(wordWith)), ["Checked in part", "Checked in part", "Could not check", "No holder found"]);
});

test("C5e the kind and the year are told once, a description that tells more stands in full, and the saved page is as it was", () => {
  assert.equal(alreadySaid("Cascadia", "a board game", "2021 board game"), "Cascadia is already a board game, from 2021");
  assert.equal(alreadySaid("Cascadia", "a board game", "Board game"), "Cascadia is already a board game");
  for (const more of ["2021 board game by Quill", "Cooperative board game", "2021 tile-laying board game"]) assert.equal(alreadySaid("Cascadia", "a board game", more), `Cascadia is already a board game: ${more}`);
  const answer = answerIn("one-kind");
  assert.deepEqual([judge(answer).line, judge(answer, { saved: true }).line], ["Avoid. Everdell is already a board game, from 2018.", "Avoid. Everdell is already a board game: 2018 board game."]);
});

test("C5f a title at the .com that says nothing is not quoted, unless the name is that word", () => {
  const said = (title: string, name = "Cascadia", url = `https://${name.toLowerCase()}.com/`) => readCom(`${name.toLowerCase()}.com`, name, { status: 200, title, url }, { service: "s", cached: false });
  for (const title of ["About", "About us", "Contact", "Home", "Login", "Sign in"]) assert.equal(said(title).said, "cascadia.com opens a page that does not say who is there.", title);
  assert.equal(said("About", "Cascadia", "https://other.example/").said, "cascadia.com leads to other.example, a page that does not say who is there.");
  for (const name of ["About", "Contact", "Login"]) assert.match(said(name, name).said, new RegExp(`a page titled “${name}”`), name);
  assert.match(said("Cascadia | Login").said, /looks like a login page/);
  assert.match(said("Cascadia Partners").said, /a page titled “Cascadia Partners”\.$/);
});

test("C5g C5h of a list with a truck, a font and a game nobody reads that none is there; and \"No holder found\" has no colour of its own", { skip }, () => onPage(world({ override: (s) => {
  if (s.route_id.includes("/page/summary/")) return s.path_params.title === "Cascadia" ? reply(200, { type: "disambiguation", title: "Cascadia", description: "Topics referred to by the same term", extract: "", content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Cascadia" } } }) : reply(404, {});
  if (s.route_id.includes("/page/html/")) return reply(200, `<html><head><title>Cascadia</title><meta property="mw:PageProp/disambiguation"/></head><body><ul><li><a href="./Freightliner_Cascadia">Freightliner Cascadia</a>, a truck</li><li><a href="./Cascadia_Code">Cascadia Code</a>, a font</li><li><a href="./Cascadia_(board_game)">Cascadia</a> (board game), 2021 board game</li></ul></body></html>`);
  return undefined;
} }), async (page, go) => {
  await go("/?name=Cascadia");
  assert.doesNotMatch(await page.js(`document.querySelector("main").textContent`), /No company or product is listed|names no company|is listed there/);
  const colours: [string, string][] = await page.js(`[...document.querySelectorAll("#tiles .state .word")].filter((n) => /^No holder found/.test(n.textContent)).map((n) => [n.className, getComputedStyle(n).color])`);
  assert.ok(colours.length > 0);
  const ink = await page.js(`getComputedStyle(document.body).color`);
  for (const one of colours) assert.deepEqual(one, ["word is-plain", ink]);
}));

test("C6 with the advice Avoid, up to three longer names that can be registered stand in the next step, and none when none is free", () => {
  const answer = answerIn("one-kind");
  const variants = answer.followUps.variants as Extract<Answer["followUps"]["variants"], { state: "answered" }>;
  const next = (free: typeof variants.free) => judge({ ...answer, followUps: { ...answer.followUps, variants: { ...variants, free } } }).lines.next;
  assert.equal(next(variants.free), "Look for another name. geteverdell.com, tryeverdell.com and everdellhq.com can be registered, but we did not check whether somebody uses those names. If you want to keep this one, search trademarks yourself first:");
  assert.ok(!next([...variants.free, { ...variants.free[0]!, domain: "everdellapp.com" }]).includes("everdellapp.com"), "three at most");
  assert.equal(next([]), "Look for another name. If you want to keep this one, search trademarks yourself first:");
  for (const none of [null, { state: "failed", why: "x" } as const, { ...variants, free: [{ ...variants.free[0]!, state: "unsure" as const }] }]) assert.equal(longerSaid(none), "");
  assert.doesNotMatch(judge(answerIn("saved-run")).lines.next, /can be registered/, "another advice");
});

test("the closed line tells how many checks found a holder, and that none did only when every tile says so", () => {
  const cells = (word: string, state: string, domains = "free") => Object.fromEntries(["domains", "legal", "encyclopedia", "companies", "code", "web"].map((id) => [id, id === "domains" ? { word: "", state: domains } : { word, state }])) as Parameters<typeof outcomeSaid>[1];
  const none = cells("No holder found", "none");
  assert.equal(outcomeSaid("x: none failed", none), "x: none failed, no holder found");
  for (const other of [cells("Note", "note"), cells("No holder found here", "none"), cells("No holder found", "none", "clash"), { ...none, code: { word: "Could not check", state: "unknown" as const } }]) assert.equal(outcomeSaid("x: none failed", other), "x: none failed");
  assert.equal(outcomeSaid("x: none failed", { ...none, code: { word: "In use", state: "clash" } }), "x: none failed, 1 found a holder");
  assert.equal(outcomeSaid("x: 1 service failed, exa answered", { ...none, code: { word: "In use", state: "clash" }, web: { word: "Clearly in use", state: "strong" } }), "x: 1 service failed, exa answered, 2 checks found holders");
});

/** With SHOTS=<folder> the pages are kept as pictures. */
async function shoot(page: Page, name: string, width: number): Promise<void> {
  if (!process.env.SHOTS) return;
  mkdirSync(process.env.SHOTS, { recursive: true });
  const shot = async (part: string, height: number) => {
    await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 700 });
    await pause(100);
    writeFileSync(`${process.env.SHOTS}/${name}-${width}${part}.png`, Buffer.from((await page.send("Page.captureScreenshot")).data, "base64"));
  };
  await shot("-first", width < 700 ? 812 : 900);
  await page.js("scrollTo({ top: 0, behavior: 'instant' })");
  await shot("", Math.min(6000, await page.js("document.documentElement.scrollHeight")));
}
for (const [name, make, query, holder] of [["ghostty", world({ override: ghostty }), GHOSTTY, /ghostty-org\/ghostty.*ghostty\.org/], ["everdell", everdell, EVERDELL, /Everdell/]] as const) for (const width of [1280, 375])
  test(`C7 ${name} at ${width} px: the advice and the holder on the first screen, nothing cut off, and the folds work by keyboard`, { skip }, () => onPage(make as () => Promise<World>, async (page, go) => {
    await go(query, width);
    for (let i = 0, was = -1; i < 40; i++) { const y = await page.js("scrollY"); if (y === was) break; was = y; await pause(100); } // the page brings the result up
    assert.match(await page.js(text("verdict")), /^Avoid\. /);
    assert.match(await page.js(text("who")), holder);
    const low = await page.js(`document.getElementById("who").getBoundingClientRect().bottom`);
    assert.ok(low <= (width < 700 ? 667 : 900), `the holder ends at ${low}`);
    await shoot(page, name, width);
    const isWide = `[document.documentElement.scrollWidth <= innerWidth, [...document.querySelectorAll("main *")].filter((n) => n.checkVisibility() && !n.closest(".ran, #not-loaded") && n.getBoundingClientRect().right > innerWidth + 1).map((n) => n.id || n.className || n.tagName)]`;
    assert.deepEqual(await page.js(isWide), [true, []]);
    for (const fold of ["basic-fold", "ran", "not-fold"]) {
      await page.js(`document.querySelector("#${fold} > summary").focus()`);
      const was = await page.js(`document.getElementById("${fold}").open`);
      for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, ...(type === "keyDown" && { text: "\r" }) });
      assert.equal(await page.js(`document.getElementById("${fold}").open`), !was, fold);
    }
    assert.deepEqual(await page.js(isWide), [true, []], "with the folds open");
  }));

/** What the saved pages said before this step and do not say any more, and what they say in its place. */
const CHANGED: Record<string, string> = {
  "Page found, does not count": "Page found, not opened",
  // The rest of that line is rewritten where two checks have two sources.
  "Which services answer: two basic checks always use the same one": "Which services answer: two basic checks have a second source, read by the first service of the search that can do it",
  "Domains (vercel) and the company register (gleif) always use the same service. If it fails, that check is missing and the result says so. Companies (companyenrich) have a spare that is asked only when the usual service fails. It may miss companies, and then the result says so.":
    "Domains (vercel) and the company register (gleif) ask one sure source first, always through the same service. For a single name each has a second source: the .com registry, when the .com is not free, and UK Companies House. Both are read by the first page service in the order of Produck’s search that can do it; when it fails for UK Companies House, the next one takes over. Each of these two checks names its sources. Companies (companyenrich) have a spare that is asked only when the usual service fails. It may miss companies, and then the result says so.",
  "We found no registered company with exactly this name.": "We found no registered company with exactly this name in GLEIF, the register of companies with an LEI.",
  // The websites without a page stand under "Sites found for" and in their tiles only.
  "All 6 checks answered. Not found on pypi.org, piwheels.org and pypistats.org.": "All 6 checks answered.",
  "Six basic checks: none failed": "Six basic checks: none failed, 3 found holders",
  "Six basic checks: 1 failure we caused on purpose, exa took over": "Six basic checks: 1 failure we caused on purpose, exa took over, 2 checks found holders",
};
test("C8 no sentence of the old saved pages is lost: three short lines have other words, and two new lines stand there", { skip }, () => onPage(world({}), async (page, go) => {
  for (const [path, before] of Object.entries(read("fixtures/page-before.json") as Record<string, string[]>)) {
    await go(path);
    const now: string[] = await page.js(`(() => { const B = "p,li,summary,h2,h3,h4,td,th,div,section,details,ul,ol,article,header,tr,table,tbody,thead"; return [...new Set([...document.querySelectorAll("main :is(p,li,summary,h2,h3,h4,td)")].filter((n) => !n.closest("[hidden]") && !n.closest("form,#below,#hero,#ran-rows") && ![...n.children].some((c) => c.matches(B))).map((n) => n.textContent.replace(/\\s+/g, " ").trim()).filter(Boolean))]; })()`);
    const gone = before.filter((s) => !now.includes(s));
    for (const s of gone) assert.ok(CHANGED[s] && now.includes(CHANGED[s]), `${path} lost: ${s}`);
    const fresh = now.filter((s) => !before.includes(s) && !gone.some((old) => CHANGED[old] === s));
    assert.ok(fresh.every((s) => /^\d different services answered in this check: |stepped in\.$|^An agent can ask too, and gets JSON: /.test(s)), `${path} new: ${fresh.join(" / ")}`);
  }
}));
