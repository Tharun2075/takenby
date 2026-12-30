/**
 * Three small faults that a reviewer found in step-7b: a title with a kind that has only one form, a lost search for websites
 * that the advice did not name, and living things called former. Names are invented, but for a plain word read as a name.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import type { PlaceResult } from "../src/facts.ts";
import { isNameWithKind, oneKind, sitesSaid,whatPageSays } from "../src/kind.ts";
import { wasOne } from "../src/meanings.ts";
import { parseName } from "../src/names.ts";
import { judge } from "../src/verdict.ts";
import { reply, type Sent, setup } from "./helpers.ts";

const siteOf = (s: Sent): string | undefined => (s.body?.includeDomains ?? s.body?.include_domains)?.[0];
const paid = (s: Sent) => /^(exa|tavily|firecrawl|companyenrich):/.test(s.route_id);
const isExample = (s: Sent) => / called /.test(s.body?.query ?? "");

/** Nobody holds the name, but for one page on a website that was found for the kind. */
const nowhere = (s: Sent): unknown => {
  if (s.route_id.startsWith("vercel")) return reply(200, { results: s.body.domains.map((domain: string) => ({ domain, available: true, price: 11, renewalPrice: 11, years: 1, premium: false })) });
  if (s.route_id.startsWith("wikipedia")) return reply(404, {});
  if (s.route_id.startsWith("gleif")) return reply(200, { data: [], meta: { pagination: { total: 0 } } });
  if (s.route_id.startsWith("github")) return reply(200, { total_count: 0, items: [] });
  if (s.route_id.startsWith("companyenrich")) return reply(200, { companies: [] });
  return paid(s) ? reply(200, { results: [] }) : undefined;
};
async function onShelf(name: string, kind: string, title: string, content?: string) {
  const cache = new AnswerCache();
  cache.set(`sites:${kind.toLowerCase()}`, { words: ["orchard", "ribbon", "kettle"], service: "exa", routeId: "exa:post:/search", sites: [{ site: "shelf.example", times: 3 }] }, 24);
  const url = `https://shelf.example/x/${name.toLowerCase()}-1`;
  const { checker, sent } = setup({ cache, override: (s) => {
    if (siteOf(s) === "shelf.example") return reply(200, { results: [{ title, url, ...(content && { content }) }] });
    if (s.route_id.startsWith("firecrawl") && s.body.url === url) return reply(200, { success: true, data: { markdown: `# ${name}`, metadata: { statusCode: 200, title, url } } });
    return nowhere(s);
  } });
  const answer = await checker.check(parseName(name), undefined, [], { kind });
  const verdict = judge(answer);
  const all = [verdict.line, verdict.rest, ...verdict.reasons.map((r) => r.text), ...sitesSaid(answer.sites!, name, answer.places!)].join("\n");
  return { verdict, all, place: answer.places![0] as Extract<PlaceResult, { state: "answered" }>, readAgain: sent.some((s) => s.route_id.startsWith("firecrawl")) };
}

// ---- 1 One word for one and for several ----------------------------------------

/** Name, kind, title. */
const SAME: [string, string, string][] = [
  ["Lisbon", "series", "Lisbon | Series"], ["Lisbon", "TV series", "Lisbon - TV Series - Shelf"], ["Lisbon", "software", "Lisbon | Software"], ["Lisbon", "chess", "Lisbon | Chess"],
  ["Lisbon", "tableware", "Lisbon: Tableware"], ["Lisbon", "species", "Lisbon | Species"], ["Lisbon", "software", "Lisbon on Shelf | Free Software"], ["Lisbon", "Series", "LISBON | SERIES"],
];

test("O82 a kind whose one form looks like its several form may be a shop's category too: the title is quoted, and the advice is to look closer", async () => {
  for (const [name, kind, title] of SAME) {
    const { verdict, all, place, readAgain } = await onShelf(name, kind, title);
    assert.equal(isNameWithKind(title, name, kind, "shelf.example"), true, title);
    assert.equal(verdict.line, `Look closer. shelf.example has a page titled "${title}". Look at it yourself.`);
    assert.equal(verdict.advice, "Look closer");
    assert.deepEqual([place.exact, place.readBack, readAgain], [false, null, false], title);
    assert.doesNotMatch(all, /already lists|exactly this name|clear holder|No page|mentions the name/, title);
  }
  // A text that uses the words without saying it of the name changes nothing.
  for (const content of ["Series set in Lisbon.", "Lisbon is a city. Our series are here.", "Is Lisbon a series?", "Lisbon is not a series.", "All of Lisbon is a series of hills.", "Lisbon, the home of a series", "Lisbon Nights is a series."]) {
    assert.equal((await onShelf("Lisbon", "series", "Lisbon | Series", content)).verdict.advice, "Look closer", content);
  }
});

test("O82 it stays one to avoid when the page's own text or title says that the name is one of the kind", async () => {
  const cases: [string, string, string?][] = [
    ["series", "Lisbon | Series", "Lisbon is a crime series set in the harbour. Watch it now."], ["series", "Lisbon | Series", "Home > Series\nLisbon is a Norwegian series by Ada Quill."],
    ["series", "Lisbon | Series", "Lisbon (TV series). Three seasons."], ["software", "Lisbon | Software", "Lisbon is free software for drawing."], ["software", "Lisbon | Software", "“Lisbon” is our new software."],
    ["series", "Lisbon | Series", "Lisbon, a crime series by Ada Quill, returns."], ["TV series", "Lisbon (TV series) | Shelf"], ["TV series", "Lisbon (2018 TV series)"], ["series", "Lisbon - A Series"], ["software", "Lisbon (software)"],
  ];
  for (const [kind, title, content] of cases) {
    const { verdict, place } = await onShelf("Lisbon", kind, title, content);
    assert.equal(verdict.line, `Avoid. shelf.example already lists ${oneKind(kind)} called Lisbon.`, `${title} / ${content}`);
    assert.ok(place.exact && place.titled?.kind && place.readBack?.state === "answered", title);
  }
});

test("O82 what tells one from several, or names only itself, reads as before", () => {
  const says = (title: string, kind: string) => whatPageSays([title], new URL("https://shelf.example/zuvaqen-1"), { name: "Zuvaqen", kind, place: "shelf.example" });
  for (const [kind, title] of [["font", "Zuvaqen | Font"], ["podcast", "Zuvaqen - Podcast | Shelf"], ["bus", "Zuvaqen | Bus"]] as const) assert.deepEqual(says(title, kind), { exact: true, kind: true }, title);
  for (const kind of ["series", "software"]) assert.deepEqual(says("Zuvaqen", kind), { exact: true, kind: false });
  assert.deepEqual(says("Zuvaqen | Fonts", "font"), { exact: false, kind: false });
});

// ---- 2 A lost search for websites ----------------------------------------------

test("PG16 a search for websites that got no answer is named in the advice, in the same sentence as \"no exact page found\"", async () => {
  const run = async (lost: number, com = true) => {
    const asked: string[] = [];
    const { checker } = setup({ override: (s) => {
      if (isExample(s)) {
        if (!asked.includes(s.body.query)) asked.push(s.body.query);
        return asked.indexOf(s.body.query) < lost ? reply(500, null) : reply(200, { results: [{ title: "x", url: "https://zindlebarn.example/x" }] });
      }
      if (!com && s.route_id.startsWith("vercel")) return reply(200, { results: s.body.domains.map((domain: string) => ({ domain, available: false })) });
      return nowhere(s);
    } });
    return judge(await checker.check(parseName("Zuvaqena"), undefined, [], { kind: "zindle" }));
  };
  const [whole, one, all, gone] = await Promise.all([run(0), run(1), run(3), run(1, false)]);
  assert.match(whole.line, /^No exact page found\./);
  assert.equal(whole.advice, "Take it");
  assert.equal(one.line, "No exact page found, but 1 of the 3 searches for websites got no answer.");
  assert.equal(one.advice, "Look closer", "with a gap at the websites nobody can say take it");
  assert.match(one.rest, /^All 6 checks answered\./);
  assert.match(all.line, /^No exact page found, but websites for “zindle” (?:could not be|were not) checked\.$/);
  assert.match(gone.line, /zuvaqena\.com cannot be registered, and no page with exactly this name was found, but 1 of the 3 searches for websites got no answer\.$/);
});

// ---- 3 What only tells of the past ---------------------------------------------

test("O83 a living thing is not called former: the sentence says still, tells one event, or its first verb is another", () => {
  for (const extract of [
    "Zuvaqen, known for its lamps, was a sponsor in 2012 and still sells them.", "Zuvaqen, known for its lamps, was a company of the year.", "Zuvaqen Inc. In 2003 was a hit.", "Zuvaqen. In 2003 was a hit.", "Zuvaqen In 2003 was a hit.",
    "Zuvaqen was the first to sell lamps and still does.", "Zuvaqen was the first to sell lamps.", "Zuvaqen was the first company to sell lamps in Norway.", "Zuvaqen was the only shop to open in 2012.",
    "Zuvaqen was a sponsor in 2012.", "Zuvaqen was a hit in Norway.", "Zuvaqen was a finalist of the 2012 prize.", "Zuvaqen was the winner in 2012.", "Zuvaqen was an official partner of the games.", "Zuvaqen Inc. was a sponsor of a club based in Oslo.",
    "Zuvaqen was a small company in 1990 and is still run by Ada Quill.", "Zuvaqen, written by Ada Quill, was a hit.",
  ]) assert.equal(wasOne(extract, "Zuvaqen", ["company", "Lamps from Norway"]), false, extract);
});

test("O83 what says of the thing that it was one stays former", () => {
  for (const [extract, called = ""] of [
    ["Zuvaqen was an American company."], ["Zuvaqen Inc. was an American company."], ["Zuvaqen was a small company. Its lamps are still sold."],
    ["Zuvaqen, known in Norway as Zuva, was a company."], ["Zuvaqen, commonly known as Zuva, was a musical.", "musical"],
    ["Zuvaqen was a musical.", "musical"], ["Zuvaqen was the musical of the year.", "musical"], ["Zuvaqen 64 was a computer."], ["Zuvaqen was the largest airline in Norway."],
    // A word we do not know is a thing when the title or the description calls it so, or when it had a seat.
    ["Zuvaqen was a zindle.", "zindle"], ["Zuvaqen was a lamp quorber.", "Norwegian lamp quorber"], ["Zuvaqen was a lamp quorber based in Oslo."], ["Zuvaqen was a zindle that existed until 1990."],
  ]) assert.equal(wasOne(extract!, "Zuvaqen", [called]), true, extract);
});
