/** When the title of a found page is exactly the name: the name, then only the kind and ordinary page words. Names are invented, but for one saved visit. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import { sitesSaid, whatPageSays } from "../src/kind.ts";
import { parseName } from "../src/names.ts";
import { judgeReadBack, titleIs } from "../src/place-rule.ts";
import { judge } from "../src/verdict.ts";
import { creditsFor, reply, type Sent, setup } from "./helpers.ts";

const visit = JSON.parse(readFileSync(new URL("fixtures/font-visit.json", import.meta.url), "utf8"));
const says = (title: string, kind: string, name = "Zuvaqen") => whatPageSays([title], new URL("https://shelf.example/zuvaqen-1"), { name, kind, place: "shelf.example" });

const KINDS: [string, string, string][] = [["font", "Font", "Fonts"], ["board game", "Board Game", "Board Games"], ["podcast", "Podcast", "Podcasts"], ["cocktail", "Cocktail", "Cocktails"], ["movies", "Movie", "Movies"], ["glass", "Glass", "Glasses"], ["story", "Story", "Stories"]];

test("O30 the name, the visitor's own kind, and ordinary page words after a separator are exactly this name", () => {
  for (const [kind, one, many] of KINDS) {
    for (const title of [
      `Zuvaqen ${one}`, `Zuvaqen ${many}`, `Zuvaqen ${one.toLowerCase()} - Free Download`, `Zuvaqen ${one} | Buy Online`, `ZUVAQEN ${one}: Price and Reviews`, `Zuvaqen ${one} – Download for Free | Shelf`,
      `Zuvaqen - Free Download`, `Zuvaqen (${one}) - Reviews & Prices`, `Zuvaqen ${one} on Shelf`,
    ]) {
      assert.equal(says(title, kind).exact, true, `${kind}: ${title}`);
      if (title.includes(one)) assert.equal(says(title, kind).kind, true, `${kind}: ${title}`);
    }
  }
});

test("O31 another name, a longer one, a list and an article are not", () => {
  for (const [kind, one, many] of KINDS) {
    for (const title of [
      `Zuvaqen Pro ${one}`, `Zuvaqen Sans`, `${many} like Zuvaqen`, `Zuvaqen ${one} Family Alternatives`, `Zuvaqen ${one} - Alternatives`, `Zuvaqen ${one} - 10 Best ${many}`, `Best Zuvaqen ${one}`,
      `Zuvaqen ${one} Free Download`, `Zuvaqen ${one} - Similar ${many}`, `Why Zuvaqen ${one} Matters`, `Zuvaqen ${one}: A Review`, `Zuvaqen ${one} - How to Download It`, `Zuvaqen & Tolvarin ${many} - Free Download`,
      `Free Download - Zuvaqen Pro`, `${one} - Free Download`, `The ${one}`, "",
    ]) assert.equal(says(title, kind).exact, false, `${kind}: ${title}`);
  }
  // Half of a kind of two words is not the kind.
  assert.equal(says("Zuvaqen Game - Buy", "board game").exact, false);
  // Another kind is part of a longer name.
  assert.equal(says("Zuvaqen Museum - Tickets", "font").exact, false);
});

test("O32 the rule for chosen websites is the same one, and without a kind it stays as it was", () => {
  assert.equal(titleIs("Zuvaqen Font - Free Download", "Zuvaqen", "font"), true);
  assert.equal(titleIs("Zuvaqen Font - Free Download", "Zuvaqen"), false);
  for (const title of ["Zuvaqen Pro Font", "Zuvaqen Sans", "Fonts like Zuvaqen", "Zuvaqen Font Family Alternatives", "Zuvaqen Font - Alternatives"]) assert.equal(titleIs(title, "Zuvaqen", "font"), false, title);
  assert.equal(titleIs("Zuvaqen: a short line | Shelf", "Zuvaqen"), true);
  const page = { status: 200, url: "https://shelf.example/zuvaqen", title: "Zuvaqen Font - Free Download", heading: "" };
  assert.equal(judgeReadBack(page, parseName("Zuvaqen"), "shelf.example", false, undefined, "font").works, true);
  assert.equal(judgeReadBack(page, parseName("Zuvaqen"), "shelf.example", false).works, false);
});

/** The visit's saved answers, and what a live call would give. */
function again({ daily = 0, heading = "Quicksand" } = {}) {
  const cache = new AnswerCache();
  cache.set("sites:font", visit.sites, 24);
  cache.set("encyclopedia:Quicksand", { facts: visit.encyclopedia, service: "wikipedia", routeId: "wikipedia:get:/page/summary/{title}" }, 24);
  for (const [place, facts] of Object.entries(visit.places)) cache.set(`places:quicksand on ${place} as font`, { facts, service: "tavily", routeId: "tavily:post:/search" }, 24);
  return setup({ cache, credits: creditsFor(daily), override: (s: Sent) => (s.route_id.startsWith("firecrawl") && s.body.url.includes("fontspace")
    ? reply(200, { success: true, data: { markdown: `# ${heading}`, metadata: { statusCode: 200, title: "Quicksand Font - Free Download", url: s.body.url } } }) : undefined) });
}

test("O33 the saved visit: the font's page is no longer denied, also from the answer saved under the old rule", async () => {
  const answer = await again().checker.check(parseName("Quicksand"), undefined, [], { kind: "font" });
  const page = answer.places!.find((p) => p.place === "fontspace.com")!;
  assert.ok(page.state === "answered" && page.exact && page.titled?.exact && page.titled.kind);
  const verdict = judge(answer);
  const all = [verdict.rest, verdict.line, ...sitesSaid(answer.sites!, "Quicksand", answer.places!)].join("\n");
  assert.doesNotMatch(all, /No page[^.]*fontspace/);
  assert.match(all, /No page with exactly this name was found on myfonts\.com\./);
  // It could not be opened again, as no paid call was left.
  assert.match(verdict.rest, /A page titled with this name was found on fontspace\.com, but it could not be read again/);
  assert.deepEqual(verdict.look, [{ title: "Quicksand Font - Free Download", url: "https://www.fontspace.com/quicksand-font-f6691" }]);

  const live = judge(await again({ daily: 50 }).checker.check(parseName("Quicksand"), undefined, [], { kind: "font" }));
  assert.equal(live.line, "Avoid. fontspace.com already lists a font called Quicksand.");
  assert.deepEqual(live.look, []);
});

test("O34 a page that only mentions the name is never told as no page: the visitor is sent there", async () => {
  const title = "Zuvaqen Pro Font";
  for (const [kind, places] of [["font", ["shelf.example"]], ["", ["shelf.example"]]] as const) {
    const { checker } = setup({ override: (s) => ((s.body?.includeDomains ?? s.body?.include_domains)?.[0] === "shelf.example" ? reply(200, { results: [{ title, url: "https://shelf.example/zuvaqen-pro" }] }) : undefined) });
    const answer = await checker.check(parseName("Zuvaqen"), undefined, [...places], kind ? { kind } : undefined);
    const verdict = judge(answer);
    assert.match(verdict.rest, /A page on shelf\.example mentions the name, so look yourself whether it is meant\./);
    assert.deepEqual(verdict.look, [{ title, url: "https://shelf.example/zuvaqen-pro" }]);
    assert.doesNotMatch(verdict.rest, /No page/);
    assert.notEqual(verdict.advice, "Avoid");
  }
});

test("O35 websites chosen by hand are read in the light of the kind too, and no answer of the other way is mixed in", async () => {
  const { checker } = setup({ override: (s) => {
    if ((s.body?.includeDomains ?? s.body?.include_domains)?.[0] === "shelf.example") return reply(200, { results: [{ title: "Zuvaqen Font - Free Download", url: "https://shelf.example/zuvaqen-font" }] });
    if (s.route_id.startsWith("firecrawl") && s.body.url.includes("shelf")) return reply(200, { success: true, data: { markdown: "", metadata: { statusCode: 200, title: "Zuvaqen Font - Free Download", url: s.body.url } } });
    return undefined;
  } });
  const look = async (kind: string) => (await checker.check(parseName("Zuvaqen"), undefined, ["shelf.example"], kind ? { kind } : undefined)).places![0]!;
  const without = await look("");
  assert.ok(without.state === "answered" && !without.exact);
  const withKind = await look("font");
  assert.ok(withKind.state === "answered" && withKind.exact && withKind.readBack?.state === "answered" && withKind.readBack.works);
});
