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
  /** Keeps the value when there is none yet, and gives the one that is kept. */
  first(key: string, value: number): Promise<number>;
  /** Takes a mark that only one can have, in one step. True when it was free. It ends by itself at `until`. */
  claim(key: string, until: number | null): Promise<boolean>;
  /** Gives the mark back. */
  release(key: string): Promise<void>;
}

/** The count exists but cannot be used, so nothing may be spent until a person has looked at it. */
export class DamagedCount extends Error {}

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
  async first(key: string, value: number): Promise<number> {
    const kept = this.#fresh();
    if (!kept[key]) this.save({ ...kept, [key]: { n: value, until: null } });
    return kept[key]?.n ?? value;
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

export class FileCounts extends MemoryCounts {
  readonly file: string;

  constructor(file: string, now?: () => number) {
    super(now);
    this.file = file;
  }

  /** Why the file cannot be used, for the log at the start. */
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
      const read = JSON.parse(text) as Kept & { day?: unknown; used?: unknown };
      // The file as earlier versions wrote it: one day and its count.
      const kept: Kept = typeof read?.day === "string" && Number.isInteger(read.used)
        ? { "takenby:since": { n: 0, until: null }, [`takenby:day:${read.day}`]: { n: read.used as number, until: Date.parse(read.day) + 86_400_000 }, "takenby:event": { n: read.used as number, until: null } }
        : read;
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
      throw new DamagedCount(`${this.file} cannot be written, so no paid call is made.`);
    }
  }

  #damaged(): DamagedCount {
    return new DamagedCount(`${this.file} exists but cannot be read, so no paid call is made. Look at it, then delete it.`);
  }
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
      if (!told) console.error("The store of counts does not answer. Paid calls are kept to the small start allowance until it does.");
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
  first(key: string, value: number): Promise<number> {
    return this.#inTime(async () => {
      await this.#client.set(key, String(value), { condition: "NX" });
      return Number(await this.#client.get(key));
    });
  }
  claim(key: string, until: number | null): Promise<boolean> {
    return this.#inTime(async () => (await this.#client.set(key, "1", { condition: "NX", ...(until !== null && { expiration: { type: "PXAT" as const, value: until } }) })) !== null);
  }
  release(key: string): Promise<void> {
    return this.#inTime(async () => void (await this.#client.del(key)));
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
