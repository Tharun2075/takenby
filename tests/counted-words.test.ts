/** Every sentence that prints a count is looked at with 0 and with 1. With 0 it must not name as a reason what did not happen. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { MemoryCounts } from "../src/counts.ts";
import { Gate, GATE, HOLD, HOUR, NOT_FOR_COMPANIES, NOT_FOR_STEP } from "../src/gate.ts";
import { sitesSaid } from "../src/kind.ts";
import { containSaid, count, leftSaid, starsSaid, tooEarly } from "../src/page-lines.ts";
import { stepPurse } from "../src/purse.ts";
import { newNamesSaid, roomSaid } from "../src/server.ts";
import { costOf } from "../src/shortlist.ts";
import { firstRead } from "../src/verdict.ts";
import { opened, reply } from "./helpers.ts";
import { invented } from "./holders.ts";

/** A gate with so many failures in the last hour, and a balance for so many calls. */
async function gate(failed: number, most: number): Promise<Gate> {
  const store = new MemoryCounts();
  if (failed > 0) await store.add(`takenby:failed:${Math.floor(Date.now() / HOUR)}`, failed, null);
  return new Gate(store, { ...GATE, balance: most * HOLD });
}
const why = (work: Promise<unknown>) => work.then(() => "", (error: Error) => error.message);

test("CW1 with no failure the reason is what is kept and for what, and never that 0 failed", async () => {
  const company = await gate(0, 2);
  const said = "at most 2 limited lookups may fail in 24 hours, and both are kept for the web search";
  assert.equal(await company.kept(NOT_FOR_COMPANIES), said);
  assert.equal(await why(company.enter(0, NOT_FOR_COMPANIES)), said);
  assert.equal(await (await gate(0, 4)).kept(NOT_FOR_STEP), "at most 4 limited lookups may fail in 24 hours, and all 4 are kept for what visitors ask for themselves");
  assert.equal(await (await gate(0, 1)).kept(1), "at most 1 limited lookup may fail in 24 hours, and it is kept for the web search");
  // Nothing failed, but one that is on its way may.
  const busy = await gate(0, 3);
  await busy.enter(0);
  assert.equal(await why(busy.enter(0, NOT_FOR_COMPANIES)), "at most 3 limited lookups may fail in 24 hours, others may still have been running, and the last 2 of them are kept for the web search");
});

test("CW2 with one failure it says one, and that this is the reason", async () => {
  assert.equal(await (await gate(1, 3)).kept(NOT_FOR_COMPANIES), "1 failure of limited lookups was counted in the last 24 hours (an outage counts as one), so we keep the rest for other questions");
});

test("CW3 when paid calls rest: 1 failure is one, and a balance without room for a call is not told as 0 failures", async () => {
  assert.equal((await (await gate(1, 1)).resting())!.why, "1 failure of limited lookups was counted in the last 24 hours (an outage counts as one), so we send no more until it is a day old");
  assert.deepEqual(await (await gate(0, 0)).resting(), { why: "the balance set for this server leaves no room for a limited lookup, so none is sent", until: null });
});

test("CW4 the price of a comparison, with 0 and 1 left", () => {
  assert.match(costOf([1, 0], 1, null, false).text, /may use 1 limited lookup, .* 1 is left for comparisons\.$/);
  assert.match(costOf([1, 0], 0, null, false).text, /needs 1 limited lookup, and none is left for comparisons\./);
  assert.equal(costOf([1, 1], 1, null, false).why, "comparing these names in full needs 2 limited lookups, and 1 is left");
  assert.match(costOf([0, 0], 0, null, false).text, /needs none of the lookups that we limit/);
});

test("CW5 a search that may make one lookup", async () => {
  const purse = stepPurse({ begin: async () => ({ end: async () => {} }), broke: async () => {}, mayTryAgain: async () => true }, 1);
  await purse.sites.begin(0);
  assert.equal(await why(purse.sites.begin(0)), "this search may make 1 limited lookup at most, and it is used up");
});

test("CW6 the limit of new names, with 0 and 1, and a wait of 1 second", () => {
  assert.equal(newNamesSaid(0, 100), "This server checks no new names. Names checked earlier may still open, as their answers are saved.");
  assert.match(newNamesSaid(1, 1), /^Each visitor may check 1 new name a day, and this would be more\. Try again in about 1 second\. /);
  assert.match(newNamesSaid(110, 7200), /^Each visitor may check 110 new names a day, .* about 2 hours\. /);
});

test("CW7 registered names that contain the word, with 0 and 1 read", () => {
  assert.equal(containSaid(1, 1), "1 registered name contains it.");
  assert.equal(containSaid(1, 0), "1 registered name contains it; none was read.");
  assert.equal(containSaid(3, 1), "3 registered names contain it; the first was read.");
  assert.equal(containSaid(40, 10), "40 registered names contain it; the first 10 were read.");
});

test("CW8 websites that came up and were not searched, seconds, and results", () => {
  assert.equal(leftSaid(0), "");
  assert.equal(leftSaid(1), "1 more site came up and was not searched.");
  assert.match(tooEarly(1), /in 1 second\./);
  assert.match(tooEarly(34), /in 34 seconds\./);
  assert.deepEqual([count(0, "result"), count(1, "result")], ["0 results", "1 result"]);
  const said = sitesSaid({ kind: "zindle", state: "answered", service: "exa", ms: 1, cached: false, words: ["one", "two"], of: 1, sites: [{ site: "a.example", times: 1 }], more: 1 } as unknown as Parameters<typeof sitesSaid>[0], "Velmora", []).join(" ");
  assert.match(said, /Only 1 of the 2 searches got an answer\./);
  assert.match(said, /1 more came up too, but is not searched\./);
});

test("CW9 how far a register's list was read, with 0 and 1", () => {
  assert.equal(firstRead({ read: 0, total: 3 }), "none of the 3 registered names containing the word was read");
  assert.equal(firstRead({ read: 0, total: 1 }), "the 1 registered name containing the word was not read");
  assert.equal(firstRead({ read: 1, total: 3 }), "only the first of 3 registered names containing the word was read");
  assert.equal(firstRead({ read: 10, total: 40 }), "only the first 10 of 40 registered names containing the word were read");
});

test("CW10 what is left for a search that nobody asked for, with 0 and 1", () => {
  assert.equal(roomSaid(1, 0, false), "that can take up to 1 limited lookup, and none is left for searches of websites");
  assert.equal(roomSaid(17, 0, true), "that can take up to 17 limited lookups, and of your share of today none is left for searches of websites");
  assert.equal(roomSaid(17, 1, false), "that can take up to 17 limited lookups, and only 1 is left for searches of websites");
});

/** What a host may set as HELD_BALANCE, and what is said then of the step (the last 4 are kept) and of a company search (the last 2). */
const KEPT: [balance: number, step: string | null, companies: string | null][] = [
  [0, "the balance set for this server leaves no room for a limited lookup, so none is sent", "the balance set for this server leaves no room for a limited lookup, so none is sent"],
  [25, "at most 1 limited lookup may fail in 24 hours, and it is kept for what visitors ask for themselves", "at most 1 limited lookup may fail in 24 hours, and it is kept for the web search"],
  [50, "at most 2 limited lookups may fail in 24 hours, and both are kept for what visitors ask for themselves", "at most 2 limited lookups may fail in 24 hours, and both are kept for the web search"],
  [75, "at most 3 limited lookups may fail in 24 hours, and all 3 are kept for what visitors ask for themselves", null],
  [100, "at most 4 limited lookups may fail in 24 hours, and all 4 are kept for what visitors ask for themselves", null],
  [150, null, null],
  [200, null, null],
];
for (const [balance, step, companies] of KEPT) test(`CW11 HELD_BALANCE ${balance}: what is said of the lookups that are kept is true`, async () => {
  const limits = { atOnce: GATE.atOnce, balance };
  const gate = new Gate(opened(new MemoryCounts()), limits);
  assert.deepEqual([await gate.kept(NOT_FOR_STEP), await gate.kept(NOT_FOR_COMPANIES)], [step, companies]);
  // The same in a whole answer, with its step, and after a failure: never more are kept than there are.
  for (const fails of [false, true]) {
    const w = await invented({ gate: limits, limits: { daily: 1000, event: 1000, visitor: 1000 }, override: (s) => (fails && /^tavily/.test(s.route_id) ? reply(500, null) : undefined) });
    try {
      const { lines } = await w.check("name=Velmora&step=1");
      const said = JSON.stringify(lines);
      for (const [, most, kept] of said.matchAll(/at most (\d+) limited lookups? may fail in 24 hours(?:, others may still have been running)?, and (it is|both are|all \d+ are|the last \d+ of them are) kept/g)) {
        assert.equal(Number(most), balance / HOLD);
        const number = kept === "it is" ? 1 : kept === "both are" ? 2 : Number(/\d+/.exec(kept!)![0]);
        assert.ok(kept!.startsWith("the last") ? number < Number(most) : number === Number(most), kept);
      }
      assert.equal(said.split("may fail in 24 hours").length, said.split(/may fail in 24 hours(?:, others may still have been running)?, and (?:it is|both are|all \d+ are|the last \d+ of them are) kept/).length, "no other form of it");
      assert.doesNotMatch(said, /\b0 limited lookups/);
      if (balance === 0) assert.equal(w.paid().length, 0);
      if (!fails && step && balance > 0) assert.ok(said.includes(step), "the page says why no websites were looked at");
    } finally {
      w.close();
    }
  }
});

test("CW12 a project with 1 star", () => {
  assert.deepEqual([0, 1, 2, 21500].map(starsSaid), ["0 stars", "1 star", "2 stars", "21,500 stars"]);
  for (const file of ["web/app.ts", "src/verdict.ts"]) assert.doesNotMatch(readFileSync(new URL(`../${file}`, import.meta.url), "utf8"), /\} stars/);
});
