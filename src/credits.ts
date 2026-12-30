import { type Counter, type CountStore, DamagedCount, takeFrom } from "./counts.ts";
import { type Ended, Gate, type GateLimits } from "./gate.ts";
import { CallError } from "./reliability.ts";

const DAY = 86_400_000;
/** Without a count to rest on, no setting allows more than this. */
export const MOST_AT_START = 3;

export interface CreditLimits {
  /** Paid calls in one UTC day, and in the whole event. */
  daily: number;
  event: number;
  /** The part of them that only the six checks of a single name may use. Comparisons and website searches stop before it. */
  plain?: number | undefined;
  /** Paid calls when the count is lost or cannot be reached. At most 3, whatever is set. */
  atStart: number;
  /** The UTC day, such as "2026-12-30", on which an empty store is known to be new and not a lost one. */
  firstDay?: string | undefined;
}

/** A paid call that is counted and may be sent. `end` is told how it ended, and never throws. */
export interface PaidCall { end(how: Ended): Promise<void> }

/** What may still be spent, and why it is little. */
export interface Allowance { left: number; why: string | null }
type Limit = Counter & { why: string };
const timeOf = (until: number | null) => (until === null ? null : new Date(until).toISOString());

/**
 * Our own ceiling on paid calls. The router tells nobody the real balance, so we count each call
 * before it is made, in a store that outlives this process. A store that is empty has lost its
 * count, or is new; we cannot tell, so that day gets only the small allowance. It counts calls, not
 * credits: the price of a route is not published. The gate (gate.ts) says how many may be on their way at once.
 */
export class Credits {
  readonly #store: CountStore;
  readonly #limits: CreditLimits;
  readonly #now: () => number;
  /** Spent by this process while the store did not answer. It never starts again. */
  #unseen = 0;

  readonly #gate: Gate | null;

  constructor(store: CountStore, limits: CreditLimits, now: () => number = Date.now, gate: GateLimits | null = null) {
    this.#gate = gate && new Gate(store, gate, now);
    this.#store = store;
    this.#limits = { ...limits, atStart: Math.min(limits.atStart, MOST_AT_START) };
    this.#now = now;
  }

  /** `larger` asks for a comparison or a website search, which must leave a part for plain names. */
  async left(larger = false): Promise<Allowance> {
    try {
      const rest = await this.#gate?.resting();
      if (rest) return { left: 0, why: rest.why };
      const { left, why } = await this.#least(larger);
      return { left, why: left === 0 || why === this.#lost(larger) ? why : null };
    } catch (error) {
      if (error instanceof DamagedCount) return { left: 0, why: DAMAGED };
      return { left: Math.max(0, this.#atMost(larger) - this.#unseen), why: this.#away(larger) };
    }
  }

  /** When the limit that is nearest gives room again, as an ISO time. Null when nobody knows. */
  async startsAgain(larger = false): Promise<string | null> {
    const rest = await this.#gate?.resting().catch(() => null);
    if (rest) return timeOf(rest.until);
    return this.#least(larger).then(({ until }) => timeOf(until), () => null);
  }

  /** Waits for a turn, for `waitMs` at most, and counts one call. Throws when none may be made, and then nothing is counted. */
  async begin(larger = false, waitMs = 0): Promise<PaidCall> {
    let slot: number | null = null;
    try {
      slot = (await this.#gate?.enter(waitMs)) ?? null;
    } catch (error) {
      if (error instanceof CallError) throw error;
      if (error instanceof DamagedCount) throw stop(DAMAGED);
      // The store does not answer. Then only the few calls of that case may be made, and no slot is needed for them.
    }
    const leave = async (how: Ended) => {
      // When the store is away, the slot ends by itself.
      if (slot !== null) await this.#gate!.leave(slot, how).catch(() => {});
    };
    try {
      await this.spend(larger);
    } catch (error) {
      await leave("not_run");
      throw error;
    }
    return { end: async (how) => {
      if (how === "not_run" || how === "empty") await this.giveBack();
      await leave(how);
    } };
  }

  /** The call ended well, but its answer turned out to be of no use. */
  async broke(): Promise<void> {
    await this.#gate?.failed().catch(() => {});
  }

  async mayTryAgain(): Promise<boolean> {
    return (await this.#gate?.mayTryAgain().catch(() => false)) ?? true;
  }

  /** The limit with the least room. */
  async #least(larger: boolean): Promise<Limit & { left: number }> {
    const room = await Promise.all((await this.#counters(larger)).map(async (c) => ({ ...c, left: Math.max(0, c.most - ((await this.#store.read(c.key)) ?? 0)) })));
    // Of two that are full the one that ends later decides.
    return room.reduce((a, b) => (b.left < a.left || (b.left === a.left && b.until === null) ? b : a));
  }

  /** Counts one credit, or throws when no more may be spent. */
  async spend(larger = false): Promise<void> {
    let full: Limit | null;
    try {
      full = (await takeFrom(this.#store, await this.#counters(larger), 1)) as Limit | null;
    } catch (error) {
      if (error instanceof DamagedCount) throw stop(DAMAGED);
      if (this.#unseen >= this.#atMost(larger)) throw stop(this.#away(larger));
      this.#unseen++;
      return;
    }
    if (full) throw stop(full.why, timeOf(full.until));
  }

  /** The router refused a call that was already counted. When the store is away, the call stays counted. */
  async giveBack(): Promise<void> {
    try {
      for (const { key, until } of await this.#counters(false)) await this.#store.add(key, -1, until);
    } catch {
      // Too high a count is safe.
    }
  }

  /** One count for all. Larger work only stops earlier in it, so what is kept for plain names is always there. */
  async #counters(larger: boolean): Promise<Limit[]> {
    const now = this.#now();
    const day = new Date(now).toISOString().slice(0, 10);
    const today = Math.floor(now / DAY);
    const until = (today + 1) * DAY;
    const since = await this.#store.first("takenby:since", day === this.#limits.firstDay ? today - 1 : today);
    const { daily, event } = this.#limits;
    const why = (all: string, end = "") => `${larger && this.#kept > 0 ? `the limited lookups that comparisons and website searches may use ${all} are used up` : `the limited lookups ${all} are used up`}${end}`;
    return [
      ...(since >= today ? [{ key: `takenby:start:${day}`, most: this.#room(this.#limits.atStart, larger), until, why: this.#lost(larger) }] : []),
      { key: `takenby:day:${day}`, most: this.#room(daily, larger), until, why: why("today", "; they start again at midnight UTC") },
      { key: "takenby:event", most: this.#room(event, larger), until: null, why: why("in this event") },
    ];
  }

  get #kept() {
    return this.#limits.plain ?? 0;
  }
  #room = (most: number, larger: boolean) => (larger ? Math.max(0, most - this.#kept) : most);
  #atMost = (larger: boolean) => this.#room(Math.min(this.#limits.atStart, this.#limits.daily, this.#limits.event), larger);
  #lost = (larger: boolean) => `our count of limited lookups is new or was lost in a restart, so only ${this.#room(this.#limits.atStart, larger)} may be made for this until midnight UTC`;
  #away = (larger: boolean) => `the store that counts limited lookups does not answer, so only ${this.#atMost(larger)} may be made for this until it does`;
}

const DAMAGED = "our count of limited lookups cannot be read or written, so none is made until somebody has looked at it";
const stop = (why: string, startsAgain: string | null = null) => Object.assign(new CallError("budget", why), { startsAgain });
