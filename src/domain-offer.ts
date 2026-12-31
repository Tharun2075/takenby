/**
 * A page that only offers a domain of the name, or says that it is parked. It shows nobody who uses the name, but the address is
 * taken. What decides is the title and the address, not words in the page's text: a site that is used can speak of a sale too.
 * On the first page of the name's own address the words are read widely, because hardly anything else speaks of a sale of "this
 * domain" there. When they may be an offer and may be something else, the page is one that was found and not confirmed. Elsewhere, for
 * example in news, every part of the title must be understood, but for a page of a market.
 */
import type { Offer } from "./facts.ts";
import { partsOf } from "./kind.ts";
import { domainLabel, fold, hasLabel, sameName } from "./names.ts";

/** Where names are offered for sale, or stand until somebody uses them. */
const SELLERS = ["sedo.com", "sedoparking.com", "dan.com", "afternic.com", "hugedomains.com", "godaddy.com", "undeveloped.com", "brandbucket.com", "squadhelp.com", "atom.com", "buydomains.com",
  "domainmarket.com", "efty.com", "above.com", "bodis.com", "parkingcrew.net", "namecheap.com", "porkbun.com", "dynadot.com", "uniregistry.com", "domainnamesales.com", "spaceship.com",
  "namebrokers.com", "domainnames.com", "domainagents.com", "snapnames.com", "namejet.com", "dropcatch.com", "saw.com", "mediaoptions.com", "gritbrokerage.com", "brandpa.com", "brandroot.com", "novanym.com", "flippa.com",
  "epik.com", "name.com", "namesilo.com", "sav.com", "parklogic.com", "networksolutions.com"];
export const isSeller = (host: string): boolean => SELLERS.some((seller) => host === seller || host.endsWith(`.${seller}`));
/** A host that says itself that it is about domains. Alone it proves nothing: so may a firm's. */
export const speaksOfDomains = (host: string): boolean => /(?:^domains?|domains|domain-?names?)$/.test(domainLabel(host));
/** A part of a title that is the name of a market. It counts only beside words of an offer. */
const isMarketName = (part: string): boolean => isSeller(part.replace(/^www\./, "")) || SELLERS.some((seller) => fold(part) === fold(domainLabel(seller))) || /^(?:\S+ )?\S*(?:domains?|domain ?names?|aftermarket|name ?brokers?)(?:\.[a-z]{2,})?$/.test(part);

const SALE = "(?:for sale|available for (?:sale|purchase))";
const IS = "(?:is|may be|might be) (?:(?:now|currently|also) )?";
const ACT = "(?:inquire|enquire|buy|order|bid) (?:now|today|here)|make (?:an|your) offer|get a (?:price|quote)";
/** What may follow: a price, and what the visitor is asked to do. */
const TAIL = String.raw`(?: for \$?\d[\d.,]*)?(?:[.!] (?:${ACT}))?`;
const DOMAIN = "(?:(?:ultra-?)?premium )?(?:website |web )?domain(?: name)?";
/** A question mark and the dots of a cut title stay: what they leave open is not certain. */
const tidy = (part: string) => part.toLowerCase().replace(/\s+/g, " ").replace(/(?<![.!])(?:!+|\.)$/, "");
/** However the hyphens are set. */
const spelled = (labels: string[]) => labels.map((label) => [...label].join("-?")).join("|");
const hostWithout = (url: URL) => url.hostname.toLowerCase().replace(/^ww(?:w|\d+)\./, "");

const FIRST_PAGE = /^\/(?:(?:lander|parking|(?:domain-?)?for-?sale|(?:index|default|home)(?:\.\w+)?)\/?)?$/i;
/** "unclear": it may be an offer, and it may be something else. */
type AtHome = Offer | "unclear" | null;
/** The wide reading, for the first page of the name's own address. */
function atHome(title: string, host: string, name: string, labels: string[]): AtHome {
  const address = String.raw`(?:https?:\/\/)?(?:www\.)?(?<at>(?:${spelled(labels)})(?:\.[a-z]{2,}){1,2})\/?`;
  const site = "(?:web ?site|site|web ?page)";
  const named = `(?:(?:(?:the|die|diese|le|ce|el|este) )?(?:${DOMAIN}|nom de domaine|domaine|dominio) )?${address}(?: ${DOMAIN})?`;
  const thisDomain = `(?:this|the) ${DOMAIN}|diese domain|(?:le|ce) (?:nom de )?domaine|(?:el|este) dominio`;
  const thisPlace = `${thisDomain}|this (?:${site}|name)|diese (?:web ?site|webseite|internetseite|seite)|ce site(?: web)?|este sitio(?: web)?`;
  const sale = `(?:(?:${IS})?${SALE}|(?:steht |ist )?(?:zu verkaufen|zum verkauf)|(?:est )?(?:à vendre|en vente)|(?:está |esta )?(?:en venta|a la venta))`;
  const free = `(?:${IS})?available`;
  const tail = String.raw`(?: for (?:[$€£] ?)?\d[\d.,]*(?: ?(?:usd|eur|dollars|euros))?)?(?: (?:at|on|via|through|from) [^.!?]+)?(?:[.!] (?:${ACT})| ?(?:\.{3}|…))?`;
  const words = (...all: string[]) => (part: string) => {
    for (const one of all) {
      const match = new RegExp(`^(?:${one})$`).exec(part);
      if (match) return { at: match.groups?.at };
    }
    return null;
  };
  const isName = (part: string) => sameName(part, name);
  // A name that is such a word itself stays the name.
  const all = partsOf(title).map(tidy);
  const parts = all.filter((part) => !isName(part));
  const isMarket = (part: string) => !isName(part) && isMarketName(part);
  const bare = words(address);

  /** Enough alone, whatever else stands in the title. */
  const offers = words(`${named} ${sale}${tail}`, `(?:${thisPlace}) ${sale}${tail}`, `${named} ${free}`, `(?:${thisDomain}) ${free}`,
    `(?:buy|purchase|acquire|make an offer (?:on|for)|(?:inquire|enquire) about) ${named}`, `(?:buy|purchase|acquire|get|own|make an offer (?:on|for)|(?:inquire|enquire) about) this (?:${DOMAIN}|${site}|name)`,
    `(?:diese domain|(?:die )?domain ${address}) kaufen`, `acheter (?:ce (?:nom de )?domaine|(?:le (?:nom de )?domaine )?${address})`, `comprar (?:este dominio|(?:el dominio )?${address})`);
  const parked = words(`(?:${named}|${thisPlace}|${site}|${DOMAIN}) (?:is )?parked(?: free)?(?: (?:at|by|with|on) \\S+)?`, `(?:${named}|${thisDomain}) (?:ist geparkt|est (?:parqué|garé)|está (?:aparcado|estacionado))`,
    `(?:${named}|this ${DOMAIN}) (?:is |has been )?registered(?: (?:at|with|by) \\S+)?`, "registered (?:at|with|by) \\S+\\.\\S+", "(?:parked free,? )?courtesy of (?:an? )?\\S+");
  /** Words of an offer that do not say of what. They count when nothing else stands in the title but the name and a market. */
  const speaks = words(`(?:a |an )?${DOMAIN} (?:${sale}${tail}|${free})`, `(?:a )?(?:web ?site|domaine|nom de domaine|dominio) ${sale}`);
  const mayParked = words(`parked ${DOMAIN}`, `${DOMAIN} parked`, "parking page", `(?:web|${DOMAIN}) parking(?: page)?`, "parked free", "parked (?:free )?(?:at|by|with) \\S+", "geparkte domain", "domaine (?:parqué|garé)", "dominio (?:aparcado|estacionado)");
  /** A firm or a shop of the name says this too, so with anything else beside it, it says nothing. */
  const trades = words("(?:(?:premium )?domain(?: name)?|name) broker(?: services?)?", "(?:ultra-?)?premium domain(?: name)?", "make an offer");
  const ofName = (part: string) => {
    const said = /^(?:buy|purchase|acquire) (.+)$/.exec(part)?.[1];
    if (said) return isName(said) ? "buy" : null;
    const sold = new RegExp(`^(.+?) ${sale}${tail}$`).exec(part)?.[1];
    return sold && isName(sold) ? "sale" : null;
  };
  const isParkedName = (part: string) => isName(/^(.+?) (?:is parked(?: free)?(?: (?:at|by|with|on) \S+)?|(?:is )?registered (?:at|with|by) \S+\.\S+)$/.exec(part)?.[1] ?? "");

  const said = (at: string | undefined): Offer => ({ own: host, ...(at && at !== host && { named: at }) });
  for (const part of parts) {
    const offer = offers(part);
    if (offer) return said(offer.at);
  }
  const hasMarket = parts.some(isMarket);
  const isOther = (part: string) => !bare(part) && !isMarket(part) && ![speaks, mayParked, trades].some((of) => of(part)) && !ofName(part);
  const isAll = !parts.some(isOther);
  if (isAll && parts.some((part) => speaks(part) || trades(part) || (hasMarket && ofName(part)))) return said(parts.flatMap((part) => bare(part)?.at ?? [])[0]);
  // "name.com - parked" at name.io says nothing of the page itself.
  if (parts.some((part) => { const at = bare(part)?.at ?? parked(part)?.at; return at && at !== host; })) return null;
  if (parts.some((part) => parked(part) || isParkedName(part))) return { own: host, parked: true };
  if (isAll && parts.some((part) => mayParked(part))) return { own: host, parked: true };
  // "Name - Parked" may be anything.
  if (parts.includes("parked") && all.every((part) => part === "parked" || bare(part) || isMarket(part))) return { own: host, parked: true };
  // The same words with a question, a denial or something else behind them.
  const open = new RegExp(`^(?:${named}|${thisPlace}) ${sale}(?:\\s*[.!?…].*| for (?:[$€£] ?)?\\d.*)$`);
  if (hasMarket && parts.some((part) => open.test(part))) return { own: host };
  return parts.some((part) => open.test(part) || speaks(part) || mayParked(part) || ofName(part) === "sale") ? "unclear" : null;
}

/** The domain of the name that an address speaks of: "/zuvaqen.com", "?d=zuvaqen&e=com", "/zuvaqen/com" or "/zuvaqen-com". */
function domainIn(url: URL, labels: string[]): string | undefined {
  const readable = (text: string) => { try { return decodeURIComponent(text).toLowerCase(); } catch { return text.toLowerCase(); } };
  const whole = new RegExp(String.raw`(?<![a-z0-9.-])(?:www\.)?((?:${spelled(labels)})(?:\.[a-z]{2,}){1,2})(?![a-z0-9-])`).exec(readable(`${url.pathname}${url.search}${url.hash}`))?.[1];
  if (whole) return whole;
  const path = url.pathname.split("/").filter(Boolean).map((part) => ({ key: "", value: readable(part) }));
  const query = [...url.searchParams].map(([key, value]) => ({ key: key.toLowerCase(), value: value.toLowerCase() }));
  const ENDS = /^\.?((?:com?|net|org)(?:\.[a-z]{2})?|io|dev|app|ai|in|de|fr|es|eu|uk|us|xyz|info|biz|shop|store|online|site|tech)$/;
  for (const parts of [path, query]) for (const [i, { value }] of parts.entries()) {
    const joined = new RegExp(`^(${spelled(labels)})[-_ ]([a-z]{2,})$`).exec(value);
    if (joined && ENDS.test(joined[2]!)) return `${joined[1]}.${joined[2]}`;
    if (!new RegExp(`^(?:${spelled(labels)})$`).test(value)) continue;
    // Its own field says what it is. Without one, the next part may be the ending.
    const ending = parts.find(({ key }) => /^(?:e|ext|extension|tld|ending|suffix|zone)$/.test(key))?.value.replace(/^\./, "") ?? (/^(?:lang|locale|country|ref|source)/.test(parts[i + 1]?.key ?? "") ? undefined : ENDS.exec(parts[i + 1]?.value ?? "")?.[1]);
    if (ending && /^[a-z]{2,}(?:\.[a-z]{2,})?$/.test(ending)) return `${value}.${ending}`;
  }
  return undefined;
}

/** The strict reading, for a page at another address. "name.com is for sale" there can be news of a firm that uses the name. */
function elsewhere(title: string, url: URL, name: string, labels: string[]): Offer | null {
  const host = hostWithout(url);
  const isMarket = isSeller(host) || speaksOfDomains(host);
  const address = String.raw`(?:www\.)?(?<at>(?:${spelled(labels)})(?:\.[a-z]{2,}){1,2})`;
  const named = `(?:the )?(?:${DOMAIN} )?${address}(?: ${DOMAIN})?`;
  const FORMS: [string, "sale" | "this" | "parked" | "bare"][] = [
    [`${named} (?:${IS})?${SALE}${TAIL}`, "sale"], [`(?:buy|purchase|acquire) (?:the )?${DOMAIN} ${address}`, "sale"],
    // "Domain for sale" alone can be the name of a thing.
    [`${DOMAIN} ${IS}${SALE}${TAIL}`, "sale"], [`(?:(?:ultra-?)?premium domain|(?:premium )?domain name) ${SALE}${TAIL}`, "sale"],
    [`(?:this|the) ${DOMAIN} (?:${IS})?${SALE}${TAIL}`, "this"], ["(?:buy|purchase) this domain(?: name)?", "this"],
    [`${named} is parked`, "parked"], [`(?:(?:this|the) )?${DOMAIN} is parked`, "parked"], [`parked(?: ${DOMAIN})?|domain parking page`, "parked"],
    [`(?:buy|purchase|acquire) ${address}`, isMarket ? "sale" : "bare"], [address, "bare"],
    ...(isMarket ? [[`${DOMAIN} ${SALE}${TAIL}`, "sale"] as [string, "sale"]] : []),
  ];
  const parts = partsOf(title).map(tidy);
  const read = parts.map((part, i) => {
    for (const [words, says] of FORMS) {
      const match = new RegExp(`^(?:${words})$`).exec(part);
      if (match) return { part, says, at: match.groups?.at };
    }
    const sold = isMarket && new RegExp(`^(.+?) (?:${IS})?${SALE}${TAIL}$`).exec(part)?.[1];
    if (sold && sameName(sold, name)) return { part: sold, says: "sale" as const, at: undefined };
    // The name behind something else is that of the site, and so is the host's. In front of something it may be a section, such as "News".
    return (i === 0 && sameName(part, name)) || (i > 0 && (sameName(part, host) || sameName(part, domainLabel(host)))) ? { part, says: "bare" as const, at: undefined } : null;
  });
  // On a market's page nothing else is meant by a whole sentence, whatever stands beside it.
  const known = read.flatMap((r) => r ?? []);
  if (known.length < read.length && !(isMarket && known.some((r) => r.says === "sale" && r.at))) return null;
  const [at, ...others] = new Set(known.flatMap((r) => r.at ?? []));
  if (others.length > 0) return null;
  const isSaid = (...ways: string[]) => known.some((r) => ways.includes(r.says));
  const inUrl = domainIn(url, labels);
  // Elsewhere "this domain" can be that of the page.
  if (at) return isSaid("sale", "this") && (isMarket || known.some((r) => r.says !== "bare" && r.part.includes("domain")) || (inUrl === at && (/domain/i.test(url.href) || isApart(url, at)))) ? { named: at } : null;
  return isSaid("sale", ...(isMarket ? ["this"] : [])) && sameName(known[0]!.part, name) ? (inUrl ? { named: inUrl } : {}) : null;
}
/** The address has the name and the ending in fields of their own, as only a market's has. */
const isApart = (url: URL, at: string): boolean => !url.href.toLowerCase().includes(at);

const readAt = ({ title, url }: { title: string; url: URL }, name: string, labels: string[]): AtHome => {
  if (labels.length === 0) return null;
  const host = hostWithout(url);
  if (!hasLabel(host, labels)) return elsewhere(title, url, name, labels);
  // Deeper on the name's own site it is an article or a product, and at a part of it perhaps a customer's page.
  return host.split(".")[0] === domainLabel(host) && FIRST_PAGE.test(url.pathname) ? atHome(title, host, name, labels) : null;
};
/** `labels` are the spellings of the name that a domain can have. */
export function offerOf(page: { title: string; url: URL }, name: string, labels: string[]): Offer | null {
  const read = readAt(page, name, labels);
  return read === "unclear" ? null : read;
}
/** At the name's own address: the title may offer the domain and may mean something else. */
export const mayOffer = (page: { title: string; url: URL }, name: string, labels: string[]): boolean => readAt(page, name, labels) === "unclear";
export const MAY_OFFER = "its title may be an offer to sell the domain";

/** In a sentence without its end, for the advice and the list of remarks. */
export function offerSaid({ own, named, parked }: Offer, host: string): string {
  if (own) return parked ? `${own} opens a page that says that the domain is parked` : `${own} opens a page that offers the domain ${named ? `${named} ` : ""}for sale`;
  return `A page on ${host} says that ${named ? `the domain ${named}` : "a domain of this name"} is for sale`;
}
