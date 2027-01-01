/** Each reader of a register or of domains on real answers: found, none and ended. The answers were fetched once (fixtures/real) or recorded (fixtures/answers.json). Nothing is called. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { parseName } from "../src/names.ts";
import { needOf } from "../src/needs.ts";
import { domainPrices, legalRegister } from "../src/readers.ts";
import { comRegistry, leiPage, leiUrl, registryUrl, ukAsked, ukRegister, ukUrl } from "../src/register.ts";
import type { FullAnswer } from "../src/server.ts";
import { registerSearch, reply, type Sent } from "./helpers.ts";
import { browser, found } from "./browser.ts";
import { invented, pause } from "./holders.ts";
import { type Body, real, shapesOf } from "./real-pages.ts";

const way = needOf("register").ways[0]!;
const unread = { kind: "unreadable" };
const open: { close(): void }[] = [];
after(() => open.forEach((w) => w.close()));
const input = (typed: string) => ({ name: parseName(typed), url: ukUrl(parseName(typed).display) });
const readUk = (body: Body, typed: string, title?: string) => ukRegister.read(body(input(typed).url, title), input(typed), way);
const saidUk = (body: Body, typed: string) => ukAsked(parseName(typed), readUk(body, typed), { service: "firecrawl", cached: false }).said.map((ps) => ps.map((p) => (typeof p === "string" ? p : p.text)).join(""));
const ROWS = shapesOf("uk-rows");
const NONE = shapesOf("uk-none");

test("RP1 our own step from html to text gives a row as firecrawl, tavily and exa gave one of this site", () => {
  const recorded = JSON.parse(readFileSync(new URL("fixtures/register.json", import.meta.url), "utf8"));
  const shape = (text: string) => text.replace(/\n{2,}/g, "\n\n").replace(/ +(?=\n)|(?<=\n) +/g, "").replace(/[A-Z]{2,}[A-Z &.]*(?: LTD| LIMITED)/g, "NAME").replace(/\b\d{8}\b/g, "NUMBER").replace(/on \d+ \w+ \d{4}/g, "DATE").replace(/^\d+ Invented.*$/gm, "ADDRESS");
  const first = (text: string) => { const at = text.search(/(?:- )?### (?!No)/); return text.slice(at, text.indexOf("ADDRESS", at)); };
  const given = { "firecrawl, the results alone": recorded["ch-firecrawl"].result.body.data.markdown.split(/\n(?=- ### )/)[1], tavily: recorded["ch-tavily"].result.body.results[0].raw_content, exa: recorded["ch-exa"].result.body.results[0].text };
  for (const [name, text] of Object.entries(given)) assert.equal(first(shape(ROWS[name]!.text)), first(shape(text)), name);
  // The whole pages hold their top and their footer.
  for (const pages of [ROWS, NONE]) for (const word of ["We use some essential cookies", "Skip to main content", "Sign in / Register", "Tell us what you think of this service", "Is there anything wrong with this page?", "Support links", "Accessibility statement", "© Crown copyright"]) assert.ok(pages["firecrawl, the whole page"]!.text.includes(word), word);
  assert.match(ROWS["firecrawl, the whole page"]!.text, /32 matches found/);
});

test("RP2 UK Companies House, found: 20 rows, the company of this name, and the line with a second part", () => {
  for (const [shape, { body }] of Object.entries(ROWS)) for (const title of [undefined, ""]) {
    const facts = readUk(body, "Woolworths", title);
    assert.equal(facts.read, 20, shape);
    assert.deepEqual(facts.companies.map((c) => [c.name, c.number, c.state, c.on, c.active]), [["WOOLWORTHS LIMITED", "06732228", "incorporated", "24 October 2008", true]], shape);
    assert.deepEqual(readUk(body, "104206", title).companies.map(({ url: _, ...c }) => c), [{ name: "104206 LIMITED", number: "00104206", state: "incorporated", on: "23 July 1909", also: "Liquidation", active: true }], shape);
    assert.deepEqual(readUk(body, "WW Realisation 1", title).companies.map((c) => [c.number, c.state, c.on, c.active]), [["NF000183", "First UK establishment opened", "20 February 1934", true]], shape);
  }
  assert.deepEqual(saidUk(ROWS.tavily!.body, "104206"), ["104206 LIMITED, company 00104206, registered 23 July 1909, Liquidation", "We read the first 20 results. Source: UK Companies House."]);
  assert.equal(saidUk(ROWS.tavily!.body, "Woolworths")[0], "WOOLWORTHS LIMITED, company 06732228, registered 24 October 2008");
});
test("RP3 UK Companies House, ended: dissolved is said as dissolved, and a second part ends a company only when it is such a state", () => {
  for (const [shape, { body }] of Object.entries(ROWS)) assert.deepEqual(readUk(body, "Woolworths Media").companies.map((c) => [c.name, c.state, c.on, c.active]), [["WOOLWORTHS MEDIA LIMITED", "dissolved", "23 April 2019", false]], shape);
  assert.equal(saidUk(ROWS.exa!.body, "Woolworths Media")[0], "WOOLWORTHS MEDIA LIMITED, company 06804456, dissolved 23 April 2019");
  const other = (line: string): Body => (url, title) => ({ success: true, data: { markdown: ROWS["firecrawl, the whole page"]!.text.replace("Incorporated on 23 July 1909 - Liquidation", line), metadata: { statusCode: 200, title, url } } });
  for (const [line, active, said] of [
    ["Incorporated on 23 July 1909 - In Administration", true, "registered 23 July 1909, In Administration"], ["Incorporated on 23 July 1909 - Something new - Receivership on 2 May 2020", true, "registered 23 July 1909, Something new, Receivership on 2 May 2020"],
    ["Incorporated on 23 July 1909 - Dissolved on 3 March 2020", false, "dissolved 3 March 2020, Incorporated on 23 July 1909"], ["Registered on 23 July 1909 - Converted / Closed", false, "converted / closed, Registered on 23 July 1909"], ["Closed - Removed", false, "closed, Removed"],
  ] as const) {
    assert.equal(readUk(other(line), "104206").companies[0]!.active, active, line);
    assert.equal(saidUk(other(line), "104206")[0], `104206 LIMITED, company 00104206, ${said}`);
  }
  // A part that is no wording at all is not understood, so nothing is said of the company.
  for (const line of ["Incorporated on 23 July 1909 - 17", "Incorporated on 23 July 1909 -", "- Liquidation"]) assert.throws(() => readUk(other(line), "104206"), unread, line);
});
test("RP4 UK Companies House, none: its own page says so, in every shape; and 20 rows without the name are no such page", () => {
  for (const [shape, { text, body }] of Object.entries(NONE)) {
    assert.match(text, /^### No results found$|- ### No results found|### No results found/m);
    assert.deepEqual(readUk(body, "Zuvaqenix"), { read: 0, companies: [] }, shape);
    assert.deepEqual(saidUk(body, "Zuvaqenix"), ["The register's search gave no results for this name.", "Source: UK Companies House."], shape);
    // Without the title the heading of the results tells which page it is. The results alone have none.
    if (shape === "firecrawl, the results alone") assert.throws(() => readUk(body, "Zuvaqenix", ""), unread);
    else assert.equal(readUk(body, "Zuvaqenix", "").read, 0, shape);
  }
  for (const { body } of Object.values(ROWS)) assert.deepEqual([readUk(body, "Zuvaqenix").read, readUk(body, "Zuvaqenix").companies], [20, []]);
});

const asPages = (text: string, url: string): object[] => [{ success: true, data: { markdown: text, metadata: { statusCode: 200, url } } }, { results: [{ url, raw_content: text }] }, { results: [{ url, text }] }];
test("RP5 GLEIF, found, none and ended: from its own service and as a page", () => {
  for (const [file, typed, want] of [["gleif-found", "Spotify AB", [["Spotify AB", "5493004INDUJX1TDHI57", "SE", true]]], ["gleif-none", "Zuvaqenix", []], ["gleif-ended", "Yalmaz Service", [["Yalmaz Service", "724500ZSHWXD541S8Z55", "NL", false]]]] as const) {
    const name = parseName(typed);
    const url = leiUrl(name.display);
    for (const facts of [legalRegister.read(real(file), name, way), ...asPages(JSON.stringify(real(file)), url).map((body) => leiPage.read(body, { name, url }, way))]) {
      assert.deepEqual(facts.entities.map((e) => [e.name, e.lei, e.country, e.active]), want, file);
      assert.deepEqual([facts.total, facts.read], [want.length, want.length]);
    }
  }
});

const ASKED = { domain: "ghostty.com", url: registryUrl("ghostty.com") };
const readCom = (body: unknown) => comRegistry.read(body, ASKED, way);
/** What a service that tells the status of a page would say of the real none: 404, and nothing in it. */
const empty404 = (metadata: object = {}, more: object = {}, markdown: string | null = real("com-none")) => ({ success: true, data: { markdown, metadata: { statusCode: 404, url: ASKED.url, contentType: "application/rdap+json", ...metadata } }, ...more });
test("RP6 the .com registry, found and none: its none is a 404 with an empty body, and only when the status is reported for this very address", () => {
  for (const body of asPages(JSON.stringify(real("com-found")), ASKED.url)) assert.deepEqual(readCom(body), { since: "2019-08-14", registrar: "Atom.com Domains LLC" });
  assert.equal(real("com-none"), "");
  for (const body of [empty404(), empty404({ title: "" }), empty404({}, {}, null), empty404({}, {}, "\n"), empty404({ error: "Not Found" }), empty404({ title: "404 Not Found" })]) assert.deepEqual(readCom(body), { none: true }, JSON.stringify(body));
  for (const body of [
    ...asPages("", ASKED.url), empty404({ url: registryUrl("other.com") }), empty404({ url: "https://rdap.verisign.com/" }), empty404({ url: null }), empty404({ statusCode: 200 }), empty404({ statusCode: 403 }), empty404({ statusCode: 500 }), empty404({ statusCode: "404" }),
    empty404({ title: "Access denied" }), empty404({ error: "the page took too long" }), empty404({}, { success: false }), empty404({}, { error: "blocked" }), empty404({}, {}, "404 Not Found"), empty404({}, {}, "busy"),
    // What tavily and exa may say of a page without text. They report no status of the page that we know of.
    { results: [], failed_results: [{ url: ASKED.url, error: "Failed to fetch url" }] }, { results: [], statuses: [{ id: ASKED.url, status: "error" }] },
  ]) assert.throws(() => readCom(body), unread, JSON.stringify(body));
});

test("RP7 the registrar, recorded: linear.com cannot be registered and zuvaqen.com can; it has no word for ended", () => {
  const recorded = JSON.parse(readFileSync(new URL("fixtures/answers.json", import.meta.url), "utf8"));
  const read = (name: string) => domainPrices.read(recorded[name].domains.result.body, [`${name}.com`], way).map(({ url: _, ...d }) => d);
  assert.deepEqual(read("linear"), [{ domain: "linear.com", state: "held" }]);
  assert.deepEqual(read("zuvaqen"), [{ domain: "zuvaqen.com", state: "free", price: 11.9, renewal: 11.9, years: 1, premium: false }]);
});

interface Given { uk: Body; gleif?: Parameters<typeof real>[0]; registrar?: "held" | "fails"; /** How long the UK register takes, in ms. */ ms?: number }
/** A server with the real answers of the second sources, as firecrawl, the first service, would hand them over. */
async function world({ uk, gleif = "gleif-none", registrar, ms = 0 }: Given) {
  const target = (s: Sent): string => s.body?.url ?? "";
  const w = await invented({
    limits: { daily: 1000, event: 1000, visitor: 1000 },
    search: (script) => (script.includes('["load one page by url","open a web page by its address and return its text"]') ? registerSearch : undefined),
    override: async (s) => {
      if (target(s).includes("company-information.service.gov.uk")) return (await pause(ms), reply(200, uk(target(s))));
      if (s.route_id.startsWith("gleif:")) return reply(200, real(gleif));
      if (target(s).startsWith("https://rdap.verisign.com/")) return reply(200, empty404({ url: target(s) }));
      if (registrar && s.route_id.startsWith("vercel:")) return registrar === "fails" ? reply(500, null) : reply(200, { results: s.body.domains.map((domain: string) => ({ domain, available: false })) });
      return undefined;
    },
  });
  open.push(w);
  return { ...w, ukCalls: () => w.sent.filter((s) => target(s).includes("company-information.service.gov.uk")).map((s) => s.route_id) };
}
async function check(name: string, given: Given): Promise<FullAnswer> {
  const w = await world(given);
  return (await (await fetch(`${w.base}/api/check?name=${encodeURIComponent(name)}`, { headers: { "x-visitor": "203.0.113.9" } })).json()) as FullAnswer;
}
test("RP8 a whole check of a free name on the real pages: both registers were read and have none", async () => {
  for (const [shape, { body }] of Object.entries(NONE)) {
    const answer = await check("Zuvaqen", { uk: body });
    assert.match(JSON.stringify(answer.followUps.uk), /The register's search gave no results for this name\./, shape);
    assert.deepEqual([answer.verdict.advice, answer.verdict.restsOn, answer.sources!.legal.map((s) => s.state)], ["Take it", 6, ["answered", "answered"]], shape);
    assert.doesNotMatch(JSON.stringify([answer.verdict, answer.followUps.uk]), /was not read|could not be/, shape);
  }
});
test("RP9 whole checks on the real pages: a company in liquidation is a holder, a dissolved one is not, and the registry's none never makes the .com free", async () => {
  const uk = ROWS["firecrawl, the whole page"]!.body;
  const wound = await check("104206", { uk });
  assert.match(JSON.stringify(wound.verdict.cells.legal), /104206 LIMITED is a registered company in the UK, number 00104206/);
  assert.notEqual(wound.verdict.advice, "Take it");
  const gone = await check("Woolworths Media", { uk });
  assert.match(JSON.stringify(gone.verdict.cells.legal), /no longer registered: dissolved 23 April 2019/);
  for (const registrar of ["held", "fails"] as const) {
    const answer = await check("Zuvaqen", { uk: NONE.tavily!.body, registrar });
    const { registry } = answer.followUps;
    assert.ok(registry?.state === "answered" && registry.none, registrar);
    assert.match(registry.said, registrar === "held" ? /The two differ: .+ We do not call it free\./ : /has no entry for zuvaqen\.com, .+ That does not prove that it can be registered\./);
    assert.notEqual(answer.verdict.advice, "Take it");
    assert.doesNotMatch(JSON.stringify(answer.verdict), /zuvaqen\.com (?:can be registered|is free)/);
  }
});
test("RP10 UK Companies House, none, as firecrawl really gave it: read as none, told as none, and our own step writes that page just so", async () => {
  const given = real("uk-none-firecrawl");
  assert.deepEqual(readUk(() => given, "Zuvaqenix"), { read: 0, companies: [] });
  assert.deepEqual(saidUk(() => given, "Zuvaqenix"), ["The register's search gave no results for this name.", "Source: UK Companies House."]);
  // It is the answer about that name and no other.
  assert.throws(() => readUk(() => given, "Zuvaqen"), unread);
  assert.equal(NONE["firecrawl, the main part"]!.text, given.data.markdown);
  const answer = await check("Zuvaqenix", { uk: () => given });
  assert.match(JSON.stringify(answer.followUps.uk), /The register's search gave no results for this name\./);
  assert.deepEqual([answer.verdict.cells.legal.word, answer.sources!.legal.map((s) => s.state)], ["No holder found", ["answered", "answered"]]);
});

// ---- a real page with results, as firecrawl gave it ---------------------------------

const cascadia: Body = () => real("uk-found-firecrawl");
test("RP11 UK Companies House, found, as firecrawl really gave it: the living company and the four dissolved ones of exactly this name, each told as what it is", () => {
  const facts = readUk(cascadia, "Cascadia");
  assert.deepEqual([facts.read, facts.companies.map((c) => [c.name, c.number, c.state, c.on, c.active])], [20, [
    ["CASCADIA LTD", "16246761", "incorporated", "12 February 2025", true], ["CASCADIA LIMITED", "13198775", "dissolved", "29 October 2024", false], ["CASCADIA LIMITED", "10879928", "dissolved", "22 September 2020", false],
    ["CASCADIA LTD", "08688108", "dissolved", "28 April 2015", false], ["CASCADIA LIMITED", "05907771", "dissolved", "30 April 2013", false],
  ]]);
  assert.deepEqual(saidUk(cascadia, "Cascadia"), ["CASCADIA LTD, company 16246761, registered 12 February 2025", "CASCADIA LIMITED, company 13198775, dissolved 29 October 2024", "CASCADIA LIMITED, company 10879928, dissolved 22 September 2020", "and 2 more", "We read the first 20 results. Source: UK Companies House."]);
  // A close name is told only of a company that lives.
  assert.deepEqual(facts.close?.map((c) => c.name), ["CASCADIAN LIMITED"]);
});
test("RP12 on the same page a previous name and a longer name are not this name", () => {
  const text = real("uk-found-firecrawl").data.markdown as string;
  assert.match(text, /NEWBOLD VERDON [^\n]+\/company\/05201951 "View company"\)\s+Matching previous names:\s+CASCADIA LIMITED\s+05201951 - Incorporated on 10 August 2004/);
  assert.match(text, /\[CASCADIA AUTHOR SERVICES LIMITED\]/);
  const told = JSON.stringify([readUk(cascadia, "Cascadia"), saidUk(cascadia, "Cascadia")]);
  assert.doesNotMatch(told, /05201951|NEWBOLD|14394443|AUTHOR/);
  // Under its own name the longer one is found, and under a name that it had before it is not.
  const asked = (typed: string): string[] => readUk((url) => { const given = real("uk-found-firecrawl"); given.data.metadata.url = url; return given; }, typed).companies.map((c) => `${c.number} ${c.active}`);
  assert.deepEqual([asked("Cascadia Author Services"), asked("Cascadia UK"), asked("Cascadia Group")], [["14394443 true"], [], []]);
});
test("RP13 from start to finish in a browser, with this answer after 7 s: the register is read with one paid call, and the verdict is that of a quick answer", { skip: found ? false : "no Chromium is installed here" }, async () => {
  const quick = await check("Cascadia", { uk: cascadia });
  assert.deepEqual([quick.verdict.advice, quick.verdict.reason], ["Look closer", "CASCADIA LTD is a registered company in the UK, number 16246761."]);
  const w = await world({ uk: cascadia, ms: 7000 });
  const tab = await browser();
  const text = (what: string) => tab.js(`document.querySelector(${JSON.stringify(what)})?.innerText ?? ""`) as Promise<string>;
  try {
    const began = performance.now();
    await tab.open(`${w.base}/?name=Cascadia`, 375);
    const legal = `[data-check="legal"]`;
    while (!(await tab.js(`(document.getElementById("basic-fold").open = true, /UK Companies House, read by/.test(document.querySelector('${legal}')?.innerText ?? ""))`))) {
      assert.ok(performance.now() - began < 20_000, `never read: ${await text("main")}`);
      await pause(50);
    }
    assert.ok(performance.now() - began >= 7000);
    assert.deepEqual(w.ukCalls(), ["firecrawl:post:/scrape"]);
    const tile = (await text(legal)).replace(/\s+/g, " ");
    assert.ok(tile.includes(`UK companies ${saidUk(cascadia, "Cascadia").join(" ")}`), tile);
    const page = await text("main");
    assert.ok(page.includes(quick.verdict.line), page.slice(0, 1500));
    assert.match(page, /UK Companies House has a company with exactly this name\. This changed the advice from “No exact page found” to “Look closer”\./);
    assert.doesNotMatch(page, /was not read|NEWBOLD|AUTHOR SERVICES/);
  } finally {
    await tab.close();
  }
  const late = await (await world({ uk: cascadia, ms: 7000 })).check("name=Cascadia");
  const uk = late.lines.flatMap((l) => (l.type === "uk" ? [l] : []))[0]!;
  assert.deepEqual([uk.verdict.advice, uk.verdict.line, uk.verdict.cells.legal], [quick.verdict.advice, quick.verdict.line, quick.verdict.cells.legal]);
});
test("RP14 on the same page a name typed with its legal ending finds its close name too, and the company that is the name is never told as close", async () => {
  const uk: Body = (url) => { const given = real("uk-found-firecrawl"); given.data.metadata.url = url; return given; };
  const wrong: string[] = [];
  await Promise.all(["Cascadia", ...["Ltd", "Limited", "LLC", "Inc", "GmbH", "PLC"].map((ending) => `Cascadia ${ending}`)].map(async (typed) => {
    const { close } = (await check(typed, { uk })).followUps;
    assert.ok(close?.state === "answered", typed);
    if (close.said.some((said) => said.startsWith("We saw no close name")) || !close.names.some((n) => n.name === "CASCADIAN LIMITED")) wrong.push(typed);
    assert.ok(close.names.every((n) => !/^cascadia(?: (?:ltd|limited))?$/i.test(n.name)), `${typed}: ${close.names.map((n) => n.name)}`);
  }));
  assert.deepEqual(wrong, []);
});
