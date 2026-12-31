/**
 * Takes failed calls out of the count of failures before they are a day old. Only a person runs this, after a service
 * refused us, the access is repaired and the dashboard shows that these calls hold no credits:
 *
 *   npm run release-failed
 *   npm run release-failed -- --hour 2026-12-31T05 --failed 8 --who Ada --why "the key had expired" \
 *     --balance-before 180 --balance-now 179 --went-through 2 --store
 *
 * Without arguments it lists the failed calls by hour, and what was released before. `--hour` is one of that list, in UTC.
 * The balances are those of the dashboard, before the failures and now, and `--went-through` is how many paid calls were
 * answered in between. `--store` asks for the address of an outside store, as scripts/open-count.ts does. The app never
 * runs this, and it changes no count of paid calls.
 */
import { parseArgs } from "node:util";
import { type CountStore, countStore, RedisCounts } from "../src/counts.ts";
import { failedIn, failuresIn, GATE, HOLD, HOUR } from "../src/gate.ts";
import { askAddress } from "./open-count.ts";

export class NotReleased extends Error {}
/** What a paid call that went through costs, in credits. We measured it on 30 December 2026. */
const COST = 0.5;
/** How often it was released. The records stand beside it, and none of them ends. */
const RELEASED = "takenby:released";
const recordKey = (i: number) => `${RELEASED}:${i}`;
/** Calls that fail all the time change the number between reading and writing. */
const MOST_TRIES = 100;
const MOST_LETTERS = 200;

export interface Release { hour: string; failed: number; who: string; why: string; balanceBefore: number; balanceNow: number; wentThrough: number }
export interface Released extends Release { at: string }

/** "2026-12-31T05", in UTC. */
const nameOf = (hour: number) => new Date(hour * HOUR).toISOString().slice(0, 13);
const whole = (n: number) => Number.isSafeInteger(n) && n >= 0;
const calls = (n: number, what: string) => `${n} ${what} call${n === 1 ? "" : "s"}`;

/** Looks at what was given, without the store. */
function mustBeWhole({ hour, failed, who, why, balanceBefore, balanceNow, wentThrough }: Release): void {
  if (!/^\d{4}-\d\d-\d\dT\d\d$/.test(hour) || Number.isNaN(Date.parse(`${hour}:00Z`))) throw new NotReleased("Give --hour as the list has it, such as 2026-12-31T05. It is in UTC.");
  if (!whole(failed) || failed === 0) throw new NotReleased("Give --failed as a whole number, 1 or more.");
  for (const [option, said] of [["--who", who], ["--why", why]] as const) {
    if (!said.trim() || said.length > MOST_LETTERS || /\p{Cc}/u.test(said)) throw new NotReleased(`Say ${option} in one line of at most ${MOST_LETTERS} letters.`);
  }
  if (![balanceBefore, balanceNow, wentThrough].every(whole)) throw new NotReleased("Give --balance-before, --balance-now and --went-through as whole numbers, 0 or more. The dashboard shows whole credits.");
  if (balanceNow > balanceBefore) throw new NotReleased("The balance is higher now than before, so credits were added, and a hold would not be seen. Take what was added off --balance-now.");
  const fell = balanceBefore - balanceNow;
  // The dashboard rounds, so the last half credit may show as a whole one.
  const most = Math.ceil(wentThrough * COST);
  if (fell > most) throw new NotReleased(`The balance fell by ${fell}, and ${calls(wentThrough, "paid")} cost ${most} at most. A failed call that is held takes about ${HOLD} credits, so some of these may be held. Nothing was released.`);
}

/**
 * Takes the failures off and writes the record in one step, and only if the numbers are as they were read. A call that
 * fails at the same moment is counted: it reads again. When another person released something meanwhile, it stops, because
 * the two may mean the same calls.
 */
export async function release(store: CountStore, given: Release, now: () => number = Date.now): Promise<Released> {
  mustBeWhole(given);
  const hour = Date.parse(`${given.hour}:00Z`) / HOUR;
  const { key, until } = failedIn(hour);
  let first: number | undefined;
  for (let tries = 0; tries < MOST_TRIES; tries++) {
    const before = await releasedSoFar(store);
    first ??= before;
    if (before !== first) throw new NotReleased("Somebody else released failed calls at this same moment, so nothing was released here. Look at the list again.");
    const there = (await failuresIn(store, now())).find((h) => h.hour === hour)?.n ?? 0;
    if (there < given.failed) throw new NotReleased(`${there === 0 ? "No failed call stands" : `Only ${calls(there, "failed")} ${there === 1 ? "stands" : "stand"}`} at ${given.hour}, and you named ${given.failed}. Nothing was released.`);
    const record: Released = { at: new Date(now()).toISOString(), hour: given.hour, failed: given.failed, who: given.who.trim(), why: given.why.trim(), balanceBefore: given.balanceBefore, balanceNow: given.balanceNow, wentThrough: given.wentThrough };
    const done = await store.replace([
      { key, from: there, to: there - given.failed, until },
      { key: RELEASED, from: before === 0 ? undefined : before, to: before + 1, until: null },
      { key: recordKey(before + 1), from: undefined, to: JSON.stringify(record), until: null },
    ]).catch((error: unknown) => {
      throw (error as { said?: string }).said !== undefined ? error : new NotReleased("The store of counts did not answer in time, so it is not known whether the calls were released. Run the command without arguments: it lists what was released.");
    });
    if (done) return record;
  }
  throw new NotReleased("The numbers in the store changed all the time, so nothing was released. Run the command again.");
}

async function releasedSoFar(store: CountStore): Promise<number> {
  const n = (await store.read(RELEASED)) ?? 0;
  if (!whole(n)) throw new NotReleased(`This store holds something else than a number in ${RELEASED}. Look at it before anything is released.`);
  return n;
}

const saidOf = (r: Released) => `${r.at}: ${r.who} released ${calls(r.failed, "failed")} of ${r.hour} (UTC), because: ${r.why}. The balance was ${r.balanceBefore} before and ${r.balanceNow} then, with ${calls(r.wentThrough, "paid")} gone through in between.`;

/** The failed calls by hour, as the store has them, and all that was released. */
export async function list(store: CountStore, now: number = Date.now()): Promise<string[]> {
  const failures = (await failuresIn(store, now)).filter(({ n }) => n > 0);
  const all = failures.reduce((sum, { n }) => sum + n, 0);
  const records = await Promise.all(Array.from({ length: await releasedSoFar(store) }, (_, i) => store.text(recordKey(i + 1))));
  return [
    failures.length === 0 ? "No failed call of the last 24 hours stands in the store." : "Failed calls of the last 24 hours, by hour (UTC):",
    ...failures.map(({ hour, n }) => `  ${nameOf(hour)}  ${n} failed, forgotten by itself at ${nameOf(failedIn(hour).until / HOUR)}:00`),
    ...(failures.length > 0 ? [`Together ${all}. Paid calls rest at ${Math.floor(GATE.balance / HOLD)}.`] : []),
    ...(records.length > 0 ? ["Released before:", ...records.map((text, i) => `  ${text === undefined ? `record ${i + 1} is missing` : saidOf(JSON.parse(text) as Released)}`)] : []),
  ];
}

const USAGE = "Without arguments this lists the failed calls. To release some, give all of --hour, --failed, --who, --why, --balance-before, --balance-now and --went-through, and --store to be asked for the address of an outside store.";
const number = (text: string) => (/^\d+$/.test(text) ? Number(text) : NaN);

async function main(): Promise<void> {
  let store: CountStore | undefined;
  try {
    const text = { type: "string" } as const;
    const { values: { store: outside, ...given } } = parseArgs({ options: { hour: text, failed: text, who: text, why: text, "balance-before": text, "balance-now": text, "went-through": text, store: { type: "boolean" } } });
    const wanted = Object.keys(given).length > 0;
    const { hour, failed, who, why, "balance-before": before, "balance-now": after, "went-through": through } = given;
    if (wanted && [hour, failed, who, why, before, after, through].includes(undefined)) throw new NotReleased(USAGE);
    const address = outside ? await askAddress() : undefined;
    if (address === "") throw new NotReleased("No address was given, so nothing was done.");
    store = countStore(address === undefined ? process.env : { COUNT_STORE_URL: address });
    if (store instanceof RedisCounts) await store.ready();
    if (wanted) {
      const record = await release(store, { hour: hour!, failed: number(failed!), who: who!, why: why!, balanceBefore: number(before!), balanceNow: number(after!), wentThrough: number(through!) });
      console.log(`${saidOf(record)}\nThis stands in the store now. A running server sees it at its next check.`);
    }
    console.log((await list(store)).join("\n"));
  } catch (error) {
    // Only our own words: another message may hold the address of the store.
    const own = error instanceof NotReleased || (error as { said?: string }).said !== undefined;
    console.error(own ? (error as Error).message : (error as { code?: string }).code?.startsWith("ERR_PARSE_ARGS") ? USAGE : "The store of counts does not answer, so nothing was done. Look at its address (COUNT_STORE_URL), and whether the store lets this computer in.");
    process.exitCode = 1;
  } finally {
    if (store instanceof RedisCounts) store.close();
  }
}

if (import.meta.main ?? process.argv[1]?.endsWith("release-failed.ts")) await main();
