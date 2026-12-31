import type { Credits, PaidCall } from "./credits.ts";
import type { Faults } from "./faults.ts";
import { type Channel, Heard, type Trouble } from "./heard.ts";
import { type Down, heldBack, Outage, OUTAGE_MS, type Pass } from "./outage.ts";
import { type Spender, spenderOf } from "./purse.ts";
import { type Attempt, CallError, errorFromStatus, outOfCredits, type Policy, reliably, saysOutOfCredits } from "./reliability.ts";

/** Runs one of the router's two tools and gives back its parsed payload. */
export interface Tools {
  run(tool: "search" | "execute", code: string, signal: AbortSignal): Promise<unknown>;
  /** Whether a connection stands. Without one a time-out means that the router could not be reached. Left out when it is not known. */
  isConnected?(): boolean;
}

export interface RouteCall {
  /** Provider id, used for the failure switch. */
  service: string;
  routeId: string;
  args?: { path_params?: object; query?: object; body?: object };
  timeoutMs: number;
  /** True for `instant` routes, which cost credits. */
  paid?: boolean;
  /** Whose share it is counted in. Without one it only counts in the server's own limit. */
  spender?: Spender | undefined;
  /** How many of the last failures that fit it may not use up. */
  keep?: number | undefined;
  /** Whether a paid answer is of no use, although the call went well. Then it is a failure, written down before the place is given back. */
  isUseless?: ((answer: Pick<RouteAnswer, "body" | "truncated" | "warnings">) => boolean) | undefined;
  /** Whether another service can be asked when this one fails. After a time-out there is no second try that would leave no time for it. */
  hasNext?: boolean | undefined;
  /** When the check it belongs to must be done, as a time of performance.now(). It may move while the call runs. */
  until?: number | (() => number) | undefined;
}
/** A paid call is not started when it would probably be cut off. Measured: one takes 2.0 to 5.2 s, and with 3.5 s left some were cut off after they were begun. */
export const LEAST_PAID_MS = 5500;
/** A search and its second try end within this time, so that a router which never answers cannot hold a check beyond its own limit. */
const SEARCH_MS = 18_000;

export interface RouteAnswer {
  body: unknown;
  truncated: boolean;
  warnings: number;
  attempts: Attempt[];
  /** How many tries were paid calls. */
  paid: number;
  /** To be told when a paid answer cannot be used, because that counts as a failure too. Counts once. */
  broke(): Promise<void>;
}

export interface RouterOptions {
  tools: Tools;
  faults?: Faults;
  credits?: Pick<Credits, "begin"> & Partial<Pick<Credits, "broke" | "mayTryAgain" | "resting" | "outage">>;
  policy?: Partial<Policy>;
  /** For our own log: when the router begins to refuse us or stops answering, once each time. */
  log?: (text: string) => void;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Unwraps `{ result, error }` and turns an outer error into a CallError. */
function unwrap(payload: unknown): unknown {
  if (!isObject(payload) || !("result" in payload)) throw new CallError("unreadable", "the router's answer could not be read");
  const { error } = payload;
  if (error && saysOutOfCredits(error)) throw outOfCredits();
  if (error === null || error === undefined) return payload.result;
  const status = isObject(error) ? error.status : undefined;
  if (typeof status === "number") throw errorFromStatus(status, "outer");
  throw new CallError("bad_request", "the router could not run the request");
}

export class RouterClient {
  readonly #options: RouterOptions;
  readonly #heard: Heard;
  readonly #outage: Outage;
  /** When time-outs last showed that the router is silent. */
  #silentAt = -Infinity;
  /** Paid time-outs since the last paid answer that were written down one by one, because each may be one slow service. */
  #alone: { at: number; ended: Promise<void> }[] = [];

  constructor(options: RouterOptions) {
    this.#options = options;
    this.#heard = new Heard(options.log);
    this.#outage = options.credits?.outage ?? new Outage(undefined, undefined, options.log);
  }

  /** Since when the router itself does not answer, and until when no paid call is sent because of it. */
  outage(): Promise<Down | null> {
    return this.#outage.state();
  }
  /** Whether no paid call at all may be sent at this moment, because the router did not answer. */
  isPaused(): Promise<boolean> {
    return this.#outage.isResting();
  }
  /** After each try, whatever it was for. A time-out may be one slow service. It is the router's when several in a row went to more than one, or to its search. */
  async #tell(channel: Channel, error: CallError | null, began: number, service?: string): Promise<void> {
    if (error?.kind === "timeout" && this.#options.tools.isConnected?.() === false) error.unreached = true;
    if (this.#heard.tell(channel, error, service)) this.#silentAt = this.#outage.now;
    // One that was on its way at that moment belongs to the same row.
    const isSilent = error?.kind === "timeout" && began <= this.#silentAt;
    if (isSilent) error.unreached = true;
    if (error?.down) await this.#outage.begin(error.message, error.kind === "timeout" ? began : undefined);
    if (isSilent) await this.#outage.gather(this.#alone.splice(0));
  }

  /** Why no paid call can run, as the last answers told. It is only reported: nothing is asked and nothing is stopped. */
  trouble(): Trouble | null {
    return this.#heard.trouble();
  }
  /** Whether the router was asked since then, a time of performance.now(), and has answered nothing. */
  silentSince(at: number): boolean {
    return this.#heard.silentSince(at);
  }
  /** Whether nothing at all has come back since then, or a service behind the router, or its search, has let its whole time pass. */
  anyHangsSince(at: number): boolean {
    return this.#heard.anyHangsSince(at);
  }

  /** True when the failure switch is set for a service. */
  isFaulted(service: string): boolean {
    return this.#options.faults?.has(service) ?? false;
  }

  /** Read-only discovery. `code` is ours. Of what a visitor types only a tested website name can be in it, as a JSON string. */
  async search(code: string, timeoutMs: number): Promise<{ value: unknown; attempts: Attempt[] }> {
    let began = this.#outage.now;
    return reliably(async (signal) => {
      began = this.#outage.now;
      const faked = await this.#fault("search");
      return faked ? this.#readAnswer(faked).body : unwrap(await this.#options.tools.run("search", code, signal));
    }, { ...this.#options.policy, timeoutMs, until: performance.now() + SEARCH_MS, after: async (error) => { if (!this.isFaulted("search")) await this.#tell("search", error, began); } });
  }

  /** Calls one route. Inner statuses of 400 and up are thrown as CallErrors. */
  async call(call: RouteCall): Promise<RouteAnswer> {
    // JSON is valid JavaScript, so visitor text can only ever be a string here.
    const code = `async () => produck.call(${JSON.stringify({ route_id: call.routeId, ...call.args })})`;
    let paid = 0;
    const until = () => (typeof call.until === "function" ? call.until() : call.until);
    const spender = call.spender ?? spenderOf(this.#options.credits);
    let turn: PaidCall | null = null;
    let useless = false;
    let pass: Pass | null = null;
    let wasLate = false;
    let began = this.#outage.now;
    const tell = async (error: CallError | null) => { if (!this.isFaulted(call.service)) await this.#tell(call.paid ? "paid" : "free", error, began, call.service); };
    // A paid call waits for its turn, is counted before it is made, and tells how it ended, whatever happens to it.
    const paying: Partial<Policy> = call.paid && !this.isFaulted(call.service) ? {
      before: async () => {
        const waitMs = () => Math.max(0, (until() ?? performance.now() + call.timeoutMs) - performance.now() - LEAST_PAID_MS);
        const mine = await this.#pass(spender, waitMs());
        try {
          turn = await spender.begin(waitMs(), call.keep);
          if (!(await mine.mayGo())) {
            await turn.end("not_run");
            throw heldBack((await this.#outage.state())?.until ?? this.#outage.now + OUTAGE_MS);
          }
        } catch (error) {
          await mine.end();
          throw error;
        }
        pass = mine;
        paid++;
      },
      after: async (error) => {
        // First of all, because giving the place back lets the next one go.
        await tell(error);
        const [isSilent, isLate] = [error?.down === true, error?.kind === "timeout"];
        wasLate = isLate;
        if (!isSilent && !isLate) {
          this.#alone = [];
          await this.#outage.answered();
        }
        // The router refused it, so nothing was paid.
        if (error?.kind === "out_of_credits") paid--;
        const ended = turn?.end(!error ? (useless ? "failed" : "ok") : error.kind === "out_of_credits" ? "empty" : error.kind === "auth" ? "refused" : isSilent ? "silent" : "failed", isLate ? began : undefined);
        if (ended && isLate && !isSilent) this.#alone.push({ at: this.#outage.now, ended });
        await ended;
        await pass?.end();
      },
      mayRetry: async () => !(wasLate && call.hasNext && (until() ?? Infinity) - performance.now() < call.timeoutMs + LEAST_PAID_MS) && (await this.#outage.state()) === null && spender.mayTryAgain(),
    } : { after: tell };
    try {
      const { value, attempts } = await reliably(async (signal) => {
        began = this.#outage.now;
        const faked = await this.#fault(call.service);
        const answer = this.#readAnswer(faked ?? unwrap(await this.#options.tools.run("execute", code, signal)), call.service);
        // One that comes after its time is over says nothing about the next try.
        if (call.paid && !signal.aborted) useless = call.isUseless?.(answer) ?? false;
        return answer;
      }, { ...this.#options.policy, timeoutMs: call.timeoutMs, until, ...(call.paid && { leastMs: LEAST_PAID_MS }), ...paying });
      let told = paid === 0 || useless;
      const broke = async () => {
        if (told) return;
        told = true;
        await spender.broke();
      };
      return { ...value, attempts, paid, broke };
    } catch (error) {
      if (error instanceof CallError) error.paid = paid;
      throw error;
    }
  }

  /** A limit that rests longer is the reason to tell, so that nobody is asked to try again in a minute for nothing. */
  async #pass(spender: Spender, waitMs: number): Promise<Pass> {
    try {
      return await this.#outage.pass(waitMs);
    } catch (error) {
      const rest = await spender.resting?.();
      throw rest ? Object.assign(new CallError("budget", rest.why), { startsAgain: rest.startsAgain }) : error;
    }
  }

  #readAnswer(result: unknown, service?: string): Pick<RouteAnswer, "body" | "truncated" | "warnings"> {
    // The router also reports its own refusals here, for example "route_not_found".
    if (isObject(result) && ((!("status" in result) && saysOutOfCredits(result.error)) || (result.status === 402 && saysOutOfCredits(result.body)))) throw outOfCredits();
    if (isObject(result) && !("status" in result) && typeof result.error === "string") {
      throw new CallError("bad_request", "the router could not run the request");
    }
    if (!isObject(result) || typeof result.status !== "number") {
      throw new CallError("unreadable", "the service's answer could not be read");
    }
    const { status, body } = result;
    if (status >= 400) {
      const headers = isObject(result.headers) ? result.headers : {};
      // GitHub says "rate limit exceeded" with a 403, and gives the second at which it ends.
      const rateLimited = status === 403 && /rate limit/i.test(JSON.stringify(body) ?? "");
      const reset = rateLimited && headers["x-ratelimit-remaining"] === "0" ? Number(headers["x-ratelimit-reset"]) : NaN;
      const retryAfter = typeof headers["retry-after"] === "string" ? headers["retry-after"]
        : Number.isFinite(reset) ? String(Math.max(0, Math.ceil(reset - Date.now() / 1000))) : undefined;
      throw errorFromStatus(status, "inner", { retryAfter, rateLimited, ...(service && { service }) });
    }
    return {
      body,
      truncated: result.body_truncated === true,
      warnings: Array.isArray(result.validation_warnings) ? result.validation_warnings.length : 0,
    };
  }

  /** What the failure switch answers in place of the real service, if anything. */
  async #fault(service: string): Promise<object | undefined> {
    switch (this.#options.faults?.get(service)) {
      case "500": return { status: 500, body: null };
      case "429": return { status: 429, body: null, headers: { "retry-after": "1" } };
      case "empty": return { status: 200, body: null };
      case "slow": return new Promise(() => {});
      case "closed": throw new CallError("network", "the connection failed", { layer: "inner" });
      default: return undefined;
    }
  }
}
