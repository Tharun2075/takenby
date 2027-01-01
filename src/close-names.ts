/**
 * Names that are nearly the one that was typed: what is close, a few likely spellings to ask for, and the short list for
 * the page. Most of it comes from answers that the check holds anyway. It never changes the advice.
 */
import type { Answer, CloseName, CloseNames, CloseRow } from "./facts.ts";
import { partsOf } from "./kind.ts";
import * as words from "./known-words.ts";
import { companyWords, domainLabel, fold, isSameWriting, isSameSigns, lettersApart, mentions, sameName, webLink, withoutLegalEnding } from "./names.ts";
import { CODE_HOSTS } from "./needs.ts";
import { hostOf, NOTHING_KNOWN } from "./page-lines.ts";
import { isAccount, mayHold } from "./place-rule.ts";
import { EXAMPLE_WORDS } from "./sites.ts";

// ---- What is close ---------------------------------------------------------

/** With fewer letters every name is close to another one. */
export const LEAST_LETTERS = 4;
/** From here on one letter more, less or other makes a close name. Below, only doubled letters and the same sound do. */
const ONE_LETTER_FROM = 6;

/** "ghostty" and "ghosty" are the same here. */
const undoubled = (folded: string): string => folded.replace(/(\p{L})\1+/gu, "$1");
/** Spellings of one sound, in this order. */
const SOUNDS: [RegExp, string][] = [
  [/^gh/, "g"], [/^kn/, "n"], [/^wr/, "r"], [/^wh/, "w"], [/ph/g, "f"], [/qu/g, "kw"], [/ck/g, "k"], [/c(?=[eiy])/g, "s"], [/c/g, "k"], [/q/g, "k"], [/x/g, "ks"],
  [/oo|ou/g, "u"], [/ee|ea/g, "i"], [/y/g, "i"], [/z/g, "s"],
];
const soundOf = (folded: string): string => SOUNDS.reduce((text, [from, to]) => text.replace(from, to), folded);
/** "shoppe" as "shop", "skype" as "skyp". "bass" stays, or it would be "base". */
const withoutSilentE = (sound: string): string => sound.replace(/([^aeiou])\1e$/, "$1").replace(/(?<=[^aeiou])e$/, "");
const soundsLike = (a: string, b: string): boolean => {
  const [one, other] = [soundOf(a), soundOf(b)];
  return undoubled(one) === undoubled(other) || withoutSilentE(one) === withoutSilentE(other);
};

/** The words of one letter in a longer name. */
const lonelyOf = (name: string): string => { const all = name.toLowerCase().split(/[\s.-]+/).filter(Boolean); return all.length > 1 ? all.filter((word) => word.length === 1).join(" ") : ""; };
/**
 * How near two names are: 0 a letter doubled or not, 1 the same sound, 2 two letters swapped, 3 one letter more or less, 4 one
 * letter for another. Null when they are not close, and when they are the same name.
 */
export function closeness(typed: string, other: string): number | null {
  const [a, b] = [fold(typed), fold(other)];
  const least = Math.min(a.length, b.length);
  // Of a word that is no Latin one nobody here knows the sound, but its letters count.
  if (least < LEAST_LETTERS || isSameWriting(typed, other) || !isSameSigns(typed, other)) return null;
  // "Linear A" is another name than "Linear", and no slip of the finger.
  if (lonelyOf(typed) !== lonelyOf(other)) return null;
  if (undoubled(a) === undoubled(b)) return 0;
  if (soundsLike(a, b)) return 1;
  if (least < ONE_LETTER_FROM || lettersApart(a, b) > 1) return null;
  return a.length !== b.length ? 3 : [...a].sort().join("") === [...b].sort().join("") ? 2 : 4;
}

/** An ordinary word as the title of a page names nobody. As the name of a company or a project it does. */
const ORDINARY = new Set([words.WHEN, words.WHERE, words.LOOSE, words.GENERAL, words.BARE, words.VAGUE, words.EMPTY, words.RELATION, words.STATE, words.DOING, words.THING, words.NO_DOER, words.ALONE, words.SMALL, words.OTHER_TONGUE, EXAMPLE_WORDS]
  .flatMap((all) => [...all]).map(fold));

// ---- From an answer that is there -------------------------------------------

/** A page about one person or an account. Never told: it is an address of somebody. */
const OF_PERSON = /\/(?:in|u|users?|people|person|profiles?|authors?|members?|accounts?|channel|c)\/|\/[@~]/i;
/** With fewer stars a project is somebody's own try, and confuses nobody. */
const LEAST_STARS = 50;

/**
 * How near a typed name is to `own`, which has no legal ending. It is compared without its ending first, and then with its last words one by one,
 * as that of "Golden Spa" only looks like an ending. Null also when one of these is the same name.
 */
function nearness(typed: string, own: string): number | null {
  const [all, least] = [companyWords(typed), companyWords(withoutLegalEnding(typed)).length];
  const ways = all.slice(least - 1).map((_, i) => all.slice(0, least + i).join(" "));
  return ways.some((way) => isSameWriting(way, own)) ? null : ways.map((way) => closeness(way, own)).find((near) => near !== null) ?? null;
}

export const closeOnly = (rows: CloseRow[], name: string): { close?: CloseRow[] } => {
  const close = rows.filter((row) => nearness(name, withoutLegalEnding(row.name)) !== null);
  return close.length > 0 ? { close } : {};
};

/** The name of the project at an address on a code host, without the account. Null for an account alone. */
function projectIn(url: URL): string | null {
  if (!CODE_HOSTS.includes(url.hostname.replace(/^www\./, ""))) return null;
  const [owner, project] = url.pathname.split("/").filter(Boolean);
  return owner && project && isAccount(owner) ? project.replace(/\.git$/, "") : null;
}
/** What one page of a search may be the page of: a project, an entry, or the website itself. A title alone says too little. */
export function rowsOfPage({ title, url, about = title }: { title: string; url: URL; about?: string }): CloseRow[] {
  if (OF_PERSON.test(url.pathname)) return [];
  const row = { link: url.href, about };
  const project = projectIn(url);
  if (CODE_HOSTS.includes(url.hostname.replace(/^www\./, ""))) return project ? [{ ...row, name: project, source: hostOf(url.href) }] : [];
  const [first = ""] = partsOf(title);
  if (/(?:^|\.)wikipedia\.org$/.test(url.hostname)) return [{ ...row, name: first, source: "the encyclopedia", title: true }];
  const label = domainLabel(url.hostname);
  // Its own way to write the name, when its title begins with it.
  return [{ ...row, name: sameName(first, label) ? first : label, source: hostOf(url.href), ...(!sameName(first, label) && { title: true as const }) }];
}
/** A page on a website where things of a kind are listed, or that the visitor chose: there a title is the name of a thing. */
export function rowsOnPlace({ title, url, place, kind, about = title }: { title: string; url: URL; place: string; kind?: string | undefined; about?: string }): CloseRow[] {
  if (OF_PERSON.test(url.pathname) || !mayHold(url, kind)) return [];
  const project = projectIn(url);
  if (CODE_HOSTS.includes(place) && !project) return [];
  return [{ name: project ?? partsOf(title)[0] ?? "", source: place, link: url.href, about, ...(kind && { sameKind: true as const }) }];
}

/** All that the check holds already, as one plain list. Another source only has to add its rows here. */
export function heldRows({ checks, followUps, places = [] }: Answer): CloseRow[] {
  const entry = checks.encyclopedia.state === "answered" ? checks.encyclopedia.facts.entry : null;
  const { meanings, kindAsked, uk } = followUps;
  const listed = meanings?.state === "answered" ? meanings.shown.filter((m) => !m.exact && !m.past) : [];
  const bare = (title: string) => title.replace(/ \([^()]*\)$/, "");
  return [
    ...(entry && (entry.kind === "organisation" || entry.kind === "made") ? [{ name: bare(entry.title), source: "the encyclopedia", link: entry.url, about: entry.description }] : []),
    ...listed.flatMap((m) => (m.url ? [{ name: bare(m.title), source: "the encyclopedia", link: m.url, about: m.description }] : [])),
    ...[checks.companies, checks.code, checks.web, checks.legal].flatMap((c) => (c.state === "answered" ? c.facts.close ?? [] : [])),
    ...(uk?.state === "answered" ? uk.close ?? [] : []),
    ...places.flatMap((p) => (p.state === "answered" ? p.close ?? [] : [])),
    ...(kindAsked?.state === "answered" ? kindAsked.close ?? [] : []),
  ];
}

// ---- A few spellings to ask for -----------------------------------------------

export const MOST_TRIED = 6;
/** One sound written in another way, the likeliest first. */
const SWAPS: [RegExp, string][] = [[/ph/, "f"], [/f/, "ph"], [/ck/, "k"], [/c(?![eiyhk])/, "k"], [/k/, "c"], [/y/, "i"], [/i(?!.*i)/, "y"], [/z/, "s"], [/s(?!s)/, "z"], [/oo/, "u"], [/u/, "oo"], [/x/, "ks"]];
/** The likeliest close spellings of a label that a domain can hold. None for a short one. */
export function spellingsNear(label: string): string[] {
  if (!/^[a-z0-9]+$/.test(label)) return [];
  const doubles = [...label.matchAll(/(.)\1/g)].map(({ index }) => label.slice(0, index) + label.slice(index + 1));
  const twice = (index: number) => label.slice(0, index) + label[index] + label.slice(index);
  // People double or forget to double a consonant between two vowels, or the last one before an ending: the last one first.
  const doubled = [...label.matchAll(/(?<=([a-z]))(?!\1)[bcdfgklmnprstz](?=[aeiouy])/g)].filter(({ index, 1: before }) => /[aeiouy]/.test(before!) || index === label.length - 2).map(({ index }) => twice(index)).reverse();
  const long = [...label.matchAll(/(?<![aeiou])[eo](?![aeiou])(?=.)/g)].map(({ index }) => twice(index));
  const sounds = SWAPS.flatMap(([from, to]) => (from.test(label) ? [label.replace(from, to)] : []));
  const ends = /[^aeiou]e$/.test(label) ? [label.slice(0, -1)] : [];
  return [...new Set([...doubles, ...doubled.slice(0, 2), ...sounds, ...ends, ...long, ...doubled.slice(2)])].filter((other) => closeness(label, other) !== null).slice(0, MOST_TRIED);
}

// ---- The short list ------------------------------------------------------------

const MOST_SHOWN = 5;
/** An address alone says little, so it is told only while no real name was seen, and never fills the list. */
const MOST_TAKEN = 2;
const KNOWN_STARS = 1000;
/** Of two that are as close, the one that more people know. */
const weightOf = ({ source, stars }: CloseRow): number => (source === "the encyclopedia" || (stars ?? 0) >= KNOWN_STARS ? 0 : stars === undefined ? 1 : 2);

/** The best of them, each name once: those of the same kind first, then the closest. */
export function pickClose(name: string, rows: CloseRow[], kind = ""): CloseName[] {
  const fits = rows.flatMap((row) => {
    const own = withoutLegalEnding(row.name);
    // For a taken address the spelling that was asked counts, not its ending.
    const near = row.taken ? closeness(name, domainLabel(row.name)) : nearness(name, own);
    if (near === null || !webLink(row.link) || (row.title && ORDINARY.has(fold(own))) || (row.stars !== undefined && row.stars < LEAST_STARS)) return [];
    return [{ row, near, key: fold(row.taken ? domainLabel(row.name) : own), same: row.sameKind === true || (kind !== "" && mentions(row.about ?? "", kind)) }];
  }).sort((a, b) => Number(a.row.taken ?? false) - Number(b.row.taken ?? false) || Number(b.same) - Number(a.same) || a.near - b.near || weightOf(a.row) - weightOf(b.row) || (b.row.stars ?? 0) - (a.row.stars ?? 0));
  const once = fits.filter(({ key }, i) => fits.findIndex((other) => other.key === key) === i);
  const real = once.filter(({ row }) => !row.taken);
  /** As some source writes it with a capital: a project's address has none. */
  const written = (key: string, name: string) => fits.find((f) => f.key === key && !f.row.taken && /\p{Lu}/u.test(f.row.name))?.row.name ?? name;
  return (real.length > 0 ? real.slice(0, MOST_SHOWN) : once.slice(0, MOST_TAKEN))
    .map(({ row: { name: called, source, link, taken: isTaken }, key, same }) => ({ name: isTaken ? called : written(key, called), source, link, ...(same && { sameKind: true as const }), ...(isTaken && { taken: true as const }) }));
}

/** What became of the lookups of close spellings. `missing`: why some of them have no answer. */
export interface Tried { spellings: string[]; rows: CloseRow[]; missing?: string; /** None was sent at all. */ notRun?: true }

export const NOT_ADVICE = "Close names can confuse people. This is a list of what we saw, not legal advice.";
export const NONE_SEEN = "We saw no close name in the sources that this check read.";
const NONE_ANSWERED = "We saw no close name in the sources that answered in this check.";
export const NOT_EVERY = "We tried one changed letter and sound-alikes, not every close name.";
export const TOO_SHORT = `a name of fewer than ${LEAST_LETTERS} letters is close to too many others`;
/** Without its legal ending. Then no spelling is looked up, as the page says that we did not look. */
export const isTooShort = (name: string): boolean => fold(withoutLegalEnding(name)).length < LEAST_LETTERS;
/** All that the page says of close names. With a gap and nothing found it is a failure, and never "none". */
export function closeNames(answer: Answer, { spellings, rows, missing, notRun }: Tried): CloseNames {
  const failed = (why: string): CloseNames & { state: "failed" } => ({ state: "failed", why, ...(notRun && { notRun }), said: [`${notRun ? "We did not look for close names" : "We could not look for close names"}, because ${why}. ${NOTHING_KNOWN}`] });
  const names = pickClose(answer.name, [...heldRows(answer), ...rows], answer.kind ?? answer.known?.kind);
  if (names.length === 0 && isTooShort(answer.name)) {
    const bare = withoutLegalEnding(answer.name);
    return { state: "failed", why: TOO_SHORT, notRun: true, said: [`We did not look for close names${fold(bare) === fold(answer.name) ? "" : ` of “${bare}”`}, because ${TOO_SHORT}.`] };
  }
  if (names.length === 0 && missing !== undefined) return failed(missing);
  const isWhole = [answer.checks.companies, answer.checks.code, answer.checks.web, answer.checks.legal].every((c) => c.state === "answered") && answer.followUps.uk?.state !== "failed";
  return {
    state: "answered", names, tried: spellings, ...(missing !== undefined && { missing }),
    said: [...(names.length > 0 ? [NOT_ADVICE] : [isWhole ? NONE_SEEN : NONE_ANSWERED]), ...(missing === undefined ? [] : [`Not all of it was looked up, because ${missing}. So there may be more.`]), NOT_EVERY],
  };
}
