import { type Counter, type CountStore, DamagedCount, takeFrom } from "./counts.ts";
import { CallError } from "./reliability.ts";

const DAY = 86_400_000;
/** Without a count to rest on, no setting allows more than this. */
export const MOST_AT_START = 3;

export interface CreditLimits {
  /** Paid calls in one UTC day, and in the whole event. */
  daily: number;
  event: number;
  /** Paid calls when the count is lost or cannot be reached. At most 3, whatever is set. */
  atStart: number;
  /** The UTC day, such as "2026-12-30", on which an empty store is known to be new and not a lost one. */
  firstDay?: string | undefined;
}

/** What may still be spent, and why it is little. */
export interface Allowance { left: number; why: string | null }
type Limit = Counter & { why: string };
const timeOf = (until: number | null) => (until === null ? null : new Date(until).toISOString());

/**
 * Our own ceiling on paid calls. The router tells nobody the real balance, so we count each call
 * before it is made, in a store that outlives this process. A store that is empty has lost its
 * count, or is new; we cannot tell, so that day gets only the small allowance. One credit per call
 * is an assumption: the price of a route is not published.
 */
export class Credits {
  readonly #store: CountStore;
  readonly #limits: CreditLimits;
  readonly #now: () => number;
  /** Spent by this process while the store did not answer. It never starts again. */
  #unseen = 0;

  constructor(store: CountStore, limits: CreditLimits, now: () => number = Date.now) {
    this.#store = store;
    this.#limits = { ...limits, atStart: Math.min(limits.atStart, MOST_AT_START) };
    this.#now = now;
  }

  async left(): Promise<Allowance> {
    try {
      const { left, why } = await this.#least();
      return { left, why: left === 0 || why === this.#lost() ? why : null };
    } catch (error) {
      if (error instanceof DamagedCount) return { left: 0, why: DAMAGED };
      return { left: Math.max(0, this.#atMost() - this.#unseen), why: this.#away() };
    }
  }

  /** When the limit that is nearest gives room again, as an ISO time. Null when nobody knows. */
  async startsAgain(): Promise<string | null> {
    return this.#least().then(({ until }) => timeOf(until), () => null);
  }

  /** The limit with the least room. */
  async #least(): Promise<Limit & { left: number }> {
    const room = await Promise.all((await this.#counters()).map(async (c) => ({ ...c, left: Math.max(0, c.most - ((await this.#store.read(c.key)) ?? 0)) })));
    // Of two that are full the one that ends later decides.
    return room.reduce((a, b) => (b.left < a.left || (b.left === a.left && b.until === null) ? b : a));
  }

  /** Counts one credit, or throws when no more may be spent. */
  async spend(): Promise<void> {
    let full: Limit | null;
    try {
      full = (await takeFrom(this.#store, await this.#counters(), 1)) as Limit | null;
    } catch (error) {
      if (error instanceof DamagedCount) throw stop(DAMAGED);
      if (this.#unseen >= this.#atMost()) throw stop(this.#away());
      this.#unseen++;
      return;
    }
    if (full) throw stop(full.why, timeOf(full.until));
  }

  /** The router refused a call that was already counted. When the store is away, the call stays counted. */
  async giveBack(): Promise<void> {
    try {
      for (const { key, until } of await this.#counters()) await this.#store.add(key, -1, until);
    } catch {
      // Too high a count is safe.
    }
  }

  async #counters(): Promise<Limit[]> {
    const now = this.#now();
    const day = new Date(now).toISOString().slice(0, 10);
    const today = Math.floor(now / DAY);
    const until = (today + 1) * DAY;
    const since = await this.#store.first("takenby:since", day === this.#limits.firstDay ? today - 1 : today);
    return [
      ...(since >= today ? [{ key: `takenby:start:${day}`, most: this.#limits.atStart, until, why: this.#lost() }] : []),
      { key: `takenby:day:${day}`, most: this.#limits.daily, until, why: `our limit of ${this.#limits.daily} paid calls a day is reached; paid searches rest until midnight UTC` },
      { key: "takenby:event", most: this.#limits.event, until: null, why: `our limit of ${this.#limits.event} paid calls for the whole event is reached; paid searches rest` },
    ];
  }

  #atMost = () => Math.min(this.#limits.atStart, this.#limits.daily, this.#limits.event);
  #lost = () => `the count of paid calls is new or was lost in a restart, so only ${this.#limits.atStart} may be made; paid searches rest until midnight UTC`;
  #away = () => `the store that counts paid calls does not answer, so only ${this.#atMost()} may be made; paid searches rest until it does`;
}

const DAMAGED = "the count of paid calls cannot be read or written; paid searches rest until somebody has looked at it";
const stop = (why: string, startsAgain: string | null = null) => Object.assign(new CallError("budget", why), { startsAgain });
