import { ClosedCount, type Counter, type CountStore, takeFrom } from "./counts.ts";
import { type Ended, Gate, type GateLimits } from "./gate.ts";
import { CallError } from "./reliability.ts";

const DAY = 86_400_000;
/** The mark that a person has opened this count. Only scripts/open-count.ts writes it, never the app. */
export const OPEN = "takenby:open";
export const EVENT = "takenby:event";
/** The count of a UTC day, and when it is forgotten. */
export const dayCount = (now: number) => ({ key: `takenby:day:${new Date(now).toISOString().slice(0, 10)}`, until: (Math.floor(now / DAY) + 1) * DAY });

export interface CreditLimits {
  /** Paid calls in one UTC day, and in the whole event. */
  daily: number;
  event: number;
  /** The part of them that only the six checks of a single name may use. Comparisons and website searches stop before it. */
  plain?: number | undefined;
}

/** A paid call that is counted and may be sent. `end` is told how it ended, and never throws. */
export interface PaidCall { end(how: Ended): Promise<void> }

/** What may still be spent, and why it is little. */
export interface Allowance { left: number; why: string | null }
type Limit = Counter & { why: string };
const timeOf = (until: number | null) => (until === null ? null : new Date(until).toISOString());

/**
 * Our own ceiling on paid calls. The router tells nobody the real balance, so we count each call
 * before it is made, in a store that outlives this process. No working store, no paid call. A store that
 * is empty has lost its count or is new; we cannot tell, so it is closed until a person opens it. It counts
 * calls, not credits: the price of a route is not published. The gate (gate.ts) says how many may be on their way at once.
 */
export class Credits {
  readonly #store: CountStore;
  readonly #limits: CreditLimits;
  readonly #now: () => number;
  readonly #gate: Gate | null;

  constructor(store: CountStore, limits: CreditLimits, now: () => number = Date.now, gate: GateLimits | null = null) {
    this.#gate = gate && new Gate(store, gate, now);
    this.#store = store;
    this.#limits = limits;
    this.#now = now;
  }

  /** Throws when no person has opened this count, or when it was lost since. */
  async #mustBeOpen(): Promise<void> {
    if ((await this.#store.read(OPEN)) !== undefined) return;
    const { howToOpen } = this.#store;
    throw new ClosedCount("The count is not open.", howToOpen
      ? `no count of limited lookups is open on this computer, so none is made. To open it, run ${howToOpen}`
      : "our count of limited lookups is empty, so none is made until we have opened it again");
  }

  /** `larger` asks for a comparison or a website search, which must leave a part for plain names. */
  async left(larger = false): Promise<Allowance> {
    try {
      await this.#mustBeOpen();
      const rest = await this.#gate?.resting();
      if (rest) return { left: 0, why: rest.why };
      const { left, why } = await this.#least(larger);
      return { left, why: left === 0 ? why : null };
    } catch (error) {
      return { left: 0, why: whyClosed(error) };
    }
  }

  /** When the limit that is nearest gives room again, as an ISO time. Null when nobody knows. */
  async startsAgain(larger = false): Promise<string | null> {
    try {
      await this.#mustBeOpen();
      return timeOf(((await this.#gate?.resting()) ?? (await this.#least(larger))).until);
    } catch {
      return null;
    }
  }

  /** Waits for a turn, for `waitMs` at most, and counts one call. Throws when none may be made, and then nothing is counted. */
  async begin(larger = false, waitMs = 0): Promise<PaidCall> {
    let slot: number | null = null;
    try {
      await this.#mustBeOpen();
      slot = (await this.#gate?.enter(waitMs)) ?? null;
    } catch (error) {
      throw error instanceof CallError ? error : stop(whyClosed(error));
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
    const room = await Promise.all(this.#counters(larger).map(async (c) => ({ ...c, left: Math.max(0, c.most - ((await this.#store.read(c.key)) ?? 0)) })));
    // Of two that are full the one that ends later decides.
    return room.reduce((a, b) => (b.left < a.left || (b.left === a.left && b.until === null) ? b : a));
  }

  /** Counts one call, or throws when no more may be made. */
  async spend(larger = false): Promise<void> {
    let full: Limit | null;
    try {
      await this.#mustBeOpen();
      const counters = this.#counters(larger);
      full = (await takeFrom(this.#store, counters, 1)) as Limit | null;
      // Looked at again once the call is counted. A store that was emptied before that has no mark now; one that
      // is emptied later had this call in its count. So no moment is left in which a wipe gives a call away.
      if (!full) await this.#mustBeOpen();
    } catch (error) {
      throw stop(whyClosed(error));
    }
    if (full) throw stop(full.why, timeOf(full.until));
  }

  /** The router refused a call that was already counted. Without a working count nothing is given back. */
  async giveBack(): Promise<void> {
    try {
      await this.#mustBeOpen();
      for (const { key, until } of this.#counters(false)) await this.#store.add(key, -1, until);
    } catch {
      // Too high a count is safe.
    }
  }

  /** One count for all. Larger work only stops earlier in it, so what is kept for plain names is always there. */
  #counters(larger: boolean): Limit[] {
    const { daily, event } = this.#limits;
    const why = (all: string, end = "") => `${larger && this.#kept > 0 ? `the limited lookups that comparisons and website searches may use ${all} are used up` : `the limited lookups ${all} are used up`}${end}`;
    return [
      { ...dayCount(this.#now()), most: this.#room(daily, larger), why: why("today", "; they start again at midnight UTC") },
      { key: EVENT, most: this.#room(event, larger), until: null, why: why("in this event") },
    ];
  }

  get #kept() {
    return this.#limits.plain ?? 0;
  }
  #room = (most: number, larger: boolean) => (larger ? Math.max(0, most - this.#kept) : most);
}

const whyClosed = (error: unknown) => (error instanceof ClosedCount ? error.said : "the store that counts limited lookups does not answer, so none is made until it does");
const stop = (why: string, startsAgain: string | null = null) => Object.assign(new CallError("budget", why), { startsAgain });
