/** Who is asking, and how many paid calls one visitor may cause in a day. */
import { createHmac, randomBytes } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { isIP } from "node:net";
import { type Counter, type CountStore, MemoryCounts, takeFrom } from "./counts.ts";

const DAY = 86_400_000;

export interface VisitorOptions {
  /** The part of a visitor's calls that only the six checks of a single name may use. */
  plain?: number | undefined;
  /** New names one visitor may have checked in a day, also when nothing is paid: the free services are shared by all. */
  checks?: number | undefined;
}

/**
 * The visitor's address. Behind a host's proxy it is in a header, and `header` must name
 * one that the host sets itself: X-Forwarded-For can be written by the visitor. When the
 * header is missing, all visitors share the proxy's address, so the limit gets stricter.
 */
export function visitorOf(request: Pick<IncomingMessage, "headers" | "socket">, header: string | undefined): string {
  const given = header && request.headers[header.toLowerCase()];
  const address = typeof given === "string" && isIP(given.trim()) ? given.trim() : (request.socket.remoteAddress ?? "unknown");
  const plain = address.replace(/^::ffff:(?=\d+\.)/i, "");
  if (isIP(plain) !== 6) return plain;
  // One home or phone usually holds a whole /64, so its first four groups are the visitor.
  const [left = "", right] = new URL(`http://[${plain.replace(/%.*/, "")}]`).hostname.slice(1, -1).split("::");
  const groups = left ? left.split(":") : [];
  if (right !== undefined) {
    const end = right ? right.split(":") : [];
    groups.push(...Array<string>(8 - groups.length - end.length).fill("0"), ...end);
  }
  return `${groups.slice(0, 4).join(":")}::/64`;
}

/**
 * Counts per visitor and UTC day, in the same store as the paid calls. The address itself is never
 * kept: only a keyed hash with the day in it, which is another one tomorrow and is forgotten at
 * midnight. While the store does not answer, this process counts by itself.
 */
export class VisitorLimit {
  readonly most: number;
  readonly #options: VisitorOptions;
  readonly #store: CountStore;
  readonly #secret: string;
  readonly #now: () => number;
  readonly #own: CountStore;

  /** Without a secret of your own, one is made at each start, and the counts start again with it. */
  constructor(most: number, store: CountStore = new MemoryCounts(), secret: string = randomBytes(32).toString("hex"), now: () => number = Date.now, options: VisitorOptions = {}) {
    this.most = most;
    this.#options = options;
    this.#store = store;
    this.#secret = secret;
    this.#now = now;
    this.#own = new MemoryCounts(now);
  }

  /** `larger` asks for a comparison or a website search, which must leave a part for plain names. */
  async left(visitor: string, larger = false): Promise<number> {
    const { key, most } = this.#counter(visitor, larger);
    return Math.max(0, most - ((await this.#ask((store) => store.read(key))) ?? 0));
  }

  /** Counts `n` and gives 0 when they fit; otherwise counts nothing and gives the seconds to wait. */
  async take(visitor: string, n: number, larger = false): Promise<number> {
    return this.#take(this.#counter(visitor, larger), n);
  }
  /** The same for new names. */
  async takeChecks(visitor: string, n: number): Promise<number> {
    return this.#take({ ...this.#counter(`checks of ${visitor}`), most: this.mostChecks }, n);
  }
  async leftChecks(visitor: string): Promise<number> {
    return Math.max(0, this.mostChecks - ((await this.#ask((store) => store.read(this.#checksOf(visitor)))) ?? 0));
  }
  #checksOf = (visitor: string) => this.#counter(`checks of ${visitor}`).key;
  get mostChecks(): number {
    return this.#options.checks ?? Infinity;
  }
  async #take(counter: Counter & { until: number }, n: number): Promise<number> {
    if (n === 0) return 0;
    if (n <= counter.most && (await this.#ask((store) => takeFrom(store, [counter], n))) === null) return 0;
    return Math.max(1, Math.ceil((counter.until - this.#now()) / 1000));
  }

  /** A sentence for the visitor who has none left. */
  why(larger: boolean): string {
    return larger && (this.#options.plain ?? 0) > 0
      ? "you have used your share of today's limited lookups for comparisons and website searches; it starts again at midnight UTC"
      : "you have used your share of today's limited lookups; it starts again at midnight UTC";
  }
  startsAgain(): string {
    return new Date((Math.floor(this.#now() / DAY) + 1) * DAY).toISOString();
  }

  /** Counts calls that were not expected, such as a second try, or gives back those not made. */
  async add(visitor: string, n: number): Promise<void> {
    const { key, until } = this.#counter(visitor);
    if (n !== 0) await this.#ask((store) => store.add(key, n, until, n < 0));
  }

  #counter(visitor: string, larger = false) {
    const day = Math.floor(this.#now() / DAY);
    const hash = createHmac("sha256", this.#secret).update(`${day} ${visitor}`).digest("base64url").slice(0, 22);
    return { key: `takenby:visitor:${hash}`, most: larger ? Math.max(0, this.most - (this.#options.plain ?? 0)) : this.most, until: (day + 1) * DAY };
  }

  async #ask<T>(question: (store: CountStore) => Promise<T>): Promise<T> {
    try {
      return await question(this.#store);
    } catch {
      return question(this.#own);
    }
  }
}

/** True when a page of another website made the request. An agent sends neither header. */
export function fromAnotherSite({ headers }: Pick<IncomingMessage, "headers">): boolean {
  const site = headers["sec-fetch-site"];
  if (site !== undefined && site !== "same-origin" && site !== "none") return true;
  return headers.origin !== undefined && URL.parse(headers.origin)?.host !== headers.host;
}
