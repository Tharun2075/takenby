/** The company register and the domains have two sources each. Recorded pages and answers only, with every address replaced; GLEIF as a page, and the registry without an entry, are written by hand after the published formats, as neither was seen live. Nothing is called. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { parseName } from "../src/names.ts";
import { comRegistry, leiPage, leiUrl, MOST_ON_LEI, MOST_ON_REGISTRY, MOST_ON_UK, registryUrl } from "../src/register.ts";
import { MOST_ON_COM } from "../src/com-page.ts";
import { needOf } from "../src/needs.ts";
import { basicLine } from "../src/page-lines.ts";
import type { FullAnswer, StreamLine } from "../src/server.ts";
import { browser, found, pause } from "./browser.ts";
import { answers, plans, registerSearch, reply, type Sent } from "./helpers.ts";
import { DEFAULTS, invented, PAID, type WorldOptions } from "./holders.ts";

const recorded = JSON.parse(readFileSync(new URL("fixtures/register.json", import.meta.url), "utf8"));
const way = needOf("register").ways[0]!;
const target = (s: Sent): string => s.body?.url ?? s.body?.urls?.[0] ?? "";
const isUk = (s: Sent) => target(s).includes("company-information.service.gov.uk");
const isRegistry = (s: Sent) => target(s).startsWith("https://rdap.verisign.com/");
const isLei = (s: Sent) => target(s).startsWith("https://api.gleif.org/");
const isGleif = (s: Sent) => s.route_id.startsWith("gleif:");
const isRegistrar = (s: Sent) => s.route_id.startsWith("vercel:");
/** A page as the service that was asked gives it: one page, or a list of pages. */
const page = (s: Sent, text: string, status = 200) => reply(200, s.body.url ? { success: true, data: { markdown: text, metadata: { statusCode: status, title: "", url: s.body.url } } } : { results: [{ url: target(s), title: "", raw_content: text }] });
const row = (name: string, number: string, state: string) => `### [${name}](/company/${number})\n\n${number} - ${state}\n\n1 Invented Street, Testtown, ZZ1 1ZZ\n\n`;
const OTHER = row("GHOST TYRES LTD", "14176881", "Incorporated on 16 June 2022");
const firm = (name: string) => ({ id: "00000000000000000A11", attributes: { entity: { legalName: { name }, status: "ACTIVE", legalAddress: { country: "SE", addressLines: ["1 Invented Street"] } } } });
const gleif = (...names: string[]) => JSON.stringify({ meta: { pagination: { total: names.length } }, data: names.map(firm) });
const NO_ENTRY = JSON.stringify({ rdapConformance: ["rdap_level_0"], errorCode: 404, title: "Not Found" });
const registered = (s: Sent) => recorded["rdap-firecrawl"].result.body.data.markdown.replaceAll("GHOSTTY.COM", target(s).split("/").pop()!.toUpperCase());

const listRoute = (service: string, path: string, more: string[] = []) => ({ routeId: `${service}:post:${path}`, service, auth: "instant", method: "POST", path, host: `api.${service}.example`, schema: { accepts: ["body:urls", ...more], requires: ["body:urls"], gives: ["application/json"], fields: ["results"] } });
const ROUTES = [plans.readback.result.routes.find((r: { routeId: string }) => r.routeId === "firecrawl:post:/scrape"), listRoute("tavily", "/extract"), listRoute("exa", "/contents", ["body:text"])];
/** As the router answered it. */
const FIRST: string[] = registerSearch.result.services;
const OTHERWISE = ["tavily", "exa", "firecrawl", "parallel", "notion"];
const inOrder = (services: string[]) => ({ services, closed: ["notion"], routes: services.flatMap((s) => ROUTES.filter((r) => r.service === s)) });

interface Given { order?: string[]; uk?: (s: Sent) => unknown; lei?: (s: Sent) => unknown; registry?: (s: Sent) => unknown; gleifFails?: boolean; registrar?: "held" | "free" | "fails" }
const open: { close(): void }[] = [];
after(() => open.forEach((w) => w.close()));
async function world({ order = FIRST, uk, lei, registry, gleifFails = false, registrar = "held" }: Given = {}, options: WorldOptions = {}) {
  const w = await invented({
    limits: { daily: 1000, event: 1000, visitor: 1000 }, ...options,
    search: (script) => (script.includes('["load one page by url","open a web page by its address and return its text"]') ? order === FIRST ? registerSearch : { result: inOrder(order), error: null } : undefined),
    override: async (s) => {
      if (isUk(s)) return (await uk?.(s)) ?? page(s, OTHER);
      if (isLei(s)) return (await lei?.(s)) ?? page(s, gleif());
      if (isRegistry(s)) return (await registry?.(s)) ?? page(s, registered(s));
      if (isGleif(s) && gleifFails) return reply(500, null);
      if (isRegistrar(s) && registrar === "fails") return reply(500, null);
      if (isRegistrar(s) && registrar === "held") return reply(200, { results: s.body.domains.map((domain: string) => (domain.endsWith(".com") ? { domain, available: false } : { ...answers.zuvaqen.domains.result.body.results[0], domain })) });
      if (/^https:\/\/[\w-]+\.com\/$/.test(s.body?.url ?? "")) return page(s, "");
      return undefined;
    },
  });
  open.push(w);
  const json = async (name = "Zuvaqen") => (await (await fetch(`${w.base}/api/check?name=${name}`, { headers: { "x-visitor": "203.0.113.9" } })).json()) as FullAnswer;
  return { ...w, json };
}
const down = () => reply(403, null);
const of = <T extends StreamLine["type"]>(lines: StreamLine[], type: T) => lines.find((l) => l.type === type) as Extract<StreamLine, { type: T }> | undefined;
const said = (answer: FullAnswer, id: "legal" | "domains") => answer.sources![id].map((s) => `${s.state}: ${s.said}`);
const legalOf = (answer: FullAnswer) => { const { legal } = answer.checks; assert.ok(legal.state === "answered"); return legal.facts; };

test("T1 both registers answer, and the record names each with its service and the place that the search gave it", async () => {
  const answer = await (await world()).json();
  assert.deepEqual(said(answer, "legal"), ["answered: GLEIF, asked through gleif", "answered: UK Companies House, read by firecrawl, number 2 in the order of Produck's search and the first that can do it"]);
  assert.deepEqual(answer.sources!.legal[1], { source: "UK Companies House", state: "answered", service: "firecrawl", offered: FIRST, place: 2, said: "UK Companies House, read by firecrawl, number 2 in the order of Produck's search and the first that can do it" });
  assert.deepEqual([answer.verdict.restsOn, answer.followUps.lei], [6, undefined]);
  const again = await (await world()).json("Zuvaqen");
  assert.deepEqual(again.sources, answer.sources);
});

test("T2 GLEIF fails twice and the UK register answers: the check is answered, and only the UK register says that there is no company", async () => {
  const w = await world({ gleifFails: true, lei: down, registrar: "free" });
  const { lines, answer } = await w.check("name=Zuvaqen");
  assert.equal(answer.verdict.restsOn, 5);
  const uk = of(lines, "uk")!;
  assert.equal(uk.verdict.restsOn, 6);
  assert.ok(uk.check?.state === "answered" && uk.check.facts.unread === "the service had an error (500)" && uk.check.facts.entities.length === 0);
  assert.match(uk.verdict.lines.lacks, /GLEIF, the register of companies with an LEI, was not read\./);
  assert.ok(uk.verdict.notChecked.some((t) => t === "GLEIF, the register of companies with an LEI, was not read, so companies outside the UK are not checked."));
  const whole = await (await world({ gleifFails: true, lei: down, registrar: "free" })).json();
  assert.deepEqual(said(whole, "legal"), ["failed: GLEIF", "answered: UK Companies House, read by firecrawl, number 2 in the order of Produck's search and the first that can do it"]);
  assert.equal(w.sent.filter(isLei).length, MOST_ON_LEI, "once more as a page, and not again");
});

test("T3 the UK register fails and GLEIF answers: answered, and the UK register is named as not read", async () => {
  const answer = await (await world({ uk: down })).json();
  assert.deepEqual(said(answer, "legal"), ["answered: GLEIF, asked through gleif", "failed: UK Companies House"]);
  assert.deepEqual([answer.verdict.restsOn, legalOf(answer).unread], [6, undefined]);
  assert.ok(answer.verdict.notChecked.some((t) => t.startsWith("The company register covers only companies with an LEI")));
});

test("T4 both fail: not checked, and no part of the answer says that there is none", async () => {
  const answer = await (await world({ gleifFails: true, lei: down, uk: down, registrar: "free" })).json();
  assert.equal(answer.checks.legal.state, "failed");
  assert.deepEqual(answer.verdict.missing.map((m) => m.check), ["legal"]);
  assert.match(answer.verdict.line, /the company register could not be checked/);
  assert.notEqual(answer.verdict.advice, "Take it");
  assert.deepEqual(said(answer, "legal"), ["failed: GLEIF", "failed: UK Companies House"]);
  assert.doesNotMatch(JSON.stringify([answer.followUps.uk, answer.followUps.lei, answer.verdict.cells.legal]), /no company|no holder found|no registered/i);
});

test("T5 GLEIF as a page: read by the same reader at the address of its own service, a firm changes the advice with the reason, and what cannot be read is a failure", async () => {
  assert.equal(leiUrl("Tom & Co"), "https://api.gleif.org/api/v1/lei-records?filter%5Bentity.legalName%5D=Tom%20%26%20Co");
  const w = await world({ gleifFails: true, lei: (s) => page(s, gleif("ZUVAQEN AB", "ZUVAQEN HOLDING AB").replace(/([[\]_])/g, "\\$1")), registrar: "free" });
  const { lines, answer } = await w.check("name=Zuvaqen");
  assert.deepEqual([answer.looking, answer.verdict.shown], [{ lei: true, uk: true }, "No exact page found"]);
  const lei = of(lines, "lei")!;
  assert.ok(lei.result.state === "answered" && lei.check?.state === "answered");
  assert.deepEqual(lei.check.facts, { entities: [{ name: "ZUVAQEN AB", lei: "00000000000000000A11", active: true, country: "SE", url: "https://search.gleif.org/#/record/00000000000000000A11" }], total: 2, read: 2 });
  assert.deepEqual([lei.changed?.from, lei.changed?.to, lei.verdict.advice], ["No exact page found", "Look closer", "Look closer"]);
  assert.equal(lei.sources.legal[0]!.said, "GLEIF, read as a page by firecrawl, number 2 in the order of Produck's search and the first that can do it");
  assert.doesNotMatch(JSON.stringify(lines), /Invented Street/);
  assert.equal(w.sent.filter(isLei).length, 1);
  assert.match(basicLine(await w.json()), /GLEIF answered only as a page$/);
  const input = { name: parseName("Zuvaqen"), url: leiUrl("Zuvaqen") };
  const body = (text: string, url = input.url, statusCode = 200) => ({ data: { markdown: text, metadata: { statusCode, url } } });
  for (const bad of [body(""), body("Just a moment..."), body(gleif().slice(0, -5)), body('{"errors":[]}'), body(gleif(), leiUrl("Other")), body(gleif(), input.url, 429)]) assert.throws(() => leiPage.read(bad, input, way), { kind: "unreadable" }, JSON.stringify(bad));
  const unread = await (await world({ gleifFails: true, lei: (s) => page(s, "Just a moment...") })).json();
  assert.ok(unread.followUps.lei?.state === "failed" && legalOf(unread).unread);
  assert.equal(unread.sources!.legal[0]!.state, "failed");
  // It is asked only after a failure.
  const fine = await world();
  await fine.json();
  assert.equal(fine.sent.filter(isLei).length, 0);
});

test("T6 the registrar and the registry agree, and neither the advice nor the headline changes", async () => {
  const { lines, answer } = await (await world()).check("name=Zuvaqen");
  const registry = of(lines, "registry")!;
  assert.equal(registry.result.said, "Both say zuvaqen.com is registered: the registrar, and the .com registry since 14 August 2019, at Atom.com Domains LLC.");
  assert.deepEqual([registry.verdict, registry.changed], [undefined, undefined]);
  assert.deepEqual(registry.sources.domains.map((s) => s.said), ["the registrar, asked through vercel", "the .com registry, read by firecrawl, number 2 in the order of Produck's search and the first that can do it"]);
  assert.match(answer.verdict.line, /zuvaqen\.com cannot be registered/);
  const free = await world({ registrar: "free" });
  const one = await free.json();
  assert.deepEqual([free.sent.filter(isRegistry).length, one.followUps.registry, one.sources!.domains.length], [0, undefined, 1], "one that can be registered is not asked about");
});

test("T7 they differ: what each says, look again, and the .com never looks free", async () => {
  const answer = await (await world({ order: OTHERWISE, registry: (s) => page(s, NO_ENTRY) })).json();
  assert.equal(answer.followUps.registry!.said, "The two differ: the registrar says that zuvaqen.com cannot be registered, and the .com registry says that it has no entry for it. Look again before you count on either. We do not call it free.");
  assert.deepEqual([answer.verdict.cells.domains.state, answer.verdict.cells.domains.word, answer.verdict.advice], ["clash", "Cannot be registered", "Look closer"]);
  assert.doesNotMatch(JSON.stringify(answer.verdict), /zuvaqen\.com can be registered/);
});

test("T8 the registrar fails and the registry says registered: that is told, the other endings stay unknown, and the check stays missing", async () => {
  const w = await world({ registrar: "fails" });
  const { lines, answer } = await w.check("name=Zuvaqen");
  assert.deepEqual(answer.looking, { uk: true, registry: "zuvaqen.com" });
  const registry = of(lines, "registry")!;
  assert.equal(registry.result.said, "The .com registry says zuvaqen.com is registered since 14 August 2019, at Atom.com Domains LLC. The registrar gave no answer about it, and the registry says nothing about other endings.");
  assert.deepEqual([registry.changed?.from, registry.changed?.to], ["No exact page found", "Look closer"]);
  const { verdict } = registry;
  assert.equal(verdict!.line, "Look closer. zuvaqen.com is registered, says the .com registry, and no page with exactly this name was found, but domains could not be checked in full.");
  assert.deepEqual([verdict!.cells.domains.word, verdict!.missing.map((m) => m.check), verdict!.advice], ["Registered", ["domains"], "Look closer"]);
  const none = await (await world({ registrar: "fails", registry: (s) => page(s, NO_ENTRY), order: OTHERWISE })).json();
  assert.match(none.followUps.registry!.said, /^The \.com registry says that it has no entry for zuvaqen\.com, .+ That does not prove that it can be registered\.$/);
  assert.deepEqual([none.verdict.missing.map((m) => m.check), none.verdict.advice], [["domains"], "Look closer"]);
  assert.doesNotMatch(JSON.stringify(none.verdict), /zuvaqen\.com can be registered/);
});

test("T9 a 404 of the registry with a page, or an answer that cannot be read, is never free and never none", async () => {
  const input = { domain: "zuvaqen.com", url: registryUrl("zuvaqen.com") };
  for (const text of [NO_ENTRY, "404 Not Found"]) assert.throws(() => comRegistry.read({ data: { markdown: text, metadata: { statusCode: 404, url: input.url } } }, input, way), { kind: "unreadable" });
  for (const registrar of ["held", "fails"] as const) for (const registry of [(s: Sent) => page(s, NO_ENTRY, 404), down, (s: Sent) => page(s, "404 Not Found")]) {
    const answer = await (await world({ registrar, registry })).json();
    assert.equal(answer.followUps.registry!.state, "failed");
    assert.equal(answer.followUps.registry!.said, "Second source for .com. The registry gave us no answer we can read.");
    assert.doesNotMatch(JSON.stringify([answer.verdict, answer.followUps]), /zuvaqen\.com (?:can be registered|is free)|no entry for/);
    assert.equal(answer.verdict.cells.domains.state, registrar === "held" ? "clash" : "unknown");
    assert.equal(answer.sources!.domains[1]!.state, "failed");
  }
});

test("T10 the first page service fails and the next one answers, and the page says so", async () => {
  const answer = await (await world({ uk: (s) => (s.route_id.startsWith("firecrawl") ? down() : undefined) })).json();
  assert.equal(said(answer, "legal")[1], "answered: UK Companies House, read by tavily, number 4 in the order of Produck's search, after firecrawl had failed");
  assert.equal(answer.sources!.legal[1]!.insteadOf, "firecrawl");
});

test("T11 another order of the search leads to another service, for both checks", async () => {
  const used = async (order: string[], name: string) => { const w = await world({ order }); const a = await w.json(name); return [a.sources!.legal[1]!, a.sources!.domains[1]!].map((s) => [s.service, s.place, s.offered]); };
  assert.deepEqual(await used(FIRST, "Zuvaqen"), Array(2).fill(["firecrawl", 2, FIRST]));
  assert.deepEqual(await used(OTHERWISE, "Marl"), Array(2).fill(["tavily", 1, OTHERWISE]));
});

test("T12 too little left: the registry goes first, then GLEIF as a page, then the UK register, and nothing that ran before", async () => {
  const given: Given = { gleifFails: true };
  const first = await world(given);
  await first.check("name=Zuvaqen");
  const isLate = (s: Sent) => isUk(s) || isRegistry(s) || isLei(s) || /^https:\/\/[\w-]+\.com\/$/.test(s.body?.url ?? "");
  const before = first.sent.filter((s) => PAID.test(s.route_id) && !isLate(s));
  const all = MOST_ON_COM + MOST_ON_UK + MOST_ON_LEI + MOST_ON_REGISTRY;
  for (const [left, ...ran] of [[all, true, true, true], [all - 1, true, true, false], [all - 2, true, false, false], [all - 3, false, false, false]] as const) {
    const w = await world(given, { limits: { daily: 1000, event: 1000, visitor: DEFAULTS.visitorPlain + before.length + left } });
    const { lines } = await w.check("name=Zuvaqen");
    assert.deepEqual([w.sent.some(isUk), w.sent.some(isLei), w.sent.some(isRegistry)], ran, `${left} left`);
    assert.equal(of(lines, "com")?.result.state, "answered", `${left} left`);
    assert.equal(w.sent.filter((s) => PAID.test(s.route_id) && !isLate(s)).length, before.length, "what ran before runs still");
    const lei = of(lines, "lei")!.result;
    if (!ran[1]) assert.ok(lei.state === "failed" && lei.notRun && /can take up to/.test(lei.why));
  }
  // A comparison has the first source of each check alone, and claims no other.
  const several = await world(given);
  const text = await (await fetch(`${several.base}/api/shortlist?names=Zuvaqen,Marl`, { headers: { "x-visitor": "203.0.113.1" } })).text();
  assert.deepEqual([several.sent.some((s) => isUk(s) || isLei(s) || isRegistry(s)), /Companies House|\.com registry|"sources"/.test(text)], [false, false]);
});

test("T13 in a real browser both tiles name two sources and the service that the search picked, each in its own tile; and a register that answers late completes its check", { skip: found ? false : "no Chromium is installed here" }, async () => {
  const tab = await browser();
  const until = async (what: string) => { for (let i = 0; i < 400; i++) { if (await tab.js(`(document.getElementById("basic-fold").open = true, ${what})`)) return; await pause(25); } assert.fail(`never: ${what}; the page says: ${await tab.js("document.querySelector('main').innerText.slice(0, 2500)")}`); };
  const text = (id: string, part = ".body") => tab.js(`document.querySelector('[data-check="${id}"] ${part}').innerText`) as Promise<string>;
  try {
    for (const width of [1280, 375]) {
      const w = await world();
      await tab.open(`${w.base}/?name=Ghostty`, width);
      await until(`/Both say/.test(document.querySelector('[data-check="domains"]')?.innerText ?? "") && /Companies House, read by/.test(document.querySelector('[data-check="legal"]').innerText)`);
      assert.match(await text("legal"), /^Answered: GLEIF, asked through gleif; UK Companies House, read by firecrawl, number 2 in the order of Produck's search and the first that can do it\./);
      assert.match(await text("domains"), /^Answered: the registrar, asked through vercel; the \.com registry, read by firecrawl, number 2 in the order of Produck's search and the first that can do it\.[\s\S]*Both say ghostty\.com is registered: the registrar, and the \.com registry since 14 August 2019, at Atom\.com Domains LLC\. Source/);
      assert.match(await text("legal"), /exactly this name in GLEIF[\s\S]*UK companies\s+No company with exactly this name among the 1 result we read/);
      assert.equal(await tab.js("document.documentElement.scrollWidth <= innerWidth"), true);
      await tab.js(`document.querySelectorAll(".tile details").forEach((d) => { d.open = true; })`);
      for (const id of ["legal", "domains"]) assert.match(await text(id, ".trail"), /It returned, best first: notion, firecrawl, parallel, tavily, exa, spotify, jina\s+Chose firecrawl/, id);
    }
    const w = await world({ gleifFails: true, registrar: "free", lei: async () => { await pause(900); return down(); }, uk: async () => { await pause(500); return undefined; } });
    await tab.open(`${w.base}/?name=Zuvaqen`, 375);
    await until(`/We are still to ask it once more, as a page/.test(document.querySelector('[data-check="legal"]')?.innerText ?? "")`);
    assert.match(await text("legal"), /Reason: the service had an error \(500\)/);
    await until(`/We asked GLEIF once more/.test(document.querySelector('[data-check="legal"]').innerText)`);
    const legal = await text("legal");
    assert.match(legal, /^Answered: UK Companies House, read by firecrawl, number 2 in the order of Produck's search and the first that can do it\. Not read: GLEIF\.\s+GLEIF, the register of companies with an LEI, was not read: the service had an error \(500\)\. So nothing is said of it\.\s+We asked GLEIF once more, as a page, and that gave no answer we can read: /);
    assert.match(legal, /UK companies\s+No company with exactly this name/);
    assert.doesNotMatch(legal, /still to/);
    assert.equal(await tab.js(`document.getElementById("uk-changed").innerText`), "The company register is answered after all, by UK Companies House.");
    assert.match(await tab.js(`document.getElementById("not-line").innerText`), /companies outside the UK/);
    assert.doesNotMatch(await tab.js(`document.getElementById("verdict").innerText + document.getElementById("lacks").innerText`), /company register could not/);
    const line = await tab.js(`document.getElementById("basic-line").innerText`) as string;
    assert.match(line, /could not be checked: GLEIF|GLEIF could not be checked/);
    assert.doesNotMatch(line, /company register/);
  } finally {
    await tab.close();
  }
});
