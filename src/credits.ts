import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { CallError } from "./reliability.ts";

/**
 * Our own ceiling on paid calls per UTC day. The count is on disk, so a restart does not
 * reset it. A free host loses its disk at every restart, and the router tells nobody the
 * real balance. So a server that starts without a count may only spend a small allowance
 * until midnight. One credit per try is an assumption: the price of a route is not published.
 */
export class DailyCredits {
  readonly file: string;
  readonly daily: number;
  readonly perStart: number;
  readonly #now: () => number;
  /** The day this server started without knowing the count. */
  readonly #blindDay: string | null;

  constructor(file: string, limits: { daily: number; perStart: number }, now: () => number = Date.now) {
    this.file = file;
    this.daily = limits.daily;
    this.perStart = limits.perStart;
    this.#now = now;
    this.#blindDay = this.#read() === "missing" ? this.#today() : null;
  }

  /** Why no count can be kept, for the log at the start. */
  get problem(): string | null {
    return this.#read() === "unreadable" ? `${this.file} exists but cannot be read, so no paid call is made. Look at it, then delete it.` : null;
  }

  left(): number {
    const saved = this.#read();
    if (saved === "unreadable") return 0;
    const today = this.#today();
    const used = saved !== "missing" && saved.day === today ? saved.used : 0;
    const most = this.#blindDay === today ? Math.min(this.daily, this.perStart) : this.daily;
    return Math.max(0, most - used);
  }

  /** Counts one credit, or throws when no more may be spent. */
  spend(): void {
    const stop = () => new CallError("budget", "our own limit for paid searches is reached; they rest until midnight UTC");
    if (this.left() <= 0) throw stop();
    const day = this.#today();
    const saved = this.#read();
    const used = typeof saved === "object" && saved.day === day ? saved.used : 0;
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      // Renaming is one step, so a crash never leaves half a file.
      writeFileSync(`${this.file}.tmp`, JSON.stringify({ day, used: used + 1 }));
      renameSync(`${this.file}.tmp`, this.file);
    } catch {
      throw stop(); // what cannot be counted is not spent
    }
  }

  #today(): string {
    return new Date(this.#now()).toISOString().slice(0, 10);
  }

  #read(): { day: string; used: number } | "missing" | "unreadable" {
    let text: string;
    try {
      text = readFileSync(this.file, "utf8");
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : "unreadable";
    }
    try {
      const { day, used } = JSON.parse(text) as { day?: unknown; used?: unknown };
      return typeof day === "string" && Number.isInteger(used) && (used as number) >= 0 ? { day, used: used as number } : "unreadable";
    } catch {
      return "unreadable";
    }
  }
}
