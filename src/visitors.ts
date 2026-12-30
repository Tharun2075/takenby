/** Who is asking, and how many paid calls one visitor may cause in a day. */
import type { IncomingMessage } from "node:http";
import { isIP } from "node:net";

const DAY = 86_400_000;
/** Visitors remembered at once. The oldest are forgotten first. */
const MOST_VISITORS = 10_000;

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

/** Counts per visitor over the last 24 hours, in memory. */
export class VisitorLimit {
  readonly most: number;
  readonly #spent = new Map<string, { at: number; n: number }[]>();

  constructor(most: number) {
    this.most = most;
  }

  left(visitor: string, now = Date.now()): number {
    return Math.max(0, this.most - this.#used(visitor, now).reduce((sum, e) => sum + e.n, 0));
  }

  /** Counts `n` and gives 0 when they fit; otherwise counts nothing and gives the seconds to wait. */
  take(visitor: string, n: number, now = Date.now()): number {
    if (n === 0) return 0;
    if (n > this.most) return DAY / 1000;
    let over = n - this.left(visitor, now);
    if (over <= 0) {
      this.add(visitor, n, now);
      return 0;
    }
    for (const entry of this.#used(visitor, now)) {
      over -= entry.n;
      if (over <= 0) return Math.max(1, Math.ceil((entry.at + DAY - now) / 1000));
    }
    return DAY / 1000;
  }

  /** Counts calls that were not expected, such as a second try, or gives back those not made. */
  add(visitor: string, n: number, now = Date.now()): void {
    if (n === 0) return;
    const entries = [...this.#used(visitor, now), { at: now, n }];
    this.#spent.delete(visitor);
    this.#spent.set(visitor, entries);
    for (const oldest of this.#spent.keys()) {
      if (this.#spent.size <= MOST_VISITORS) break;
      this.#spent.delete(oldest);
    }
  }

  #used(visitor: string, now: number): { at: number; n: number }[] {
    return (this.#spent.get(visitor) ?? []).filter((e) => e.at > now - DAY);
  }
}

/** True when a page of another website made the request. An agent sends neither header. */
export function fromAnotherSite({ headers }: Pick<IncomingMessage, "headers">): boolean {
  const site = headers["sec-fetch-site"];
  if (site !== undefined && site !== "same-origin" && site !== "none") return true;
  return headers.origin !== undefined && URL.parse(headers.origin)?.host !== headers.host;
}
