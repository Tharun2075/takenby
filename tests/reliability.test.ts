import assert from "node:assert/strict";
import { test } from "node:test";
import { CallError, defaultPolicy, errorFromStatus, reliably, type Policy } from "../src/reliability.ts";

/** A policy whose waits are recorded instead of waited. */
function fastPolicy(extra: Partial<Policy> = {}): { policy: Policy; waits: number[] } {
  const waits: number[] = [];
  return {
    waits,
    policy: {
      timeoutMs: 50, retries: 2, baseMs: 100, maxWaitMs: 1000, leastMs: 1000,
      random: () => 0.5, sleep: async (ms) => { waits.push(ms); }, ...extra,
    },
  };
}
const fail = (error: CallError) => async (): Promise<never> => { throw error; };

test("R1 a slow call times out, is aborted, and is tried once more", async () => {
  const { policy, waits } = fastPolicy({ retries: defaultPolicy.retries });
  let aborted = 0;
  await assert.rejects(
    reliably((signal) => new Promise(() => signal.addEventListener("abort", () => { aborted++; })), policy),
    (e: CallError) => e.kind === "timeout" && e.attempts.length === 2,
  );
  assert.equal(aborted, 2);
  assert.equal(waits.length, 1);
});

test("R2 the usual number of extra tries is one", () => assert.equal(defaultPolicy.retries, 1));

test("R2 429, 5xx and network faults are retried with growing waits", async () => {
  for (const error of [errorFromStatus(429, "inner"), errorFromStatus(503, "outer"), new CallError("network", "down")]) {
    const { policy, waits } = fastPolicy();
    await assert.rejects(reliably(fail(error), policy), (e: CallError) => e.attempts.length === 3);
    assert.equal(waits.length, 2);
    assert.ok(waits[1]! > waits[0]!);
  }
});

test("R2 the wait is jittered between half and all of the step", async () => {
  for (const [random, expected] of [[0, 50], [1, 100]] as const) {
    const { policy, waits } = fastPolicy({ random: () => random, retries: 1 });
    await assert.rejects(reliably(fail(errorFromStatus(500, "inner")), policy));
    assert.deepEqual(waits, [expected]);
  }
});

test("R2 a call that works on the second try succeeds and keeps both tries", async () => {
  const { policy } = fastPolicy();
  const done = await reliably(async (_signal, n) => {
    if (n === 1) throw errorFromStatus(502, "inner");
    return "ok";
  }, policy);
  assert.equal(done.value, "ok");
  assert.deepEqual(done.attempts.map((a) => a.outcome), ["server_error", "ok"]);
});

test("R3 400, 401, 403 and 404 are never retried", async () => {
  for (const status of [400, 401, 403, 404]) {
    const { policy } = fastPolicy();
    await assert.rejects(reliably(fail(errorFromStatus(status, "inner")), policy), (e: CallError) => e.attempts.length === 1);
  }
});

test("R4 Retry-After sets the wait", async () => {
  const { policy, waits } = fastPolicy({ retries: 1 });
  await assert.rejects(reliably(fail(errorFromStatus(429, "inner", { retryAfter: "0.7" })), policy));
  assert.deepEqual(waits, [700]);
});

test("R4 a Retry-After longer than we may wait stops at once", async () => {
  const { policy, waits } = fastPolicy();
  await assert.rejects(reliably(fail(errorFromStatus(429, "inner", { retryAfter: "60" })), policy), (e: CallError) => e.attempts.length === 1);
  assert.deepEqual(waits, []);
});

test("R4 Retry-After may be a date", () => {
  const now = Date.parse("2026-01-01T00:00:00Z");
  assert.equal(errorFromStatus(503, "outer", { retryAfter: "Thu, 01 Jan 2026 00:00:02 GMT", now }).retryAfterMs, 2000);
});

test("an unknown exception counts as a network fault and its text is not repeated", async () => {
  const { policy } = fastPolicy({ retries: 0 });
  await assert.rejects(
    reliably(async () => { throw new Error("Bearer secret-value"); }, policy),
    (e: CallError) => e.kind === "network" && !e.message.includes("secret"),
  );
});
