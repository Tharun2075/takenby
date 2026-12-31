/**
 * A page that only offers a domain of the name, or says that it is parked. It shows nobody who uses the name, but the
 * address is taken. Only the title is read, and every part of it must be understood: one part that is not, a question or
 * a cut end, and it is an ordinary page. Only behind a whole sentence on the domain's own first page may anything stand. The text is not read: a site that is used can speak of a sale too. No market is
 * known here by name.
 */
import type { Offer } from "./facts.ts";
import { partsOf } from "./kind.ts";
import { domainLabel, sameName } from "./names.ts";

const SALE = "(?:for sale|available for (?:sale|purchase))";
const IS = "(?:is|may be|might be) (?:(?:now|currently) )?";
/** What may follow: a price, and what the visitor is asked to do. */
const TAIL = String.raw`(?: for \$?\d[\d.,]*)?(?:[.!] (?:(?:inquire|enquire|buy) now|make (?:an|your) offer|get a (?:price|quote)))?`;
const DOMAIN = "(?:premium )?(?:website |web )?domain(?: name)?";
/** A question mark and the dots of a cut title stay: what they leave open is not certain. */
const tidy = (part: string) => part.toLowerCase().replace(/\s+/g, " ").replace(/(?<!\.)[.!]$/, "");

/** `labels` are the spellings of the name that a domain can have. */
export function offerOf({ title, url }: { title: string; url: URL }, name: string, labels: string[]): Offer | null {
  if (labels.length === 0) return null;
  const host = url.hostname.toLowerCase().replace(/^ww(?:w|\d+)\./, "");
  const isOwn = labels.includes(domainLabel(host));
  // Deeper on the name's own site it is an article or a product. "/lander" is where a parked domain leads.
  if (isOwn && !(labels.includes(host.split(".")[0]!) && /^\/(?:lander\/?)?$/.test(url.pathname))) return null;

  const address = String.raw`(?:www\.)?(?<at>(?:${labels.join("|")})(?:\.[a-z]{2,}){1,2})`;
  const named = `(?:the )?(?:${DOMAIN} )?${address}(?: ${DOMAIN})?`;
  const FORMS: [string, "sale" | "this" | "parked" | "bare"][] = [
    [`${named} (?:${IS})?${SALE}${TAIL}`, "sale"], [`(?:buy|purchase|acquire) (?:the )?${DOMAIN} ${address}`, "sale"],
    // "Domain for sale" alone can be the name of a thing.
    [`${DOMAIN} ${IS}${SALE}${TAIL}`, "sale"], [`(?:premium domain|(?:premium )?domain name) ${SALE}${TAIL}`, "sale"],
    [`(?:this|the) ${DOMAIN} (?:${IS})?${SALE}${TAIL}`, "this"], ["(?:buy|purchase) this domain(?: name)?", "this"],
    [`${named} is parked`, "parked"], [`(?:(?:this|the) )?${DOMAIN} is parked`, "parked"], [`parked(?: ${DOMAIN})?|domain parking page`, "parked"],
    [address, "bare"], [`(?:buy|purchase|acquire) ${address}`, "bare"],
  ];
  const readAs = (part: string, i: number) => {
    for (const [words, says] of FORMS) {
      const match = new RegExp(`^(?:${words})$`).exec(part);
      if (match) return { part, says, at: match.groups?.at };
    }
    // The name behind something else is that of the site. Elsewhere so is the host's, and in front of something it may be a section, such as "News".
    return (i === 0 && sameName(part, name)) || (!isOwn && i > 0 && (sameName(part, host) || sameName(part, domainLabel(host)))) ? { part, says: "bare", at: undefined } : null;
  };
  /** On its own first page one whole sentence about this very domain is enough. Behind it stands mostly the name of a market. */
  const inOneSentence = (): Offer | null => {
    const said = title.split(/\s*[|·•»›]\s*|\s+[-–—]\s+/).filter(Boolean);
    const whole = new RegExp(`^(?:(?:${named}|this ${DOMAIN}) ${IS}${SALE}${TAIL}|(?:buy|purchase) this domain(?: name)?)$`);
    const at = said.map((part) => whole.exec(tidy(part))).findIndex((match) => match && (match.groups?.at ?? host) === host);
    return at >= 0 && said.slice(0, at).flatMap(partsOf).map(tidy).map(readAs).every((r) => r && (r.at ?? host) === host) ? { own: host } : null;
  };
  const parts = partsOf(title).map(tidy);
  const read = parts.map(readAs);
  if (!read.every((r) => r !== null)) return isOwn ? inOneSentence() : null;
  const [at, ...others] = new Set(read.flatMap((r) => r.at ?? []));
  if (others.length > 0) return isOwn ? inOneSentence() : null;
  const isSaid = (...ways: string[]) => read.some((r) => ways.includes(r.says));
  if (isOwn) {
    // A page that says neither its address nor "this domain" may be a shop's.
    if (isSaid("this") || (at && isSaid("sale"))) return { own: host, ...(at && at !== host && { named: at }) };
    return isSaid("parked") && (at ? at === host : !sameName(parts[0]!, name)) ? { own: host, parked: true } : null;
  }
  // Elsewhere "this domain" can be that of the page, and "name.com is for sale" news of a firm that uses the name.
  if (at) return isSaid("sale", "this") && (read.some((r) => r.says !== "bare" && r.part.includes("domain")) || (/domain/i.test(url.href) && url.href.toLowerCase().includes(at))) ? { named: at } : null;
  return isSaid("sale") && sameName(parts[0]!, name) ? {} : null;
}

/** In a sentence without its end, for the advice and the list of remarks. */
export function offerSaid({ own, named, parked }: Offer, host: string): string {
  if (own) return parked ? `${own} opens a page that says that the domain is parked` : `${own} opens a page that offers the domain ${named ? `${named} ` : ""}for sale`;
  return `A page on ${host} says that ${named ? `the domain ${named}` : "a domain of this name"} is for sale`;
}
