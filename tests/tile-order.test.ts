/** In each tile the line that weighs most comes first, and what holds nothing comes last. Recorded answers. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Answer } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { byWeight } from "../src/page-lines.ts";
import { judge } from "../src/verdict.ts";
import { reply, type Sent, setup } from "./helpers.ts";

const load = (file: string) => JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8"));
const WIKI = "https://en.wikipedia.org/wiki/";
const doneIn = (file: string): Answer => load(`../runs/${file}.json`).lines.at(-1).answer;
/** The encyclopedia's own service is down, so the recorded search gives the entry and the others of this name. */
const obsidian = (s: Sent) => (s.route_id.startsWith("wikipedia:") ? reply(500, null) : s.body?.includeDomains?.[0] === "en.wikipedia.org" ? reply(200, load("fixtures/entry-search.json")) : undefined);
const encyclopediaLines = ({ checks, followUps }: Answer) => {
  const { encyclopedia } = checks;
  assert.ok(encyclopedia.state === "answered" && followUps.meanings?.state === "answered");
  return [{ title: encyclopedia.facts.entry!.title, url: encyclopedia.facts.entry!.url as string | null }, ...followUps.meanings.shown];
};

test("TO1 the volcanic glass stands below the software that decides the advice", async () => {
  const { checker } = setup({ override: obsidian });
  const answer = await checker.check(parseName("Obsidian"));
  const { advice, tiles, reasons } = judge(answer);
  assert.equal(advice, "Avoid");
  const lines = encyclopediaLines(answer);
  assert.equal(lines[0]!.title, "Obsidian", "as it came");
  const ordered = byWeight(lines, (l) => l.url, tiles.encyclopedia);
  assert.equal(ordered[0]!.url, `${WIKI}Obsidian_(software)`);
  assert.equal(ordered[0]!.url, reasons.find((r) => r.check === "encyclopedia")!.source, "the same as in the advice");
  assert.equal(ordered.at(-1)!.url, `${WIKI}Obsidian`);
  assert.equal(ordered.length, lines.length);
});

test("TO2 the first line of a tile is the one that its label and the advice speak of", () => {
  const marrow = doneIn("saved-run");
  const { tiles, cells } = judge(marrow);
  assert.ok(marrow.checks.companies.state === "answered");
  const { companies } = marrow.checks.companies.facts;
  assert.equal(companies[0]!.domain, "marrow.red", "as it came");
  assert.equal(byWeight(companies, (c) => c.url, tiles.companies)[0]!.url, cells.companies.source);
  for (const file of ["saved-run", "caused-failure", "one-kind", "other-kind"]) {
    const answer = doneIn(file);
    const all = judge(answer);
    for (const id of ["legal", "companies", "code"] as const) {
      const check = answer.checks[id];
      if (check.state !== "answered" || !["strong", "clash"].includes(all.cells[id].state)) continue;
      const lines: { url: string }[] = "entities" in check.facts ? check.facts.entities : "companies" in check.facts ? check.facts.companies : check.facts.repos;
      assert.equal(byWeight(lines, (l) => l.url, all.tiles[id])[0]!.url, all.cells[id].source, `${file} ${id}`);
    }
  }
});

test("TO3 what was not weighed keeps its order, before what holds nothing, and no line is lost", () => {
  const order = (first: string[], last: string[]) => byWeight(["w", "a", "b", "c"], (l) => l, { first, last }).join("");
  assert.equal(order([], []), "wabc");
  assert.equal(order(["b"], ["w"]), "bacw");
  assert.equal(order(["c", "a"], []), "cawb");
  assert.equal(byWeight([null, "a"], (l) => l, { first: ["a"], last: [] }).join(), "a,");
});

test("TO4 a project that is only made for the name comes after the one that has it", async () => {
  const project = (path: string, about: string, stars: number) => ({ name: path.split("/")[1], full_name: path, html_url: `https://github.com/${path}`, url: "https://api.github.com/x", description: about, stargazers_count: stars, pushed_at: "2026-12-01T00:00:00Z", archived: false });
  const items = [project("someone/zuvaqen", "Unofficial client for Zuvaqen", 900), project("other/zuvaqen", "A build tool", 40)];
  const { checker } = setup({ override: (s) => (s.route_id === "github:get:/search/repositories" ? reply(200, { total_count: 2, items }) : undefined) });
  const answer = await checker.check(parseName("Zuvaqen"));
  assert.ok(answer.checks.code.state === "answered");
  const { repos } = answer.checks.code.facts;
  assert.deepEqual(repos.map((r) => r.path), ["someone/zuvaqen", "other/zuvaqen"]);
  assert.deepEqual(byWeight(repos, (r) => r.url, judge(answer).tiles.code).map((r) => r.path), ["other/zuvaqen", "someone/zuvaqen"]);
});

test("TO5 the page draws every tile in this order when all is judged, held domains first when they decide", () => {
  const script = readFileSync(new URL("../web/app.ts", import.meta.url), "utf8");
  assert.match(script, /arrange\(answer\);/);
  for (const what of ["entities", "facts.companies", "facts.repos", "facts.mentions"]) assert.ok(script.includes(`byWeight(${what}, `), what);
  assert.match(script, /verdict\?\.taken, verdict\?\.cells\.domains\.state === "clash"\)/);
});
