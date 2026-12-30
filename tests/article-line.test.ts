/** What the line about the encyclopedia's article says beside what the visitor is naming. Names are invented, but for one saved visit. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { articleSaid } from "../src/kind.ts";
import { parseName } from "../src/names.ts";
import { judge } from "../src/verdict.ts";
import { reply, setup } from "./helpers.ts";

const visit = JSON.parse(readFileSync(new URL("fixtures/font-visit.json", import.meta.url), "utf8"));

test("O60 the saved visit: the text does not prove that it is no font, so only what the article is about is said", () => {
  assert.equal(articleSaid(visit.encyclopedia.entry.description, "font"), ", an article about this: Colloid consisting of granular material and water");
});

test("O61 only the kind's own page proves another kind of thing, and it is said in the same line", () => {
  assert.equal(articleSaid("Colloid of sand and water", "font", true), ", an article about something else than a font: Colloid of sand and water");
  // "From" and "about" prove nothing: the first two are a font and a beer.
  for (const [description, kind] of [["Typeface from a font foundry", "font"], ["Lager from a beer company", "beer"], ["Song from the 1950 musical Orlivane", "musical"], ["Book about a podcast", "podcasts"]] as const) {
    assert.equal(articleSaid(description, kind), `, an article about this: ${description}`);
  }
});

test("O62 nothing more is claimed than the text holds", () => {
  for (const [description, kind] of [
    ["Typeface by somebody", "font"], ["Video game franchise", "video game"], ["Musical comedy", "musical"], ["Type of cocktail", "cocktail"], ["Mixed drink in the cocktail family", "cocktail"],
    ["Alcoholic drink", "cocktail"], ["Settlement in Orlivane", "town"], ["City known for its musical theatre", "musical"], ["Former font", "font"],
  ] as const) assert.equal(articleSaid(description, kind), `, an article about this: ${description}`, `${description} / ${kind}`);
});

test("O63 one of the kind, no kind and no description are said as before", () => {
  assert.equal(articleSaid("2016 stage musical by somebody", "musical"), ": 2016 stage musical by somebody");
  assert.equal(articleSaid("Colloid of sand and water", ""), ": Colloid of sand and water");
  assert.equal(articleSaid("", "font"), "");
});

test("O64 the verdict says the same, and the encyclopedia's own page for the kind is the proof", async () => {
  const page = (title: string, description: string) => reply(200, { type: "standard", title, description, extract: `${title} is a ${description}.`, content_urls: { desktop: { page: `https://en.wikipedia.org/wiki/${title.replaceAll(" ", "_")}` } } });
  const look = async (kind: string, own: boolean) => {
    const { checker } = setup({ override: (s) => {
      if (s.route_id === "wikipedia:get:/page/summary/{title}") {
        return s.path_params.title === "Zuvaqen" ? page("Zuvaqen", "Quux of sand and water") : own && s.path_params.title === "Zuvaqen_(font)" ? page("Zuvaqen (font)", "Font by somebody") : reply(404, {});
      }
      return s.route_id.startsWith("wikipedia") ? reply(404, {}) : undefined;
    } });
    const reasons = judge(await checker.check(parseName("Zuvaqen"), undefined, ["shelf.example"], kind ? { kind } : undefined)).reasons.filter((r) => r.check === "encyclopedia");
    return reasons.map((r) => r.text).join("\n");
  };
  assert.match(await look("font", false), /The encyclopedia has “Zuvaqen”, an article about this: Quux of sand and water/);
  assert.match(await look("", false), /Zuvaqen is in the encyclopedia: Quux of sand and water/);
  const { checker } = setup({ override: (s) => (s.route_id === "wikipedia:get:/page/summary/{title}"
    ? (s.path_params.title === "Zuvaqen" ? page("Zuvaqen", "Quux of sand and water") : s.path_params.title === "Zuvaqen_(font)" ? page("Zuvaqen (font)", "Font by somebody") : reply(404, {})) : s.route_id.startsWith("wikipedia") ? reply(404, {}) : undefined) });
  const { cells, reasons } = judge(await checker.check(parseName("Zuvaqen"), undefined, ["shelf.example"], { kind: "font" }));
  assert.equal(reasons[0]!.check, "encyclopedia");
  assert.match(reasons[0]!.text, /font/i);
  assert.doesNotMatch(JSON.stringify([cells.encyclopedia, reasons]), /is in the encyclopedia: Quux/);
});

test("O65 the page writes the line with the same words", () => {
  assert.match(readFileSync(new URL("../web/app.ts", import.meta.url), "utf8"), /articleSaid\(/);
});
