/**
 * How many paid calls may be on their way at once, and when they must rest because too many failed.
 *
 * Why: on 30 December 2026 we were told, about another team's account, that each paid call puts a hold on the
 * balance until it is settled, and that a failed one keeps its hold for a day. We have not seen it on ours. So this
 * only makes sure that we would stay inside a set balance if it were so.
 *
 * All of it is kept in the store that every process shares. A call on its way holds a slot that ends by itself, so a
 * process that dies takes none with it.
 */
import { type CountStore, refusing } from "./counts.ts";
import { joinsRun } from "./outage.ts";
import { CallError } from "./reliability.ts";

export interface GateLimits {
  /** Paid calls on their way at the same moment, for the whole app. */
  atOnce: number;
  /** The balance that holds may use up. */
  balance: number;
}
export const GATE: GateLimits = { atOnce: 5, balance: 200 };
/** What one paid call would hold, in credits. We were told this and have not measured it. */
export const HOLD = 25;
export const HOUR = 3_600_000;
const KEPT_HOURS = 24;
/** Longer than any call may take, its time in the router included. */
const SLOT_MS = 30_000;
/** How long paid calls rest after the router said that no credits are left. */
export const EMPTY_MS = 10 * 60_000;
/** No second try when fewer failures than this are left. */
const FEW_LEFT = 3;
/** The last failures that calls to the companies services may not use up, so that one broken service does not stop the web questions of all. */
export const NOT_FOR_COMPANIES = 2;

/** The last failures that a step nobody asked for may not use up, and the places it leaves to those who did ask. */
export const NOT_FOR_STEP = 4;
export const LEFT_FREE = 2;

/** `silent`: a failure, because the router itself did not answer. All of one outage count as one. `refused`: a failure, because the service or the router denied us access. `not_run`: it was never sent. `empty`: refused, because no credits are left. */
export type Ended = "ok" | "failed" | "silent" | "refused" | "not_run" | "empty";
export interface Resting { why: string; until: number | null }
export type Hours = { hour: number; n: number }[];
const sumOf = (failures: Hours) => failures.reduce((sum, { n }) => sum + n, 0);
const stopped = ({ why, until }: Resting) => Object.assign(new CallError("budget", why), { startsAgain: until === null ? null : new Date(until).toISOString() });

export const NO_TURN = "too many checks were running at once, and its turn did not come in time";
/** With a small balance fewer fit than are to be kept. Then every one of them is kept, and no higher number is said. */
const lastOf = (keep: number, most: number) => (most === 1 ? "it is" : keep < most ? `the last ${keep === 1 ? "of them is" : `${keep} of them are`}` : most === 2 ? "both are" : `all ${most} are`);
/** The number is that of the failures we count, not of the lookups that failed: all of one outage are one. */
const countedSaid = (n: number) => `${n} failure${n === 1 ? "" : "s"} of limited lookups ${n === 1 ? "was" : "were"} counted in the last 24 hours`;
const AS_ONE = "an outage counts as one";
/** A failure is written down before its place is given back, so for a moment one lookup is in both counts. No number is said for what is running, only that something may be. */
const keptSaid = (failed: number, keep: number, most: number, mayRun = false) => (failed === 0 || most <= keep
  // Nothing failed, or so few fit that all are kept anyway. So a failure is not the reason. The number is what the balance leaves room for.
  ? `at most ${most} limited lookup${most === 1 ? "" : "s"} may fail in 24 hours${mayRun ? ", others may still have been running" : ""}, and ${lastOf(keep, most)} kept for ${keep >= NOT_FOR_STEP ? "what visitors ask for themselves" : "the web search"}`
  : `${countedSaid(failed)} (${AS_ONE}), ${mayRun ? "and others may still have been running, " : ""}so we keep the rest for other questions`);
const EMPTY = "our credits at the router are used up";

const slotKey = (i: number) => `takenby:slot:${i}`;
/** The failures of one hour are one number, forgotten as a whole when the last of them is a day old. */
export const failedIn = (hour: number) => ({ key: `takenby:failed:${hour}`, until: (hour + KEPT_HOURS + 1) * HOUR });
/** How many failed in the last 24 hours, by the hour. An hour is forgotten as a whole, so never too early. */
export async function failuresIn(store: CountStore, at: number): Promise<Hours> {
  const now = Math.floor(at / HOUR);
  const hours = Array.from({ length: KEPT_HOURS + 1 }, (_, i) => now - KEPT_HOURS + i);
  const failures = await Promise.all(hours.map(async (hour) => ({ hour, n: (await store.read(failedIn(hour).key)) ?? 0 })));
  if (failures.some(({ n }) => Number.isNaN(n))) throw refusing("not a number");
  return failures;
}
const OUT = "takenby:out";
/** Stands from the first refusal for lack of credits until a call has gone through again. */
const DOUBT = "takenby:doubt";

export class Gate {
  readonly #store: CountStore;
  readonly #limits: GateLimits;
  readonly #now: () => number;
  readonly #sleep: (ms: number) => Promise<void>;
  /** By the hour: the refusals that this process has written down, and whether the store has other failures too. A restart forgets it. */
  readonly #seen = new Map<number, { refused: number; others: boolean }>();

  constructor(store: CountStore, limits: GateLimits, now: () => number = Date.now, sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))) {
    this.#store = store;
    this.#limits = limits;
    this.#now = now;
    this.#sleep = sleep;
  }

  /** Calls whose holds fit into the balance. */
  get #most(): number {
    return Math.floor(this.#limits.balance / HOLD);
  }

  #failures(): Promise<Hours> {
    return failuresIn(this.#store, this.#now());
  }
  /** More failures that fit before paid calls rest. */
  async #failuresLeft(): Promise<number> {
    return this.#most - sumOf(await this.#failures());
  }

  /** Whether so many failed that no more fit. */
  #tooMany(failures: Hours): Resting | null {
    const all = sumOf(failures);
    if (all + 1 <= this.#most) return null;
    // It opens again when enough of the oldest are forgotten.
    let left = all;
    const last = failures.find(({ n }) => (left -= n) + 1 <= this.#most);
    // Then the balance is too small for a single one, whatever happened before.
    if (this.#most < 1) return { why: "the balance set for this server leaves no room for a limited lookup, so none is sent", until: null };
    return { why: `${countedSaid(all)}${this.#allRefused(failures) ? `, ${all === 1 ? "" : "all of them "}because the paid services or the router refused us` : ` (${AS_ONE})`}, so we send no more until ${all === 1 ? "it is" : "some of them are"} a day old`, until: last && all > 0 ? (last.hour + KEPT_HOURS + 1) * HOUR : null };
  }
  /** Whether this process has seen every one of these failures, and each was a refusal. */
  #allRefused(failures: Hours): boolean {
    return sumOf(failures) > 0 && failures.every(({ hour, n }) => {
      const seen = this.#seen.get(hour);
      return n === 0 || (seen !== undefined && !seen.others && n <= seen.refused);
    });
  }
  /** Throws when a call that may not use up the last `keep` failures cannot start. The reason comes from the same reading as the number. Gives how many failed. */
  #mustFit(failures: Hours, keep: number): number {
    const rest = this.#tooMany(failures);
    if (rest) throw stopped(rest);
    const failed = sumOf(failures);
    if (this.#most - failed <= keep) throw Object.assign(new CallError("budget", keptSaid(failed, keep, this.#most)), { onlyThis: true });
    return failed;
  }

  /** Why no paid call may be made now, whoever asks. Null when they may. */
  async resting(): Promise<Resting | null> {
    if ((await this.#store.read(OUT)) !== undefined) return { why: EMPTY, until: null };
    return this.#tooMany(await this.#failures());
  }

  /** Why a call that may not use up the last `keep` failures cannot start now. Null when it can. */
  async kept(keep: number): Promise<string | null> {
    const rest = await this.resting();
    if (rest) return rest.why;
    const failed = sumOf(await this.#failures());
    return this.#most - failed <= keep ? keptSaid(failed, keep, this.#most) : null;
  }

  /**
   * Waits for a free slot, for `waitMs` at most. Gives the slot, or throws when paid calls rest or no turn came.
   * It starts only when more than `keep` failures would still fit, the calls on their way counted as failures, and
   * leaves the last `free` slots to others.
   */
  async enter(waitMs: number, keep = 0, free = 0): Promise<number> {
    const end = performance.now() + waitMs;
    for (;;) {
      const rest = await this.resting();
      if (rest) throw stopped(rest);
      // After a refusal for lack of credits a single call finds out whether there are some again.
      const doubt = (await this.#store.read(DOUBT)) !== undefined;
      // Another failure may have been written down since the look above.
      const failuresLeft = this.#most - this.#mustFit(await this.#failures(), keep);
      const all = doubt ? 1 : Math.min(this.#limits.atOnce, failuresLeft);
      const room = Math.min(all - free, failuresLeft - keep);
      // With less room than others have, it looks first, so that it never stands in their way.
      const underWay = room < all ? await this.#underWay() : 0;
      const slot = underWay < room ? await this.#take(room) : null;
      // A failure that came in meanwhile leaves less room.
      if (slot !== null && (await this.#underWay()) <= (await this.#failuresLeft()) - keep) return slot;
      if (slot !== null) await this.#store.release(slotKey(slot));
      if (performance.now() >= end) {
        // The reason is that of this moment, not that of the last look.
        const failed = this.#mustFit(await this.#failures(), keep);
        const others = await this.#underWay();
        const isKept = others >= this.#most - failed - keep && others < (doubt ? 1 : Math.min(this.#limits.atOnce, this.#most - failed));
        throw new CallError("busy", isKept ? keptSaid(failed, keep, this.#most, others > 0) : NO_TURN);
      }
      await this.#sleep(Math.min(100 + Math.random() * 100, Math.max(1, end - performance.now())));
    }
  }

  async #underWay(): Promise<number> {
    const taken = await Promise.all(Array.from({ length: this.#limits.atOnce }, (_, k) => this.#store.read(slotKey(k))));
    return taken.filter((t) => t !== undefined).length;
  }
  async #take(room: number): Promise<number | null> {
    for (let i = 0; i < room; i++) {
      if (!(await this.#store.claim(slotKey(i), this.#now() + SLOT_MS))) continue;
      // A slot above may still be taken from a time when there was more room.
      if ((await this.#underWay()) <= room) return i;
      await this.#store.release(slotKey(i));
      return null;
    }
    return null;
  }

  /** Gives the slot back, and remembers a failure. `sent` as in outage.ts. */
  async leave(slot: number, how: Ended, sent?: number): Promise<void> {
    if (how === "silent" && !(await joinsRun(this.#store, sent))) await this.failed();
    if (how === "failed" || how === "refused") await this.failed(how === "refused");
    if (how === "empty") {
      // All paid calls rest, and then one is tried.
      await this.#store.claim(DOUBT, null);
      await this.#store.claim(OUT, this.#now() + EMPTY_MS);
    }
    // Whatever came back, the router ran it, so there are credits.
    if (how === "ok" || how === "failed" || how === "silent" || how === "refused") await this.#store.release(DOUBT);
    await this.#store.release(slotKey(slot));
  }

  async failed(refused = false): Promise<void> {
    const hour = Math.floor(this.#now() / HOUR);
    for (const old of this.#seen.keys()) if (old < hour - KEPT_HOURS) this.#seen.delete(old);
    const seen = this.#seen.get(hour) ?? { refused: 0, others: false };
    this.#seen.set(hour, seen);
    if (refused) seen.refused++;
    else seen.others = true;
    const { key, until } = failedIn(hour);
    const total = await this.#store.add(key, 1, until).catch((error: unknown) => {
      seen.others = true;
      throw error;
    });
    // With more than this process wrote, some are from before its start, and nobody knows what they were.
    if (total === undefined || total > seen.refused) seen.others = true;
  }

  /** A second try may fail too, so near the limit there is none. */
  async mayTryAgain(): Promise<boolean> {
    return (await this.#failuresLeft()) >= FEW_LEFT;
  }
}
