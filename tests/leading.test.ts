/** Who is named first when one name was typed alone, and what kind of thing that holder is. All holders are invented. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Answer, CheckId, FactsOf } from "../src/facts.ts";
import type { Meaning } from "../src/meanings.ts";
import { judge, leadingOf } from "../src/verdict.ts";

const NAME = "Velmora";
const WIKI = "https://en.wikipedia.org/wiki/Velmora";
const PROJECT = "https://github.com/velmora/velmora";
const free: FactsOf = {
  domains: { domains: ["com", "dev"].map((e) => ({ domain: `velmora.${e}`, state: "free", price: 10, renewal: 10, years: 1, premium: false, url: "https://shop.example/" })) },
  legal: { entities: [], total: 0, read: 0 }, encyclopedia: { entry: null }, companies: { companies: [], nearNames: 0 },
  code: { repos: [], account: null, nearNames: 0 }, web: { site: null, entry: null, mentions: [], nearNames: 0 },
};
type Entry = NonNullable<FactsOf["encyclopedia"]["entry"]>;
interface Given { article?: Partial<Entry>; listed?: Partial<Meaning>[]; stars?: number; about?: string; changed?: string; com?: string; extra?: Partial<Answer> }
function answer({ article, listed, stars, about, changed = "2026-12-01", com, extra }: Given): Answer {
  const facts = { ...free };
  if (article) facts.encyclopedia = { entry: { title: NAME, url: WIKI, kind: "made", description: "", exact: true, ...article } };
  if (listed && !article) facts.encyclopedia = { entry: { title: NAME, url: WIKI, kind: "common", description: "", exact: true } };
  if (stars !== undefined) facts.code = { repos: [{ path: "velmora/velmora", url: PROJECT, sameRepoName: true }], account: null, nearNames: 0 };
  if (com) facts.companies = { companies: [{ name: NAME, domain: "velmora.com", url: "https://velmora.com" }], nearNames: 0 };
  const quiet = Date.parse("2026-12-31") - Date.parse(changed) > 365 * 86_400_000;
  return {
    name: NAME, ran: [],
    checks: Object.fromEntries((Object.keys(facts) as CheckId[]).map((id) => [id, { id, service: "s", ms: 1, cached: false, state: "answered", facts: facts[id] }])) as unknown as Answer["checks"],
    followUps: {
      variants: null,
      meanings: listed ? { state: "answered", page: { title: `${NAME} (disambiguation)`, url: `${WIKI}_(disambiguation)` }, more: 0, shown: listed.map((m, i) => ({ title: `${NAME} (${i})`, description: "", url: `${WIKI}_(${i})`, tech: true, exact: true, past: false, ...m })) } : null,
      repo: stars === undefined ? null : { state: "answered", path: "velmora/velmora", url: PROJECT, stars, pushedAt: `${changed}T00:00:00Z`, archived: false, life: quiet ? "quiet" : "alive", ...(about && { about }) },
    },
    ...extra,
  };
}
const headed = (given: Given) => judge(answer(given)).reason;
const kinds = (given: Given) => { const l = leadingOf(answer(given)); return l && [l.known.kind, l.also?.kind, l.level]; };

test("LH1 a living code project stands before an item of the encyclopedia's list, which stays among the reasons", () => {
  const given: Given = { listed: [{ title: "Velmora: School Maths", description: "an educational maths program", exact: true }], stars: 8037, about: "A website analytics tool" };
  const verdict = judge(answer(given));
  assert.match(verdict.reason, /^velmora\/velmora, a code project with this name, is alive, with 8,037 stars/i);
  assert.ok(verdict.reasons.some((r) => r.level === "strong" && r.text.includes("educational maths program")), "the other holder stays");
  // In a comparison nothing has changed.
  const compared = judge(answer(given), { compared: true });
  assert.match(compared.reason, /educational maths program/);
  assert.deepEqual(new Set(compared.reasons.map((r) => r.text)), new Set(verdict.reasons.map((r) => r.text)), "the same holders");
  assert.deepEqual([compared.advice, compared.label], [verdict.advice, verdict.label]);
  assert.deepEqual(kinds(given), ["website analytics tool", "educational maths program", undefined]);
});

test("LH2 the article about something that is still there leads, also over strong holders, and the company on the .com comes next", () => {
  const given: Given = { article: { description: "Team chat software" }, stars: 21_000, about: "Velmora server and web application", com: "x" };
  const verdict = judge(answer(given));
  assert.match(verdict.reason, /^Velmora is in the encyclopedia: Team chat software/);
  assert.match(verdict.reasons[1]!.text, /velmora\.com/);
  assert.match(verdict.reasons[2]!.text, /21,000 stars/);
  assert.equal(verdict.advice, "Avoid");
  assert.deepEqual(kinds(given), ["team chat software", undefined, undefined]);
});

test("LH3 an article that only tells the year a thing came out leads when no strong holder is there, and else stands after the living ones", () => {
  assert.match(headed({ article: { description: "2018 board game" }, com: "x" }), /2018 board game/);
  assert.deepEqual(kinds({ article: { description: "2018 board game" }, com: "x" }), ["board game", undefined, undefined]);
  const old: Given = { article: { description: "1994 video game" }, stars: 5000, about: "A text editor" };
  assert.match(headed(old), /5,000 stars/);
  assert.deepEqual(kinds(old), ["text editor", "video game", undefined]);
});

test("LH4 what ended or only was comes after a living strong holder, and never tells a kind", () => {
  for (const time of [{ past: true as const }, { unclear: true as const }]) {
    const article = { kind: "organisation" as const, description: "Danish airline", ...time };
    assert.match(headed({ article, stars: 3000, about: "A text editor" }), /3,000 stars/);
    assert.match(headed({ article }), /Danish airline/, "alone it is still named");
    assert.equal(kinds({ article }), null);
  }
  assert.equal(kinds({ listed: [{ description: "a former text editor", past: true }] }), null);
});

test("LH5 two holders on one rung with different kinds are both told, and neither leads; one that is unclear hides the lead too", () => {
  const two: Given = { listed: [{ description: "a web browser" }, { description: "a photo editor" }] };
  assert.deepEqual(kinds(two), ["web browser", "photo editor", true]);
  assert.deepEqual(kinds({ listed: [{ description: "a web browser" }, { description: "a fast web browser" }] }), ["web browser", undefined, undefined]);
  assert.equal(kinds({ listed: [{ description: "a web browser" }, { description: "software" }] }), null);
});

test("LH6 weak, near, former or silent holders tell no kind: then all is as before", () => {
  for (const given of [
    {}, { stars: 900, about: "A text editor" }, { stars: 5000, about: "Text editing at its best" }, { stars: 5000 }, { stars: 5000, about: "A text editor", changed: "2025-01-01" },
    { com: "x" }, { article: { description: "" } }, { article: { description: "Unit of length", kind: "word" as const } }, { article: { title: "Velmoora", exact: false, near: true as const, description: "Text editor" } },
    { article: { title: "Velmora Labs", exact: false, description: "Text editor" } }, { listed: [{ title: "Velmora Cloud", url: `${WIKI}_Cloud`, exact: false, description: "a text editor" }] },
    { article: { description: "Text editor inspired by Velmora" } }, { article: { description: "Logiciel de messagerie pour les équipes" } },
  ] satisfies Given[]) assert.equal(kinds(given), null, JSON.stringify(given));
  // A company on the .com stands before the project, and nobody says its trade.
  assert.equal(kinds({ stars: 5000, about: "A text editor", com: "x" }), null);
});

test("LH7 a kind or websites given by the visitor, and a comparison, read nothing and keep their order", () => {
  const given: Given = { article: { description: "Team chat software" }, stars: 21_000, about: "A chat server" };
  assert.equal(leadingOf(answer({ ...given, extra: { kind: "font" } })), null);
  assert.equal(leadingOf(answer({ ...given, extra: { places: [] } })), null);
  assert.match(judge(answer({ ...given, extra: { kind: "font" } })).reason, /21,000 stars/);
  assert.match(judge(answer(given), { compared: true }).reason, /21,000 stars/);
});

test("LH8 when a kind was read, the websites found for it change the verdict only by a page of exactly this name", () => {
  const known = { kind: "board game", source: WIKI, says: "2018 board game" };
  const sites = { kind: "board game", words: ["a", "b", "c"], service: "exa", ms: 1, cached: false, state: "answered" as const, of: 3, sites: [{ site: "games.example", times: 3 }], more: 0 };
  const before = judge(answer({ article: { description: "2018 board game" } }));
  const none = judge(answer({ article: { description: "2018 board game" }, extra: { known, sites, places: [{ place: "games.example", kind: "board game", service: "exa", ms: 1, cached: false, how: "", state: "answered", page: null, exact: false, own: false, readBack: null }] } }));
  assert.deepEqual([none.advice, none.reason], [before.advice, before.reason]);
  const page = { title: "Velmora", url: "https://games.example/velmora" };
  const found = judge(answer({ article: { description: "2018 board game" }, extra: { known, sites, places: [{ place: "games.example", kind: "board game", service: "exa", ms: 1, cached: false, how: "", state: "answered", page, exact: true, own: false, titled: { exact: true, kind: false }, readBack: { state: "answered", works: true } }] } }));
  assert.deepEqual([before.advice, found.advice], ["Look closer", "Avoid"]);
  assert.match(found.reason, /^Games\.example has a page titled Velmora|^games\.example has a page titled Velmora/);
});

test("LH9 the saved runs: typed alone, Everdell is led by the board game, and the company stays; every saved page keeps its advice", () => {
  const saved = (run: string) => JSON.parse(readFileSync(new URL(`../runs/${run}.json`, import.meta.url), "utf8")).lines.at(-1).answer as Answer;
  const { kind: _kind, sites: _sites, places: _places, followUps: { sameKind: _sameKind, ...followUps }, ...rest } = saved("one-kind");
  const alone: Answer = { ...rest, followUps };
  const verdict = judge(alone);
  assert.match(verdict.reason, /^Everdell is in the encyclopedia: .*board game/);
  assert.ok(verdict.reasons.some((r) => /everdell\.co\.uk/.test(r.text)));
  assert.equal(leadingOf(alone)?.known.kind, "board game");
  const compared = judge(alone, { compared: true });
  assert.deepEqual([verdict.advice, verdict.reasons.map((r) => r.text).sort()], [compared.advice, compared.reasons.map((r) => r.text).sort()]);
  for (const run of ["one-kind", "other-kind"]) assert.equal(leadingOf(saved(run)), null, "the visitor's own kind wins");
  for (const run of ["saved-run", "caused-failure"]) {
    const answer = saved(run);
    const shown = (answer as Answer & { verdict: { advice: string; reason: string } }).verdict;
    // Recorded in the words of that day.
    const today = shown.reason.replace(/its own page (".+") points to software/, "a page of its own website is titled $1");
    assert.deepEqual([judge(answer).advice, judge(answer).reason], [shown.advice, today], run);
  }
});
