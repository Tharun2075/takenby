/** What is said about the search on the found websites is what really ran. Names and websites are invented. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { PlaceResult, SitesResult } from "../src/facts.ts";
import { comparedSaid, sitesSaid } from "../src/kind.ts";

const base = { service: "", ms: 1, cached: false, how: "", kind: "zindle" };
const none = (place: string): PlaceResult => ({ ...base, place, state: "answered", page: null, exact: false, own: false, readBack: null });
const broken = (place: string, why = "the service took too long"): PlaceResult => ({ ...base, place, state: "failed", why });
const rested = (place: string): PlaceResult => ({ ...broken(place, "today's limited lookups are used up"), notRun: true, resting: true } as PlaceResult);
const [a, b] = ["a.example", "b.example"];

test("O40 every name was searched on every website: said so", () => {
  assert.equal(comparedSaid([{ name: "Zuvaqen", places: [none(a), none(b)] }, { name: "Tolvarin", places: [none(a), none(b)] }]),
    "Then every name was searched on each of them. The table says what was found.");
});

test("O41 a name that could not be searched there is named, with the websites", () => {
  assert.equal(comparedSaid([{ name: "Zuvaqen", places: [none(a), none(b)] }, { name: "Tolvarin", places: [none(a), broken(b)] }]),
    "Then Zuvaqen was searched on each of them. Tolvarin was searched on a.example, but not on b.example. The table says what was found, and why the rest is missing.");
  assert.equal(comparedSaid([{ name: "Zuvaqen", places: [none(a), none(b)] }, { name: "Orlivane", places: [none(a), none(b)] }, { name: "Tolvarin", places: [rested(a), broken(b)] }]),
    "Then Zuvaqen and Orlivane were searched on each of them. Tolvarin was not searched on any of them. The table says what was found, and why the rest is missing.");
});

test("O42 nothing ran there: the reason is said once, and nothing about what was found", () => {
  const both = [{ name: "Zuvaqen", places: [rested(a), rested(b)] }, { name: "Tolvarin", places: [rested(a), rested(b)] }];
  assert.equal(comparedSaid(both), "But no name was searched on them. The reason: today's limited lookups are used up.");
  assert.equal(comparedSaid([{ name: "Zuvaqen", places: [rested(a)] }, { name: "Tolvarin", places: [broken(a)] }]), "But no name was searched on them. The table says why.");
  assert.equal(comparedSaid([{ name: "Zuvaqen" }]), "But no name was searched on them. The table says why.");
});

test("O43 the same for one name", () => {
  const found: SitesResult = { state: "answered", kind: "zindle", words: ["orchard", "ribbon", "kettle"], of: 3, service: "seeker", cached: false, more: 0, sites: [{ site: a, times: 3 }, { site: b, times: 2 }] } as SitesResult;
  const third = (places: PlaceResult[]) => sitesSaid(found, "Zuvaqen", places)[2];
  assert.equal(third([none(a), broken(b)]), "Then Zuvaqen was searched on a.example. No page with exactly this name was found on a.example. b.example could not be checked.");
  assert.equal(third([rested(a), broken(b)]), "But Zuvaqen could not be searched on any of them.");
  assert.match(third([none(a), none(b)])!, /^Then Zuvaqen was searched on each of them\./);
});

test("O44 the page takes the sentence from there, and holds none of its own", () => {
  const page = readFileSync(new URL("../web/app.ts", import.meta.url), "utf8");
  assert.match(page, /comparedSaid\(/);
  assert.doesNotMatch(page, /every name was searched/);
});
