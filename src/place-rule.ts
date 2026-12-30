/**
 * The one rule by which a page on a place the visitor chose may move the verdict:
 *
 *   1. the search result is about something with exactly this name,
 *   2. the page was read again, answered, is still on that place, and carries exactly the name.
 *
 * A similar name, a dead link, or a page that only mentions the word never moves it.
 * Setting PLACES_COUNT=off turns the rule off: then no page is read again, so none counts.
 */
import type { PlaceResult, ReadBackFacts } from "./facts.ts";
import { isNameAndKind, whatPageSays } from "./kind.ts";
import { mentions, type Name, sameName } from "./names.ts";
import { CODE_HOSTS } from "./needs.ts";
import { isOnPlace } from "./places.ts";
import { CallError } from "./reliability.ts";

export function countsForVerdict(result: PlaceResult): boolean {
  return result.state === "answered" && result.page !== null && result.exact && result.readBack?.state === "answered" && result.readBack.works;
}

/** Lists, searches and articles use a word without anybody holding it. */
const NOT_A_HOLDER =
  /^(?:search|find|market|tags?|topics?|category|categories|collections?|browse|explore|keywords?|discover|lists?|blogs?|articles?|news|wiki|posts?|stories|story|questions?|forums?|discussions?|threads?|comments?|help|docs|dictionary|definition)$/i;

/** First parts of a code host's addresses that are not accounts. */
const NOT_ACCOUNTS = new Set(["about", "apps", "collections", "contact", "customer-stories", "enterprise", "events", "explore", "features", "issues", "login", "marketplace", "orgs", "pricing", "pulls", "readme", "search", "security", "settings", "signup", "site", "solutions", "sponsors", "topics", "trending", "users"]);
export const isAccount = (part: string): boolean => /^[\w.-]+$/.test(part) && !NOT_ACCOUNTS.has(part.toLowerCase());

export interface Project { host: string; path: string; url: string }
/** The code project that an address on a code host leads to, when the project itself has this name. */
export function projectAt(url: URL, name: string): Project | null {
  const host = url.hostname.replace(/^www\./, "");
  if (!CODE_HOSTS.includes(host)) return null;
  let parts = url.pathname.split("/").filter(Boolean);
  if (host === "sourceforge.net") parts = parts[0] === "projects" || parts[0] === "p" ? parts.slice(0, 2) : [];
  // Groups may lie in groups there; "-" ends the project's own address.
  else if (host === "gitlab.com") parts = parts.includes("-") ? parts.slice(0, parts.indexOf("-")) : parts;
  else parts = parts.slice(0, 2);
  const [first, last] = [parts[0], parts.at(-1)];
  if (parts.length < 2 || !isAccount(first!) || !/^[\w.-]+$/.test(last!) || !sameName(last!.replace(/\.git$/, ""), name)) return null;
  const path = parts.join("/").replace(/\.git$/, "");
  return { host, path, url: `https://${host}/${path}` };
}

/**
 * "Name: a short line | Site" is about Name; "Name guide - Site" is not. With the visitor's own word for what is being
 * named, "Name Kind - Buy" is about it too; what may follow there is decided in one place, `whatPageSays`.
 */
export function titleIs(title: string, name: string, kind = "", place = ""): boolean {
  const [first = ""] = title.split(/\s+[-–—|·•]\s+|:\s+|,\s+|\s+\(/);
  return sameName(first, name) || (isNameAndKind(first, name, kind) && whatPageSays([title], new URL(`https://${place || "x.invalid"}/`), { name, kind, place }).exact);
}

/** A site's own search shows any word that is typed, so such a page says nothing about the name. */
export function isSearchPage(url: URL): boolean {
  return /\/(?:search|find|s|results?|suche|recherche)(?:\/|$)/i.test(url.pathname)
    || [...url.searchParams.keys()].some((key) => /^(?:q|k|s|query|search(?:_?(?:query|term|text))?|keywords?|terms?)$/i.test(key));
}

/**
 * The part of an address that the site chose for this page. The site's own name is left out, and so
 * is the query part, which anybody can write; only an "id" there names the page itself.
 */
export function readableAddress(url: URL, place: string): string {
  const address = `${url.hostname.slice(0, -place.length)} ${url.pathname} ${url.searchParams.get("id") ?? ""}`;
  try {
    return decodeURIComponent(address);
  } catch {
    return address;
  }
}

/** False for a list, a search or an article. When the visitor is naming a blog, the site's blogs are what we look for. */
export const mayHold = (url: URL, kind = ""): boolean =>
  !isSearchPage(url) && !url.pathname.split("/").some((part) => NOT_A_HOLDER.test(part) && !mentions(kind, part) && !mentions(`${kind}s`, part));

/** `naming` is what the visitor is naming, also when the website was chosen by hand and not found for it (`kind`). */
export function isExactPage(title: string, url: URL, name: Name, place: string, kind?: string, naming = kind): boolean {
  return titleIs(title, name.display, naming, place) && mentions(readableAddress(url, place), name.display) && mayHold(url, kind);
}

/**
 * Judges the page as it was read again. `named` means that the site's own service gave the thing
 * exactly this name, so its page only has to show it: a page title there may read "Site - owner/name".
 */
export function judgeReadBack(page: { status: number; url: string; title: string; heading: string }, name: Name, place: string, named: boolean, kind?: string, naming = kind): ReadBackFacts {
  if (page.status < 200 || page.status > 299) return { works: false, why: `the link answers ${page.status}` };
  if (!page.url) throw new CallError("unreadable", "the service did not say where the link ends, so the page could not be confirmed", { layer: "inner" });
  if (!isOnPlace(URL.parse(page.url)?.hostname ?? "", place)) return { works: false, why: "the link now leads to another site" };
  const carries = (text: string) => titleIs(text, name.display, naming, place) || (named && mentions(text, name.display));
  if (!carries(page.title) && !carries(page.heading)) return { works: false, why: "the page itself does not carry exactly this name" };
  return { works: true, ...(kind !== undefined && { titles: [page.title, page.heading].filter(Boolean) }) };
}
