import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import type { CallRow } from "../src/facts.ts";
import { createApp, type SavedRecords, type SavedRun, type StreamLine } from "../src/server.ts";
import { howFound } from "../src/place-said.ts";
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
      // How old a kept search was is worked out from the record, and how a website's service was chosen is said in today's words.
      // What was said early is in today's words too, see TW4.
      const recorded = (x: unknown) => JSON.parse(JSON.stringify(x, (key, value) => (["ageMs", "inCheck", "how"].includes(key) || value?.type === "early" ? undefined : value)));
      assert.deepEqual(recorded([head, lines.slice(0, -1)]), recorded([{ ...run, lines: undefined }, run.lines.slice(0, -1)]));
      for (const place of (lines.at(-1) as Extract<StreamLine, { type: "done" }>).answer.places ?? []) assert.equal(place.how, howFound(place.place, (run.lines.at(-1) as Extract<StreamLine, { type: "done" }>).answer.ran));
      const last = (r: SavedRun) => (r.lines.at(-1) as Extract<StreamLine, { type: "done" }>).answer;
      assert.deepEqual([recorded(last(served).ran), last(served).checks, last(served).verdict], [last(run).ran, last(run).checks, JSON.parse(JSON.stringify(judge(last(run))))], "what was recorded, with the verdict in today's words");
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
  assert.match(page, /const SAVED_RUNS = \["\/saved-run", "\/caused-failure", "\/saved-one-kind", "\/saved-other-kind"\];[^]*if \(beganAtRun\) void showSavedRun\(location\.pathname\);/);
  assert.equal(page.match(/showSavedRun\(/g)?.length, 3, "only their own addresses and a press on a link to one show the saved runs");
  assert.match(page, /input\.value = example\.name;\s*kindInput\.value = example\.kind;\s*placesInput\.value = "";\s*form\.requestSubmit\(\);/);
});

const kinds = [load("one-kind.json"), load("other-kind.json")];
test("I10 one name was checked as two kinds, and the words led to other sites and to another verdict", () => {
  const [one, other] = kinds.map(({ run, done }) => ({ run, answer: done.answer, sites: done.answer.sites! }));
  assert.equal(one!.run.name, other!.run.name);
  assert.notEqual(one!.run.kind, other!.run.kind);
  assert.ok(one!.sites.state === "answered" && other!.sites.state === "answered");
  const of = (s: typeof one) => (s!.sites.state === "answered" ? s!.sites.sites.map((x) => x.site) : []);
  assert.ok(of(one).length > 0 && of(other).length > 0 && !of(one).some((site) => of(other).includes(site)));
  assert.notEqual(judge(one!.answer).label, judge(other!.answer).label);
  for (const { run, done, calls } of kinds) {
    assert.equal(run.failureSwitch, null);
    assert.ok(calls.every((r) => !r.caused));
    assert.equal(calls.reduce((sum, r) => sum + r.paid, 0), run.paidCalls);
    assert.equal(calls.filter((r) => r.part === "sites" && r.source === "live").length, 3, "three real example searches");
    assert.ok(done.answer.places!.every((p) => p.kind === run.kind));
    assert.deepEqual(judge(done.answer, { saved: true }).line, done.answer.verdict.line);
  }
});

test("F1 the first screen shows a finished saved result: its finding big, how its site was found, and the form beside it", async () => {
  const server = createApp({ checker: setup().checker, visitorCredits: 0 });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const saved = await (await fetch(`${base}/saved.json`)).json() as SavedRecords;
    assert.deepEqual(saved.kinds.map((k) => [k.path, k.name, k.kind]), [["/saved-one-kind", kinds[0]!.run.name, kinds[0]!.run.kind], ["/saved-other-kind", kinds[1]!.run.name, kinds[1]!.run.kind]]);
    const [first] = saved.kinds;
    assert.ok(first!.by, "the finding is on a site that came from the words");
    assert.ok(judge(kinds[0]!.done.answer, { saved: true }).reasons.some((r) => r.level === "strong" && `${r.text}.` === first!.by!.text && r.source === first!.by!.url));
    assert.ok(first!.by.text.startsWith(first!.by.site) &&first!.by.words.length === 3 && first!.by.times >= 2);
    assert.deepEqual([first!.advice, first!.reason], [judge(kinds[0]!.done.answer, { saved: true }).advice, judge(kinds[0]!.done.answer, { saved: true }).reason], "read from the record");
    const start = await (await fetch(`${base}/`)).text();
    assert.match(start, /<div class="first">\s*<form id="form"[\s\S]*?<\/form>\s*<section id="hero"[\s\S]*?<strong>Saved result, not live<\/strong>, \d+ \w+ 20\d\d<\/p>/);
    for (const { path, sites, recordedAt } of saved.kinds) {
      assert.ok(sites.length > 0 && /^20\d\d-/.test(recordedAt));
      assert.equal((await fetch(base + path)).status, 200);
      assert.equal(((await (await fetch(`${base}${path}.json`)).json()) as SavedRun).kind, saved.kinds.find((k) => k.path === path)!.kind);
    }
  } finally {
    server.close();
    server.closeAllConnections();
  }
  const [html, script, styles] = ["web/index.html", "web/app.ts", "web/app.css"].map(read) as [string, string, string];
  for (const typed of [kinds[0]!.run.name, kinds[0]!.run.kind!, ...kinds.flatMap(({ done }) => (done.answer.sites?.state === "answered" ? done.answer.sites.sites.map((s) => s.site) : []))]) {
    assert.ok(!`${html}${script}`.toLowerCase().includes(typed.toLowerCase()), `${typed} comes from the record`);
  }
  // The other one is no effect: it only shows a line after 8 seconds, in one step (tests/not-loaded.test.ts).
  assert.deepEqual([...styles.matchAll(/@keyframes ([\w-]+)/g)].map(([, name]) => name).sort(), ["arrive", "not-loaded"], "one effect at most");
  assert.deepEqual(styles.match(/animation: not-loaded [^;}]+/g), ["animation: not-loaded 1ms step-start 8s forwards"]);
  assert.match(styles, /prefers-reduced-motion: reduce\) \{ \.hero \.verdict \{ animation: none/);
});

test("F2 the large line holds only the advice and its reason, times carry their zone, and what helps nobody is gone", () => {
  const [html, script] = ["web/index.html", "web/app.ts"].map(read) as [string, string];
  assert.match(html, /<p id="verdict" class="verdict" role="status"><\/p>\s*<ul id="lines"/);
  assert.match(script, /setHeading\("verdict", \.\.\.lineNodes\(shown, line, state\)\)/);
  assert.equal(script.match(/toLocale(?:Time)?String\("en-GB"[^)]*(?:hour)[^)]*\)/g)?.every((call) => /timeZoneName: "short"/.test(call)), true);
  assert.doesNotMatch(script, /`Checked: |Registered firms|active registered/);
  for (const { done } of [...kinds, natural, caused]) {
    const { verdict } = done.answer;
    assert.ok(verdict.line === `${verdict.advice}. ${verdict.reason}` && !/checks answered|No page with/.test(verdict.line), verdict.line);
    assert.doesNotMatch(JSON.stringify(verdict), /too few for|main entry|registered firm/);
  }
});
