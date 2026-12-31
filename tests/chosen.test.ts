/** The one plain line on how a check's service was chosen. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Answer, CallRow, RanRow, SearchRow } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { servicesSaid } from "../src/page-lines.ts";
import { chosenSaid, howFound, noRouteSaid, withAges } from "../src/place-said.ts";
import { Planner } from "../src/planner.ts";
import { CallError } from "../src/reliability.ts";
import type { RouterClient } from "../src/router.ts";
import { recordedSearch, setup } from "./helpers.ts";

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
  assert.match(chosenSaid([search(), call("tavily", { outcome: "busy", status: null, note: "too many checks were running at once" })]), /It was not asked, because too many checks were running at once\.$/);
  assert.match(chosenSaid([search(), failed("tavily"), call("exa", { switchedFrom: "tavily" })]), /It failed \(the service had an error \(500\)\), so exa answered\.$/);
  assert.match(chosenSaid([search(), failed("tavily"), failed("exa")]), /It failed \(.*\), and so did exa \(.*\)\.$/);
  assert.match(chosenSaid([search(), failed("tavily"), search({ again: true }), call("other", { about: "a new question" })]), /Asked anew, the search gave other\. Its answer does not replace this check\.$/);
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

test("CH6 a search that failed, one that was late and one that found nothing that fits are told apart", async () => {
  const cases: [() => unknown, RegExp][] = [
    [() => { throw new CallError("server_error", "the router had an error (500)"); }, /^Produck's search failed: the router had an error \(500\), so we took /],
    [() => { throw new CallError("timeout", "no answer within 10 s"); }, /^Produck's search did not answer in time, so we took /],
    [() => ({ odd: true }), /^Produck's search gave an answer that could not be read, so we took /],
    [() => ({ services: ["x"], routes: [] }), /^Produck's search gave no service that fits, so we took /],
  ];
  for (const [answer, said] of cases) {
    const router = { search: async () => ({ value: answer(), attempts: [] }), execute: async () => { throw new Error("no call here"); } } as unknown as RouterClient;
    const { plan } = await new Planner(router).plan("web");
    const row = search({ servicesFound: [], picked: [picked(plan.routes[0]!.service, { pinned: true })], pinnedBecause: plan.pinnedBecause! });
    const line = chosenSaid([row, call(plan.routes[0]!.service)]);
    assert.match(line, said);
    assert.match(servicesSaid([row]).join(" "), new RegExp(`it ${noRouteSaid(plan.pinnedBecause!).replace(/[()]/g, "\\$&")}, so we took one that is written in our code`));
    if (!/no service that fits/.test(said.source)) assert.doesNotMatch(line, /no service that fits/);
  }
});

test("CH7 a search that another website of the same check had made was made during this check", async () => {
  const places = ["replicate.com", "pypi.org", "npmjs.com"];
  const { checker } = setup();
  const first = await checker.check(parseName("Zuvaqen"), undefined, places);
  const rows = first.ran.filter((r): r is SearchRow => r.step === "search" && r.part === "places");
  assert.ok(rows.some((r) => r.source === "kept" || r.beside?.source === "kept"), "one search served several of them");
  for (const { place, how } of first.places!) assert.match(how, / Searched during this check\./, `${place}: ${how}`);
  for (const { place, how } of first.places!) assert.doesNotMatch(how, /before this check/, `${place}: ${how}`);
});

test("CH7 a search kept from an earlier check was made before this one", async () => {
  let now = Date.parse("2026-12-30T10:00:00Z");
  const router = { search: async (script: string) => ({ value: (recordedSearch(script) as { result: unknown }).result, attempts: [] }) } as unknown as RouterClient;
  const planner = new Planner(router, () => now);
  const place = async (minutes: number, name: string) => {
    now += minutes * 60_000;
    const { began, plan } = planner.forOne();
    now += 4000; // the check goes on for a while before it needs the plan
    const planned = await plan("places", name);
    return howFound(name, [withAges(search({ part: "places", place: name, source: planned.reused ? "kept" : "live", searchedAt: planned.plan.searchedAt, servicesFound: planned.plan.services, picked: [picked("tavily")],
      ...(planned.beside && { beside: { asked: [], source: planned.beside.reused ? "kept" : "live", searchedAt: planned.beside.searchedAt } }) }), began!), { ...call("tavily"), part: "places", place: name }]);
  };
  assert.match(await place(0, "pypi.org"), / Searched during this check\.$/);
  assert.match(await place(5, "pypi.org"), / Searched 5 minutes before this check\.$/);
  assert.match(await place(1, "npmjs.com"), / Searched during this check, and for all websites 6 minutes before this check\.$/);
});

test("CH7 a saved run that is opened later: what was searched after it began was searched during it", () => {
  const recordedAt = Date.parse("2026-12-30T10:00:00Z");
  const said = (searchedAt: string) => chosenSaid([withAges(search({ source: "kept", searchedAt }), recordedAt), call("tavily")]);
  assert.match(said("2026-12-30T10:00:00.001Z"), / Searched during this check\.$/);
  assert.match(said("2026-12-30T09:59:50Z"), / Searched less than a minute before this check\.$/);
  assert.match(said("2026-12-30T07:00:00Z"), / Searched 3 hours before this check\.$/);
  // Stored with an age of its own time, it is told anew.
  assert.match(chosenSaid([withAges(search({ source: "kept", searchedAt: "2026-12-30T10:00:02Z", ageMs: 30 }), recordedAt), call("tavily")]), / Searched during this check\.$/);
});
