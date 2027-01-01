/** The limits of render.yaml at their edges: the last call that fits and the first that does not, over HTTP. All names and answers are invented, and nothing is paid. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { MemoryCounts } from "../src/counts.ts";
import { Credits, dayCount, EVENT } from "../src/credits.ts";
import { knownSaid } from "../src/page-lines.ts";
import type { CallError } from "../src/reliability.ts";
import { LIMITS } from "../src/settings.ts";
import { opened, reply, type Sent, isSecond } from "./helpers.ts";
import { invented, USUAL, usual, type WorldOptions } from "./holders.ts";

const open: { close(): void }[] = [];
after(() => open.forEach((w) => w.close()));
const world = async (options: WorldOptions = {}) => {
  const w = await invented({ override: usual(), ...options });
  open.push(w);
  return w;
};
/** The most that a step may cost, and what the six checks and a whole check with its step usually make. */
const [HIGHEST, SIX, USUALLY] = [15, 2, 12];
const NAMES = Object.keys(USUAL);
const [DAY, IN_EVENT] = ["the limited lookups today are used up; they start again at midnight UTC", "the limited lookups in this event are used up"];

/** `day` calls were made today and `event` in all. */
async function used(day: number, event = day) {
  const store = opened(new MemoryCounts());
  const { key, until } = dayCount(Date.now());
  await store.add(key, day, until);
  await store.add(EVENT, event, null);
  return { store, event: () => store.read(EVENT), day: () => store.read(key) };
}
/** The two edges: what was used, said as what is left of the limit. */
const EDGES = [
  ["the day", LIMITS.daily, (left: number) => used(LIMITS.daily - left), DAY],
  ["the event", LIMITS.event, (left: number) => used(5, LIMITS.event - left), IN_EVENT],
] as const;

test("LE1 call 110 of a day and 440 of the event are made, 111 and 441 are not and are not counted", async () => {
  for (const [what, most, leaving, why] of EDGES) {
    const { store, event, day } = await leaving(1);
    const credits = new Credits(store, LIMITS);
    await (await credits.begin()).end("ok");
    const count = what === "the day" ? day : event;
    assert.equal(await count(), most, what);
    await assert.rejects(credits.begin(), (e: CallError) => e.kind === "budget" && e.message === why, what);
    assert.equal(await count(), most, `${what}: the next one is not counted`);
  }
});

test("LE2 a check at the edge: with 2 left a plain name is whole, with 1 left one of its checks rests, with none both rest, and the free ones always answer", async () => {
  await Promise.all(EDGES.flatMap(([what, , leaving, why]) => [2, 1, 0].map(async (left) => {
    const { store } = await leaving(left);
    const w = await world({ store });
    const { answer } = await w.check("name=Zuvaqen");
    const resting = Object.values(answer.checks).flatMap((c) => (c.state === "failed" && c.resting ? [c.why] : []));
    assert.deepEqual(resting, Array(2 - left).fill(why), `${what}, ${left} left`);
    assert.equal(w.paid().length, left);
    for (const id of ["domains", "legal", "encyclopedia", "code"] as const) assert.equal(answer.checks[id].state, "answered", `${what}: ${id}`);
    if (left < 2) assert.equal(answer.verdict.label, null);
  })));
});

test("LE3 the 30 that are kept: searches of websites and comparisons stop there, and plain names go on to the last one", async () => {
  await Promise.all(EDGES.map(async ([what, most, leaving]) => {
    const { store, event, day } = await leaving(LIMITS.plain + SIX + 1);
    const w = await world({ store });
    const count = what === "the day" ? day : event;
    // The last one that a website may have.
    const full = await w.check("name=Zuvaqen&places=shelfzero.example");
    assert.deepEqual([full.answer.places![0]!.state, w.paid().length, await count()], ["answered", SIX + 1, most - LIMITS.plain], what);
    const larger = new Credits(store, LIMITS);
    assert.equal((await larger.left(true)).left, 0);
    const site = await w.check("name=Marl&places=shelfzero.example");
    assert.ok(site.answer.places![0]!.state === "failed" && /comparisons and website searches may use/.test(site.answer.places![0]!.why), what);
    assert.equal(site.answer.checks.web.state, "answered", `${what}: its six checks are whole`);
    const list = await (await fetch(`${w.base}/api/shortlist?names=Tamberly,Calibro`)).json() as { cost: { enough: boolean; why?: string } };
    assert.equal(list.cost.enough, false);
    // Plain names use the rest, call by call, from many visitors.
    for (let i = 0; (await larger.left()).left >= SIX; i++) {
      const { answer } = await w.check(`name=Zuvaq${"abcdefghijklmnopqrst"[i]}`, { from: `203.0.113.${i + 20}` });
      assert.ok(answer.checks.web.state === "answered" && answer.checks.companies.state === "answered", `${what}, plain name ${i}`);
    }
    await Promise.allSettled([larger.begin(), larger.begin()]);
    assert.equal(await count(), most, `${what}: to the last one, and not beyond`);
  }));
});

test("LE4 the step at each edge: it starts when 15 are left beside the 30, not with 14, and never takes one of the 30", async () => {
  await Promise.all(EDGES.map(async ([what, most, leaving]) => {
    const room = LIMITS.plain + SIX + HIGHEST;
    const enough = await leaving(room);
    const yes = await (await world({ store: enough.store })).check("name=Qorvane&step=1");
    assert.equal(yes.next?.starts, true, `${what}: ${yes.next?.why}`);
    assert.ok(yes.step?.sites.state === "answered");
    const count = await (what === "the day" ? enough.day() : enough.event());
    assert.equal(count, most - room + USUALLY, what);
    for (const [left, why] of [
      [room - 1, /^that and one more question about the kind of thing can take up to 15 limited lookups, and only 14 are left for searches of websites$/],
      [LIMITS.plain + SIX + 1, /, and only 1 is left for searches of websites$/],
      [LIMITS.plain + SIX, /^the limited lookups that comparisons and website searches may use .* are used up/],
      [LIMITS.plain, /^the limited lookups that comparisons and website searches may use .* are used up/],
      [SIX, /^the limited lookups that comparisons and website searches may use .* are used up/],
    ] as const) {
      const { store } = await leaving(left);
      const w = await world({ store });
      const { next, step, answer } = await w.check("name=Qorvane&step=1");
      assert.deepEqual([next?.starts, step], [false, undefined], `${what}, ${left} left`);
      assert.match(next!.why!, why, `${what}, ${left} left`);
      assert.equal(w.paid().filter((s) => !isSecond(s)).length, SIX);
      assert.ok(answer.checks.web.state === "answered" && answer.checks.companies.state === "answered", "the six checks are whole");
    }
  }));
});

test("LE5 one visitor with 45: names typed alone at the usual cost of 12 get the step twice, the third gets none, and the page says why", async () => {
  const w = await world();
  for (const [i, name] of NAMES.slice(0, 2).entries()) {
    const { next, step } = await w.check(`name=${name}&step=1`);
    assert.equal(next?.starts, true, `name ${i + 1}: ${next?.why}`);
    assert.ok(step?.sites.state === "answered" && step.places.length === 3);
    assert.equal(w.paid().length, USUALLY * (i + 1), "each costs what is usual");
  }
  const { next, step, answer } = await w.check(`name=${NAMES[2]}&step=1`);
  assert.deepEqual([next?.starts, step], [false, undefined]);
  const why = "that and one more question about the kind of thing can take up to 15 limited lookups, and of your share of today only 9 are left for searches of websites";
  assert.equal(next!.why, why);
  assert.ok(knownSaid(answer.name, next!).map((p) => (typeof p === "string" ? p : p.text)).join("").endsWith(`We did not look at the websites where such things are listed, because ${why}.`));
  assert.ok(Object.values(answer.checks).every((c) => c.state === "answered"), "its six checks are whole");
  assert.equal((await w.check(`name=${NAMES[4]}&step=1`, { from: "203.0.113.2" })).next?.starts, true, "another visitor has a share of their own");

  // With 6 more in the share the third has 15 left behind its six checks, which is just enough. When the first two made one call more, it gets none.
  let more = 1;
  const dearer = usual();
  const extra = await world({ limits: { visitor: LIMITS.visitor + 6 }, override: (s: Sent) => (/ called /.test(s.body?.query ?? "") && more-- > 0 ? reply(500, null) : dearer(s)) });
  for (const name of NAMES.slice(0, 2)) assert.equal((await extra.check(`name=${name}&step=1`)).next?.starts, true);
  assert.equal(extra.paid().length, 2 * USUALLY + 1);
  const third = await extra.check(`name=${NAMES[2]}&step=1`);
  assert.equal(third.next?.starts, false);
  assert.match(third.next!.why!, /of your share of today only 14 are left/);
});

test("LE6 two people behind one address are one visitor: they share the 45, and so do the addresses of one home network", async () => {
  const w = await world();
  const [one, other] = ["2001:db8:1:2::a", "2001:db8:1:2::b"];
  const starts: (boolean | undefined)[] = [];
  for (const [i, name] of NAMES.slice(0, 4).entries()) starts.push((await w.check(`name=${name}&step=1`, { from: i % 2 ? other : one })).next?.starts);
  assert.deepEqual(starts, [true, true, false, false]);

  // Both at the same moment, with plain names, until nothing is left.
  const full = await world();
  const asked = await Promise.all(Array.from({ length: 24 }, (_, i) => full.check(`name=Zuvaq${"abcdefghijklmnopqrstuvwx"[i]}`, { from: i % 2 ? "198.51.100.7" : "::ffff:198.51.100.7" })));
  assert.equal(full.paid().length, LIMITS.visitor);
  assert.ok(asked.some(({ answer }) => /^you have used your share of today's limited lookups/.test((answer.checks.web as { why?: string }).why ?? "")));
});

test("LE7 all visitors together get the step 6 times a day, and the details say how often it is", async () => {
  const w = await world();
  const starts: (boolean | undefined)[] = [];
  for (const [i, name] of NAMES.entries()) starts.push((await w.check(`name=${name}&step=1`, { from: `203.0.113.${i + 1}` })).next?.starts);
  assert.deepEqual(starts, [true, true, true, true, true, true, false, false]);
  /** How many checks of the usual cost begin while the highest cost is still left. */
  const times = (room: number) => Math.floor((room - SIX - HIGHEST) / USUALLY) + 1;
  const [visitor, day, event] = [times(LIMITS.visitor - LIMITS.visitorPlain), times(LIMITS.daily - LIMITS.plain), times(LIMITS.event - LIMITS.plain)];
  assert.deepEqual([visitor, day, event], [2, 6, 33]);
  const details = readFileSync(new URL("../docs/DETAILS.md", import.meta.url), "utf8").replace(/\s+/g, " ");
  assert.ok(details.includes(`usually makes ${USUALLY} paid calls. With the limits below, one visitor then gets the step for ${visitor} new names a day, and all visitors together for ${day} a day and ${event} in the whole event.`));
});
