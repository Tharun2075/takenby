import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { CallError } from "./reliability.ts";

/**
 * Our own ceiling on paid calls per UTC day. The count is on disk, so a restart
 * does not reset it. One credit per try is an assumption: the price of a route
 * is not published.
 */
export class DailyCredits {
  readonly file: string;
  readonly ceiling: number;

  constructor(file: string, ceiling: number) {
    this.file = file;
    this.ceiling = ceiling;
  }

  used(today = new Date().toISOString().slice(0, 10)): number {
    try {
      const saved = JSON.parse(readFileSync(this.file, "utf8")) as { day?: unknown; used?: unknown };
      return saved.day === today && typeof saved.used === "number" ? saved.used : 0;
    } catch {
      return 0;
    }
  }

  left(): number {
    return Math.max(0, this.ceiling - this.used());
  }

  /** Counts one credit, or throws when the day's ceiling is reached. */
  spend(): void {
    const day = new Date().toISOString().slice(0, 10);
    const used = this.used(day);
    if (used >= this.ceiling) throw new CallError("budget", "our own daily limit for paid searches is reached");
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, JSON.stringify({ day, used: used + 1 }));
  }
}
