/** One test for each way a service can fail, through the whole pipeline to the answer a visitor gets. */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { DailyCredits } from "../src/credits.ts";
import type { Answer, CallRow, CheckId, Part } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { judge } from "../src/verdict.ts";
import { reply, setup } from "./helpers.ts";

const NAME = parseName("Zuvaqen");
const calls = (answer: Answer, part: Part) => answer.ran.filter((r) => r.step === "call" && r.part === part) as CallRow[];
const why = (answer: Answer, id: CheckId) => {
  const result = answer.checks[id];
  return result.state === "failed" ? result.why : assert.fail(`${id} answered`);
};
const legal = (answer: unknown) => ({ override: (s: { route_id: string }) => (s.route_id.startsWith("gleif") ? answer : undefined) });

test("F1 401: tried once, never again, and the answer says that access was refused", async () => {
  const { checker, sent } = setup(legal(reply(401, { message: "no" })));
  const answer = await checker.check(NAME);
  assert.match(why(answer, "legal"), /refused access \(401\)/);
  assert.deepEqual(calls(answer, "legal")[0]!.attempts.map((a) => a.outcome), ["auth"]);
  assert.equal(sent.filter((s) => s.route_id.startsWith("gleif")).length, 1);
  assert.equal(judge(answer).label, null);
});

test("F2 429 with Retry-After: waits as long as told, tries once more, and answers", async () => {
  let asked = 0;
  const limited = { result: { status: 429, headers: { "retry-after": "2" }, body: null, body_truncated: false, validation_warnings: [] }, error: null };
  const { checker } = setup({ override: (s) => (s.route_id.startsWith("gleif") && ++asked === 1 ? limited : undefined) });
  const answer = await checker.check(NAME);
  assert.equal(answer.checks.legal.state, "answered");
  assert.deepEqual(calls(answer, "legal")[0]!.attempts.map((a) => [a.outcome, a.waitedMs]), [["rate_limited", 0], ["ok", 2000]]);
});

test("F3 timeout: given up after its time, tried once more, and the answer says so", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let done = false;
  const running = setup({ fail: "gleif:slow" }).checker.check(NAME).finally(() => { done = true; });
  while (!done) {
    t.mock.timers.tick(1000);
    await new Promise((resolve) => setImmediate(resolve));
  }
  const answer = await running;
  assert.match(why(answer, "legal"), /no answer within 6 s/);
  assert.deepEqual(calls(answer, "legal")[0]!.attempts.map((a) => a.outcome), ["timeout", "timeout"]);
});

test("F4 an empty answer is a failure, not nothing found, and is not tried again", async () => {
  const answer = await setup({ fail: "gleif:empty" }).checker.check(NAME);
  assert.match(why(answer, "legal"), /unexpected shape/);
  assert.equal(calls(answer, "legal")[0]!.attempts.length, 1);
});

test("F5 every service failed: an answer still comes, every part says why, and there is no verdict", async () => {
  const all = ["vercel", "gleif", "wikipedia", "companyenrich", "exa", "tavily", "firecrawl", "github"].map((s) => `${s}:500`).join(",");
  const answer = await setup({ fail: all }).checker.check(NAME, undefined, ["etsy.com"]);
  const verdict = judge(answer);
  assert.deepEqual([verdict.label, verdict.restsOn, verdict.missing.length], [null, 0, 6]);
  assert.ok(verdict.missing.every((m) => /had an error \(500\)/.test(m.why)));
  assert.equal(answer.places![0]!.state, "failed", "could not check, never not found");
  assert.ok(Object.values(verdict.cells).every((cell) => cell.state === "unknown"));
});

test("F6 the second try of a paid call counts against the credit stop, and at the stop there is no second try", async () => {
  const credits = (daily: number) => new DailyCredits(join(mkdtempSync(join(tmpdir(), "takenby-")), "credits.json"), { daily, perStart: daily });
  const broken = (s: { route_id: string }) => (s.route_id.startsWith("companyenrich") ? reply(500, null) : undefined);
  const enough = credits(60);
  const answer = await setup({ override: broken, credits: enough }).checker.check(NAME);
  assert.equal(calls(answer, "companies")[0]!.paid, 2);
  assert.equal(enough.left(), 60 - 3, "companies twice, web once; the code host's own search is free");
  const few = setup({ override: (s) => (/^(vercel|gleif|wiki)/.test(s.route_id) ? undefined : reply(500, null)), credits: credits(3) });
  await few.checker.check(NAME);
  assert.equal(few.sent.filter((s) => /^(exa|tavily|companyenrich)/.test(s.route_id)).length, 3);
});
