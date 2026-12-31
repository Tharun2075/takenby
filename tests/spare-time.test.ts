/** The usual company service fails late, so little time is left for the spare and the new question. The clock and all answers are made up. */
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { CHECK_MS } from "../src/checker.ts";
import { MemoryCounts } from "../src/counts.ts";
import type { Answer, CallRow } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { chosenSaid } from "../src/place-said.ts";
import { judge } from "../src/verdict.ts";
import { creditsFor, reply, type Sent, setup } from "./helpers.ts";

/** Runs the timers one after the other, each at its own moment, and gives the time at which the work ended. */
async function onClock<T>(t: TestContext, work: () => Promise<T>): Promise<{ done: T; ms: number }> {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let now = 0;
  const watch = t.mock.method(performance, "now", () => now);
  try {
    let over = false;
    const running = work().finally(() => { over = true; });
    running.catch(() => {});
    while (!over && now < 60_000) {
      for (let i = 0; i < 40 && !over; i++) await new Promise((done) => setImmediate(done));
      if (over) break;
      now += 50;
      t.mock.timers.tick(50);
    }
    return { done: await running, ms: now };
  } finally {
    watch.mock.restore();
    t.mock.timers.reset();
  }
}
const after = (ms: number, answer: () => unknown) => new Promise((done) => setTimeout(() => done(answer()), ms));
const never = () => new Promise(() => {});
const company = (name: string, url: string) => reply(200, { results: [{ title: name, url, entities: [{ type: "company", properties: { name } }] }] });
const PAGE = "https://www.marrow-app.com/";
const isWeb = (s: Sent) => /company official website$/.test(s.body?.query ?? "");
const isPaid = (s: Sent) => /^(?:exa|tavily|firecrawl|companyenrich|parallel):/.test(s.route_id);

interface Slow { usual: (() => Promise<unknown>)[]; spareMs: number; found?: string; webMs?: number }
async function marrow(t: TestContext, { usual, spareMs, found = "Other", webMs = 1000 }: Slow) {
  let tries = 0;
  let [atOnce, most] = [0, 0];
  const { checker, sent } = setup({ credits: creditsFor(500, new MemoryCounts()), override: (s: Sent) => {
    const answer = s.route_id.startsWith("companyenrich:") ? usual[tries++]!()
      : s.body?.category ? after(spareMs, () => company(found, "https://other.example/"))
      : isWeb(s) ? after(webMs, () => reply(200, { results: [{ title: "Marrow", url: PAGE }] })) : undefined;
    if (isPaid(s)) {
      most = Math.max(most, ++atOnce);
      void Promise.race([Promise.resolve(answer), after(8000, () => {})]).then(() => atOnce--);
    }
    return answer;
  } });
  const { done, ms } = await onClock(t, () => checker.check(parseName("Marrow")));
  return { answer: done, ms, most, sent };
}
const counted = (answer: Answer) => answer.ran.reduce((sum, r) => sum + (r.step === "call" ? r.paid : 0), 0);
const shown = (answer: Answer) => { const v = judge(answer); return [...v.reasons.map((r) => r.source), ...v.uses.map((u) => u.url)]; };

const hangs = [never, never];
const CASES: [string, Slow][] = [
  ...[300, 800, 1100, 1500, 4000, 8000].map((spareMs): [string, Slow] => [`the usual hangs twice, the spare takes ${spareMs} ms`, { usual: hangs, spareMs }]),
  ["the usual fails after 4 s twice, the spare takes 7 s", { usual: [() => after(4000, () => reply(500, null)), () => after(4000, () => reply(500, null))], spareMs: 7000 }],
  ["the usual hangs, then answers 429 at 7 s, the spare takes 5 s", { usual: [never, () => after(1000, () => reply(429, null))], spareMs: 5000 }],
];
test("CS10 when the usual service fails late, the page from the new question is shown, however slow the spare is", async (t) => {
  for (const [label, slow] of CASES) {
    const { answer, ms, most, sent } = await marrow(t, slow);
    const again = answer.followUps.again?.companies;
    assert.ok(again?.state === "answered" && again.page?.url === PAGE, `${label}: ${JSON.stringify(again)}`);
    assert.ok(shown(answer).includes(PAGE), label);
    assert.equal(again.beside, true, label);
    assert.equal(sent.filter(isWeb).length, 1, `${label}: asked once`);
    assert.equal(sent.filter(isPaid).length, counted(answer), `${label}: sent and counted`);
    assert.ok(ms <= CHECK_MS + 50, `${label}: ${ms} ms`);
    assert.ok(most <= 5, `${label}: ${most} at once`);
  }
});

test("CS10 with time for both, the new question waits for the spare, and is not asked when that found the name", async (t) => {
  const fast = [() => after(300, () => reply(401, null))];
  const near = await marrow(t, { usual: fast, spareMs: 3000 });
  assert.equal(near.answer.followUps.again?.companies?.beside, undefined);
  assert.equal(near.sent.filter(isWeb).length, 1);
  const order = near.answer.ran.filter((r) => r.part === "companies").map((r) => (r.step === "search" ? (r.again ? "new question" : "search") : r.service));
  assert.deepEqual(order, ["search", "companyenrich", "exa", "new question", "tavily"]);
  const exact = await marrow(t, { usual: fast, spareMs: 3000, found: "Marrow" });
  assert.deepEqual([exact.sent.filter(isWeb).length, exact.answer.followUps.again], [0, undefined]);
  // A second try of the spare would take the time that the new question needs.
  const slow = await marrow(t, { usual: fast, spareMs: 9000 });
  assert.ok(shown(slow.answer).includes(PAGE));
  assert.equal(slow.sent.filter(isWeb).length, 1);
  assert.equal(slow.sent.filter(isPaid).length, counted(slow.answer));
});

test("CS10 both were asked together and both answered: both are shown, and each is told for what it is", async (t) => {
  const { answer, sent } = await marrow(t, { usual: hangs, spareMs: 3000, found: "Marrow" });
  const { companies } = answer.checks;
  assert.ok(companies.state === "answered" && companies.facts.companies[0]!.domain === "other.example");
  assert.ok(shown(answer).includes(PAGE) && shown(answer).some((url) => /other\.example/.test(url)), shown(answer).join(" "));
  assert.equal(sent.filter(isWeb).length, 1);
  assert.ok(!judge(answer).missing.some((m) => m.check === "companies"), "the exact name was found, so the check counts as normal");
  const rows = answer.ran.filter((r) => r.part === "companies");
  // The new question answered first, and the line still tells which one was the spare.
  assert.deepEqual(rows.filter((r): r is CallRow => r.step === "call").map((r) => r.service), ["companyenrich", "tavily", "exa"]);
  assert.match(chosenSaid(rows), /so we asked our spare, exa, .*Asked anew, the search gave tavily\. Its answer does not replace this check\.$/);
});
