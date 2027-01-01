/** The parts of step 13 together: saved examples without the server, the line for agents, the second sources, and one whole press. Recorded and invented answers only. Nothing is called. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { leftIn, leftInFolder } from "../scripts/ready-to-publish.ts";
import { browser, found, type Page, pause } from "./browser.ts";
import { secondSaid } from "../src/page-first.ts";
import { answers, reply, type Sent } from "./helpers.ts";
import { invented } from "./holders.ts";
import { ownFolder } from "./temp.ts";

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

// ---- D3 the second sources of this run, in view ------------------------------

const target = (s: Sent): string => s.body?.url ?? s.body?.urls?.[0] ?? "";
const isUk = (s: Sent) => target(s).includes("company-information.service.gov.uk");
const isRegistry = (s: Sent) => target(s).startsWith("https://rdap.verisign.com/");
const refused = (s: Sent, is: (s: Sent) => boolean, by = "") => (is(s) && s.route_id.startsWith(by) ? reply(403, null) : undefined);
const held = (s: Sent) => (s.route_id.startsWith("vercel") && s.body.domains.some((d: string) => d.endsWith(".com")) ? reply(200, { results: s.body.domains.map((domain: string) => ({ ...answers.zuvaqen.domains.result.body.results[0], domain, ...(domain.endsWith(".com") && { available: false }) })) }) : undefined);
const ukList = (s: Sent) => (isUk(s) && s.route_id.startsWith("tavily") ? reply(200, { results: [{ url: target(s), title: "", raw_content: "### [GHOST TYRES LTD](/company/14176881)\n\n14176881 - Incorporated on 16 June 2022\n\n1 Invented Street\n" }] }) : undefined);
const START = "had a second source, read by a service that Produck's search picked: ";
const CASES: { what: string; over: (s: Sent) => unknown; line: string; stepped?: string }[] = [
  { what: "two", over: () => undefined, line: `In this run the company register and the domains each ${START}firecrawl for the UK company register and the .com registry.` },
  { what: "two, one after another service stepped in", over: (s) => refused(s, isUk, "firecrawl") ?? ukList(s), line: `In this run the company register and the domains each ${START}tavily, in place of firecrawl, for the UK company register; firecrawl for the .com registry.`, stepped: "firecrawl refused us, so tavily stepped in for UK Companies House." },
  { what: "the registry alone", over: (s) => refused(s, isUk), line: `In this run the domains ${START}firecrawl for the .com registry.` },
  { what: "the register alone", over: (s) => refused(s, isRegistry), line: `In this run the company register ${START}firecrawl for the UK company register.` },
  { what: "none", over: (s) => refused(s, isUk) ?? refused(s, isRegistry), line: "" },
];
test("D3 above the folded tiles stands which service the search picked for each second source that answered in this run, and nothing for one that did not", { skip }, async () => {
  const page = await browser();
  try {
    for (const [i, { what, over, line, stepped = "" }] of CASES.entries()) {
      const w = await invented({ limits: { daily: 1000, event: 1000, visitor: 1000 }, override: (s) => over(s) ?? held(s) });
      open.push(w);
      await page.open(`${w.base}/?name=Zuvaqen`, i % 2 ? 375 : 1280);
      await until(page, `/You|We (?:saw|tried|did|could)|legal advice/.test(${text("close")})`);
      assert.deepEqual(await page.js(`[${text("second")}, document.getElementById("basic-fold").open, document.getElementById("stepped").textContent, ${isWide}]`), [line, false, stepped, true], what);
      assert.match(await page.js(text("answered")), /^\d different services answered in this check: .*Produck's search offered and ranked them\.$/);
      const names = (await page.js(text("answered")) as string).split(": ")[1]!;
      for (const service of what === "two" || stepped ? ["firecrawl"] : []) assert.ok(names.includes(service), "the count holds the services of the second sources too");
      if (stepped) assert.ok(names.includes("tavily"));
      const tops = await page.js(`["answered", "second", "basic-fold"].map((id) => document.getElementById(id).getBoundingClientRect().top)`) as number[];
      if (line) assert.deepEqual([...tops].sort((a, b) => a - b), tops, "one block above the fold");
      // The tile says it again.
      if (line.includes("for the UK")) assert.match(await page.js(`document.querySelector('[data-check="legal"] .sources').textContent`), /UK Companies House, read by (?:firecrawl|tavily), number [24] in the order of Produck's search/);
      // A second visitor on the same day is told nothing of this run that did not happen in it.
      if (what === "two") {
        await page.open(`${w.base}/?name=Zuvaqen`, 1280);
        await until(page, `/We (?:saw|tried|did|could)|legal advice/.test(${text("close")})`);
        assert.equal(await page.js(text("second")), "");
      }
    }
    for (const path of PATHS) {
      await page.open(`${open.length ? (open[0] as { base?: string }).base : ""}${path}`, 375);
      await until(page, `/^Saved run, not live\\. \\d/.test(${text("saved")})`);
      assert.equal(await page.js(text("second")), "", `${path}, saved before this was done`);
    }
  } finally {
    await page.close();
  }
});
test("D3 two services are told each with what it read", () => {
  const second = (service: string) => [{ source: "", state: "answered" as const, service: "", said: "" }, { source: "", state: "answered" as const, service, place: 2, said: "" }];
  assert.equal(secondSaid({ legal: second("firecrawl"), domains: second("tavily") }), `In this run the company register and the domains each ${START}firecrawl for the UK company register, tavily for the .com registry.`);
});
test("D3 a service from our own code is not told as one that the search picked", () => {
  const source = (over: object) => ({ source: "x", state: "answered" as const, service: "firecrawl", said: "", ...over });
  const own = source({ service: "gleif" });
  assert.equal(secondSaid({ legal: [own, source({ ours: true })], domains: [own] }), "");
  assert.equal(secondSaid({ legal: [own, source({ saved: true })], domains: [own, source({ place: 2 })] }), `In this run the domains ${START}firecrawl for the .com registry.`);
  assert.equal(secondSaid(undefined), "");
});

// ---- D4 nothing to be filled is left on the day of publishing -----------------

const README = "# A name\n\n**Live:** https://takenby.test-host.dev\n\n**Video:** https://video.test-host.dev/watch\n\n**Produck proof:** [the record](https://proof.test-host.dev/1)\n\nPRODUCK_API_KEY=your-key npm start\n";
test("D4 the script for the day of publishing names file and line of each place that is left to be filled, and is content when there is none", () => {
  const filled = (word: string) => `${word}_TO${"_FILL"}`;
  const ends = (files: Record<string, string>) => {
    const folder = ownFolder();
    for (const [file, content] of Object.entries(files)) { mkdirSync(dirname(join(folder, file)), { recursive: true }); writeFileSync(join(folder, file), content); }
    const { status, stdout, stderr } = spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", "scripts/ready-to-publish.ts", folder], { encoding: "utf8", cwd: new URL("..", import.meta.url) });
    return [status, stderr.trim().split("\n").filter(Boolean), stdout.trim()];
  };
  assert.deepEqual(ends({ "README.md": README, "docs/A.md": "All is there.\n" }), [0, [], "Nothing is left to be filled."]);
  assert.deepEqual(ends({ "README.md": README.replace("https://takenby.test-host.dev", filled("LIVE_ADDRESS")), "web/index.html": `<p>\n<a href="${filled("VIDEO")}">Film</a>\n`, "tests/a.test.ts": filled("VIDEO") }),
    [1, [`README.md:3: ${filled("LIVE_ADDRESS")}`, `web/index.html:2: ${filled("VIDEO")}`], "2 places are left to be filled. Not ready to publish."]);
  for (const [line, what] of [["**Video:** <video link>", "<video link>"], ["**Video:** YOUR_VIDEO_URL", "YOUR_VIDEO_URL"], ["**Video:** TBD", "TBD"], ["**Video:** soon", '"Video" has no address that others can open'], ["**Video:** http://localhost:3000", '"Video" has no address that others can open'], ["", 'no line begins with "**Video:**"']] as const)
    assert.deepEqual(leftIn("README.md", README.replace(/^\*\*Video.*$/m, line)).map((l) => l.what), [what], line);
  // Of this repository only the three that wait for the day are open, and they are found.
  const left = leftInFolder(fileURLToPath(new URL("..", import.meta.url)));
  assert.ok(left.every(({ file, what }) => file === "README.md" && ["LIVE_ADDRESS", "VIDEO", "PRODUCK_PROOF"].some((word) => what === filled(word))), JSON.stringify(left));
});
