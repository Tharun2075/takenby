/** What kind of thing an encyclopedia page is about, and what follows from it. */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { parseName } from "../src/names.ts";
import { needOf } from "../src/needs.ts";
import { encyclopediaPage, webMentions } from "../src/readers.ts";
import { judge, NO_MATCH } from "../src/verdict.ts";
import { reply, setup } from "./helpers.ts";
import { countRight } from "../scripts/measure-kinds.ts";

const page = (name: string, description: string, extract = "") =>
  ({ type: "standard", title: name, description, extract, content_urls: { desktop: { page: `https://en.wikipedia.org/wiki/${name}` } } });
const kind = (description: string, extract = "", name = "Acme") =>
  encyclopediaPage.read(page(name, description, extract), parseName(name), needOf("encyclopedia").ways[0]!).entry!.kind;

test("E1 when the description uses a noun we do not know, the first sentence decides", () => {
  assert.equal(kind("Online collaborative origami folder", "Acme is a collaborative web application for folding paper, with offline features."), "organisation");
  assert.equal(kind("", "Acme (stylized ACME) is an American, privately held company that sells anvils."), "organisation");
  assert.equal(kind("Pop-up book by A. Writer", "Acme is a children's novel by A. Writer."), "word");
});

test("E1 signs that something is made or run count when no noun is known", () => {
  for (const extract of ["Acme is an anvil configurator developed by Anvil Works.", "Acme is an outfitter for climbers headquartered in Oslo.", "Acme is a parcel locker scheme operated by the post."]) {
    assert.equal(kind("", extract), "made", extract);
  }
});

test("E1 a brand is a brand whatever it is a brand of, and a licence is a sign of something made", () => {
  assert.equal(kind("Brand of ice hockey players' tape"), "organisation");
  assert.equal(kind("Family of birds"), "unknown");
  assert.equal(kind("", "Acme is a knot simulator released under the MIT License."), "made");
});

test("E1 a name that leads to an entry with its maker before it is that product's own name", () => {
  const read = (title: string, extract: string) => encyclopediaPage.read(page(title, "", extract), parseName("Acme"), needOf("encyclopedia").ways[0]!).entry!;
  assert.equal(read("Bolt Acme", "Bolt Acme is a web browser made by Bolt.").exact, true);
  assert.equal(read("Bolt Acme River", "Bolt Acme River is a web browser.").exact, false, "a longer name");
  assert.equal(read("Mount Acme", "Mount Acme is a mountain.").exact, false, "not something made");
});

test("E1 a thing of unknown kind is not called an ordinary word", () => {
  assert.equal(kind("Shape-shifting quux", "Acme is a shape-shifting quux."), "unknown");
  assert.equal(kind("Software design pattern", "The Acme pattern is a software design pattern."), "unknown", "a pattern of software is not software");
  assert.equal(kind("Software development method"), "word");
});

test("E1 a common noun shows itself: it takes an article, or stands in lower case", () => {
  assert.equal(kind("Portable phone", "A handset is a portable phone.", "Handset"), "word");
  assert.equal(kind("Quarry product", "Marlstone is a product of quarries. Builders like marlstone for walls.", "Marlstone"), "word");
  // A name that is always written in lower case is no common noun for that.
  assert.equal(kind("Package manager", "acmepm is a software package developed by Acme. Many people use acmepm.", "Acmepm"), "organisation");
});

const URL_ = "https://source.example/";
async function verdictFor(entry: ReturnType<typeof page>, over: { firm?: boolean; com?: boolean; list?: string } = {}) {
  const { checker } = setup({ override: (s) => {
    if (s.route_id.includes("/page/summary/")) return reply(200, entry);
    if (s.route_id.includes("/page/html/")) return over.list ? reply(200, over.list) : reply(404, null);
    if (over.firm && s.route_id.startsWith("gleif")) {
      return reply(200, { meta: { pagination: { total: 1 } }, data: [{ id: "A".repeat(20), attributes: { entity: { legalName: { name: "ZUVAQEN LTD" }, status: "ACTIVE", legalAddress: { country: "GB" } } } }] });
    }
    if (over.com && s.route_id.startsWith("vercel")) return reply(200, { results: s.body.domains.map((domain: string) => ({ domain, available: false })) });
    return undefined;
  } });
  const answer = await checker.check(parseName("Zuvaqen"));
  return { answer, verdict: judge(answer) };
}
const MADE = page("Zuvaqen", "Parcel locker scheme", "Zuvaqen is a parcel locker scheme operated by the post.");

test("E2 firm, .com and an entry about a made thing are one strong holder together, and weak ones apart", async () => {
  const strong = (v: ReturnType<typeof judge>) => v.reasons.filter((r) => r.level === "strong");
  const all = (await verdictFor(MADE, { firm: true, com: true })).verdict;
  assert.equal(all.label, "Avoid");
  assert.equal(strong(all).length, 1);
  assert.match(strong(all)[0]!.text, /Zuvaqen is listed in the encyclopedia: Parcel locker scheme.*ZUVAQEN LTD.*zuvaqen\.com/);
  for (const part of [{ firm: true }, { com: true }, {}]) {
    assert.equal((await verdictFor(MADE, part)).verdict.label, "Crowded", JSON.stringify(part));
  }
});

test("E2 a firm called after an ordinary word, or after something of unknown kind, is not strong for that", async () => {
  for (const entry of [page("Zuvaqen", "Soft stone", "A zuvaqen is a soft stone."), page("Zuvaqen", "Shape-shifting quux", "Zuvaqen is a shape-shifting quux.")]) {
    const { verdict } = await verdictFor(entry, { firm: true, com: true });
    assert.equal(verdict.label, "Crowded");
    assert.ok(!verdict.reasons.some((r) => r.level === "strong"));
  }
});

test("E3 an entry of unknown kind is named with its description, and never as an ordinary word", async () => {
  const list = `<html><head><title>x</title><meta property="mw:PageProp/disambiguation"></head><body><ul><li>Zuvaqen, a river</li></ul></body></html>`;
  const { verdict } = await verdictFor(page("Zuvaqen", "Shape-shifting quux", "Zuvaqen is a shape-shifting quux."), { list });
  const reason = verdict.reasons.find((r) => r.check === "encyclopedia")!;
  assert.equal(reason.text, "Zuvaqen is listed in the encyclopedia: Shape-shifting quux");
  assert.equal(verdict.label, NO_MATCH);
  assert.doesNotMatch(JSON.stringify(verdict), /already a word|no company or product/i);
  assert.match(readFileSync(new URL("../web/app.ts", import.meta.url), "utf8"), /everyday[^\n]*No company or product is listed there/, "the page says it only for ordinary words");
});

test("E3 a name that leads to a page which never mentions it is told as that, when we know the route", async () => {
  const { answer, verdict } = await verdictFor(page("Teapot", "Vessel for tea", "A teapot is a vessel for tea."));
  assert.equal(answer.checks.encyclopedia.state, "answered");
  assert.match(verdict.reasons.find((r) => r.check === "encyclopedia")!.text, /^Leads to the subject Teapot: Vessel for tea$/);
});

test("E4 methods and patterns of software are not organisations in web titles either", () => {
  const entry = (title: string) => webMentions.read({ results: [{ title, url: `https://en.wikipedia.org/wiki/${title.replaceAll(" ", "_")}` }, { title: "x", url: URL_ }] }, parseName("Acme"), needOf("web").ways[0]!).entry;
  for (const no of ["Acme (software development method)", "Acme (software design pattern)", "Acme (online community)"]) assert.equal(entry(no), null, no);
  for (const yes of ["Acme (company)", "Acme (software)", "Acme (search engine)", "Acme (bank)"]) assert.ok(entry(yes), yes);
});

test("E5 the 60 names written down before: how many come out right", { skip: !existsSync(new URL("fixtures/kinds.json", import.meta.url)) }, (t) => {
  const { products, ordinary } = countRight();
  t.diagnostic(`products right: ${products.right} of ${products.of}; wrong: ${products.wrong.join(", ")}`);
  t.diagnostic(`ordinary words right: ${ordinary.right} of ${ordinary.of}; wrong: ${ordinary.wrong.join(", ")}`);
  const documented = JSON.parse(readFileSync(new URL("fixtures/kinds-names.json", import.meta.url), "utf8"));
  assert.deepEqual([products.of, ordinary.of], [documented.products.length, documented.ordinary.length]);
});
