/**
 * What the title of a found page tells. Exact is the name alone. The name with one of the visitor's kind behind it is a class
 * of its own: the title is quoted and the visitor looks. With several of them behind it, it is a list. Names are invented,
 * but for one saved visit and a few plain words that are read as a name by mistake.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import type { Answer, PlaceResult } from "../src/facts.ts";
import { isNameWithKind, sitesSaid, whatPageSays } from "../src/kind.ts";
import { parseName } from "../src/names.ts";
import { judgeReadBack, titleIs } from "../src/place-rule.ts";
import { rank } from "../src/shortlist.ts";
import { judge } from "../src/verdict.ts";
import { creditsFor, reply, type Sent, setup } from "./helpers.ts";

const visit = JSON.parse(readFileSync(new URL("fixtures/font-visit.json", import.meta.url), "utf8"));
const says = (title: string, kind: string, name = "Zuvaqen") => whatPageSays([title], new URL("https://shelf.example/zuvaqen-1"), { name, kind, place: "shelf.example" });
const paid = (s: Sent) => /^(exa|tavily|firecrawl|companyenrich):/.test(s.route_id);
const siteOf = (s: Sent): string | undefined => (s.body?.includeDomains ?? s.body?.include_domains)?.[0];

const KINDS: [string, string, string][] = [["font", "Font", "Fonts"], ["board game", "Board Game", "Board Games"], ["podcast", "Podcast", "Podcasts"], ["cocktail", "Cocktail", "Cocktails"], ["movies", "Movie", "Movies"], ["glass", "Glass", "Glasses"], ["story", "Story", "Stories"]];
/** Name, kind, and the title of a page that lists many things. */
const LISTS: [string, string, string][] = [
  ["Paris", "hotel", "Paris Hotels - Book Online"], ["Vintage", "font", "Vintage Fonts - Free Download"], ["Broadway", "musical", "Broadway Musicals - Buy Tickets"], ["Weather", "app", "Weather Apps - Download"],
  ["Garden", "lamp", "Garden Lamps - Buy Online"], ["Summer", "cocktail", "Summer Cocktails: Prices"], ["Family", "board game", "Family Board Games - Shop"], ["Winter", "story", "Winter Stories - Read Online"],
];
/**
 * The same for one of the kind, or for the visitor's own word whatever it ends in. Whether it is the name or a plain
 * word, nobody can tell from the title.
 */
const ONES: [string, string, string][] = [
  ["Zuvaqen", "lens", "Zuvaqen Lens"], ["Zuvaqen", "lens", "Zuvaqen Lens - Buy"], ["Zuvaqen", "canvas", "ZUVAQEN CANVAS | Prices"], ["Zuvaqen", "Glasses", "Zuvaqen Glasses on Shelf"],
  ["Zuvaqen", "news", "Zuvaqen News"], ["Zuvaqen", "contact lens", "Zuvaqen Contact Lens - Buy"], ["Garden", "lamps", "Garden Lamps | Buy Online"],
  ["Green", "tea", "Green Tea - Buy Online"], ["Quicksand", "font", "Quicksand Font"], ["Paris", "hotel", "Paris Hotel | Book Now"], ["Weather", "app", "Weather App - Free Download"],
  ["Garden", "lamps", "Garden Lamp"], ["Family", "board game", "Family Board Game on Shelf"], ["Winter", "story", "WINTER STORY: Read Online"],
];

/** A check whose web search finds one page on the website, chosen by hand or found for the kind. Nothing else holds the name. */
async function seen(name: string, kind: string, title: string, found = false) {
  const cache = new AnswerCache();
  if (found) cache.set(`sites:${kind.toLowerCase()}`, { words: ["orchard", "ribbon", "kettle"], service: "exa", routeId: "exa:post:/search", sites: [{ site: "shelf.example", times: 3 }] }, 24);
  const url = `https://shelf.example/x/${name.toLowerCase()}-1`;
  const { checker, sent } = setup({ cache, override: (s) => {
    if (siteOf(s) === "shelf.example") return reply(200, { results: [{ title, url }] });
    if (s.route_id.startsWith("firecrawl") && s.body.url === url) return reply(200, { success: true, data: { markdown: `# ${title}`, metadata: { statusCode: 200, title, url } } });
    if (s.route_id.startsWith("vercel")) return reply(200, { results: s.body.domains.map((domain: string) => ({ domain, available: true, price: 11, renewalPrice: 11, years: 1, premium: false })) });
    if (s.route_id.startsWith("wikipedia")) return reply(404, {});
    if (s.route_id.startsWith("gleif")) return reply(200, { data: [], meta: { pagination: { total: 0 } } });
    if (s.route_id.startsWith("github")) return reply(200, { total_count: 0, items: [] });
    if (s.route_id.startsWith("companyenrich")) return reply(200, { companies: [] });
    return paid(s) ? reply(200, { results: [] }) : undefined;
  } });
  const answer = await checker.check(parseName(name), undefined, found ? [] : ["shelf.example"], { kind });
  const place = answer.places![0] as Extract<PlaceResult, { state: "answered" }>;
  assert.ok(place.state === "answered" && place.page, title);
  return { answer, sent, place };
}
/** Everything the visitor reads about it, but not the note that belongs to every answer. */
const allText = (answer: Answer) => {
  const v = judge(answer);
  return [v.line, v.rest, ...v.reasons.map((r) => r.text), ...(answer.sites ? sitesSaid(answer.sites, answer.name, answer.places!) : [])].join("\n");
};

test("O30 exact is only the name alone in the title, and no word for the kind changes that", () => {
  for (const [kind, one, many] of KINDS) {
    // "Glass" ends like "chess", which has no other form for several, so behind a dash it may be a category (O82).
    for (const title of ["Zuvaqen", "Zuvaqen | Shelf", "Zuvaqen on Shelf", `Zuvaqen (${one})`, ...(kind === "glass" ? [] : [`Zuvaqen - ${one}`]), "Zuvaqen (2018)"]) assert.equal(says(title, kind).exact, true, `${kind}: ${title}`);
    for (const title of [
      `Zuvaqen ${one}`, `Zuvaqen ${many}`, `Zuvaqen ${one} - Free Download`, `Zuvaqen ${many} | Buy Online`, `Zuvaqen ${one} on Shelf`, "Zuvaqen - Free Download",
      `Zuvaqen Pro ${one}`, "Zuvaqen Sans", `${many} like Zuvaqen`, `Best Zuvaqen ${one}`, "Free Download - Zuvaqen Pro", `The ${one}`, "",
    ]) assert.equal(says(title, kind).exact, false, `${kind}: ${title}`);
  }
  for (const [name, kind, title] of [...LISTS, ...ONES]) assert.equal(says(title, kind, name).exact, false, title);
});

test("O31 the name with one of the kind behind it is a class of its own, and with several it is a list", () => {
  for (const [kind, one, many] of KINDS) {
    for (const title of [`Zuvaqen ${one}`, `ZUVAQEN ${one.toLowerCase()} - Free Download`, `Zuvaqen ${one} | Buy Online`, `Zuvaqen ${one} on Shelf`, `Zuvaqen ${one} - Alternatives`]) assert.equal(isNameWithKind(title, "Zuvaqen", kind), true, `${kind}: ${title}`);
    // "Movies" for somebody who typed "movies" is their own word, and not a sign of a list.
    for (const title of [`Zuvaqen ${many}`, `Zuvaqen ${many} - Buy`, `Zuvaqen ${many} on Shelf`]) assert.equal(isNameWithKind(title, "Zuvaqen", kind), many.toLowerCase() === kind, `${kind}: ${title}`);
    for (const title of ["Zuvaqen", `Zuvaqen (${one})`, `Zuvaqen Pro ${one}`, `Best Zuvaqen ${one}`, `Zuvaqen ${one} Family`, `Zuvaqen & Tolvarin ${one}`, one, ""]) assert.equal(isNameWithKind(title, "Zuvaqen", kind), false, `${kind}: ${title}`);
  }
  for (const [name, kind, title] of LISTS) assert.equal(isNameWithKind(title, name, kind), false, title);
  for (const [name, kind, title] of ONES) assert.equal(isNameWithKind(title, name, kind), true, title);
  assert.equal(isNameWithKind("Zuvaqen Game - Buy", "Zuvaqen", "board game"), false, "half of a kind");
  assert.equal(isNameWithKind("Zuvaqen TV Series", "Zuvaqen", "TV series"), true, "one and several are the same word");
  assert.equal(isNameWithKind("Zuvaqen Font", "Zuvaqen Font", "font"), false, "that is the name itself");
  assert.equal(isNameWithKind("Zuvaqen Font", "Zuvaqen", ""), false);
});

test("O32 a list page never says that the name is taken: the visitor is told that it mentions the name", async () => {
  for (const [name, kind, title] of LISTS) {
    for (const found of [true, false]) {
      const { answer, place } = await seen(name, kind, title, found);
      const verdict = judge(answer);
      assert.notEqual(verdict.advice, "Avoid", title);
      assert.deepEqual([place.exact, place.readBack], [false, null], title);
      assert.match(`${verdict.line} ${verdict.rest}`, /a page on shelf\.example mentions the name, so look yourself whether it is meant\./i);
      assert.deepEqual(verdict.look.map((l) => l.title), [title]);
      assert.doesNotMatch(allText(answer), /already lists|has a page titled|clear holder|No page|page with exactly this name|page for exactly this name/, title);
    }
  }
});

test("O33 one of the kind: the title is quoted, and the advice is to look closer, never to take or to avoid it", async () => {
  for (const [name, kind, title] of ONES) {
    for (const found of [true, false]) {
      const { answer } = await seen(name, kind, title, found);
      const verdict = judge(answer);
      assert.equal(verdict.line, `Look closer. shelf.example has a page titled "${title}". Look at it yourself.`);
      assert.deepEqual(verdict.look.map((l) => l.title), [title]);
      assert.deepEqual(verdict.reasons.filter((r) => r.check === "places").map((r) => [r.level, r.text]), [["note", `shelf.example has a page titled "${title}". Look at it yourself`]]);
      assert.doesNotMatch(allText(answer), /already lists|exactly this name|clear holder|No page|mentions the name/, title);
      if (found) assert.match(sitesSaid(answer.sites!, name, answer.places!).join(" "), /shelf\.example has a page titled "/);
    }
  }
  // Beside a stronger finding it stands after it, and is still told.
  const { answer } = await seen("Quicksand", "font", "Quicksand Font");
  const entry = { title: "Quicksand", url: "https://en.wikipedia.org/wiki/Quicksand", kind: "organisation", description: "Norwegian software company", exact: true };
  const held = judge({ ...answer, checks: { ...answer.checks, encyclopedia: { ...answer.checks.encyclopedia, state: "answered", facts: { entry } } } } as Answer);
  assert.deepEqual([held.advice, held.reasons[0]!.check], ["Avoid", "encyclopedia"]);
  assert.match(held.rest, /shelf\.example has a page titled "Quicksand Font"\. Look at it yourself\./);
});

test("O34 such a name never comes before one that was found nowhere", async () => {
  const both = [await seen("Quicksand", "font", "Quicksand Font"), await seen("Zuvaqen", "font", "Zuvaqen Pro Font")];
  const list = rank(both.map(({ answer }) => ({ name: answer.name, verdict: judge(answer), places: answer.places!, kind: "font" })));
  assert.deepEqual([list.ranked, list.names.map((n) => n.name)], [true, ["Zuvaqen", "Quicksand"]]);
  assert.match(list.why, /^Zuvaqen has weaker conflicts than Quicksand\./);
});

test("O35 neither a list nor one of the kind starts the second paid reading that an exact title starts", async () => {
  const count = async (...of: Parameters<typeof seen>) => (await seen(...of)).sent.filter(paid).length;
  for (const found of [true, false]) {
    const mention = await count("Zuvaqen", "font", "All about Zuvaqen Labs", found);
    assert.equal(await count("Zuvaqen", "font", "Zuvaqen", found), mention + 1, "an exact title does");
    for (const [name, kind, title] of [...LISTS, ...ONES]) assert.equal(await count(name, kind, title, found), mention, title);
  }
  // A website chosen by hand is not asked again because other words were typed for the kind.
  const { checker, sent } = setup();
  for (const kind of ["", "font", "podcast"]) await checker.check(parseName("Zuvaqen"), undefined, ["etsy.com"], kind ? { kind } : undefined);
  assert.equal(sent.filter((s) => siteOf(s) === "etsy.com").length, 1);
});

/** The visit's saved answers, and what a live call would give. */
function again(daily: number) {
  const cache = new AnswerCache();
  cache.set("sites:font", visit.sites, 24);
  cache.set("encyclopedia:Quicksand", { facts: visit.encyclopedia, service: "wikipedia", routeId: "wikipedia:get:/page/summary/{title}" }, 24);
  for (const [place, facts] of Object.entries(visit.places)) cache.set(`places:quicksand on ${place} as font`, { facts, service: "tavily", routeId: "tavily:post:/search" }, 24);
  return setup({ cache, credits: creditsFor(daily) });
}

test("O36 the saved visit: the font's page is quoted, not denied and not called the font, and no paid call is made for it", async () => {
  for (const daily of [0, 50]) {
    const { checker, sent } = again(daily);
    const answer = await checker.check(parseName("Quicksand"), undefined, [], { kind: "font" });
    const verdict = judge(answer);
    const all = allText(answer);
    assert.match(all, /fontspace\.com has a page titled "Quicksand Font - Free Download"\. Look at it yourself/);
    assert.doesNotMatch(all, /No page[^.]*fontspace|already lists/);
    assert.match(all, /No page with exactly this name was found on myfonts\.com\./);
    assert.ok(!verdict.reasons.some((r) => r.check === "places" && r.level !== "note"));
    assert.deepEqual(verdict.look, [{ title: "Quicksand Font - Free Download", url: "https://www.fontspace.com/quicksand-font-f6691" }]);
    assert.ok(!sent.some((s) => s.route_id.startsWith("firecrawl")), "the page is not read a second time");
  }
});

test("O37 a page that only mentions the name is never told as no page: the visitor is sent there", async () => {
  for (const kind of ["font", ""]) {
    const verdict = judge((await seen("Zuvaqen", kind, "Zuvaqen Pro Font")).answer);
    assert.equal(verdict.line, "No exact page found, but a page on shelf.example mentions the name, so look yourself whether it is meant.");
    assert.deepEqual(verdict.look.map((l) => l.title), ["Zuvaqen Pro Font"]);
    assert.doesNotMatch(verdict.rest, /No page/);
    assert.notEqual(verdict.advice, "Avoid");
  }
});

test("O38 among pages that are not exact, the one with the kind behind the name is shown", async () => {
  const cache = new AnswerCache();
  cache.set("sites:font", { ...visit.sites, sites: [{ site: "etsy.com", times: 3 }] }, 24);
  const results = ["Fonts like Zuvaqen", "Zuvaqen Fonts", "Zuvaqen Font"].map((title, i) => ({ title, url: `https://www.etsy.com/listing/${i}/zuvaqen` }));
  const { checker } = setup({ cache, override: (s) => (siteOf(s) === "etsy.com" ? reply(200, { results }) : undefined) });
  const [place] = (await checker.check(parseName("Zuvaqen"), undefined, [], { kind: "font" })).places!;
  assert.equal(place!.state === "answered" && place!.page?.title, "Zuvaqen Font");
});

/** Behind a separator several of the kind may be the part of a shop where the page stands. */
const SHELVES: [string, string, string][] = [
  ["Lisbon", "hotel", "Lisbon | Hotels"], ["History", "podcast", "History - Podcasts"], ["Lisbon", "hotels", "Lisbon | Hotels"], ["Vintage", "font", "Vintage (Fonts)"],
  ["Weather", "app", "Weather | Apps for Shelf"], ["Family", "board game", "Family: Board Games - Shelf"], ["Winter", "story", "Winter (2018) | Stories"],
];

test("O80 a kind behind a separator, in the form for several, may be a shop's category: the title is quoted, not read as one of the kind", async () => {
  for (const [name, kind, title] of SHELVES) {
    assert.deepEqual([says(title, kind, name).exact, says(title, kind, name).kind], [false, false], title);
    assert.equal(isNameWithKind(title, name, kind), true, title);
    const { answer, sent } = await seen(name, kind, title, true);
    assert.equal(judge(answer).line, `Look closer. shelf.example has a page titled "${title}". Look at it yourself.`);
    assert.doesNotMatch(allText(answer), /already lists|exactly this name|clear holder|No page|mentions the name/, title);
    assert.ok(!sent.some((s) => s.route_id.startsWith("firecrawl") && s.body.url.startsWith("https://shelf.example/")), "no paid second reading");
  }
  // One of the kind says that the thing is one, and so does the site's own name say nothing about it.
  for (const [kind, title] of [["font", "Zuvaqen | Font"], ["podcast", "Zuvaqen - Podcast | Shelf"], ["font", "Zuvaqen | Font | Fonts"], ["TV series", "Zuvaqen (TV series)"], ["glass", "Zuvaqen, a Glass"]] as const) {
    assert.deepEqual(says(title, kind), { exact: true, kind: true }, title);
  }
  const shop = whatPageSays(["Zuvaqen | Lamps Direct"], new URL("https://lampsdirect.example/zuvaqen"), { name: "Zuvaqen", kind: "lamp", place: "lampsdirect.example" });
  assert.deepEqual(shop, { exact: true, kind: false }, "the shop's own name is no category");
});

test("O80 a page read again whose title names such a category does not say that it is one of the kind", () => {
  assert.deepEqual(whatPageSays(["Lisbon | Hotels", "Lisbon"], new URL("https://shelf.example/lisbon"), { name: "Lisbon", kind: "hotel", place: "shelf.example" }), { exact: true, kind: false });
});

test("O38 a page that is read again must carry the name alone too", () => {
  assert.equal(titleIs("Zuvaqen: a short line | Shelf", "Zuvaqen"), true);
  assert.equal(titleIs("Zuvaqen Font - Free Download", "Zuvaqen"), false);
  const page = { status: 200, url: "https://shelf.example/zuvaqen", title: "Zuvaqen Font - Free Download", heading: "" };
  assert.equal(judgeReadBack(page, parseName("Zuvaqen"), "shelf.example", false).works, false);
});
