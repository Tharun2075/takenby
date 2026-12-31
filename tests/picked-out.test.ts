/** What we did not recognise in an answer is told as that, and never as "there is none". All names and answers are invented. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { noCompany, stepSaid } from "../src/page-lines.ts";
import { parseName } from "../src/names.ts";
import { judgeReadBack } from "../src/place-rule.ts";
import { companiesByName, legalRegister, meaningsPage, missingPage } from "../src/readers.ts";
import { needOf } from "../src/needs.ts";
import { judge } from "../src/verdict.ts";
import { browser, found, pause } from "./browser.ts";
import { reply, type Sent, setup } from "./helpers.ts";
import { invented } from "./holders.ts";

const skip = found ? false : "no Chromium is installed here";
const NAME = parseName("Zuvaqen");
const WIKI = "https://en.wikipedia.org/wiki/";
/** Each of them is a product, and our reading keeps none of them. */
const DROPPED = ["Zuvaqen Motors Zuvaqen, a 2007 semi-trailer truck", "Zuvaqen Code, its monospaced font", "Zuvaqen (board game), 2021"];
const start = (title: string, items: string[]) => `<html><head><title>${title}</title><meta property="mw:pageId" content="1"/></head><body><ul>${items.map((i) => `<li>${i}</li>`).join("")}`;
const whole = (title: string, items: string[]) => reply(200, `${start(title, items)}</ul><meta property="mw:PageProp/disambiguation"/></body></html>`);
const cut = (title: string, items: string[]) => ({ result: { status: 200, headers: {}, body: `${start(title, items)}<li>Zuvaqen (com`, body_truncated: true, validation_warnings: [] }, error: null });
/** The bare name is an ordinary word with a list beside it, or the list itself. */
const ENTRIES = [
  ["Zuvaqen (disambiguation)", { type: "standard", description: "Soft stone", extract: "A zuvaqen is a soft stone." }],
  ["Zuvaqen", { type: "disambiguation", description: "Topics referred to by the same term", extract: "Zuvaqen may refer to:" }],
] as const;
const OLD = /No company or product is listed|names no company|is listed there/;
const NEW = /We picked out no company or product from /;

/** The tile of the encyclopedia as a visitor sees it, and the links in the paragraph that has the sentence. */
async function tileWith(entry: object, list: unknown): Promise<{ said: string; links: string[]; listed: string[] }> {
  const w = await invented({ limits: { daily: 1000, event: 1000, visitor: 1000 }, override: ({ route_id: route, path_params: params }: Sent) =>
    route.includes("/page/html/") ? list
      : route.includes("/page/summary/") ? (params.title === "Zuvaqen" ? reply(200, { ...entry, title: "Zuvaqen", content_urls: { desktop: { page: `${WIKI}Zuvaqen` } } }) : reply(404, {})) : undefined });
  const page = await browser();
  try {
    await page.open(`${w.base}/?name=Zuvaqen`, 1280);
    const done = `document.getElementById("lines").getClientRects().length > 0 && document.querySelector('[data-check="encyclopedia"] .article') !== null`;
    for (let i = 0; !(await page.js(done)); i++) { assert.ok(i < 400, "the check never ended"); await pause(25); }
    return await page.js(`(() => { const tile = document.querySelector('[data-check="encyclopedia"]'); return {
      said: tile.textContent, listed: [...tile.querySelectorAll(".listed li")].map((li) => li.textContent),
      links: [...tile.querySelectorAll("p")].filter((p) => p.textContent.includes("picked out")).flatMap((p) => [...p.querySelectorAll("a")].map((a) => a.href)) }; })()`);
  } finally {
    await page.close();
    w.close();
  }
}

test("PO1 a list whose items we do not recognise: the page says that we picked out none, with a link to the list, and never that none is listed", { skip }, async () => {
  for (const [title, entry] of ENTRIES) {
    const { said, links, listed } = await tileWith(entry, whole(title, DROPPED));
    assert.ok(said.includes(`We picked out no company or product from ${title}. That does not prove that there is none.`), said);
    assert.doesNotMatch(said, OLD);
    assert.deepEqual([links.map((l) => decodeURIComponent(l)), listed], [[`${WIKI}${title.replaceAll(" ", "_")}`], []]);
  }
});

test("PO2 the same for a list that arrived only in part", { skip }, async () => {
  for (const [title, entry] of ENTRIES) {
    const { said, links, listed } = await tileWith(entry, cut(title, DROPPED));
    assert.ok(said.includes(`the list ${title} arrived only in part. We picked out no company or product from the part that arrived, which does not prove that there is none.`), said);
    assert.doesNotMatch(said, OLD);
    assert.equal(said.match(/picked out/g)!.length, 1, "it is said once");
    assert.deepEqual([links.map((l) => decodeURIComponent(l)), listed], [[`${WIKI}${title.replaceAll(" ", "_")}`], []]);
  }
});

test("PO3 a list with a company that we recognise shows it, and not the sentence, whole or in part", { skip }, async () => {
  const [title, entry] = ENTRIES[0];
  for (const list of [whole, cut]) {
    const { said, listed } = await tileWith(entry, list(title, [...DROPPED, "Zuvaqen Foods, a food company"]));
    assert.deepEqual(listed, ["Zuvaqen Foods, a food company"]);
    assert.doesNotMatch(said, NEW);
    assert.doesNotMatch(said, OLD);
  }
});

test("PO4 where there is no list, or the entry is no ordinary word, the sentence is not there, as before", { skip }, async () => {
  const [title, entry] = ENTRIES[0];
  for (const [about, list] of [[entry, reply(404, {})], [{ type: "standard", description: "Shape-shifting quux", extract: "Zuvaqen is a shape-shifting quux." }, whole(title, DROPPED)]] as const) {
    const { said } = await tileWith(about, list);
    assert.doesNotMatch(said, NEW);
    assert.doesNotMatch(said, OLD);
  }
});

test("PO5 the other sentences about an answer that we read say what we did, where our reading can miss something", async () => {
  const [usual, spare] = needOf("companies").ways;
  // A company whose legal form we do not know, in the register and at the company service.
  const register = legalRegister.read({ meta: { pagination: { total: 1 } }, data: [{ id: "A".repeat(20), attributes: { entity: { legalName: { name: "Zuvaqen Limited Liability Company" }, status: "ACTIVE", legalAddress: { country: "US" } } } }] }, NAME, needOf("legal").ways[0]!);
  assert.deepEqual(register.entities, []);
  const companies = companiesByName.read({ companies: [{ name: "Zuvaqen Inc.", domain: "getzuvaqen.com" }] }, NAME, usual!);
  assert.equal(noCompany(companies), "We found no company with exactly this name.");
  // An answer whose pages do not say in the way we read that they are companies.
  assert.throws(() => companiesByName.read({ results: [{ title: "Zuvaqen Ltd, a maker of soups", url: "https://soups.example/", entities: null }] }, NAME, spare!), /^CallError: we picked out no company from the answer, which does not prove/);
  // A company whose website stands on a deeper page.
  const { checker } = setup({ override: (s) => (s.route_id.startsWith("exa:") && s.body.category !== undefined ? reply(200, { results: [{ title: "Zuvaqen", url: "https://zuvaqen.com/en/home", entities: [{ type: "company", properties: { name: "Zuvaqen" } }] }] }) : s.route_id.startsWith("companyenrich:") ? reply(401, null) : undefined) });
  const { reasons } = judge(await checker.check(NAME));
  assert.equal(reasons.find((r) => r.check === "companies")!.text, "There is a company called Zuvaqen. We picked out no website of its own from the source");
  // A list of meanings in words that we do not know.
  const wiki = needOf("encyclopedia").ways.find((way) => way.needs.includes("contents"))!;
  assert.throws(() => meaningsPage.read({ results: [{ title: "Zuvaqen", url: `${WIKI}Zuvaqen`, text: "Zuvaqen is the name of several things:\n- Zuvaqen Motors Zuvaqen, a 2007 truck" }] }, { name: NAME, plain: "Zuvaqen", listed: true }, wiki), /we picked out no list of meanings from the results of a search, which does not prove/);
  // A page about the firm, titled in another way.
  assert.equal(missingPage.read({ results: [{ title: "Zuvaqen Limited Liability Company, a profile", url: "https://firms.example/zuvaqen" }] }, { id: "legal", name: NAME }, needOf("legal").ways[0]!).page, null);
  // Only the title and the first heading of a page are read.
  const back = judgeReadBack({ status: 200, url: "https://lampsite.example/1", title: "Lamps", heading: "Lamps" }, NAME, "lampsite.example", false);
  assert.deepEqual(back, { works: false, why: "we did not find exactly this name in the page's title or first heading" });
  // A website that came up for one of the three words is left out.
  const sites = { state: "answered", kind: "lamp", words: ["a", "b", "c"], of: 3, sites: [], more: 0 } as unknown as Parameters<typeof stepSaid>[1]["sites"];
  assert.match(stepSaid("Zuvaqen", { sites, places: [] }, []), /and picked out no website that lists such things\. That does not mean that nobody uses Zuvaqen\./);
});

test("PO6 an entry whose title says its trade is not told as one that does not say it", async () => {
  const { checker } = setup({ override: (s) => (/company, product or app/.test(s.body?.query ?? "") ? reply(200, { results: [{ title: "Zuvaqen (bank)", url: `${WIKI}Zuvaqen_(bank)`, content: "x", text: "x" }] }) : undefined) });
  assert.equal(judge(await checker.check(NAME)).reasons.find((r) => r.check === "web")!.aside, "We picked out no trade from the title of the entry.");
});

/** All the text of a verdict, for a name whose answers are changed by `override`. */
async function toldOf(override: (sent: Sent) => unknown) {
  const { checker } = setup({ override });
  const verdict = judge(await checker.check(NAME));
  return { verdict, all: JSON.stringify(verdict) };
}

test("PO7 who runs a page is not looked for, and the page may say it in its title", async () => {
  for (const title of ["Zuvaqen | Quillon Lamps Ltd", "Zuvaqen - a product of Bergmann GmbH"]) {
    const { all } = await toldOf((s) => (/company, product or app/.test(s.body?.query ?? "") ? reply(200, { results: [{ title, url: "https://quillon.example/lamps", content: "x", text: "x" }] }) : undefined));
    assert.ok(all.includes(title), all);
    assert.ok(all.includes("We did not look for who runs these pages."), all);
    assert.doesNotMatch(all, /does not say who runs/);
  }
});

test("PO8 whether the entry, the company and the domain have one owner is not checked, and the entry may say it", async () => {
  const { verdict, all } = await toldOf((s) => {
    if (s.route_id.includes("/page/summary/")) return s.path_params.title === "Zuvaqen" ? reply(200, { type: "standard", title: "Zuvaqen", description: "Parcel locker scheme", extract: "Zuvaqen is a parcel locker scheme developed by Zuvaqen Ltd, which owns the website zuvaqen.com.", content_urls: { desktop: { page: `${WIKI}Zuvaqen` } } }) : reply(404, null);
    if (s.route_id.startsWith("gleif")) return reply(200, { meta: { pagination: { total: 1 } }, data: [{ id: "A".repeat(20), attributes: { entity: { legalName: { name: "ZUVAQEN LTD" }, status: "ACTIVE", legalAddress: { country: "GB" } } } }] });
    return s.route_id.startsWith("vercel") ? reply(200, { results: s.body.domains.map((domain: string) => ({ domain, available: false })) }) : undefined;
  });
  assert.equal(verdict.reasons[0]!.aside, "We did not check whether the entry, the company and the domain belong to the same owner.");
  assert.doesNotMatch(all, /do not say whether/);
});

test("PO9 the spare for companies may say a trade that we do not read; the usual service gives none, so there the sentence stays", async () => {
  const asideOf = async (url: string, usual: boolean) => {
    const { verdict } = await toldOf((s) => (s.route_id.startsWith("companyenrich:") ? (usual ? reply(200, { companies: [{ name: "Zuvaqen", domain: new URL(url).hostname }] }) : reply(401, null))
      : s.route_id.startsWith("exa:") && s.body.category !== undefined ? reply(200, { results: [{ title: "Zuvaqen | Bakery in Ohio", url, entities: [{ type: "company", properties: { name: "Zuvaqen" } }] }] }) : undefined));
    return verdict.reasons.find((r) => r.check === "companies")!.aside;
  };
  // With a website of its own, on the name's .com and elsewhere, and without one.
  for (const url of ["https://zuvaqen.com/", "https://zuvaqenbakes.com/", "https://zuvaqen.com/en/home"]) assert.equal(await asideOf(url, false), "We picked out no trade from the answer.", url);
  for (const url of ["https://zuvaqen.com/", "https://zuvaqenbakes.com/"]) assert.equal(await asideOf(url, true), "The source does not say a company's trade.", url);
});
