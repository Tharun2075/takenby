/**
 * For the day of publishing: fails while a place to be filled is left in a public file, and names the file and the line. Until then
 * some may be open in README.md on purpose, so this is no part of `npm test`. It reads only, and sends nothing.
 *
 *   npm run ready-to-publish
 *   node scripts/ready-to-publish.ts <another folder>
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface Left { file: string; line: number; what: string }

/** How a place to be filled is written. "your-key" in the README is none: a visitor puts in a key of their own. */
const PLACEHOLDERS = [/\b[A-Z][A-Z0-9_]*_TO_FILL\b/g, /\b(?:YOUR|INSERT)_[A-Z0-9_]+\b/g, /\b[A-Z0-9_]+_HERE\b/g, /\b(?:TBD|FIXME|XXX)\b/g, /\blorem ipsum\b/gi];
/** "<video link>", "[your address here]": only in a text, as in code such brackets are code. */
const IN_BRACKETS = /[<[](?:(?:your|the|insert|add|live|demo|video|proof|produck) )+(?:address|url|link|video|proof)(?: here)?[>\]](?!\()/gi;
/** What the README must name with an address that others can open. */
const NAMED = ["Live", "Video"];
/** Or the README says in which other way the video can be seen. */
const HANDED_IN = "**Video:** handed in with the entry form.";
const ADDRESS = /https:\/\/(?!(?:www\.)?example\.|localhost\b|127\.)[\w-]+(?:\.[\w-]+)+/;

export function leftIn(file: string, text: string): Left[] {
  const lines = text.split("\n");
  const left = lines.flatMap((line, i) => [...new Set([...PLACEHOLDERS, ...(/\.(?:md|html)$/.test(file) ? [IN_BRACKETS] : [])].flatMap((form) => line.match(form) ?? []))].map((what) => ({ file, line: i + 1, what })));
  if (file !== "README.md") return left;
  return [...left, ...NAMED.flatMap((name): Left[] => {
    const at = lines.findIndex((line) => line.startsWith(`**${name}:**`));
    if (at < 0) return [{ file, line: 1, what: `no line begins with "**${name}:**"` }];
    return ADDRESS.test(lines[at]!) || lines[at] === HANDED_IN || left.some((l) => l.line === at + 1) ? [] : [{ file, line: at + 1, what: `"${name}" has no address that others can open` }];
  })];
}

/** Tests speak of such places, and this file too. */
const NOT_PUBLIC = new Set(["node_modules", "tests", "scripts/ready-to-publish.ts", "docs/test-output.txt"]);
function filesIn(root: string, folder = ""): string[] {
  return readdirSync(join(root, folder), { withFileTypes: true }).flatMap((entry) => {
    const path = `${folder}${entry.name}`;
    if (NOT_PUBLIC.has(path) || entry.name.startsWith(".")) return [];
    if (entry.isDirectory()) return filesIn(root, `${path}/`);
    return /\.(?:md|ts|js|json|html|css|svg|yaml|yml|txt)$/.test(entry.name) ? [path] : [];
  });
}
export const leftInFolder = (root: string): Left[] => filesIn(root).sort().flatMap((file) => leftIn(file, readFileSync(join(root, file), "utf8")));

if (import.meta.main) {
  const root = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL("..", import.meta.url));
  if (!existsSync(join(root, "README.md"))) throw new Error(`no README.md in ${root}`);
  const left = leftInFolder(root);
  for (const { file, line, what } of left) console.error(`${file}:${line}: ${what}`);
  console.log(left.length === 0 ? "Nothing is left to be filled." : `${left.length} ${left.length === 1 ? "place is" : "places are"} left to be filled. Not ready to publish.`);
  if (left.length > 0) process.exitCode = 1;
}
