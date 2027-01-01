/** The second sources: UK Companies House and the .com registry, each read as a page through a service that the search ranks. Pages recorded on 1 January 2027, with every address in them replaced by an invented one. Nothing is called. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { parseName } from "../src/names.ts";
import { NEED_IDS, needOf } from "../src/needs.ts";
import { choose } from "../src/planner.ts";
import { comRegistry, MOST_ON_REGISTRY, MOST_ON_UK, registryAsked, registryUrl, rowsOf, ukAsked, ukRegister, ukUrl } from "../src/register.ts";
import { MOST_ON_COM } from "../src/com-page.ts";
import { MOST_ON_KIND } from "../src/kind-question.ts";
import type { FullAnswer, StreamLine } from "../src/server.ts";
import { browser, found, pause } from "./browser.ts";
import { answers, plans, reply, type Sent } from "./helpers.ts";
import { DEFAULTS, invented, type WorldOptions } from "./holders.ts";

const recorded = JSON.parse(readFileSync(new URL("fixtures/register.json", import.meta.url), "utf8"));
const bodyOf = (key: string) => recorded[key].result.body;
const ADDRESS = /Invented Street|Testtown|ZZ1/;
const name = (text: string) => parseName(text);
const way = needOf("register").ways[0]!;
const read = (body: unknown, typed: string) => ukRegister.read(body, { name: name(typed), url: ukUrl(name(typed).display) }, way);
/** A page of the register as firecrawl gives it. */
const ukPage = (typed: string, rows: string, title = "Company search results - Find and update company information - GOV.UK") =>
  ({ success: true, data: { markdown: rows, metadata: { statusCode: 200, title, url: ukUrl(name(typed).display) } } });
const row = (company: string, number: string, state: string, before = "") => `- ### [${company}](https://find-and-update.company-information.service.gov.uk/company/${number} "View company")\n\n\n${before}${number} - ${state}\n\n1 Invented Street, Testtown, ZZ1 1ZZ\n\n`;
const EVERDELL = row("EVERDELL LTD", "08277524", "Dissolved on 15 January 2019") + row("EVERDELL LTD", "13976585", "Incorporated on 15 March 2022") + row("EVERDELL INVESTMENT LIMITED", "14170580", "Incorporated on 14 June 2022");
const textOf = (said: (string | { text: string })[][]) => said.map((pieces) => pieces.map((p) => (typeof p === "string" ? p : p.text)).join(""));
const BY = { service: "firecrawl", cached: false };

test("R1 each of the three recorded shapes gives the right rows", () => {
  const fire = rowsOf(bodyOf("ch-firecrawl").data.markdown);
  assert.equal(fire.rows.length, 20);
  assert.deepEqual(fire.broken, []);
  assert.deepEqual(fire.rows[0], { name: "NOTION LIMITED", number: "04422370", state: "incorporated", on: "23 April 2002", active: true, url: "https://find-and-update.company-information.service.gov.uk/company/04422370" });
  assert.deepEqual([fire.rows[3]!.number, fire.rows[3]!.state, fire.rows[3]!.active], ["SL025863", "registered", true]);
  const ghost = [{ name: "GHOST TYRES LTD", number: "14176881", state: "incorporated", on: "16 June 2022", active: true, url: "https://find-and-update.company-information.service.gov.uk/company/14176881" }];
  assert.deepEqual(rowsOf(bodyOf("ch-tavily").results[0].raw_content).rows, ghost);
  assert.deepEqual(rowsOf(bodyOf("ch-exa").results[0].text).rows, ghost);
  assert.deepEqual(rowsOf(row("SMITH &amp; SONS \\- LTD", "BR011836", "Closed") + row("B LTD", "FC000123", "Closed on 2 May 2001")).rows.map((r) => [r.name, r.number, r.state, r.on, r.active]), [["SMITH & SONS - LTD", "BR011836", "closed", "", false], ["B LTD", "FC000123", "closed", "2 May 2001", false]]);
});

test("R2 only exactly this name counts, and an ended company is said as ended", () => {
  for (const key of ["ch-tavily", "ch-exa"]) {
    const facts = read(bodyOf(key), "Ghostty");
    assert.deepEqual(facts, { read: 1, companies: [] });
    assert.deepEqual(textOf(ukAsked(name("Ghostty"), facts, BY).said), ["No company with exactly this name among the 1 result we read.", "Source: UK Companies House."]);
  }
  const notion = read(bodyOf("ch-firecrawl"), "Notion");
  assert.deepEqual(notion.companies.map((c) => c.name), ["NOTION LIMITED"]);
  assert.match(textOf(ukAsked(name("Notion"), notion, BY).said).at(-1)!, /^We read the first 20 results\. Source: UK Companies House\.$/);
  const facts = read(ukPage("Everdell", EVERDELL), "Everdell");
  assert.deepEqual(textOf(ukAsked(name("Everdell"), facts, BY).said), ["EVERDELL LTD, company 13976585, registered 15 March 2022", "EVERDELL LTD, company 08277524, dissolved 15 January 2019", "Source: UK Companies House."]);
  for (const [typed, company, is] of [["Limited", "LIMITED", true], ["Limited", "ACME LIMITED", false], ["Acme", "A.C.M.E. C.I.C.", true], ["Acme", "ACME P.L.C.", true], ["Acme", "ACME HOLDINGS LTD", false], ["Acme Ltd", "ACME LIMITED", true]] as const) {
    assert.equal(read(ukPage(typed, row(company, "01234567", "Incorporated on 1 May 2001")), typed).companies.length, is ? 1 : 0, `${typed}: ${company}`);
  }
  const five = Array.from({ length: 5 }, (_, i) => row("ACME LTD", `0123456${i}`, "Incorporated on 1 May 2001")).join("");
  assert.deepEqual(textOf(ukAsked(name("Acme"), read(ukPage("Acme", five), "Acme"), BY).said)[3], "and 2 more");
});

test("R3 a previous name does not count", () => {
  const facts = read(ukPage("Everdell", row("OTHER THINGS LTD", "13976585", "Incorporated on 15 March 2022", "Matching previous names:\n\nEVERDELL LTD\n\n")), "Everdell");
  assert.deepEqual(facts, { read: 1, companies: [] });
});

test("R5 a page that cannot be read is never told as none", () => {
  const cookies = "## Cookies on Companies House services\n\nWe use some essential cookies to make our services work.\n\n# Search results";
  for (const body of [ukPage("Ghostty", cookies), ukPage("Ghostty", ""), ukPage("Ghostty", "No results found", "Access denied"), {}, { results: [] }, { results: [{ url: "https://example.com/", text: EVERDELL }] },
    { success: true, data: { markdown: EVERDELL, metadata: { statusCode: 403, title: "", url: ukUrl("Ghostty") } } }, ukPage("Ghostty", "### [GHOSTTY LTD](/company/01234567)\n\nsomething new")]) {
    assert.throws(() => read(body, "Ghostty"), { kind: "unreadable" }, JSON.stringify(body).slice(0, 120));
  }
  assert.deepEqual(read(ukPage("Ghostty", "# Search results\n\nNo results found"), "Ghostty"), { read: 0, companies: [] });
});

test("R9 the line of the registry, from the recording", () => {
  const input = { domain: "ghostty.com", url: registryUrl("ghostty.com") };
  const facts = comRegistry.read(bodyOf("rdap-firecrawl"), input, way);
  assert.deepEqual(facts, { since: "2019-08-14", registrar: "Atom.com Domains LLC" });
  assert.equal(registryAsked("ghostty.com", facts, BY, "vercel").said, "Both say ghostty.com is registered: the registrar, and the .com registry since 14 August 2019, at Atom.com Domains LLC.");
  const plain = { results: [{ url: input.url, raw_content: bodyOf("rdap-firecrawl").data.markdown.replace(/\\(.)/g, "$1").replace(/\\(.)/g, "$1") }] };
  assert.deepEqual(comRegistry.read(plain, input, way), facts);
  assert.throws(() => comRegistry.read(bodyOf("rdap-firecrawl"), { domain: "other.com", url: input.url }, way), { kind: "unreadable" });
});

/** Services for the new need in the order that a free search gave on 1 January 2027. The brief tells this order; what each route takes is written by hand from the public descriptions. */
const listRoute = (service: string, path: string, more: string[] = []) => ({ routeId: `${service}:post:${path}`, service, auth: "instant", method: "POST", path, host: `api.${service}.example`, schema: { accepts: ["body:urls", ...more], requires: ["body:urls"], gives: ["application/json"], fields: ["results"] } });
const LOADERS = { services: ["firecrawl", "tavily", "parallel", "notion", "exa"], closed: ["notion"], routes: [plans.readback.result.routes.find((r: { routeId: string }) => r.routeId === "firecrawl:post:/scrape"), listRoute("tavily", "/extract", ["body:format"]), listRoute("exa", "/contents", ["body:text"])] };
const isRegisterSearch = (script: string) => script.includes('["load one page by url","open a web page by its address and return its text"]');

test("R10 the picks of all other needs are the same on the recorded searches, and the new one takes both shapes", () => {
  // As the code before this need gave them.
  const BEFORE: Record<string, string[]> = {
    domains: ["vercel:post:/v1/registrar/domains/search"], legal: ["gleif:get:/lei-records"], encyclopedia: ["wikipedia:get:/page/summary/{title}", "exa:post:/search", "firecrawl:post:/scrape"],
    companies: ["companyenrich:get:/v2/companies/autocomplete", "exa:post:/search"], code: ["tavily:post:/search", "exa:post:/search"], web: ["tavily:post:/search", "exa:post:/search"], meanings: ["wikipedia:get:/page/html/{title}", "exa:post:/search"],
    repo: ["github:get:/repos/{owner}/{repo}"], places: ["tavily:post:/search", "exa:post:/search"], readback: ["firecrawl:post:/scrape", "exa:post:/search"], sites: ["exa:post:/search", "tavily:post:/search"],
  };
  const picked = (id: (typeof NEED_IDS)[number], facts: Parameters<typeof choose>[1]) => choose(needOf(id), facts, id === "places" ? "example.com" : undefined).routes;
  assert.deepEqual(Object.fromEntries(NEED_IDS.filter((id) => id !== "register").map((id) => [id, picked(id, plans[id].result).map((r) => r.routeId)])), BEFORE);
  const own = picked("register", LOADERS as never);
  assert.deepEqual(own.map((r) => [r.routeId, Object.keys(r.inputs)]), [["firecrawl:post:/scrape", ["url", "formats", "tags"]], ["tavily:post:/extract", ["urls"]], ["exa:post:/contents", ["urls", "pageText"]]]);
  assert.match(own[0]!.why, /ranked it 1 of 5/);
  // For no other need may a list of addresses be sent there.
  assert.ok(picked("readback", LOADERS as never).every((r) => r.service === "firecrawl"));
});

// ---- The whole server -----------------------------------------------------

const open: { close(): void }[] = [];
after(() => open.forEach((w) => w.close()));
const target = (s: Sent): string => s.body?.url ?? s.body?.urls?.[0] ?? "";
const isUk = (s: Sent) => target(s).includes("company-information.service.gov.uk");
const isRegistry = (s: Sent) => target(s).startsWith("https://rdap.verisign.com/");
const registryBody = (domain: string) => JSON.parse(JSON.stringify(bodyOf("rdap-firecrawl")).replaceAll("ghostty.com", domain).replaceAll("GHOSTTY.COM", domain.toUpperCase()));
interface Given { uk?: (s: Sent) => unknown; rows?: string; held?: boolean }
async function world({ uk, rows = row("GHOST TYRES LTD", "14176881", "Incorporated on 16 June 2022"), held = true }: Given = {}, options: WorldOptions = {}) {
  const w = await invented({
    limits: { daily: 1000, event: 1000, visitor: 1000 }, ...options,
    search: (script) => (isRegisterSearch(script) ? { result: LOADERS, error: null } : options.search?.(script)),
    override: async (s) => {
      const own = await options.override?.(s);
      if (own !== undefined) return own;
      if (isUk(s)) return uk?.(s) ?? reply(200, ukPage(new URL(target(s)).searchParams.get("q")!, rows));
      if (isRegistry(s)) return reply(200, registryBody(target(s).split("/").pop()!));
      if (/^https:\/\/[\w-]+\.com\/$/.test(s.body?.url ?? "")) return reply(200, { success: true, data: { markdown: "", metadata: { statusCode: 200, title: "Garden tools", url: s.body.url } } });
      if (held && s.route_id.startsWith("vercel")) return reply(200, { results: s.body.domains.map((domain: string) => (domain.endsWith(".com") ? { domain, available: false } : { ...answers.zuvaqen.domains.result.body.results[0], domain })) });
      return undefined;
    },
  });
  open.push(w);
  return w;
}
const of = <T extends StreamLine["type"]>(lines: StreamLine[], type: T) => lines.find((l) => l.type === type) as Extract<StreamLine, { type: T }> | undefined;
const second = (sent: Sent[]) => sent.filter((s) => isUk(s) || isRegistry(s));

test("R4 no address of a company is in any line of the stream, in the JSON answer, or in what is kept", async () => {
  const w = await world({ rows: EVERDELL.replaceAll("EVERDELL", "ZUVAQEN") });
  const { lines } = await w.check("name=Zuvaqen");
  assert.equal(of(lines, "uk")!.result.state, "answered");
  const json = await (await fetch(`${w.base}/api/check?name=Zuvaqen`, { headers: { "x-visitor": "203.0.113.9" } })).text();
  assert.match(json, /13976585/);
  assert.doesNotMatch(JSON.stringify(lines) + json, ADDRESS);
  const answer = JSON.parse(json) as FullAnswer;
  assert.equal(second(w.sent).length, 2, "the second time nothing is asked");
  assert.ok(answer.followUps.uk?.state === "answered" && answer.followUps.uk.cached && answer.followUps.registry?.state === "answered" && answer.looking === undefined);
});

test("R6 the first service fails and the next one answers, and the record says so", async () => {
  const w = await world({ uk: (s) => (s.route_id.startsWith("firecrawl") ? reply(403, null) : reply(200, { results: [{ url: target(s), title: "Company search results", raw_content: `# Search results\n\n${row("ZUVAQEN LTD", "13976585", "Incorporated on 15 March 2022")}` }] })) });
  const { lines } = await w.check("name=Zuvaqen");
  const { result } = of(lines, "uk")!;
  assert.ok(result.state === "answered" && result.service === "tavily" && result.companies.length === 1);
  const rows = lines.flatMap((l) => (l.type === "ran" && l.row.part === "register" ? [l.row] : []));
  const [search] = rows;
  assert.ok(search?.step === "search" && !search.pinnedBecause);
  assert.deepEqual(search.servicesFound, LOADERS.services);
  assert.deepEqual(rows.flatMap((r) => (r.step === "call" ? [[r.service, r.outcome, r.switchedFrom]] : [])), [["firecrawl", "auth", undefined], ["tavily", "ok", "firecrawl"]]);
  assert.ok(second(w.sent).filter(isUk).length <= MOST_ON_UK);
  // Both fail: not read, and the six checks still count.
  const none = await world({ uk: () => reply(403, null) });
  const failed = await none.check("name=Zuvaqen");
  const uk = of(failed.lines, "uk")!;
  assert.match(textOf(uk.result.said)[0]!, /^UK Companies House was not read: .+\. That says nothing about the name\.$/);
  assert.equal(uk.verdict.restsOn, 6);
  assert.ok(uk.verdict.notChecked.some((text) => text.startsWith("The company register covers only companies with an LEI")));
});

test("R7 too little left: the registry is dropped first, then the register, and nothing else", async () => {
  // The two before them may take 4, the register 2 and the registry 1.
  const before = MOST_ON_KIND + MOST_ON_COM;
  const all = before + MOST_ON_UK + MOST_ON_REGISTRY;
  for (const [left, uk, registry] of [[all, true, true], [all - 1, true, false], [all - 2, false, false], [before, false, false]] as const) {
    const first = await world();
    await first.check("name=Zuvaqen&kind=board%20game");
    const used = first.sent.filter((s) => /^(exa|tavily|firecrawl|companyenrich):/.test(s.route_id)).length - late(first.sent).length;
    const w = await world({}, { limits: { daily: 1000, event: 1000, visitor: DEFAULTS.visitorPlain + used + left } });
    const { lines } = await w.check("name=Zuvaqen&kind=board%20game");
    const what = `${left} left`;
    assert.deepEqual([w.sent.some(isUk), w.sent.some(isRegistry)], [uk, registry], what);
    assert.deepEqual([of(lines, "com")?.result.state, of(lines, "kind")?.result.state], ["answered", "answered"], what);
    if (!uk) assert.match(textOf(of(lines, "uk")!.result.said)[0]!, /^UK Companies House was not read: all that follows after the advice can take up to/, what);
    if (!registry) assert.match(of(lines, "registry")!.result.said, /^Second source for \.com: the registry was not read, because all that follows/, what);
  }
  function late(sent: Sent[]) { return sent.filter((s) => isUk(s) || isRegistry(s) || /^https:\/\/[\w-]+\.com\/$/.test(s.body?.url ?? "") || /^"[^"]+" board game$/.test(s.body?.query ?? "")); }
});

test("R8 a company that comes late changes the advice with the reason; an ended one, a comparison and the registry do not", async () => {
  const w = await world({ rows: EVERDELL.replaceAll("EVERDELL", "ZUVAQEN"), held: false });
  const { lines, answer } = await w.check("name=Zuvaqen");
  assert.deepEqual([answer.looking, answer.verdict.shown], [{ uk: true }, "No exact page found"]);
  const { changed, verdict } = of(lines, "uk")!;
  assert.deepEqual([changed!.from, changed!.to, verdict.advice], ["No exact page found", "Look closer", "Look closer"]);
  assert.equal(changed!.by.text, "ZUVAQEN LTD is a registered company in the UK, number 13976585");
  assert.match(textOf([verdict.lines.who])[0]!, /ZUVAQEN LTD \(registered company\)/);
  assert.ok(verdict.notChecked.some((text) => text.startsWith("Outside the UK, companies without an LEI are not checked.")));
  const ended = await (await world({ rows: row("ZUVAQEN LTD", "08277524", "Dissolved on 15 January 2019"), held: false })).check("name=Zuvaqen");
  const note = of(ended.lines, "uk")!;
  assert.deepEqual([note.changed, note.verdict.shown, note.verdict.cells.legal.word], [undefined, "No exact page found", "Note"]);
  // With the .com held and a firm in the encyclopedia's way it is still no more than "in use".
  const held = await (await world({ rows: EVERDELL.replaceAll("EVERDELL", "MARL") })).check("name=Marl");
  assert.equal(of(held.lines, "uk")!.verdict.advice, "Look closer");
  assert.equal("verdict" in of(held.lines, "registry")!, false);
  const several = await world();
  const text = await (await fetch(`${several.base}/api/shortlist?names=Zuvaqen,Marl`, { headers: { "x-visitor": "203.0.113.1" } })).text();
  assert.deepEqual([second(several.sent).length, /Companies House/.test(text)], [0, false]);
});

test("R11 the tile in a real browser: both second sources, who loaded them, the order of the search, and the changed advice", { skip: found ? false : "no Chromium is installed here" }, async () => {
  const w = await world({ rows: EVERDELL.replaceAll("EVERDELL", "ZUVAQEN") }, { override: async (s) => { if (isUk(s)) await pause(400); return undefined; } });
  const page = await browser();
  try {
    const until = async (what: string) => { for (let i = 0; i < 400; i++) { if (await page.js(what)) return; await pause(25); } assert.fail(`never: ${what}; the page says: ${await page.js("document.querySelector('main').innerText.slice(0, 1500)")}`); };
    const tile = (id: string, part = ".body") => page.js(`document.querySelector('[data-check="${id}"] ${part}').innerText`) as Promise<string>;
    await page.open(w.base, 375);
    await until(`document.readyState === "complete" && !document.getElementById("hero").hidden`);
    await page.js(`(() => { document.getElementById("name").value = "Zuvaqen"; document.getElementById("kind").value = ""; document.getElementById("form").requestSubmit(); })()`);
    await until(`/We are still to read UK Companies House/.test(document.querySelector('[data-check="legal"]')?.innerText ?? "")`);
    await until(`/13976585/.test(document.querySelector('[data-check="legal"]').innerText) && /Both say zuvaqen\\.com is registered/.test(document.querySelector('[data-check="domains"]').innerText)`);
    const legal = await tile("legal");
    assert.match(legal, /UK companies\s+ZUVAQEN LTD, company 13976585, registered 15 March 2022\s+ZUVAQEN LTD, company 08277524, dissolved 15 January 2019\s+Source: UK Companies House\.\s+Produck's search offered 5 services, we took firecrawl, the first one that fits/);
    assert.doesNotMatch(await page.js("document.body.innerText"), ADDRESS);
    await page.js(`document.querySelectorAll("details").forEach((d) => { d.open = true; })`);
    assert.match(await tile("legal", ".trail"), /It returned, best first: firecrawl, tavily, parallel, notion, exa\s+Chose firecrawl/);
    assert.match(await tile("domains", ".trail"), /Called firecrawl to load the registry's answer about zuvaqen\.com/);
    assert.equal(await page.js("document.documentElement.scrollWidth <= innerWidth"), true);
    assert.match(await page.js(`document.getElementById("who").innerText`), /ZUVAQEN LTD/);
    assert.match(await page.js(`document.getElementById("not-line").innerText`), /companies outside the UK without an LEI/);
    assert.equal(await tile("legal", ".state"), "In use");
  } finally {
    await page.close();
  }
});
