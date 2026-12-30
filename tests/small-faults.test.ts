/**
 * Three small faults that a reviewer found in step-7b: a title with a kind that has only one form, a lost search for websites
 * that the advice did not name, and living things called former. Names are invented, but for a plain word read as a name.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import type { PlaceResult } from "../src/facts.ts";
import { timeOf } from "../src/former.ts";
import { isNameWithKind, oneKind, sitesSaid, whatPageSays } from "../src/kind.ts";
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
  ["Lisbon", "music", "Lisbon | Music"], ["Lisbon", "furniture", "Lisbon - Furniture"], ["Lisbon", "footwear", "Lisbon | Footwear"], ["Lisbon", "clothing", "Lisbon | Clothing"], ["Lisbon", "jewellery", "Lisbon | Jewellery"],
  ["Lisbon", "wall art", "Lisbon | Wall Art"], ["Lisbon", "lighting", "Lisbon | Lighting"], ["Lisbon", "coffee", "Lisbon | Coffee"], ["Lisbon", "sheep", "Lisbon | Sheep"], ["Lisbon", "Garden Furniture", "Lisbon | Garden Furniture | Shelf"],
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
  // These end in -ss and have a form for several, so one of them behind the name says that it is one.
  for (const kind of ["glass", "mattress", "business", "dress", "compass", "harness", "address"]) assert.deepEqual([says(`Zuvaqen | ${kind}`, kind), says(`Zuvaqen | ${kind}es`, kind).exact], [{ exact: true, kind: true }, false], kind);
  // And these only look like a word that is not counted, or stand before one that is.
  for (const kind of ["fitness tracker", "music app", "art print", "coffee machine", "piece of furniture", "cheeseboard", "cart", "software company", "chess set", "chair", "shirt", "festival of music"]) {
    assert.deepEqual(says(`Zuvaqen | ${kind}`, kind), { exact: true, kind: true }, kind);
    assert.equal(oneKind(kind), /^[aeiou]/.test(kind) ? `an ${kind}` : `a ${kind}`);
  }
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

test("O84 no sentence puts \"a\" before a word that is not counted, and before every other it does", async () => {
  for (const kind of ["music", "furniture", "Footwear", "clothing", "jewellery", "jewelry", "art", "lighting", "coffee", "sheep", "chess", "software", "tableware", "garden furniture", "aircraft", "art of glass"]) assert.equal(oneKind(kind), kind);
  for (const [kind, said] of [["glass", "a glass"], ["app", "an app"], ["lamps", "lamps"], ["artist", "an artist"], ["", "a "]] as const) assert.equal(oneKind(kind), said);
  // The site itself keeps the page among its music, so it is one, and the sentence reads.
  const { verdict } = await onShelf("Lisbon", "music", "Lisbon (music)");
  assert.equal(verdict.line, "Avoid. shelf.example already lists music called Lisbon.");
  assert.equal((await entry("Zuvaqen is furniture by Quill.", "Furniture by Quill", "furniture")).line, "Avoid. Zuvaqen is already furniture: Furniture by Quill.");
});

// ---- 3 What only tells of the past ---------------------------------------------

/** The advice when the encyclopedia's page "Zuvaqen (kind)", or with `bare` the one titled "Zuvaqen", says this. */
async function entry(extract: string, description: string, kind: string, bare = false) {
  const title = bare ? "Zuvaqen" : `Zuvaqen (${kind})`;
  const { checker } = setup({ override: (s) => (s.route_id.startsWith("wikipedia") && s.path_params.title.replaceAll("_", " ") === title
    ? reply(200, { type: "standard", title, description, extract, content_urls: { desktop: { page: `https://en.wikipedia.org/wiki/${title.replaceAll(" ", "_")}` } } }) : nowhere(s)) });
  return judge(await checker.check(parseName("Zuvaqen"), undefined, [], { kind }));
}
const IS_GONE = [
  "was a messaging app until 2012.", "was a weekly magazine until 2009.", "was a British lamp maker until 2012.", "was a chain of cinemas that was renamed Odeon in 1999.", "was an e-reader sold until 2016.",
  "was the oldest pub in Leeds to brew its own beer; it closed in 2015.", "was a weekly magazine about lamps until the end of 2009.", "was a bank from 1990 to 2012.", "was a shop in Leeds. It closed down in May 2015.",
  "was a nightclub. The nightclub shut down in 2012.", "was an airline which ceased operations in 2003.", "was a record label. The company was dissolved in 1998.", "was a former brewery in Leeds.", "was a console. Production ended in 2006.",
  "was a television channel that existed between 1990 and 2001.", "was a startup until its closure in 2019.", "was a magazine, published until 2009.", "was one of the largest airlines of Norway; it went bankrupt in 2012.",
  "Ltd was a lamp maker. Zuvaqen was discontinued in 2012.", "or Zuvaqen Video was a shop until 2012.", "was a feed reader. Quill discontinued Zuvaqen in 2013.", "was a shop. The shop shut in 2012.", "was a shop. It stopped trading in 1999.", "is a defunct airline.", "is a discontinued e-reader by Quill.", "is an app that was shut down in 2016.", "is an e-reader that was sold until 2016.", "is a pub in Leeds. It closed in 2015.", "closed in 2015.",
];
const NOT_GONE = [
  "was a company of two people when it began; today it has 300.", "was a startup in 2010 and has grown since.", "was a small company in 1990 and is still run by Ada Quill.", "was the first to sell lamps and still does.", "was a small shop in 1990. It now employs 300 people.", "was a startup in 2010. The company is based in Oslo.",
];
/** Only "was a", or signs of both. Never called former, and never said to be there. */
const NOBODY_KNOWS = [
  "was a nightclub in Manchester.", "was the best app of 2020.", "was the official supplier of lamps in 2012.", "was the official supplier of lamps until 2012.", "was the largest shop in Leeds until 2012.", "was a nightclub in a former church in Manchester.", "was a lamp maker founded in 1990.",
  "was a rival of the defunct airline Quillair.", "was a shop whose owner closed in on a deal in 2012.", "was a musical about a man who ran a shop until 1990.", "was a company that was founded in 1990.", "was a nightclub that is still remembered.", "was a small company. Its lamps are still sold.",
  "was a musical that was not staged until 2012.", "was a finalist of the 2012 prize.", "was a pub. It closed its kitchen in 2012.", "was a closed-source app.", "was a secret project until it was launched in 2012.", "or Zuvaqen Video was an American brand.", "was a retail chain. It is now a museum.", "was a shop until 2012, and today it has 300 shops.", "was a pub. It closed in 2009 and reopened in 2011.", "was a temporarily closed shop.",
];
/** After "that was", "which was" and "and was" the next word decides. */
const THEN_ENDED = ["closed in 2012", "renamed Odeon in 1999", "discontinued in 2012", "dissolved in 2012", "shut down by its owner", "sold off in 2012", "replaced by Quill", "replaced in 2012", "demolished in 2012", "withdrawn in 2012", "merged into Quill", "taken over by Quill in 2012", "later renamed Odeon", "closed in winter 2012", "scrapped after a year", "eventually absorbed by Quill"];
const THEN_NO_END = [
  "based on a novel", "founded in 2010", "made in Leeds", "sold by Quill", "known for its lamps", "a hit in Norway", "popular in Leeds", "released in 2010", "owned by Quill", "set in Leeds", "named after a river", "renamed Zuvaqen in 1999",
  "never closed", "almost closed in 2012", "closed on Sundays", "closed for repairs in 2012", "shut down for two weeks in 2012", "closed to the public", "folded in half", "written by a firm that was dissolved in 2012", "based on an app that was discontinued in 2012",
];
/** The text says nothing of "was a", so nothing takes away what the entry says today. */
const NO_DOUBT = [
  "is a musical that was a hit.", "is a bank. It was founded as Quill and renamed Zuvaqen in 1999.", "is a formerly independent app.", "is an app formerly known as Quill.", "is an app. It shut down its office in 2012.", "is a bank. Until 2012 it was owned by Quill.", "is an app by former bankers.", "is a shop in a closed church.", "is a musical. It opened in 2010 and closed in 2012.", "is a series. It ended in 2012.",
  "is a lamp maker. It closed its shop in Oslo in 2012.", "is a lamp maker. Its shop in Oslo closed in 2012.", "is a pub. It is closed on Sundays.", "is an app. It replaced Quill, which was discontinued in 2012.", "is a bank. It ceased the production of coins in 2012.",
  "is a series about a bank that was closed in 2012.", ", known for its lamps, was a sponsor in 2012 and still sells them.", ", known for its lamps, was a company of the year.", "Inc. In 2003 was a hit.", "In 2003 was a hit.", ", written by Ada Quill, was a hit.", "opened in 2003 and was a hit.",
];

test("O83 former is only what is said to have ended, and of what only was one nobody can tell", () => {
  for (const [extracts, time] of [[IS_GONE, "former"], [NOT_GONE, "living"], [NOBODY_KNOWS, "unclear"], [NO_DOUBT, null]] as const) {
    for (const extract of extracts) assert.equal(timeOf(`Zuvaqen${extract.startsWith(",") ? "" : " "}${extract}`, "Zuvaqen", "Lamps from Norway"), time, extract);
  }
});

test("O83 \"that was\", \"which was\" and \"and was\" tell an end only when the word behind them does", async () => {
  for (const link of ["that was", ", which was", "and was"]) {
    for (const [ends, time] of [[THEN_ENDED, "former"], [THEN_NO_END, "unclear"]] as const) {
      for (const what of ends) assert.equal(timeOf(`Zuvaqen was a chain of cinemas ${link} ${what}.`.replace(" ,", ","), "Zuvaqen", "Chain of cinemas"), time, `${link} ${what}`);
    }
  }
  for (const extract of ["was a brand of lamps that were made in Leeds.", "was a nightclub in a building that was demolished in 2012.", "was an app that replaced Quill in 2010.", "was a startup that succeeded in Norway.", "was a shop that sold off its lamps.", "was a shop and closed its kitchen in 2012."]) assert.equal(timeOf(`Zuvaqen ${extract}`, "Zuvaqen"), "unclear", extract);
  for (const extract of ["was a brand of lamps that were withdrawn in 2012.", "was a shop that closed its doors in 2012.", "was a musical that was based on a novel and was cancelled in 2012.", "was a startup that was founded in 2010 and was dissolved in 2012."]) assert.equal(timeOf(`Zuvaqen ${extract}`, "Zuvaqen"), "former", extract);
  assert.equal((await entry("Zuvaqen was a musical that was based on a novel.", "2010 musical", "musical")).line, "Look closer. The encyclopedia has “Zuvaqen (musical)”: 2010 musical. Its text says what it was, and not whether it still exists.");
  assert.equal((await entry("Zuvaqen was a chain of cinemas that was renamed Odeon in 1999.", "British cinema chain", "cinema chain")).line, "Look closer. Former or dated: Zuvaqen (cinema chain): British cinema chain.");
});

test("O83 the description alone can say that it ended", () => {
  for (const said of ["Defunct app", "Former musical", "Discontinued British e-reader", "Messaging app until 2012", "Weekly magazine, closed in 2009", "Airline (defunct)", "Cinema chain, later renamed Odeon", "Messaging app, now defunct", "Magazine sold until 2009", "Shop that existed from 1990 to 2012"]) {
    assert.equal(timeOf("", "Zuvaqen", said), "former", said);
    assert.equal(timeOf("Zuvaqen was an app.", "Zuvaqen", said), "former", said);
  }
  for (const said of [
    "", "Messaging app", "Television series (2008–2013)", "App for finding discontinued lamps", "Musical about a defunct airline", "Nightclub in a former church", "App by former bankers", "2010 musical", "Bank founded in 1990", "Series about a bank that closed in 2012", "Closed-source app", "App for closed captions", "Shop open until midnight",
  ]) assert.equal(timeOf("Zuvaqen is one.", "Zuvaqen", said), null, said);
});

test("O83 what the visitor reads: former, not known, or already one", async () => {
  const gone = await entry("Zuvaqen was a messaging app until 2012.", "Messaging app", "app");
  assert.deepEqual([gone.line, gone.advice], ["Look closer. Former or dated: Zuvaqen (app): Messaging app.", "Look closer"]);
  assert.match((await entry("Zuvaqen was an app.", "Defunct app", "app")).line, /^Look closer\. Former or dated: Zuvaqen \(app\): Defunct app\.$/);
  for (const [extract, description, kind] of [["was a nightclub in Manchester.", "Nightclub in Manchester", "nightclub"], ["was a nightclub in Manchester.", "", "nightclub"], ["was a messaging app.", "Messaging app", "app"], ["was the best app of 2020.", "Messaging app", "app"]] as const) {
    const open = await entry(`Zuvaqen ${extract}`, description, kind);
    assert.equal(open.advice, "Look closer", extract);
    assert.equal(open.line, `Look closer. The encyclopedia has “Zuvaqen (${kind})”: ${description || "nightclub in Manchester"}. Its text says what it was, and not whether it still exists.`);
    assert.doesNotMatch(JSON.stringify(open), /former|is already/i, extract);
  }
  assert.equal((await entry("Zuvaqen was a startup in 2010 and has grown since.", "Norwegian startup", "startup")).line, "Avoid. Zuvaqen is already a startup: Norwegian startup.");
  // The same under the bare name.
  assert.equal((await entry("Zuvaqen was a nightclub in Manchester.", "Nightclub in Manchester", "nightclub", true)).line, "Look closer. The encyclopedia has “Zuvaqen”: Nightclub in Manchester. Its text says what it was, and not whether it still exists.");
  assert.equal((await entry("Zuvaqen was a nightclub until 2012.", "Nightclub in Manchester", "nightclub", true)).line, "Look closer. Former or dated: Zuvaqen: Nightclub in Manchester.");
  // Known widely, it stays one to avoid, but is not said to be one today.
  assert.equal((await entry("Zuvaqen was a messaging app until 2012.", "Messaging app", "app", true)).line, "Avoid. Zuvaqen is already well known: Messaging app.");
});
