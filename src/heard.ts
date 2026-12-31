/**
 * What the router last told us, for /healthz and our log. It makes no call. Only when nothing at all comes back does it say so to
 * the pause (outage.ts): a refusal stops nothing, and checks are tried. A restart forgets it, and the first searches after a start tell it anew.
 */
import type { CallError } from "./reliability.ts";

/** What may be refused apart from the rest: a search asks no service, and a plan may be closed for paid calls only. */
export type Channel = "search" | "free" | "paid";
const CHANNELS: Channel[] = ["search", "free", "paid"];
/** So many tries in a row without any answer are no longer one slow service. */
const SILENT_TRIES = 3;
const SILENT = "the router or some of the services behind it do not answer";

interface Refusal { why: string; since: number; /** Something that asks for less was refused too, so it was no matter of paying. */ below: boolean }
interface Unanswered { tries: number; since: number; /** What the last time-outs in a row were sent to: a service, or "" for a search of the router. */ late: string[]; /** It is the router, and not one slow service. */ router: boolean }
/** Time-outs speak for the router only when they went to more than one service, or to its own search. */
const isRouter = (late: string[]) => late.length === SILENT_TRIES && (late.includes("") || new Set(late).size > 1);
export interface Trouble { kind: "refused" | "no answer"; why: string; since: number }

export class Heard {
  readonly #now: () => number;
  readonly #log: (text: string) => void;
  readonly #refused: Partial<Record<Channel, Refusal>> = {};
  /** Paid services that refused us since one of them gave a good answer. A single one is no reason to call it closed. */
  readonly #services = new Map<string, number>();
  #unanswered: Unanswered | null = null;
  #paidUnanswered: Unanswered | null = null;
  #said = "";
  /** When the router last answered anything, a refusal too. On the clock of performance.now(). */
  #last = -Infinity;
  /** The same for a try that ended without any answer. */
  #lastUnanswered = -Infinity;
  /** Whose last try ended without any answer, and when: a service, or "" for a search of the router. */
  readonly #hanging = new Map<string, number>();

  constructor(log: (text: string) => void = () => {}, now: () => number = Date.now) {
    this.#log = log;
    this.#now = now;
  }

  /** Whether it was asked since then and nothing at all has come back. */
  silentSince(at: number): boolean {
    return this.#last < at && this.#lastUnanswered >= at;
  }
  /** Whether nothing at all has come back since then, or a service or a search of the router has let its whole time pass and given no answer after that. */
  anyHangsSince(at: number): boolean {
    return this.silentSince(at) || [...this.#hanging.values()].some((when) => when >= at);
  }

  /** After each try: null when a good answer came. Gives whether this was a time-out that, with those before it, speaks for the router. */
  tell(channel: Channel, error: CallError | null, service = ""): boolean {
    let silent = false;
    const nothing = error?.kind === "timeout" || error?.kind === "network" || (error?.kind === "server_error" && error.layer === "outer");
    if (nothing) {
      this.#lastUnanswered = performance.now();
      if (!error?.cut) this.#hanging.set(service, this.#lastUnanswered);
      const more = (had: Unanswered | null): Unanswered => {
        const late = error?.kind === "timeout" ? [...(had?.late ?? []), service].slice(-SILENT_TRIES) : [];
        silent ||= isRouter(late);
        return { tries: (had?.tries ?? 0) + 1, since: had?.since ?? this.#now(), late, router: had?.router || late.length === 0 || isRouter(late) };
      };
      this.#unanswered = more(this.#unanswered);
      if (channel === "paid") this.#paidUnanswered = more(this.#paidUnanswered);
    } else {
      this.#last = performance.now();
      this.#hanging.delete(service);
      this.#unanswered = null;
      if (channel === "paid") this.#paidUnanswered = null;
      if (error?.kind === "out_of_credits" || (error?.kind === "auth" && error.layer === "outer")) this.#refuse(channel, error.message);
      else if (error?.kind === "auth" && channel === "paid") {
        if (!this.#services.has(service)) this.#services.set(service, this.#now());
        if (this.#services.size > 1) this.#refuse(channel, error.message, Math.min(...this.#services.values()));
      } else if (!error || (error.kind === "not_found" && error.layer === "inner")) this.#good(channel);
    }
    const trouble = this.trouble();
    const text = trouble ? `${trouble.kind}: ${trouble.why}` : "";
    if (text === this.#said) return silent;
    this.#said = text;
    this.#log(!trouble ? "Calls through the router are answered again." : trouble.kind === "refused"
      ? `No paid call can run: ${trouble.why}. Look at the key (PRODUCK_API_KEY), the plan and the credits in the Produck dashboard. Checks are still tried.`
      : `No paid call can run: ${trouble.why}. None is sent for a while.`);
    return silent;
  }

  /** Why no paid call can run, as far as the last answers tell. Null when nothing speaks against it. */
  trouble(): Trouble | null {
    const refused = CHANNELS.flatMap((c) => this.#refused[c] ?? []);
    const last = refused.at(-1);
    if (last) return { kind: "refused", why: last.why, since: Math.min(...refused.map((r) => r.since)) };
    if (this.#unanswered?.router && this.#unanswered.tries >= SILENT_TRIES) return { kind: "no answer", why: SILENT, since: this.#unanswered.since };
    if (this.#paidUnanswered?.router && this.#paidUnanswered.tries >= SILENT_TRIES) return { kind: "no answer", why: "the router or some of the paid services behind it do not answer", since: this.#paidUnanswered.since };
    return null;
  }

  #refuse(channel: Channel, why: string, since = this.#now()): void {
    const at = CHANNELS.indexOf(channel);
    this.#refused[channel] = { why, since: this.#refused[channel]?.since ?? since, below: CHANNELS.slice(0, at).some((c) => this.#refused[c]) };
    for (const above of CHANNELS.slice(at + 1)) if (this.#refused[above]) this.#refused[above].below = true;
  }
  /** Proves this channel and those that ask for less. One above it is open again only when it was refused for the same reason as this. */
  #good(channel: Channel): void {
    const at = CHANNELS.indexOf(channel);
    CHANNELS.forEach((c, i) => { if (i <= at || this.#refused[c]?.below) delete this.#refused[c]; });
    if (channel === "paid") this.#services.clear();
  }
}
