/** A known holder that shares its name with a word, and a name of which only the domain is gone. All names are invented. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseName } from "../src/names.ts";
import { rank } from "../src/shortlist.ts";
import { FEW_USES, judge, NO_MATCH } from "../src/verdict.ts";
import { reply, repoBody, type Sent, setup } from "./helpers.ts";

const wiki = (title: string) => `https://en.wikipedia.org/wiki/${title}`;
const summary = (type: string, title: string, description = "", extract = "") =>
  reply(200, { type, title, description, extract, content_urls: { desktop: { page: wiki(title) } } });
const list = (items: string[], heading = "") =>
  `<html><head><meta property="mw:PageProp/disambiguation"/></head><body>${heading && `<h2>${heading}</h2>`}<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul></body></html>`;
const isWeb = (s: Sent) => /^(tavily|exa):/.test(s.route_id) && !s.body.includeDomains && !s.body.include_domains;

interface World {
  /** The encyclopedia's list of meanings. */
  items?: string[]; heading?: string;
  /** The plain entry, when it is not the list itself. */
  entry?: unknown;
  firm?: "ACTIVE" | "INACTIVE"; held?: string[]; pages?: { title: string; url: string }[]; company?: string; stars?: number;
  fail?: string; places?: string[];
}
async function look(world: World, name = "Zuvaqen") {
  const { checker } = setup({ ...(world.fail && { fail: world.fail }), override: (s) => {
    if (s.route_id.includes("/page/summary/")) return world.entry ?? (world.items ? summary("disambiguation", "Zuvaqen") : undefined);
    if (s.route_id.includes("/page/html/")) return world.items ? reply(200, list(world.items, world.heading)) : reply(404, null);
    if (s.route_id.startsWith("vercel") && world.held) {
      return reply(200, { results: s.body.domains.map((domain: string) => (world.held!.includes(domain.split(".")[1]!)
        ? { domain, available: false } : { domain, available: true, price: 10, renewalPrice: 10, years: 1, premium: false })) });
    }
    if (s.route_id.startsWith("gleif") && world.firm) {
      return reply(200, { meta: { pagination: { total: 1 } }, data: [{ id: "A".repeat(20), attributes: { entity: { legalName: { name: "ZUVAQEN LTD" }, status: world.firm, legalAddress: { country: "GB" } } } }] });
    }
    if (s.route_id.startsWith("companyenrich") && world.company) return reply(200, { companies: [{ name: "Zuvaqen", domain: world.company }] });
    if (s.route_id === "github:get:/search/repositories" && world.stars !== undefined) {
      return reply(200, { total_count: 1, items: [{ name: "zuvaqen", description: "Folding", ...repoBody({ full_name: "someone/zuvaqen", html_url: "https://github.com/someone/zuvaqen", stargazers_count: world.stars }) }] });
    }
    if (isWeb(s) && world.pages) return reply(200, { results: world.pages });
    return undefined;
  } });
  const answer = await checker.check(parseName("Zuvaqen"), undefined, world.places ?? []);
  return { name, answer, verdict: judge(answer) };
}
const strong = ({ verdict }: Awaited<ReturnType<typeof look>>) => verdict.reasons.filter((r) => r.level === "strong");

const ALL: World = { firm: "ACTIVE", held: ["com"] };
const BANK = "Zuvaqen (bank), a Norwegian bank";

test("U1 a listed holder in any trade, the exact active firm and the held .com are one strong holder", async () => {
  for (const item of [BANK, "Zuvaqen (company), a maker of boats", "Zuvaqen, a parcel delivery service", "Zuvaqen (brand), a brand of soap"]) {
    const got = await look({ ...ALL, items: ["Zuvaqen (stone), a soft stone", item] });
    assert.equal(strong(got).length, 1, item);
    assert.equal(strong(got)[0]!.text, `${item}. ZUVAQEN LTD is a registered company, and zuvaqen.com cannot be registered`);
    assert.equal(got.verdict.line, `Avoid. ${strong(got)[0]!.text}.`, item);
    assert.match(strong(got)[0]!.aside!, /do not say whether .* belong to the same owner/);
  }
});

test("U1 it needs all three facts", async () => {
  for (const part of [{ firm: "ACTIVE" }, { held: ["com"] }, { firm: "INACTIVE", held: ["com"] }, { firm: "ACTIVE", held: ["dev", "io", "app"] }, {}] as World[]) {
    const got = await look({ ...part, items: [BANK] });
    assert.deepEqual([got.verdict.label, strong(got).length], ["Crowded", 0], JSON.stringify(part));
  }
});

test("U1 a word, a place, a person, a game, a former holder or a longer name does not become strong", async () => {
  for (const item of [
    "Zuvaqen, a soft stone", "Zuvaqen, Ohio, a town in the US", "Zuvaqen (surname), a family name", "Zuvaqen, a Norwegian footballer", "Zuvaqen (video game), a puzzle",
    "Zuvaqen (board game), a game published by a toy company", "Zuvaqen (company), a former maker of boats", "Zuvaqen (bank), a bank, merged in 1954", "Zuvaqen Boats, a boat company",
  ]) {
    const got = await look({ ...ALL, items: [item] });
    assert.deepEqual([got.verdict.label, strong(got).length], ["Crowded", 0], item);
  }
  const word = await look({ ...ALL, entry: summary("standard", "Zuvaqen", "Soft stone", "A zuvaqen is a soft stone.") });
  assert.equal(word.verdict.label, "Crowded", "a word without any such entry");
});

test("U1 a heading such as Business does not make a thing of unknown kind a holder, and Companies does", async () => {
  const items = ["Zuvaqen, a pricing arrangement between traders"];
  assert.equal((await look({ ...ALL, items, heading: "Business" })).verdict.label, "Crowded");
  assert.equal((await look({ ...ALL, items: ["Zuvaqen, a payments processor"], heading: "Companies" })).verdict.label, "Avoid");
});

test("U1 three facts make one holder, also when several are listed", async () => {
  const got = await look({ ...ALL, items: [BANK, "Zuvaqen (company), a maker of boats"] });
  assert.equal(strong(got).length, 1);
  assert.equal(got.verdict.reasons.find((r) => r.text === "Zuvaqen (company), a maker of boats")?.level, "clash");
});

test("U1 it is found behind five software firms with longer names, and still counted right", async () => {
  const longer = ["Zuvaqen (video game), a puzzle", ...["One", "Two", "Three", "Four", "Five"].map((n) => `Zuvaqen ${n}, a software company`)];
  const got = await look({ ...ALL, items: [...longer, BANK] });
  assert.match(strong(got)[0]?.text ?? "", /^Zuvaqen \(bank\)/);
  const { meanings } = got.answer.followUps;
  assert.ok(meanings?.state === "answered");
  assert.deepEqual([meanings.shown.length, meanings.more], [5, 2]);
});

const NO_PAGE = "no page with exactly this name was found in the checks that answered";
const NOBODY = `Look closer. zuvaqen.com cannot be registered, but ${NO_PAGE}.`;

test("U2 when only the domain is gone the name is not crowded, and the line says so", async () => {
  const { verdict } = await look({ held: ["com"] });
  assert.deepEqual([verdict.label, verdict.line, verdict.uses], [FEW_USES, NOBODY, []]);
  assert.deepEqual([verdict.cells.domains.word, verdict.reasons[0]!.word], ["Cannot be registered", "Cannot be registered"]);
  const more = (await look({ held: ["com", "dev", "io", "app", "ai"] })).verdict;
  assert.deepEqual([more.label, more.line], [FEW_USES, NOBODY], "other endings are the same check");
  assert.ok(more.reasons.some((r) => r.text === "zuvaqen.dev, zuvaqen.io, zuvaqen.app and zuvaqen.ai cannot be registered"));
  assert.equal((await look({ held: ["dev", "io", "app"] })).verdict.line,
    `Look closer. zuvaqen.dev, zuvaqen.io and zuvaqen.app cannot be registered, but ${NO_PAGE}.`);
});

test("U2 uses that are only remarks are said, and then it is not said that there is no user", async () => {
  const page = { title: "Zuvaqen: a poem", url: "https://poems.example/1" };
  assert.equal((await look({ held: ["com"], pages: [page] })).verdict.line, 'Look closer. zuvaqen.com cannot be registered, and only one small use was found: the page "Zuvaqen: a poem" has this name.');
  for (const world of [{ stars: 0 }, { firm: "INACTIVE" }] as World[]) {
    const { verdict } = await look({ held: ["com"], ...world });
    assert.equal(verdict.label, FEW_USES);
    assert.doesNotMatch(verdict.line, /nobody|no page/i);
  }
});

test("U2 a page on a chosen website that does not count is not denied", async () => {
  const { answer } = await look({ held: ["com"], places: ["etsy.com"] });
  answer.places = [{ place: "etsy.com", service: "s", ms: 1, cached: false, how: "", state: "answered", exact: false, own: false, readBack: null, page: { title: "Zuvaqen mug", url: "https://etsy.com/x" } }];
  assert.equal(judge(answer).line, "Look closer. zuvaqen.com cannot be registered, and no page with exactly this name was found, but a page on etsy.com mentions the name, so look yourself whether it is meant.");
});

test("U2 any real holder in another check keeps it Crowded", async () => {
  const pages = (n: number) => Array.from({ length: n }, (_, i) => ({ title: `Zuvaqen: ${i}`, url: `https://site${i}.example/a` }));
  const cases: World[] = [
    { pages: [{ title: "Zuvaqen", url: "https://zuvaqen.com/" }] },
    { pages: [{ title: "Zuvaqen", url: "https://zuvaqen.net/" }] },
    { pages: [{ title: "Zuvaqen help", url: "https://help.zuvaqen.com/start" }] },
    { pages: pages(5) }, { firm: "ACTIVE" }, { company: "zuvaqen.shop" }, { stars: 50 }, { items: [BANK] }, { items: ["Zuvaqen, a soft stone"] },
    { entry: summary("standard", "Zuvaqen", "Soft stone", "A zuvaqen is a soft stone.") },
    { entry: summary("standard", "Zuvaqen", "Shape-shifting quux", "Zuvaqen is a shape-shifting quux.") },
  ];
  for (const world of cases) {
    const { label, advice } = (await look({ held: ["com"], ...world })).verdict;
    assert.deepEqual([label, advice], ["Crowded", "Look closer"], JSON.stringify(world));
  }
});

test("U2 when a check did not answer it may hide a holder, so nobody is denied and the gap is named", async () => {
  const { verdict } = await look({ held: ["com"], fail: "gleif:500" });
  assert.deepEqual([verdict.label, verdict.line, verdict.rest, verdict.missing.map((m) => m.check)],
    ["Crowded", "Look closer. zuvaqen.com cannot be registered.", "5 of 6 checks answered in full. The company register could not be checked in full, so this may change.", ["legal"]]);
});

test("U3 in a comparison it stands between no exact match and Crowded, and the summary reads right", async () => {
  const [none, gone, crowded] = await Promise.all([look({}, "None"), look({ held: ["com"] }, "Gone"), look({ held: ["com"], company: "zuvaqen.shop" }, "Many")]);
  assert.deepEqual([none, gone, crowded].map((j) => j.verdict.label), [NO_MATCH, FEW_USES, "Crowded"]);
  const all = rank([crowded, gone, none]);
  assert.deepEqual(all.names.map((n) => n.name), ["None", "Gone", "Many"]);
  assert.equal(all.why, `None has weaker conflicts than the others. N${NO_PAGE.slice(1)}, and zuvaqen.com can be registered.`);
  assert.equal(rank([crowded, gone]).why, `Gone has weaker conflicts than Many. Gone: zuvaqen.com cannot be registered, but ${NO_PAGE}. Many: The company Zuvaqen is on zuvaqen.shop.`);
  const page = await look({ held: ["com"], pages: [{ title: "Zuvaqen: a poem", url: "https://poems.example/1" }] }, "Poem");
  assert.equal(rank([crowded, page]).why, 'Poem has weaker conflicts than Many. Poem: zuvaqen.com cannot be registered, and only one small use was found: the page "Zuvaqen: a poem" has this name. Many: The company Zuvaqen is on zuvaqen.shop.');
});
