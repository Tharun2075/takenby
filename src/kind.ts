/**
 * "What are you naming?": reading the visitor's words, reading a title in their light, and saying
 * how the sites were found. The page and the server both run this file, so it uses nothing that
 * only one of them has. It knows no kind of thing and no site.
 */
import { storesSaid, withoutStore } from "./app-stores.ts";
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

/**
 * Words of the language that are not counted, or have one form for one and several. Nobody says "a music" or "two furnitures".
 * They are words for kinds of things in general; no product, brand or website is among them. "-ware" and "-wear" are read from
 * the ending.
 */
const UNCOUNTED = new Set(`
  furniture clothing apparel jewellery jewelry lighting bedding flooring packaging stationery equipment machinery gear luggage baggage
  merchandise cutlery crockery pottery upholstery embroidery confectionery hosiery lingerie perfumery makeup decor fashion
  music art poetry prose literature fiction nonfiction photography architecture jazz folklore entertainment
  coffee tea water milk wine beer whisky whiskey gin rum vodka tequila brandy cider chocolate cheese bread butter honey sugar salt flour
  rice pasta meat beef pork poultry seafood food fruit popcorn candy tofu yogurt yoghurt
  wood leather silk cotton wool linen denim velvet steel gold silver porcelain
  advice information education training insurance banking finance accounting research tourism travel transport transportation accommodation
  advertising marketing publishing gambling gaming cooking baking gardening farming fishing knitting sewing camping hiking cycling running
  swimming surfing skiing fitness wellness health healthcare childcare skincare haircare nutrition homework knowledge energy electricity
  money cash traffic weather legislation content
  chess poker bingo tennis golf rugby hockey yoga pilates karate judo
  sheep deer fish cattle livestock salmon trout cod tuna squid shrimp bison moose swine aircraft spacecraft watercraft hovercraft offspring
`.trim().split(/\s+/));
/** The last word of what the kind is called: "furniture" of "garden furniture", and "piece" of "piece of furniture". */
export const isUncounted = (kind: string): boolean => {
  const word = fold(kind.trim().split(/\s+(?:of|for|with|in|from|on|by|to)\s+/i)[0]!.split(/[\s/-]+/).at(-1)!);
  return UNCOUNTED.has(word) || /\p{L}(?:ware|wear)$/u.test(word);
};
/** "a lamp", "an oven", and "lamps" or "music" as it is. */
export const oneKind = (kind: string): string => (/[^su]s$/i.test(kind) || isUncounted(kind) ? kind : `${/^[aeiou]/i.test(kind) ? "an" : "a"} ${kind}`);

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
 * Two forms where the end does not tell which is right: "stories" is a story and "movies" a movie, "lamps" is a lamp and
 * "news" stays. Words typed all in capitals are taken as small ones, but "TV" in "TV SERIES" stays.
 */
export function titleKinds(kind: string): string[] {
  if (!/\p{Ll}/u.test(kind) && /\p{Lu}/u.test(kind)) {
    const typed = kind.replace(/[\p{L}\p{M}]{4,}/gu, (word) => word.toLowerCase());
    return typed === kind ? [kind.toLowerCase(), kind] : titleKinds(typed);
  }
  const small = kind.replace(/(?<![\p{L}\p{M}])\p{Lu}[\p{Ll}\p{M}]+(?![\p{L}\p{M}])/gu, (word) => word.toLowerCase());
  if (/(?:series|species|[su]s)$/i.test(small) || !/[\p{L}\p{M}]{3}s$/u.test(small)) return [small];
  if (/ies$/.test(small)) return [small.replace(/ies$/, "y"), small.slice(0, -1)];
  return /(?:x|ch|sh|ss|zz)es$/.test(small) ? [small.slice(0, -2)] : [small.slice(0, -1), small];
}
/** With one of these begins what is said about the thing. What comes after it is no longer the thing itself. */
export const ABOUT_IT = /^(?:about|as|at|by|between|during|featuring|for|from|in|into|of|off|on|over|since|starring|that|to|under|where|which|who|whose|with)$/;
/** So does a word like "written" or "published", but only before one of those or a year: "animated film" is a film. */
export const DONE = /^(?:built|made|run|set|shown|sung|written|\p{L}{2,}ed)$/u;
/** A thing that is not, is no longer, or was never one of the kind. */
export const NOT_ONE = /^(?:anti|not|no|non|never|former|formerly|defunct|dissolved|extinct|cancelled|canceled|fictional|planned|proposed|unfinished|unreleased)$/;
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

/**
 * What follows the title of the encyclopedia's article in its line. When it is not plainly one of the kind, the line must not
 * read as a finding about the kind. "Something else" is said only when `ownPage` proves it: the encyclopedia has another page
 * for the name and the kind. The words of a description prove nothing, as a "typeface from a font foundry" is a font.
 */
export function articleSaid(description: string, kind: string, ownPage = false): string {
  if (!description) return "";
  if (!kind || saysItIs(description, kind)) return `: ${description}`;
  return `, an article about ${ownPage ? `something else than ${oneKind(kind)}` : "this"}: ${description}`;
}

/** Several of a thing by its ending. "Lens" is taken for several too, as nothing in the word tells. */
const isMany = (word: string) => word.length > 3 && !/(?:series|species)$/.test(word) && /(?:[^su]s|(?:x|ch|sh|ss|zz)es)$/.test(word);
/** One of the thing and several look the same: "series", "software", "music". */
const isSameForm = (kind: string): boolean => /(?:series|species)$/i.test(kind) || isUncounted(kind);
/** A sentence says of the name that it is one of the kind: "Name is a …", "Name, a …" or "Name (…)". */
function textSays(text: string, name: string, kind: string): boolean {
  return text.split(/(?<=\p{Ll}{2})[.!?](?=\s|$)|[\n|·•»›]/u).some((sentence) => {
    const plain = sentence.replace(/["“”„«»#*]/g, "").trim();
    const bracket = /^([^()]+?)\s*\(([^()]*)\)/.exec(plain);
    if (bracket && sameName(bracket[1]!, name) && saysItIs(bracket[2]!, kind)) return true;
    const said = /^(.+?)(?:\s+(?:is|was)\s+(?:(?:an?|the)\s+)?|(?:,|:|\s[-–—])\s+(?:an?|the)\s+)(.+)$/iu.exec(plain.replace(/\s*\([^()]*\)/g, ""));
    return said !== null && sameName(said[1]!, name) && saysItIs(said[2]!, kind) !== null;
  });
}
/** The part of a title before "on Site" or "at Site". */
const ON_SITE = /^(.+?)\s+(?:on|at)\s+(.+)$/i;
/** What stands behind a title's first part when that is the name alone. Null when it is not. */
function behindName(title: string, name: string): string[] | null {
  const [first = "", ...rest] = partsOf(title);
  if (sameName(title, name)) return [];
  if (sameName(first, name)) return rest;
  const onSite = ON_SITE.exec(first);
  return onSite && sameName(onSite[1]!, name) ? [onSite[2]!, ...rest] : null;
}

const isOfSite = (word: string, place: string) => word.length > 2 && fold(place).includes(word);
/** "Lamp Shop" on lampshop.example is the site's name, and no word about this page. */
function isBrand(part: string, kind: string, place: string): boolean {
  const kindWords = wordsIn(kind).map(single);
  const words = wordsIn(part).filter((w) => !SMALL_WORDS.has(w));
  return (isOfSite(fold(part), place) || words.every((w) => isOfSite(w, place))) && !words.every((w) => kindWords.includes(single(w)));
}

/**
 * "Name | Kinds": behind the separator stands the kind in the form for several, and nowhere one of it. That can be the part of
 * a shop where the page stands, so it does not say that the thing is one of the kind. Where one and several look the same,
 * the title says it only as "Name (kind)" or "Name, a kind", or the page's own `text` does.
 */
function namesCategory(title: string, name: string, kind: string, place: string, text = ""): boolean {
  const wanted = wordsIn(kind).map(oneOf);
  if (wanted.length === 0) return false;
  const isSaid = () => textSays(title, name, kind) || textSays(text, name, kind);
  const forms = (behindName(title, name) ?? []).filter((part) => !isBrand(part, kind, place)).flatMap((part) => {
    const words = wordsIn(part);
    return words.flatMap((_, i) => {
      const run = words.slice(i, i + wanted.length);
      return run.length === wanted.length && run.every((w, k) => oneOf(w) === wanted[k]) ? [isMany(run.at(-1)!) || (isSameForm(kind) && !isSaid())] : [];
    });
  });
  return forms.length > 0 && forms.every(Boolean);
}

/**
 * A title that is quoted for the visitor to look at, because it does not tell what it means:
 *
 * - "Name Kind", also with "- Buy" behind it: that may be the name, or a plain word such as "green" before "tea". The
 *   visitor's own word counts whatever it ends in, as "lens" and "news" look like several. Otherwise several of the kind,
 *   as in "Paris Hotels", make a list. Half of a kind, or a word between, makes another name.
 * - "Name | Kinds" (see namesCategory).
 *
 * `text` is what else the search result holds of the page.
 */
export function isNameWithKind(whole: string, name: string, kind: string, place = "", text = ""): boolean {
  const title = withoutStore(whole, place);
  const [first = ""] = partsOf(title);
  const wanted = kind.trim().split(/[\s-]+/).filter(Boolean).map(fold);
  if (wanted.length === 0) return false;
  if (sameName(first, name)) return namesCategory(title, name, kind, place, text);
  return namesCategory(title, name, kind, place, text) || [first, ON_SITE.exec(first)?.[1] ?? ""].some((text) => {
    const words = text.split(/[\s-]+/).filter(Boolean);
    const tail = words.slice(-wanted.length).map(fold);
    return words.length > wanted.length && (tail.at(-1) === wanted.at(-1) || !isMany(tail.at(-1)!))
      && tail.every((w, i) => oneOf(w) === oneOf(wanted[i]!)) && sameName(words.slice(0, -wanted.length).join(" "), name);
  });
}

/** Whether the page itself says that the thing is one of the kind, in its title or its text. Its address does not count, nor does the name of a category. */
export function saysOneOf(title: string, { name, kind, place, text = "" }: TitleContext): boolean {
  if (textSays(title, name, kind) || textSays(text, name, kind)) return true;
  return !namesCategory(title, name, kind, place, text) && (behindName(title, name) ?? []).some((part) => !isBrand(part, kind, place) && saysItIs(part, kind) !== null);
}

/** `usual` are parts that other titles on that site have too. `text` is what the search result holds of the page. */
export interface TitleContext { name: string; kind: string; place: string; usual?: string[]; text?: string }
export interface TitleSays {
  /** One of the titles is this name, with nothing after it but the site's name, the kind, or what the site always adds. */
  exact: boolean;
  /** The page says that it is one of the kind, or the site keeps it among them. */
  kind: boolean;
}

/** Reads the titles of one page on a found website: as found, as read again, and its main heading. */
export function whatPageSays(titles: string[], url: URL, { name, kind, place, usual = [], text = "" }: TitleContext): TitleSays {
  const kindWords = wordsIn(kind).map(single);
  const ofSite = (word: string) => isOfSite(word, place);
  const ofKind = (word: string) => kindWords.includes(single(word));
  const always = new Set(usual.map(fold));
  const adds = (part: string) => always.has(fold(part)) || ofSite(fold(part)) || wordsIn(part).every((w) => SMALL_WORDS.has(w) || YEAR.test(w) || ofSite(w) || ofKind(w));
  const saysKind = (words: string[]) => kindWords.length > 0 && kindWords.every((k) => words.some((w) => single(w) === k));

  let exact = false;
  const about: string[] = [];
  for (const title of titles.map((whole) => withoutStore(whole, place))) {
    const after = behindName(title, name);
    // An encyclopedia, which has no `place`, puts no category into its titles.
    if (!after || (place && namesCategory(title, name, kind, place, text))) continue;
    exact ||= after.every(adds);
    about.push(...after.filter((part) => !isBrand(part, kind, place)).flatMap(wordsIn));
  }
  const filed = url.pathname.split("/").slice(0, -1).some((part) => fold(part) !== "" && (saysKind(wordsIn(part)) || single(fold(part)) === single(fold(kind))));
  return { exact, kind: filed || saysKind(about) };
}

// ---- How the sites were found ----------------------------------------------

const sitesOf = (places: PlaceResult[], which: (p: PlaceResult) => boolean) => places.filter(which).map((p) => p.place);
/** No page that names it was found there. */
export const hasNoPage = (p: PlaceResult): boolean => p.state === "answered" && !p.page;
/** A page there has the name in it, and we cannot say that it is about exactly this name. The visitor is sent there. */
export const isUnsure = (p: PlaceResult): boolean => p.state === "answered" && p.page !== null
  && (p.exact ? p.titled?.exact === false && p.readBack?.state === "answered" && p.readBack.works : !p.titled?.exact);
/** Of those, one whose title is the name with the kind behind it. */
export const isTitledWithKind = (p: PlaceResult, name: string, kind: string): boolean => isUnsure(p) && p.state === "answered" && !p.exact && isNameWithKind(p.page!.title, name, kind, p.place);
/** `a.example has a page titled "Name Kind". Look at it yourself`: true for a thing of that name, and for a plain word before the kind. */
export const titledWithKind = (places: PlaceResult[], name: string, kind: string): string[] =>
  places.flatMap((p) => (p.state === "answered" && isTitledWithKind(p, name, kind) ? [`${p.place} has a page titled "${p.page!.title}". Look at it yourself`] : []));
/** "A page on a.example mentions the name, so look yourself whether it is meant." */
export const unsureSaid = (places: PlaceResult[], name: string, kind: string): string[] => {
  const on = sitesOf(places, (p) => isUnsure(p) && !isTitledWithKind(p, name, kind));
  return on.length === 0 ? [] : [`${on.length === 1 ? "A page" : "Pages"} on ${spoken(on)} ${on.length === 1 ? "mentions" : "mention"} the name, so look yourself whether it is meant.`];
};
/** A page was found, but the second look at it failed. */
export const isUnopened = (p: PlaceResult): boolean => p.state === "answered" && p.page !== null && p.readBack?.state === "failed";
export const unopenedSaid = (places: PlaceResult[]): string[] => {
  const on = (exact?: boolean) => sitesOf(places, (p) => isUnopened(p) && p.state === "answered" && p.titled?.exact === exact);
  const chosen = on();
  return [
    ...(chosen.length > 0 ? [`The ${chosen.length === 1 ? "page" : "pages"} found on ${spoken(chosen)} could not be read again.`] : []),
    ...([[on(true), "titled with this name"], [on(false), "that mentions the name"]] as const)
      .flatMap(([sites, what]) => (sites.length === 0 ? [] : [`A page ${what} was found on ${spoken(sites)}, but it could not be read again, so look yourself.`])),
  ];
};

/** The sentence of a comparison about the search on the found websites: only what really ran there. */
export function comparedSaid(names: { name: string; places?: PlaceResult[] }[]): string {
  const seen = names.map(({ name, places = [] }) => ({ name, on: sitesOf(places, (p) => p.state === "answered"), not: places.flatMap((p) => (p.state === "failed" ? [p] : [])) }));
  const whole = seen.filter((n) => n.on.length > 0 && n.not.length === 0).map((n) => n.name);
  if (whole.length === names.length) return "Then every name was searched on each of them. The table says what was found.";
  if (seen.every((n) => n.on.length === 0)) {
    const whys = [...new Set(seen.flatMap((n) => n.not.map((p) => p.why)))];
    return `But no name was searched on them. ${whys.length === 1 ? `The reason: ${whys[0]}.` : "The table says why."}`;
  }
  return [
    ...(whole.length > 0 ? [`Then ${spoken(whole)} ${whole.length === 1 ? "was" : "were"} searched on each of them.`] : []),
    ...seen.filter((n) => !whole.includes(n.name)).map(({ name, on, not }) => (on.length > 0
      ? `${name} was searched on ${spoken(on)}, but not on ${spoken(not.map((p) => p.place))}.` : `${name} was not searched on any of them.`)),
    "The table says what was found, and why the rest is missing.",
  ].join(" ");
}

/** The talk sites that came up and were not searched. Empty when there was none. */
export const talkSaid = (result: SitesResult): string => (result.state !== "answered" || !result.talk ? ""
  : `${spoken(result.talk)} came up, but people write about everything there, so we did not search ${result.talk.length === 1 ? "it" : "them"}.`);

/** Two or three short sentences for the page. `places` are what was found on the sites, as far as it is known. `isTold`: the line of the step names the talk sites already. `later` are those where another question found a page after all. */
export function sitesSaid(result: SitesResult, name: string, places: PlaceResult[], later: string[] = [], isTold = false): string[] {
  if (result.state === "failed") return [`Sites for “${result.kind}” could not be looked for. The reason: ${result.why}. No site was added.`];
  const { kind, words, of, sites, more, stores = [] } = result;
  const talk = isTold ? "" : talkSaid(result);
  const cameUp = sites.filter((s) => !stores.includes(s.site));
  const theSites = stores.length > 0 ? "the other sites" : "the sites";
  const asked = spoken(words.map((word) => `“${kind} called ${word}”`));
  const lost = of < words.length ? ` Only ${of} of the ${words.length} searches got an answer.` : "";
  const first = result.cached
    ? `We did not know ${theSites} beforehand. An earlier check asked a web search (${result.service}) for ${asked}, and the result is kept for a day. ${result.afterWaiting ? "It is used here, because not every search of this check got a turn." : "Nothing was asked for them now."}`
    : `We did not know ${theSites} beforehand. ${lost ? `We looked for them with a web search (${result.service}):` : `We asked a web search (${result.service}) for`} ${asked}.${lost}`;
  if (sites.length === 0) return [first, `${talkSaid(result) ? talkSaid(result).replace(/, so we did not search .+$/, "") : "No website came up for two of the three words"}, so none was searched for ${name || "the names"}. That does not mean that nobody uses ${name || "them"}.`];
  const second = [
    ...(stores.length > 0 ? [storesSaid(stores.every((store) => places.some((p) => p.place === store && p.state === "answered")))] : []),
    ...(cameUp.length > 0 ? [`Sites that came up again and again: ${spoken(cameUp.map((s) => `${s.site} (${s.times} of ${of})`))}.`] : !result.talk && more === 0 ? ["No other website came up for two of the three words."] : []),
    ...(more > 0 ? [`${more} more came up too, but ${more === 1 ? "is" : "are"} not searched.`] : []), ...(talk ? [talk] : []),
  ].join(" ");
  if (places.length < sites.length) return [first, second, `Now ${name} is being searched on each of them.`];
  const none = sitesOf(places, (p) => hasNoPage(p) && !later.includes(p.place));
  const failed = sitesOf(places, (p) => p.state === "failed");
  const listed = sitesOf(places, (p) => p.state === "answered" && p.titled?.exact === true && p.readBack?.state === "answered" && p.readBack.works);
  const spared = sitesOf(places, (p) => p.state === "answered" && p.readBack?.state === "spared");
  const unopened = sitesOf(places, isUnopened);
  if (failed.length === places.length) return [first, second, `But ${name} could not be searched on any of them.`];
  return [first, second, [
    `Then ${name} was searched on ${failed.length === 0 ? "each of them" : spoken(sitesOf(places, (p) => p.state === "answered"))}.`,
    ...(listed.length > 0 ? [`A page with exactly this name was found on ${spoken(listed)}.`] : []),
    ...(spared.length > 0 ? [`A page was found on ${spoken(spared)} too, but not opened, because one that works is enough.`] : []),
    // Why it was not is told beside the advice and under it. Twice is enough.
    ...(unopened.length > 0 ? [`A page was found on ${spoken(unopened)}, but not confirmed.`] : []),
    ...titledWithKind(places, name, kind).map((text) => `${text}.`),
    ...unsureSaid(places, name, kind),
    ...(none.length > 0 ? [`No page with exactly this name was found on ${spoken(none)}.`] : []),
    ...(later.length > 0 ? [`On ${spoken(later)} this search found no such page.`] : []),
    ...(failed.length > 0 ? [`${spoken(failed)} could not be checked.`] : []),
  ].join(" ")];
}
