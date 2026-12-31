/**
 * Where counts are kept, so that a restart does not start them again. One small interface: a file
 * on a computer of your own, a Redis compatible store outside the web process on a host whose disk
 * is lost, and plain memory for tests.
 *
 * `add` and `replace` are one step in each of them. So counting first and looking at the new total
 * afterwards means that two visitors at the same moment can never both take the last one.
 */
import { accessSync, closeSync, constants, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from "node:fs";
import { basename, dirname } from "node:path";
import { createClient, ErrorReply } from "@redis/client";

/** A number that is set only if nobody changed it since it was read. `to` may also be a text, at a key where nothing is yet. */
export interface Change { key: string; from: number | undefined; to: number | string; until: number | null }
/** Another number, and what it must still be. */
export interface Guard { key: string; is: number }

export interface CountStore {
  /**
   * Adds `n` and gives the new total. A new count is forgotten at `until`, or never. Taking away never leads below 0.
   * With `onlyIfThere` a count that is missing stays missing, and with a `guard` nothing is added once that number is
   * another one; the answer is then undefined. Adding 0 to a count that is there changes nothing, and fails where adding
   * more would fail.
   */
  add(key: string, n: number, until: number | null, onlyIfThere?: boolean, guard?: Guard): Promise<number | undefined>;
  /** NaN when something else than a whole number is there. */
  read(key: string): Promise<number | undefined>;
  /** Takes a mark that only one can have, in one step. True when it was free. It ends by itself at `until`. */
  claim(key: string, until: number | null): Promise<boolean>;
  /** Gives the mark back. */
  release(key: string): Promise<void>;
  /** Makes all the changes in one step, or none and gives false when one of the numbers is no longer as it was read. */
  replace(changes: Change[]): Promise<boolean>;
  /** A text that `replace` has written. */
  text(key: string): Promise<string | undefined>;
  /** What a person types to open the count, where the visitor is that person. */
  readonly howToOpen?: string;
  /** Why it cannot be used, for the log at the start. */
  readonly problem?: string | null;
}

/** There is no count to rest on, so nothing may be spent until a person has looked at it. */
export class ClosedCount extends Error {
  /** For the page. The message itself is for the log and the command. */
  readonly said: string;
  /** What we have to do about it, for /healthz. A visitor never reads it. */
  readonly order: string | undefined;
  constructor(message: string, said: string, order?: string) {
    super(message);
    this.said = said;
    this.order = order;
  }
}
export class DamagedCount extends ClosedCount {}
/** No person has opened this count, or its mark or its number was lost since. */
export const notOpen = ({ howToOpen }: CountStore) => {
  const order = `To open it, run ${howToOpen ?? `"${COMMAND} 0 --store" on your computer, with the number already made in place of 0`}.`;
  return new ClosedCount(`The count of paid calls is not open, so none is made. ${order}`, howToOpen
    ? "our count of limited lookups is not open, so none is made until we have opened it"
    : "our count of limited lookups is empty, so none is made until we have opened it again", order);
};

/** The store answers, but it does not do what counting needs. `word` is its own word for that, such as NOPERM. */
export const refusing = (word: string) => new ClosedCount(
  `The store of counts refuses to count (${word}), so no paid call is made. Waiting does not help: look at the rights and the memory of that store, and at its keys that begin with "takenby:".`,
  "the store that counts limited lookups refuses to count, so none is made. Waiting does not help: we have to repair it");

/** Typed by a person, and never run by the app. */
const COMMAND = "npm run open-count -- --used";

/** `opened`: only a person starts this count, so when it is missing nothing may be taken from it. */
export interface Counter { key: string; most: number; until: number | null; opened?: boolean }

/** Takes `n` off again. Never from a count that is gone, nor once the `guard` is another number. */
export async function giveBackTo(store: CountStore, counters: Counter[], n: number, guard?: Guard): Promise<void> {
  for (const { key, until } of counters) await store.add(key, -n, until, true, guard);
}
/** Adds `n` to all the counters or to none. Gives the first one that has no room, or null. */
export async function takeFrom(store: CountStore, counters: Counter[], n: number, guard?: Guard): Promise<Counter | null> {
  const added: Counter[] = [];
  const undo = () => giveBackTo(store, added, n, guard);
  for (const counter of counters) {
    const total = await store.add(counter.key, n, counter.until, counter.opened);
    if (total === undefined) {
      await undo();
      throw notOpen(store);
    }
    added.push(counter);
    if (total > counter.most) {
      await undo();
      return counter;
    }
  }
  return null;
}

/** A text has a number too, so that a file with one in it is good for every version of this program. */
type Kept = Record<string, { n: number; until: number | null; text?: string }>;

export class MemoryCounts implements CountStore {
  readonly #now: () => number;
  #kept: Kept = {};

  constructor(now: () => number = Date.now) {
    this.#now = now;
  }

  protected load(): Kept {
    return this.#kept;
  }
  protected save(kept: Kept): void {
    this.#kept = kept;
  }
  /** Reading and writing back with nobody in between. In one process nobody can be. */
  protected alone<T>(work: () => T): T {
    return work();
  }

  async add(key: string, n: number, until: number | null, onlyIfThere = false, guard?: Guard): Promise<number | undefined> {
    if (n === 0) return this.read(key);
    return this.alone(() => {
      const kept = this.#fresh();
      const old = kept[key];
      if ((!old && onlyIfThere) || (guard && kept[guard.key]?.n !== guard.is)) return undefined;
      const sum = (old?.n ?? 0) + n;
      const total = n < 0 ? Math.max(0, sum) : sum;
      this.save({ ...kept, [key]: { n: total, until: old ? old.until : until } });
      return total;
    });
  }
  async read(key: string): Promise<number | undefined> {
    return this.#fresh()[key]?.n;
  }
  async claim(key: string, until: number | null): Promise<boolean> {
    return this.alone(() => {
      const kept = this.#fresh();
      if (kept[key]) return false;
      this.save({ ...kept, [key]: { n: 1, until } });
      return true;
    });
  }
  async release(key: string): Promise<void> {
    this.alone(() => {
      const { [key]: held, ...rest } = this.#fresh();
      if (held) this.save(rest);
    });
  }
  async replace(changes: Change[]): Promise<boolean> {
    return this.alone(() => {
      const kept = this.#fresh();
      if (changes.some(({ key, from }) => kept[key]?.n !== from)) return false;
      this.save({ ...kept, ...Object.fromEntries(changes.map(({ key, to, until }) => [key, typeof to === "string" ? { n: 1, until, text: to } : { n: to, until }])) });
      return true;
    });
  }

  async text(key: string): Promise<string | undefined> {
    return this.#fresh()[key]?.text;
  }

  #fresh(): Kept {
    const now = this.#now();
    return Object.fromEntries(Object.entries(this.load()).filter(([, { until }]) => until === null || until > now));
  }
}

/** How long one program waits for another that is writing the file. Writing takes about a millisecond. */
const LOCK_MS = 2000;

/** For one server on a computer of your own, and the command that opens its count. */
export class FileCounts extends MemoryCounts {
  readonly file: string;
  readonly howToOpen = `"${COMMAND} 0", with the number already made in place of 0`;

  constructor(file: string, now?: () => number) {
    super(now);
    this.file = file;
  }

  get problem(): string | null {
    try {
      this.#mustBeWritable();
      this.load();
      return null;
    } catch (error) {
      return (error as Error).message;
    }
  }

  /** What cannot be written cannot count, so a look at it says so too. */
  override async read(key: string): Promise<number | undefined> {
    this.#mustBeWritable();
    return super.read(key);
  }

  protected override load(): Kept {
    let text: string;
    try {
      text = readFileSync(this.file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
      throw this.#damaged();
    }
    try {
      const kept = JSON.parse(text) as Kept;
      const good = kept && typeof kept === "object" && !Array.isArray(kept)
        && Object.values(kept).every((c) => c && Number.isInteger(c.n) && c.n >= 0 && (c.until === null || Number.isFinite(c.until)));
      if (good) return kept;
    } catch { /* told below */ }
    throw this.#damaged();
  }

  protected override save(kept: Kept): void {
    try {
      // Renaming is one step, so a crash never leaves half a file.
      writeFileSync(`${this.file}.tmp`, JSON.stringify(kept));
      renameSync(`${this.file}.tmp`, this.file);
    } catch {
      throw this.#unwritable();
    }
  }

  /** The server and the opening command are two programs, so a second file says that one of them is writing. */
  protected override alone<T>(work: () => T): T {
    for (;;) {
      try {
        mkdirSync(dirname(this.file), { recursive: true });
        const file = openSync(this.#lock, "wx");
        // It says whose it is, so that a lock that stays can be told for what it is. On a full disk it stays empty.
        try { writeSync(file, String(process.pid)); } catch { /* it locks all the same */ }
        closeSync(file);
        break;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw this.#unwritable();
      }
      this.#mustNotBeLeftLocked();
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2);
    }
    try {
      return work();
    } finally {
      rmSync(this.#lock, { force: true });
    }
  }

  get #lock(): string {
    return `${this.file}.lock`;
  }
  /** Never taken over: a program that died while writing leaves a closed count, for a person to look at. A lock of a moment is another program at work. */
  #mustNotBeLeftLocked(): void {
    const since = statSync(this.#lock, { throwIfNoEntry: false })?.mtimeMs;
    if (since === undefined || Date.now() - since <= LOCK_MS) return;
    const name = `${basename(dirname(this.file))}/${basename(this.#lock)}`;
    const holder = this.#holder();
    const [what, until, then] = holder === null ? ["was left behind by a program that stopped", "", "Delete that file if no other TakenBy is running"]
      : holder === 0 ? ["has been there for longer than a moment, and it does not say who made it", "", "Delete that file if no other TakenBy is running"]
      : [`has been held for longer than a moment by process ${holder}, which still runs`, " until it lets go", `Delete that file only if process ${holder} is no TakenBy`];
    throw new DamagedCount(`${this.#lock} ${what}, so no paid call is made${until}. ${then}.`,
      holder ? "another program holds our count of limited lookups, so none is made until it lets go" : "our count of limited lookups is locked, so none is made until we have unlocked it",
      `The lock file, ${name}, ${what}. ${then}.`);
  }
  /** The process that made the lock and still runs, null when it has ended, and 0 when the file does not tell. */
  #holder(): number | null {
    try {
      const id = Number(readFileSync(this.#lock, "utf8"));
      if (!Number.isInteger(id) || id <= 0) return 0;
      try {
        process.kill(id, 0); // only asks whether it is there
        return id;
      } catch (error) {
        return (error as NodeJS.ErrnoException).code === "ESRCH" ? null : id;
      }
    } catch {
      return 0;
    }
  }
  #mustBeWritable(): void {
    this.#mustNotBeLeftLocked();
    try {
      accessSync(dirname(this.file), constants.W_OK);
    } catch (error) {
      // A folder that is not there yet is made with the first count.
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw this.#unwritable();
    }
  }
  #unwritable(): DamagedCount {
    return new DamagedCount(`${this.file} cannot be written, so no paid call is made.`, UNUSABLE, REPAIR);
  }
  #damaged(): DamagedCount {
    return new DamagedCount(`${this.file} exists but cannot be read, so no paid call is made. Look at it and move it away, then run ${this.howToOpen}.`, UNUSABLE, REPAIR);
  }
}
const UNUSABLE = "our count of limited lookups cannot be read or written, so none is made until we have repaired it";
const REPAIR = `To open it again, look at .cache/credits.json, move it away, and run "${COMMAND} 0" with the number already made in place of 0.`;

/** No store at all: whoever asks learns that nothing can be counted. */
class NoCounts implements CountStore {
  readonly problem: string;

  constructor(problem: string) {
    this.problem = problem;
  }
  #none = async (): Promise<never> => {
    throw new ClosedCount(this.problem, "this server has no lasting store to count limited lookups in, so none is made", this.problem);
  };
  add = this.#none;
  read = this.#none;
  claim = this.#none;
  release = this.#none;
  replace = this.#none;
  text = this.#none;
}

/** Where the counts are kept, from the settings. A host throws its disk away, so there a file is no store. */
export function countStore(env: Record<string, string | undefined>, file: string = new URL("../.cache/credits.json", import.meta.url).pathname): CountStore {
  const address = env.COUNT_STORE_URL?.trim();
  if (address && !/^rediss?:$/.test(URL.parse(address)?.protocol ?? "")) return new NoCounts("COUNT_STORE_URL is not the address of a Redis compatible store (redis:// or rediss://), so no paid call is made.");
  if (address) return new RedisCounts(address);
  if (env.NODE_ENV === "production") return new NoCounts("COUNT_STORE_URL is not set, and a file on this host would not last, so no paid call is made.");
  return new FileCounts(file);
}

/** A store that does not answer in this time is treated as down. */
const ANSWER_MS = 1500;
/** While nobody asks, a connection that has gone silent is found by a ping, and closed when nothing comes back. */
const PING_MS = 4000;
const SILENT_MS = 6000;

/** With these words a store says that it cannot answer just now. That ends by itself. */
const PASSING = new Set(["LOADING", "BUSY", "TRYAGAIN", "CLUSTERDOWN", "MASTERDOWN"]);

/** The end is set in the same step as a new count, so that none can stay for ever by accident. */
export const ADD_SCRIPT = `local there = redis.call('EXISTS', KEYS[1]) == 1
if not there and ARGV[3] == '1' then return false end
if KEYS[2] and redis.call('GET', KEYS[2]) ~= ARGV[4] then return false end
local now = redis.call('INCRBY', KEYS[1], ARGV[1])
if now < 0 and tonumber(ARGV[1]) < 0 then now = redis.call('INCRBY', KEYS[1], -now) end
if not there and ARGV[2] ~= '' then redis.call('PEXPIREAT', KEYS[1], ARGV[2]) end
return now`;
/** For each key: what was read ('' for nothing), what to write, and when it ends ('' for never). */
export const REPLACE_SCRIPT = `for i, key in ipairs(KEYS) do
  if (redis.call('GET', key) or '') ~= ARGV[3 * i - 2] then return 0 end
end
for i, key in ipairs(KEYS) do
  redis.call('SET', key, ARGV[3 * i - 1])
  if ARGV[3 * i] ~= '' then redis.call('PEXPIREAT', key, ARGV[3 * i]) end
end
return 1`;

const clientFor = (url: string) => createClient({
  url, RESP: 2, disableOfflineQueue: true, // a call while it is away fails at once
  pingInterval: PING_MS,
  socket: { connectTimeout: ANSWER_MS, socketTimeout: SILENT_MS, reconnectStrategy: (tries) => Math.min(tries * 500, 10_000) },
});
type Client = ReturnType<typeof clientFor>;

/** Any Redis compatible store, by its address. Uses only EVAL, SET NX, GET, DEL and PING, and in the scripts EXISTS, INCRBY and PEXPIREAT. */
export class RedisCounts implements CountStore {
  readonly #url: string;
  readonly #now: () => number;
  #client: Client;
  #told = false;
  /** What it refused with, which stands in the log already, and at which count. */
  #refused: { word: string; key: string } | null = null;
  #closed = false;

  constructor(url: string, now: () => number = Date.now) {
    this.#url = url;
    this.#now = now;
    this.#client = this.#connect();
  }

  #connect(): Client {
    const client = clientFor(this.#url);
    client.on("error", () => {
      // Its message may hold the address, so it is not written to the log.
      if (!this.#told) console.error("The store of counts does not answer. No paid call is made until it does.");
      this.#told = true;
    });
    client.on("ready", () => { this.#told = false; });
    void client.connect().catch(() => {});
    return client;
  }

  async add(key: string, n: number, until: number | null, onlyIfThere = false, guard?: Guard): Promise<number | undefined> {
    const total = await this.#inTime((client) => client.eval(ADD_SCRIPT, {
      keys: [key, ...(guard ? [guard.key] : [])],
      arguments: [String(n), until === null ? "" : String(Math.max(until, this.#now() + 1000)), onlyIfThere ? "1" : "0", ...(guard ? [String(guard.is)] : [])],
    }), key);
    if (this.#refused?.key === key) this.#refused = null;
    return total === null ? undefined : Number(total);
  }
  async read(key: string): Promise<number | undefined> {
    const text = await this.#inTime((client) => client.get(key));
    // "007" is a number to us and none to the store, which could not count on from it.
    return text === null ? undefined : /^(?:0|-?[1-9]\d*)$/.test(text) ? Number(text) : NaN;
  }
  async claim(key: string, until: number | null): Promise<boolean> {
    return (await this.#inTime((client) => client.set(key, "1", { condition: "NX", ...(until !== null && { expiration: { type: "PXAT" as const, value: until } }) }))) !== null;
  }
  async release(key: string): Promise<void> {
    await this.#inTime((client) => client.del(key));
  }
  async replace(changes: Change[]): Promise<boolean> {
    const said = changes.flatMap(({ from, to, until }) => [from === undefined ? "" : String(from), String(to), until === null ? "" : String(until)]);
    return Number(await this.#inTime((client) => client.eval(REPLACE_SCRIPT, { keys: changes.map(({ key }) => key), arguments: said }))) === 1;
  }
  async text(key: string): Promise<string | undefined> {
    return (await this.#inTime((client) => client.get(key))) ?? undefined;
  }
  /** Resolves when the connection stands, or after a short time without one. */
  async ready(): Promise<void> {
    for (const end = Date.now() + 2 * ANSWER_MS; !this.#client.isReady && Date.now() < end;) await new Promise((resolve) => setTimeout(resolve, 20));
  }
  close(): void {
    this.#closed = true;
    if (this.#client.isOpen) this.#client.destroy();
  }

  /**
   * An answer that is late means a new connection. The client's own `socketTimeout` does not see this case: each
   * question that is sent starts its time again, so while visitors ask it never ends.
   */
  #renew(silent: Client): void {
    if (this.#closed || silent !== this.#client) return;
    this.#client = this.#connect();
    if (silent.isOpen) silent.destroy();
  }

  async #inTime<T>(ask: (client: Client) => Promise<T>, key = ""): Promise<T> {
    const client = this.#client;
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, reject) => { timer = setTimeout(() => {
      reject(new Error("the store of counts did not answer in time"));
      this.#renew(client);
    }, ANSWER_MS); });
    try {
      return await Promise.race([ask(client), late]);
    } catch (error) {
      // Only the first word of what the store says: the rest may name a user or a key.
      const word = error instanceof ErrorReply ? (/^[A-Z]+/.exec(error.message)?.[0] ?? "ERR") : "";
      if (!word || PASSING.has(word)) throw error;
      const refusal = refusing(word);
      if (this.#refused?.word !== word) {
        console.error(refusal.message);
        this.#refused = { word, key };
      }
      throw refusal;
    } finally {
      clearTimeout(timer);
    }
  }
}
