/** Failed companies calls may not use up the last 2 failures that fit, so that the web questions of all names are still sent. All answers and the clock are made up. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { after, test, type TestContext } from "node:test";
import { MemoryCounts } from "../src/counts.ts";
import { Credits } from "../src/credits.ts";
import type { Answer, CallRow } from "../src/facts.ts";
import { GATE, HOLD, NO_TURN, NOT_FOR_COMPANIES } from "../src/gate.ts";
import { parseName } from "../src/names.ts";
import { servicesSaid } from "../src/page-lines.ts";
import { chosenSaid } from "../src/place-said.ts";
import type { CallError } from "../src/reliability.ts";
import { createApp } from "../src/server.ts";
import { judge } from "../src/verdict.ts";
import { onClock, opened, reply, type Sent, setup } from "./helpers.ts";

const recorded = JSON.parse(readFileSync(new URL("fixtures/company-search.json", import.meta.url), "utf8"));
const { answerTo } = setup();
const MOST = GATE.balance / HOLD;
const NAMES = ["Zuvaqen", "Zorblat", "Quibbrix", "Vontarel", "Mexifor"];
const isPaid = (s: Sent) => /^(?:exa|tavily|firecrawl|companyenrich|parallel):/.test(s.route_id);
const isUsual = (s: Sent) => s.route_id.startsWith("companyenrich:");
const isSpare = (s: Sent) => s.body?.category !== undefined;
const isCompanies = (s: Sent) => isUsual(s) || isSpare(s);
const LIMITS = { daily: 1000, event: 1000 };
const KEPT = /failures of limited lookups were counted in the last 24 hours \(an outage counts as one\), (?:and others may still have been running, )?so we keep the rest for other questions/;

/** Credits with the gate as it runs, and the number of failures it has written down. */
function gated(failed = 0) {
  const store = new MemoryCounts();
  const credits = new Credits(opened(store), LIMITS, Date.now, GATE);
  let failures = 0;
  const add = store.add.bind(store);
  store.add = async (key, n, ...rest) => { if (key.startsWith("takenby:failed:")) failures += n; return add(key, n, ...rest); };
  return { credits, failures: () => failures, ready: (async () => { for (let i = 0; i < failed; i++) await credits.broke(); })() };
}
const later = (ms: number, answer: () => unknown) => new Promise((done) => setTimeout(() => done(answer()), ms));
type Answering = (sent: Sent) => unknown;
const refuses: Answering = () => reply(401, null);
/** Paid services that take a while. The usual companies service refuses at once when `usual` is not given. */
const services = (spare: Answering, sent: Sent[], usual: Answering = refuses): Answering => (s) => {
  if (!isPaid(s)) return undefined;
  sent.push(s);
  return isUsual(s) ? later(10, () => usual(s)) : isSpare(s) ? later(50, () => spare(s)) : later(100, () => answerTo(s));
};
const SPARES: [string, Answering][] = [
  ["answers", () => reply(200, recorded.Quorvanteliq)],
  ["fails too", refuses],
  ["answers something unreadable", () => reply(200, { odd: true })],
  ["is silent", () => new Promise(() => {})],
];

test("CR1 a companies call starts only while more than 2 failures are left, those on their way counted, and nothing is counted for one that is held back", async () => {
  assert.equal(NOT_FOR_COMPANIES, 2);
  const isHeld = (kind: string) => (e: CallError) => e.kind === kind && KEPT.test(e.message) && (kind === "busy" || e.onlyThis);
  const at = async (failed: number) => { const { credits, ready } = gated(failed); await ready; return credits; };

  const five = await at(MOST - 3);
  const call = await five.begin(false, 0, NOT_FOR_COMPANIES);
  await assert.rejects(five.begin(false, 0, NOT_FOR_COMPANIES), isHeld("busy"), "the one on its way may fail, and then 2 are left");
  const others = [await five.begin(), await five.begin()];
  await assert.rejects(five.begin(), (e: CallError) => e.kind === "busy" && e.message === NO_TURN, "all others use the whole room, and no more");
  await Promise.all([call, ...others].map((c) => c.end("ok")));
  await (await five.begin(false, 0, NOT_FOR_COMPANIES)).end("ok");

  const six = await at(MOST - 2);
  const before = (await six.left()).left;
  await assert.rejects(six.begin(false, 0, NOT_FOR_COMPANIES), isHeld("budget"));
  assert.equal((await six.left()).left, before);
  assert.equal(await six.resting(), null, "paid calls rest no earlier than before");
  await (await six.begin()).end("failed");
  await (await six.begin()).end("failed");
  await assert.rejects(six.begin(), (e: CallError) => e.kind === "budget" && !e.onlyThis && /so we send no more until/.test(e.message));

  const fresh = await at(0);
  const calls = await Promise.all(Array.from({ length: GATE.atOnce }, () => fresh.begin(false, 0, NOT_FOR_COMPANIES)));
  assert.equal(calls.length, 5, "without failures they have the same room as all others");
});

test("CR2 five names while the usual companies service refuses every call: each gets its web answer, for one visitor and for two at once", async (t: TestContext) => {
  for (const [what, spare] of SPARES) for (const visitors of [1, 2]) {
    const label = `the spare ${what}, ${visitors} at once`;
    const { credits, failures } = gated();
    const sent: Sent[] = [];
    const { checker } = setup({ credits, override: services(spare, sent) });
    const names = Array.from({ length: visitors }, (_, v) => NAMES.map((name) => (v === 0 ? name : `${name}a`))).flat();
    const { done: answers } = await onClock(t, () => Promise.all(names.map((name) => checker.check(parseName(name)))));
    for (const answer of answers) {
      for (const id of ["web", "domains", "legal", "encyclopedia", "code"] as const) assert.equal(answer.checks[id].state, "answered", `${label}: ${answer.name} ${id}`);
      assert.equal(answer.followUps.again?.companies?.state, "answered", `${label}: ${answer.name}, the web question of the companies check`);
    }
    assert.ok(failures() <= MOST - NOT_FOR_COMPANIES, `${label}: ${failures()} failures, all of companies`);
    assert.equal(sent.length, answers.reduce((sum, a) => sum + a.ran.reduce((n, r) => n + (r.step === "call" ? r.paid : 0), 0), 0), `${label}: sent and counted`);

    const heldIn = (a: Answer) => a.ran.find((r): r is CallRow => r.step === "call" && r.part === "companies" && KEPT.test(r.note));
    const held = answers.filter((a) => heldIn(a));
    if (what !== "answers") assert.ok(held.length > 0, label);
    for (const answer of held) {
      const { companies } = answer.checks;
      const row = heldIn(answer)!;
      assert.ok(companies.state === "failed" && !companies.resting, label);
      if (row.service === "companyenrich") assert.ok(companies.notRun && KEPT.test(companies.why), label);
      assert.match(chosenSaid(answer.ran.filter((r) => r.part === "companies")), new RegExp(`(?:It|exa) was not asked, because \\d ${KEPT.source}\\.`), label);
      assert.match(servicesSaid(answer.ran).join(" "), new RegExp(`${row.service} was not asked for companies, because \\d ${KEPT.source}\\.`), label);
      assert.notEqual(judge(answer).advice, "Take it", label);
      assert.equal(row.paid, 0);
    }
  }
});

const open: { close(): void }[] = [];
after(() => open.forEach((s) => s.close()));

test("CR3 all else may fail as before: with web calls that fail too, two visitors comparing at once never make more than 8 failures", async () => {
  const { credits, failures } = gated();
  const sent: Sent[] = [];
  const { checker } = setup({ credits, override: (s: Sent) => (isPaid(s) ? (sent.push(s), later(5, () => reply(401, null))) : undefined) });
  const server = createApp({ checker, credits, visitorCredits: 1000, addressHeader: "cf-connecting-ip" });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  open.push(server);
  const compare = async (from: string, end: string) => (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/shortlist?names=${NAMES.map((n) => n + end).join(",")}`, { headers: { "cf-connecting-ip": from } })).json();
  await Promise.all([compare("203.0.113.1", ""), compare("203.0.113.2", "a")]);
  assert.equal(failures(), MOST);
  assert.equal(sent.length, MOST);
  assert.ok(sent.filter(isCompanies).length <= MOST - NOT_FOR_COMPANIES);
});

test("CR4 when no call fails, and for one name whose companies service fails, the same calls are sent in the same order as without the kept room", async (t: TestContext) => {
  t.mock.method(Math, "random", () => 0.5); // how long a call waits before it looks for a turn again
  const usualAnswers: Answering = (s) => answerTo(s);
  for (const [what, names, usual] of [["five healthy names", NAMES, usualAnswers], ["one healthy name", ["Zuvaqen"], usualAnswers], ["one name, companies refused", ["Zuvaqen"], refuses]] as const) {
    const run = async (kept: boolean) => {
      const { credits } = gated();
      const begin = credits.begin.bind(credits);
      if (!kept) credits.begin = (larger, waitMs) => begin(larger, waitMs);
      const sent: Sent[] = [];
      const { checker } = setup({ credits, override: services(refuses, sent, usual) });
      const { done, ms } = await onClock(t, () => Promise.all(names.map((name) => checker.check(parseName(name)))));
      return { sent: sent.map((s) => JSON.stringify(s)), ms, checks: done.map((a) => Object.values(a.checks).map((c) => c.state)) };
    };
    const now = await run(true);
    assert.deepEqual(now, await run(false), what);
    assert.ok(now.sent.length > 0);
  }
});
