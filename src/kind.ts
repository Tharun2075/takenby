/**
 * "What are you naming?": reading the visitor's words, reading a title in their light, and saying
 * how the sites were found. The page and the server both run this file, so it uses nothing that
 * only one of them has. It knows no kind of thing and no site.
 */
import type { PlaceResult, SitesResult } from "./facts.ts";
import { fold, sameName, withoutHidden } from "./names.ts";

export class KindError extends Error {}
export const MOST_LETTERS = 40;

/** "a podcast" and "Podcast" are one kind to a search, so the small words before it are left out. */
const BEFORE = /^(?:(?:an?|the|my|our|new)\s+)+(?=\S)/i;

/** Tidies the words. Empty stays empty. Throws a KindError that can be shown as it is. */
export function parseKind(input: string): string {
  if (/\p{Cc}/u.test(input)) throw new KindError("What you are naming contains characters that cannot be used.");
  const text = withoutHidden(input).normalize("NFKC").trim().replace(/\s+/g, " ");
  if (!text) return "";
  // A colon or a quotation mark is a command to some searches.
  const odd = /[^\p{L}\p{M}\p{N} .,'’&+#()/-]/u.exec(text)?.[0];
  if (odd) throw new KindError(`What you are naming cannot contain "${odd}". Use a few plain words.`);
  if ([...text].length > MOST_LETTERS) throw new KindError(`Say what you are naming in at most ${MOST_LETTERS} characters.`);
  if (!/\p{L}/u.test(text)) throw new KindError("What you are naming needs at least one letter.");
  return text.replace(BEFORE, "");
}

/** "a lamp", "an oven", and "lamps" as it is. */
export const oneKind = (kind: string): string => (/[^su]s$/i.test(kind) ? kind : `${/^[aeiou]/i.test(kind) ? "an" : "a"} ${kind}`);

/** "a, b and c" */
const spoken = (all: string[]): string => all.join(", ").replace(/, ([^,]*)$/, " and $1");

// ---- What a title says ----------------------------------------------------

const BREAK = /\s*[|·•»›]\s*|\s+[-–—]\s+|:\s+|,\s+|\s+\(|\)\s*/;
/** The parts of "Name (2018) Kind | Site". */
export const partsOf = (title: string): string[] => title.split(BREAK).map((part) => part.trim()).filter(Boolean);
/** A year tells things of one name apart, and is no part of the name. */
const YEAR = /^(?:19|20)\d\d$/;

const SMALL_WORDS = new Set(["a", "an", "and", "at", "for", "from", "in", "of", "on", "the"]);
const single = (word: string) => (word.length > 3 ? word.replace(/s$/, "") : word);
const wordsIn = (text: string) => text.split(/[^\p{L}\p{M}\p{N}+#]+/u).map(fold).filter(Boolean);

/** `usual` are parts that other titles on that site have too. */
export interface TitleContext { name: string; kind: string; place: string; usual?: string[] }
export interface TitleSays {
  /** One of the titles is this name, with nothing after it but the site's name, the kind, or what the site always adds. */
  exact: boolean;
  /** The page says that it is one of the kind, or the site keeps it among them. */
  kind: boolean;
}

/** Reads the titles of one page: as found, as read again, and its main heading. */
export function whatPageSays(titles: string[], url: URL, { name, kind, place, usual = [] }: TitleContext): TitleSays {
  const kindWords = wordsIn(kind).map(single);
  const site = fold(place);
  const ofSite = (word: string) => word.length > 2 && site.includes(word);
  const ofKind = (word: string) => kindWords.includes(single(word));
  const always = new Set(usual.map(fold));
  const adds = (part: string) => always.has(fold(part)) || ofSite(fold(part)) || wordsIn(part).every((w) => SMALL_WORDS.has(w) || YEAR.test(w) || ofSite(w) || ofKind(w));
  /** "Lamp Shop" on lampshop.example is the site's name, and no word about this page. */
  const isBrand = (part: string) => {
    const words = wordsIn(part).filter((w) => !SMALL_WORDS.has(w));
    return (ofSite(fold(part)) || words.every(ofSite)) && !words.every(ofKind);
  };
  const saysKind = (words: string[]) => kindWords.length > 0 && kindWords.every((k) => words.some((w) => single(w) === k));

  let exact = false;
  const about: string[] = [];
  for (const title of titles) {
    const [first = "", ...rest] = partsOf(title);
    const onSite = /^(.+?)\s+(?:on|at)\s+(.+)$/i.exec(first);
    const after = sameName(title, name) ? [] : sameName(first, name) ? rest : onSite && sameName(onSite[1]!, name) ? [onSite[2]!, ...rest] : null;
    if (!after) continue;
    exact ||= after.every(adds);
    about.push(...after.filter((part) => !isBrand(part)).flatMap(wordsIn));
  }
  const filed = url.pathname.split("/").slice(0, -1).some((part) => fold(part) !== "" && (saysKind(wordsIn(part)) || single(fold(part)) === single(fold(kind))));
  return { exact, kind: filed || saysKind(about) };
}

// ---- How the sites were found ----------------------------------------------

const sitesOf = (places: PlaceResult[], which: (p: PlaceResult) => boolean) => places.filter(which).map((p) => p.place);
/** Nothing with exactly this name was found there. An unclear page is told as such elsewhere. */
export const hasNoPage = (p: PlaceResult): boolean => p.state === "answered" && (!p.page || (!p.exact && !p.titled?.exact));

/** Two or three short sentences for the page. `places` are what was found on the sites, as far as it is known. */
export function sitesSaid(result: SitesResult, name: string, places: PlaceResult[]): string[] {
  if (result.state === "failed") return [`Sites for “${result.kind}” could not be looked for. The reason: ${result.why}. No site was added.`];
  const { kind, words, of, sites, more } = result;
  const asked = spoken(words.map((word) => `“${kind} called ${word}”`));
  const lost = of < words.length ? ` Only ${of} of the ${words.length} searches answered.` : "";
  const first = result.cached
    ? `We did not know the sites beforehand. An earlier check asked a web search (${result.service}) for ${asked}, and the result is kept for a day. Nothing was asked for them now.`
    : `We did not know the sites beforehand. We asked a web search (${result.service}) for ${asked}.${lost}`;
  if (sites.length === 0) return [first, "No site came up for two of the three words, so no site was added."];
  const second = `Sites that came up again and again: ${spoken(sites.map((s) => `${s.site} (${s.times} of ${of})`))}.${more > 0 ? ` ${more} more came up too, but ${more === 1 ? "is" : "are"} not searched.` : ""}`;
  if (places.length < sites.length) return [first, second, `Now ${name} is being searched on each of them.`];
  const none = sitesOf(places, hasNoPage);
  const failed = sitesOf(places, (p) => p.state === "failed");
  const listed = sitesOf(places, (p) => p.state === "answered" && p.titled?.exact === true && p.readBack?.state === "answered" && p.readBack.works);
  const spared = sitesOf(places, (p) => p.state === "answered" && p.readBack?.state === "spared");
  return [first, second, [
    `Then ${name} was searched on each of them.`,
    ...(listed.length > 0 ? [`A page with exactly this name was found on ${spoken(listed)}.`] : []),
    ...(spared.length > 0 ? [`A page was found on ${spoken(spared)} too, but not opened, because one that works is enough.`] : []),
    ...(none.length > 0 ? [`No page with exactly this name was found on ${spoken(none)}.`] : []),
    ...(failed.length > 0 ? [`${spoken(failed)} could not be checked.`] : []),
  ].join(" ")];
}
