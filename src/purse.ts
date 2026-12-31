/**
 * Who pays for a call. Every call that costs something is counted just before it is made, for the
 * visitor and for the day. The six checks of a single name may use all that is left. Larger work,
 * which is a comparison, or finding and searching websites, must leave a part for plain names.
 */
import type { Credits, PaidCall } from "./credits.ts";
import { CallError } from "./reliability.ts";
import type { VisitorLimit } from "./visitors.ts";

export interface Spender {
  /** Waits for a turn, for `waitMs` at most, and counts one call. Throws when none may be made. `keep` is the number of last failures it may not use up. */
  begin(waitMs: number, keep?: number): Promise<PaidCall>;
  /** The call went through, but its answer was of no use. */
  broke(): Promise<void>;
  mayTryAgain(): Promise<boolean>;
}
/** `checks` pays for the six checks and their follow-ups, `sites` for all that has to do with websites. */
export interface Purse { checks: Spender; sites: Spender }

type SomeCredits = Partial<Pick<Credits, "begin" | "broke" | "mayTryAgain" | "resting">>;

/** Counts only in the server's own limit. */
export const spenderOf = (credits: SomeCredits | undefined, larger = false): Spender => ({
  begin: async (waitMs, keep) => (await credits?.begin?.(larger, waitMs, keep)) ?? { end: async () => {} },
  broke: async () => credits?.broke?.(),
  mayTryAgain: async () => (await credits?.mayTryAgain?.()) ?? true,
});

function forVisitor(visitor: string, limit: VisitorLimit, credits: SomeCredits | undefined, larger: boolean): Spender {
  const all = spenderOf(credits, larger);
  return {
    ...all,
    async begin(waitMs, keep) {
      const wait = await limit.take(visitor, 1, larger);
      if (wait > 0) {
        // When paid calls rest for everybody, a new share at midnight would not help, so that is what is said.
        const rest = (await credits?.resting?.(larger)) ?? { why: limit.why(larger), startsAgain: limit.startsAgain() };
        throw Object.assign(new CallError("budget", rest.why), { startsAgain: rest.startsAgain });
      }
      let call: PaidCall;
      try {
        call = await all.begin(waitMs, keep);
      } catch (error) {
        await limit.add(visitor, -1);
        throw error;
      }
      return { end: async (how) => {
        if (how === "not_run" || how === "empty") await limit.add(visitor, -1);
        await call.end(how);
      } };
    },
  };
}

export function purseOf(visitor: string, limit: VisitorLimit, credits: SomeCredits | undefined, comparing: boolean): Purse {
  const larger = forVisitor(visitor, limit, credits, true);
  return { checks: comparing ? larger : forVisitor(visitor, limit, credits, false), sites: larger };
}

/** Pays for nothing. So all names of a comparison miss the same checks, and none of them more than another. */
export function closedPurse(why: string, startsAgain: string | null): Purse {
  const closed: Spender = {
    async begin() {
      throw Object.assign(new CallError("budget", why), { startsAgain });
    },
    async broke() {},
    mayTryAgain: async () => false,
  };
  return { checks: closed, sites: closed };
}
