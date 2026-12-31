/** An entry under a title that is only spelled nearly like the name. Recorded answers, tests/fixtures/other-titles.json. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { FactsOf } from "../src/facts.ts";
import { isNearSpelling, isSameWriting, parseName } from "../src/names.ts";
import { byWeight } from "../src/page-lines.ts";
import { needOf } from "../src/needs.ts";
import { companiesByName } from "../src/readers.ts";
import { judge } from "../src/verdict.ts";
import { reply, type Sent, setup } from "./helpers.ts";

const recorded = JSON.parse(readFileSync(new URL("fixtures/other-titles.json", import.meta.url), "utf8"));
/** The whole check, with the encyclopedia's recorded answer for this name, and its list where one is given. */
async function checked(name: string, list?: string) {
  const { checker } = setup({ override: (s: Sent) => (s.route_id.includes("/page/summary/") && s.path_params.title.replaceAll("_", " ") === name ? reply(200, recorded[name]) : list && s.route_id.includes("/page/html/") ? reply(200, list) : undefined) });
  const answer = await checker.check(parseName(name));
  assert.ok(answer.checks.encyclopedia.state === "answered");
  return { answer, entry: (answer.checks.encyclopedia.facts as FactsOf["encyclopedia"]).entry!, verdict: judge(answer) };
}
const said = (verdict: ReturnType<typeof judge>, url: string) => verdict.reasons.filter((r) => r.source === url);

test("NS1 the barrel of a gun is a similar spelling, below the software that is called exactly Calibre", async () => {
  const { answer, entry, verdict } = await checked("Calibre", recorded["Calibre (disambiguation)"]);
  assert.deepEqual([entry.title, entry.exact, entry.near], ["Caliber", false, true]);
  assert.ok(answer.followUps.meanings?.state === "answered");
  const ordered = byWeight([entry, ...answer.followUps.meanings.shown], (l) => l.url, verdict.tiles.encyclopedia);
  assert.equal(ordered[0]!.title, "Calibre (software)");
  assert.equal(ordered.at(-1), entry);
  assert.equal(verdict.advice, "Avoid", "the software decides it, as before");
  assert.match(verdict.cells.encyclopedia.text, /Calibre \(software\)/);
});

test("NS2 a misspelled firm is no holder of the misspelling by itself", async () => {
  for (const name of ["Addidas", "Colour", "Calibre"]) {
    const { entry, verdict } = await checked(name);
    assert.equal(entry.near, true, name);
    assert.deepEqual(said(verdict, entry.url).filter((r) => r.level !== "note"), [], name);
    assert.ok(!verdict.uses.some((u) => u.url === entry.url), name);
    assert.ok(verdict.tiles.encyclopedia.last.includes(entry.url) && verdict.tiles.encyclopedia.first.length === 0, name);
    assert.match(verdict.cells.encyclopedia.text, new RegExp(`^A similar spelling, not this name: ${entry.title}`), name);
  }
});

test("NS3 the same thing under another title goes on counting", async () => {
  for (const [name, title, level] of [["Postgres", "PostgreSQL", "clash"], ["Photoshop", "Adobe Photoshop", "strong"], ["VSCode", "Visual Studio Code", "clash"], ["Golang", "Go (programming language)", "clash"], ["Wordpress", "WordPress", "strong"]] as const) {
    const { entry, verdict } = await checked(name);
    assert.deepEqual([entry.title, entry.near], [title, undefined]);
    assert.ok(said(verdict, entry.url).some((r) => r.level === level), `${name}: ${JSON.stringify(said(verdict, entry.url))}`);
  }
});

test("NS4 what is a spelling, and what is another title", () => {
  for (const [a, b] of [["Calibre", "Caliber"], ["Addidas", "Adidas"], ["Colour", "Color"], ["Gray", "Grey"], ["Aluminium", "Aluminum"]] as const) {
    assert.ok(isNearSpelling(a, b) && isNearSpelling(b, a), `${a} ${b}`);
  }
  for (const [a, b] of [["Café", "CAFE"], ["Word-Press", "WordPress"], ["Linear", "Linearity"], ["Golang", "Go"], ["Obsidian", "Obsidian Entertainment"], ["Go", "Ko"], ["C", "C++"]] as const) {
    assert.ok(!isNearSpelling(a, b) && !isNearSpelling(b, a), `${a} ${b}`);
  }
});

test("NS5 a listed holder of exactly the name counts, also where its link leads to the similar spelling", async () => {
  const { checker } = setup({ override: (s: Sent) => (s.route_id.includes("/page/summary/") ? reply(200, recorded.Calibre) : undefined) });
  const answer = await checker.check(parseName("Calibre"));
  assert.ok(answer.checks.encyclopedia.state === "answered");
  const { url } = answer.checks.encyclopedia.facts.entry!;
  answer.followUps.meanings = { service: "wikipedia", ms: 1, cached: false, state: "answered", page: null, more: 0, shown: [{ title: "Calibre", description: "a software company", tech: true, exact: true, past: false, url }] } as any;
  assert.ok(judge(answer).reasons.some((r) => r.check === "encyclopedia" && r.level === "strong"));
});

test("NS5 where there is no list, an entry titled with exactly the name and a kind is looked for", async () => {
  const page = { type: "standard", title: "Addidas (software)", description: "Note-taking application", extract: "Addidas is a note-taking application.", content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Addidas_(software)" } } };
  const { checker } = setup({ override: (s: Sent) => (s.route_id.includes("/page/summary/") && s.path_params.title.startsWith("Addidas") ? (s.path_params.title === "Addidas" ? reply(200, recorded.Addidas) : /software/.test(s.path_params.title) ? reply(200, page) : reply(404, {})) : undefined) });
  const { advice, reasons } = judge(await checker.check(parseName("Addidas")));
  assert.equal(advice, "Avoid");
  assert.ok(reasons.some((r) => r.level === "strong" && /^Addidas \(software\)/.test(r.text)));
});

test("NS1 the page says it beside the entry", () => {
  assert.match(readFileSync(new URL("../web/app.ts", import.meta.url), "utf8"), /entry\.near \? "Similar spelling, not this name: "/);
});

const WAYS: [string, string][] = [
  ["Johnson and Johnson", "Johnson & Johnson"], ["Ben and Jerrys", "Ben & Jerry's"], ["A&B", "A and B"],
  ["Street Fighter 2", "Street Fighter II"], ["Final Fantasy 7", "Final Fantasy VII"], ["Grand Theft Auto 5", "Grand Theft Auto V"], ["Rocky 4", "Rocky IV"], ["Version 9", "Version IX"], ["Part 14", "Part XIV"],
  ["Mueller", "Müller"], ["Muller", "Müller"], ["Duesseldorf", "Düsseldorf"], ["Citroen", "Citroën"], ["Soerensen", "Sørensen"], ["Strasse", "Straße"], ["Mueller and Soehne 2", "Müller & Söhne II"],
  ["WORDPRESS", "WordPress"], ["Haagen Dazs", "Häagen-Dazs"], ["Spider Man", "Spider-Man"], ["Spiderman", "Spider-Man"], ["Levis", "Levi's"], ["Levi’s", "Levi's"],
];
test("NS6 another way to write the same name is no similar spelling, in both directions", () => {
  for (const [a, b] of WAYS) for (const [one, other] of [[a, b], [b, a]] as const) {
    assert.ok(isSameWriting(one, other), `${one}, ${other}`);
    assert.ok(!isNearSpelling(one, other), `${one}, ${other}`);
  }
  for (const [a, b] of [["Calibre", "Caliber"], ["Addidas", "Adidas"], ["Colour", "Color"], ["Muller", "Mueller"], ["Street Fighter 2", "Street Fighter III"], ["Mix", "1009"], ["VI", "6"], ["C", "C++"]] as const) {
    assert.ok(!isSameWriting(a, b) && !isSameWriting(b, a), `${a}, ${b}`);
  }
});

test("NS6 recorded: the encyclopedia's own way to write it counts as it did", async () => {
  for (const name of ["Johnson and Johnson", "Ben and Jerrys", "Marks and Spencer", "Street Fighter 2", "Final Fantasy 7", "Grand Theft Auto 5", "Citroen", "Haagen-Dazs", "Duesseldorf", "Toys R Us"]) {
    const { entry, verdict } = await checked(name);
    assert.equal(entry.near, undefined, name);
    assert.doesNotMatch(verdict.cells.encyclopedia.text, /similar spelling/, name);
  }
  assert.match((await checked("Johnson and Johnson")).verdict.cells.encyclopedia.text, /^In the encyclopedia this name leads to Johnson & Johnson/);
});

test("NS6 the spare for companies uses the same rule", () => {
  const spare = needOf("companies").ways[1]!;
  const read = (name: string, called: string) => companiesByName.read({ results: [{ url: "https://x.example/", entities: [{ type: "company", properties: { name: called } }] }] }, parseName(name), spare);
  for (const [a, b] of [...WAYS, ["Mueller", "Müller GmbH"]] as [string, string][]) assert.deepEqual([read(a, b).companies.length, read(a, b).similar], [1, []], `${a}, ${b}`);
  assert.deepEqual([read("Calibre", "Caliber").companies.length, read("Calibre", "Caliber").similar], [0, ["Caliber"]]);
});

test("NS7 every recorded name beside step-7d: only the differences that CHECKS.md lists", async () => {
  const load = (file: string) => JSON.parse(readFileSync(new URL(`fixtures/${file}.json`, import.meta.url), "utf8"));
  const { names } = load("before-spelling") as { names: Record<string, [string, string, string]> };
  const [kinds, holders] = [load("kinds"), load("known-holders")];
  const listed = [...readFileSync(new URL("../CHECKS.md", import.meta.url), "utf8").matchAll(/^\| (\w+) \| .* \| a similar spelling/gm)].map(([, name]) => name);
  const differ: string[] = [];
  for (const [name, [advice, word, text]] of Object.entries(names)) {
    const page = recorded[name] ? { status: 200, body: recorded[name] } : holders[name] ? { status: 200, body: holders[name].pages[name] } : kinds[name].page;
    const { checker } = setup({ override: (s: Sent) => (s.route_id.includes("/page/summary/") && s.path_params.title.replaceAll("_", " ") === name ? reply(page.status, page.body) : undefined) });
    const now = judge(await checker.check(parseName(name)));
    assert.equal(now.advice, advice, name);
    // Since step 11e the page says of a search only what we did with its answer.
    const said = text.replace("a search found no list of meanings,", "we picked out no list of meanings from the results of a search,");
    if (now.cells.encyclopedia.word !== word || now.cells.encyclopedia.text !== said) differ.push(name);
  }
  assert.equal(Object.keys(names).length, 80);
  assert.deepEqual(differ.sort(), listed.sort());
});

/** A redirect of the encyclopedia, made up. */
const leading = (title: string) => ({ override: (s: Sent) => (s.route_id.includes("/page/summary/") ? reply(200, { type: "standard", title, description: "Annual final", extract: `${title} was played in February.`, content_urls: { desktop: { page: `https://en.wikipedia.org/wiki/${title.replaceAll(" ", "_")}` } } }) : undefined) });
test("NS8 a number in place of letters is no other spelling: the name leads there", async () => {
  for (const [name, title] of [["Super Bowl 40", "Super Bowl XL"], ["Super Bowl 50", "Super Bowl L"], ["Super Bowl XL", "Super Bowl 40"], ["Super Bowl 41", "Super Bowl 42"]] as const) {
    const answer = await setup(leading(title)).checker.check(parseName(name));
    const { text } = judge(answer).cells.encyclopedia;
    assert.match(text, new RegExp(`^The name leads to: ${title}`), `${name}: ${text}`);
    assert.ok(answer.checks.encyclopedia.state === "answered" && !answer.checks.encyclopedia.facts.entry!.near, name);
  }
  assert.ok(isSameWriting("Rocky 4", "Rocky IV"));
  for (const [a, b] of [["Calibre", "Caliber"], ["Calibre 2", "Caliber 2"], ["2 Calibre 3", "2 Caliber 3"]] as const) assert.ok(isNearSpelling(a, b) && isNearSpelling(b, a), `${a}, ${b}`);
  for (const [a, b] of [["Super Bowl 40", "Super Bowl XL"], ["Studio 54", "Studio 55"], ["Boeing 7", "Boeing T"]] as const) assert.ok(!isNearSpelling(a, b) && !isNearSpelling(b, a), `${a}, ${b}`);
});
