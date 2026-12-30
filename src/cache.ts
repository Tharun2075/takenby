import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const HOUR = 3_600_000;
/** About 100 names. The whole file is written each time, on a host with little power. */
const MAX_ENTRIES = 1000;
/** Raise this when the shape of the facts changes. */
const VERSION = 2;

interface Entry { until: number; value: unknown }

/** Good answers only. Kept on disk when a file is given, because credits are few. */
export class AnswerCache {
  readonly #file: string | undefined;
  readonly #entries = new Map<string, Entry>();

  constructor(file?: string) {
    this.#file = file;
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

  set(key: string, value: unknown, hours: number): void {
    this.#entries.delete(key);
    this.#entries.set(key, { until: Date.now() + hours * HOUR, value });
    for (const oldest of this.#entries.keys()) {
      if (this.#entries.size <= MAX_ENTRIES) break;
      this.#entries.delete(oldest);
    }
    if (!this.#file) return;
    try {
      mkdirSync(dirname(this.#file), { recursive: true });
      writeFileSync(`${this.#file}.tmp`, JSON.stringify({ version: VERSION, entries: [...this.#entries] }));
      renameSync(`${this.#file}.tmp`, this.#file);
    } catch {
      // No room or no right to write: the answers are still in memory.
    }
  }
}
