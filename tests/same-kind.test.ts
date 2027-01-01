/** An encyclopedia entry that says the name is the very kind of thing the visitor is naming. All entries are invented. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { saysItIs } from "../src/kind.ts";
import { parseName } from "../src/names.ts";
import { judge } from "../src/verdict.ts";
import { reply, setup } from "./helpers.ts";

const url = "https://en.wikipedia.org/wiki/Zuvaqen";
interface Entry { title?: string; type?: string; description: string; fail?: boolean }
async function look({ title = "Zuvaqen", type = "standard", description, fail }: Entry, kind = "", places: string[] = []) {
  const { checker } = setup({ override: (s) => {
    if (s.route_id.includes("/page/summary/")) return fail ? reply(401, null) : reply(200, { type, title, description, extract: "", content_urls: { desktop: { page: url } } });
    // No website is found for the kind, so the entry is all there is.
    if (/^(tavily|exa):/.test(s.route_id)) return reply(200, { results: [] });
    return undefined;
  } });
  return judge(await checker.check(parseName("Zuvaqen"), undefined, places, kind ? { kind } : undefined));
}

test("K20 an entry that says the name is what the visitor is naming leads the advice, with its link", async () => {
  const cases: [string, string, string][] = [
    ["Musical by Ada Quill and Bo Fenn", "musical", "a musical"],
    ["2016 stage musical", "Musicals", "a musical"],
    ["2019 MUSICAL", "MUSICAL", "a MUSICAL"],
    ["2021 garden lamp by Quill, set on a pole", "garden lamp", "a garden lamp"],
    ["Garden lamps made in Norway", "Garden Lamp", "garden lamps"],
    ["U.S. animated movie directed by Bo Fenn", "movies", "a movie"],
    ["American TV series", "TV series", "a TV series"],
  ];
  for (const [description, kind, said] of cases) {
    const verdict = await look({ description }, kind);
    assert.equal(verdict.line, `Avoid. Zuvaqen is already ${said}${description === "2019 MUSICAL" ? ", from 2019" : `: ${description}`}.`, "the kind and the year are told once");
    assert.deepEqual([verdict.reasons[0]!.level, verdict.reasons[0]!.source, verdict.label], ["strong", url, "Avoid"]);
  }
});

test("K21 it counts too when the visitor chose the websites by hand", async () => {
  assert.match((await look({ description: "Musical by Ada Quill" }, "musical", ["etsy.com"])).line, /^Avoid\. Zuvaqen is already a musical: /);
});

test("K22 a description that only mentions the kind changes nothing but the words of its own line", async () => {
  // Beside a kind the line says that it is an article about something (O60 to O65).
  const inOneWay = (reasons: Awaited<ReturnType<typeof look>>["reasons"]) => reasons.map((r) => ({ ...r, text: r.text.replace(/^The encyclopedia has “Zuvaqen”, an article about [^:]+:/, "Zuvaqen is in the encyclopedia:") }));
  for (const description of [
    "Song from a musical", "Actor in musicals", "City known for its musical theatre", "Musical theatre venue", "Musical instrument",
    "Film based on the musical", "Character in the musical", "Former musical", "Cancelled musical", "Producer, best known for a musical", "",
  ]) {
    assert.equal(saysItIs(description, "musical"), null, description);
    const [withKind, without] = [await look({ description }, "musical"), await look({ description })];
    assert.deepEqual(inOneWay(withKind.reasons), without.reasons, description);
    assert.deepEqual([withKind.label, withKind.advice], [without.label, without.advice], description);
  }
  assert.equal(saysItIs("Garden in Norway", "garden lamp"), null);
  assert.equal(saysItIs("Oil lamp", "garden lamp"), null);
  assert.equal(saysItIs("Lamp for a garden", "garden lamp"), null);
});

test("K23 another title, a list of meanings, no kind, and no answer change nothing", async () => {
  const description = "Musical by Ada Quill";
  for (const entry of [{ description, title: "Zuvaqen Nights" }, { description, title: "Ada Quill" }, { description, type: "disambiguation" }, { description, fail: true }]) {
    const verdict = await look(entry, "musical");
    assert.ok(!verdict.reasons.some((r) => /is already a musical/.test(r.text)), JSON.stringify(entry));
    assert.notEqual(verdict.advice, "Avoid");
  }
  const without = await look({ description });
  assert.notEqual(without.advice, "Avoid");
  assert.ok(!without.reasons.some((r) => /is already/.test(r.text)));
});
