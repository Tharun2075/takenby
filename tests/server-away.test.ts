/** The saved examples stay on the page when the server cannot be reached. In a real browser; all names and answers but the saved ones are invented. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { browser, found, type Page, pause } from "./browser.ts";
import { invented } from "./holders.ts";

const skip = found ? false : "no Chromium is installed here";
const AWAY = "The server could not be reached. Check your connection and try again.";
type Does = "answers" | { refuses: number; with: object } | { breaksAfter: object[] };
async function until(page: Page, what: string): Promise<void> {
  for (let i = 0; i < 800; i++) { if (await page.js(what)) return; await pause(25); }
  assert.fail(`never: ${what}; the page says: ${await page.js("document.querySelector('main').innerText.slice(0, 900)")}`);
}
/** The app behind a server that can be stopped, started again at the same address, and made to break off. */
async function onPage(width: number, work: (page: Page, on: { base: string; does: (now: Does) => void; stop: () => Promise<void>; start: () => Promise<void>; lines: (query: string) => Promise<any[]> }) => Promise<void>): Promise<void> {
  const w = await invented({ limits: { daily: 1000, event: 1000, visitor: 1000 } });
  let now: Does = "answers";
  const server = createServer(async (request, response) => {
    if (request.url!.startsWith("/api/") && !request.url!.startsWith("/api/shortlist/cost") && now !== "answers") {
      if ("refuses" in now) return void response.writeHead(now.refuses, { "content-type": "application/json" }).end(JSON.stringify(now.with));
      response.writeHead(200, { "content-type": "application/x-ndjson" }).flushHeaders();
      for (const line of now.breaksAfter) response.write(`${JSON.stringify(line)}\n`);
      return void setTimeout(() => response.destroy(), 100);
    }
    const from = await fetch(w.base + request.url, { headers: { accept: request.headers.accept ?? "*/*" } });
    response.writeHead(from.status, { "content-type": from.headers.get("content-type")! }).end(Buffer.from(await from.arrayBuffer()));
  });
  let port = 0;
  const start = () => new Promise<void>((done) => server.listen(port, "127.0.0.1", () => { port = (server.address() as AddressInfo).port; done(); }));
  const stop = () => new Promise<void>((done) => { server.close(() => done()); server.closeAllConnections(); });
  await start();
  const page = await browser();
  try {
    const base = `http://127.0.0.1:${port}`;
    // Every request that the page itself makes is noted.
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: "window.asked = []; window.fetch = ((real) => (...a) => { asked.push(String(a[0]).split('?')[0]); return real(...a); })(window.fetch.bind(window));" });
    await page.open(`${base}/`, width);
    await until(page, `document.readyState === "complete" && document.getElementById("saved").textContent !== ""`);
    // In its quiet time the page loads the saved examples. That is no request of a press, so it comes first here.
    await until(page, `["/saved-run", "/caused-failure", "/saved-one-kind", "/saved-other-kind"].every((path) => asked.includes(path + ".json"))`);
    await work(page, { base, does: (next) => { now = next; }, stop, start, lines: async (query) => (await w.check(query)).lines });
  } finally {
    await page.close();
    server.closeAllConnections();
    server.close();
    w.close();
  }
}
const press = (names: string) => `(() => { asked.length = 0; document.getElementById("name").value = ${JSON.stringify(names)}; document.getElementById("kind").value = ""; document.getElementById("form").requestSubmit(); })()`;
const seen = (id: string) => `(document.getElementById("${id}").checkVisibility() ? document.getElementById("${id}").innerText : "")`;
/** What the first screen shows of saved results: the one beside the form, the links, and the folded comparison with what is in it. */
const SAVED = `[${["hero", "samples", "compared"].map(seen).join(", ")}, document.getElementById("saved").textContent, document.getElementById("order").textContent, document.getElementById("compared").open]`;
const isOver = `!document.getElementById("go").disabled && document.getElementById("notice").textContent !== ""`;

/** The message, under it all that the first screen showed, and nothing of a check. */
async function isFirstAgain(page: Page, first: unknown[], message = AWAY): Promise<void> {
  await until(page, isOver);
  assert.equal(await page.js(seen("notice")), message);
  assert.deepEqual(await page.js(SAVED), first);
  assert.match(first[0] as string, /^Saved result, not live, \d{1,2} \w+ 20\d\d/);
  assert.match(first[3] as string, /^Saved comparison, not live\. \d{1,2} \w+ 20\d\d/);
  const tops: number[] = await page.js(`["notice", "hero", "samples", "compared"].map((id) => document.getElementById(id).getBoundingClientRect().top)`);
  assert.deepEqual([...tops].sort((a, b) => a - b), tops, "the message comes first");
  for (const id of ["outcome", "cost", "chosen-fold", "basic-fold", "sites", "ran", "now", "rest", "outage"]) assert.equal(await page.js(seen(id)), "", id);
  assert.equal(await page.js(`document.querySelectorAll(".tile").length`), 0);
  assert.equal(await page.js(`document.documentElement.scrollWidth <= innerWidth`), true);
}

for (const width of [1280, 375]) test(`SA1 at ${width} px: the server is away at the press, and the saved results stand under the message, each with its label and date, without a request for them`, { skip }, () => onPage(width, async (page, { stop }) => {
  const first = await page.js(SAVED);
  await stop();
  for (const [names, path] of [["Zuvaqen", "/api/check"], ["Zuvaqen, Velmora", "/api/shortlist/cost"], ["Zuvaqen", "/api/check"]] as const) {
    await page.js(press(names));
    await isFirstAgain(page, first);
    assert.deepEqual(await page.js("asked"), [path], names);
  }
}));

test("SA2 the connection breaks in the middle: with no finding of the check the saved results stand there alone, and with one that finding stands alone", { skip }, () => onPage(1280, async (page, { does, lines }) => {
  const first = await page.js(SAVED);
  const all = await lines("name=Zuvaqen");
  const quiet = all.filter((l) => ["asking", "ran"].includes(l.type));
  assert.ok(quiet.some((l) => l.type === "asking") && quiet.some((l) => l.type === "ran"));
  for (const sent of [[], quiet]) {
    does({ breaksAfter: sent });
    await page.js(press("Zuvaqen"));
    await isFirstAgain(page, first);
  }
  // A comparison of which one name is told already.
  does({ breaksAfter: [{ type: "name", name: "Velmora", done: 1, line: "Avoid." }] });
  await page.js(press("Zuvaqen, Velmora"));
  await until(page, `${seen("start")} !== "" || ${isOver}`);
  await page.js(`document.getElementById("start").checkVisibility() && document.getElementById("start").click()`);
  await until(page, `asked.includes("/api/shortlist")`);
  await isFirstAgain(page, first);
  does({ breaksAfter: all.filter((l) => l.type === "check").slice(0, 1) });
  await page.js(press("Zuvaqen"));
  await until(page, `/could not be reached/.test(document.getElementById("verdict").textContent)`);
  assert.deepEqual(await page.js(`[${["hero", "samples", "compared", "notice"].map(seen).join(", ")}, document.querySelectorAll(".tile").length]`), ["", "", "", "", 1]);
}));

test("SA3 when the server is back the next Check works as before, and nothing saved stands beside its answer", { skip }, () => onPage(1280, async (page, { stop, start }) => {
  const first = await page.js(SAVED);
  await stop();
  await page.js(press("Zuvaqen"));
  await isFirstAgain(page, first);
  await start();
  await page.js(press("Zuvaqen"));
  await until(page, `document.getElementById("lines").getClientRects().length > 0`);
  assert.deepEqual(await page.js(`[${["hero", "samples", "compared", "notice"].map(seen).join(", ")}, document.querySelectorAll("#tiles .tile").length]`), ["", "", "", "", 6]);
}));

test("SA4 a refusal of the server looks as before: the message and the saved comparison, and not the rest of the first screen", { skip }, () => onPage(1280, async (page, { does, stop, start }) => {
  for (const wasAway of [false, true]) for (const [refuses, body] of [[429, { error: "You have used your share of today.", startsAgain: null }], [400, { error: "That is no name." }]] as const) {
    if (wasAway) {
      await stop();
      await page.js(press("Zuvaqen"));
      await until(page, `${seen("notice")} === ${JSON.stringify(AWAY)}`);
      await start();
    }
    does({ refuses, with: body });
    await page.js(press("Zuvaqen"));
    await until(page, `${seen("notice")} === ${JSON.stringify(body.error)} && asked.includes("/saved-comparison.json") && ${seen("compared")} !== ""`);
    assert.deepEqual(await page.js(`[${["notice", "hero", "samples", "outcome"].map(seen).join(", ")}]`), [body.error, "", "", ""]);
    assert.equal((await page.js(seen("rest"))) !== "", refuses === 429);
  }
}));
