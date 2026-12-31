/** The one plain line on how a check's service was chosen. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Answer, CallRow, RanRow, SearchRow } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { chosenSaid, howFound, withAges } from "../src/place-said.ts";
import { setup } from "./helpers.ts";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const picked = (service: string, over = {}) => ({ service, routeId: `${service}:post:/search`, why: "", detail: "", ...over });
const search = (over: Partial<SearchRow> = {}): SearchRow =>
  ({ step: "search", part: "web", source: "live", searchedAt: "2026-12-30T10:00:00Z", asked: ["x"], servicesFound: ["a", "tavily", "b", "exa", "c"], picked: [picked("tavily"), picked("exa")], passedOver: [], pinnedBecause: null, ms: 1, attempts: [], ...over });
const call = (service: string, over: Partial<CallRow> = {}): CallRow =>
  ({ step: "call", part: "web", source: "live", service, routeId: `${service}:post:/search`, outcome: "ok", status: 200, ms: 1, attempts: [], paid: 0, note: "", ...over });
const failed = (service: string) => call(service, { outcome: "server_error", status: 500, note: "the service had an error (500)" });
const kept = (minutes: number) => ({ source: "kept" as const, ageMs: minutes * 60_000 });

test("CH1 how many were offered, which one was taken, why, and how old the search was", () => {
  const said = (over: Partial<SearchRow>) => chosenSaid([search(over), call("tavily")]);
  assert.equal(said(kept(9)), "Produck's search offered 5 services, we took tavily, the first one that fits. Searched 9 minutes before this check.");
  assert.match(said({}), / Searched during this check\.$/);
  for (const [minutes, age] of [[0.2, "less than a minute"], [1, "1 minute"], [59, "59 minutes"], [60, "1 hour"], [340, "6 hours"]] as const) assert.match(said(kept(minutes)), new RegExp(` Searched ${age} before this check\\.$`));
  assert.match(chosenSaid([search(), call("exa")]), /we took exa, the next one that fits\./, "never called the first when it was not");
  assert.equal(chosenSaid([search()]), "", "nothing is said before a service was asked");
});

test("CH1 every number and name in the line stands in the record of a whole check", async () => {
  const { checker } = setup();
  const { ran } = await checker.check(parseName("Zuvaqen"));
  for (const part of ["domains", "legal", "encyclopedia", "companies", "code", "web"] as const) {
    const rows = ran.filter((r) => r.part === part);
    const row = rows.find((r): r is SearchRow => r.step === "search")!;
    const line = chosenSaid(rows);
    assert.ok(line.startsWith(`Produck's search offered ${row.servicesFound.length} services`), line);
    assert.ok(line.includes(rows.find((r): r is CallRow => r.step === "call")!.service), line);
    assert.equal(/only \w+ fits/.test(line), row.picked.filter((p) => !p.pinned).length === 1, line);
  }
});

test("CH2 only one that fits, a written-down route, one left alone, one not called, and a failure", () => {
  const one = { servicesFound: ["a", "vercel"], picked: [picked("vercel")] };
  assert.match(chosenSaid([search(one), call("vercel")]), /^Produck's search offered 2 services, only vercel fits\. Searched/);
  assert.equal(chosenSaid([search({ servicesFound: [], picked: [picked("vercel", { pinned: true })], pinnedBecause: "it failed" }), call("vercel")]), "Produck's search gave no service that fits, so we took vercel, which is written in our code.");
  assert.match(chosenSaid([search(), call("exa", { leftAlone: { service: "tavily", until: "2026-12-30T10:01:00Z" } })]), /offered 5 services\. tavily had asked us to wait, so we took exa\./);
  assert.match(chosenSaid([search(), call("tavily", { outcome: "busy", status: null, note: "too many checks were running at once" })]), /It was not called, because too many checks were running at once\.$/);
  assert.match(chosenSaid([search(), failed("tavily"), call("exa", { switchedFrom: "tavily" })]), /It failed \(the service had an error \(500\)\), so exa answered\.$/);
  assert.match(chosenSaid([search(), failed("tavily"), failed("exa")]), /It failed \(.*\), and so did exa \(.*\)\.$/);
  assert.match(chosenSaid([search(), failed("tavily"), search({ again: true }), call("other")]), /Asked anew, the search gave other\. Its answer does not replace this check\.$/);
});

test("CH3 two searches keep a time each, and an answer that was there claims no search", () => {
  const both = search({ ...kept(300), beside: { asked: ["y"], source: "live", searchedAt: "2026-12-30T15:00:00Z" } });
  assert.match(chosenSaid([both, call("tavily")]), /Searched 5 hours before this check, and for all websites during this check\.$/);
  assert.doesNotMatch(chosenSaid([call("gleif", { source: "saved" })]), /offered|Searched/);
  assert.equal(chosenSaid([call("github", { source: "shared" })]), "The same question was already on its way to github, so its answer is used here.");
});

test("CH4 in a saved run the age counts up to that day, and the old wording is gone", () => {
  const row = withAges(search({ source: "kept" }), Date.parse("2026-12-30T10:09:00Z"));
  assert.match(chosenSaid([row, call("tavily")]), /Searched 9 minutes before/);
  for (const file of ["saved-run", "one-kind", "other-kind"]) {
    const { answer } = JSON.parse(read(`runs/${file}.json`)).lines.at(-1) as { answer: Answer };
    for (const { place } of answer.places ?? []) {
      const how = howFound(place, answer.ran as RanRow[]);
      assert.match(how, /^(?:Produck's search offered \d+ services|The same question)/, `${file} ${place}`);
      assert.doesNotMatch(how, /Neither|None is|open to us/);
    }
  }
});

test("CH5 the line is seen without a click, and each step is in the fold under it", () => {
  const script = read("web/app.ts");
  assert.match(script, /class: "quiet chosen", hidden: "" \}\), el\("details", \{\}, el\("summary", \{\}, "How it was found"\), el\("ol", \{ class: "trail" \}\)/);
  assert.match(script, /chosenSaid\(ranNow\.filter/);
  assert.match(script, /Next in line if it fails: /, "the others that are open to us are still named");
});
