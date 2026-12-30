import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { document, packages } from "../scripts/list-licences.ts";
import type { CallRow } from "../src/facts.ts";
import { NEED_IDS, NEEDS } from "../src/needs.ts";
import type { SavedRun, StreamLine } from "../src/server.ts";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const readme = read("README.md");
const run = JSON.parse(read("runs/saved-run.json")) as SavedRun;
const { answer } = run.lines.at(-1) as Extract<StreamLine, { type: "done" }>;
const calls = answer.ran.filter((r) => r.step === "call") as CallRow[];

/** What must stand at each line that README.md names. */
const LINES: Record<string, string> = {
  "src/needs.ts:43": "export const NEEDS",
  "src/planner.ts:63": "produck.search(w,",
  "src/planner.ts:70": "produck.getRoute(routeId)",
  "src/planner.ts:89": "provider: service",
  "src/planner.ts:139": "facts.services.flatMap",
  "src/planner.ts:188": "routes: pinned",
  "src/checker.ts:78": "await Promise.all([",
  "src/checker.ts:82": "this.#variants(",
  "src/checker.ts:91": "this.#meanings(",
  "src/checker.ts:100": "this.#repo(",
  "src/checker.ts:127": "this.#planner.plan(id)",
  "src/checker.ts:155": "this.#readBack(",
  "src/checker.ts:263": "for (const route of plan.routes)",
  "src/place-rule.ts:14": "export function countsForVerdict",
  "src/mcp.ts:63": "Authorization",
  "src/router.ts:45": "errorFromStatus(status, \"outer\")",
  "src/router.ts:79": "spend()",
  "src/router.ts:100": "status >= 400",
  "src/router.ts:104": "rate limit",
  "src/reliability.ts:51": "get retryable()",
  "src/reliability.ts:74": "status === 401",
  "src/reliability.ts:91": "retries: 1",
  "src/reliability.ts:141": "wait > policy.maxWaitMs",
};

test("W1 every line of code that the README names holds what it says", () => {
  const services = new Set(Object.values(NEEDS).flatMap((need) => need.readers.map((r) => r.service)));
  assert.equal(services.size, 8);
  assert.equal(NEED_IDS.length, 10);
  assert.match(readme, /There are ten needs[^]*We can read eight services/);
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
  // This test itself fails until its own output is saved: save the output twice after a change.
  const others = [...output.matchAll(/^not ok \d+ - (.+)$/gm)].filter(([, name]) => !name!.startsWith("W2 "));
  assert.deepEqual(others, []);
  assert.ok(output.includes(`# saved run: ${replaced.length} of ${failed.length} failed`) && readme.includes(`**${replaced.length} of ${failed.length}** failed searches`));
  assert.ok(output.includes(`# saved run: ${run.paidCalls} paid calls`) && readme.includes(`**${run.paidCalls}** paid calls`));
});

test("W3 what the README tells about the saved run is what the file holds", () => {
  assert.ok(readme.includes(run.name) && run.places.every((p) => readme.includes(p)));
  assert.ok(readme.includes(`${run.recordedAt.slice(0, 10)} at ${run.recordedAt.slice(11, 16)} UTC`));
  assert.ok(readme.replaceAll("\n", " ").includes(`Verdict: ${answer.verdict.line}.`));
  assert.ok(readme.includes(`FAIL=${run.failureSwitch}`));
  const table = readme.split("### One saved real run")[1]!.split("## Run it")[0]!;
  const rows = [...table.matchAll(/^\| ([^|]+) \| `([^`]+)` \| ([^|]+) \| (\d+) \|$/gm)].map(([, part, route, status, paid]) => ({ part, route, status, paid }));
  const expected = new Map<string, { status: number; paid: number; n: number }>();
  for (const r of calls) {
    const part = ["web", "code", "places"].includes(r.part) ? "web, code and both websites" : r.part;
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
