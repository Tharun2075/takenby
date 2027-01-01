/** What the separate review of step 13 found: with any source failing the page is complete, a living company is never called gone, and what could not be read is never told as none. Recorded and invented answers only. Nothing is called. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import type { RanRow, SourceRead } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { needOf } from "../src/needs.ts";
import { domainPrices, legalRegister } from "../src/readers.ts";
import { comRegistry, leiPage, leiUrl, registryUrl, rowsOf, ukAsked, ukRegister, ukUrl } from "../src/register.ts";
import type { FullAnswer } from "../src/server.ts";
import { sourcesOf } from "../src/sources.ts";
import { browser, found, type Page, pause } from "./browser.ts";
import { registerSearch, reply, type Sent } from "./helpers.ts";
import { invented, type WorldOptions } from "./holders.ts";

const skip = found ? false : "no Chromium is installed here";
const NAME = "Zuvaqen";
const open: { close(): void }[] = [];
after(() => open.forEach((w) => w.close()));
const name = (typed: string) => parseName(typed);
const way = needOf("register").ways[0]!;
const target = (s: Sent): string => s.body?.url ?? s.body?.urls?.[0] ?? "";
const isUk = (s: Sent) => target(s).includes("company-information.service.gov.uk");
const isLei = (s: Sent) => target(s).startsWith("https://api.gleif.org/");
const page = (s: Sent, text: string) => reply(200, s.body.url ? { success: true, data: { markdown: text, metadata: { statusCode: 200, title: "", url: s.body.url } } } : { results: [{ url: target(s), title: "", raw_content: text }] });
const row = (company: string, number: string, state: string) => `### [${company}](/company/${number})\n\n${number} - ${state}\n\n1 Invented Street, Testtown, ZZ1 1ZZ\n\n`;
const OTHER = row("GHOST TYRES LTD", "14176881", "Incorporated on 16 June 2022");
const THIS = (state: string) => row("ZUVAQEN LIMITED", "01234567", state);
const LIMITS = { daily: 1000, event: 1000, visitor: 1000 };

interface Given { uk?: (s: Sent) => unknown; gleif?: (s: Sent) => unknown; lei?: (s: Sent) => unknown; override?: (s: Sent) => unknown }
/** No .com is held and nobody has the name, so only the registers can change the advice. */
async function world({ uk, gleif, lei, override }: Given = {}, options: WorldOptions = {}) {
  const w = await invented({
    limits: LIMITS, ...options,
    search: (script) => (script.includes('["load one page by url","open a web page by its address and return its text"]') ? registerSearch : undefined),
    override: async (s) => (await override?.(s)) ?? (isUk(s) ? (await uk?.(s)) ?? page(s, OTHER) : isLei(s) ? (await lei?.(s)) ?? reply(403, null) : s.route_id.startsWith("gleif:") ? await gleif?.(s) : undefined),
  });
  open.push(w);
  const json = async () => (await (await fetch(`${w.base}/api/check?name=${NAME}`, { headers: { "x-visitor": "203.0.113.9" } })).json()) as FullAnswer;
  return { ...w, json };
}
const fails = () => reply(500, null);
const readUk = (text: string, typed = NAME, title = "Company search results - Find and update company information - GOV.UK") =>
  ukRegister.read({ success: true, data: { markdown: text, metadata: { statusCode: 200, title, url: ukUrl(name(typed).display) } } }, { name: name(typed), url: ukUrl(name(typed).display) }, way);
const textOf = (said: (string | { text: string })[][]) => said.map((pieces) => pieces.map((p) => (typeof p === "string" ? p : p.text)).join(""));
const saidOf = (text: string, typed = NAME) => textOf(ukAsked(name(typed), readUk(text, typed), { service: "firecrawl", cached: false }).said);

// ---- 1 the page is whole ------------------------------------------------------

async function until(p: Page, what: string, rounds = 800): Promise<void> {
  for (let i = 0; i < rounds; i++) { if (await p.js(what)) return; await pause(25); }
  assert.fail(`never: ${what}; the page says: ${await p.js("document.querySelector('main').innerText.slice(0, 1500)")}`);
}
const text = (id: string) => `(document.getElementById("${id}").checkVisibility() ? document.getElementById("${id}").innerText : "")`;
const legalTile = `document.querySelector('[data-check="legal"]').textContent`;
/** All that is drawn after the tiles: what is not checked, the close names, the sources. */
const isWhole = `(() => { const seen = ${text("outcome")}; return ${text("close")} !== "" && !/we are looking|looking for/i.test(${text("close")}) && ${text("not-line")} !== "" && seen !== "" && ${legalTile}.includes("UK companies") && ${legalTile}.includes("Source: UK Companies House"); })()`;
const AWAY = `/The server could not be reached/.test(document.querySelector("main").innerText)`;

for (const [what, width, given] of [["an error", 1280, { gleif: fails, lei: fails }], ["an odd answer, as a page too", 375, { gleif: () => reply(200, { hello: 1 }), lei: (s: Sent) => page(s, "busy") }]] as [string, number, Given][])
  test(`V1 GLEIF gives ${what} and the answer of the UK register is saved: the page at ${width} px is whole after a reload, a second check, a kind button and sites by hand`, { skip }, async () => {
    const w = await world(given);
    const p = await browser();
    try {
      await p.open(`${w.base}/?name=${NAME}`, width);
      await until(p, isWhole);
      const first = await p.js(legalTile) as string;
      const asked = w.sent.filter(isUk).length;
      const again = async (label: string, act: string) => {
        await p.js(`document.querySelector("main").dataset.old = "1"; document.getElementById("close-said").textContent = "";`);
        await p.js(act);
        await until(p, `${AWAY} || ${isWhole}`);
        await until(p, `${AWAY} || ${isWhole}`);
        assert.equal(await p.js(AWAY), false, label);
        const now = await p.js(legalTile) as string;
        assert.match(now, /GLEIF/, label);
        assert.doesNotMatch(now, /We found no registered company/, label);
        assert.equal(await p.js("document.documentElement.scrollWidth <= innerWidth"), true);
      };
      await p.open(`${w.base}/?name=${NAME}`, width);
      await until(p, `${AWAY} || ${isWhole}`);
      assert.equal(await p.js(AWAY), false, "reload");
      assert.equal(w.sent.filter(isUk).length, asked, "the UK register was not asked anew");
      assert.ok(first.includes("UK companies"));
      await again("check again", `document.getElementById("form").requestSubmit()`);
      await again("kind button", `document.querySelector("#kinds button").click()`);
      await again("sites by hand", `(() => { document.getElementById("kind").value = ""; document.getElementById("places").value = "boardbarn.example"; document.getElementById("form").requestSubmit(); })()`);
      await until(p, `document.querySelector('[data-place="boardbarn.example"]') !== null`);
    } finally {
      await p.close();
    }
  });

/** The app with its stream changed on the way, so that a tile was drawn otherwise than the whole answer says. */
async function changed(query: string, change: (line: any) => any[], work: (p: Page) => Promise<void>, given: Given = {}): Promise<void> {
  const w = await world(given);
  const server = createServer(async (request, response) => {
    const from = await fetch(w.base + request.url, { headers: { accept: request.headers.accept ?? "*/*", "x-visitor": "203.0.113.7" } });
    const type = from.headers.get("content-type")!;
    const body = type.includes("ndjson") ? (await from.text()).split("\n").filter(Boolean).flatMap((l) => change(JSON.parse(l))).map((l) => `${JSON.stringify(l)}\n`).join("") : Buffer.from(await from.arrayBuffer());
    response.writeHead(from.status, { "content-type": type }).end(body);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const p = await browser();
  try {
    await p.open(`http://127.0.0.1:${(server.address() as AddressInfo).port}/${query}`, 1280);
    await work(p);
  } finally {
    await p.close();
    server.closeAllConnections();
    server.close();
  }
}
const FAILED = { state: "failed", why: "the service had an error (500)", service: "x", ms: 1 };
const LONGER = { domain: "getzuvaqen.com", state: "free", price: 12, renewal: 12, years: 1, premium: false, url: "https://www.whois.com/whois/getzuvaqen.com" };
for (const id of ["domains", "legal", "encyclopedia", "companies", "code", "web"]) test(`V1 the tile of ${id} was drawn as failed and the whole answer has it: nothing after it is missing`, { skip }, () =>
  changed(`?name=${NAME}&kind=board%20game`, (line) => {
    if (line.type === "check" && line.result.id === id) return [{ ...line, result: { ...FAILED, id } }];
    if (line.type !== "done") return [line];
    const { answer } = line;
    answer.followUps.variants = { state: "answered", tried: [LONGER.domain], free: [LONGER] };
    return [{ type: "sameKind", result: { state: "answered", title: "Zuvaqen (board game)", page: { title: "Zuvaqen (board game)", url: "https://en.wikipedia.org/wiki/Zuvaqen_(board_game)", description: "", says: false }, ledTo: null } }, line];
  }, async (p) => {
    await until(p, `${AWAY} || ${text("not-line")} !== "" && ${text("close")} !== ""`);
    assert.equal(await p.js(AWAY), false);
    assert.equal(await p.js(`document.getElementById("free") !== null && document.querySelector('[data-check="encyclopedia"]').textContent.includes("Zuvaqen (board game)")`), true);
  }));

// ---- 2 and the first rule: ended only when the source says so ------------------

const LIVING = ["First UK establishment opened on 1 April 2007", "Formed on 3 May 2011", "In Administration", "In administration on 2 March 2020", "Liquidation", "In liquidation", "Receivership", "In Receivership on 4 June 2019", "Receiver / Manager", "Open", "Opened on 1 April 2007", "Active", "Voluntary Arrangement", "Administration Order", "Insolvency Proceedings", "Incorporated on 1 May 2001", "Registered on 1 May 2001", "Something nobody has seen", "Not dissolved", "Struck-off (proposed)", "Closed cell company, registered"];
const ENDED = ["Dissolved on 15 January 2019", "Dissolved", "Converted / Closed on 2 May 2001", "Converted/Closed", "Closed", "Closed on 2 May 2001", "Removed on 2 May 2001"];
test("V2 UK register: only dissolved, converted or closed, closed and removed end a company; every other wording leaves it registered, and the page says it as the register writes it", () => {
  for (const state of LIVING) {
    const facts = readUk(THIS(state));
    assert.deepEqual(facts.companies.map((c) => c.active), [true], state);
    const [said] = saidOf(THIS(state));
    assert.equal(said, `ZUVAQEN LIMITED, company 01234567, ${/^(Incorporated|Registered)/.test(state) ? "registered 1 May 2001" : state}`);
  }
  for (const state of ENDED) {
    assert.deepEqual(readUk(THIS(state)).companies.map((c) => c.active), [false], state);
    assert.match(saidOf(THIS(state))[0]!, /^ZUVAQEN LIMITED, company 01234567, (?:dissolved|converted ?\/ ?closed|closed|removed)/);
  }
  // A close name that is in administration still uses its name.
  assert.deepEqual(readUk(row("ZUVAQENN LTD", "01234567", "In Administration")).close?.map((c) => c.name), readUk(row("ZUVAQENN LTD", "01234567", "Incorporated on 1 May 2001")).close?.map((c) => c.name));
  // A row without any state is not understood, so it ends nothing.
  for (const line of ["01234567", "01234567 - ", "01234567 - on 2 May 2001 2002"]) assert.throws(() => readUk(`### [ZUVAQEN LIMITED](/company/01234567)\n\n${line}\n\n`), { kind: "unreadable" }, line);
});
test("V2 a living UK company with any wording changes the advice, and is never called no longer registered", async () => {
  for (const state of ["First UK establishment opened on 1 April 2007", "Formed on 3 May 2011", "In Administration", "Liquidation", "Receivership", "Open", "Something nobody has seen"]) {
    const answer = await (await world({ uk: (s) => page(s, THIS(state)) })).json();
    assert.deepEqual([answer.verdict.advice, answer.verdict.cells.legal.state], ["Look closer", "clash"], state);
    assert.doesNotMatch(JSON.stringify(answer.verdict), /no longer registered|Nobody with exactly this name/, state);
    assert.ok(JSON.stringify(answer.followUps.uk).includes(state), state);
  }
  const gone = await (await world({ uk: (s) => page(s, THIS("Dissolved on 15 January 2019")) })).json();
  assert.match(JSON.stringify(gone.verdict.cells.legal), /no longer registered: dissolved 15 January 2019/);
  assert.equal(gone.verdict.advice, "Take it");
});

const firm = (status: unknown, company = "ZUVAQEN AB") => ({ id: "00000000000000000A11", attributes: { entity: { legalName: { name: company }, ...(status === undefined ? {} : { status }), legalAddress: { country: "SE" } } } });
const gleifSays = (...rows: unknown[]) => ({ meta: { pagination: { total: rows.length } }, data: rows });
const asPage = (body: unknown) => ({ success: true, data: { markdown: typeof body === "string" ? body : JSON.stringify(body), metadata: { statusCode: 200, title: "", url: leiUrl(NAME) } } });
/** The service of GLEIF itself, and its answer as a page. */
const LEI_READERS = [(body: unknown) => legalRegister.read(body, name(NAME), way), (body: unknown) => leiPage.read(asPage(body), { name: name(NAME), url: leiUrl(NAME) }, way)];
test("V2 GLEIF: only INACTIVE ends a company; any other, unknown or missing status leaves it registered", async () => {
  for (const read of LEI_READERS) {
    for (const status of ["ACTIVE", "active", "NULL", "PENDING", "LIQUIDATION", "SOMETHING_NEW", "", null, undefined]) assert.deepEqual(read(gleifSays(firm(status))).entities.map((e) => e.active), [true], String(status));
    assert.deepEqual(read(gleifSays(firm("INACTIVE"))).entities.map((e) => e.active), [false]);
  }
  for (const [status, advice] of [["SOMETHING_NEW", "Look closer"], [undefined, "Look closer"], ["ACTIVE", "Look closer"]] as const) {
    const answer = await (await world({ gleif: () => reply(200, gleifSays(firm(status))) })).json();
    assert.equal(answer.verdict.advice, advice, String(status));
    assert.doesNotMatch(JSON.stringify(answer.verdict), /no longer an active one|Nobody with exactly this name/, String(status));
  }
});

// ---- 3 and the second rule: none only when the source itself says so -----------

const HEAD = "# Search results\n\n## Company results\n\n";
test("V3 UK register: an error, maintenance or robot check, and a page cut inside a row, could not be read; only its own line that there are none is none", () => {
  for (const text of [
    "Sorry, no results could be loaded because of an error", "No results could be loaded", "No results are shown while we carry out maintenance", "Our service is under maintenance. There are no results at this time.",
    "Please check that you are a human. No results until then.", "There is no result because the search is unavailable", "No results found because of an error", "No results found\n\nSorry, there is a problem with the service because of an error",
    "No results for zuvaqen could be loaded", "No companies found in time", "Checking that you are not a robot\n\nNo results found", "", "Loading", "## Support links",
  ]) assert.throws(() => readUk(HEAD + text), { kind: "unreadable" }, text);
  // Without the page's own title or heading the same words may be anybody's.
  assert.throws(() => readUk("No results found", NAME, "Access denied"), { kind: "unreadable" });
  for (const text of ["No results found", "No results found.", "## No results found", "No results", "There are no results", "There are no matching results", "There are no matching results for your search.", "No companies found", "No companies were found.", "No results for zuvaqen", "No results found for “Zuvaqen”.", "Your search returned no results."])
    assert.deepEqual(readUk(HEAD + text), { read: 0, companies: [] }, text);
  // Not understood, which is safe.
  for (const text of ["0 results", "Your search did not match any companies", "Nothing found"]) assert.throws(() => readUk(HEAD + text), { kind: "unreadable" }, text);
});
test("V3 UK register: cut at any place inside the last row, in each shape, the page is never told as none", () => {
  const rows = { linked: `${row("GHOST TYRES LTD", "14176881", "Incorporated on 16 June 2022")}### [ZUVAQEN LTD](/company/01234567 "View company")\n\n01234567 - Incorporated on 1 May 2001`,
    listed: `- ### [GHOST TYRES LTD](/company/14176881)\n\n\n14176881 - Incorporated on 16 June 2022\n\n1 Invented Street\n\n- ### [ZUVAQEN LTD](/company/01234567)\n\n\n01234567 - Incorporated on 1 May 2001`,
    plain: `# Search results \n\n- ### GHOST TYRES LTD \n\n 14176881 - Incorporated on 16 June 2022 \n\n1 Invented Street\n\n- ### ZUVAQEN LTD \n\n 01234567 - Incorporated on 1 May 2001` };
  for (const [shape, whole] of Object.entries(rows)) {
    assert.deepEqual([readUk(whole).read, readUk(whole).companies.length], [2, 1], shape);
    for (let end = whole.lastIndexOf("###") + 1; end < whole.length; end++) {
      let facts;
      try { facts = readUk(whole.slice(0, end)); } catch (error) { assert.equal((error as { kind?: string }).kind, "unreadable"); continue; }
      assert.deepEqual(facts.companies.map((c) => c.active), [true], `${shape} cut to: ${whole.slice(0, end).slice(-40)}`);
    }
  }
  // What was already read before the cut is not lost.
  assert.deepEqual(readUk(`${THIS("Incorporated on 1 May 2001")}### [GHOST TY`).companies.map((c) => c.name), ["ZUVAQEN LIMITED"]);
  // An ended one is no proof that none goes on behind the cut.
  assert.throws(() => readUk(`${THIS("Dissolved on 1 May 2001")}### [ZUVA`), { kind: "unreadable" });
});
test("V3 with GLEIF down too, no failed or cut UK page leads to Take it or to a word of none", async () => {
  for (const text of [`${HEAD}Sorry, no results could be loaded because of an error`, `${HEAD}Checking that you are not a robot. No results yet.`, `${OTHER}### [ZUVAQEN LTD](/comp`]) {
    const answer = await (await world({ gleif: fails, lei: fails, uk: (s) => page(s, text) })).json();
    assert.equal(answer.followUps.uk?.state, "failed", text);
    assert.equal(answer.checks.legal.state, "failed");
    assert.notEqual(answer.verdict.advice, "Take it");
    assert.doesNotMatch(JSON.stringify([answer.followUps.uk, answer.verdict.cells.legal]), /gave no results|No company with exactly/i);
  }
});
test("V3 GLEIF: only its own whole and empty list is none; anything else could not be checked", async () => {
  for (const read of LEI_READERS) {
    assert.deepEqual(read(gleifSays()), { entities: [], total: 0, read: 0 });
    for (const body of [{ ...gleifSays(), errors: [{ status: "503", title: "Service unavailable" }] }, { data: [] }, { meta: {}, data: [] }, { meta: { pagination: { total: 0 } } }, { meta: { pagination: { total: 0 } }, data: null }, { meta: { pagination: { total: -1 } }, data: [] },
      { meta: { pagination: { total: "0" } }, data: [] }, { errors: [] }, {}, [], gleifSays({ id: "x" })]) assert.throws(() => read(body), { kind: "unreadable" }, JSON.stringify(body));
  }
  for (const text of ["No results", "Under maintenance", JSON.stringify(gleifSays(firm("ACTIVE"))).slice(0, 120), ""]) assert.throws(() => LEI_READERS[1]!(text), { kind: "unreadable" }, text);
  // It names a company that it did not send: then the list is not whole, and not none.
  const short = await (await world({ gleif: () => reply(200, { meta: { pagination: { total: 3 } }, data: [] }) })).json();
  assert.notEqual(short.verdict.advice, "Take it");
  const odd = await (await world({ gleif: () => reply(200, { ...gleifSays(), errors: [{ status: "503" }] }), uk: fails })).json();
  assert.equal(odd.checks.legal.state, "failed");
  assert.notEqual(odd.verdict.advice, "Take it");
});

test("V3 domains: free only when the registrar plainly says so for this domain with its price; any other answer says nothing", async () => {
  const offer = { available: true, price: 12, renewalPrice: 12, years: 1, premium: false };
  const read = (results: unknown) => domainPrices.read({ results }, ["zuvaqen.com", "zuvaqen.io"], way).map((d) => d.state);
  assert.deepEqual(read([{ domain: "zuvaqen.com", ...offer }, { domain: "zuvaqen.io", available: false }]), ["free", "held"]);
  assert.deepEqual(read([]), ["unknown", "unknown"]);
  assert.deepEqual(read([{ domain: "zuvaqen.co", ...offer }]), ["unknown", "unknown"]);
  // It says two things at once, or an error beside it.
  assert.deepEqual(read([{ domain: "zuvaqen.com", ...offer }, { domain: "zuvaqen.com", available: false }]), ["unknown", "unknown"]);
  assert.deepEqual(read([{ domain: "zuvaqen.com", ...offer, error: "the registry did not answer" }, { domain: "zuvaqen.io", available: false, error: "timeout" }]), ["unknown", "unknown"]);
  for (const odd of [{ available: null }, { available: "true" }, { available: "unknown" }, { status: "error" }, { available: true }, { ...offer, price: null }, {}]) assert.throws(() => read([{ domain: "zuvaqen.com", ...odd }]), { kind: "unreadable" }, JSON.stringify(odd));
  for (const body of [{}, { error: "busy" }, { results: null }, "No results", { results: [], error: "busy" }]) assert.throws(() => domainPrices.read(body, ["zuvaqen.com"], way), { kind: "unreadable" }, JSON.stringify(body));
  for (const results of [[], [{ domain: "zuvaqen.com", available: "maybe" }]]) {
    const answer = await (await world({ override: (s) => (s.route_id.startsWith("vercel:") ? reply(200, { results }) : undefined) })).json();
    assert.notEqual(answer.verdict.advice, "Take it");
    assert.doesNotMatch(JSON.stringify(answer.verdict.lines), /can be registered/);
  }
});
test("V3 the .com registry: no entry only from its own answer that says so, and a state that we do not know never ends a registration", () => {
  const url = registryUrl("zuvaqen.com");
  const read = (body: unknown, statusCode = 200) => comRegistry.read({ success: true, data: { markdown: typeof body === "string" ? body : JSON.stringify(body), metadata: { statusCode, title: "", url } } }, { domain: "zuvaqen.com", url }, way);
  const entry = { ldhName: "ZUVAQEN.COM", events: [{ eventAction: "registration", eventDate: "2001-05-01T00:00:00Z" }] };
  const none = { rdapConformance: ["rdap_level_0"], errorCode: 404, title: "Not Found" };
  assert.deepEqual(read(none), { none: true });
  for (const status of [["pending delete"], ["redemption period"], ["inactive"], ["something new"], [], undefined]) assert.deepEqual(read({ ...entry, status }), { since: "2001-05-01", registrar: "" }, String(status));
  for (const body of [{ errorCode: 404 }, { errorCode: 404, message: "page not found" }, { ...none, errorCode: 503 }, { ...none, ...entry }, { ...entry, ldhName: "OTHER.COM" }, { ldhName: "ZUVAQEN.COM", events: [] }, {}, "No match for ZUVAQEN.COM", "404 Not Found", "busy", JSON.stringify(entry).slice(0, 60)])
    assert.throws(() => read(body), { kind: "unreadable" }, JSON.stringify(body));
  assert.throws(() => read(none, 503), { kind: "unreadable" });
});

// ---- the real page of a name that no company has ---------------------------------

/** The real page of 1 January 2027 for a made-up word, with its top and its footer, in the markdown that each service makes of this site. */
const TITLE = "Company search results - Find and update company information - GOV.UK";
const NONE = ["No results found", "There are no results that match your search. Try searching again using different search criteria."] as const;
const COOKIES = "## Cookies on Companies House services\n\nWe use some essential cookies to make our services work.\n\nWe'd also like to use analytics cookies so we can understand how you use our services and to make improvements.\n\nAccept analytics cookies\nReject analytics cookies\n[View cookies](/help/cookies)\n\nYou've accepted analytics cookies. You can [change your cookie settings](/help/cookies) at any time.\n\nHide this message\n\nYou've rejected analytics cookies. You can [change your cookie settings](/help/cookies) at any time.\n\nHide this message\n\n## Cookies on Companies House services\n\nWe use cookies to make our services work and collect analytics information. To accept or reject analytics cookies, turn on JavaScript in your browser settings and reload this page.\n\n";
const TOP = "[Skip to main content](#content)\n\n[GOV.UK](https://www.gov.uk/)\n\n[Find and update company information](/ \"Go to the Companies House homepage\")\n\n[Companies House does not check the accuracy of the information filed(link opens a new window)](https://www.gov.uk/guidance/searching-the-companies-house-register)\n\n[Sign in / Register](/signin)\n\n- [Sign in / Register](/signin)\n\nSearch\n\nPlease press ENTER to search\n\n[Advanced company searchLink opens in new window](/advanced-search)\n\n";
const TABS = "- [Search for companies or officers All](/search?q=zuvaqen)\n- [Search for Companies](#) selected\n- [Search for Officers](/search/officers?q=zuvaqen)\n- [Search for disqualified officersDisqualifications](/search/disqualified-officers?q=zuvaqen)\n\n";
const FOOT = "[Tell us what you think of this service(link opens a new window)](https://www.smartsurvey.co.uk/s/getcompanyinformation/) Is there anything wrong with this page?(link opens a new window)\n\n## Support links\n\n- [Policies Link opens in new tab](https://www.gov.uk/guidance/search-the-companies-house-register)\n- [Cookies](/help/cookies)\n- [Contact us Link opens in new tab](https://www.gov.uk/find-contact-details-companies-house)\n- [Accessibility statement](/help/accessibility-statement)\n- [Developers Link opens in new tab](https://developer.companieshouse.gov.uk/)\n\nBuilt by [Companies House](https://www.gov.uk/government/organisations/companies-house)\n\n[© Crown copyright](https://www.nationalarchives.gov.uk/)\n\n![](https://livechgci.matomo.cloud/piwik.php?idsite=2)";
/** `middle` is what stands under "Company results". */
const SHAPES: Record<string, (middle: string) => string> = {
  "firecrawl, the main part": (middle) => middle,
  "firecrawl, with headings": (middle) => `# Search results\n\n${TABS}## Company results\n\n${middle}`,
  "firecrawl, the whole page": (middle) => `${COOKIES}${TOP}# Search results\n\n${TABS}## Company results\n\n${middle}\n\n${FOOT}`,
  tavily: (middle) => `${COOKIES}Please press ENTER to search\n\n# Search results\n\n## Company results\n\n${middle}\n\n## Support links\n\n![](https://livechgci.matomo.cloud/piwik.php?idsite=2)\n\n![](https://livechgci.matomo.cloud/piwik.php?idsite=2)`,
  exa: (middle) => `${TITLE}\n\n# Search results \n\n## Company results\n\n${middle}\n\n© Crown copyright`,
  "with an empty item at the end": (middle) => `# Search results\n\n## Company results\n\n${middle}\n\n${FOOT}\n\n- `,
};
const NO_ROWS = `### ${NONE[0]}\n\n${NONE[1]}`;
const unread = { kind: "unreadable" };

test("V8 the real page of a name that no company has is read as none, in every shape, with and without its title", () => {
  for (const [shape, whole] of Object.entries(SHAPES)) for (const title of [TITLE, ""]) {
    if (title === "" && shape === "firecrawl, the main part") continue; // then nothing says which page it is
    assert.deepEqual(readUk(whole(NO_ROWS), NAME, title), { read: 0, companies: [] }, `${shape}, title "${title}"`);
  }
  assert.throws(() => readUk(NO_ROWS, NAME, ""), unread);
  assert.throws(() => readUk(NO_ROWS, NAME, "Access denied"), unread);
  assert.deepEqual(saidOf(SHAPES.tavily!(NO_ROWS)), ["The register's search gave no results for this name.", "Source: UK Companies House."]);
  // Other marks, and the next wordings of the same page.
  for (const middle of [NONE.join("\n\n"), NONE[1], `## ${NO_ROWS.slice(4)}`, `#### ${NO_ROWS.slice(4)}`, `### **${NONE[0]}**\n\n${NONE[1]}`, `**${NONE[0]}**\n\n${NONE[1]}`, `### ${NONE[0]} \n${NONE[1]}`, `### ${NONE[0]}.`, "### No company results found", "### No matching results found", "### No companies found",
    "### No results found for “Zuvaqen”", "There are no companies that match your search.", "There are no results matching your search. Try searching again."]) assert.deepEqual(readUk(SHAPES.tavily!(middle)), { read: 0, companies: [] }, middle);
});
test("V8 the same page cut before it says so, with an error, or beside a company row, could not be read", () => {
  for (const [shape, whole] of Object.entries(SHAPES)) {
    const text = whole(NO_ROWS);
    const said = text.indexOf("No results found") + "No results found".length;
    for (let end = 0; end < said; end++) assert.throws(() => readUk(text.slice(0, end)), unread, `${shape} cut to: ${text.slice(0, end).slice(-30)}`);
    // Cut behind it the page is none or not read, and never anything else.
    for (let end = said; end < text.length; end++) try { assert.equal(readUk(text.slice(0, end)).read, 0); } catch (error) { assert.equal((error as { kind?: string }).kind, "unreadable", text.slice(0, end).slice(-30)); }
    assert.equal(readUk(text).read, 0, shape);
    for (const trouble of ["Sorry, some results could not be loaded because of an error.", "Checking that you are not a robot", "This service is temporarily unavailable"]) {
      assert.throws(() => readUk(whole(`${NO_ROWS}\n\n${trouble}`)), unread, `${shape}: ${trouble}`);
      assert.throws(() => readUk(whole(`${trouble}\n\n${NO_ROWS}`)), unread, `${shape}: ${trouble}`);
    }
    // It says two things at once.
    for (const middle of [`${NO_ROWS}\n\n${OTHER}`, `${OTHER}${NO_ROWS}`, `${NO_ROWS}\n\n### [GHOST TY`, `${NO_ROWS}\n\n### [GHOST LTD](/company/14176881)\n\nsomething new`, `${THIS("Dissolved on 1 May 2001")}${NO_ROWS}`]) assert.throws(() => readUk(whole(middle)), unread, `${shape}: ${middle.slice(0, 60)}`);
    // A company that stands there is a finding all the same.
    assert.equal(readUk(whole(`${THIS("Incorporated on 1 May 2001")}${NO_ROWS}`)).companies.length, 1);
  }
  for (const middle of ["### No results could be loaded", "### No results yet", "### No results found in time", `${NONE[0]} because of a fault`, "No results found. Please try again later.", "There are no results that match your search. Try again in a few minutes."]) assert.throws(() => readUk(SHAPES.tavily!(middle)), unread, middle);
});
test("V8 a company that is called No Results Found stays a company, with and without a link, and cut it is not read as none", () => {
  const on = "01234567 - Incorporated on 1 May 2001";
  for (const company of ["NO RESULTS FOUND LTD", "NO RESULTS FOUND", "No Results Found Ltd", "No Results Found"]) for (const heading of [`### [${company}](/company/01234567 "View company")`, `- ### [${company}](/company/01234567)`, `- ### ${company} `]) for (const whole of Object.values(SHAPES)) {
    assert.deepEqual(readUk(whole(`${heading}\n\n${on}`), "No Results Found").companies.map((c) => [c.name, c.active]), [[company, true]], heading);
    assert.deepEqual([readUk(whole(`${heading}\n\n${on}`)).read, readUk(whole(`${heading}\n\n${on}`)).companies.length], [1, 0], heading);
  }
  for (const heading of ["### [NO RESULTS FOUND](/company/01234567)", "- ### NO RESULTS FOUND", "### NO RESULTS FOUND"]) assert.throws(() => readUk(`# Search results\n\n${heading}`), unread, heading);
  // As the previous name of another one it says nothing of the page.
  assert.equal(readUk(`# Search results\n\n### [GHOST LTD](/company/14176881)\n\nMatching previous names:\n\nNO RESULTS FOUND\n\n14176881 - Closed`).read, 1);
});
test("V8 the top, the footer and the address on a page with rows do not make it unreadable", () => {
  const rows = (address: string) => `### [GHOST TYRES LTD](/company/14176881 "View company")\n\nMatching previous names:\n\nROBOT MAINTENANCE LIMITED\n\n14176881 - Incorporated on 16 June 2022\n\n${address}`;
  for (const [shape, whole] of Object.entries(SHAPES)) for (const title of [TITLE, ""]) {
    for (const address of ["1 Invented Street, Testtown, ZZ1 1ZZ", "The Maintenance Depot, 1 Invented Street, Testtown, ZZ1 1ZZ", "Forbidden Books, 1 Invented Street, Testtown", "C/O A Robot, 1 Invented Street, Testtown, ZZ1 1ZZ"]) assert.deepEqual([readUk(whole(rows(address)), NAME, title).read, readUk(whole(rows(address)), NAME, title).companies.length], [1, 0], `${shape}: ${address}`);
    assert.throws(() => readUk(whole(`${rows("1 Invented Street, Testtown")}\n\nSorry, some results could not be loaded because of an error`), NAME, title), unread, shape);
    assert.throws(() => readUk(whole(`### [GHOST LTD](/company/14176881)\n\n14176881 - Closed\n\nSorry, the other results could not be loaded.`), NAME, title), unread, shape);
  }
});
test("V8 in a whole check the real page of a free name is told as read and as none, also with GLEIF down", async () => {
  for (const [shape, whole] of Object.entries(SHAPES).slice(1)) {
    const answer = await (await world({ uk: (s) => page(s, whole(NO_ROWS)) })).json();
    assert.ok(answer.followUps.uk?.state === "answered", shape);
    assert.match(JSON.stringify(answer.followUps.uk.said), /The register's search gave no results for this name\./);
    assert.equal(answer.verdict.advice, "Take it");
    assert.ok(answer.sources!.legal.every((s) => s.state === "answered"));
  }
  const answer = await (await world({ gleif: fails, lei: fails, uk: (s) => page(s, SHAPES.tavily!(NO_ROWS)) })).json();
  assert.equal(answer.checks.legal.state, "answered");
});

// ---- nothing unknown is read as none ------------------------------------------------

const SEARCH = "# Search results\n\n";
/** The first nine are those of the second review. */
const STRANGE: Record<string, string> = {
  "technical difficulties": `${SEARCH}We are experiencing technical difficulties.\n\nNo results found`, "try again later": `${SEARCH}Please try again later.\n\nNo results`, "timed out": `${SEARCH}Your request timed out.\n\nNo results found`,
  "service not available": `${SEARCH}This service is not available right now.\n\nNo results`, "service unavailable, a heading": "# Service unavailable\n\n## Search results\n\nNo results found", "sorry, a heading": "# Sorry, there is a problem with the service\n\n## Search results\n\nNo results found",
  "loading": `${SEARCH}Loading...\n\nNo results`, "errors": `${SEARCH}Errors occurred.\n\nNo results found`, "javascript": `${SEARCH}You need to enable JavaScript to run this app.\n\nNo results`,
  "a word behind it": `${SEARCH}No results found\n\nHmm`, "a level 3 heading": `${SEARCH}### Oh dear\n\nNo results found`, "a level 4 heading": `${SEARCH}#### Oh dear\n\nNo results found`, "a number": `${SEARCH}503\n\nNo results found`, "a linked text": `${SEARCH}[Reload](/search)\n\nNo results found`,
  "a picture with words": `${SEARCH}![Out of order](/x.png)\n\nNo results found`, "another language": `${SEARCH}サービス停止中\n\nNo results found`, "inside a known line": `${SEARCH}Companies House search is down\n\nNo results found`, "only under the foot": `${SEARCH}## Support links\n\nOh dear\n\nNo results found`,
  "the second copy of the page": `${SEARCH}No results found\n\n## Support links\n\n${SEARCH}Oh dear\n\nNo results found`,
};
test("V9 UK register: none only from a page that says nothing else than the real one; any unknown line, before or after, and any unknown title make it not read", async () => {
  for (const [what, text] of Object.entries(STRANGE)) assert.throws(() => readUk(text), unread, what);
  for (const [shape, whole] of Object.entries(SHAPES)) for (const line of ["We are experiencing technical difficulties.", "# Service unavailable", "## Oh dear", "Hmm"]) for (const middle of [`${line}\n\n${NO_ROWS}`, `${NO_ROWS}\n\n${line}`]) assert.throws(() => readUk(whole(middle)), unread, `${shape}: ${line}`);
  for (const title of ["Service unavailable", "Search results - service unavailable", "Access denied"]) assert.throws(() => readUk(`${SEARCH}No results found`, NAME, title), unread, title);
  // Beside companies of other names it is no proof either.
  for (const line of ["We are having technical difficulties", "# Service unavailable", "## Oh dear"]) assert.throws(() => readUk(`${SEARCH}${OTHER}${line}`), unread, line);
  assert.equal(readUk(`${SEARCH}${THIS("Incorporated on 1 May 2001")}We are having technical difficulties`).companies.length, 1);
  // The harmless forms of the second review.
  for (const text of ["No results found", "**No results found**", "No results found for *zuvaqen*", 'No results found for **"Zuvaqen"**', "## No results found\n\nIs there anything wrong with this page?\n\n[Cookies](/c) [Contact us](/d)"]) assert.equal(readUk(SEARCH + text).read, 0, text);
  assert.equal(readUk("## No results found").read, 0);
  // Hints that the real page does not have are not known, so it is not read.
  assert.throws(() => readUk(`${SEARCH}No results found\n\n- check your spelling\n- try a different name`), unread);
  await Promise.all(Object.entries(STRANGE).slice(0, 9).map(async ([what, text]) => {
    const answer = await (await world({ gleif: fails, lei: fails, uk: (s) => page(s, text) })).json();
    assert.equal(answer.followUps.uk?.state, "failed", what);
    assert.notEqual(answer.verdict.advice, "Take it", what);
  }));
});
test("V9 an error beside an answer is never none, no entry or free: GLEIF, the registrar, the .com registry and the services that load pages", async () => {
  const ERRORS = [{ error: "busy" }, { message: "rate limited" }, { errors: [{ status: "503" }] }, { errors: "busy" }, { success: false }];
  for (const more of ERRORS) {
    const what = JSON.stringify(more);
    for (const read of LEI_READERS) assert.throws(() => read({ ...gleifSays(), ...more }), unread, what);
    const answer = await (await world({ gleif: () => reply(200, { ...gleifSays(), ...more }), lei: fails, uk: fails })).json();
    assert.notEqual(answer.verdict.advice, "Take it", what);
    const free = { domain: "zuvaqen.com", available: true, price: 12, renewalPrice: 12, years: 1, premium: false };
    assert.throws(() => domainPrices.read({ results: [free], ...more }, ["zuvaqen.com"], way), unread, what);
    assert.deepEqual(domainPrices.read({ results: [{ ...free, ...more }] }, ["zuvaqen.com"], way).map((d) => d.state), ["unknown"], what);
    const url = registryUrl("zuvaqen.com");
    const load = (markdown: string, statusCode: number, beside: object, inside: object = {}) => comRegistry.read({ success: true, data: { markdown, metadata: { statusCode, title: "", url }, ...inside }, ...beside }, { domain: "zuvaqen.com", url }, way);
    const none = { rdapConformance: ["rdap_level_0"], errorCode: 404, title: "Not Found" };
    assert.deepEqual([load("", 404, {}), load(JSON.stringify(none), 200, {})], [{ none: true }, { none: true }]);
    for (const [text, status] of [["", 404], [JSON.stringify(none), 200]] as const) {
      assert.throws(() => load(text, status, more), unread, what);
      assert.throws(() => load(text, status, {}, more), unread, what);
    }
    assert.throws(() => load(JSON.stringify({ ...none, ...more }), 200, {}), unread, what);
    const uk = { name: name(NAME), url: ukUrl(name(NAME).display) };
    for (const body of [{ success: true, data: { markdown: NO_ROWS, metadata: { statusCode: 200, title: TITLE, url: uk.url } }, ...more }, { results: [{ url: uk.url, title: TITLE, raw_content: NO_ROWS, ...more }] }, { results: [{ url: uk.url, title: TITLE, text: NO_ROWS }], ...more }]) assert.throws(() => ukRegister.read(body, uk, way), unread, what);
  }
  // Something else that the real empty list does not have is no whole answer either. Empty error fields say nothing.
  for (const read of LEI_READERS) {
    assert.throws(() => read({ ...gleifSays(), notice: "partly loaded" }), unread);
    assert.throws(() => read({ ...gleifSays(), meta: { pagination: { total: 0 }, message: "partly loaded" } }), unread);
  }
  assert.equal(domainPrices.read({ results: [{ domain: "zuvaqen.com", available: true, price: 12, renewalPrice: 12, years: 1, premium: false, error: null }], errors: [] }, ["zuvaqen.com"], way)[0]!.state, "free");
});

// ---- 4 a name as the page writes it --------------------------------------------

test("V4 a company is matched though its name holds an entity, or is bold, italic or code", () => {
  for (const [typed, company, shown] of [
    ["O'Zuvaq", "O&#039;ZUVAQ LTD", "O'ZUVAQ LTD"], ["O'Zuvaq", "O&#39;ZUVAQ LTD", "O'ZUVAQ LTD"], ["O'Zuvaq", "O&#x27;ZUVAQ LTD", "O'ZUVAQ LTD"], ["O'Zuvaq", "O&#x0027;ZUVAQ LTD", "O'ZUVAQ LTD"], ["O'Zuvaq", "O&#8217;ZUVAQ LTD", "O’ZUVAQ LTD"],
    ["Zuvaq & Sons", "ZUVAQ &#038; SONS LTD", "ZUVAQ & SONS LTD"], ["Zuvaqen", "&#90;UVAQEN LTD", "ZUVAQEN LTD"],
    ["Zuvaqen", "**ZUVAQEN LTD**", "ZUVAQEN LTD"], ["Zuvaqen", "**ZUVAQEN** LTD", "ZUVAQEN LTD"], ["Zuvaqen", "__ZUVAQEN__ LTD", "ZUVAQEN LTD"], ["Zuvaqen", "*ZUVAQEN* LTD", "ZUVAQEN LTD"], ["Zuvaqen", "_ZUVAQEN LTD_", "ZUVAQEN LTD"], ["Zuvaqen", "`ZUVAQEN` LTD", "ZUVAQEN LTD"], ["Zuvaqen", "***ZUVAQEN*** LTD", "ZUVAQEN LTD"],
  ] as const) {
    const state = "01234567 - Incorporated on 1 May 2001\n\n";
    const shapes = [`### [${company}](/company/01234567)\n\n${state}`, `- ### ${company}\n\n ${state}`, ...(company.startsWith("*") ? [`### **[ZUVAQEN LTD](/company/01234567)**\n\n**01234567** - Incorporated on 1 May 2001\n`] : [])];
    for (const text of shapes) assert.deepEqual(readUk(text, typed).companies.map((c) => c.name), [shown], text);
  }
  // A mark with a backslash before it belongs to the name.
  assert.equal(rowsOf(row("ZUVAQ \\*STAR\\* A_B_C LTD", "01234567", "Closed")).rows[0]!.name, "ZUVAQ *STAR* A_B_C LTD");
  // No character at such a number: it stays as it is written, and nothing breaks.
  assert.deepEqual(readUk(row("GHOST &#0; &#x110000; &#99999999999; &what; LTD", "01234567", "Closed")).read, 1);
});

// ---- 5 why a service that is written in our code was taken ----------------------

const searched = (more: object) => ({ step: "search", part: "register", servicesFound: ["notion", "firecrawl", "tavily"], pinnedBecause: null, ...more }) as unknown as RanRow;
const called = (more: object) => ({ step: "call", part: "register", service: "firecrawl", outcome: "ok", source: "live", ...more }) as unknown as RanRow;
test("V5 the tile says why the service in our code read the page: the search failed, it gave none that fits, or the offered one failed", () => {
  const said = (...ran: RanRow[]): SourceRead => sourcesOf({ checks: { legal: { state: "answered", service: "gleif", facts: { entities: [], total: 0, read: 0 } }, domains: { state: "answered", service: "vercel" } }, followUps: { uk: { state: "answered", service: "firecrawl" } }, ran } as unknown as FullAnswer).legal[1]!;
  for (const [ran, words] of [
    [[searched({ servicesFound: [], pinnedBecause: "search failed: the router had an error (500)" }), called({ pinned: true })], "the one written in our code, as Produck's search failed"],
    [[searched({ servicesFound: [], pinnedBecause: "search failed: no answer within 4 s" }), called({ pinned: true })], "the one written in our code, as Produck's search did not answer in time"],
    [[searched({ servicesFound: ["tavily"] }), called({ pinned: true, switchedFrom: "tavily" })], "the one written in our code, after tavily had failed"],
    [[searched({ servicesFound: ["notion", "spotify"], pinnedBecause: "search found no route that fits" }), called({ pinned: true })], "the one written in our code, as Produck's search gave none that fits"],
    [[searched({}), called({})], "number 2 in the order of Produck's search and the first that can do it"],
  ] as const) {
    assert.equal(said(...ran).said, `UK Companies House, read by firecrawl, ${words}`);
    assert.equal(said(...ran).ours, words.startsWith("the one") ? true : undefined);
  }
});

// ---- 6 when the next service is asked --------------------------------------------

test("V6 for the UK register the same service is asked once more after a server error or too many requests, and the next one after a long wait or any other failure; README and page say just that", async () => {
  const by = async (first: (s: Sent) => unknown) => {
    const w = await world({ uk: (s) => (s.route_id.startsWith("firecrawl:") ? first(s) : undefined) });
    const answer = await w.json();
    return [w.sent.filter(isUk).map((s) => s.route_id.split(":")[0]).join(" "), answer.followUps.uk!.state];
  };
  const waits = (status: number, seconds: string) => () => ({ result: { status, headers: { "retry-after": seconds }, body: null, body_truncated: false, validation_warnings: [] }, error: null });
  const [same, next] = [["firecrawl firecrawl", "failed"], ["firecrawl tavily", "answered"]];
  const all = [
    ...[300, 302, 400, 401, 402, 403, 404, 405, 408, 409, 410, 413, 422, 425, 451].map((status) => [status, () => reply(status, null), next] as const),
    ...[429, 500, 501, 502, 503, 504, 520, 529].map((status) => [status, () => reply(status, null), same] as const),
    ...[429, 500, 503].map((status) => [`${status}, wait 4 s`, waits(status, "4"), next] as const),
    ...[429, 503].map((status) => [`${status}, wait 1 s`, waits(status, "1"), same] as const),
    ["another shape", () => reply(200, { hello: 1 }), next], ["an unknown page", (s: Sent) => page(s, `${HEAD}Please try again later.\n\nNo results`), next],
  ] as const;
  await Promise.all(all.map(async ([what, first, want]) => assert.deepEqual(await by(first), want, String(what))));
  assert.deepEqual(await by((s) => page(s, "busy")), ["firecrawl tavily", "answered"]);
  assert.deepEqual(await by(waits(429, "60")), next);
  const [readme, html] = ["../README.md", "../web/index.html"].map((file) => readFileSync(new URL(file, import.meta.url), "utf8")) as [string, string];
  const RULE = /For UK Companies House there are two calls at most, within 10 seconds\. After a server error or too many requests, that service is asked once more, unless the wait it asks for is longer than 3 seconds or leaves too little time\. Then, and after any other failure of that service, the next one is asked at once\. A second call is made only while 5\.5 seconds are left for it, so nobody else is asked when the first service gives no answer in time\. If no call brings an answer we can read, the page says that this register was not read\./;
  for (const text of [readme, html]) {
    assert.match(text, RULE);
    assert.doesNotMatch(text, /for UK Companies House, the next one (?:steps in|takes over)/);
  }
  assert.match(readme.split("\n").find((l) => l.startsWith("| A timeout, a broken connection"))!, /The second source of a check costs two paid calls at most, so after a second failure it is told as not checked/);
});

// ---- 7 the sites that somebody chose ----------------------------------------------

/** What is in view without a press. */
const inView = `document.querySelector("main").innerText`;
test("V7 something else was found, and the sites without a page are still named in view: by hand, by a kind, and in a comparison", { skip }, async () => {
  const w = await world({ uk: (s) => page(s, THIS("Incorporated on 1 May 2001")) });
  const p = await browser();
  const SITES = ["boardbarn.example", "gameshelf.example"];
  try {
    for (const width of [1280, 375]) {
      for (const query of [`/?name=${NAME}&places=${SITES.join(",")}`, `/?name=${NAME}&kind=board%20game`]) {
        await p.open(w.base + query, width);
        await until(p, `${isWhole} && document.querySelectorAll("[data-place]").length > 0 && !document.querySelector('[data-place][data-state="waiting"]')`);
        const sites = await p.js(`[...document.querySelectorAll("[data-place]")].map((n) => n.dataset.place)`) as string[];
        const seen = await p.js(inView) as string;
        assert.ok(sites.length > 0 && seen.includes("ZUVAQEN LIMITED"), query);
        if (query.includes("kind=")) assert.ok(seen.includes(`No page with exactly this name was found on ${sites.join(" and ")}.`), `${query} at ${width}`);
        else assert.ok(seen.includes(`The name on ${sites.length} sites: no page with exactly this name found`), `${query} at ${width}`);
        for (const site of sites) assert.match(await p.js(`document.querySelector('[data-place="${site}"]').innerText`) as string, /No page found/, `${site} at ${width}`);
      }
      await p.open(`${w.base}/?names=Marl,${NAME}&places=${SITES.join(",")}`, width);
      // What is not saved yet waits for a press.
      await until(p, `(() => { const start = document.getElementById("start"); if (start.checkVisibility()) start.click(); return ${text("side-rows")}.includes("${SITES[0]}"); })()`);
      const table = await p.js(`[...document.querySelectorAll("#side-rows tr")].filter((tr) => tr.checkVisibility()).map((tr) => [tr.querySelector("th").innerText, ...[...tr.querySelectorAll("td")].map((td) => td.innerText.trim())])`) as string[][];
      for (const site of SITES) assert.deepEqual(table.find(([head]) => head === site)!.slice(1).map((t) => /No page found/.test(t)), [true, true], `${site} at ${width}`);
      assert.match(await p.js(inView) as string, /Marl: Look closer\./);
    }
    await p.open(`${w.base}/saved-other-kind`, 1280);
    await until(p, `${text("sites-said")} !== ""`);
    assert.match(await p.js(text("sites-said")) as string, /No page with exactly this name was found on pypi\.org, pypistats\.org and piwheels\.org\./);
  } finally {
    await p.close();
  }
});
