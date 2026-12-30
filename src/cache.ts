import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const HOUR = 3_600_000;
/** About 100 names. The whole file is written each time, on a host with little power. */
const MAX_ENTRIES = 1000;
/** Raise this when the shape of the facts changes. */
const VERSION = 3;

/** `at` is when the answer was given. A file of an earlier version has none. */
interface Entry { until: number; at?: number; value: unknown }

/** Good answers only. Kept on disk when a file is given, because credits are few. */
export class AnswerCache {
  readonly #file: string | undefined;
  readonly #entries = new Map<string, Entry>();

  readonly #log: (line: string) => void;
  #writes = true;

  constructor(file?: string, log: (line: string) => void = console.error) {
    this.#file = file;
    this.#log = log;
    if (!file) return;
    try {
      const saved = JSON.parse(readFileSync(file, "utf8")) as { version: number; entries: [string, Entry][] };
      if (saved.version === VERSION) this.#entries = new Map(saved.entries);
    } catch {
      // No file yet, or a damaged one: start empty.
    }
  }

  get<T>(key: string): T | undefined {
    const entry = this.#entries.get(key);
    return entry && entry.until > Date.now() ? (entry.value as T) : undefined;
  }

  /** When the answer kept under this key was given, as an ISO time. */
  savedAt(key: string): string | undefined {
    const at = this.#entries.get(key)?.at;
    return at === undefined ? undefined : new Date(at).toISOString();
  }

  set(key: string, value: unknown, hours: number): void {
    this.#entries.delete(key);
    this.#entries.set(key, { until: Date.now() + hours * HOUR, at: Date.now(), value });
    for (const oldest of this.#entries.keys()) {
      if (this.#entries.size <= MAX_ENTRIES) break;
      this.#entries.delete(oldest);
    }
    if (!this.#file) return;
    try {
      mkdirSync(dirname(this.#file), { recursive: true });
      writeFileSync(`${this.#file}.tmp`, JSON.stringify({ version: VERSION, entries: [...this.#entries] }));
      renameSync(`${this.#file}.tmp`, this.#file);
      this.#writes = true;
    } catch (error) {
      // No room or no right to write. Said once, until it works again.
      if (this.#writes) this.#log(`${this.#file} could not be written (${(error as NodeJS.ErrnoException).code}). Answers are kept in memory, and are lost at a restart.`);
      this.#writes = false;
    }
  }
}
