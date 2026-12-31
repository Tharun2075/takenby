/**
 * scripts/release-failed.ts: a person takes refused calls out of the count of failures. With the file and with a stand-in
 * for the outside store. All names and numbers are invented, and nothing is paid.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { openCount } from "../scripts/open-count.ts";
import { list, NotReleased, release, type Release } from "../scripts/release-failed.ts";
import { type CountStore, FileCounts } from "../src/counts.ts";
import { Credits } from "../src/credits.ts";
import { failedIn, GATE, HOUR } from "../src/gate.ts";
import { createApp } from "../src/server.ts";
import { LIMITS } from "../src/settings.ts";
import { VisitorLimit } from "../src/visitors.ts";
import { setup } from "./helpers.ts";
import { standIn } from "./stand-in.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const open: { close(): void }[] = [];
after(() => open.forEach((s) => s.close()));

/** Each store, all that stands in it, and how a process that starts anew opens it. */
const STORES: [string, () => Promise<{ connect: () => Promise<CountStore>; all: () => Record<string, unknown> }>][] = [
  ["file", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "takenby-")), "credits.json");
    return { connect: async () => new FileCounts(file), all: () => JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown> };
  }],
  ["outside store", async () => {
    const store = await standIn();
    return { connect: store.connect, all: () => Object.fromEntries(store.kept) };
  }],
];
const process_ = (store: CountStore) => new Credits(store, LIMITS, undefined, GATE);
const hourNow = () => Math.floor(Date.now() / HOUR);
const nameOf = (hour: number) => new Date(hour * HOUR).toISOString().slice(0, 13);
const paidCounts = (all: Record<string, unknown>) => Object.fromEntries(Object.entries(all).filter(([key]) => /^takenby:(?:event|day|open|visitor)/.test(key)));

/** Two calls went through and 8 were refused. */
async function closed(connect: () => Promise<CountStore>) {
  const store = await connect();
  await openCount(store, 20, 12);
  await new VisitorLimit(LIMITS.visitor, store, "secret").add("203.0.113.7", 10);
  const credits = process_(store);
  for (let i = 0; i < 10; i++) await (await credits.begin()).end(i < 2 ? "ok" : "refused");
  // The hour may have changed on the way, and then they stand under two.
  const hours = [hourNow() - 1, hourNow()];
  const failed = await Promise.all(hours.map(async (hour) => (await store.read(failedIn(hour).key)) ?? 0));
  if (failed[0] !== 0) await store.replace(hours.map((hour, i) => ({ ...failedIn(hour), from: failed[i] || undefined, to: i * 8 })));
  return { store, credits, given: { hour: nameOf(hours[1]!), failed: 8, who: "Jürg", why: "the key had expired", balanceBefore: 180, balanceNow: 179, wentThrough: 2 } satisfies Release };
}

for (const [kind, make] of STORES) test(`RL1 ${kind}: 8 refusals close paid calls, the release opens them for a running server at its next check, and no paid count changes`, async () => {
  const { connect, all } = await make();
  const { credits, given } = await closed(connect);
  const { checker } = setup({ credits });
  const server = createApp({ checker, credits, counts: await connect(), visitorCredits: 1000 });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  open.push(server);
  const health = async () => ((await (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/healthz`)).json()) as { paidLookups: string }).paidLookups;
  assert.match(await health(), /^resting: 8 limited lookups failed/);
  await assert.rejects(credits.begin(), /refused us/);
  const before = paidCounts(all());
  assert.equal(Object.keys(before).length, 4, "the mark, the event, the day and a visitor");

  const record = await release(await connect(), given);
  assert.equal(await health(), "open");
  assert.deepEqual(paidCounts(all()), before);
  assert.deepEqual({ ...given, at: record.at }, record);
  assert.ok(Math.abs(Date.parse(record.at) - Date.now()) < 60_000);
  await (await credits.begin()).end("ok");
});

for (const [kind, make] of STORES) test(`RL2 ${kind}: a restart before, in between and after changes nothing, and the record stays`, async () => {
  const { connect, all } = await make();
  const { given } = await closed(connect);
  assert.match((await process_(await connect()).resting())!.why, /^8 limited lookups failed/);
  const counts = paidCounts(all());
  await release(await connect(), { ...given, failed: 3 });
  assert.equal((await process_(await connect()).resting()), null, "5 stand, so two more fit");
  assert.ok((await list(await connect())).some((line) => line.includes(`${given.hour}  5 failed`)));
  await release(await connect(), { ...given, failed: 5, why: "the same, the rest" });
  const again = await connect();
  assert.equal(await process_(again).resting(), null);
  assert.deepEqual(paidCounts(all()), counts);
  const lines = await list(again);
  assert.equal(lines[0], "No failed call of the last 24 hours stands in the store.");
  assert.equal(lines.length, 4);
  assert.match(lines[2]!, /: Jürg released 3 failed calls of \S+ \(UTC\), because: the key had expired\. The balance was 180 before and 179 then, with 2 paid calls gone through in between\.$/);
  assert.match(lines[3]!, /released 5 failed calls .* because: the same, the rest\./);
});

for (const [kind, make] of STORES) test(`RL3 ${kind}: it refuses without all it needs, when more are named than stand there, and when the balance fell too far; then nothing changes`, async () => {
  const { connect, all } = await make();
  const { store, given } = await closed(connect);
  const before = JSON.stringify(all());
  for (const [over, why] of [
    [{ failed: 9 }, /Only 8 failed calls stand at .*, and you named 9/], [{ failed: 0 }, /1 or more/], [{ failed: 1.5 }, /whole number/], [{ failed: -1 }, /whole number/],
    [{ hour: nameOf(hourNow() - 3) }, /No failed call stands/], [{ hour: nameOf(hourNow() - 30) }, /No failed call stands/], [{ hour: "yesterday" }, /as the list has it/], [{ hour: "2026-13-45T05" }, /as the list has it/],
    [{ who: " " }, /Say --who/], [{ why: "" }, /Say --why/], [{ why: "two\nlines" }, /one line/], [{ why: "x".repeat(300) }, /200 letters/],
    [{ balanceBefore: NaN }, /whole numbers/], [{ balanceNow: -1 }, /whole numbers/], [{ wentThrough: 0.5 }, /whole numbers/], [{ balanceNow: 181 }, /credits were added/],
    [{ balanceNow: 178 }, /fell by 2, and 2 paid calls cost 1 at most\. A failed call that is held takes about 25 credits/], [{ balanceNow: 155, wentThrough: 2 }, /fell by 25/], [{ wentThrough: 0 }, /fell by 1, and 0 paid calls cost 0/],
  ] as [Partial<Release>, RegExp][]) await assert.rejects(release(store, { ...given, ...over }), (e: Error) => e instanceof NotReleased && why.test(e.message), JSON.stringify(over));
  assert.equal(JSON.stringify(all()), before);
  await release(store, { ...given, wentThrough: 1 }); // half a credit may show as a whole one
});

for (const [kind, make] of STORES) test(`RL4 ${kind}: a call that fails at the same moment stays counted, and of two people at the same moment one is told to look again`, async () => {
  const { connect } = await make();
  const { given, credits } = await closed(connect);
  const store = await connect();
  const { key } = failedIn(Date.parse(`${given.hour}:00Z`) / HOUR);
  /** Lets something happen between reading and writing, once. */
  const between = (happens: () => Promise<unknown>): CountStore => {
    let done = false;
    const passing = Object.create(store) as CountStore;
    for (const step of ["add", "read", "claim", "release", "text"] as const) Object.assign(passing, { [step]: (store[step] as (...a: unknown[]) => unknown).bind(store) });
    return Object.assign(passing, { replace: async (changes: Parameters<CountStore["replace"]>[0]) => {
      if (!done) { done = true; await happens(); }
      return store.replace(changes);
    } });
  };
  await release(between(() => store.add(key, 1, null)), { ...given, failed: 2 });
  assert.equal(await store.read(key), 7, "8 and the new one, less 2");
  await assert.rejects(release(between(async () => release(await connect(), { ...given, failed: 3 })), { ...given, failed: 3 }), /Somebody else released failed calls at this same moment/);
  assert.equal(await store.read(key), 4, "only one of the two was done");
  const all = await Promise.allSettled([release(await connect(), { ...given, failed: 4 }), release(await connect(), { ...given, failed: 4 })]);
  assert.deepEqual(all.map(({ status }) => status).sort(), ["fulfilled", "rejected"]);
  assert.equal(await store.read(key), 0);
  assert.equal(await credits.resting(), null);
  assert.equal((await list(store)).filter((line) => / released /.test(line)).length, 3, "one record for each");
});

/** The command itself, in a copy, because its file stands beside the code. */
async function command() {
  const folder = mkdtempSync(join(tmpdir(), "takenby-release-"));
  for (const part of ["src", "scripts", "package.json"]) cpSync(join(root, part), join(folder, part), { recursive: true });
  symlinkSync(join(root, "node_modules"), join(folder, "node_modules"));
  const run = (args: string[], env: Record<string, string> = {}, typed = "") => new Promise<{ code: number | null; said: string }>((resolve) => {
    const child = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", join(folder, "scripts/release-failed.ts"), ...args], { env: { PATH: process.env.PATH, ...env } });
    let said = "";
    for (const stream of [child.stdout, child.stderr]) stream.setEncoding("utf8").on("data", (chunk) => { said += chunk; });
    child.on("close", (code) => resolve({ code, said }));
    child.stdin.end(typed);
  });
  return { folder, run, remove: () => rmSync(folder, { recursive: true, force: true }) };
}
const argsOf = (r: Release) => ["--hour", r.hour, "--failed", String(r.failed), "--who", r.who, "--why", r.why, "--balance-before", String(r.balanceBefore), "--balance-now", String(r.balanceNow), "--went-through", String(r.wentThrough)];

test("RL5 the command lists by hour without arguments, releases with all of them, prints the record, and refuses with exit 1 when one is missing", async () => {
  const { folder, run, remove } = await command();
  try {
    const file = join(folder, ".cache/credits.json");
    const empty = await run([]);
    assert.deepEqual([empty.code, empty.said], [0, "No failed call of the last 24 hours stands in the store.\n"]);
    const { given } = await closed(async () => new FileCounts(file));
    const listed = await run([]);
    assert.equal(listed.code, 0, listed.said);
    assert.match(listed.said, new RegExp(`^Failed calls of the last 24 hours, by hour \\(UTC\\):\\n  ${given.hour}  8 failed, forgotten by itself at \\S+:00\\nTogether 8\\. Paid calls rest at 8\\.\\n$`));
    const args = argsOf(given);
    for (let i = 0; i < args.length; i += 2) {
      const { code, said } = await run([...args.slice(0, i), ...args.slice(i + 2)]);
      assert.equal(code, 1, args[i]);
      assert.match(said, /^Without arguments this lists the failed calls\. To release some, give all of --hour/, args[i]);
    }
    for (const odd of [["--used", "3"], ["--failed", "many", ...args.slice(0, 2), ...args.slice(4)]]) assert.equal((await run(odd)).code, 1, odd[0]);
    assert.equal((await new FileCounts(file).read(failedIn(Date.parse(`${given.hour}:00Z`) / HOUR).key)), 8, "none of these released anything");
    const { code, said } = await run(args);
    assert.equal(code, 0, said);
    assert.match(said, /: Jürg released 8 failed calls of \S+ \(UTC\), because: the key had expired\. The balance was 180 before and 179 then, with 2 paid calls gone through in between\.\nThis stands in the store now\. A running server sees it at its next check\.\nNo failed call/);
    assert.match((await run([])).said, /Released before:\n  .*Jürg released 8/);
  } finally { remove(); }
});

test("RL6 with the outside store the address is typed where nobody sees it and never printed, and a store that is away is told", async () => {
  const store = await standIn();
  const { given } = await closed(store.connect);
  const { run, remove } = await command();
  try {
    const { code, said } = await run([...argsOf(given), "--store"], {}, `${store.address}\n`);
    assert.equal(code, 0, said);
    assert.match(said, /Jürg released 8 failed calls/);
    assert.ok(!said.includes(store.address));
    const away = await run([], { COUNT_STORE_URL: "redis://user:hidden@127.0.0.1:9" });
    assert.equal(away.code, 1);
    assert.match(away.said, /does not answer/);
    assert.doesNotMatch(away.said, /hidden/);
    assert.match((await run([], { NODE_ENV: "production" })).said, /COUNT_STORE_URL is not set/);
  } finally { remove(); }
});

test("RL7 the app never runs it, and nobody reaches it from the web", async () => {
  for (const part of ["src", "web"]) for (const name of readdirSync(join(root, part), { recursive: true, encoding: "utf8" })) {
    if (/\.(?:ts|html|css|js)$/.test(name)) assert.doesNotMatch(readFileSync(join(root, part, name), "utf8"), /release-failed|takenby:released|from "[^"]*scripts\//, name);
  }
  const { credits } = await closed((await STORES[0]![1]()).connect);
  const server = createApp({ checker: setup({ credits }).checker, credits, visitorCredits: 1000 });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  open.push(server);
  for (const path of ["/scripts/release-failed.ts", "/release-failed", "/api/release-failed", "/src/../scripts/release-failed.ts"]) {
    for (const method of ["GET", "POST"]) assert.ok((await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { method })).status >= 404, `${method} ${path}`);
  }
});
