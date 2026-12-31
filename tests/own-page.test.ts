/** A page of a firm's own website is quoted, and makes the firm a software firm only when the page says so itself. All names but the recorded ones are invented. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseName } from "../src/names.ts";
import { judge, type Verdict } from "../src/verdict.ts";
import { reply, type Sent, setup } from "./helpers.ts";

interface Firm { domain?: string; path?: string; title?: string; /** The encyclopedia's article. */ article?: string; /** An item of its list of meanings. */ listed?: string; /** The name in the company record. */ named?: string }
/** The company Velmora, with one page of its own website in the web search. */
async function firm({ domain = "velmora.shop", path = "", title = "Velmora", article, listed, named = "Velmora" }: Firm): Promise<Verdict> {
  const summary = (description: string, type = "standard") => reply(200, { type, title: "Velmora", description, extract: `Velmora is a ${description.toLowerCase()}.`, content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Velmora" } } });
  const { checker } = setup({ override: (s: Sent) => {
    if (s.route_id.includes("/page/summary/")) return s.path_params.title === "Velmora" && (article || listed) ? summary(article ?? "", listed ? "disambiguation" : "standard") : reply(404, null);
    if (s.route_id.includes("/page/html/")) return listed ? reply(200, `<html><head><meta property="mw:PageProp/disambiguation"/></head><body><ul><li>${listed}</li></ul></body></html>`) : reply(404, null);
    if (s.route_id.startsWith("companyenrich")) return reply(200, { companies: [{ name: named, domain }] });
    if (/^(tavily|exa):/.test(s.route_id) && !s.body.includeDomains && !s.body.include_domains) return reply(200, { results: [{ title, url: `https://${domain}/${path}` }] });
    if (s.route_id.startsWith("vercel")) return reply(200, { results: s.body.domains.map((domain: string) => ({ domain, available: false })) });
    return undefined;
  } });
  return judge(await checker.check(parseName("Velmora")));
}
const company = (v: Verdict) => v.reasons.find((r) => r.check === "companies")!;

test("OP1 a shop that writes of its online shop is no software firm, in English and in Portuguese", async () => {
  for (const title of ["Velmora launches its online shop", "Velmora lança loja online integrada", "Velmora: digital platform and web store", "Velmora technology for sweets, download the catalogue", "Software engineer, Velmora careers"]) for (const domain of ["velmora.shop", "velmora.com"]) {
    const verdict = await firm({ title, domain, path: "news" });
    const { level, text, aside } = company(verdict);
    assert.deepEqual([level, text, aside], ["clash", `The company Velmora is on ${domain}`, "The source does not say a company's trade."], title);
    assert.notEqual(verdict.label, "Avoid", title);
  }
});

test("OP2 an address with /download makes no software firm, nor does a file among the documents", async () => {
  for (const path of ["download/brochure.pdf", "download", "download/", "docs/brochure.pdf"]) {
    const verdict = await firm({ path, title: "Velmora brochure" });
    assert.deepEqual([company(verdict).level, company(verdict).text], ["clash", "The company Velmora is on velmora.shop"], path);
  }
});

test("OP3 a trade that the encyclopedia tells wins over any page of the firm", async () => {
  const app = { title: "The Velmora app", path: "docs/app" };
  for (const world of [
    ...["Swedish furniture company", "automotive company", "retail company", "coffeehouse chain", "drugstore chain", "Swiss watchmaker", "bakery", "dairy cooperative", "hospital in Berlin"].map((article) => ({ article })),
    ...["Pharmaceutical company", "Swiss food company", "Swiss chemical company", "French hotel group"].map((trade) => ({ listed: `Velmora, a ${trade}` })),
    { article: "Online furniture retailer" }, { article: "Maker of sweets" },
    { listed: "Velmora, a furniture company in Lisbon" }, { listed: "Velmora Group, a furniture company in Lisbon", named: "Velmora Group", domain: "velmora.com" },
  ]) {
    const { level, text } = company(await firm({ ...app, ...world }));
    assert.deepEqual([level, /titled/.test(text)], ["clash", false], JSON.stringify(world));
  }
  // Words that tell no trade, and software, stop nothing.
  for (const article of ["American company", "Software company", "Technology company", "American multinational technology company", "Privately held German company", "Company", "Communication protocol"]) assert.equal(company(await firm({ ...app, article })).level, "strong", article);
});

test("OP4 a firm whose own page says that it is software stays a strong holder, and the page is quoted", async () => {
  for (const [title, path] of [["Velmora app for teams", "home"], ["Download our software | Velmora", "download"], ["Velmora API", "reference"], ["Velmora SDK for Go", "go"], ["Velmora developer documentation", "start"], ["Getting started", "docs/start"], ["What is new", "changelog"]] as const) {
    const verdict = await firm({ title, path, domain: "velmora.io" });
    assert.deepEqual([company(verdict).level, company(verdict).text, company(verdict).aside], ["strong", `The company Velmora is on velmora.io; a page of its own website is titled "${title}"`, undefined], title);
    assert.equal(verdict.label, "Avoid");
  }
});

test("OP5 an API is a substance beside ingredients, excipients and pharma: neither such a title nor the address /api makes a software firm", async () => {
  for (const firmOf of [
    { title: "Velmora API: active pharmaceutical ingredients", path: "products" }, { title: "Velmora APIs and excipients", path: "api" },
    { title: "Velmora APIs and excipients", path: "api", listed: "Velmora, an Indian pharmaceutical company" },
  ]) {
    const verdict = await firm({ ...firmOf, domain: "velmora.io" });
    assert.deepEqual([company(verdict).level, verdict.label === "Avoid"], ["clash", false], firmOf.title);
  }
  assert.equal(company(await firm({ title: "Velmora API: orders and invoices", path: "products" })).level, "strong");
});

test("OP6 a namesake's trade is not laid on a firm whose own title says software or SDK; what is told of that very firm is", async () => {
  for (const listed of ["Velmora, a furniture company in Lisbon", "Velmora, a clothing brand"]) for (const title of ["Velmora – accounting software", "Velmora SDK for Go"]) {
    const verdict = await firm({ title, domain: "velmora.io", listed });
    assert.deepEqual([company(verdict).level, verdict.label], ["strong", "Avoid"], `${listed}: ${title}`);
  }
  const { level } = company(await firm({ title: "Velmora – accounting software", domain: "velmora.com", named: "Velmora Group", listed: "Velmora Group, a furniture company in Lisbon" }));
  assert.equal(level, "clash");
});

test("OP7 plain words for software count, and a job, the reader's browser or a list of products does not", async () => {
  for (const title of ["Velmora, the open source database", "Velmora – open source password manager", "Velmora web browser", "Velmora – Browser extension for tabs", "The Velmora programming language", "Velmora Software Developer Kit", "Velmora – Software developer platform"]) {
    const verdict = await firm({ title, domain: "velmora.io" });
    assert.deepEqual([company(verdict).level, verdict.label], ["strong", "Avoid"], title);
  }
  for (const title of ["Software developer at Velmora", "Senior software developers wanted | Velmora", "Velmora: your browser is not supported", "Velmora product database"]) assert.equal(company(await firm({ title, domain: "velmora.io" })).level, "clash", title);
});
