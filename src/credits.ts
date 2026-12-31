import { ClosedCount, type Counter, type CountStore, giveBackTo, type Guard, notOpen, takeFrom } from "./counts.ts";
import { type Ended, Gate, type GateLimits } from "./gate.ts";
import { Outage } from "./outage.ts";
import { CallError } from "./reliability.ts";

const DAY = 86_400_000;
/** The mark that a person has opened this count, another one each time. Only scripts/open-count.ts writes it, never the app. */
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
export interface PaidCall { end(how: Ended, /** As in outage.ts. */ sent?: number): Promise<void> }

/** What may still be spent, and why it is little. */
export interface Allowance { left: number; why: string | null; /** What we have to do about it. For /healthz, never for a visitor. */ order?: string }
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
  readonly #log: (text: string) => void;
  /** Whether the router itself is down. In the same store, so that every process knows it. */
  readonly outage: Outage;
  /** Why the count is closed, as it stands in the log already. */
  #told = "";
  /** Paid calls that wait for their turn or have it, and of which the end is not written down yet. */
  underWay = 0;

  constructor(store: CountStore, limits: CreditLimits, now: () => number = Date.now, gate: GateLimits | null = null, /** For our own log: why the count is closed and what to do, once each time. */ log: (text: string) => void = () => {}) {
    this.#log = log;
    this.#gate = gate && new Gate(store, gate, now);
    this.#store = store;
    this.outage = new Outage(store, now, log);
    this.#limits = limits;
    this.#now = now;
  }

  /**
   * Throws unless a person has opened this count and its number is still there. The mark alone proves nothing. Adding 0
   * shows in the same step that the store does count. Gives the mark.
   */
  async #mustBeOpen(): Promise<number> {
    const mark = await this.#store.read(OPEN);
    if (mark === undefined || !isCount(await this.#store.add(EVENT, 0, null, true))) throw notOpen(this.#store);
    this.#told = "";
    return mark;
  }
  /** What the page says. What we have to do about it goes to the log. */
  #whyClosed(error: unknown): { why: string; order?: string } {
    if (!(error instanceof ClosedCount) || !error.order) return { why: whyClosed(error) };
    if (this.#told !== error.message) this.#log(error.message);
    this.#told = error.message;
    return { why: error.said, order: error.order };
  }

  /** `larger` asks for a comparison or a website search, which must leave a part for plain names. */
  async left(larger = false): Promise<Allowance> {
    const { left, why, order } = await this.#nearest(larger);
    return { left, why: left === 0 ? why : null, ...(order && { order }) };
  }

  /** When the limit that is nearest gives room again, as an ISO time. Null when nobody knows. */
  async startsAgain(larger = false): Promise<string | null> {
    return timeOf((await this.#nearest(larger)).until);
  }

  /** Why no paid call may be made now, whoever asks, and when that ends. Null when one may. */
  async resting(larger = false): Promise<{ why: string; startsAgain: string | null } | null> {
    const { left, why, until } = await this.#nearest(larger);
    return left === 0 ? { why, startsAgain: timeOf(until) } : null;
  }

  /** Waits for a turn, for `waitMs` at most, and counts one call. Throws when none may be made, and then nothing is counted. `keep` and `free` as in the gate. */
  async begin(larger = false, waitMs = 0, keep = 0, free = 0): Promise<PaidCall> {
    let slot: number | null = null;
    // First, so that nobody waits for a turn that cannot come, and the reason is the one that ends last.
    const rest = await this.resting(larger);
    if (rest) throw stop(rest.why, rest.startsAgain);
    // From here on, because a place that was just taken must be given back before the app may stop.
    this.underWay++;
    try {
      slot = (await this.#gate?.enter(waitMs, keep, free)) ?? null;
    } catch (error) {
      this.underWay--;
      throw error instanceof CallError ? error : stop(whyClosed(error));
    }
    const leave = async (how: Ended, sent?: number) => {
      // When the store is away, the slot ends by itself.
      if (slot !== null) await this.#gate!.leave(slot, how, sent).catch(() => {});
      this.underWay--;
    };
    let giveBack: () => Promise<void>;
    try {
      giveBack = await this.spend(larger);
    } catch (error) {
      await leave("not_run");
      throw error;
    }
    return { end: async (how, sent) => {
      if (how === "not_run" || how === "empty") await giveBack();
      await leave(how, sent);
    } };
  }

  /** The call ended well, but its answer turned out to be of no use. */
  async broke(): Promise<void> {
    await this.#gate?.failed().catch(() => {});
  }

  /** As in the gate. Never throws. */
  async kept(keep: number): Promise<string | null> {
    return (await this.#gate?.kept(keep).catch(whyClosed)) ?? null;
  }

  async mayTryAgain(): Promise<boolean> {
    return (await this.#gate?.mayTryAgain().catch(() => false)) ?? true;
  }

  /** What leaves the least room. Of several the one that ends last, because nothing is made before that. Never throws. */
  async #nearest(larger: boolean): Promise<{ left: number; why: string; until: number | null; order?: string }> {
    try {
      await this.#mustBeOpen();
      const [day, event] = this.#counters(larger);
      const room = async (c: Limit) => ({ ...c, left: Math.max(0, c.most - ((await this.#store.add(c.key, 0, null, true)) ?? 0)) });
      const [ofEvent, rest, ofDay] = await Promise.all([room(event), this.#gate?.resting(), room(day)]);
      const all = [ofEvent, ...(rest ? [{ ...rest, left: 0 }] : []), ofDay];
      if (all.some(({ left }) => Number.isNaN(left))) throw notOpen(this.#store);
      return all.reduce((a, b) => (b.left < a.left || (b.left === a.left && (b.until ?? Infinity) > (a.until ?? Infinity)) ? b : a));
    } catch (error) {
      return { left: 0, ...this.#whyClosed(error), until: null };
    }
  }

  /**
   * Counts one call, or throws when no more may be made. What it gives takes the call off again, for one that the router
   * refused. A person may have set a new number since, which holds all calls or more: then nothing is taken off, because
   * too high a count is safe and too low a one is not.
   */
  async spend(larger = false): Promise<() => Promise<void>> {
    let full: Limit | null;
    const counters = this.#counters(larger);
    let guard: Guard;
    try {
      guard = { key: OPEN, is: await this.#mustBeOpen() };
      full = (await takeFrom(this.#store, counters, 1, guard)) as Limit | null;
      // Looked at again once the call is counted. A store that was emptied before that has no mark now; one that
      // is emptied later had this call in its count. So no moment is left in which a wipe gives a call away.
      if (!full) await this.#mustBeOpen();
    } catch (error) {
      throw stop(this.#whyClosed(error).why);
    }
    if (!full) return () => giveBackTo(this.#store, counters, 1, guard).catch(() => {});
    const rest = await this.resting(larger);
    throw rest ? stop(rest.why, rest.startsAgain) : stop(full.why, timeOf(full.until));
  }

  /** One count for all. Larger work only stops earlier in it, so what is kept for plain names is always there. */
  #counters(larger: boolean): [day: Limit, event: Limit] {
    const { daily, event } = this.#limits;
    const why = (all: string, end = "") => `${larger && this.#kept > 0 ? `the limited lookups that comparisons and website searches may use ${all} are used up` : `the limited lookups ${all} are used up`}${end}`;
    return [
      { ...dayCount(this.#now()), most: this.#room(daily, larger), why: why("today", "; they start again at midnight UTC") },
      { key: EVENT, most: this.#room(event, larger), until: null, opened: true, why: why("in this event") },
    ];
  }

  get #kept() {
    return this.#limits.plain ?? 0;
  }
  #room = (most: number, larger: boolean) => (larger ? Math.max(0, most - this.#kept) : most);
}

const isCount = (n: number | undefined) => n !== undefined && Number.isSafeInteger(n) && n >= 0;
export const NO_ANSWER = "the store that counts limited lookups does not answer, so none is made until it does";
const whyClosed = (error: unknown) => (error instanceof ClosedCount ? error.said : NO_ANSWER);
const stop = (why: string, startsAgain: string | null = null) => Object.assign(new CallError("budget", why), { startsAgain });
