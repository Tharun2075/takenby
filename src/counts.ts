/**
 * Where counts are kept, so that a restart does not start them again. One small interface: a file
 * on a computer of your own, a Redis compatible store outside the web process on a host whose disk
 * is lost, and plain memory for tests.
 *
 * `add` is one step in each of them. So counting first and looking at the new total afterwards means
 * that two visitors at the same moment can never both take the last one.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createClient } from "@redis/client";

export interface CountStore {
  /** Adds `n` and gives the new total. The count is forgotten at `until`, or never. */
  add(key: string, n: number, until: number | null): Promise<number>;
  read(key: string): Promise<number | undefined>;
  /** Takes a mark that only one can have, in one step. True when it was free. It ends by itself at `until`. */
  claim(key: string, until: number | null): Promise<boolean>;
  /** Gives the mark back. */
  release(key: string): Promise<void>;
  /** What a person types to open the count, where the visitor is that person. */
  readonly howToOpen?: string;
  /** Why it cannot be used, for the log at the start. */
  readonly problem?: string | null;
}

/** There is no count to rest on, so nothing may be spent until a person has looked at it. */
export class ClosedCount extends Error {
  /** For the page. The message itself is for the log and the command. */
  readonly said: string;
  constructor(message: string, said: string) {
    super(message);
    this.said = said;
  }
}
export class DamagedCount extends ClosedCount {}

/** Typed by a person, and never run by the app. */
const COMMAND = "npm run open-count -- --used";

export interface Counter { key: string; most: number; until: number | null }

/** Adds `n` to all the counters or to none. Gives the first one that has no room, or null. */
export async function takeFrom(store: CountStore, counters: Counter[], n: number): Promise<Counter | null> {
  const added: Counter[] = [];
  for (const counter of counters) {
    const total = await store.add(counter.key, n, counter.until);
    added.push(counter);
    if (total > counter.most) {
      for (const { key, until } of added) await store.add(key, -n, until);
      return counter;
    }
  }
  return null;
}

type Kept = Record<string, { n: number; until: number | null }>;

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

  async add(key: string, n: number, until: number | null): Promise<number> {
    const kept = this.#fresh();
    const total = (kept[key]?.n ?? 0) + n;
    this.save({ ...kept, [key]: { n: total, until } });
    return total;
  }
  async read(key: string): Promise<number | undefined> {
    return this.#fresh()[key]?.n;
  }
  async claim(key: string, until: number | null): Promise<boolean> {
    const kept = this.#fresh();
    if (kept[key]) return false;
    this.save({ ...kept, [key]: { n: 1, until } });
    return true;
  }
  async release(key: string): Promise<void> {
    const { [key]: held, ...rest } = this.#fresh();
    if (held) this.save(rest);
  }

  #fresh(): Kept {
    const now = this.#now();
    return Object.fromEntries(Object.entries(this.load()).filter(([, { until }]) => until === null || until > now));
  }
}

/** For one server on a computer of your own. */
export class FileCounts extends MemoryCounts {
  readonly file: string;
  readonly howToOpen = `"${COMMAND} 0", with the number already made in place of 0`;

  constructor(file: string, now?: () => number) {
    super(now);
    this.file = file;
  }

  get problem(): string | null {
    try {
      this.load();
      return null;
    } catch (error) {
      return (error as Error).message;
    }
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
      mkdirSync(dirname(this.file), { recursive: true });
      // Renaming is one step, so a crash never leaves half a file.
      writeFileSync(`${this.file}.tmp`, JSON.stringify(kept));
      renameSync(`${this.file}.tmp`, this.file);
    } catch {
      throw new DamagedCount(`${this.file} cannot be written, so no paid call is made.`, UNUSABLE);
    }
  }

  #damaged(): DamagedCount {
    return new DamagedCount(`${this.file} exists but cannot be read, so no paid call is made. Look at it and move it away, then run ${this.howToOpen}.`, UNUSABLE);
  }
}
const UNUSABLE = `our count of limited lookups cannot be read or written, so none is made. To open it again, look at .cache/credits.json, move it away, and run "${COMMAND} 0" with the number already made in place of 0`;

/** No store at all: whoever asks learns that nothing can be counted. */
class NoCounts implements CountStore {
  readonly problem: string;

  constructor(problem: string) {
    this.problem = problem;
  }
  #none = async (): Promise<never> => {
    throw new ClosedCount(this.problem, "this server has no lasting store to count limited lookups in, so none is made");
  };
  add = this.#none;
  read = this.#none;
  claim = this.#none;
  release = this.#none;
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

/** Any Redis compatible store, by its address. Uses only SET NX, INCRBY, GET and DEL. */
export class RedisCounts implements CountStore {
  readonly #client;
  readonly #now: () => number;

  constructor(url: string, now: () => number = Date.now) {
    this.#now = now;
    this.#client = createClient({
      url, RESP: 2, disableOfflineQueue: true, // a call while it is away fails at once
      socket: { connectTimeout: ANSWER_MS, reconnectStrategy: (tries) => Math.min(tries * 500, 10_000) },
    });
    let told = false;
    this.#client.on("error", () => {
      // Its message may hold the address, so it is not written to the log.
      if (!told) console.error("The store of counts does not answer. No paid call is made until it does.");
      told = true;
    });
    this.#client.on("ready", () => { told = false; });
    void this.#client.connect().catch(() => {});
  }

  add(key: string, n: number, until: number | null): Promise<number> {
    return this.#inTime(async () => {
      // The end is set first, so that no count can stay for ever by accident.
      if (until !== null) await this.#client.set(key, "0", { condition: "NX", expiration: { type: "PXAT", value: Math.max(until, this.#now() + 1000) } });
      return this.#client.incrBy(key, n);
    });
  }
  read(key: string): Promise<number | undefined> {
    return this.#inTime(async () => {
      const text = await this.#client.get(key);
      return text === null ? undefined : Number(text);
    });
  }
  claim(key: string, until: number | null): Promise<boolean> {
    return this.#inTime(async () => (await this.#client.set(key, "1", { condition: "NX", ...(until !== null && { expiration: { type: "PXAT" as const, value: until } }) })) !== null);
  }
  release(key: string): Promise<void> {
    return this.#inTime(async () => void (await this.#client.del(key)));
  }
  /** Resolves when the connection stands, or after a short time without one. */
  async ready(): Promise<void> {
    for (const end = Date.now() + 2 * ANSWER_MS; !this.#client.isReady && Date.now() < end;) await new Promise((resolve) => setTimeout(resolve, 20));
  }
  close(): void {
    this.#client.destroy();
  }

  async #inTime<T>(work: () => Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("the store of counts did not answer in time")), ANSWER_MS); });
    try {
      return await Promise.race([work(), late]);
    } finally {
      clearTimeout(timer);
    }
  }
}
