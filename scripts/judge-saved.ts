/**
 * Judges the names whose answers are saved, without any call: node scripts/judge-saved.ts Name …
 * CACHE names another file of saved answers. Used to compare the verdicts before and after
 * a change of the rules.
 */
import { readFileSync } from "node:fs";
import { type Answer, CHECK_IDS, type CheckId, type CheckResult } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { judge } from "../src/verdict.ts";

const { entries } = JSON.parse(readFileSync(process.env.CACHE ?? new URL("../.cache/answers.json", import.meta.url), "utf8")) as {
  entries: [string, { value: { facts: any; service: string } }][];
};
const saved = new Map(entries.map(([key, { value }]) => [key, value]));
for (const typed of process.argv.slice(2)) {
  const name = parseName(typed);
  const checks = Object.fromEntries(CHECK_IDS.map((id: CheckId): [CheckId, object] => {
    const found = saved.get(`${id}:${name.key}`);
    const base = { id, service: found?.service ?? "", ms: 0, cached: true };
    return [id, found ? { ...base, state: "answered", facts: found.facts } : { ...base, state: "failed", why: "not saved" }];
  })) as unknown as { [Id in CheckId]: CheckResult<Id> };
  const meanings = saved.get(`meanings:${name.key}`);
  const top = checks.code.state === "answered" ? checks.code.facts.repos[0] : undefined;
  const repo = top && saved.get(`repo:${top.path.toLowerCase()}`);
  const answer: Answer = { name: name.display, checks, ran: [], followUps: {
    variants: null,
    meanings: meanings ? { state: "answered", ...meanings.facts } : null,
    repo: repo ? { state: "answered", ...repo.facts } : top ? { state: "failed", path: top.path, why: "not saved" } : null,
  } };
  const verdict = judge(answer);
  console.log(`\n== ${name.display}: ${verdict.line}`);
  for (const r of verdict.reasons) console.log(`   ${r.level.padEnd(6)} ${r.check.padEnd(12)} ${r.text.slice(0, 130)}`);
}
