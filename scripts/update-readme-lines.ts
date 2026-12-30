/**
 * Writes into README.md and docs/DETAILS.md what can go stale. First the line numbers of the named code: docs/readme-lines.json says what must
 * stand at each line, and the first line of the file that holds the text is meant. Then the number of tests: all tests are
 * run, their output is saved as docs/test-output.txt, and the number is taken from there. With `--lines` no test is run.
 * tests/readme.test.ts checks the result, also that the saved output holds every test there is.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const at = (file: string) => new URL(`../${file}`, import.meta.url);
const root = fileURLToPath(at(""));

/** The two texts, and how a link in each leads to the root of the repository. */
const TEXTS = [["README.md", ""], ["docs/DETAILS.md", "../"]] as const;

function moveLines(): void {
  const named = JSON.parse(readFileSync(at("docs/readme-lines.json"), "utf8")) as Record<string, string>;
  const texts = TEXTS.map(([file, up]) => ({ file, up, text: readFileSync(at(file), "utf8") }));
  const moved: Record<string, string> = {};
  for (const [old, code] of Object.entries(named)) {
    const link = (up: string) => `[${old}](${up}${old.replace(":", "#L")})`;
    // A line that neither text names any more is forgotten.
    if (!texts.some(({ text, up }) => text.includes(link(up)))) continue;
    const file = old.split(":")[0]!;
    const line = readFileSync(at(file), "utf8").split("\n").findIndex((l) => l.includes(code)) + 1;
    if (line === 0) throw new Error(`${file} no longer holds: ${code}`);
    // Marked first, so that a number that is both old and new is not moved twice.
    for (const one of texts) one.text = one.text.replaceAll(link(one.up), `[\u0000${file}:${line}](${one.up}${file}#L${line})`);
    moved[`${file}:${line}`] = code;
  }
  for (const { file, text } of texts) writeFileSync(at(file), text.replaceAll("\u0000", ""));
  writeFileSync(at("docs/readme-lines.json"), `${JSON.stringify(moved, null, 2)}\n`);
  console.log(Object.keys(moved).length, "lines");
}

/** Gives the names of the tests that failed. */
function saveTests(): string[] {
  const { stdout } = spawnSync("npm", ["test", "--", "--test-reporter=tap"], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const tests = /^# tests (\d+)$/m.exec(stdout)?.[1];
  if (!tests) throw new Error("the tests gave no number");
  // Where this copy lies is nobody's business.
  writeFileSync(at("docs/test-output.txt"), stdout.replaceAll(root, "./"));
  for (const [file] of TEXTS) {
    const text = readFileSync(at(file), "utf8");
    if (!/\*\*\d+\*\* automatic tests/.test(text)) throw new Error(`${file} has no place for the number of tests`);
    writeFileSync(at(file), text.replace(/\*\*\d+\*\* automatic tests/, `**${tests}** automatic tests`));
  }
  console.log(tests, "tests");
  return [...stdout.matchAll(/^not ok \d+ - (.+)$/gm)].map(([, name]) => name!);
}

moveLines();
if (!process.argv.includes("--lines")) {
  // The tests of the two texts see the number and the output only once they are saved, so a second run may be needed.
  const failed = saveTests().length > 0 ? saveTests() : [];
  for (const name of failed) console.error("fails:", name);
  if (failed.length > 0) process.exitCode = 1;
}
