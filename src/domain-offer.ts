/**
 * A page that only offers a domain of the name, or says that it is parked. It shows nobody who uses the name, but the
 * address is taken. Read from whole parts of the title, so that a firm that sells houses or brokers domains is none. When
 * that is not certain, it is an ordinary page. No market is known here by name.
 */
import type { Offer } from "./facts.ts";
import { partsOf } from "./kind.ts";
import { domainLabel, sameName } from "./names.ts";

const FOR_SALE = String.raw`(?:(?:is|may be|might be) )?(?:(?:now|currently|also) )?(?:for sale|available for (?:sale|purchase))`;
/** What may follow: where it is sold and for how much. "By owner" is said of houses. */
const TAIL = String.raw`(?:[.!?] .*| (?:at|on|via|through|from) .*| for \$?\d.*)?`;
const DOMAIN = "(?:(?:ultra-?)?premium )?(?:website |web )?domain(?: name)?";
const tidy = (part: string) => part.toLowerCase().replace(/\s+/g, " ").replace(/[\s.…!?]+$/, "");
/** The page's own words where the title is nothing but the name or the address. */
const TEXT_READ = 600;

/** `labels` are the spellings of the name that a domain can have. */
export function offerOf({ title, url, text = "" }: { title: string; url: URL; text?: string }, name: string, labels: string[]): Offer | null {
  if (labels.length === 0) return null;
  const host = url.hostname.toLowerCase().split(".");
  const label = labels.find((l) => domainLabel(url.hostname) === l);
  const own = label && host.slice(host.lastIndexOf(label)).join(".");
  // Elsewhere "name.com is for sale" may be news of a firm that uses the name, so there the page must speak of domains.
  if (!own && !/domain/i.test(`${title} ${url.href}`)) return null;

  const address = String.raw`(?:www\.)?(?<at>(?:${labels.join("|")})(?:\.[a-z]{2,}){1,2})`;
  /** "the domain name.com", "name.com domain name" */
  const named = `(?:the )?(?:${DOMAIN} )?${address}(?: ${DOMAIN})?`;
  const parts = partsOf(title).map(tidy);
  const atIn = (words: string, part = "") => new RegExp(`^${words}$`).exec(part)?.groups?.at;
  const offer = (at?: string): Offer => ({ ...(own && { own }), ...(at && at !== own && { named: at }) });
  for (const part of parts) {
    const at = atIn(`${named} ${FOR_SALE}${TAIL}`, part) ?? atIn(`(?:buy|purchase|acquire) ${named}${TAIL}`, part);
    if (at) return offer(at);
  }
  // Without the address it must be plain that the domain of this name is meant.
  const first = atIn(address, parts[0]);
  const here = new RegExp(`^(?:(?:the|this|a) )?${DOMAIN} ${FOR_SALE}${TAIL}$|^(?:buy|purchase) this domain(?: name)?$${own ? "|^premium domain broker service$" : ""}`);
  if ((own || first || sameName(parts[0] ?? "", name)) && parts.some((part) => here.test(part))) return offer(first);
  if (!own) return null;
  // A broker's words, which a firm may have in its title too. So nothing else may stand there but the name and the address.
  const broker = new RegExp(`^(?:(?:(?:premium )?domain(?: name)?|name) broker(?: services?)?|premium domain(?: name)?|make an offer(?: (?:on|for) (?:this domain(?: name)?|${address.replace("?<at>", "?:")}))?|(?:inquire|enquire) about (?:this domain(?: name)?|${address.replace("?<at>", "?:")}))$`);
  if (parts.some((part) => broker.test(part)) && parts.every((part) => broker.test(part) || sameName(part, name) || atIn(address, part))) return { own };
  // Only at the name's own address: other languages, and what a registrar puts there.
  const elsewhere = new RegExp(`^(?:die )?(?:domain|domaine|dominio)(?: ${address})?(?: .*)? (?:zu verkaufen|zum verkauf|à vendre|en venta)$|^(?:${address.replace("?<at>", "?:")}|(?:(?:the|this) )?${DOMAIN}) (?:(?:is|may be|might be) )?available$|^(?:get|own) this domain(?: name)?$`);
  if (parts.some((part) => elsewhere.test(part))) return { own };
  const parked = new RegExp(`^(?:(?:${named}|(?:this )?${DOMAIN}) (?:is )?parked|parked ${DOMAIN}|(?:${DOMAIN} )?parking page|(?:web|${DOMAIN}) parking|(?:(?:this )?(?:${DOMAIN}|website|web page) is )?parked free|(?:website|web page) is parked|(?:(?:this )?${DOMAIN} is )?parked (?:free )?(?:at|by|with) \\S+|registered (?:at|with|by) \\S+\\.\\S+|this domain (?:is|has been) registered${first ? "|parked" : ""})$`);
  if (parts.some((part) => parked.test(part))) return { own, parked: true };
  // Many such pages have no title but the address, and say it in their first words.
  if (!parts.every((part) => sameName(part, name) || atIn(address, part))) return null;
  const start = text.slice(0, TEXT_READ).toLowerCase().replace(/\s+/g, " ");
  const says = (words: string) => new RegExp(`(?<![\\p{L}\\p{N}.-])(?:${words})(?![\\p{L}\\p{N}?]| by owner)`, "u").test(start);
  const meant = first ? `(?:${named}|this ${DOMAIN})` : named;
  if (says(`${meant} (?:is|may be|might be) ${FOR_SALE}`) || (first && says("buy this domain"))) return { own };
  return says(`${meant} is parked`) ? { own, parked: true } : null;
}

/** In a sentence without its end, for the advice and the list of remarks. */
export function offerSaid({ own, named, parked }: Offer, host: string): string {
  if (own) return parked ? `${own} opens a page that says that the domain is parked` : `${own} opens a page that offers the domain ${named ? `${named} ` : ""}for sale`;
  return `A page on ${host} says that ${named ? `the domain ${named}` : "a domain of this name"} is for sale`;
}
