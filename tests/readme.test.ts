import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { document, packages } from "../scripts/list-licences.ts";
import type { CallRow } from "../src/facts.ts";
import { NEED_IDS } from "../src/needs.ts";
import type { SavedRun, StreamLine } from "../src/server.ts";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const readme = read("README.md");
const run = JSON.parse(read("runs/saved-run.json")) as SavedRun;
const { answer } = run.lines.at(-1) as Extract<StreamLine, { type: "done" }>;
const calls = answer.ran.filter((r) => r.step === "call") as CallRow[];

/** What must stand at each line that README.md names. scripts/update-readme-lines.ts moves the numbers. */
const LINES = JSON.parse(read("docs/readme-lines.json")) as Record<string, string>;

test("W1 every line of code that the README names holds what it says", () => {
  assert.equal(NEED_IDS.length, 11);
  assert.match(readme, /There are eleven needs/);
  const named = [...readme.matchAll(/\[(src\/[a-z-]+\.ts):(\d+)\]\((src\/[a-z-]+\.ts)#L(\d+)\)/g)];
  for (const [, file, line, linked, anchor] of named) assert.equal(`${linked}:${anchor}`, `${file}:${line}`);
  assert.deepEqual([...new Set(named.map(([, file, line]) => `${file}:${line}`))].sort(), Object.keys(LINES).sort());
  for (const [at, text] of Object.entries(LINES)) {
    const [file, line] = at.split(":") as [string, string];
    assert.ok(read(file).split("\n")[Number(line) - 1]!.includes(text), `${at} should hold: ${text}`);
  }
});

test("W2 the three numbers in the README are in the saved test output", (t) => {
  const failed = calls.filter((r) => r.outcome !== "ok");
  const replaced = failed.filter((f) => calls.some((r) => r.part === f.part && r.place === f.place && r.switchedFrom === f.service && r.outcome === "ok"));
  t.diagnostic(`saved run: ${replaced.length} of ${failed.length} failed searches were answered by another service`);
  t.diagnostic(`saved run: ${run.paidCalls} paid calls`);
  const output = read("docs/test-output.txt");
  const tests = /^# tests (\d+)$/m.exec(output)?.[1];
  assert.ok(readme.includes(`**${tests}** automatic tests`), `the saved output has ${tests} tests`);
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
  const written = files.flatMap((file) => [...read(`tests/${file}`).matchAll(/^(?:.*[){] ?)?test\((["'`])((?:\\.|(?!\1).)+)\1,/gm)].map(([, quote, name]) => {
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

test("W3 what the README tells about the saved run is what the file holds", () => {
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
