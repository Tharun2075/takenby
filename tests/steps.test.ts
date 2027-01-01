/** Every step is told while it happens, and a whole check has a time limit. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import { CHECK_MS, Checker } from "../src/checker.ts";
import type { CallRow, CheckEvent } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { Planner } from "../src/planner.ts";
import { type CallError, reliably } from "../src/reliability.ts";
import { RouterClient } from "../src/router.ts";
import { judge } from "../src/verdict.ts";
import { recordedSearch, reply, type Sent, setup } from "./helpers.ts";

const NAME = parseName("Zuvaqen");
const { answerTo: recordedFor } = setup();

test("J20 each search and each call is told when it starts and when it is over, and none is left open", async () => {
  const events: CheckEvent[] = [];
  await setup().checker.check(NAME, (e) => events.push(e), ["producthunt.com"]);
  const asking = events.flatMap((e) => (e.type === "asking" ? [e] : []));
  const over = events.flatMap((e) => (e.type === "over" ? [e.id] : []));
  assert.deepEqual(asking.map((a) => a.id).sort((a, b) => a - b), over.sort((a, b) => a - b));
  for (const part of ["domains", "legal", "encyclopedia", "companies", "code", "web", "places"] as const) {
    assert.ok(asking.some((a) => a.part === part && a.service === null), `the search for ${part}`);
    assert.ok(asking.some((a) => a.part === part && a.service), `the call for ${part}`);
  }
  assert.equal(events[0]!.type, "asking", "the first line comes before anything is answered");
});

/** Services that never answer. The router's search answers at once. */
function silent(checkMs: number, never: (sent: Sent) => boolean) {
  const sent: Sent[] = [];
  const router = new RouterClient({ policy: { sleep: async () => {} }, tools: { run: async (tool, code) => {
    if (tool === "search") return recordedSearch(code);
    const call = JSON.parse(code.slice(code.indexOf("(", 12) + 1, -1)) as Sent;
    sent.push(call);
    return never(call) ? new Promise(() => {}) : recordedFor(call);
  } } });
  return { sent, checker: new Checker({ router, planner: new Planner(router), cache: new AnswerCache(), spacingMs: 0, checkMs }) };
}

test("J21 a check ends within its time limit, says what had no answer by then, and keeps the rest", async () => {
  assert.ok(CHECK_MS < 20_000);
  const { checker } = silent(1200, (s) => s.route_id.startsWith("gleif"));
  const started = performance.now();
  const answer = await checker.check(NAME);
  assert.ok(performance.now() - started < 1700);
  assert.ok(answer.checks.legal.state === "failed");
  assert.match(answer.checks.legal.why, /^no answer within 1(?:\.\d)? s$|no time left/);
  assert.equal(answer.checks.domains.state, "answered");
  assert.notEqual(judge(answer).advice, "Take it");
});

test("J22 a paid call is not started when it would probably be cut off", async () => {
  const { checker, sent } = silent(1500, () => false);
  const answer = await checker.check(NAME);
  assert.equal(sent.filter((s) => /^(exa|tavily|companyenrich):/.test(s.route_id)).length, 0);
  assert.ok(answer.checks.web.state === "failed" && /no time left/.test(answer.checks.web.why));
  assert.ok(answer.ran.every((r) => (r as CallRow).paid !== 1));
});

test("J22 a paid call with 5.4 s left is not begun and says that there was no time left; one with 5.6 s is", async () => {
  let sent = 0;
  let counted = 0;
  const credits = { begin: async () => { counted++; return { end: async () => {} }; } };
  const router = new RouterClient({ credits, tools: { run: async () => { sent++; return reply(200, { results: [] }); } } });
  const call = (left: number, paid = true) => router.call({ service: "tavily", routeId: "tavily:post:/search", timeoutMs: 12_000, paid, until: performance.now() + left });
  await assert.rejects(call(5400), (e: CallError) => e.kind === "busy" && e.message === "there was no time left for it in this check" && e.paid === 0);
  assert.deepEqual([sent, counted], [0, 0], "not sent, and not counted");
  await call(5600);
  assert.deepEqual([sent, counted], [1, 1]);
  await call(5400, false); // a free call needs less
  assert.equal(sent, 2);
});

test("J23 no second try is made when the check has no time for it", async () => {
  let tries = 0;
  const run = async () => { tries++; throw Object.assign(new Error()); };
  await assert.rejects(reliably(run, { until: performance.now() + 1100, baseMs: 400, random: () => 1, sleep: async () => {} }), (e: CallError) => e.kind === "network");
  assert.equal(tries, 1);
});
