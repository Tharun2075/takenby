/**
 * Who pays for a call. Every call that costs something is counted just before it is made, for the
 * visitor and for the day. The six checks of a single name may use all that is left. Larger work,
 * which is a comparison, or finding and searching websites, must leave a part for plain names.
 */
import type { Credits, PaidCall } from "./credits.ts";
import { LEFT_FREE, NOT_FOR_STEP } from "./gate.ts";
import { CallError } from "./reliability.ts";
import type { VisitorLimit } from "./visitors.ts";

export interface Spender {
  /** Waits for a turn, for `waitMs` at most, and counts one call. Throws when none may be made. `keep` is the number of last failures it may not use up, `free` that of the places it leaves to others. */
  begin(waitMs: number, keep?: number, free?: number): Promise<PaidCall>;
  /** The call went through, but its answer was of no use. */
  broke(): Promise<void>;
  mayTryAgain(): Promise<boolean>;
  /** Why none can be made whoever asks, and when that ends. Null when one may. It counts nothing. */
  resting?(): Promise<Rest | null>;
}
interface Rest { why: string; startsAgain: string | null }
/** `checks` pays for the six checks and their follow-ups, `sites` for all that has to do with websites. */
export interface Purse { checks: Spender; sites: Spender }

type SomeCredits = Partial<Pick<Credits, "begin" | "broke" | "mayTryAgain" | "resting">>;

/** Counts only in the server's own limit. */
export const spenderOf = (credits: SomeCredits | undefined, larger = false): Spender => ({
  begin: async (waitMs, keep, free) => (await credits?.begin?.(larger, waitMs, keep, free)) ?? { end: async () => {} },
  broke: async () => credits?.broke?.(),
  mayTryAgain: async () => (await credits?.mayTryAgain?.()) ?? true,
  resting: async () => (await credits?.resting?.(larger)) ?? null,
});

function forVisitor(visitor: string, limit: VisitorLimit, credits: SomeCredits | undefined, larger: boolean): Spender {
  const all = spenderOf(credits, larger);
  return {
    ...all,
    resting: async () => (await all.resting!()) ?? ((await limit.left(visitor, larger)) > 0 ? null : { why: limit.why(larger), startsAgain: limit.startsAgain() }),
    async begin(waitMs, keep, free) {
      const wait = await limit.take(visitor, 1, larger);
      if (wait > 0) {
        // When paid calls rest for everybody, a new share at midnight would not help, so that is what is said.
        const rest = (await credits?.resting?.(larger)) ?? { why: limit.why(larger), startsAgain: limit.startsAgain() };
        throw Object.assign(new CallError("budget", rest.why), { startsAgain: rest.startsAgain });
      }
      let call: PaidCall;
      try {
        call = await all.begin(waitMs, keep, free);
      } catch (error) {
        await limit.add(visitor, -1);
        throw error;
      }
      return { end: async (how, sent) => {
        if (how === "not_run" || how === "empty") await limit.add(visitor, -1);
        await call.end(how, sent);
      } };
    },
  };
}

export function purseOf(visitor: string, limit: VisitorLimit, credits: SomeCredits | undefined, comparing: boolean): Purse {
  const larger = forVisitor(visitor, limit, credits, true);
  return { checks: comparing ? larger : forVisitor(visitor, limit, credits, false), sites: larger };
}

/**
 * Pays for a step that the app begins by itself: `most` calls and no more, second tries included, and none after `stop`. It
 * leaves some of the places and of the failures that fit to those who asked for something. Whoever waits for the same
 * answer may still ask for it, so whatever stops this purse is said as a limit of its own.
 */
export function stepPurse(sites: Spender, most: number, /** The last failures and the places that it leaves to others. */ { keep: own = NOT_FOR_STEP, free = LEFT_FREE }: { keep?: number; free?: number } = {}): Purse & { stop: () => void } {
  let begun = 0;
  let stopped = false;
  const refuse = (why: string) => Object.assign(new CallError("budget", why), { onlyThis: true });
  const mustGoOn = () => { if (stopped) throw refuse("the visitor went on to something else"); };
  const spender: Spender = {
    ...sites,
    async begin(waitMs, keep = 0) {
      mustGoOn();
      if (begun >= most) throw refuse(`this search may make ${most} limited ${most === 1 ? "lookup at most, and it is" : "lookups at most, and they are"} used up`);
      begun++;
      let call: PaidCall;
      try {
        call = await sites.begin(waitMs, Math.max(keep, own), free);
      } catch (error) {
        begun--;
        throw error instanceof CallError && error.kind === "busy" ? refuse(error.message) : error;
      }
      if (stopped) await call.end("not_run");
      mustGoOn();
      return call;
    },
    mayTryAgain: async () => !stopped && begun < most && sites.mayTryAgain(),
  };
  return { checks: spender, sites: spender, stop: () => { stopped = true; } };
}

/** Pays for nothing. So all names of a comparison miss the same checks, and none of them more than another. */
export function closedPurse(why: string, startsAgain: string | null): Purse {
  const closed: Spender = {
    async begin() {
      throw Object.assign(new CallError("budget", why), { startsAgain });
    },
    async broke() {},
    mayTryAgain: async () => false,
    resting: async () => ({ why, startsAgain }),
  };
  return { checks: closed, sites: closed };
}
