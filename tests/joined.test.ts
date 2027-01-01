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
import { MOST_ON_COM } from "../src/com-page.ts";
import { secondSaid } from "../src/page-first.ts";
import { MOST_ON_LEI, MOST_ON_REGISTRY, MOST_ON_UK } from "../src/register.ts";
import { LIMITS } from "../src/settings.ts";
import { answers, reply, type Sent } from "./helpers.ts";
import { withCom } from "./ghostty.ts";
import { invented, PAID, USUAL, usual } from "./holders.ts";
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
  assert.deepEqual(leftIn("README.md", README.replace(/^\*\*Video.*$/m, "**Video:** handed in with the entry form.").replace(/^\*\*Produck.*\n\n/m, "")), []);
  // Of this repository only those that wait for the day may be open, and they are found.
  const left = leftInFolder(fileURLToPath(new URL("..", import.meta.url)));
  assert.ok(left.every(({ file, what }) => file === "README.md" && ["LIVE_ADDRESS", "VIDEO", "PRODUCK_PROOF"].some((word) => what === filled(word))), JSON.stringify(left));
});

// ---- D5 the most paid calls of one press -------------------------------------

/** Counted in the same way on commit 960f964, before step 13. */
const CALLS_BEFORE: Record<string, number> = { "a name alone": 2, "a name alone, its .com held": 3, "with the step": 11, "with the step, the .com held": 12, "every page is opened, the .com held": 14, "every paid call fails, the .com held": 26, "every paid call and GLEIF fail, the .com held": 30 };
test("D5 the most paid calls of one press, before step 13 and now, inside the limits of the code", async (t) => {
  const name = "Quillhaven";
  const allHeld = (s: Sent) => (s.route_id.startsWith("vercel") ? reply(200, { results: s.body.domains.map((domain: string) => ({ domain, available: false })) }) : undefined);
  const results = (...items: object[]) => reply(200, { results: items });
  /** Three websites have a page of this name, and none of them opens. Then the page that the question about the kind finds is opened too. */
  const dead = (s: Sent) => {
    const [, word] = / called (.+)$/.exec(s.body?.query ?? "") ?? [];
    if (word) return results(...["one", "two", "three"].map((n) => ({ title: word, url: `https://shelf0${n}.example/${word}` })));
    const [site] = s.body?.include_domains ?? s.body?.includeDomains ?? [];
    if (/^shelf/.test(site ?? "")) return results({ title: name, url: `https://${site}/${name.toLowerCase()}` });
    if (s.route_id.startsWith("firecrawl") && /shelf\d/.test(s.body.url)) return reply(200, { success: true, data: { markdown: "", metadata: { statusCode: 404, title: "Not found", url: s.body.url } } });
    return /^(tavily|exa)/.test(s.route_id) && /Quillhaven.*board game/.test(JSON.stringify(s.body)) ? results({ title: name, url: "https://own.example/x", content: `${name} is a board game.` }) : undefined;
  };
  const fails = (s: Sent) => (PAID.test(s.route_id) ? reply(500, null) : undefined);
  const gleif = (s: Sent) => (s.route_id.startsWith("gleif") ? reply(500, null) : undefined);
  const first = `name=${Object.keys(USUAL)[0]}&step=1`;
  const [one, two] = [usual(), usual()];
  const cases: [string, string, (s: Sent) => unknown, most: number][] = [
    ["a name alone", "name=Zuvaqen", () => undefined, 3], ["a name alone, its .com held", "name=Zuvaqen", allHeld, 5],
    ["with the step", first, one, 12], ["with the step, the .com held", first, (s) => allHeld(s) ?? two(s), 14],
    ["every page is opened, the .com held", `name=${name}&step=1`, (s) => allHeld(s) ?? dead(s), 16],
    // 10 for the six checks and their new questions, 14 with GLEIF, and then what each later step may make.
    ["every paid call fails, the .com held", "name=Velmora&step=1", (s) => allHeld(s) ?? fails(s), 10 + 15 + MOST_ON_COM + MOST_ON_UK + MOST_ON_REGISTRY],
    ["every paid call and GLEIF fail, the .com held", "name=Velmora&step=1", (s) => allHeld(s) ?? gleif(s) ?? fails(s), 14 + 15 + MOST_ON_COM + MOST_ON_UK + MOST_ON_REGISTRY + MOST_ON_LEI],
  ];
  assert.deepEqual(Object.keys(CALLS_BEFORE), cases.map(([what]) => what));
  await Promise.all(cases.map(async ([what, query, override, most]) => {
    // The rest after 8 failures is lifted, or the last two would end long before.
    const w = await invented({ limits: { daily: 1000, event: 1000, visitor: 1000 }, gate: { atOnce: 5, balance: 100_000 }, override });
    open.push(w);
    await w.check(query);
    const now = w.paid().length;
    t.diagnostic(`${what}: before ${CALLS_BEFORE[what]}, now ${now}`);
    assert.ok(now <= most && now <= LIMITS.visitor, `${what}: ${now}`);
    assert.equal(1000 - (await w.credits.left()).left, now, "each is counted");
  }));
  // With the limits as they are, no press makes more than 8 that fail, and none goes over what one visitor has.
  const w = await invented({ override: (s) => allHeld(s) ?? gleif(s) ?? fails(s) });
  open.push(w);
  await w.check("name=Velmora&step=1");
  t.diagnostic(`everything fails, with the limits as they are: ${w.paid().length}`);
  assert.ok(w.paid().length <= 8, `${w.paid().length}`);
});

// ---- D6 one whole press --------------------------------------------------------

for (const width of [1280, 375]) test(`D6 at ${width} px one whole press for Ghostty: the first screen, the services that the search picked, six tiles, UK companies, the .com registry, and no tile for a talk site`, { skip }, async () => {
  const [w, page] = [await invented({ limits: { daily: 1000, event: 1000, visitor: 1000 }, override: withCom }), await browser()];
  open.push(w);
  try {
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.wrong = []; addEventListener("error", (e) => wrong.push(e.message)); addEventListener("unhandledrejection", (e) => wrong.push(String(e.reason)));` });
    await page.open(`${w.base}/`, width);
    await until(page, `document.readyState === "complete" && !document.getElementById("go").disabled`);
    await page.js(`(() => { document.getElementById("name").value = "Ghostty"; document.getElementById("kind").value = ""; for (const id of ["name", "kind"]) document.getElementById(id).dispatchEvent(new Event("input", { bubbles: true })); document.getElementById("form").requestSubmit(); })()`);
    await until(page, `/We (?:saw|tried|did|could)|legal advice/.test(${text("close")}) && /^In this run/.test(${text("second")}) && !/are looking|Looking/.test(${text("step")})`);
    // The first screen.
    assert.match(await page.js(text("verdict")), /^(?:Avoid|Look closer)\. /);
    assert.match(await page.js(text("who")), /ghostty/i);
    const tops = await page.js(`["verdict", "who", "next", "lacks", "close", "answered", "second", "basic-fold", "ways", "agents"].map((id) => document.getElementById(id).getBoundingClientRect().top)`) as number[];
    assert.deepEqual(tops, [...tops].sort((a, b) => a - b));
    assert.match(await page.js(text("lacks")), /Trademark registers and some similar names were not checked\.$/);
    // Several services, picked by search: in view, no fold opened.
    assert.equal(await page.js(`document.getElementById("basic-fold").open`), false);
    assert.match(await page.js(text("answered")), /^\d different services answered in this check: .*firecrawl.*Produck's search offered and ranked them/);
    assert.equal(await page.js(text("second")), `In this run the company register and the domains each ${START}firecrawl for the UK company register and the .com registry.`);
    const gap = await page.js(`document.getElementById("second").getBoundingClientRect().top - document.getElementById("answered").getBoundingClientRect().bottom`) as number;
    assert.ok(gap >= 0 && gap <= 8, `one block: ${gap}`);
    assert.equal(await page.js(`document.getElementById("go").getBoundingClientRect().top - document.getElementById("empty").getBoundingClientRect().top`), 0, "the two buttons stand in one line");
    // The tiles, one press away.
    await page.js(`document.querySelector("#basic-fold > summary").click()`);
    assert.equal(await page.js(`[...document.querySelectorAll("#tiles > .tile")].filter((n) => n.checkVisibility()).length`), 6);
    const tile = (id: string) => page.js(`document.querySelector('[data-check="${id}"] .body').innerText`) as Promise<string>;
    assert.match(await tile("legal"), /UK companies\s+No company with exactly this name among the 1 result we read\.\s+Source: UK Companies House/);
    assert.match(await tile("domains"), /Both say ghostty\.com is registered: the registrar, and the \.com registry since 14 August 2019, at Atom\.com Domains LLC\./);
    const whole = await page.js("document.querySelector('main').innerText") as string;
    assert.ok(whole.includes("reddit.com came up, but people write about everything there, so we did not search it.") || await page.js(`document.getElementById("ran-said").textContent.includes("reddit.com came up")`));
    assert.deepEqual(await page.js(`[[...document.querySelectorAll("#place-tiles .tile")].filter((n) => /reddit/.test(n.textContent)).length, ${isWide}, wrong]`), [0, true, []]);
    assert.ok(w.sent.every((s) => !JSON.stringify(s.body?.include_domains ?? s.body?.includeDomains ?? []).includes("reddit")));
    await page.js(`document.querySelectorAll("details").forEach((d) => { d.open = true; })`);
    for (const sentence of OLD) assert.doesNotMatch(await page.js("document.querySelector('main').innerText"), sentence);
  } finally {
    await page.close();
  }
});

// ---- D7 what is no longer true ---------------------------------------------------

/** What was true before step 13. */
const OLD = [/(?<!some )similar names (?:and trademark registers )?(?:are|were) not (?:checked|searched)/i, /only (?:exactly the same name counts\.|this exact one)/i, /always use the same (?:one|service)/i,
  /no service of (?:the|its) own.*always the same/i, /in the sources above/i, /There are eleven needs/];
test("D7 no sentence of the texts, of the page or of a new answer says what is no longer true of close names and of the second sources", async () => {
  const at = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  for (const file of ["README.md", "docs/DETAILS.md", "PLAN.md", "CHECKS.md", "web/index.html", "web/app.ts"]) {
    // Of a comparison and of the older saved runs it is still true, and said as that.
    const sentences = at(file).replace(/\s+/g, " ").split(/(?<=[.!?]) /).filter((s) => !/older saved runs|comparison/i.test(s));
    for (const old of OLD) for (const s of sentences) assert.doesNotMatch(s, old, file);
  }
  const w = await invented({ limits: { daily: 1000, event: 1000, visitor: 1000 }, override: withCom });
  open.push(w);
  const json = await (await fetch(`${w.base}/api/check?name=Ghostty`)).text();
  for (const old of OLD) assert.doesNotMatch(json, old);
  const { verdict, sources, followUps } = JSON.parse(json);
  assert.equal(verdict.caution, "Trademark registers and some similar names were not checked.");
  assert.deepEqual([sources.legal.length, sources.domains.length, followUps.close.state], [2, 2, "answered"]);
  // A comparison did neither, and the older saved runs keep their words.
  const list = await (await fetch(`${w.base}/api/shortlist?names=Ghostty,Marl`)).json() as { caution: string };
  assert.match(list.caution, /^Similar names and trademark registers were not checked\./);
  assert.match(await (await fetch(`${w.base}/saved-run.json`)).text(), /Similar names and trademark registers were not checked/);
});
