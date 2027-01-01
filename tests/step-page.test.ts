/** The step that follows by itself, on the page, in a real browser. Skipped where none is installed. All names and answers are invented. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { knownSaid, stepSaid } from "../src/page-lines.ts";
import { browser, found, type Page, pause } from "./browser.ts";
import { opened, reply, type Sent } from "./helpers.ts";
import { MemoryCounts } from "../src/counts.ts";
import { Gate, GATE } from "../src/gate.ts";
import { HOLDERS, invented, NO_STEP, type WorldOptions } from "./holders.ts";

const skip = found ? false : "no Chromium is installed here";
const isOnSites = (s: Sent) => / called /.test(s.body?.query ?? "") || /\.example/.test(JSON.stringify(s.body ?? {}));
const slowly = (ms: number) => async (s: Sent) => { if (isOnSites(s)) await pause(ms); return undefined; };

/** Notes from the first moment on what is said aloud, and where the parts stand that somebody may be reading. */
const WATCH = `(() => { window.said = []; window.moved = []; window.told = []; const $ = (id) => document.getElementById(id);
  new MutationObserver(() => { const t = $("step-said").textContent; if (t && !$("step").hidden) said.push(t); }).observe($("step-said"), { childList: true });
  const live = $("known").closest("[role=status]"); new MutationObserver((all) => { if (all.some((m) => m.type === "childList" && m.addedNodes.length > 0)) told.push(live.innerText.trim()); }).observe(live, { childList: true, subtree: true });
  window.heads = []; new MutationObserver(() => heads.push($("verdict").innerText)).observe($("verdict"), { childList: true });
  const tops = () => ["verdict", "known", "kinds", "step", "lines", "reasons", "basic-fold"].map((id) => $(id).getBoundingClientRect().top + scrollY);
  let was = null; const look = () => { if (!$("known").hidden && !/^Checking/.test($("verdict").innerText)) { const now = tops(); if (was) now.forEach((t, i) => { if (Math.abs(t - was[i]) > 1) moved.push([i, was[i], t]); }); was = now; } requestAnimationFrame(look); }; look(); })()`;
const text = (id: string) => `document.getElementById("${id}").hidden ? "" : document.getElementById("${id}").innerText`;

async function onPage(width: number, options: WorldOptions, work: (page: Page, w: Awaited<ReturnType<typeof invented>>, go: (name: string) => Promise<void>, until: (what: string) => Promise<void>) => Promise<void>): Promise<void> {
  const w = await invented({ limits: { daily: 1000, event: 1000, visitor: 1000 }, ...options });
  const page = await browser();
  try {
    const until = async (what: string) => { for (let i = 0; i < 400; i++) { if (await page.js(what)) return; await pause(25); } assert.fail(`never: ${what}; the page says: ${await page.js("document.querySelector('main').innerText.slice(0, 900)")}`); };
    const go = async (name: string) => {
      await page.open(w.base, width);
      await until(`document.readyState === "complete" && !document.getElementById("hero").hidden`);
      await page.js(WATCH);
      await page.js(`(() => { document.getElementById("name").value = ${JSON.stringify(name)}; document.getElementById("kind").value = ""; document.getElementById("form").requestSubmit(); })()`);
    };
    await work(page, w, go, until);
  } finally {
    await page.close();
    w.close();
  }
}

const WIDTHS = [1280, 375, 320];
for (const width of WIDTHS) test(`SP1 at ${width} px the advice stands first, the step comes at its own place, nothing moves, and the result is said once`, { skip }, () => onPage(width, { override: slowly(150) }, async (page, w, go, until) => {
  await go("Velmora");
  await until(`!document.getElementById("step").hidden && !document.getElementById("now").hidden`);
  assert.match(await page.js(text("verdict")), /^Avoid\. Velmora is already well known: Team chat software/);
  assert.equal(await page.js(text("known")), "On Velmora, en.wikipedia.org says: “Team chat software”. With the words “team chat software” from it we also look for websites that list such things.");
  assert.deepEqual(await page.js("told"), [await page.js(text("known"))], "a screen reader is told once, from a part that was there before");
  assert.equal(await page.js(`document.querySelector("#known a").href`), "https://en.wikipedia.org/wiki/Velmora");
  assert.match(await page.js(text("say-kind")), /^Not naming that\? Choose another kind\.$/);
  assert.equal(await page.js(`document.getElementById("go").disabled`), false, "another check may start at once");
  await until(`document.getElementById("step-said").textContent !== ""`);
  await pause(100);
  assert.deepEqual(await page.js("said"), ["We searched chatlist.example, softbarn.example and teamtools.example for Velmora and found no page with exactly this name. That does not mean that nobody uses it there. The advice stays as it is."]);
  assert.deepEqual(await page.js("moved"), []);
  assert.deepEqual(await page.js(`[document.documentElement.scrollWidth <= innerWidth, document.querySelectorAll("#place-tiles .tile").length, document.getElementById("kind").value, sessionStorage.getItem("kinds")]`), [true, 3, "", null], "no kind is put into the visitor's mouth");
  assert.equal(new Set(await page.js(`heads.filter((h) => !/^Checking/.test(h) && !/Still/.test(h))`)).size >= 1, true);
  assert.equal(w.sent.filter((s) => / called /.test(s.body?.query ?? "")).length, 3);
}));

for (const width of WIDTHS) test(`SP2 at ${width} px a page of exactly this name changes the advice: the top is drawn once, and it is said once what changed it`, { skip }, () => onPage(width, { override: slowly(250) }, async (page, _w, go, until) => {
  await go("Quillhaven");
  await until(`!document.getElementById("step").hidden && !document.getElementById("now").hidden`);
  assert.match(await page.js(text("verdict")), /^Look closer\./);
  // Somebody has gone on to the tiles meanwhile. The page brings a new result up by itself, so first it must stand still.
  for (let still = 0, was = -1; still < 3; await pause(30)) { const y = await page.js("scrollY"); still = y === was ? still + 1 : 0; was = y; }
  await page.js(`document.getElementById("basic-fold").open = true`);
  await page.js(`document.getElementById("tiles").scrollIntoView({ block: "start", behavior: "instant" })`);
  const top = await page.js(`document.getElementById("tiles").getBoundingClientRect().top`);
  await until(`document.getElementById("step-said").textContent !== ""`);
  await pause(100);
  assert.deepEqual(await page.js("said"), ["boardbarn.example has a page titled Quillhaven. This changed the advice from “Look closer” to “Avoid”."]);
  const now = await page.js(`document.getElementById("tiles").getBoundingClientRect().top`);
  assert.ok(Math.abs(now - top) <= 2, `the tiles went from ${top} to ${now}`);
  assert.match(await page.js(text("verdict")), /^Avoid\. Boardbarn\.example|^Avoid\. boardbarn\.example/);
  assert.equal(await page.js(`document.getElementById("verdict").getAttribute("aria-live")`), "off", "it is read aloud from one place only");
  assert.ok(await page.js(`[...document.querySelectorAll("#reasons > li")].some((li) => /2018 board game/.test(li.innerText))`), "the first holder is still there");
  assert.equal(await page.js("document.documentElement.scrollWidth <= innerWidth"), true);
}));

for (const width of WIDTHS) test(`SP3 at ${width} px another kind is chosen while the step runs: the step stops, and nothing of it comes later`, { skip }, () => onPage(width, { override: slowly(250) }, async (page, w, go, until) => {
  await go("Velmora");
  await until(`!document.getElementById("sites").hidden`);
  // Watched from the press on, and in one go with it: until then the lines of the step are right.
  await page.js(`(() => { [...document.querySelectorAll("#kinds button")].find((b) => b.textContent === "Font").click(); const words = () => /team chat|chatlist|softbarn|teamtools/.exec(document.querySelector("main").innerText)?.[0]; window.late = [words()].filter(Boolean);
    new MutationObserver(() => { if (words()) late.push(words()); }).observe(document.querySelector("main"), { childList: true, subtree: true }); })()`);
  const before = w.sent.filter((s) => /chatlist|softbarn|teamtools/.test(JSON.stringify(s))).length;
  await until(`document.getElementById("kinds").hidden && /Sites found for “font”/.test(document.getElementById("sites").innerText) && !/^Checking/.test(document.getElementById("verdict").innerText)`);
  await pause(600);
  assert.deepEqual(await page.js("late"), [], "no word of the step is on the page");
  assert.deepEqual(await page.js(`[document.getElementById("step").hidden, document.getElementById("known").hidden, document.activeElement.id, new URLSearchParams(location.search).get("kind"), document.querySelectorAll("#place-tiles .tile").length]`), [true, true, "outcome", "font", 2]);
  // The three searches that were on their way may end. What had no turn yet is not sent.
  assert.ok(w.sent.filter((s) => /chatlist|softbarn|teamtools/.test(JSON.stringify(s))).length <= before);
  assert.equal(await page.js("document.documentElement.scrollWidth <= innerWidth"), true);
}));

test("SP4 two holders of different kinds are both named, and the buttons stay as they are", { skip }, () => onPage(375, {}, async (page, w, go, until) => {
  await go("Orbelin");
  await until(`!document.getElementById("known").hidden`);
  assert.match(await page.js(text("known")), /^Two holders of this name stand equally high\. en\.wikipedia\.org says of one: “a web browser”\. en\.wikipedia\.org says of the other: “a video editor”\. We read two different kinds of things/);
  assert.match(await page.js(text("say-kind")), /^Say what you are naming/);
  assert.deepEqual(await page.js(`[document.getElementById("step").hidden, document.getElementById("kinds").hidden, document.documentElement.scrollWidth <= innerWidth]`), [true, false, true]);
  assert.ok(!w.sent.some((s) => / called /.test(s.body?.query ?? "")));
}));

test("SP5 when too little is left, the page says which websites were not looked at, and why", { skip }, () => onPage(320, { limits: { visitor: 20 } }, async (page, _w, go, until) => {
  await go("Velmora");
  await until(`!document.getElementById("known").hidden`);
  assert.match(await page.js(text("known")), /^On Velmora, en\.wikipedia\.org says: “Team chat software”\. The words to search with are “team chat software”\. We did not look at the websites where such things are listed, because that and one more question about the kind of thing can take up to 15 limited lookups, and of your share of today only 8 are left for searches of websites\.$/);
  assert.deepEqual(await page.js(`[document.getElementById("step").hidden, document.getElementById("kinds").hidden, document.documentElement.scrollWidth <= innerWidth]`), [true, false, true]);
}));

test("SP6 without a clear kind the page is as before, and markup in a description is only text", { skip }, () => onPage(375, {}, async (page, _w, go, until) => {
  for (const name of NO_STEP) {
    await go(name);
    await until(`!document.getElementById("not-fold").hidden`);
    assert.deepEqual(await page.js(`[document.getElementById("known").hidden, document.getElementById("step").hidden, document.querySelectorAll("main img").length, document.documentElement.scrollWidth <= innerWidth]`), [true, true, 1, true], name);
  }
}));

test("SP7 what had to wait is finished first, and the step comes after it, once", { skip }, async () => {
  const store = opened(new MemoryCounts());
  const gate = new Gate(store, GATE);
  const slots = await Promise.all(Array.from({ length: 5 }, () => gate.enter(0)));
  await onPage(1280, { store, checkMs: 6500, override: slowly(60) }, async (page, w, go, until) => {
    await go("Velmora");
    await until(`!document.getElementById("not-fold").hidden`);
    assert.equal(await page.js(text("known")), "", "no step while something still waits");
    for (const slot of slots) await gate.leave(slot, "ok");
    await until(`document.getElementById("step-said").textContent !== ""`);
    assert.equal((await page.js("said")).length, 1);
    const asked = w.paid().map((s) => JSON.stringify(s));
    assert.equal(new Set(asked).size, asked.length, "nothing is paid twice");
  });
});

test("SP8 a step that finds no website or fails says so, and one whose connection breaks too", { skip }, async () => {
  await onPage(375, { override: (s) => (/ called /.test(s.body?.query ?? "") ? reply(200, { results: [] }) : undefined) }, async (page, _w, go, until) => {
    await go("Velmora");
    await until(`document.getElementById("step-said").textContent !== ""`);
    const said = await page.js("said");
    assert.equal(said.length, 1);
    assert.match(said[0], /^We searched the web for “team chat software called \w+”, “team chat software called \w+” and “team chat software called \w+” and picked out no website that lists such things\. That does not mean that nobody uses Velmora\. The advice stays as it is\.$/);
  });
  await onPage(375, { override: slowly(300) }, async (page, w, go, until) => {
    await go("Velmora");
    await until(`!document.getElementById("sites").hidden`);
    w.close();
    await until(`document.getElementById("step-said").textContent !== ""`);
    assert.deepEqual(await page.js("said"), ["The search for the websites stopped before it was done. The advice stays as it is."]);
    assert.match(await page.js(text("verdict")), /^Avoid\./);
  });
});

for (const width of [375, 320]) for (const reads of ["verdict", "say-kind"]) test(`SP10 at ${width} px, with ${reads} at the top of the screen, a changed advice moves the text below by one line at most`, { skip }, () => onPage(width, { override: slowly(900) }, async (page, _w, go, until) => {
  await go("Quillhaven");
  await until(`!document.getElementById("step").hidden && !document.getElementById("now").hidden`);
  for (let still = 0, was = -1; still < 5; await pause(30)) { const y = await page.js("scrollY"); still = y === was ? still + 1 : 0; was = y; }
  await page.js(`document.getElementById("${reads}").scrollIntoView({ block: "start", behavior: "instant" })`);
  const tops = `["known", "say-kind", "step", "reasons"].map((id) => document.getElementById(id).getBoundingClientRect().top)`;
  const long = `document.getElementById("reasons").getBoundingClientRect().height`;
  const [was, had] = [await page.js(tops), await page.js(long)];
  assert.match(await page.js(text("verdict")), /^Look closer/, "the step still runs");
  await until(`document.getElementById("step-said").textContent !== ""`);
  await pause(100);
  assert.match(await page.js(text("verdict")), /^Avoid/);
  const line = await page.js(`parseFloat(getComputedStyle(document.getElementById("known")).lineHeight)`);
  // The findings stand above the other three, and one more of them makes them longer. While they are in view they stay, and what is below them goes down by the new one.
  const more = (await page.js(long)) - had;
  const isInView = was[3] >= 0;
  (await page.js(tops)).forEach((top: number, i: number) => assert.ok(!isInView && i === 3 || Math.abs(top - was[i]) <= line + (isInView && i < 3 ? more : 0), `part ${i} went from ${was[i]} to ${top}`));
  assert.equal((await page.js("told")).length, 1, "the kind is said once, also when the advice changes");
  assert.match(await page.js(`document.querySelector("#reasons > li").innerText`), /2018 board game/, "what was read first stays first");
}));

test("SP9 the sentences read a finding, and never say what the visitor is naming", () => {
  const known = { kind: "board game", source: "https://en.wikipedia.org/wiki/Quillhaven", says: "2018 board game" };
  const plain = (next: Parameters<typeof knownSaid>[1]) => knownSaid("Quillhaven", next).map((p) => (typeof p === "string" ? p : p.text)).join("");
  assert.equal(plain({ known, starts: true, also: { kind: "text editor", source: "https://github.com/q/q", says: "A small text editor" } }), "On Quillhaven, en.wikipedia.org says: “2018 board game”. With the words “board game” from it we also look for websites that list such things. Something else has this name too, and github.com says of it: “A small text editor”.");
  const sites = { kind: "board game", words: ["a", "b", "c"], service: "s", ms: 1, cached: false };
  assert.equal(stepSaid("Quillhaven", { sites: { ...sites, state: "failed", why: "no answer" }, places: [] }, []), "We could not look for the websites: no answer. The advice stays as it is.");
  assert.doesNotMatch([plain({ known, starts: true }), plain({ known, starts: false, why: "x" })].join(" "), /you are naming|your (?:game|product)|any kind|known as/i);
  assert.ok(HOLDERS.Velmora);
});
