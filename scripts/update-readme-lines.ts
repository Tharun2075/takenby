/**
 * Moves the line numbers in README.md to where the named code is now. docs/readme-lines.json
 * says what must stand at each line; the first line of the file that holds the text is meant.
 * tests/readme.test.ts checks the result.
 */
import { readFileSync, writeFileSync } from "node:fs";

const at = (file: string) => new URL(`../${file}`, import.meta.url);
const named = JSON.parse(readFileSync(at("docs/readme-lines.json"), "utf8")) as Record<string, string>;
let readme = readFileSync(at("README.md"), "utf8");
const moved: Record<string, string> = {};
for (const [old, text] of Object.entries(named)) {
  const file = old.split(":")[0]!;
  const line = readFileSync(at(file), "utf8").split("\n").findIndex((l) => l.includes(text)) + 1;
  if (line === 0) throw new Error(`${file} no longer holds: ${text}`);
  // Marked first, so that a number that is both old and new is not moved twice.
  readme = readme.replaceAll(`[${old}](${old.replace(":", "#L")})`, `[\u0000${file}:${line}](${file}#L${line})`);
  moved[`${file}:${line}`] = text;
}
writeFileSync(at("README.md"), readme.replaceAll("\u0000", ""));
writeFileSync(at("docs/readme-lines.json"), `${JSON.stringify(moved, null, 2)}\n`);
console.log(Object.keys(moved).length, "lines");
