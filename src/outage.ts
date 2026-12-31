/**
 * The router itself is down: it answers 5xx, it cannot be reached, or nothing comes back from it at all. Then no paid call is
 * sent for a while, in any check, because each one would only become another failure. Afterwards a single one goes first, and
 * the others follow once it is answered. This only ever holds calls back.
 *
 * It is kept in the store that every process shares, so neither a restart nor a second instance sends a burst. All
 * failures from the first one until a paid call is answered again are one run, and a run counts once (gate.ts).
 */
import { type CountStore, MemoryCounts } from "./counts.ts";
import { failedIn, HOUR } from "./gate.ts";
import { CallError, ROUTER_DOWN } from "./reliability.ts";

/** So long no paid call is sent after the last time the router did not answer. */
export const OUTAGE_MS = 60_000;
/** Longer than the one that goes first may wait for its turn and run. A process that dies with it keeps the others back no longer. */
const FIRST_MS = 45_000;
/** No call is on its way for longer than this. */
const LATE_MS = 60_000;

/** The time until which nothing is sent. It stands on after that, until a paid call is answered. */
const PAUSE = "takenby:pause";
const SINCE = "takenby:pause:since";
/** Who has it goes first. */
const FIRST = "takenby:pause:first";
/** Stands from the first paid call without an answer until one is answered. Whoever sets it writes down the one failure. */
const RUN = "takenby:outage";
/** When the last run ended. */
const ENDED = "takenby:outage:ended";

/** Times as of Date.now(). */
export interface Down { since: number; until: number; /** 0 when one may go first. */ leftMs: number }
/** What a paid call has to do once it was let through. */
export interface Pass {
  /** Looked at once more just before it is sent: the router may have gone down while it waited for its turn. */
  mayGo(): Promise<boolean>;
  /** It has ended, or was not sent. When it went first, another one may go now. */
  end(): Promise<void>;
}

export const heldBack = (until: number) => Object.assign(new CallError("paused", ROUTER_DOWN), { startsAgain: new Date(until).toISOString() });

/** Whether this failure of a paid call belongs to a run that is counted already. When not, it begins one. `sent` is given when only its silence speaks, and then it may be of a run that is over. */
export async function joinsRun(store: CountStore, sent?: number): Promise<boolean> {
  const ended = await store.read(ENDED);
  if (sent !== undefined && ended !== undefined && sent <= ended) return true;
  return !(await store.claim(RUN, null));
}

export class Outage {
  readonly #store: CountStore;
  readonly #now: () => number;
  readonly #log: (text: string) => void;
  readonly #sleep: (ms: number) => Promise<void>;

  constructor(store: CountStore = new MemoryCounts(), now: () => number = Date.now, log: (text: string) => void = () => {}, sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))) {
    this.#store = store;
    this.#now = now;
    this.#log = log;
    this.#sleep = sleep;
  }
  get now(): number {
    return this.#now();
  }

  /** Null when paid calls may be sent. After `until` it stands on until one of them was answered. Without a working store no paid call is made anyway (credits.ts). */
  async state(): Promise<Down | null> {
    const until = await this.#store.read(PAUSE).catch(() => undefined);
    if (until === undefined) return null;
    return { until, leftMs: Math.max(0, until - this.#now()), since: (await this.#store.read(SINCE).catch(() => undefined)) ?? until - OUTAGE_MS };
  }
  /** Whether none at all may be sent at this moment. */
  async isResting(): Promise<boolean> {
    const down = await this.state();
    return down !== null && down.leftMs > 0;
  }

  /** The router did not answer a search, a free call or a paid one. `sent` as above. Never throws. */
  async begin(why: string, sent?: number): Promise<void> {
    try {
      for (let i = 0; i < 5; i++) {
        const [had, since, ended] = await Promise.all([this.#store.read(PAUSE), this.#store.read(SINCE), this.#store.read(ENDED)]);
        if (sent !== undefined && ended !== undefined && sent <= ended) return;
        const now = this.#now();
        const set = await this.#store.replace([{ key: PAUSE, from: had, to: now + OUTAGE_MS, until: null }, { key: SINCE, from: since, to: (had !== undefined ? since : undefined) ?? now, until: null }]);
        // Another call may have told the same at this moment.
        if (!set) continue;
        if (had === undefined) this.#log(`The router or some of the services behind it do not answer: ${why}. No paid call is sent for ${OUTAGE_MS / 1000} seconds, and then one goes first.`);
        return;
      }
    } catch { /* The store is away, and so no paid call is made. */ }
  }

  /** Time-outs that were written down one by one before it was clear that the router is silent. With all others of this run they are one failure. Never throws. */
  async gather(alone: { at: number; ended: Promise<void> }[]): Promise<void> {
    if (alone.length === 0) return;
    try {
      await Promise.all(alone.map(({ ended }) => ended));
      for (const { at } of alone.slice((await joinsRun(this.#store)) ? 0 : 1)) {
        const { key, until } = failedIn(Math.floor(at / HOUR));
        await this.#store.add(key, -1, until, true);
      }
    } catch { /* Then they stay counted. */ }
  }

  /** A paid call was answered, with whatever. One that was sent before the pause does not shorten it. Never throws. */
  async answered(): Promise<void> {
    try {
      const [until, run] = await Promise.all([this.#store.read(PAUSE), this.#store.read(RUN)]);
      if ((until === undefined && run === undefined) || (until !== undefined && this.#now() < until)) return;
      if (run !== undefined) {
        const now = this.#now();
        await this.#store.replace([{ key: ENDED, from: await this.#store.read(ENDED), to: now, until: now + LATE_MS }]);
        await this.#store.release(RUN);
      }
      if (until === undefined) return;
      await this.#store.release(PAUSE);
      await this.#store.release(SINCE);
      this.#log("Paid calls are answered again.");
    } catch { /* As above. */ }
  }

  /** Lets a paid call through at once, or after the one that goes first, for `waitMs` at most. Throws when none may be sent. */
  async pass(waitMs: number): Promise<Pass> {
    const end = performance.now() + waitMs;
    for (;;) {
      const down = await this.state();
      if (!down) return { mayGo: async () => (await this.state()) === null, end: async () => {} };
      if (down.leftMs > 0) throw heldBack(down.until);
      if (await this.#store.claim(FIRST, this.#now() + FIRST_MS).catch(() => true)) {
        const free = () => this.#store.release(FIRST).catch(() => {});
        // Another one may have gone first and ended since the look above.
        const now = await this.state();
        if (now?.leftMs === 0) return { mayGo: async () => !(await this.isResting()), end: free };
        await free();
        continue;
      }
      if (performance.now() >= end) throw heldBack(this.#now());
      await this.#sleep(Math.min(100 + Math.random() * 100, Math.max(1, end - performance.now())));
    }
  }
}
