/** The saved examples of the first screen and the closed lines of the folded parts: each is read from a record. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Answer, CallRow, RanRow } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { addressParts, basicLine, chosenLine, comparedLine, failedSaid, firstFailure, leftSaid, notCheckedLine, passedBefore, passedSaid, routerExample, routerSaid, sideLine, siteSaid, sitesFrom, triedSaid, whoAnswered } from "../src/page-lines.ts";
import { type SavedComparison, type SavedRun, shownComparison, savedRecords, type StreamLine } from "../src/server.ts";
import { type Judged, rank } from "../src/shortlist.ts";
import { judge, NOT_CHECKED, NOT_CONFIRMED } from "../src/verdict.ts";
import { setup } from "./helpers.ts";

const load = <T>(file: string) => JSON.parse(readFileSync(new URL(`../runs/${file}.json`, import.meta.url), "utf8")) as T;
const runs = { marrow: load<SavedRun>("saved-run"), game: load<SavedRun>("one-kind"), python: load<SavedRun>("other-kind"), caused: load<SavedRun>("caused-failure") };
const comparison = load<SavedComparison>("saved-comparison");
const answerOf = (run: SavedRun) => (run.lines.at(-1) as Extract<StreamLine, { type: "done" }>).answer as Answer;
/** A copy of a record with something changed, so that a test never touches the file. */
const changed = (run: SavedRun, change: (rows: RanRow[], answer: Answer) => void): SavedRun => {
  const copy = structuredClone(run);
  const answer = answerOf(copy);
  change(answer.ran, answer);
  return copy;
};
const chosen = (run: SavedRun) => chosenLine(answerOf(run));
const basic = (run: SavedRun) => basicLine(answerOf(run));
const checked = async (name: string, options: Parameters<typeof setup>[0] = {}): Promise<Judged> => {
  const answer = await setup(options).checker.check(parseName("Zuvaqen"));
  return { name, verdict: judge(answer), ran: answer.ran };
};

test("PG3 the line about the search is read from the record: offered, tried, refused, answered", () => {
  assert.equal(routerSaid(routerExample(runs.marrow)!), "Produck’s search finds services that can look up a website. In a saved check of replicate.com it offered 10 services; we could use 3. The first refused us, so tavily answered.");
  const nine = changed(runs.marrow, (rows) => {
    const search = rows.find((r) => r.step === "search" && r.place === "replicate.com") as Extract<RanRow, { step: "search" }>;
    search.servicesFound.pop();
    search.picked.pop();
  });
  assert.match(routerSaid(routerExample(nine)!), / it offered 9 services; we could use 2\. The first refused us, so tavily answered\.$/);
});

test("PG3 a stranger can read the line, it is no longer than it was, and it still says that the check is saved", () => {
  const said = routerSaid(routerExample(runs.marrow)!);
  const before = "Produck’s search finds the services for each site, and we try one that we may call. Saved example, replicate.com, typed by hand: 10 offered, 3 we could try, the first refused us, then tavily answered.";
  assert.ok(said.length <= before.length);
  assert.match(said, /In a saved check of/);
  assert.doesNotMatch(said, /offered,|we could try|typed by hand/, "whole sentences");
  const script = readFileSync(new URL("../web/app.ts", import.meta.url), "utf8");
  assert.match(script, /routerSaid\(router\)\} `, el\("a", \{ href: "\/saved-run" \}, "See that run"\)/);
});

test("PG3 without a refusal in the record nothing is said of one, and without a record there is no line", () => {
  const smooth = changed(runs.marrow, (rows) => {
    const at = rows.findIndex((r) => r.step === "call" && r.outcome === "auth");
    const next = rows.find((r) => r.step === "call" && r.switchedFrom === "replicate") as CallRow;
    delete next.switchedFrom;
    rows.splice(at, 1);
  });
  const said = routerSaid(routerExample(smooth)!);
  assert.doesNotMatch(said, /refused|failed/);
  assert.match(said, / it offered \d+ services; we could use \d+\. The answer came from \w+\.$/);
  assert.equal(routerExample(changed(runs.marrow, (rows) => { rows.length = 0; })), null);
});

test("PG5 the example says of each site what was found there, and never denies a page that is there", () => {
  const { kinds, router } = savedRecords(comparison, runs.marrow, [["/saved-one-kind", runs.game], ["/saved-other-kind", runs.python]]);
  assert.deepEqual(router, routerExample(runs.marrow));
  const [game, python] = kinds;
  assert.deepEqual(game!.found.map((s) => [s.site, siteSaid(s), s.url !== null]), [
    ["boardgameguys.com", "page with exactly this name", true],
    ["boardgame.tips", "page with exactly this name", true],
    ["board-game-rules.com", "a page there mentions the name, look yourself", true],
  ]);
  assert.deepEqual(python!.found.map((s) => [siteSaid(s), s.url]), Array(3).fill(["no page with exactly this name found", null]));
  assert.deepEqual([game!.shown, game!.notSearched, leftSaid(game!.notSearched), leftSaid(0)], ["Avoid", 1, "1 more site came up and was not searched.", ""]);
  assert.equal(triedSaid("board game", ["feather", "willow", "harbour"]), "We typed “board game” and named no site. A web search for board games called feather, willow and harbour brought these:");
  assert.match(triedSaid("short story", ["a", "b"]), /for short stories called a and b/);
});

test("PG5 a site that could not be searched says so, and never \"no page\"", () => {
  const broken = changed(runs.game, (_rows, answer) => {
    const { place, kind } = answer.places![0]!;
    answer.places![0] = { place, ...(kind && { kind }), service: "", ms: 1, cached: false, how: "", state: "failed", why: "x" };
  });
  const said = sitesFrom(answerOf(broken)).map((s) => `${s.site}: ${siteSaid(s)}`);
  assert.equal(said.filter((s) => s.endsWith(": could not be checked")).length, 1);
  assert.match(chosen(broken), /1 could not be checked: /);
});

test("PG5 the failed call is told with what came after it, and without one there is no such line", () => {
  assert.deepEqual(failedSaid(firstFailure(answerOf(runs.game).ran)!), ["One call failed.", "firecrawl timed out reading the page on boardgameguys.com. Its second try answered."]);
  assert.deepEqual(failedSaid(firstFailure(answerOf(runs.marrow).ran)!), ["One call failed.", "replicate refused us when searching replicate.com. tavily took over."]);
  assert.deepEqual(failedSaid(firstFailure(answerOf(runs.caused).ran)!), ["One call failed.", "tavily failed when looking for web pages, because we made it fail on purpose. exa took over."]);
  assert.equal(firstFailure(answerOf(runs.python).ran), null, "a 404 for a page asked by its title is an answer");
  assert.equal(firstFailure(comparison.answers.flatMap((a) => a.ran)), null);
});

test("PG8 each closed line names what failed in it, also when the next try repaired it", () => {
  assert.equal(chosen(runs.game), "The name on 3 sites: 2 pages with exactly this name, 1 page that mentions it; 1 call timed out, its second try answered");
  assert.equal(chosen(runs.marrow), "The name on 3 sites: 1 page with exactly this name, 1 page that mentions it; 1 service refused, tavily answered");
  assert.equal(chosen(runs.python), "The name on 3 sites: no page with exactly this name found; no call failed");
  assert.equal(basic(runs.caused), "Six basic checks: 1 failure we caused on purpose, exa took over");
  for (const run of [runs.game, runs.marrow, runs.python]) assert.equal(basic(run), "Six basic checks: none failed");
});

test("PG9 a basic check that failed is named in the closed line, also one that answered in part or asked nobody", async () => {
  const line = async (fail: string, change: (a: Answer) => void = () => {}) => {
    const answer = await setup({ fail }).checker.check(parseName("Zuvaqen"));
    change(answer);
    return basicLine(answer);
  };
  assert.equal(await line("companyenrich:500"), "Six basic checks: 1 could not be checked: companies");
  assert.match(await line("companyenrich:500,exa:500,tavily:500"), /^Six basic checks: 2 could not be checked: companies and web pages/);
  assert.equal(await line("", (a) => { a.followUps.repo = { state: "failed", path: "a/zuvaqen", why: "x" }; }), "Six basic checks: 1 could not be checked in full: code projects");
  assert.equal(await line("", (a) => { a.followUps.variants = { state: "failed", why: "x" }; }), "Six basic checks: 1 could not be checked: longer .com names");
  assert.equal(await line("", (a) => { a.checks.web = { id: "web", service: "", ms: 0, cached: false, state: "failed", why: "x", notRun: true }; }), "Six basic checks: 1 was not checked: web pages");
});

test("PG7 the closed lines of a comparison name the result and what failed", async () => {
  const saved = shownComparison(comparison, null).shortlist;
  assert.equal(comparedLine(saved, true), "Saved comparison of 3 names: Veltromi has the weakest conflicts, no check failed");
  assert.equal(sideLine(saved, 0), "Side by side: 6 checks for 3 names, none failed");
  const live = rank([await checked("One"), await checked("Two")]);
  assert.equal(comparedLine(live, false), "Compared 2 names: One and Two are level, no check failed");
  const broken = rank([await checked("One"), await checked("Two", { fail: "companyenrich:500" })]);
  assert.equal(comparedLine(broken, false), "Compared 2 names: no winner, 1 could not be checked: companies");
  assert.equal(sideLine(broken, 0), "Side by side: 6 checks for 2 names, 1 could not be checked: companies");
  const mended = rank([await checked("One"), await checked("Two", { fail: "tavily:500" })]);
  assert.match(comparedLine(mended, false), /level, (?:\d failures? we caused on purpose, exa took over)$/);
  assert.equal(sideLine(live, 2), "Side by side: 6 checks and 2 sites for 2 names, none failed");
});

test("PG10 the closed line names everything that stands in the list", () => {
  assert.equal(notCheckedLine(NOT_CHECKED), "Not checked: trademarks, similar names, social media, app stores, .in domains, companies without an LEI");
  assert.equal(notCheckedLine([...NOT_CHECKED, NOT_CONFIRMED]).split(", ").length, NOT_CHECKED.length + 1);
  assert.throws(() => notCheckedLine(["Something new is not checked."]), /no short name/);
});

test("PG11 which service answers is read from the saved runs: three checks have one each, and seven of nine site searches had tavily", () => {
  const who = whoAnswered([...Object.values(runs).map(answerOf), ...comparison.answers]);
  assert.deepEqual([who.domains, who.legal, who.companies], ["vercel", "gleif", "companyenrich"]);
  assert.deepEqual(who.sites, { service: "tavily", count: 7, of: 9 });
  assert.equal(whoAnswered([]).domains, null);
});

test("PG17 a web address in a large heading is cut only behind a dot or a hyphen, and nothing else is cut", () => {
  assert.deepEqual(addressParts("boardgameguys.com already lists a board game called Everdell."), [["boardgameguys.", "com"], " already lists a board game called Everdell."]);
  assert.deepEqual(addressParts("Avoid. The company X is on board-game-rules.co.uk."), ["Avoid. The company X is on ", ["board-", "game-", "rules.", "co.", "uk"], "."]);
  assert.deepEqual(addressParts("a.example and b.example"), [["a.", "example"], " and ", ["b.", "example"]]);
  for (const text of ["Look closer. No page was found.", "It took 7.7 seconds, e.g. here", ""]) assert.deepEqual(addressParts(text), text ? [text] : []);
  const script = readFileSync(new URL("../web/app.ts", import.meta.url), "utf8");
  assert.doesNotMatch(script, /get\("(?:verdict|why|hero-found)"\)\.(?:textContent|replaceChildren)/, "every large heading is set in the one way that keeps an address whole");
});

/** The names in "Reason: a, b (2 routes) and c". */
const namedIn = (said: string[]) => said.flatMap((text) => text.slice(text.indexOf(": ") + 2).split(/, | and /).map((name) => name.replace(/ \(\d+ routes\)$/, "")));
test("PG20 services passed over for one reason share one row, and on every saved answer as many are named as before", () => {
  const searches = [...Object.values(runs).flatMap((run) => answerOf(run).ran), ...comparison.answers.flatMap((a) => a.ran)].filter((r) => r.step === "search");
  assert.ok(searches.length > 40);
  for (const row of searches) {
    const said = passedSaid(row.passedOver);
    const before = [...new Set(row.passedOver.map((p) => p.routeId.split(":")[0]!))].sort();
    if (said.length > 0) assert.deepEqual([...new Set(namedIn(said))].sort(), before, `${row.part} ${row.place ?? ""}`);
    else assert.equal(before.length, 0);
    const reasons = said.map((text) => text.slice(0, text.indexOf(": ")));
    assert.equal(new Set(reasons).size, reasons.length, "each reason once");
    // Those before the chosen one, in the closer text of a tile.
    const ahead = row.pinnedBecause || !row.picked[0] ? [] : row.servicesFound.slice(0, row.servicesFound.indexOf(row.picked[0].service));
    assert.deepEqual(ahead.length > 0 ? namedIn(passedBefore(row)).sort() : [], [...ahead].sort());
  }
});

test("PG20 two reasons give two rows, one service stands in the singular, and nobody is left out", () => {
  const closed = "none of its routes answers without an account";
  assert.deepEqual(passedSaid(["a", "b", "c", "d"].map((routeId) => ({ routeId, why: closed }))), ["Each needs an account of its own, so we did not call it: a, b, c and d"]);
  assert.deepEqual(passedSaid([{ routeId: "a", why: closed }, { routeId: "b:get:/x", why: "does not take domains" }, { routeId: "c", why: closed }]),
    ["Each needs an account of its own, so we did not call it: a and c", "The route found does not take domains: b"]);
  assert.deepEqual(passedSaid([{ routeId: "a", why: closed }]), ["Needs an account of its own, so we did not call it: a"]);
  const route = "this route of theirs needs an account; others of the same service may not";
  assert.deepEqual(passedSaid([{ routeId: "a:get:/x", why: route }]), ["The route found needs an account of its own, so we did not call it; others of the same service may not: a"]);
  // An older record has other words for the same reason.
  assert.deepEqual(passedSaid([{ routeId: "a:get:/x", why: route }, { routeId: "a:get:/y", why: "needs an account we have not connected" }, { routeId: "b:get:/x", why: route }]),
    ["The routes found need an account of their own, so we did not call them; others of the same services may not: a (2 routes) and b"]);
  assert.deepEqual(passedSaid([{ routeId: "a:get:/x", why: "a reason of tomorrow" }]), ["a reason of tomorrow: a"]);
  assert.deepEqual(passedSaid([]), []);
  // A service without a recorded reason is still named, and one after the chosen one is not "before it".
  const picked = [{ service: "c", routeId: "c:get:/x", why: "", detail: "" }];
  assert.deepEqual(passedBefore({ picked, servicesFound: ["a", "b", "c", "d"], passedOver: [{ routeId: "a", why: closed }, { routeId: "d", why: closed }] }),
    ["Needs an account of its own, so we did not call it: a", "No reason is in the record: b"]);
});
