/** The page's script or one of its modules never comes. The page says so by itself, without a script. In a real browser; skipped where none is installed. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { browser, found, type Page, pause } from "./browser.ts";
import { invented } from "./holders.ts";

const skip = found ? false : "no Chromium is installed here";
const LINE = "The page did not load fully. Reload it.";
const NO_SCRIPT = "This page needs JavaScript. Turn it on, then reload the page.";
/** What happens to one file on its way: nothing comes, the connection breaks, it is not there, or it comes so many ms late. */
type Fate = "hangs" | "breaks" | 404 | number;

/** The app behind a server that may hold back single files, and a browser. */
async function behind(fates: Record<string, Fate>, work: (at: { page: Page; base: string; fates: Record<string, Fate>; asked: string[]; sent: unknown[] }) => Promise<void>): Promise<void> {
  const w = await invented();
  const asked: string[] = [];
  const between = createServer(async (request, response) => {
    asked.push(request.url!);
    const fate = fates[request.url!];
    if (fate === "hangs") return;
    if (fate === "breaks") return void request.socket.destroy();
    if (fate === 404) return void response.writeHead(404).end();
    if (fate) await pause(fate);
    const from = await fetch(`${w.base}${request.url}`, { headers: { accept: request.headers.accept ?? "*/*", "x-visitor": "203.0.113.1" } });
    response.writeHead(from.status, Object.fromEntries(["content-type", "content-security-policy", "cache-control"].flatMap((name) => { const value = from.headers.get(name); return value ? [[name, value]] : []; }))).end(Buffer.from(await from.arrayBuffer()));
  });
  await new Promise<void>((done) => between.listen(0, "127.0.0.1", done));
  const page = await browser();
  try {
    await work({ page, base: `http://127.0.0.1:${(between.address() as AddressInfo).port}`, fates, asked, sent: w.sent });
  } finally {
    await page.close();
    between.closeAllConnections();
    between.close();
    w.close();
  }
}
async function until(page: Page, what: string, ms = 15_000): Promise<void> {
  for (const end = performance.now() + ms; performance.now() < end; await pause(25)) if (await page.js(what)) return;
  assert.fail(`never: ${what}; the page says: ${await page.js("document.body.innerText.slice(0, 600)")}`);
}
/** Every line of the two that can be seen, with its place and that of Check. */
const SEEN = `[...document.querySelectorAll("#form p")].filter((p) => /did not load|needs JavaScript/.test(p.textContent) && p.checkVisibility({ visibilityProperty: true }) && p.getBoundingClientRect().width > 0).map((p) => p.innerText)`;
/** What a screen reader finds, by its names. */
const readOut = async (page: Page): Promise<string> => (await page.send("Accessibility.getFullAXTree")).nodes.filter((n: any) => !n.ignored).map((n: any) => n.name?.value ?? "").join("\n");
/** Where the link in the line stands, and whether a press there and the Tab key reach it. */
const LINK = `(() => { const a = [...document.querySelectorAll('#form a[href=""]')].find((a) => a.checkVisibility({ visibilityProperty: true })); const r = a.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, hit: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === a, focus: (a.focus(), document.activeElement === a) }; })()`;
/** The least contrast of the line and its link with what is behind them. */
const CONTRAST = `(() => { const light = (c) => { const [r, g, b] = c.match(/[\\d.]+/g).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const behind = light(getComputedStyle(document.body).backgroundColor); const p = [...document.querySelectorAll("#form p")].find((p) => /did not load|needs JavaScript/.test(p.textContent) && p.checkVisibility({ visibilityProperty: true }));
  return Math.min(...[p, p.querySelector("a")].map((n) => { const own = light(getComputedStyle(n).color); return (Math.max(own, behind) + 0.05) / (Math.min(own, behind) + 0.05); })); })()`;
/** It stands right under Check, whole and readable, at every width, light and dark. */
async function standsWell(page: Page): Promise<void> {
  for (const width of [320, 375, 1280]) for (const value of ["light", "dark"]) {
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value }] });
    await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 700 });
    const [under, left, right, wide, whole] = await page.js(`(() => { const p = [...document.querySelectorAll("#form p")].find((p) => /did not load|needs JavaScript/.test(p.textContent) && p.checkVisibility({ visibilityProperty: true })); const [r, b, f] = [p, document.getElementById("go"), document.getElementById("form")].map((n) => n.getBoundingClientRect());
      return [r.top - b.bottom, r.left - f.left, f.right - r.right, document.documentElement.scrollWidth <= innerWidth, r.bottom <= f.bottom + 1 && r.height >= 20]; })()`);
    assert.ok(under >= 0 && under <= 16 && left >= 0 && right >= 0 && wide && whole, `${width} ${value}: ${[under, left, right, wide, whole]}`);
    const contrast = await page.js(CONTRAST);
    assert.ok(contrast >= 4.5, `${width} ${value}: contrast ${contrast}`);
  }
}

/** Until then the texts have other widths. */
const FONTS = `document.fonts.status === "loaded" && [...document.fonts].filter((f) => f.status === "loaded").length >= 3`;
const QUERY = "/?places=etsy.com";
/** Most of the time each of these only waits for the 8 seconds, so all begin at once, each with a browser and an app of its own. */
function begun(work: () => Promise<unknown>): () => Promise<void> {
  const running = skip ? Promise.resolve() : work();
  running.catch(() => {}); // the test that waits for it tells it
  return async () => { await running; };
}

for (const [what, file, fate] of [["/app.js fails", "/app.js", "breaks"], ["/app.js hangs", "/app.js", "hangs"], ["a module it imports is missing", "/src/names.ts", 404]] as const) test(`NL1 ${what}: after 8 seconds the page says under Check that it did not load fully, and its link reloads the same address, where Check then works`, { skip }, begun(() => behind({ [file]: fate }, async ({ page, base, fates, asked, sent }) => {
    await page.open(`${base}${QUERY}`, 375);
    // For a visitor who wants no motion, too.
    if (fate === "hangs") await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await until(page, `document.getElementById("not-loaded") !== null && document.styleSheets.length === 2`, 5000);
    // Not there yet for an eye, a screen reader, the Tab key or a press.
    assert.deepEqual(await page.js(SEEN), []);
    assert.doesNotMatch(await readOut(page), /did not load|Reload it/);
    assert.equal(await page.js(`(() => { const a = document.querySelector("#not-loaded a"); a.focus(); return document.activeElement === a; })()`), false);
    await until(page, `${SEEN}.length > 0`);
    const after = await page.js("performance.now()");
    assert.ok(after > 7500 && after < 12_000, `${after} ms`);
    assert.deepEqual(await page.js(SEEN), [LINE]);
    assert.match(await readOut(page), /The page did not load fully/);
    assert.equal((await page.send("Accessibility.getFullAXTree")).nodes.filter((n: any) => !n.ignored && n.role?.value === "alert" && n.childIds.length > 0).length >= 1, true, "it is told when it appears");
    assert.equal(await page.js(`document.getElementById("go").disabled && document.getElementById("example").disabled`), true);
    if (fate === "hangs") assert.equal(await page.js(`matchMedia("(prefers-reduced-motion: reduce)").matches`), true);
    await standsWell(page);

    delete fates[file];
    const before = asked.length;
    await page.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 900, deviceScaleFactor: 1, mobile: true });
    await page.js(`document.querySelector("#not-loaded a").scrollIntoView({ block: "center" })`);
    const link = await page.js(LINK);
    assert.deepEqual([link.hit, link.focus], [true, true]);
    await page.press(link.x, link.y, 1);
    await until(page, `document.readyState === "complete" && document.getElementById("not-loaded") === null && !document.getElementById("go").disabled`);
    assert.equal(asked[before], QUERY, "the same address with its query");
    assert.deepEqual(await page.js(SEEN), []);
    assert.equal(sent.length, 0);
    await page.js(`(() => { const f = document.getElementById("name"); f.value = "Zuvaqen"; f.dispatchEvent(new Event("input", { bubbles: true })); document.getElementById("go").click(); })()`);
    await until(page, `document.getElementById("lines").getClientRects().length > 0`);
    assert.ok(sent.length > 0, "Check works");
  })));

test("NL2 a script that comes after the line was shown takes it away for good, and everything works", { skip }, begun(() => behind({ "/app.js": 9500 }, async ({ page, base, sent }) => {
  await page.open(`${base}/`, 1280);
  await until(page, `document.getElementById("not-loaded") !== null && ${SEEN}.length > 0`);
  await until(page, `document.getElementById("not-loaded") === null`);
  assert.deepEqual([await page.js(SEEN), await page.js(`["go", "example"].map((id) => document.getElementById(id).disabled)`)], [[], [false, false]]);
  await page.js(`document.getElementById("go").click()`);
  await until(page, `location.pathname === "/saved-one-kind" && document.getElementById("lines").getClientRects().length > 0`);
  assert.equal(sent.length, 0);
})));

test("NL3 on a normal load the line is on its way but never shown, and nothing moves, also when the script takes 2 seconds", { skip }, begun(() => Promise.all([[1280, 0], [375, 0], [1280, 2000], [320, 2000]].map(([width, late]) => behind(late ? { "/app.js": late } : {}, async ({ page, base }) => {
    assert.ok((await (await fetch(`${base}/`)).text()).replace(/<[^>]+>/g, "").includes(LINE), "the page comes with the line");
    // Noted at every frame with the fonts of the page, before the script and after it. What stands further down on a small screen moves when the script fits a long heading.
    const row = `["name", "kind", "go", "empty", "hero", ${width! > 700 ? '"by-hand", "example"' : ""}].map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [id, r.x, r.y + scrollY, ...(id === "hero" ? [] : [r.width, r.height])].join(" "); }).join(" | ")`;
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.seen = 0; window.places = []; window.early = 0; const look = () => { if (document.readyState !== "loading") { seen += ${SEEN}.length; if (${FONTS}) { places.push(${row}); if (document.getElementById("go").disabled) early++; } } requestAnimationFrame(look); }; look();` });
    await page.open(`${base}/`, width!);
    await until(page, "performance.now() > 9000");
    assert.deepEqual([await page.js("seen"), await page.js("[...new Set(places)].length"), await page.js(`document.getElementById("not-loaded")`)], [0, 1, null], `${width}: ${await page.js("[...new Set(places)].join(' / ')")}`);
    if (late) assert.ok(await page.js("early") > 10, "also before the script");
  })))));

test("NL4 without JavaScript the same place says so at once, with the same link, and the other line never comes", { skip }, begun(() => behind({}, async ({ page, base, asked }) => {
  await page.send("Emulation.setScriptExecutionDisabled", { value: true });
  await page.open(`${base}${QUERY}`, 375);
  await until(page, `document.readyState === "complete" && ${SEEN}.length > 0`, 5000);
  assert.ok(await page.js("performance.now()") < 7000);
  assert.deepEqual(await page.js(SEEN), [NO_SCRIPT]);
  await standsWell(page);
  await until(page, "performance.now() > 9500");
  assert.deepEqual(await page.js(SEEN), [NO_SCRIPT]);
  assert.doesNotMatch(await readOut(page), /did not load/);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 900, deviceScaleFactor: 1, mobile: true });
  await page.js(`document.querySelector('noscript a').scrollIntoView({ block: "center" })`);
  const link = await page.js(LINK);
  assert.deepEqual([link.hit, link.focus], [true, true]);
  const before = asked.length;
  await page.press(link.x, link.y, 1);
  for (let i = 0; i < 100 && asked.length === before; i++) await pause(25);
  assert.equal(asked[before], QUERY);
})));
