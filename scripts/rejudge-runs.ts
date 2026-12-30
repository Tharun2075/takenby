/**
 * Works out the verdicts in runs/ again from the recorded answers, after a rule or a sentence has
 * changed. What the services answered stays as it was recorded. Calls nothing.
 */
import { readFileSync, writeFileSync } from "node:fs";
import type { SavedRun } from "../src/server.ts";
import { judge } from "../src/verdict.ts";

for (const file of ["saved-run.json", "caused-failure.json", "one-kind.json", "other-kind.json"]) {
  const at = new URL(`../runs/${file}`, import.meta.url);
  const run = JSON.parse(readFileSync(at, "utf8")) as SavedRun;
  for (const line of run.lines) {
    if (line.type === "early") {
      line.reason ??= line.line.replace(/^Avoid, still checking: /, "").replace(/\.?$/, ".");
      line.line = `Avoid. ${line.reason} Still checking the rest.`;
    }
    if (line.type !== "done") continue;
    const before = line.answer.verdict.label;
    line.answer.verdict = judge(line.answer);
    console.log(`${file}: ${before} -> ${line.answer.verdict.label}. ${line.answer.verdict.line}`);
  }
  writeFileSync(at, `${JSON.stringify(run, null, 1)}\n`);
}
