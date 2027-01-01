/** The parts of step 13 together: saved examples without the server, the line for agents, the second sources, and one whole press. Recorded and invented answers only. Nothing is called. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { browser, found, type Page, pause } from "./browser.ts";
import { invented } from "./holders.ts";

const skip = found ? false : "no Chromium is installed here";
const open: { close(): void }[] = [];
after(() => open.forEach((w) => w.close()));
async function until(page: Page, what: string, rounds = 800): Promise<void> {
  for (let i = 0; i < rounds; i++) { if (await page.js(what)) return; await pause(25); }
  assert.fail(`never: ${what}; the page says: ${await page.js("document.querySelector('main').innerText.slice(0, 1500)")}`);
}
const text = (id: string) => `(document.getElementById("${id}").checkVisibility() ? document.getElementById("${id}").innerText : "")`;
const isWide = "document.documentElement.scrollWidth <= innerWidth";

// ---- D1 saved examples without the server -----------------------------------

const RUNS = [["/saved-other-kind", "30 December 2026", "Everdell"], ["/saved-run", "30 December 2026", "Marrow"], ["/caused-failure", "", ""]] as const;
const PATHS = ["/saved-run", "/caused-failure", "/saved-one-kind", "/saved-other-kind"];
/** The app behind a server that can be stopped. `holds` leaves these addresses without an answer. */
async function away(width: number, work: (page: Page, stop: () => Promise<void>) => Promise<void>, holds: (path: string) => boolean = () => false): Promise<void> {
  const w = await invented({ limits: { daily: 1000, event: 1000, visitor: 1000 } });
  const server = createServer(async (request, response) => {
    if (holds(request.url!)) return;
    const from = await fetch(w.base + request.url, { headers: { accept: request.headers.accept ?? "*/*" } });
    response.writeHead(from.status, { "content-type": from.headers.get("content-type")! }).end(Buffer.from(await from.arrayBuffer()));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const page = await browser();
  const stop = () => new Promise<void>((done) => { server.close(() => done()); server.closeAllConnections(); });
  try {
    await page.open(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`, width);
    await until(page, `document.readyState === "complete" && document.getElementById("saved").textContent !== ""`);
    await work(page, stop);
    assert.deepEqual(w.sent.filter((s) => /^(exa|tavily|firecrawl|companyenrich):/.test(s.route_id)), [], "no check was made");
  } finally {
    await page.close();
    server.closeAllConnections();
    server.close();
    w.close();
  }
}
const hasLoaded = `${JSON.stringify(PATHS)}.every((path) => performance.getEntriesByType("resource").some((e) => e.responseEnd > 0 && new URL(e.name).pathname === path + ".json"))`;
const isRun = (path: string) => `location.pathname === ${JSON.stringify(path)} && /^Saved run, not live\\. \\d{1,2} \\w+ 20\\d\\d/.test(${text("saved")}) && ${text("who")} !== ""`;
const isFirst = `location.pathname === "/" && ${text("form")} !== "" && ${text("hero")} !== "" && ${text("outcome")} === ""`;

for (const width of [1280, 375]) test(`D1 at ${width} px: with the server away each saved example opens with its date from what the page holds, and the way back does too`, { skip }, () => away(width, async (page, stop) => {
  await until(page, hasLoaded);
  const first = await page.js(text("hero"));
  await stop();
  for (const [path, day, name] of RUNS) {
    await page.js(`document.querySelector('.sample[href="${path}"]').click()`);
    await until(page, isRun(path));
    const [saved, whole] = [await page.js(text("saved")), await page.js("document.querySelector('main').innerText")] as [string, string];
    assert.ok(saved.startsWith(`Saved run, not live. ${day}`), saved);
    assert.ok(whole.includes(name) && !/could not be (?:loaded|reached)/.test(whole), path);
    assert.deepEqual(await page.js(`[${text("form")}, ${text("hero")}, ${isWide}]`), ["", "", true]);
    await page.js("history.back()");
    await until(page, isFirst);
    assert.equal(await page.js(text("hero")), first);
  }
  // The result beside the form: by its link, by the button, and the link back in the run itself.
  for (const press of [`document.querySelector("#hero-other a").click()`, `document.getElementById("form").requestSubmit()`]) {
    await page.js(press);
    await until(page, isRun("/saved-one-kind"));
    await page.js(`document.querySelector('#saved-about a[href="/saved-other-kind"]').click()`);
    await until(page, isRun("/saved-other-kind"));
    await page.js(`document.querySelector('#saved a[href="/"]').click()`);
    await until(page, isFirst);
  }
  // After a check that could not reach the server they open too, and so does the comparison.
  await page.js(`(() => { document.getElementById("name").value = "Zuvaqen"; document.getElementById("kind").value = ""; document.getElementById("form").requestSubmit(); })()`);
  await until(page, `/^The server could not be reached/.test(${text("notice")})`);
  await page.js(`document.querySelector('.sample[href="/#compared"]').click()`);
  assert.deepEqual(await page.js(`[document.getElementById("compared").open, /^Saved comparison, not live\\. \\d/.test(${text("saved")})]`), [true, true]);
  await page.js(`document.querySelector('.sample[href="/saved-run"]').click()`);
  await until(page, isRun("/saved-run"));
}));

test("D1 a saved example that the page had not loaded yet says that it needs the server, and no live check starts", { skip }, () => away(375, async (page, stop) => {
  await stop();
  const first = await page.js(text("hero"));
  await page.js(`document.querySelector('.sample[href="/caused-failure"]').click()`);
  await until(page, `/^This saved result needs the server/.test(${text("notice")})`);
  assert.deepEqual(await page.js(`[location.pathname, ${text("hero")}, ${text("outcome")}]`), ["/", first, ""]);
}, (path) => PATHS.some((run) => path === `${run}.json`)));

// ---- D2 the line for agents -------------------------------------------------

test("D2 the line for agents stands near the foot, with the address at which the page runs, and what it says works", { skip }, async () => {
  const w = await invented({ limits: { daily: 1000, event: 1000, visitor: 1000 } });
  open.push(w);
  const page = await browser();
  try {
    for (const [path, width] of [["/", 1280], ["/", 375], ["/saved-run", 375]] as const) {
      await page.open(w.base + path, width);
      await until(page, `document.readyState === "complete" && ${text("agents")}.includes("curl")`);
      const line = await page.js(text("agents")) as string;
      assert.equal(line, `An agent can ask too, and gets JSON: curl "${w.base}/api/check?name=Marrow&places=github.com"`);
      assert.doesNotMatch(line, /_TO_FILL|localhost:3000|example\.com/);
      assert.deepEqual(await page.js(`[document.querySelector("main").lastElementChild.id, ${isWide}]`), ["agents", true]);
    }
    const response = await fetch(`${w.base}/api/check?name=Marrow&places=github.com`);
    assert.match(response.headers.get("content-type")!, /^application\/json/);
    const answer = await response.json() as { name: string; verdict: { line: string } };
    assert.ok(answer.name === "Marrow" && answer.verdict.line.length > 0);
  } finally {
    await page.close();
  }
  // Before the script runs it holds no address of its own, and no placeholder.
  assert.match(await (await fetch(`${w.base}/`)).text(), /<code id="agents-call">\/api\/check\?name=Marrow&amp;places=github\.com<\/code>/);
  assert.ok(readFileSync(new URL("../README.md", import.meta.url), "utf8").includes("An agent can ask too, and gets JSON:"));
});
