/**
 * Writes every sentence in runs/ that our own code derives from the recorded answers again, in the words of today: the
 * verdict, what was said early, how the service of a website was chosen, and why a service was
 * picked or passed over. What was asked and
 * answered, its times, its dates and the number of calls stay as they were recorded. Calls nothing.
 *
 *   node scripts/rejudge-runs.ts
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { CODE_PLACE } from "../src/needs.ts";
import { todays } from "../src/page-lines.ts";
import { rankSaid } from "../src/planner.ts";
import { errorFromStatus } from "../src/reliability.ts";
import { ABOUT, presentRules, type SavedComparison, type SavedRun, type StreamLine } from "../src/server.ts";
import type { RanRow } from "../src/facts.ts";

export const RUNS = new URL("../runs/", import.meta.url);
export const savedFiles = (): string[] => readdirSync(RUNS).filter((file) => file.endsWith(".json")).sort();

/** Why each service was picked, from its place in the recorded list and the marks beside it; why the others were not; and what a refused or failed call is called. */
function rowInWords(row: RanRow): RanRow {
  // Everything else that stands beside a call is of that moment: what the router warned of, or that an answer was a saved one.
  if (row.step === "call") return row.status !== null && row.status >= 400 && row.outcome !== "ok" ? { ...row, note: errorFromStatus(row.status, "inner", { service: row.service }).message } : row;
  return { ...row, passedOver: row.passedOver.map((p) => ({ ...p, why: todays(p.why) })), picked: row.picked.map((p, i) => (p.pinned ? p : { ...p, why: rankSaid({ rank: row.servicesFound.indexOf(p.service) + 1, of: row.servicesFound.length, first: i === 0, own: p.own ? row.place ?? CODE_PLACE : undefined, spare: p.spare === true }) })) };
}
export function inTodaysWords(saved: SavedRun | SavedComparison): SavedRun | SavedComparison {
  if ("answers" in saved) return { ...saved, answers: saved.answers.map((answer) => ({ ...answer, ran: answer.ran.map(rowInWords) })) };
  const shown = presentRules(saved).lines;
  return { ...saved, lines: saved.lines.map((line, i): StreamLine => {
    const now = shown[i]!;
    if (line.type === "ran") return { ...line, row: rowInWords(line.row) };
    if (line.type !== "done" || now.type !== "done") return now; // for all but what was said, that is the recorded line
    // The page adds to each row how old it was, which is not recorded and not written down.
    return { ...line, answer: { ...line.answer, ...(now.answer.places && { places: now.answer.places }), ran: line.answer.ran.map(rowInWords), verdict: now.answer.verdict, about: ABOUT } };
  }) };
}
/** A saved file as text. */
export const written = (saved: object): string => `${JSON.stringify(saved, null, 1)}\n`;

if (import.meta.main) for (const file of savedFiles()) {
  const before = readFileSync(new URL(file, RUNS), "utf8");
  const now = written(inTodaysWords(JSON.parse(before) as SavedRun | SavedComparison));
  if (now !== before) writeFileSync(new URL(file, RUNS), now);
  console.log(`${file}: ${now === before ? "as it was" : "written again"}`);
}
