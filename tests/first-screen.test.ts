/** The first screen and the words of a result, in a real browser. Skipped where none is installed. All names and answers but the saved ones are invented. */
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { SILENT_MS } from "../src/page-lines.ts";
import { browser, found, type Page, pause } from "./browser.ts";
import { reply, type Sent } from "./helpers.ts";
import { invented, type WorldOptions } from "./holders.ts";

const skip = found ? false : "no Chromium is installed here";
type World = Awaited<ReturnType<typeof invented>>;
async function until(page: Page, what: string, tries = 400): Promise<void> {
  for (let i = 0; i < tries; i++) { if (await page.js(what)) return; await pause(25); }
  assert.fail(`never: ${what}; the page says: ${await page.js("document.querySelector('main').innerText.slice(0, 900)")}`);
}
async function onPage(options: WorldOptions, work: (page: Page, w: World) => Promise<void>): Promise<void> {
  const w = await invented({ limits: { daily: 1000, event: 1000, visitor: 1000 }, ...options });
  const page = await browser();
  try {
    await work(page, w);
  } finally {
    await page.close();
    w.close();
  }
}
const STARTED = `document.readyState === "complete" && document.getElementById("saved").textContent !== ""`;
const DONE = `document.getElementById("lines").getClientRects().length > 0`;
const click = (id: string) => `document.getElementById("${id}").click()`;
const text = (id: string) => `document.getElementById("${id}").innerText`;
const DATE = /\d{1,2} \w+ 20\d\d/;

test("FS1 the form holds the name and the kind of the result beside it; Check opens that saved run with its date, asks nobody, and one button checks it live", { skip }, () => onPage({}, async (page, w) => {
  const before = w.sent.length;
  await page.open(`${w.base}/`, 1280);
  await until(page, STARTED);
  const { name, kind } = (await (await fetch(`${w.base}/saved.json`)).json() as any).kinds[0];
  assert.deepEqual(await page.js(`[document.getElementById("name").value, document.getElementById("kind").value]`), [name, kind]);
  assert.ok((await page.js(text("hero-asked"))).includes(`“${name}” for`));
  await page.js(click("go"));
  await until(page, `location.pathname === "/saved-one-kind" && ${DONE}`);
  assert.match(await page.js(text("saved")), new RegExp(`^Saved run, not live\\. ${DATE.source}`));
  assert.equal(w.sent.length, before, "nobody was asked");
  assert.deepEqual(await page.js(`[...document.querySelectorAll(".live")].filter((n) => n.checkVisibility()).map((n) => n.textContent)`), ["Check it live now"]);
  await page.js(click("live"));
  await until(page, `location.pathname === "/" && ${DONE}`);
  assert.equal(await page.js(`new URLSearchParams(location.search).get("name") + "|" + new URLSearchParams(location.search).get("kind")`), `${name}|${kind}`);
  assert.ok(w.sent.length > before, "now the services were asked");
}));

test("FS2 any change in a field makes a normal check, and one press empties the form", { skip }, () => onPage({}, async (page, w) => {
  for (const [field, value] of [["name", "Zuvaqen"], ["kind", "font"]] as const) {
    await page.open(`${w.base}/`, 1280);
    await until(page, STARTED);
    const before = w.sent.length;
    await page.js(`(() => { const f = document.getElementById("${field}"); f.value = "${value}"; f.dispatchEvent(new Event("input", { bubbles: true })); ${click("go")}; })()`);
    await until(page, DONE);
    assert.equal(await page.js("location.pathname"), "/", field);
    assert.ok(w.sent.length > before, field);
  }
  await page.open(`${w.base}/`, 1280);
  await until(page, STARTED);
  await page.js(click("empty"));
  assert.deepEqual(await page.js(`[document.getElementById("name").value, document.getElementById("kind").value, document.activeElement.id]`), ["", "", "name"]);
}));

test("FS3 four samples open saved results without a call, each says what it shows and its date, and the live button says live", { skip }, () => onPage({}, async (page, w) => {
  await page.open(`${w.base}/`, 1280);
  await until(page, STARTED);
  const before = w.sent.length;
  const samples: [string, string][] = await page.js(`[...document.querySelectorAll(".sample")].map((a) => [a.getAttribute("href"), a.innerText])`);
  assert.deepEqual(samples.map(([to]) => to), ["/saved-other-kind", "/saved-run", "/caused-failure", "/#compared"]);
  for (const [, said] of samples) assert.match(said, new RegExp(`\\nSaved, ${DATE.source}$`));
  assert.match(await page.js(text("samples-title")), /not live/);
  assert.deepEqual(await page.js(`[document.getElementById("example").textContent, getComputedStyle(document.getElementById("example")).backgroundColor !== getComputedStyle(document.querySelector(".sample")).backgroundColor]`), ["Try an example live", true]);
  await page.js(`document.querySelector('.sample[href="/#compared"]').click()`);
  assert.equal(await page.js(`document.getElementById("compared").open`), true);
  for (const [to] of samples.slice(0, 3)) {
    await page.open(`${w.base}${to}`, 375);
    await until(page, DONE);
    assert.match(await page.js(text("saved")), new RegExp(`^Saved run, not live\\. ${DATE.source}`), to);
  }
  assert.equal(w.sent.length, before, "nobody was asked");
}));

test("FS9 pressed before the script runs, neither Check nor Enter nor the live button sends anything; after it Check opens the saved run", { skip }, () => onPage({}, async (page, w) => {
  // The page comes through a server that holds back its script for 3 seconds.
  const asked: string[] = [];
  const slow = createServer(async (request, response) => {
    asked.push(request.url!);
    if (request.url === "/app.js") await pause(3000);
    const from = await fetch(`${w.base}${request.url}`);
    response.writeHead(from.status, { "content-type": from.headers.get("content-type")! }).end(Buffer.from(await from.arrayBuffer()));
  });
  await new Promise<void>((done) => slow.listen(0, "127.0.0.1", done));
  try {
    const before = w.sent.length;
    const base = `http://127.0.0.1:${(slow.address() as AddressInfo).port}`;
    await page.open(`${base}/`, 1280);
    await until(page, `document.readyState === "interactive" && document.getElementById("example") !== null`);
    for (const id of ["go", "example"]) {
      const [x, y] = await page.js(`(() => { const r = document.getElementById("${id}").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
      await page.press(x, y, 1);
    }
    for (const id of ["name", "kind"]) {
      await page.js(`document.getElementById("${id}").focus()`);
      for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, ...(type === "keyDown" && { text: "\r" }) });
    }
    await pause(200);
    assert.deepEqual(await page.js(`[document.readyState, location.pathname + location.search, document.getElementById("go").disabled]`), ["interactive", "/", true], "the script has not run yet");
    await until(page, STARTED);
    assert.deepEqual([asked.filter((path) => path === "/" || /^\/(?:\?|api)/.test(path)), await page.js("location.search")], [["/"], ""], "one page and no check");
    assert.deepEqual(await page.js(`["go", "example"].map((id) => document.getElementById(id).disabled)`), [false, false]);
    await page.js(click("go"));
    await until(page, `location.pathname === "/saved-one-kind" && ${DONE}`);
    assert.equal(w.sent.length, before, "nobody was asked");
  } finally {
    slow.closeAllConnections();
    slow.close();
  }
}));

test("FS10 the buttons work also when what the page loads after its start fails", { skip }, () => onPage({}, async (page, w) => {
  await page.send("Network.enable");
  await page.send("Network.setBlockedURLs", { urls: ["*/saved.json", "*/saved-comparison.json"] });
  await page.open(`${w.base}/`, 1280);
  await until(page, `document.readyState === "complete" && document.getElementById("compared").hidden`);
  assert.deepEqual(await page.js(`["go", "example"].map((id) => document.getElementById(id).disabled)`), [false, false]);
  await page.js(click("go"));
  await until(page, `location.pathname === "/saved-one-kind"`);
}));

test("FS4 on a small phone the advice of the saved result stands on the first screen, and nothing of the page moves while it starts", { skip }, () => onPage({}, async (page, w) => {
  for (const [width, height] of [[1280, 900], [375, 667], [320, 568]] as const) for (const dark of [false, true]) {
    await page.open("about:blank", width, dark);
    // Noted at every frame from the first on, so also what stood there before the script began.
    const { identifier } = await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.tops = []; const look = () => { const b = document.getElementById("ways"); if (b && document.readyState !== "loading") tops.push(["hero", "below", "compared", "not-fold", "ways"].map((id) => Math.round(document.getElementById(id).getBoundingClientRect().top + scrollY)).join()); requestAnimationFrame(look); }; look();` });
    await page.open(`${w.base}/`, width, dark);
    await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 700 });
    await until(page, STARTED);
    await page.js("document.fonts.ready.then(() => 1)");
    await pause(150);
    const bottom = await page.js(`document.querySelector("#hero-asked .word").getBoundingClientRect().bottom`);
    assert.ok(bottom <= height, `${width} px: the advice ends at ${bottom} of ${height}`);
    const tops: string[] = await page.js("[...new Set(tops)]");
    const [first, last] = [tops[0]!.split(",").map(Number), tops.at(-1)!.split(",").map(Number)];
    // A line of text in another font may break elsewhere; a part that comes late moves it by hundreds.
    first.forEach((top, i) => assert.ok(Math.abs(top - last[i]!) <= 60, `${width} px, dark ${dark}: ${tops.join(" / ")}`));
    assert.equal(await page.js("document.documentElement.scrollWidth <= innerWidth"), true, `${width}`);
    await page.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
  }
}));

/** A company on this domain, pages of one website, and a plain word in the encyclopedia. */
const wordAnd = (domain: string, name = "Velmora") => ({ override: (s: Sent) => {
  if (s.route_id.includes("/page/summary/")) return reply(200, { type: "standard", title: name, description: "Unit of length", extract: `A ${name.toLowerCase()} is a unit of length.`, content_urls: { desktop: { page: `https://en.wikipedia.org/wiki/${name}` } } });
  if (s.route_id.startsWith("vercel")) return s.body?.domains ? reply(200, { results: s.body.domains.map((domain: string, name = "Velmora") => ({ domain, available: false })) }) : undefined;
  if (s.route_id.startsWith("companyenrich")) return reply(200, { companies: [{ name, domain }] });
  if (/^(tavily|exa):/.test(s.route_id) && !s.body.includeDomains && !s.body.include_domains && !/ called /.test(s.body.query)) return reply(200, { results: [{ title: name, url: "https://www.velmora.com/" }, { title: name, url: "https://shop.velmora.com/about" }, { title: name, url: "https://velmora.com/news" }, { title: name, url: "https://lengths.example/velmora" }] });
  return undefined;
} });
test("FS5 a result: three lines first, one word for an address, a title as a title, each website once, and beside a strong holder the meaning of the word only in its card", { skip }, () => onPage(wordAnd("velmora.com"), async (page, w) => {
  for (const width of [1280, 375, 320]) {
    await page.open("about:blank", width);
    const { identifier } = await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.words = []; addEventListener("DOMContentLoaded", () => new MutationObserver(() => { const m = /\\btaken\\b/i.exec(document.querySelector("main").innerText); if (m) words.push(m[0]); }).observe(document.querySelector("main"), { childList: true, subtree: true, characterData: true }));` });
    await page.open(`${w.base}/?name=Velmora`, width);
    await until(page, DONE);
    await pause(100);
    await page.js(`document.getElementById("basic-fold").open = true`); // the six tiles are folded when all have answered
    assert.deepEqual(await page.js("words"), [], "from the first line to the last card");
    assert.match(await page.js(text("who")), /^Who holds it: velmora\.com \(company(?:, website)?\)/);
    assert.match(await page.js(text("lacks")), /^What we could not check: .*Trademark registers and some similar names were not checked\.$/);
    assert.match(await page.js(text("next")), /^What to do next: .*trademarks yourself.*: India, United States and European Union\./);
    assert.deepEqual(await page.js(`(() => { const t = (id) => document.getElementById(id).getBoundingClientRect().top; const all = ["verdict", "who", "next", "lacks", "reasons", "verdict-rest"].map(t); return all.every((y, i) => i === 0 || y > all[i - 1]); })()`), true);
    assert.doesNotMatch(await page.js(`${text("who")} + ${text("reasons")}`), /Unit of length/i);
    assert.match(await page.js(`document.querySelector('[data-check="encyclopedia"] .article').innerText`), /^As a word: Velmora/);
    const sites: string[] = await page.js(`[...document.querySelectorAll('[data-check="web"] .body li')].map((li) => li.innerText)`);
    assert.deepEqual(sites.sort(), ["lengths.example, a page titled “Velmora”"]);
    assert.match(await page.js(`document.querySelector('[data-check="web"] .body').innerText`), /^Website: velmora\.com\n/);
    assert.match(await page.js(`document.querySelector('[data-check="domains"] .body').innerText`), /velmora\.com: cannot be registered, has a website/);
    assert.equal(await page.js("document.documentElement.scrollWidth <= innerWidth"), true);
    await page.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
  }
}));

test("FS8 what the word means stands apart from the holders and is not called one; said in the headline, it is not said again", { skip }, () => onPage(wordAnd("marl-lamps.example", "Marl"), async (page, w) => {
  await page.open(`${w.base}/?name=Marl`, 375);
  await until(page, `${DONE} && /Marl|Look/.test(${text("verdict")})`);
  await page.js(`document.getElementById("basic-fold").open = true`);
  assert.match(await page.js(text("meaning")), /^What the word means: .*no holder of the name\. Source$/);
  assert.match(await page.js(`document.querySelector('[data-check="web"] .body').innerText`), /velmora\.com, a page titled “Marl”, and 2 more pages there/);
  assert.doesNotMatch(await page.js(`${text("who")} + ${text("reasons")}`), /unit of length|a word or subject/i);
}));

/** Every sentence of four words or more that a visitor sees without opening anything. */
const SENTENCES = `[...document.querySelectorAll("#verdict, #lines li, #verdict-rest, #known, #step-said, #reasons > li, #meaning, #missing p, #not-run, #sites-said p, #sites-before p, .tile .body p:not(.quiet), .tile .body li, #limits, #outage p")].filter((n) => n.checkVisibility()).flatMap((n) => n.innerText.split(/(?<=[.:?])\\s+/)).filter((s) => s.split(" ").length >= 4)`;
test("FS6 no sentence stands twice in a result, and what is missing is seen without a press, the reason in full in its card", { skip }, async () => {
  // How a service was chosen is told in each card for itself.
  await onPage({ override: (s) => (/^companyenrich|^exa/.test(s.route_id) && !/ called /.test(s.body?.query ?? "") ? reply(500, null) : undefined) }, async (page, w) => {
    for (const query of ["name=Velmora", "name=Zuvaqen", "name=Velmora&kind=board%20game"]) {
      await page.open(`${w.base}/?${query}`, 1280);
      await until(page, `${DONE} && (document.getElementById("step").hidden || document.getElementById("step-said").textContent !== "")`);
      const seen: string[] = await page.js(SENTENCES);
      const twice = seen.filter((s, i) => seen.indexOf(s) !== i && !/^can be registered, \$/.test(s));
      assert.deepEqual(twice, [], query);
      const free: string[] = await page.js(`[...document.querySelectorAll("li")].filter((n) => n.checkVisibility() && /can be registered,/.test(n.innerText)).map((n) => n.innerText.split(":")[0])`);
      assert.equal(new Set(free).size, free.length, "each address once");
      assert.match(await page.js(text("lacks")), /Companies could not be checked in full/, query);
      assert.match(await page.js(`document.querySelector('[data-check="companies"] .body').innerText`), /^Reason: /, query);
    }
  });
});

/** Sends the first lines of a check, and then nothing, with the connection open. */
async function mute(base: string, lines: object[]): Promise<Server & { base: string }> {
  const server = createServer(async (request, response) => {
    if (request.url!.startsWith("/api/")) {
      response.writeHead(200, { "content-type": "application/x-ndjson" });
      response.flushHeaders();
      return void lines.forEach((line) => response.write(`${JSON.stringify(line)}\n`));
    }
    const from = await fetch(base + request.url);
    response.writeHead(from.status, { "content-type": from.headers.get("content-type")! });
    response.end(Buffer.from(await from.arrayBuffer()));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return Object.assign(server, { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
}
test("FS7 when no line has come for 60 seconds the page stops waiting and says so, and what was found stays", { skip }, () => onPage({}, async (page, w) => {
  assert.equal(SILENT_MS, 60_000);
  const { lines } = await w.check("name=Velmora");
  const some = lines.filter((l) => l.type === "check" && ["domains", "encyclopedia"].includes(l.result.id));
  assert.equal(some.length, 2);
  // Only the clock of the page is changed: its minute is over when the test says so, which is after all that was sent has been shown.
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `
    window.setTimeout = ((real) => (run, ms, ...more) => (ms === 60000 ? (window.endMinute = run, real(() => {}, ms)) : real(run, ms, ...more)))(window.setTimeout.bind(window));
    window.fetch = ((real) => async (...asked) => { const answer = await real(...asked); if (String(asked[0]).startsWith("/api/check")) window.hasBegun = true; return answer; })(window.fetch.bind(window));` });
  // A busy machine may need long for each of these. One that never comes still fails.
  const comes = (what: string) => until(page, what, 2400);
  for (const [sent, stays] of [[some, "What was found until then stays here. "], [[], ""]] as const) {
    const server = await mute(w.base, [...sent]);
    try {
      await page.open(`${server.base}/?name=Velmora`, 375);
      const where = sent.length > 0 ? "verdict" : "notice";
      await comes(`location.origin === "${server.base}" && window.hasBegun === true && ${JSON.stringify(sent.flatMap((l) => (l.type === "check" ? [l.result.id] : [])))}.every((id) => document.querySelector(\`[data-check="\${id}"]\`)?.dataset.state === "answered")`);
      await page.js("endMinute()");
      await comes(`/stopped waiting/.test(document.getElementById("${where}").textContent)`);
      assert.ok((await page.js(`document.getElementById("${where}").textContent`)).startsWith(`Nothing has come from the server for 60 seconds, so this page has stopped waiting. ${stays}Press Check to ask again.`));
      await comes(`!document.getElementById("go").disabled && document.getElementById("now").hidden`);
      if (sent.length > 0) {
        assert.match(await page.js(text("verdict")), /Not checked: Company register, Companies, Code projects, Web mentions\.$/);
        assert.match(await page.js(`document.querySelector('[data-check="encyclopedia"]').innerText`), /Team chat software/);
      }
    } finally {
      server.closeAllConnections();
      server.close();
    }
  }
}));
