/** What the result says when no exact page was found, and how a comparison is worded. Recorded and invented answers only. */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Answer } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { type Judged, rank } from "../src/shortlist.ts";
import { judge } from "../src/verdict.ts";
import { setup } from "./helpers.ts";

const BANNED = /Look closer|\bfree\b|available|Take it|nobody/i;
const checked = async (options: Parameters<typeof setup>[0] = {}, change: (a: Answer) => void = () => {}) => {
  const answer = await setup(options).checker.check(parseName("Zuvaqen"));
  change(answer);
  return answer;
};
const named = (name: string, answer: Answer): Judged => ({ name, verdict: judge(answer), ...(answer.places && { places: answer.places }) });
const place = (over: object) => ({ place: "etsy.com", service: "s", ms: 1, cached: false, how: "", state: "answered", page: null, exact: false, own: false, readBack: null, ...over }) as any;
const PAGE = { title: "Zuvaqen", url: "https://etsy.com/zuvaqen" };
const held = (a: Answer) => {
  if (a.checks.domains.state === "answered") a.checks.domains.facts.domains[0] = { domain: "zuvaqen.com", state: "held", url: "https://x.example/" };
};
const company = (domain: string) => (a: Answer) => {
  if (a.checks.companies.state === "answered") a.checks.companies.facts.companies.push({ name: "Zuvaqen", domain, url: `https://${domain}` });
};
const strong = (a: Answer) => {
  if (a.checks.web.state === "answered") a.checks.web.facts.entry = { title: "Zuvaqen (software)", url: "https://en.wikipedia.org/wiki/Zuvaqen_(software)" };
};

test("PG12 \"No exact page found.\" stands alone only when every check answered", async () => {
  const verdict = judge(await checked());
  assert.equal(verdict.line, "No exact page found. No page with exactly this name was found in the checks that answered, and zuvaqen.com can be registered.");
  assert.deepEqual([verdict.shown, verdict.advice, verdict.rest], ["No exact page found", "Take it", "All 6 checks answered."], "the value inside stays as it is documented");
  assert.deepEqual([verdict.cells.domains.word, verdict.cells.domains.text], ["Can be registered", "zuvaqen.com can be registered"]);
});

test("PG12 a missing check is named in the same sentence as the result, and the sentence that needs no check stands nowhere", async () => {
  for (const [fail, said] of [
    ["companyenrich:500", "companies could not be checked"],
    ["companyenrich:500,exa:500,tavily:500", "companies and web pages could not be checked"],
    ["gleif:500,vercel:500", "domains and the company register could not be checked"],
  ] as const) {
    const verdict = judge(await checked({ fail }));
    assert.equal(verdict.line, `No exact page found, but ${said}.`);
    assert.equal(verdict.reason, `No page with exactly this name was found, but ${said}.`);
    for (const text of [verdict.line, verdict.reason, verdict.rest]) {
      assert.doesNotMatch(text, BANNED);
      assert.doesNotMatch(text, /No exact page found\./);
    }
    assert.ok(verdict.line.startsWith(verdict.shown));
  }
});

test("PG12 so is a website that was not searched, a check that asked nobody, and one with half an answer", async () => {
  const unread = judge(await checked({}, (a) => { a.places = [place({ state: "failed", why: "x" })]; }));
  assert.equal(unread.line, "No exact page found, but etsy.com could not be checked.");
  const unsought = judge(await checked({}, (a) => { a.kind = "lamp"; a.sites = { kind: "lamp", words: [], service: "", ms: 1, cached: false, state: "failed", why: "x" }; }));
  assert.equal(unsought.line, "No exact page found, but websites for “lamp” could not be checked.");
  const idle = judge(await checked({}, (a) => {
    for (const id of ["companies", "web"] as const) a.checks[id] = { id, service: "", ms: 0, cached: false, state: "failed", why: "the lookups rest", notRun: true, resting: true } as any;
  }));
  assert.equal(idle.line, "No exact page found, but companies and web pages were not checked.");
  assert.equal(idle.advice, "Look closer");
  const half = judge(await checked({}, (a) => {
    a.followUps.meanings = { state: "failed", why: "x" } as any;
  }));
  assert.equal(half.line, "No exact page found, but the encyclopedia could not be checked in full.");
});

test("PG12 a page that was found is never denied", async () => {
  const mention = judge(await checked({}, (a) => { a.places = [place({ page: { title: "Things like Zuvaqen", url: PAGE.url } })]; }));
  assert.equal(mention.line, "No exact page found, but a page on etsy.com mentions the name, so look yourself whether it is meant.");
  assert.doesNotMatch(mention.rest, /mentions the name/, "said once");
  const unread = judge(await checked({}, (a) => { a.places = [place({ page: PAGE, exact: true, readBack: { state: "failed", why: "x" } })]; }));
  assert.equal(unread.line, "Look closer. A page with this name was found on etsy.com, but it was not confirmed.");
  const both = judge(await checked({ fail: "gleif:500" }, (a) => { a.places = [place({ page: PAGE, exact: true, readBack: { state: "failed", why: "x" } })]; }));
  assert.equal(both.line, unread.line);
  assert.match(both.rest, /The company register could not be checked in full, so this may change\./);
});

test("PG12 a few small uses keep \"Look closer\", and so does a name of which only the domain is gone", async () => {
  const few = judge(await checked({}, (a) => {
    if (a.checks.web.state === "answered") a.checks.web.facts.mentions = [{ title: "Zuvaqen: a poem", url: "https://poems.example/1" }];
  }));
  assert.match(few.line, /^Look closer\. Only one small use was found: the page "Zuvaqen: a poem" has this name\.$/);
  const gone = judge(await checked({}, held));
  assert.equal(gone.line, "Look closer. zuvaqen.com cannot be registered, but no page with exactly this name was found in the checks that answered.");
  assert.deepEqual([gone.shown, gone.cells.domains.word], ["Look closer", "Cannot be registered"]);
  const open = judge(await checked({}, (a) => { held(a); a.places = [place({ state: "failed", why: "x" })]; }));
  assert.equal(open.line, "Look closer. zuvaqen.com cannot be registered, and no page with exactly this name was found, but etsy.com could not be checked.");
});

test("PG13 with equal checks two names are compared by their conflicts, each with its reason", async () => {
  const [clear, crowded, avoid] = [named("One", await checked()), named("Two", await checked({}, company("zuvaqen.shop"))), named("Bad", await checked({}, strong))];
  assert.equal(rank([crowded, clear]).why, "One has weaker conflicts than Two. One: No page with exactly this name was found in the checks that answered, and zuvaqen.com can be registered. Two: The company Zuvaqen is on zuvaqen.shop.");
  assert.equal(rank([avoid, crowded, clear]).why, "One has weaker conflicts than the others. No page with exactly this name was found in the checks that answered, and zuvaqen.com can be registered.");
  for (const names of [[crowded, clear], [avoid, crowded, clear], [avoid, crowded]]) assert.doesNotMatch(rank(names).why, /Look closer|Avoid all|least taken|Take /);
});

test("PG13 names of the same strength are level, with the reason they share or one each", async () => {
  const [a, b, other] = [named("A1", await checked()), named("B1", await checked()), named("Bad", await checked({}, strong))];
  const shared = "No page with exactly this name was found in the checks that answered, and zuvaqen.com can be registered.";
  assert.equal(rank([a, b]).why, `A1 and B1 are level: ${shared}`);
  assert.equal(rank([a, b, { ...a, name: "C1" }]).why, `A1, B1 and C1 are level: ${shared}`);
  assert.equal(rank([other, a, b]).why, `A1 and B1 are level, with weaker conflicts than Bad: ${shared}`);
  const [shop, store] = [named("Shop", await checked({}, company("zuvaqen.shop"))), named("Store", await checked({}, company("zuvaqen.store")))];
  assert.equal(rank([shop, store]).why, "Shop and Store are level. Shop: The company Zuvaqen is on zuvaqen.shop. Store: The company Zuvaqen is on zuvaqen.store.");
  const two = rank([{ ...other, name: "Worse" }, other]);
  assert.match(two.why, /^Worse and Bad are level: /);
  assert.deepEqual(two.names.map((n) => n.line.startsWith("Avoid. ")), [true, true], "each still says it in its own row");
});

test("PG13 without equal checks there is no winner, nothing is called weaker, and the names stay as typed", async () => {
  const [whole, broken] = [named("Whole", await checked()), named("Broken", await checked({ fail: "companyenrich:500" }))];
  const one = rank([broken, whole]);
  assert.equal(one.why, "No winner: the names were not checked equally. Not checked in full for Broken: companies.");
  assert.deepEqual([one.ranked, one.names.map((n) => n.name)], [false, ["Broken", "Whole"]]);
  const dark = named("Dark", await checked({ fail: "companyenrich:500,gleif:500" }));
  assert.equal(rank([broken, dark]).why, "No winner: the names were not checked equally. Not checked in full for Dark: the company register. Companies could not be checked for any of them.");
});

test("PG13 a check that is missing for every name may still change who comes first, so there is no winner either", async () => {
  const fail = { fail: "companyenrich:500" };
  const [none, taken, bad] = [named("None", await checked(fail)), named("Taken", await checked({ fail: "companyenrich:500" }, held)), named("Bad", await checked(fail, strong))];
  const list = rank([taken, none]);
  assert.deepEqual([list.why, list.ranked, list.names.map((n) => n.name)], ["No winner yet: companies could not be checked for any of them.", false, ["Taken", "None"]]);
  assert.equal(rank([none, bad]).why, "No winner yet: companies could not be checked for any of them. Avoid Bad in any case: a missing check can only add to what was found.");
  assert.doesNotMatch(list.why, /weaker/);
});
