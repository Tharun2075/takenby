import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import type { CallRow } from "../src/facts.ts";
import { createApp, type SavedRun, type StreamLine } from "../src/server.ts";
import { judge } from "../src/verdict.ts";
import { setup } from "./helpers.ts";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const load = (file: string) => {
  const run = JSON.parse(read(`runs/${file}`)) as SavedRun;
  const done = run.lines.at(-1) as Extract<StreamLine, { type: "done" }>;
  return { run, done, calls: done.answer.ran.filter((r) => r.step === "call") as CallRow[] };
};
const natural = load("saved-run.json");
const caused = load("caused-failure.json");

test("G1 in the saved run nothing was made to fail, two sites answered through their own service, and one refusal was replaced", () => {
  const { run, done, calls } = natural;
  assert.equal(run.failureSwitch, null);
  assert.ok(calls.every((r) => !r.caused));
  const own = done.answer.places!.filter((p) => p.state === "answered" && p.own).map((p) => p.service);
  assert.ok(new Set(own).size >= 2, "different places, different services");
  assert.ok(calls.some((r) => r.part === "places" && r.outcome === "auth" && calls.some((next) => next.place === r.place && next.switchedFrom === r.service && next.outcome === "ok")));
});

test("G1 the caused failure is labelled as caused", () => {
  assert.ok(caused.run.failureSwitch);
  assert.ok(caused.calls.some((r) => r.caused));
});

for (const [file, { run, done, calls }] of Object.entries({ "saved run": natural, "caused failure": caused })) test(`G1 ${file}: each switch follows a failure, and the file says who caused it`, () => {
  const switched = calls.filter((r) => r.switchedFrom);
  assert.ok(switched.length > 0);
  for (const row of switched) {
    const failed = calls.find((r) => r.part === row.part && r.place === row.place && r.service === row.switchedFrom)!;
    assert.notEqual(failed.outcome, "ok");
    assert.equal(row.outcome, "ok");
  }
  const madeToFail = new Set(calls.filter((r) => r.caused).map((r) => r.service));
  assert.deepEqual([...madeToFail], run.failureSwitch ? [run.failureSwitch.split(":")[0]] : [], "the file names exactly the service we made fail");
  // A live run, with its date, name, calls and cost.
  assert.match(run.recordedAt, /^20\d\d-\d\d-\d\dT/);
  assert.equal(done.answer.name, run.name);
  // "shared": the same question was asked once in the run and its answer used twice.
  assert.ok(calls.every((r) => r.source === "live" || (r.source === "shared" && r.paid === 0)), "nothing in it came from saved answers");
  assert.equal(calls.reduce((sum, r) => sum + r.paid, 0), run.paidCalls);
  const { about: _about, verdict, ...answer } = done.answer;
  const now = judge(answer);
  // The words may be put better later; the verdict and what it rests on may not change.
  const core = (v: typeof now) => [v.label, v.restsOn, new Set(v.reasons.map((r) => r.source))];
  assert.deepEqual(core(now), core(verdict), "its verdict is what the present rules give");
});

test("G2 a visitor opens it without any call, and the page says that it is saved and not live", async () => {
  const { checker, sent } = setup();
  const server = createApp({ checker, visitorCredits: 0 });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    for (const [path, { run }] of [["/saved-run", natural], ["/caused-failure", caused]] as const) {
      assert.equal((await fetch(base + path)).status, 200);
      const served = await (await fetch(`${base}${path}.json`)).json() as SavedRun;
      const { lines, ...head } = served;
      assert.deepEqual([head, lines.slice(0, -1)], [{ ...run, lines: undefined }, run.lines.slice(0, -1)].map((x) => JSON.parse(JSON.stringify(x))));
      const last = (r: SavedRun) => (r.lines.at(-1) as Extract<StreamLine, { type: "done" }>).answer;
      assert.deepEqual([last(served).ran, last(served).checks, last(served).verdict], [last(run).ran, last(run).checks, JSON.parse(JSON.stringify(judge(last(run))))], "what was recorded, with the verdict in today's words");
    }
    assert.equal(sent.length, 0);
  } finally {
    server.close();
    server.closeAllConnections();
  }
  const page = read("web/app.ts");
  assert.match(page, /"Saved run, not live\."/);
  assert.match(page, /fail on purpose/);
  assert.match(read("web/app.css"), /\.saved \{ position: sticky; top: 0;/, "always in view");
});

test("G3 a saved answer is never shown as a live one: the example only fills in the form", () => {
  const page = read("web/app.ts");
  assert.match(page, /if \(\["\/saved-run", "\/caused-failure"\]\.includes\(location\.pathname\)\) void showSavedRun\(\);/);
  assert.equal(page.match(/showSavedRun\(/g)?.length, 2, "only their own addresses show the saved runs");
  assert.match(page, /placesInput\.value = EXAMPLE\.places\.join\(", "\);\s*form\.requestSubmit\(\);/);
});
