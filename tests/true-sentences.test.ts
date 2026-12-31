/** Every sentence on the page that says when, why two names are the same, or what became of a service, held against a made-up record. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Answer, AskedAgain, CallRow, RanRow, SearchRow } from "../src/facts.ts";
import { joined } from "../src/finish.ts";
import { sitesSaid } from "../src/kind.ts";
import { isNearSpelling, isSameCompany, parseName } from "../src/names.ts";
import { needOf } from "../src/needs.ts";
import { failedSaid, failuresIn, newQuestion, noCompany, noPage, noProject, savedFrom, searchedSaid, servicesSaid, whySwitched } from "../src/page-lines.ts";
import { chosenSaid, howFound, withAges } from "../src/place-said.ts";
import { companiesByName, legalRegister } from "../src/readers.ts";
import type { StreamLine } from "../src/server.ts";
import { judge } from "../src/verdict.ts";
import { creditsFor, reply, type Sent, setup } from "./helpers.ts";

const script = readFileSync(new URL("../web/app.ts", import.meta.url), "utf8");
const BEGAN = Date.parse("2026-12-30T10:00:00Z");
const at = (seconds: number) => new Date(BEGAN + seconds * 1000).toISOString();
const picked = (...services: string[]) => services.map((service) => ({ service, routeId: `${service}:post:/search`, why: "", detail: "" }));
const search = (over: Partial<SearchRow> = {}): SearchRow =>
  ({ step: "search", part: "web", source: "live", searchedAt: at(1), asked: ["x"], servicesFound: ["a", "b", "c"], picked: picked("a", "b", "c"), passedOver: [], pinnedBecause: null, ms: 1, attempts: [], ...over });
const call = (service: string, outcome: CallRow["outcome"] = "ok", note = "", over: Partial<CallRow> = {}): CallRow =>
  ({ step: "call", part: "web", source: "live", service, routeId: `${service}:post:/search`, outcome, status: null, ms: 1, paid: 1, note, attempts: outcome === "budget" || outcome === "busy" ? [] : [{ outcome: outcome === "unreadable" ? "ok" : outcome, ms: 1, waitedMs: 0 }], ...over });
const broke = (service: string) => call(service, "server_error", "the service had an error (500)");
const noCount = (service: string) => call(service, "budget", "our count of limited lookups is empty");
const NONE = "the answer names no company, which does not prove that there is none";
const namedNone = (service: string) => call(service, "unreadable", NONE);
const noCredit = (service: string) => call(service, "out_of_credits", "our credits at the router are used up");

/** [what the record holds, the sentence made of it, what it must say, what it may not say] */
type Row = [what: string, said: string, must: RegExp, never?: RegExp];
const holds = (rows: Row[]) => {
  for (const [what, said, must, never] of rows) {
    assert.match(said, must, what);
    if (never) assert.doesNotMatch(said, never, what);
  }
};
const clock = (iso: string) => iso.slice(11, 16);

test("TS1 when: each sentence on time is true for a search or an answer that is shared, joined, kept or opened later", async () => {
  const line = (over: Partial<SearchRow>) => chosenSaid([withAges(search(over), BEGAN), call("a")]);
  const goals = (over: Partial<SearchRow>) => searchedSaid(withAges(search(over), BEGAN), clock, clock).join(" | ");
  const beside = (source: "live" | "kept", seconds: number) => ({ asked: ["y"], source, searchedAt: at(seconds) });
  holds([
    ["searched in this check", line({}), / Searched during this check\.$/],
    ["searched in this check for another website of it", line({ source: "kept", searchedAt: at(2) }), / Searched during this check\.$/, /before/],
    ["both of its searches in this check", line({ beside: beside("kept", 2) }), / Searched during this check\.$/, /all websites/],
    ["kept from before", line({ source: "kept", searchedAt: at(-300) }), / Searched 5 minutes before this check\.$/],
    ["under way for another visitor when this check began", line({ searchedAt: at(-3) }), / Searched for another check, just as this one began\.$/, /during this check/],
    ["the same, in the fold", goals({ searchedAt: at(-3) }), /^Used a search of the router that another check had just begun, for “x”$/, /in this run/],
    ["kept, in the fold", goals({ source: "kept", searchedAt: at(-300) }), /at 09:55 \(kept for 10 minutes\)/, /in this run/],
    ["a saved answer, and a page read again beside it", howFound("a.example", [
      { ...search({ part: "places" }), place: "a.example" }, call("a", "ok", "", { part: "places", place: "a.example", source: "saved" }), { ...broke("b"), part: "readback", place: "a.example" },
    ]), /nothing was searched or called for it now\. .*b was asked to read the page again/, /called now/],
    ["an answer on its way for another visitor", chosenSaid([search(), call("a", "ok", "", { source: "shared" })]), /already on its way to a, so its answer is used here\.$/],
    ["it came to nothing there", chosenSaid([search(), call("", "timeout", "another check was already asking the same question", { source: "shared", attempts: [] }), call("b")]), /already on its way to a service, and it got no answer, so b answered\.$/, /its answer is used/],
    ["saved at one time", savedFrom([at(0), at(1)], clock), /^Saved answers from 10:00, your time\.$/],
    ["saved at several times", savedFrom([at(7200), at(0)], clock), /^Saved answers, the oldest from 10:00, your time\.$/],
  ]);
  assert.equal(savedFrom([], clock), "");
  assert.doesNotMatch(script, /a moment ago, so|Nothing was searched or called in this run/);

  // The page asks a second time by itself: for the visitor it is one check.
  const place = { place: "a.example", service: "a", ms: 1, cached: false, how: "Searched less than a minute before this check.", state: "answered", page: null, exact: false, own: false };
  const lines = (rows: RanRow[], places: object[]) => [...rows.map((row) => ({ type: "ran", row })), { type: "done", answer: { checks: {}, places, followUps: {}, ran: rows } }] as unknown as StreamLine[];
  const onPlace = { part: "places" as const, place: "a.example" };
  const first = lines([search(onPlace), { ...call("a", "busy", "too many checks were running at once"), ...onPlace }], [{ ...place, state: "failed" }]);
  const second = lines([withAges(search({ ...onPlace, source: "kept" }), BEGAN + 20_000), { ...call("a"), ...onPlace }], [place]);
  const whole = joined(first, second).flatMap((l) => (l.type === "done" ? l.answer.places! : []));
  holds([["finished by itself", whole[0]!.how, / Searched during this check\.$/, /before this check/]]);
});

test("TS2 names: same, similar and leading there, for numbers, numerals, sizes, signs, accents and hyphens", async () => {
  const leads = async (name: string, title: string) => judge(await setup({ override: (s: Sent) => (s.route_id.includes("/page/summary/")
    ? reply(200, { type: "standard", title, description: "A thing", extract: `${title} is a thing.`, content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/X" } } }) : undefined) }).checker.check(parseName(name))).cells.encyclopedia.text;
  const similar = /similar spelling/;
  holds([
    ["a letter for a letter", await leads("Calibre", "Caliber"), /^A similar spelling, not this name: Caliber/],
    ["a digit for a numeral", await leads("Super Bowl 40", "Super Bowl XL"), /^The name leads to: Super Bowl XL/, similar],
    ["another numeral", await leads("Rocky IV", "Rocky VI"), /leads to/i, similar],
    ["another size", await leads("Shirt XL", "Shirt XXL"), /leads to/i, similar],
    ["and for &", await leads("Salt and Vinegar", "Salt & Vinegar"), /leads to/i, similar],
    ["an accent written out", await leads("Mueller Lamp", "Müller Lamp"), /leads to/i, similar],
  ]);
  for (const [a, b] of [["Rocky IV", "Rocky V"], ["Size S", "Size M"], ["Super Bowl XL", "Super Bowl XLI"]] as const) assert.ok(!isNearSpelling(a, b), `${a}, ${b}`);
  assert.ok(isNearSpelling("Rocky Calibre IV", "Rocky Caliber IV"));

  // The usual company service, its spare and the register know the same writings, so none says "no company" of one that is there.
  const usual = (name: string, called: string) => companiesByName.read({ companies: [{ name: called, domain: "x-1.example" }] }, parseName(name), needOf("companies").ways[0]!).companies.length;
  const legal = (name: string, called: string) => legalRegister.read({ meta: { pagination: { total: 1 } }, data: [{ id: "A".repeat(20), attributes: { entity: { legalName: { name: called }, legalAddress: { country: "GB" }, status: "ACTIVE" } } }] }, parseName(name), needOf("legal").ways[0]!).entities.length;
  for (const [name, called] of [["Johnson and Johnson", "Johnson & Johnson"], ["Johnson & Johnson", "Johnson and Johnson"], ["Rocky 4", "Rocky IV"], ["Mueller", "Müller"], ["Haagen Dazs", "Häagen-Dazs"]] as const) {
    assert.ok(isSameCompany(`${called} Ltd`, name), `${name}, ${called}`);
    assert.deepEqual([usual(name, called), legal(name, `${called} Ltd`)], [1, 1], `${name}, ${called}`);
  }
  assert.deepEqual([usual("Calibre", "Caliber"), legal("Shirt XL", "Shirt XXL Ltd")], [0, 0]);

  // Where only the exact writing is looked at, the sentence says "exactly".
  holds([
    ["projects", noProject({ repos: [], account: null, nearNames: 3 }), /exactly this name/],
    ["web pages", noPage({ site: null, entry: null, mentions: [], nearNames: 3 }), /exactly this name/],
    ["a full list of web pages", noPage({ site: null, entry: null, mentions: [], nearNames: 10 }), /exactly this name/],
    ["companies", noCompany({ companies: [], nearNames: 3 }), /exactly this name/],
    ["the page's own lines", script, /results without exactly this name were left out/, /with other names|not about one of that kind with exactly/],
  ]);
});

test("TS3 services: failed, refused, not asked, answered without a result, as the record has it", async () => {
  const both = (rows: RanRow[]) => `${chosenSaid(rows)} || ${servicesSaid(rows).join(" ")}`;
  const again = (over: Partial<AskedAgain>) => newQuestion({ question: "q", state: "failed", why: "w", ...over } as AskedAgain);
  const readBack = (...rows: CallRow[]) => howFound("a.example", rows.map((r) => ({ ...r, part: "readback" as const, place: "a.example" })));
  const failure = (row: CallRow) => failedSaid(failuresIn([[search(), row, call("b", "ok", "", { switchedFrom: row.service })]])[0]!)[1];
  holds([
    ["two failed", both([search(), broke("a"), broke("b"), call("c")]), /It failed \(the service had an error \(500\)\), and so did b \(the service had an error \(500\)\), so c answered\./],
    ["the count is empty after a failure", both([search(), broke("a"), noCount("b")]), /It failed \(.*\), and b was not asked, because our count of limited lookups is empty\. \|\| .*b was not asked for web mentions, because our count/, /so did b|b failed/],
    ["it answered and named none", both([search(), broke("a"), namedNone("b")]), new RegExp(`and b answered, but ${NONE}\\. \\|\\| .*b answered for web mentions, but ${NONE}`), /so did b|b failed/],
    ["the first named none", both([search(), namedNone("a"), call("b")]), /It answered, but the answer names no company.*, so b answered\./, /failed/],
    ["the first was never sent", both([search(), noCount("a")]), /It was not asked, because our count .* \|\| .*a was not asked/, /failed/],
    ["the router refused for lack of credits", both([search(), broke("a"), noCredit("b")]), /and b was not asked, because our credits at the router are used up\. \|\| .*b was not asked/, /so did b|b failed/],
    ["a failure after one that was not asked", both([search(), noCount("a"), broke("b")]), /It was not asked, because .*, and b failed \(the service had an error \(500\)\)\./, /so did/],
    ["the page to be read again, and no count", readBack(noCount("b")), /the page was to be read again, but b was not asked, because our count/, /failed|b was asked/],
    ["the page read again by the next", readBack(broke("b"), namedNone("c")), /b was asked to read the page again\. It failed \(.*\), and c answered, but/, /so did c/],
    ["one call without a result", failure(namedNone("a")), /^a gave no usable answer when looking for web pages\. b took over\.$/, /failed/],
    ["one call that failed", failure(broke("a")), /^a failed when looking for web pages\. b took over\.$/],
    ["switched after a failure", whySwitched("a", [broke("a")], call("b")), /^a failed$/],
    ["switched after an answer without a result", whySwitched("a", [namedNone("a")], call("b")), /^a gave no usable answer$/],
    ["switched after one that was not asked", whySwitched("a", [noCount("a")], call("b")), /^a was not asked$/],
    ["the new question was asked", again({}), /^So we asked a new question$/],
    ["the new question was not asked", again({ notAsked: true }), /but it was not$/, /we asked/],
    ["a search for websites that was not made in full", sitesSaid({ kind: "game", words: ["x", "y", "z"], of: 2, service: "exa", ms: 1, cached: false, state: "answered", sites: [], more: 0 }, "N", [])[0]!, /We looked for them with a web search \(exa\): .* Only 2 of the 3 searches got an answer\./, /We asked/],
  ]);
  assert.match(script, /row\.outcome === "ok" \|\| row\.outcome === "not_found" \? "its answer is used here" : "it got no answer"/);
});

test("TS3 whole checks: a closed count after the site's own service failed, and a new question that could not be put", async () => {
  const closed = setup({ credits: creditsFor(0), override: (s: Sent) => (s.route_id.startsWith("replicate:") ? reply(401, null) : undefined) });
  const { places } = await closed.checker.check(parseName("Zuvaqen"), undefined, ["replicate.com"]);
  assert.match(places![0]!.how, /we took replicate, .*It failed \(.*401.*\), and \w+ was not asked, because /);
  assert.doesNotMatch(places![0]!.how, /so did/);
  // No count was left for the companies, so none was asked for the new question either.
  const { checks, followUps } = await setup({ credits: creditsFor(1), override: (s: Sent) => (s.route_id.startsWith("companyenrich:") ? reply(401, null) : undefined) }).checker.check(parseName("Everdell")) as Answer;
  const { companies } = followUps.again ?? {};
  assert.ok(checks.companies.state === "failed");
  assert.ok(!companies || (companies.state === "failed" && companies.notAsked));
});
