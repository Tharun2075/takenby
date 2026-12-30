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

/** One of several, so that "stories" and "story" are one kind. Used on both sides and never shown, so it need not be good English. */
const oneOf = (word: string) => (word.length < 4 ? word : (/(?:x|ch|sh|ss|zz)es$/.test(word) ? word.slice(0, -2) : word.replace(/([^su])s$/, "$1")).replace(/ie$/, "y"));
/**
 * How the visitor's words may stand in an encyclopedia title, as in "Name (garden lamp)": one of the kind, in small letters.
 * Two forms where the end does not tell which is right: "stories" is a story, and "movies" a movie.
 */
export function titleKinds(kind: string): string[] {
  const small = kind.replace(/(?<![\p{L}\p{M}])\p{Lu}[\p{Ll}\p{M}]+(?![\p{L}\p{M}])/gu, (word) => word.toLowerCase());
  if (/(?:series|species|[su]s)$/i.test(small) || !/[\p{L}\p{M}]{3}s$/u.test(small)) return [small];
  if (/ies$/.test(small)) return [small.replace(/ies$/, "y"), small.slice(0, -1)];
  return [/(?:x|ch|sh|ss|zz)es$/.test(small) ? small.slice(0, -2) : small.slice(0, -1)];
}
/** With one of these begins what is said about the thing. What comes after it is no longer the thing itself. */
const ABOUT_IT = /^(?:about|as|at|by|between|during|featuring|for|from|in|into|of|off|on|over|since|starring|that|to|under|where|which|who|whose|with)$/;
/** So does a word like "written" or "published", but only before one of those or a year: "animated film" is a film. */
const DONE = /^(?:built|made|run|set|shown|sung|written|\p{L}{2,}ed)$/u;
/** A thing that is not, is no longer, or was never one of the kind. */
const NOT_ONE = /^(?:anti|not|no|non|never|former|formerly|defunct|dissolved|extinct|cancelled|canceled|fictional|planned|proposed|unfinished|unreleased)$/;
/**
 * What a description says the thing is, when that is what the visitor is naming, and null otherwise: "2016 stage musical
 * by …" is "a musical". "Song from a musical" and "musical theatre venue" are not. The words of the kind must end what
 * the thing is called, so a description that only mentions them says nothing.
 */
export function saysItIs(description: string, kind: string): string | null {
  const pieces = (text: string) => text.split(/[^\p{L}\p{M}\p{N}+#]+/u).filter(Boolean).map((as) => ({ as, word: fold(as), one: oneOf(fold(as)) }));
  const wanted = pieces(kind);
  // A full stop ends a sentence only after a word, not in "U.S.".
  const words = pieces(description.split(/[,;:(]|(?<=\p{Ll}{2})\.(?=\s|$)|\s[-–—]\s/u)[0]!);
  const end = words.findIndex(({ word }, i) => ABOUT_IT.test(word) || (DONE.test(word) && /^\d/.test(words[i + 1]?.word ?? "")) || (DONE.test(word) && ABOUT_IT.test(words[i + 1]?.word ?? "")));
  const called = end < 0 ? words : words.slice(0, end);
  const last = called.slice(-wanted.length);
  if (wanted.length === 0 || last.length < wanted.length || last.some(({ one }, i) => one !== wanted[i]!.one) || called.some(({ word }) => NOT_ONE.test(word))) return null;
  // The visitor's own words, but "musicals" as the description has it. Letters that are all large, as in "TV show", stay.
  const said = wanted.map((w, i) => (w.word === last[i]!.word ? w.as : last[i]!.as)).map((as) => (/^\p{Lu}\p{Ll}+$/u.test(as) ? as.toLowerCase() : as)).join(" ");
  return /(?:series|species)$/.test(said) ? `${/^[aeiou]/i.test(said) ? "an" : "a"} ${said}` : oneKind(said);
}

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
