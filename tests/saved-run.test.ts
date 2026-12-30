import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import type { CallRow } from "../src/facts.ts";
import { createApp, type SavedRun, type StreamLine } from "../src/server.ts";
import { judge } from "../src/verdict.ts";
import { setup } from "./helpers.ts";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const run = JSON.parse(read("runs/saved-run.json")) as SavedRun;
const done = run.lines.at(-1) as Extract<StreamLine, { type: "done" }>;
const calls = done.answer.ran.filter((r) => r.step === "call") as CallRow[];

test("G1 the saved run holds a failure and the switch to another service, and says who caused the failure", () => {
  const switched = calls.filter((r) => r.switchedFrom);
  assert.ok(switched.length > 0);
  for (const row of switched) {
    const failed = calls.find((r) => r.part === row.part && r.place === row.place && r.service === row.switchedFrom)!;
    assert.notEqual(failed.outcome, "ok");
    assert.equal(row.outcome, "ok");
  }
  const caused = new Set(calls.filter((r) => r.caused).map((r) => r.service));
  assert.deepEqual([...caused], run.failureSwitch ? [run.failureSwitch.split(":")[0]] : [], "the file names exactly the service we made fail");
});

test("G1 the saved run is a live run with its date, name, calls and cost", () => {
  assert.match(run.recordedAt, /^20\d\d-\d\d-\d\dT/);
  assert.equal(done.answer.name, run.name);
  assert.ok(calls.every((r) => r.source === "live"), "nothing in it came from saved answers");
  assert.equal(calls.reduce((sum, r) => sum + r.paid, 0), run.paidCalls);
  const { about: _about, verdict, ...answer } = done.answer;
  assert.deepEqual(JSON.parse(JSON.stringify(judge(answer))), verdict, "its verdict is what the present rules give");
});

test("G2 a visitor opens it without any call, and the page says that it is saved and not live", async () => {
  const { checker, sent } = setup();
  const server = createApp({ checker, visitorCredits: 0 });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    assert.equal((await fetch(`${base}/saved-run`)).status, 200);
    assert.deepEqual(await (await fetch(`${base}/saved-run.json`)).json(), run);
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

test("G3 no saved answer is anywhere on the live page: the example only fills in the form", () => {
  const page = read("web/app.ts");
  const uses = page.match(/saved-run\.json/g) ?? [];
  assert.equal(uses.length, 1, "only the saved run's own address reads the file");
  assert.match(page, /if \(location\.pathname === "\/saved-run"\) void showSavedRun\(\);/);
  assert.match(page, /placesInput\.value = EXAMPLE\.places\.join\(", "\);\s*form\.requestSubmit\(\);/);
});
