/**
 * Takes the names of other people's code accounts out of a saved file, because this
 * repository holds no personal data. An account that has the checked name in its own name
 * stays. The link of a changed project leads to the code host's search instead.
 *
 *   node scripts/without-accounts.ts        cleans the files in runs/ again
 */
import { readFileSync, writeFileSync } from "node:fs";
import type { Answer } from "../src/facts.ts";
import { ACCOUNT_LEFT_OUT } from "../src/names.ts";
import type { SavedComparison, SavedRun, StreamLine } from "../src/server.ts";

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `value` is anything that holds the answer's texts: the answer itself, or the lines of its run. */
export function withoutAccounts<T>(value: T, answer: Answer): T {
  const { code } = answer.checks;
  let text = JSON.stringify(value);
  for (const { path } of code.state === "answered" ? code.facts.repos : []) {
    const [owner = "", project = ""] = path.split("/");
    if (owner.toLowerCase().includes(answer.name.toLowerCase())) continue;
    text = text
      .replace(new RegExp(`https://github\\.com/${escaped(path)}(?=["/?#])`, "gi"), `https://github.com/search?q=${encodeURIComponent(project)}&type=repositories`)
      .replace(new RegExp(`(?<![\\w/-])${escaped(path)}(?![\\w-])`, "gi"), `${ACCOUNT_LEFT_OUT}/${project}`);
  }
  return JSON.parse(text) as T;
}

/** The lines of a run, cleaned by its own full answer, which is the last line. */
export function linesWithoutAccounts(lines: StreamLine[]): StreamLine[] {
  const last = lines.at(-1);
  return last?.type === "done" ? withoutAccounts(lines, last.answer) : lines;
}

if (import.meta.main) {
  const change = <T>(file: string, how: (saved: T) => T) => {
    const url = new URL(`../runs/${file}`, import.meta.url);
    writeFileSync(url, `${JSON.stringify(how(JSON.parse(readFileSync(url, "utf8")) as T), null, 1)}\n`);
  };
  for (const file of ["saved-run.json", "one-kind.json", "other-kind.json"]) change<SavedRun>(file, (run) => ({ ...run, lines: linesWithoutAccounts(run.lines) }));
  change<SavedComparison>("saved-comparison.json", (run) => ({ ...run, answers: run.answers.map((a) => withoutAccounts(a, a)) }));
}
