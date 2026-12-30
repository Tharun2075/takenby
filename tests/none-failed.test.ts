/**
 * "No call failed", "none failed" and "no check failed" in the closed lines. Every call behind a line is made to fail in
 * turn: once, at one service, and at every service. The line may say that nothing failed only when nothing did. What failed
 * is known here from the answers that were given, not from our own record. All kinds and sites are invented.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import type { Answer, RanRow } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { basicLine, chosenLine, comparedLine, sideLine } from "../src/page-lines.ts";
import { createApp, type FullShortlist, type SavedComparison, type SavedRun, shownComparison, type StreamLine } from "../src/server.ts";
import { reply, type Sent, setup } from "./helpers.ts";

const NONE = /none failed|no call failed|no check failed/;
const HOSTS = ["zindlebarn.example", "zindles.plurble.example", "quorbery.example"];
const siteOf = (s: Sent): string => (s.body?.includeDomains ?? s.body?.include_domains ?? [])[0] ?? "";
const isExample = (s: Sent) => / called /.test(s.body?.query ?? "");
/** Behind the line of the websites, and not of the basic checks. */
const isOnSites = (s: Sent) => isExample(s) || HOSTS.includes(siteOf(s)) || HOSTS.some((h) => String(s.body?.url ?? "").includes(h));
/** What is asked, whichever service is asked. */
const question = (s: Sent) => JSON.stringify([s.path_params, s.query, s.body?.query, siteOf(s), s.body?.url, s.body?.domains]);

/** A run in which the calls that `fails` picks are answered with 500. The words of the example searches differ each time, so they are numbered. */
function broken(fails: (key: { service: string; question: string }, nth: number) => boolean, page = false) {
  const words: string[] = [];
  const seen = new Map<string, number>();
  const asked: { service: string; question: string; onSites: boolean }[] = [];
  const failed: { onSites: boolean }[] = [];
  const override = (s: Sent): unknown => {
    if (isExample(s) && !words.includes(s.body.query)) words.push(s.body.query);
    const key = { service: s.route_id, question: isExample(s) ? `example ${words.indexOf(s.body.query)}` : question(s) };
    const id = JSON.stringify(key);
    const nth = seen.get(id) ?? 0;
    seen.set(id, nth + 1);
    asked.push({ ...key, onSites: isOnSites(s) });
    if (fails(key, nth)) {
      failed.push({ onSites: isOnSites(s) });
      return reply(500, null);
    }
    if (isExample(s)) return reply(200, { results: HOSTS.map((host) => ({ title: "x", url: `https://${host}/x` })) });
    if (page && siteOf(s) === HOSTS[0]) return reply(200, { results: [{ title: "Zuvaqen", url: `https://${HOSTS[0]}/zuvaqen` }] });
    if (page && String(s.body?.url ?? "").includes(HOSTS[0]!)) return reply(200, { success: true, data: { markdown: "# Zuvaqen", metadata: { statusCode: 200, title: "Zuvaqen", url: s.body.url } } });
    return undefined;
  };
  return { checker: setup({ override }).checker, asked, failed };
}
type Run = ReturnType<typeof broken>;
async function single(run: Run): Promise<{ basic: string; chosen: string; answer: Answer }> {
  const answer = await run.checker.check(parseName("Zuvaqen"), undefined, [], { kind: "zindle" });
  return { basic: basicLine(answer), chosen: answer.places ? chosenLine(answer) : "", answer };
}
async function compared(run: Run): Promise<string[]> {
  const server = createApp({ checker: run.checker, visitorCredits: 100_000 });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const list = (await (await fetch(`http://127.0.0.1:${port}/api/shortlist?names=Zuvaqen,Linear&kind=zindle`)).json()) as FullShortlist;
  server.close();
  server.closeAllConnections();
  return [comparedLine(list, false, list.sites), sideLine(list, 2, list.sites)];
}
/** Once, at one service, and at every service. */
const ways = ({ service, question }: { service: string; question: string }) => [
  ["once", (k, nth) => k.service === service && k.question === question && nth === 0],
  ["at one service", (k) => k.service === service && k.question === question],
  ["at every service", (k) => k.question === question],
] as [string, Parameters<typeof broken>[0]][];
const distinct = (asked: Run["asked"]) => [...new Map(asked.map((a) => [`${a.service} ${a.question}`, a])).values()];

test("PG15 whichever call fails, the line it stands behind never says that none failed, and the other line still does", async () => {
  for (const page of [false, true]) {
    const whole = broken(() => false, page);
    const { basic, chosen } = await single(whole);
    assert.equal(basic, "Six basic checks: none failed");
    assert.match(chosen, /; no call failed$/);
    const calls = distinct(whole.asked);
    assert.ok(calls.filter((c) => c.onSites).length >= 6 && calls.filter((c) => !c.onSites).length >= 6, `${calls.length} calls`);
    await Promise.all(calls.flatMap((call) => ways(call).map(async ([how, fails]) => {
      const run = broken(fails, page);
      const lines = await single(run);
      const what = `${how}: ${call.service} ${call.question}`;
      assert.ok(run.failed.length > 0, what);
      // Without an answer for two of the examples there are no websites, and so no such line.
      if (lines.chosen) assert.equal(NONE.test(lines.chosen), !run.failed.some((f) => f.onSites), `${what} -> ${lines.chosen}`);
      assert.equal(NONE.test(lines.basic), !run.failed.some((f) => !f.onSites), `${what} -> ${lines.basic}`);
    })));
  }
});

test("PG15 the same for both lines of a comparison, the searches that found the websites included", async () => {
  const whole = broken(() => false);
  for (const line of await compared(whole)) assert.match(line, /, (?:none|no check) failed$/);
  const cases = distinct(whole.asked).flatMap((call) => ways(call).map((way) => [call, ...way] as const));
  const waiting = cases.values();
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (const [call, how, fails] of waiting) {
      const run = broken(fails);
      const lines = await compared(run);
      assert.ok(run.failed.length > 0);
      for (const line of lines) assert.doesNotMatch(line, NONE, `${how}: ${call.service} ${call.question}`);
    }
  }));
});

test("PG15 one of the three searches for websites that nobody answers is named in the closed line", async () => {
  const run = broken((k) => k.question === "example 2");
  const { chosen, answer } = await single(run);
  assert.equal(answer.sites?.state === "answered" && answer.sites.of, 2);
  assert.equal(chosen, "The name on 3 sites: no page with exactly this name found; 1 of the 3 searches for websites got no answer");
  for (const line of await compared(broken((k) => k.question === "example 2"))) assert.match(line, /, 1 of the 3 searches for websites got no answer$/);
});

test("PG15 two names in one comparison do not mend each other's failures", async () => {
  // Nobody answers for the web pages of one name, and the second service does for the other.
  const onWeb = (question: string) => !question.startsWith("example") && JSON.parse(question)[2] && !JSON.parse(question)[3];
  const run = broken((k) => onWeb(k.question) && (k.service.startsWith("tavily:") || (k.service.startsWith("exa:") && /zuvaqen/i.test(k.question))));
  for (const line of await compared(run)) assert.match(line, /, 1 could not be checked: web pages, 1 service failed, exa answered$/);
});

const load = <T>(file: string) => JSON.parse(readFileSync(new URL(`../runs/${file}.json`, import.meta.url), "utf8")) as T;
/** Each call and each live search of a record, once as one that nobody answered. */
function* eachFailed(ran: RanRow[]): Generator<[RanRow, () => void]> {
  for (const row of ran) {
    const before = structuredClone(row);
    if (row.source === "saved" || row.source === "kept") continue;
    if (row.step === "call") Object.assign(row, { outcome: "server_error", status: 500 });
    else {
      row.attempts = [{ outcome: "server_error", ms: 1, waitedMs: 0, status: 500 }];
      row.pinnedBecause = "search failed: x";
    }
    yield [row, () => Object.assign(row, before)];
  }
}
test("PG15 in the saved records too: a call that is recorded as failed is never passed over in silence", () => {
  let tried = 0;
  for (const file of ["saved-run", "one-kind", "other-kind", "caused-failure"]) {
    const { answer } = load<SavedRun>(file).lines.at(-1) as Extract<StreamLine, { type: "done" }>;
    for (const [row, undo] of eachFailed(answer.ran)) {
      const line = row.part === "sites" || row.part === "places" || row.part === "readback" ? chosenLine({ ...answer, places: answer.places! }) : basicLine(answer);
      assert.doesNotMatch(line, NONE, `${file}: ${row.step} ${row.part} ${row.place ?? ""}`);
      undo();
      tried++;
    }
  }
  const comparison = load<SavedComparison>("saved-comparison");
  const lines = () => { const { shortlist } = shownComparison(comparison, null); return [comparedLine(shortlist, true), sideLine(shortlist, 0)]; };
  for (const line of lines()) assert.match(line, NONE);
  for (const answer of comparison.answers) for (const [row, undo] of eachFailed(answer.ran)) {
    for (const line of lines()) assert.doesNotMatch(line, NONE, `${answer.name}: ${row.step} ${row.part}`);
    undo();
    tried++;
  }
  assert.ok(tried > 60, `${tried} rows`);
});
