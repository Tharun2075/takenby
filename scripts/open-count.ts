/**
 * Opens the count of paid calls. Only a person runs this, once for each new or lost store:
 *
 *   npm run open-count -- --used 0
 *   npm run open-count -- --used 153 --today 0 --store
 *
 * `--used` is how many paid calls were made in the whole event so far, and `--today` how many of them
 * today. `--store` asks for the address of an outside store and does not show what is typed, because the address
 * holds a password. The app never does this by itself: it cannot tell an emptied store from a new one.
 */
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { parseArgs } from "node:util";
import { type CountStore, countStore, RedisCounts } from "../src/counts.ts";
import { dayCount, EVENT, OPEN } from "../src/credits.ts";

export class NotOpened extends Error {}
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** When a running server counts all the time, the numbers change between reading and writing. */
const MOST_TRIES = 100;
const UNKNOWN = "The store of counts did not answer in time, so it is not known whether the count is open now. Run the command again: when it is open, it says so.";

/**
 * Writes the numbers and the mark in one step, and only if nobody changed them since they were read. So of two people
 * at the same moment the second sees what the first one wrote, and the higher number stands. After `restMs` it reads
 * again, and gives what is counted then.
 */
export async function openCount(store: CountStore, used: number, today?: number, now: number = Date.now(), restMs = 0): Promise<{ used: number; today: number }> {
  if (![used, today ?? 0].every((n) => Number.isSafeInteger(n) && n >= 0)) throw new NotOpened("Give whole numbers, 0 or more.");
  if (today !== undefined && today > used) throw new NotOpened("--today is a part of --used, so it cannot be more.");
  const day = dayCount(now);
  for (let tries = 0; tries < MOST_TRIES; tries++) {
    const mark = await store.read(OPEN);
    const event = await store.read(EVENT);
    const ofDay = await store.read(day.key);
    if ([mark, event, ofDay].some(Number.isNaN)) throw new NotOpened(`This store holds something else than a number in ${OPEN}, ${EVENT} or ${day.key}. Look at them, delete them there, and run the command again.`);
    const before = Math.max(0, event ?? 0);
    const dayBefore = Math.max(0, ofDay ?? 0);
    // A mark without its number is a count that was lost, so it is not open.
    if (mark !== undefined && event !== undefined && event >= 0 && used <= before) throw new NotOpened(`A count is open already, with ${before} paid calls used. It can only be set to a higher number.`);
    if (used < before) throw new NotOpened(`This store still holds a count of ${before} paid calls. Give at least that number.`);
    // Without --today, calls that this store does not know may all have been made today.
    const dayUsed = Math.max(dayBefore, today ?? dayBefore + used - before);
    try {
      const done = await store.replace([
        { key: EVENT, from: event, to: used, until: null },
        { key: day.key, from: ofDay, to: dayUsed, until: day.until },
        // Another mark each time, so that no call from before takes itself off the new number.
        { key: OPEN, from: mark, to: Math.max(Date.now(), (mark ?? 0) + 1), until: null },
      ]);
      if (!done) {
        await pause(Math.random() * 10);
        continue;
      }
      if (restMs > 0) await pause(restMs);
      const stands = await store.read(EVENT);
      const dayStands = await store.read(day.key);
      if (stands !== undefined && stands >= used) return { used: stands, today: dayStands ?? dayUsed };
      await store.release(OPEN);
      throw new NotOpened(`The store lost the number: it holds ${stands ?? "none"} now, not ${used}. So the count is closed. Look at the store, and run the command again.`);
    } catch (error) {
      throw error instanceof NotOpened || (error as { said?: string }).said !== undefined ? error : new NotOpened(UNKNOWN);
    }
  }
  throw new NotOpened("The numbers in the store changed all the time, so nothing was opened. Run the command again.");
}

const number = (text: string | undefined) => (text === undefined ? undefined : /^\d+$/.test(text) ? Number(text) : NaN);

/** Reads one line without showing it. */
export async function askAddress(): Promise<string> {
  // From here on the terminal shows nothing that is typed. Only then is the address asked for.
  const lines = createInterface({ input: process.stdin, output: new Writable({ write: (_text, _encoding, done) => done() }), terminal: process.stdin.isTTY === true });
  process.stdout.write("Address of the store (nothing is shown while you paste it): ");
  const address = await new Promise<string>((resolve) => {
    lines.once("line", resolve);
    lines.once("close", () => resolve(""));
  });
  lines.close();
  process.stdout.write("\n");
  return address.trim();
}

async function main(): Promise<void> {
  let store: CountStore | undefined;
  try {
    const { values } = parseArgs({ options: { used: { type: "string" }, today: { type: "string" }, store: { type: "boolean" } } });
    if (values.used === undefined) throw new NotOpened("Say how many paid calls were already made: npm run open-count -- --used 0");
    const address = values.store ? await askAddress() : undefined;
    if (address === "") throw new NotOpened("No address was given, so nothing was opened.");
    store = countStore(address === undefined ? process.env : { COUNT_STORE_URL: address });
    // The connection takes a moment. A store that is down is told below.
    if (store instanceof RedisCounts) await store.ready();
    // Somebody who opens it at this same moment is done within the pause, so both are told the same number.
    const now = await openCount(store, number(values.used)!, number(values.today), undefined, 500);
    console.log(`The count is open: ${now.used} paid calls used in the event, ${now.today} of them today. A running server sees it at its next check.`);
  } catch (error) {
    // Only our own words: another message may hold the address of the store.
    const own = error instanceof NotOpened || (error as { said?: string }).said !== undefined;
    console.error(own ? (error as Error).message : (error as { code?: string }).code?.startsWith("ERR_PARSE_ARGS") ? "Use --used <number>, --today <number> if you know it, and --store to be asked for the address of an outside store." : "The store of counts does not answer, so nothing was opened. Look at its address (COUNT_STORE_URL), and whether the store lets this computer in.");
    process.exitCode = 1;
  } finally {
    if (store instanceof RedisCounts) store.close();
  }
}

if (import.meta.main ?? process.argv[1]?.endsWith("open-count.ts")) await main();
