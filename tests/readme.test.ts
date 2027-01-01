import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { document, packages } from "../scripts/list-licences.ts";
import type { CallRow } from "../src/facts.ts";
import { NEED_IDS } from "../src/needs.ts";
import type { SavedRun, StreamLine } from "../src/server.ts";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
/** The two texts, and how a link in each leads to the root of the repository. */
const TEXTS = [["README.md", ""], ["docs/DETAILS.md", "../"]] as const;
/** What one of them says is said. */
const readme = TEXTS.map(([file]) => read(file)).join("\n");
const run = JSON.parse(read("runs/saved-run.json")) as SavedRun;
const { answer } = run.lines.at(-1) as Extract<StreamLine, { type: "done" }>;
const calls = answer.ran.filter((r) => r.step === "call") as CallRow[];

/** What must stand at each line that one of the texts names. scripts/update-readme-lines.ts moves the numbers. */
const LINES = JSON.parse(read("docs/readme-lines.json")) as Record<string, string>;

test("W1 every line of code that the README or the details name holds what it says", () => {
  assert.equal(NEED_IDS.length, 12);
  assert.match(readme, /There are twelve needs/);
  const named = TEXTS.flatMap(([file, up]) => [...read(file).matchAll(/\[(src\/[^\]\s]+?):(\d+)\]\(([^)]+)\)/g)].map(([, source, line, link]) => {
    assert.equal(link, `${up}${source}#L${line}`, `in ${file}`);
    return `${source}:${line}`;
  }));
  assert.ok(named.length > 0);
  assert.deepEqual([...new Set(named)].sort(), Object.keys(LINES).sort());
  for (const [at, text] of Object.entries(LINES)) {
    const [file, line] = at.split(":") as [string, string];
    assert.ok(read(file).split("\n")[Number(line) - 1]!.includes(text), `${at} should hold: ${text}`);
  }
});

test("W6 every link inside the repository leads to a file that is there, in the README and in the details", () => {
  for (const [file] of TEXTS) {
    const links = [...read(file).matchAll(/\]\(([^)\s]+)\)/g)].map(([, link]) => link!).filter((link) => !/^[a-z]+:/i.test(link) && !link.startsWith("#"));
    assert.ok(links.length > 5, file);
    for (const link of links) {
      const target = new URL(link, new URL(`../${file}`, import.meta.url));
      assert.ok(target.pathname.startsWith(new URL("..", import.meta.url).pathname) && existsSync(new URL(target.pathname, "file:")), `${file} links to ${link}`);
    }
  }
});

test("W7 a section that is named with its file is in that file", () => {
  let named = 0;
  for (const file of repository()) {
    // A comment may break the line between the two.
    const text = read(file).replace(/\n\s*(?:#|\/\/|\*)?\s*/g, " ");
    for (const [, section, where] of text.matchAll(/"([^"]+)" in ((?:docs\/)?(?:README|DETAILS|PLAN|CHECKS|NOTES)\.md)/g)) {
      assert.match(read(where!), new RegExp(`^#+ ${section!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "m"), `${file} points to "${section}" in ${where}`);
      named++;
    }
  }
  assert.ok(named >= 2, "render.yaml names one twice");
});

/** They stay open until the page is public. */
const OPEN = ["LIVE_ADDRESS", "VIDEO", "PRODUCK_PROOF"].map((word) => `${word}_TO_FILL`);
test("W8 nothing is left to be filled but the live address, the video and the proof", () => {
  for (const file of repository()) for (const [word] of read(file).matchAll(/\w*_TO_FILL\b/g)) assert.ok(word === "_TO_FILL" || OPEN.includes(word), `${file} still holds ${word}`);
});

/** Every text file of ours. */
function repository(folder = ""): string[] {
  return readdirSync(new URL(`../${folder}`, import.meta.url), { withFileTypes: true }).flatMap((entry) => {
    const path = `${folder}${entry.name}`;
    if (entry.isDirectory()) return [".git", ".cache", "node_modules"].includes(entry.name) ? [] : repository(`${path}/`);
    return /\.(?:md|ts|js|json|html|css|yaml|yml|txt|example)$/.test(entry.name) ? [path] : [];
  });
}

test("W2 the three numbers in the README and the details are in the saved test output", (t) => {
  const failed = calls.filter((r) => r.outcome !== "ok");
  const replaced = failed.filter((f) => calls.some((r) => r.part === f.part && r.place === f.place && r.switchedFrom === f.service && r.outcome === "ok"));
  t.diagnostic(`saved run: ${replaced.length} of ${failed.length} failed searches were answered by another service`);
  t.diagnostic(`saved run: ${run.paidCalls} paid calls`);
  const output = read("docs/test-output.txt");
  const tests = /^# tests (\d+)$/m.exec(output)?.[1];
  for (const [file] of TEXTS) assert.deepEqual([...read(file).matchAll(/\*\*(\d+)\*\* automatic tests/g)].map(([, n]) => n), [tests], `${file}: the saved output has ${tests} tests`);
  // These two fail until their own output is saved. scripts/update-readme-lines.ts therefore runs the tests a second time.
  const others = [...output.matchAll(/^not ok \d+ - (.+)$/gm)].filter(([, name]) => !/^W[25] /.test(name!));
  assert.deepEqual(others, []);
  assert.ok(output.includes(`# saved run: ${replaced.length} of ${failed.length} failed`) && readme.includes(`**${replaced.length} of ${failed.length}** failed searches`));
  assert.ok(output.includes(`# saved run: ${run.paidCalls} paid calls`) && readme.includes(`**${run.paidCalls}** paid calls`));
});

test("W5 the saved test output holds exactly the tests there are, so the number in the README cannot go stale", () => {
  const saved = [...read("docs/test-output.txt").matchAll(/^(?:not )?ok \d+ - (.+)$/gm)].map(([, name]) => name!.replaceAll("\\#", "#").replaceAll("\\\\", "\\"));
  const files = readdirSync(new URL(".", import.meta.url)).filter((f) => f.endsWith(".test.ts"));
  /** A name with something filled in stands for every name of that form. */
  const written = files.flatMap((file) => [...read(`tests/${file}`).matchAll(/^(?:\s*|.*[){] ?)test\((["'`])((?:\\.|(?!\1).)+)\1,/gm)].map(([, quote, name]) => {
    const parts = quote === "`" ? name!.split(/\$\{[^}]*\}/) : [name!];
    return { name: name!, form: new RegExp(`^${parts.map((p) => p.replace(/\\(.)/g, "$1").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".+")}$`), many: parts.length > 1 };
  }));
  const run = "run: node scripts/update-readme-lines.ts";
  for (const { name, form } of written) assert.ok(saved.some((s) => form.test(s)), `not in the saved output, ${run}: ${name}`);
  for (const name of saved) assert.ok(written.some((w) => w.form.test(name)), `no longer a test, ${run}: ${name}`);
  // Two tests with one name are two.
  const plain = written.filter((w) => !w.many);
  for (const { name, form } of plain) assert.equal(saved.filter((s) => form.test(s)).length, plain.filter((w) => w.name === name).length, `${run}: ${name}`);
});

test("W3 what the README and the details tell about the saved run is what the file holds", () => {
  assert.ok(readme.includes(run.name) && run.places.every((p) => readme.includes(p)));
  assert.ok(readme.includes(`${run.recordedAt.slice(0, 10)} at ${run.recordedAt.slice(11, 16)} UTC`));
  assert.ok(readme.replaceAll("\n", " ").includes(`Verdict: ${answer.verdict.line}`));
  assert.equal(run.failureSwitch, null);
  assert.ok(readme.includes(`FAIL=${(JSON.parse(read("runs/caused-failure.json")) as SavedRun).failureSwitch}`));
  const table = readme.split("### One saved real run")[1]!.split("## Run it")[0]!;
  const rows = [...table.matchAll(/^\| ([^|]+) \| `([^`]+)` \| ([^|]+) \| (\d+) \|$/gm)].map(([, part, route, status, paid]) => ({ part, route, status, paid }));
  const expected = new Map<string, { status: number; paid: number; n: number }>();
  for (const r of calls) {
    const part = r.place ? `${r.place}${r.part === "readback" ? ", page read again" : ""}` : r.part;
    const row = expected.get(`${part} ${r.routeId}`) ?? { status: r.status!, paid: 0, n: 0 };
    assert.equal(row.status, r.status);
    expected.set(`${part} ${r.routeId}`, { status: row.status, paid: row.paid + r.paid, n: row.n + 1 });
  }
  assert.equal(rows.length, expected.size);
  for (const { part, route, status, paid } of rows) {
    const row = expected.get(`${part} ${route}`);
    assert.ok(row, `${part} ${route}`);
    assert.equal(Number.parseInt(status!, 10), row.status);
    assert.equal(Number(paid), row.paid);
  }
});

test("W4 the list of other people's work is up to date, and every package has a licence we allow", () => {
  assert.equal(read("THIRD-PARTY.md"), document());
  for (const p of packages()) assert.match(p.license, /^(?:MIT|Apache-2\.0|BSD-[23]-Clause|ISC|MPL-2\.0)$/, p.name);
  assert.match(read("LICENSE"), /^MIT License/);
});
