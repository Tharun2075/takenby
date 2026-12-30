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
import { mentions, type Name, sameName } from "./names.ts";
import { isOnPlace } from "./places.ts";
import { CallError } from "./reliability.ts";

export function countsForVerdict(result: PlaceResult): boolean {
  return result.state === "answered" && result.page !== null && result.exact && result.readBack?.state === "answered" && result.readBack.works;
}

/** Lists, searches and articles use a word without anybody holding it. */
const NOT_A_HOLDER =
  /^(?:search|find|market|tags?|topics?|category|categories|collections?|browse|explore|keywords?|discover|lists?|blogs?|articles?|news|wiki|posts?|stories|story|questions?|forums?|discussions?|threads?|comments?|help|docs|dictionary|definition)$/i;

/** "Name: a short line | Site" is about Name; "Name guide - Site" is not. */
function titleIs(title: string, name: string): boolean {
  const [first = ""] = title.split(/\s+[-–—|·•]\s+|:\s+|,\s+|\s+\(/);
  return sameName(first, name);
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

export function isExactPage(title: string, url: URL, name: Name, place: string): boolean {
  return titleIs(title, name.display) && mentions(readableAddress(url, place), name.display)
    && !url.pathname.split("/").some((part) => NOT_A_HOLDER.test(part)) && !isSearchPage(url);
}

/**
 * Judges the page as it was read again. `named` means that the site's own service gave the thing
 * exactly this name, so its page only has to show it: a page title there may read "Site - owner/name".
 */
export function judgeReadBack(page: { status: number; url: string; title: string; heading: string }, name: Name, place: string, named: boolean): ReadBackFacts {
  if (page.status < 200 || page.status > 299) return { works: false, why: `the link answers ${page.status}` };
  if (!page.url) throw new CallError("unreadable", "the service did not say where the link ends, so the page could not be confirmed", { layer: "inner" });
  if (!isOnPlace(URL.parse(page.url)?.hostname ?? "", place)) return { works: false, why: "the link now leads to another site" };
  const carries = (text: string) => titleIs(text, name.display) || (named && mentions(text, name.display));
  if (!carries(page.title) && !carries(page.heading)) return { works: false, why: "the page itself does not carry exactly this name" };
  return { works: true };
}
