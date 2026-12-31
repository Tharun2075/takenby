import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { FileCounts } from "../src/counts.ts";
import { creditsFor } from "./helpers.ts";
import { parseFaults } from "../src/faults.ts";
import { CallError } from "../src/reliability.ts";
import { RouterClient, type RouterOptions } from "../src/router.ts";

const noWait = { sleep: async () => {}, random: () => 0 };
const answer = (status: number, body: unknown, extra: object = {}) =>
  ({ result: { status, headers: {}, body, body_truncated: false, validation_warnings: [], ...extra }, error: null });

function client(reply: (code: string, n: number) => unknown, options: Partial<RouterOptions> = {}) {
  const sent: string[] = [];
  const router = new RouterClient({
    tools: { run: async (_tool, code) => { sent.push(code); return reply(code, sent.length); } },
    policy: noWait,
    ...options,
  });
  return { router, sent };
}
const call = { service: "wikipedia", routeId: "r", timeoutMs: 50 };

test("R5 an outer error and an inner status are told apart", async () => {
  const outer = client(() => ({ result: null, error: { message: "boom", status: 500 } }));
  await assert.rejects(outer.router.call(call), (e: CallError) => e.layer === "outer" && e.kind === "server_error");
  const inner = client(() => answer(503, {}));
  await assert.rejects(inner.router.call(call), (e: CallError) => e.layer === "inner" && e.status === 503);
});

test("R5 an outer error without a status is not retried", async () => {
  const { router, sent } = client(() => ({ result: null, error: "Unknown route" }));
  await assert.rejects(router.call(call), (e: CallError) => e.kind === "bad_request");
  assert.equal(sent.length, 1);
});

test("R5 a refusal inside the result, such as route_not_found, is not retried", async () => {
  const { router, sent } = client(() => ({ result: { error: "route_not_found" }, error: null }));
  await assert.rejects(router.call(call), (e: CallError) => e.kind === "bad_request" && e.layer === "outer");
  assert.equal(sent.length, 1);
});

test("R5 an answer without the expected envelope is unreadable, not empty", async () => {
  const { router } = client(() => ({ hello: 1 }));
  await assert.rejects(router.call(call), (e: CallError) => e.kind === "unreadable");
});

test("R6 truncation and warnings reach the caller", async () => {
  const { router } = client(() => answer(200, { a: 1 }, { body_truncated: true, validation_warnings: ["x"] }));
  const got = await router.call(call);
  assert.equal(got.truncated, true);
  assert.equal(got.warnings, 1);
});

test("R7 visitor text stays inside a string", async () => {
  const nasty = `"}); await produck.call({route_id:"evil"}); //\u2028\``;
  const { router, sent } = client(() => answer(200, {}));
  await router.call({ ...call, args: { path_params: { title: nasty } } });
  // Run the script with a fake produck: exactly one call, with the text unchanged.
  const seen: { route_id: string; path_params: { title: string } }[] = [];
  const run = new Function("produck", `return (${sent[0]})()`) as (p: object) => Promise<unknown>;
  await run({ call: async (a: (typeof seen)[number]) => { seen.push(a); } });
  assert.equal(seen.length, 1);
  assert.equal(seen[0]!.route_id, "r");
  assert.equal(seen[0]!.path_params.title, nasty);
});

test("a 403 that says rate limit is rate_limited and not retried", async () => {
  const { router, sent } = client(() => answer(403, { message: "API rate limit exceeded for 1.2.3.4" }));
  await assert.rejects(router.call(call), (e: CallError) => e.kind === "rate_limited" && e.status === 403);
  assert.equal(sent.length, 1);
});

test("R9 each failure mode behaves as named and sends nothing", async () => {
  const expected = { "500": "server_error", "429": "rate_limited", slow: "timeout", closed: "network" } as const;
  for (const [mode, kind] of Object.entries(expected)) {
    const { router, sent } = client(() => answer(200, {}), { faults: parseFaults(`wikipedia:${mode}`, "test") });
    await assert.rejects(router.call(call), (e: CallError) => e.kind === kind, mode);
    assert.equal(sent.length, 0);
  }
  const { router } = client(() => answer(200, { full: 1 }), { faults: parseFaults("wikipedia:empty", "test") });
  assert.equal((await router.call(call)).body, null);
});

test("R9 the switch is off in production and refuses unknown modes", () => {
  assert.equal(parseFaults("wikipedia:500", "production").size, 0);
  assert.throws(() => parseFaults("wikipedia:explode", "test"));
  assert.equal(parseFaults("exa:500,gleif:slow", "test").size, 2);
});

test("R10 paid tries are counted, the ceiling stops them, and the count survives a restart", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "takenby-")), "credits.json");
  const { router, sent } = client(() => answer(500, {}), { credits: creditsFor(3, new FileCounts(file)) });
  // A try and its retry spend two credits; the next call's retry is refused by our own ceiling, which does not hide the error.
  await assert.rejects(router.call({ ...call, paid: true }), (e: CallError) => e.kind === "server_error" && e.paid === 2);
  await assert.rejects(router.call({ ...call, paid: true }), (e: CallError) => e.kind === "server_error" && e.heldBack && e.paid === 1);
  assert.equal(sent.length, 3);
  const later = client(() => answer(200, {}), { credits: creditsFor(3, new FileCounts(file)) });
  await assert.rejects(later.router.call({ ...call, paid: true }), (e: CallError) => e.kind === "budget");
  await later.router.call(call); // a free route still works
  assert.equal(later.sent.length, 1);
});
