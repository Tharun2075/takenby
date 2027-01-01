/** The step that follows by itself when the first answers say what kind of thing has the name. All names and answers are invented. */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { FileCounts, MemoryCounts } from "../src/counts.ts";
import type { CallRow } from "../src/facts.ts";
import { Gate, GATE } from "../src/gate.ts";
import type { StreamLine } from "../src/server.ts";
import { CHECK_MS } from "../src/checker.ts";
import { parseName } from "../src/names.ts";
import { type Spender } from "../src/purse.ts";
import { onClock, opened, reply, type Sent, setup, isSecond, lastBeforeSecond } from "./helpers.ts";
import { answerOf, DEFAULTS, HOLDERS, invented, NO_STEP, PAID, pause, type WorldOptions } from "./holders.ts";
import { ownFile } from "./temp.ts";

const open: { close(): void }[] = [];
after(() => open.forEach((w) => w.close()));
async function world(options: WorldOptions = {}) {
  const w = await invented(options);
  open.push(w);
  return w;
}
/** The most for the websites, and with the question about the kind. */
const [HIGHEST, PRICE] = [13, 15];
/** Pays for everything. */
const pays: Spender = { begin: async () => ({ end: async () => {} }), broke: async () => {}, mayTryAgain: async () => true };
const openPurse = { checks: pays, sites: pays };
const types = (lines: StreamLine[]) => lines.map((l) => l.type);
const afterDone = (lines: StreamLine[]) => lines.slice(types(lines).indexOf("done") + 1);
const isOnSites = (s: Sent) => / called /.test(s.body?.query ?? "") || /\.example/.test(JSON.stringify(s.body ?? {}));
/** The one question about the kind of thing: the name in quotes, and the kind. */
/** The free lookups of close names, the last of all. */
const isOnClose = (s: Sent) => (s.route_id.startsWith("vercel") && s.body.domains.every((d: string) => d.endsWith(".com"))) || / OR .* in:name$/.test(String(s.query?.q ?? ""));
const isOnKind = (s: Sent) => /^"[^"]+" (?!company, product or app$)./.test(s.body?.query ?? "") && !s.body?.includeDomains && !s.body?.include_domains;
const today = `takenby:day:${new Date().toISOString().slice(0, 10)}`;

test("ST1 a program, a game and a company: the kind comes with its source and its words, then come the websites and the name on at most 3", async () => {
  for (const [name, kind, source, sites] of [
    ["Velmora", "team chat software", "https://en.wikipedia.org/wiki/Velmora", 3], ["Quillhaven", "board game", "https://en.wikipedia.org/wiki/Quillhaven", 2], ["Sorvanto", "furniture company", "https://en.wikipedia.org/wiki/Sorvanto", 1],
    ["Fennick", "website analytics tool", "https://github.com/fennick/fennick", 2],
  ] as const) {
    const w = await world();
    const { lines, next, step, answer } = await w.check(`name=${name}&step=1`);
    assert.deepEqual([next?.known, next?.starts, next?.why], [{ kind, source, says: HOLDERS[name]!.article ?? HOLDERS[name]!.project!.about }, true, undefined], name);
    assert.equal(answer.verdict.reasons[0]!.source, source, "the headline names the same holder");
    // The old program in the encyclopedia's list stands under the living project, and its kind is told too.
    if (name === "Fennick") assert.deepEqual([next!.also?.kind, answer.verdict.reasons.some((r) => /educational maths software/.test(r.text))], ["educational maths software", true]);
    assert.ok(step?.sites.state === "answered");
    assert.equal(step.sites.sites.length, sites, name);
    assert.deepEqual(step.places.map((p) => p.place), step.sites.sites.map((s) => s.site));
    assert.deepEqual(types(lines).filter((t) => t === "step" || t === "kind"), ["step", "kind"]);
    assert.equal(lastBeforeSecond(lines).type, "kind");
    // All of the step comes after the advice, and the advice waited for none of it.
    assert.ok(!types(lines.slice(0, types(lines).indexOf("done"))).some((t) => t === "sites" || t === "place"), name);
    assert.ok(!answer.ran.some((r) => r.part === "sites" || r.part === "places"));
    assert.ok(!answer.kind && !answer.sites && !answer.places, "nobody said a kind");
    // Nothing of the six checks is asked a second time, nor the page titled with the name and the kind.
    assert.ok(w.sent.slice(w.sent.findIndex(isOnSites)).every((s) => isOnSites(s) || isOnKind(s) || isSecond(s) || isOnClose(s)), name);
    assert.ok(w.paid().filter((s) => !isSecond(s)).length <= 2 + PRICE);
  }
});

test("ST2 the advice changes only by a page of exactly this name on a website found, and then with the finding that changed it", async () => {
  const w = await world();
  const game = await w.check("name=Quillhaven&step=1");
  assert.equal(game.answer.verdict.shown, "Look closer");
  assert.deepEqual([game.step!.changed?.from, game.step!.changed?.to], ["Look closer", "Avoid"]);
  assert.match(game.step!.changed!.by.text, /^boardbarn\.example has a page titled Quillhaven$/);
  for (const name of ["Velmora", "Sorvanto"]) {
    const { step, answer } = await (await world()).check(`name=${name}&step=1`);
    assert.equal(step!.changed, undefined, name);
    assert.deepEqual([step!.verdict.shown, step!.verdict.line], [answer.verdict.shown, answer.verdict.line], name);
  }
});

test("ST3 a plain word, an invented name and every unclear clue: no step, and the same result as without the wish for one, to the letter", async () => {
  for (const name of NO_STEP) {
    const strip = (v: unknown) => JSON.stringify(v).replace(/"(?:ms|searchedAt|waitedMs|ageMs|id)":(?:"[^"]*"|\d+)/g, "");
    const [one, two] = [await world(), await world()];
    const asked = await one.check(`name=${name}&step=1`);
    const plain = await two.check(`name=${name}`);
    assert.equal(asked.next, undefined, `${name}: ${JSON.stringify(asked.next)}`);
    assert.equal(lastBeforeSecond(asked.lines).type, "done");
    assert.equal(strip({ ...asked.answer, ran: [] }), strip({ ...plain.answer, ran: [] }), name);
    assert.equal(one.paid().length, two.paid().length);
    assert.ok(!one.sent.some((s) => / called /.test(s.body?.query ?? "")), name);
  }
});

test("ST4 two strong holders of different kinds: both are told with their sources, and nothing starts", async () => {
  const w = await world();
  const { next, step, lines } = await w.check("name=Orbelin&step=1");
  assert.deepEqual([next?.known.kind, next?.also?.kind, next?.level, next?.starts, next?.why], ["web browser", "video editor", true, false, undefined]);
  assert.ok(next!.known.source && next!.also!.source);
  assert.deepEqual([step, lastBeforeSecond(lines).type], [undefined, "done"]);
  assert.ok(!w.sent.some(isOnSites));
});

test("ST5 only the page's own request for one name has a step: no other caller, no comparison, no kind and no website given", async () => {
  const w = await world({ limits: { visitor: 300, daily: 300 } });
  assert.equal(((await (await fetch(`${w.base}/api/check?name=Velmora&step=1`)).json()) as any).next, undefined, "an agent's JSON");
  for (const query of ["name=Velmora", "name=Velmora&step=1&kind=font", "name=Velmora&step=1&places=fontbarn.example", "name=Velmora&step=0"]) {
    const { next, lines } = await w.check(query);
    assert.deepEqual([next, lastBeforeSecond(lines).type], [undefined, query.includes("kind=") ? "kind" : "done"], query);
  }
  const list = await (await fetch(`${w.base}/api/shortlist?names=Velmora,Quillhaven&step=1`)).text();
  assert.doesNotMatch(list, /"next"|"known"/);
});

test("ST6 a kind for which no website comes up says so, and the advice stands", async () => {
  const w = await world({ override: (s) => (/^board game called /.test(s.body?.query ?? "") ? reply(200, { results: [{ title: "x", url: `https://${s.body.query.split(" ").at(-1)}.example/` }] }) : undefined) });
  const { step } = await w.check("name=Quillhaven&step=1");
  assert.ok(step?.sites.state === "answered");
  assert.deepEqual([step.sites.sites, step.places, step.changed], [[], [], undefined]);
});

// ---- Money -----------------------------------------------------------------

test("ST7 the highest cost is 13 and is never passed, also when every call fails once or for good", async () => {
  const w = await world();
  await w.check("name=Zuvaqen");
  assert.equal(w.checker.mostOnSites({ display: "Velmora", key: "velmora", slug: "velmora" }, "team chat software"), HIGHEST);
  const seen = new Map<string, number>();
  const again = (s: Sent) => { const key = JSON.stringify(s); seen.set(key, (seen.get(key) ?? 0) + 1); return seen.get(key)!; };
  for (const [what, override] of [
    ["fails once", (s: Sent) => (isOnSites(s) && PAID.test(s.route_id) && again(s) === 1 ? reply(500, null) : undefined)],
    ["always fails", (s: Sent) => (isOnSites(s) && PAID.test(s.route_id) ? reply(500, null) : undefined)],
    ["429", (s: Sent) => (isOnSites(s) && PAID.test(s.route_id) ? reply(429, null) : undefined)],
  ] as const) {
    seen.clear();
    // Without the hold for failures, so that only the cost of the step itself ends it.
    const one = await world({ override, gate: { atOnce: 5, balance: 100_000 }, limits: { daily: 1000, event: 1000, visitor: 1000 } });
    const { step, answer } = await one.check("name=Velmora&step=1");
    assert.ok(step, what);
    const asked = one.paid().filter(isOnSites).length;
    assert.ok(asked <= HIGHEST, `${what}: ${asked}`);
    assert.equal(answer.verdict.shown, "Avoid");
    assert.equal(step!.changed, undefined, "a failure changes no advice");
  }
});

test("ST8 the step starts only when its highest cost is left beside the part kept for plain names, for the day, the event and the visitor", async () => {
  const six = 2;
  for (const [what, of] of [["the day", (n: number) => ({ daily: n + DEFAULTS.plain })], ["the event", (n: number) => ({ event: n + DEFAULTS.plain })], ["the visitor", (n: number) => ({ visitor: n + DEFAULTS.visitorPlain })]] as const) {
    const enough = await world({ limits: of(PRICE + six) });
    const yes = await enough.check("name=Velmora&step=1");
    assert.equal(yes.next?.starts, true, `${what}, just enough`);
    const short = await world({ limits: of(PRICE + six - 1) });
    const no = await short.check("name=Velmora&step=1");
    assert.equal(no.next?.starts, false, `${what}, one too few`);
    assert.match(no.next!.why!, new RegExp(`up to 15 limited lookups, and ${what === "the visitor" ? "of your share of today only 14 are" : "only 14 are"} left for searches of websites`), what);
    assert.equal(short.paid().filter((s) => !isSecond(s)).length, six, "the six checks ran, and of the step nothing was paid");
    assert.deepEqual([lastBeforeSecond(no.lines).type, no.step], ["done", undefined]);
    const none = await world({ limits: of(six) });
    const { next } = await none.check("name=Velmora&step=1");
    assert.match(next!.why!, /used up|used your share/, `${what}, nothing left`);
    assert.equal(none.paid().length, six);
  }
});

test("ST9 a limit that is reached during the step ends the step and never touches the part for plain names", async () => {
  // Another visitor uses the rest of the day while the step runs.
  let w: Awaited<ReturnType<typeof world>>;
  let used = false;
  w = await world({ limits: { visitor: 1000 }, override: async (s) => {
    if (!used && / called /.test(s.body?.query ?? "")) {
      used = true;
      for (;;) { const { left } = await w.credits.left(true); if (left === 0) break; await w.credits.spend(true); }
    }
    return undefined;
  } });
  const { step, answer } = await w.check("name=Velmora&step=1");
  assert.ok(step);
  assert.match(JSON.stringify([step.sites, step.places]), /limited lookups that comparisons and website searches may use today are used up/);
  assert.deepEqual([step.changed, answer.verdict.shown], [undefined, "Avoid"]);
  assert.equal((await w.credits.left()).left, DEFAULTS.plain, "all that is kept for plain names is there");
  const { answer: plain } = await w.check("name=Zuvaqen", { from: "203.0.113.9" });
  assert.ok(Object.values(plain.checks).every((c) => c.state === "answered"));
});

test("ST10 failed lookups: with 4 of the 8 that fit left the step does not start, and one that runs never uses the last 4", async () => {
  for (const [failed, starts] of [[3, true], [4, false], [7, false], [8, false]] as const) {
    const store = opened(new MemoryCounts());
    for (let i = 0; i < failed; i++) await new Gate(store, GATE).failed();
    const w = await world({ store, limits: { daily: 1000, event: 1000, visitor: 1000 } });
    const { next } = await w.check("name=Velmora&step=1");
    assert.equal(next?.starts, starts, `${failed} failed: ${next?.why}`);
    if (!starts) assert.match(next!.why!, new RegExp(`^${failed} failures of limited lookups were counted in the last 24 hours \\(an outage counts as one\\), so we (keep the rest for other questions|send no more)`));
  }
  const store = opened(new MemoryCounts());
  const w = await world({ store, limits: { daily: 1000, event: 1000, visitor: 1000 }, override: (s) => (isOnSites(s) && PAID.test(s.route_id) ? reply(500, null) : undefined) });
  const { step } = await w.check("name=Velmora&step=1");
  assert.ok(step?.sites.state === "failed");
  assert.ok(w.paid().filter(isOnSites).length <= 4, "4 failures at most");
  const { answer } = await w.check("name=Zuvaqen", { from: "203.0.113.9" });
  assert.ok(Object.values(answer.checks).every((c) => c.state === "answered"), "the six checks of the next visitor are as good as ever");
});

test("ST11 the step holds 3 of the 5 places at most, so the six checks of others find a free one", async () => {
  let [now, most] = [0, 0];
  const w = await world({ limits: { daily: 1000, event: 1000, visitor: 1000 }, override: async (s) => {
    if (!isOnSites(s) || !PAID.test(s.route_id)) return undefined;
    most = Math.max(most, ++now);
    await pause(150);
    now--;
    return undefined;
  } });
  const steps = ["Velmora", "Sorvanto", "Quillhaven"].map((name, i) => w.check(`name=${name}&step=1`, { from: `203.0.113.${i + 10}` }));
  await pause(120);
  const { answer } = await w.check("name=Zuvaqen", { from: "203.0.113.50" });
  assert.ok(Object.values(answer.checks).every((c) => c.state === "answered"));
  for (const { step } of await Promise.all(steps)) assert.ok(step);
  assert.ok(most >= 2 && most <= 3, `${most} at once`);
});

test("ST12 what is saved costs nothing: the step runs from the saved answers, also when no lookup is left", async () => {
  const w = await world({ limits: { visitor: PRICE + 2 + DEFAULTS.visitorPlain } });
  const first = await w.check("name=Velmora&step=1");
  const paid = w.paid().length;
  const second = await w.check("name=Velmora&step=1");
  assert.equal(w.paid().length, paid, "pressed again, nothing is paid twice");
  assert.deepEqual([second.next?.starts, second.step!.places.map((p) => p.place)], [true, first.step!.places.map((p) => p.place)]);
});

test("ST13 the count tells the truth: what the step made is counted for the day and nothing else", async () => {
  const w = await world();
  await w.check("name=Velmora&step=1");
  assert.equal(DEFAULTS.daily - (await w.credits.left()).left, w.paid().length);
  assert.ok(today);
});

// ---- Who leaves, who waits, two at once, a restart ---------------------------

test("ST14 a visitor who goes on to another kind stops the step: no paid call starts after that, and none is counted that was not made", async () => {
  const w = await world({ override: async (s) => { if (isOnSites(s)) await pause(120); return undefined; } });
  const own = new AbortController();
  const { step } = await w.check("name=Velmora&step=1", { own, each: (line) => { if (line.type === "done") setTimeout(() => own.abort(), 60); } });
  assert.equal(step, undefined);
  await pause(80);
  const paid = w.paid().length;
  const other = await w.check("name=Velmora&kind=font");
  assert.ok(other.answer.sites?.kind === "font" && other.next === undefined);
  assert.ok(!JSON.stringify(other.lines).includes("team chat"), "nothing of the step is in the other result");
  await pause(500);
  const ofStep = w.paid().filter((s) => /team chat|chatlist|teamtools|softbarn/.test(JSON.stringify(s)));
  assert.ok(ofStep.length <= paid - 2, "nothing of the step was sent after the visitor had left");
  assert.equal(DEFAULTS.daily - (await w.credits.left()).left, w.paid().length);
});

test("ST15 a website that cannot be searched is named, the others are searched, and the advice stands", async () => {
  const w = await world({ override: (s) => (/^(tavily|exa)/.test(s.route_id) && /chatlist/.test(JSON.stringify(s.body)) ? reply(500, null) : undefined) });
  const { step } = await w.check("name=Velmora&step=1");
  assert.ok(step?.sites.state === "answered");
  const bad = step.places.find((p) => p.place === "chatlist.example")!;
  assert.equal(bad.state, "failed");
  assert.ok(step.places.some((p) => p.state === "answered"));
  assert.equal(step.changed, undefined);
});

test("ST15 services that never answer, or only after a long time: the step ends within the time of one check and says what is missing", async (t) => {
  for (const [what, ms] of [["silent", 1e9], ["slow", 5000]] as const) {
    const { checker } = setup({ override: (s) => (isOnSites(s) ? pause(ms).then(() => answerOf(s)) : answerOf(s)) });
    const name = parseName("Velmora");
    const plans = checker.plans();
    await checker.warm();
    const { done: { sites, places }, ms: took } = await onClock(t, () => checker.onSites(name, "team chat software", openPurse, plans));
    assert.ok(took <= CHECK_MS + 100, `${what}: ${took} ms`);
    if (what === "silent") assert.equal(sites.state, "failed");
    else assert.ok(sites.state === "answered" && places.length === 3, what);
  }
});

test("ST16 what had to wait comes first: the first answer has no step then, the second has it once, and nothing is paid twice", async () => {
  // All places are taken while the first request runs, so the paid checks get no turn.
  const store = opened(new MemoryCounts());
  const w = await world({ store, checkMs: 6500, limits: { daily: 1000, event: 1000, visitor: 1000 } });
  const gate = new Gate(store, GATE);
  const slots = await Promise.all(Array.from({ length: 5 }, () => gate.enter(0)));
  const first = await w.check("name=Velmora&step=1");
  assert.equal(first.answer.mayFinish, true, JSON.stringify(first.answer.verdict.missing));
  assert.deepEqual([first.next, first.lines.at(-1)!.type], [undefined, "done"]);
  assert.equal(w.paid().length, 0);
  for (const slot of slots) await gate.leave(slot, "ok");
  const second = await w.check("name=Velmora&step=1&finish=1");
  assert.equal(second.next?.starts, true);
  assert.ok(second.step);
  const asked = w.paid().map((s) => JSON.stringify(s));
  assert.equal(new Set(asked).size, asked.length, "no question is paid twice");
});

test("ST17 two visitors with one name at once: both get their step, and the count of the day is that of the calls made", async () => {
  const w = await world({ override: async (s) => { if (isOnSites(s)) await pause(30); return undefined; } });
  const both = await Promise.all(["203.0.113.1", "203.0.113.2"].map((from) => w.check("name=Velmora&step=1", { from })));
  for (const { next, step } of both) assert.ok(next && (step || next.why), JSON.stringify(next));
  assert.ok(both.some(({ step }) => step));
  assert.equal(DEFAULTS.daily - (await w.credits.left()).left, w.paid().length);
  assert.ok((await w.credits.left()).left >= DEFAULTS.plain);
  // One leaves in the middle, and the other one loses nothing by it.
  const again = await world({ limits: { daily: 1000, event: 1000 }, override: async (s) => { if (isOnSites(s)) await pause(60); return undefined; } });
  const own = new AbortController();
  const [, stays] = await Promise.all([
    again.check("name=Velmora&step=1", { own, each: (line) => { if (line.type === "sites") own.abort(); } }),
    again.check("name=Velmora&step=1", { from: "203.0.113.2" }),
  ]);
  assert.ok(stays.step?.sites.state === "answered");
  assert.ok(stays.step.places.every((p) => p.state === "answered"), JSON.stringify(stays.step.places));
});

test("ST18 a restart in the middle of the step: the count goes on where it was, and the limits hold", async () => {
  const file = ownFile("counts.json");
  const before = await world({ store: opened(new FileCounts(file)) });
  await before.check("name=Velmora&step=1", { each: (line) => { if (line.type === "sites") before.close(); } }).catch(() => {});
  await pause(200);
  const made = before.paid().length;
  assert.ok(made > 2);
  const store = new FileCounts(file);
  const w = await world({ store });
  assert.equal(DEFAULTS.daily - (await w.credits.left()).left, made);
  const { next } = await w.check("name=Velmora&step=1");
  // The same visitor has had a good part of the share, so the step may not start again.
  const left = DEFAULTS.visitor - DEFAULTS.visitorPlain - made - 2;
  assert.equal(next?.starts, left >= HIGHEST);
  assert.ok(made + w.paid().length <= DEFAULTS.visitor);
});

test("ST19 every row of the step is in the record, with what it cost", async () => {
  const w = await world();
  const { lines } = await w.check("name=Velmora&step=1");
  const rows = afterDone(lines).flatMap((l) => (l.type === "ran" && l.row.step === "call" && l.row.part !== "register" ? [l.row as CallRow] : []));
  assert.equal(rows.reduce((sum, r) => sum + r.paid, 0), w.paid().filter((s) => isOnSites(s) || isOnKind(s)).length);
  assert.ok(rows.every((r) => ["sites", "places", "readback", "kind"].includes(r.part)));
});

test("ST20 the invented world covers every case that was asked for", () => {
  for (const name of [...NO_STEP, "Velmora", "Quillhaven", "Sorvanto", "Orbelin", "Fennick"]) assert.ok(HOLDERS[name], name);
});
