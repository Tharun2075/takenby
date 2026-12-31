/** The files in runs/ are read by people too. What was asked and answered in them is a record; every sentence that our code derives from it is in the words of today. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { inTodaysWords, RUNS, savedFiles, written } from "../scripts/rejudge-runs.ts";
import type { SavedComparison, SavedRun } from "../src/server.ts";

type Saved = SavedRun | SavedComparison;
const read = (file: string) => readFileSync(new URL(file, RUNS), "utf8");

/** Every sentence that is somewhere in one and at the same place not in the other. */
function differences(was: unknown, now: unknown, at = ""): string[] {
  if (JSON.stringify(was) === JSON.stringify(now)) return [];
  if (typeof was !== "object" || typeof now !== "object" || was === null || now === null) return [`${at}: ${JSON.stringify(was)} would be ${JSON.stringify(now)}`];
  return [...new Set([...Object.keys(was), ...Object.keys(now)])].flatMap((key) => differences((was as Record<string, unknown>)[key], (now as Record<string, unknown>)[key], `${at}.${key}`));
}
const anew = (saved: Saved): Saved => JSON.parse(written(inTodaysWords(saved))) as Saved;

for (const file of savedFiles()) test(`SW1 ${file} holds no derived sentence that the code of today would not write; if this fails, run: node scripts/rejudge-runs.ts`, () => {
  const saved = JSON.parse(read(file)) as Saved;
  assert.deepEqual(differences(saved, anew(saved)), []);
  assert.doesNotMatch(read(file), /points to software|\bis taken\b|an account we have not connected/);
});

test("SW2 an old sentence is found wherever it stands: line, reason, table, said early, how a website's service was chosen, why a service was picked or passed over", () => {
  const run = JSON.parse(read("saved-run.json")) as any;
  const caused = JSON.parse(read("caused-failure.json")) as any;
  const done = (r: any) => r.lines.at(-1).answer;
  const places: [any, (r: any) => [object: any, key: string]][] = [
    [caused, (r) => [done(r).verdict, "line"]], [caused, (r) => [done(r).verdict, "reason"]], [caused, (r) => [done(r).verdict.reasons[0], "text"]], [caused, (r) => [done(r).verdict.cells.companies, "text"]],
    [caused, (r) => [done(r).verdict.lines, "next"]], [caused, (r) => [r.lines.find((l: any) => l.type === "early"), "reason"]], [caused, (r) => [r.lines.find((l: any) => l.type === "early"), "line"]],
    [run, (r) => [r.lines.find((l: any) => l.type === "place").result, "how"]], [run, (r) => [done(r).places[0], "how"]], [run, (r) => [done(r).ran.find((x: any) => x.step === "search").picked[0], "why"]],
    [run, (r) => [r.lines.find((l: any) => l.type === "ran" && l.row.step === "search").row.picked[0], "why"]], [run, (r) => [done(r), "about"]],
  ];
  places.push([run, (r) => [done(r).ran.find((x: any) => x.step === "call" && x.status === 401), "note"]]);
  // The one reason that was worded otherwise when these were recorded.
  const passed = structuredClone(run);
  done(passed).ran.find((x: any) => x.passedOver?.length > 0).passedOver[0].why = "needs an account we have not connected";
  assert.equal(differences(passed, anew(passed)).length, 1);
  for (const [from, where] of places) {
    const old = structuredClone(from);
    const [object, key] = where(old);
    object[key] = "An old sentence.";
    assert.ok(differences(old, anew(old)).length > 0, String(where));
  }
});

test("SW3 writing the sentences again changes no answer, time, date or number of calls", () => {
  for (const file of savedFiles()) {
    const saved = JSON.parse(read(file)) as any;
    // As if every sentence were old. All that is not one must come out as it went in.
    const old = structuredClone(saved);
    for (const line of old.lines ?? []) if (line.type === "done") line.answer.verdict = { ...line.answer.verdict, line: "old", reason: "old" };
    const again = anew(old) as any;
    const recorded = (r: any) => JSON.parse(JSON.stringify(r, (key, value) => (["verdict", "how", "why", "note"].includes(key) && typeof value !== "number" ? undefined : value?.type === "early" ? { type: "early" } : value)));
    assert.deepEqual(recorded(again), recorded(old), file);
    assert.deepEqual([again.recordedAt, again.paidCalls, again.name, again.seconds], [saved.recordedAt, saved.paidCalls, saved.name, saved.seconds], file);
  }
});
