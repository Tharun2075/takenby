/**
 * Everything about calls that go wrong lives here: time limits, which failures
 * may be tried again, how long to wait, and one error type for all of them.
 */

export type FailKind =
  | "timeout"
  | "network"
  | "rate_limited"
  | "server_error"
  | "auth"
  | "not_found"
  | "bad_request"
  | "unreadable"
  /** Our own limit. */
  | "budget"
  /** It was never sent: no turn came in time, or the check had no time left for it. */
  | "busy"
  /** It was never sent, because the router itself did not answer a moment ago (outage.ts). */
  | "paused"
  /** The router's credits are used up. */
  | "out_of_credits";

export { ROUTER_DOWN } from "./told.ts";

/** "outer" is the router itself, "inner" is the service behind it. */
export type Layer = "outer" | "inner";

export interface Attempt {
  outcome: "ok" | FailKind;
  status?: number;
  ms: number;
  /** How long we waited before this try. */
  waitedMs: number;
}

export class CallError extends Error {
  readonly kind: FailKind;
  readonly layer: Layer;
  readonly status: number | undefined;
  readonly retryAfterMs: number | undefined;
  attempts: Attempt[] = [];
  /** How many of the tries were paid calls. */
  paid = 0;
  /** It failed, and then our own limit kept us from trying again. Somebody else may still try. */
  heldBack = false;
  /** There was no connection to the router at all, so its silence is its own and not that of a service. */
  unreached = false;
  /** Our own limit ended it before its whole time had passed, so it does not say that the service is silent. */
  cut = false;
  /** Our own limit stopped this kind of question only. Others may still be asked. */
  onlyThis = false;
  /** When paid calls go on after a stop, as an ISO time. Null when nobody knows. */
  startsAgain: string | null = null;

  constructor(
    kind: FailKind,
    message: string,
    more: { layer?: Layer; status?: number; retryAfterMs?: number | undefined } = {},
  ) {
    super(message);
    this.name = "CallError";
    this.kind = kind;
    this.layer = more.layer ?? "outer";
    this.status = more.status;
    this.retryAfterMs = more.retryAfterMs;
  }

  /** No paid call can be made now, whichever service it goes to. */
  get noMorePaid(): boolean {
    return this.kind === "budget" || this.kind === "out_of_credits" || this.kind === "paused";
  }

  /** It was never sent, for a reason of our own. */
  get unsent(): boolean {
    return this.kind === "budget" || this.kind === "busy" || this.kind === "paused";
  }

  /** The router itself answered 5xx or could not be reached, or this was not sent because of that. An error of a service inside a good answer is not meant. */
  get down(): boolean {
    return this.kind === "paused" || this.unreached || (this.layer === "outer" && (this.kind === "server_error" || this.kind === "network"));
  }

  /**
   * Faults that may pass: 429, 5xx, a timeout and a broken connection. Never 400, 401, 403 or 404,
   * except a 403 that is really a rate limit and says when it ends.
   */
  get retryable(): boolean {
    const limited = this.kind === "rate_limited" && (this.status === 429 || this.retryAfterMs !== undefined);
    return this.kind === "timeout" || this.kind === "network" || limited || (this.status !== undefined && this.status >= 500);
  }
}

export function parseRetryAfter(value: string | null | undefined, now = Date.now()): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

/** The router says this in several places, whichever service was asked. */
export const saysOutOfCredits = (given: unknown): boolean => /\bout_of_credits\b/.test(JSON.stringify(given) ?? "");
export const outOfCredits = () => new CallError("out_of_credits", "our credits at the router are used up", { status: 402 });

export function errorFromStatus(
  status: number,
  layer: Layer,
  more: { retryAfter?: string | null | undefined; now?: number; rateLimited?: boolean; service?: string } = {},
): CallError {
  const who = layer === "outer" ? "the router" : "the service";
  const limiting = layer === "outer" ? who : (more.service ?? who);
  const details = { layer, status, retryAfterMs: parseRetryAfter(more.retryAfter, more.now) };
  if (status === 402 && layer === "outer") return outOfCredits();
  if (status === 429 || more.rateLimited) return new CallError("rate_limited", `${limiting} is limiting us (${status})`, details);
  if (status >= 500) return new CallError("server_error", `${who} had an error (${status})`, details);
  if (status === 404) return new CallError("not_found", `${who} found nothing (404)`, details);
  if (status === 401 || status === 402 || status === 403) return new CallError("auth", `${who} refused access (${status})`, details);
  return new CallError("bad_request", `${who} did not accept the request (${status})`, details);
}

export interface Policy {
  timeoutMs: number;
  /** Extra tries after the first. */
  retries: number;
  baseMs: number;
  /** The longest single wait. A longer Retry-After means we stop. */
  maxWaitMs: number;
  random: () => number;
  sleep: (ms: number) => Promise<void>;
  /** When the whole check must be done, as a time of performance.now(). It is read again before each try. */
  until?: number | (() => number | undefined) | undefined;
  /** No try is started with less time than this before `until`. */
  leastMs: number;
  /** Before each try, outside its time limit. When it throws, nothing is tried, and an earlier try keeps its error. */
  before?: (() => Promise<void>) | undefined;
  /** After each try, however it ended. */
  after?: ((error: CallError | null) => Promise<void>) | undefined;
  /** Asked before a second try. */
  mayRetry?: (() => Promise<boolean>) | undefined;
}

export const defaultPolicy: Policy = {
  timeoutMs: 6000,
  retries: 1,
  baseMs: 300,
  maxWaitMs: 3000,
  leastMs: 1000,
  random: Math.random,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/** Runs one try with a hard time limit, and aborts it when the limit passes. */
async function withTimeout<T>(run: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new CallError("timeout", `no answer within ${Math.round(ms / 100) / 10} s`));
      controller.abort();
    }, ms);
  });
  try {
    return await Promise.race([run(controller.signal), limit]);
  } finally {
    clearTimeout(timer);
  }
}

/** The check has a time limit as a whole, and this call would not have fitted in what was left of it. */
export const noTime = () => new CallError("busy","there was no time left for it in this check");

/** Half the step is fixed and half is random, so many callers do not retry together. */
function backoff(policy: Policy, attempt: number): number {
  const step = Math.min(policy.maxWaitMs, policy.baseMs * 2 ** (attempt - 1));
  return Math.round(step / 2 + (step / 2) * policy.random());
}

/** The error of a call that was made, after a later one that never began. That one must not hide it. */
export function outlasting(made: CallError, unsent: CallError): CallError {
  made.heldBack ||= unsent.kind === "budget";
  return made;
}

export async function reliably<T>(
  run: (signal: AbortSignal, attempt: number) => Promise<T>,
  options: Partial<Policy> = {},
): Promise<{ value: T; attempts: Attempt[] }> {
  const policy = { ...defaultPolicy, ...options };
  const attempts: Attempt[] = [];
  let waitedMs = 0;
  let last: CallError | undefined;
  const left = (after = 0) => ((typeof policy.until === "function" ? policy.until() : policy.until) ?? Infinity) - performance.now() - after;
  if (left() < policy.leastMs) throw noTime();
  for (let n = 1; ; n++) {
    let started = performance.now();
    const took = () => Math.round(performance.now() - started);
    let begun = false;
    let given = policy.timeoutMs;
    try {
      await policy.before?.();
      begun = true;
      started = performance.now();
      given = Math.min(policy.timeoutMs, left());
      const value = await withTimeout((signal) => run(signal, n), given);
      attempts.push({ outcome: "ok", ms: took(), waitedMs });
      await policy.after?.(null);
      return { value, attempts };
    } catch (thrown) {
      // The text of an unknown exception may hold request details, so it is dropped.
      const error = thrown instanceof CallError ? thrown : new CallError("network", "the connection failed");
      if (begun && error.kind === "timeout" && given < policy.timeoutMs) error.cut = true;
      if (begun) await policy.after?.(error);
      attempts.push({ outcome: error.kind, ms: took(), waitedMs, ...(error.status && { status: error.status }) });
      error.attempts = attempts;
      // This try never began, so what went wrong is what the one before it met.
      if (!begun && last) throw outlasting(last, error);
      last = error;
      const wait = error.retryAfterMs ?? backoff(policy, n);
      if (!error.retryable || n > policy.retries || wait > policy.maxWaitMs || left(wait) < policy.leastMs || (policy.mayRetry && !(await policy.mayRetry()))) throw error;
      await policy.sleep(wait);
      waitedMs = wait;
    }
  }
}
