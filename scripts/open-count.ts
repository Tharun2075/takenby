/**
 * Opens the count of paid calls. Only a person runs this, once for each new or lost store:
 *
 *   npm run open-count -- --used 0
 *   COUNT_STORE_URL=rediss://... npm run open-count -- --used 153 --today 0
 *
 * `--used` is how many paid calls were made in the whole event so far, and `--today` how many of them
 * today. The app never does this by itself: it cannot tell an emptied store from a new one.
 */
import { parseArgs } from "node:util";
import { type CountStore, countStore, RedisCounts } from "../src/counts.ts";
import { dayCount, EVENT, OPEN } from "../src/credits.ts";

export class NotOpened extends Error {}

/**
 * Writes the numbers first and the mark last, so a count is never open with too low a number. Two people at
 * the same moment can at worst add up to too high a number. Gives what is counted now.
 */
export async function openCount(store: CountStore, used: number, today?: number, now: number = Date.now()): Promise<{ used: number; today: number }> {
  if (![used, today ?? 0].every((n) => Number.isSafeInteger(n) && n >= 0)) throw new NotOpened("Give whole numbers, 0 or more.");
  if (today !== undefined && today > used) throw new NotOpened("--today is a part of --used, so it cannot be more.");
  const day = dayCount(now);
  const open = (await store.read(OPEN)) !== undefined;
  const before = Math.max(0, (await store.read(EVENT)) ?? 0);
  const dayBefore = Math.max(0, (await store.read(day.key)) ?? 0);
  if (open && used <= before) throw new NotOpened(`A count is open already, with ${before} paid calls used. It can only be set to a higher number.`);
  if (used < before) throw new NotOpened(`This store still holds a count of ${before} paid calls. Give at least that number.`);
  // Without --today, calls that this store does not know may all have been made today.
  const dayUsed = Math.max(dayBefore, today ?? dayBefore + used - before);
  await store.add(EVENT, used - ((await store.read(EVENT)) ?? 0), null);
  await store.add(day.key, dayUsed - ((await store.read(day.key)) ?? 0), day.until);
  if (!open && !(await store.claim(OPEN, null))) throw new NotOpened("Somebody else opened it at this moment. Start the server to see what is counted.");
  return { used, today: dayUsed };
}

const number = (text: string | undefined) => (text === undefined ? undefined : /^\d+$/.test(text) ? Number(text) : NaN);

async function main(): Promise<void> {
  let store: CountStore | undefined;
  try {
    const { values } = parseArgs({ options: { used: { type: "string" }, today: { type: "string" } } });
    if (values.used === undefined) throw new NotOpened("Say how many paid calls were already made: npm run open-count -- --used 0");
    store = countStore(process.env);
    // The connection takes a moment. A store that is down is told below.
    if (store instanceof RedisCounts) await store.ready();
    const now = await openCount(store, number(values.used)!, number(values.today));
    console.log(`The count is open: ${now.used} paid calls used in the event, ${now.today} of them today. A running server sees it at its next check.`);
  } catch (error) {
    // Only our own words: another message may hold the address of the store.
    const own = error instanceof NotOpened || (error as { said?: string }).said !== undefined;
    console.error(own ? (error as Error).message : (error as { code?: string }).code?.startsWith("ERR_PARSE_ARGS") ? "Use --used <number>, and --today <number> if you know it." : "The store of counts does not answer, so nothing was opened. Look at COUNT_STORE_URL, and whether the store lets this computer in.");
    process.exitCode = 1;
  } finally {
    if (store instanceof RedisCounts) store.close();
  }
}

if (import.meta.main ?? process.argv[1]?.endsWith("open-count.ts")) await main();
