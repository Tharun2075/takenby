/**
 * Finds the sites where things of a kind are listed, without knowing any. A web search is asked for
 * "<kind> called <word>" with three ordinary words that have nothing to do with each other. A page
 * about one of them comes up once. A site that lists such things comes up again and again.
 */
import type { FoundSite } from "./facts.ts";
import { parsePlaces } from "./places.ts";

/** Ordinary words. They say nothing about any kind of thing. */
export const EXAMPLE_WORDS = [
  "lantern", "harbour", "meadow", "copper", "pebble", "orchard", "saddle", "thimble", "ribbon", "anchor", "candle", "feather", "willow", "marble", "kettle", "compass",
];
export const WORDS_ASKED = 3;
/** For so many of the words a site must come up. */
const TIMES = 2;
/** Sites searched for one name, and for each name of a comparison. */
export const MOST_FOUND = 3;
export const MOST_COMPARED = 2;

/** Any three of the pool, in no order. */
export function anyWords(pool: string[]): string[] {
  const left = [...pool];
  return Array.from({ length: WORDS_ASKED }, () => left.splice(Math.floor(Math.random() * left.length), 1)[0]!);
}

/** "shop.maker.example" belongs to "maker.example". Under an ending such as "co.uk" one part more is kept. */
export function wholeSite(host: string): string {
  const parts = host.split(".");
  const [country = "", second = ""] = [parts.at(-1), parts.at(-2)];
  return parts.slice(country.length === 2 && second.length <= 3 && parts.length > 2 ? -3 : -2).join(".");
}

/** The same tests as for a site that a visitor types. */
function safeSite(host: string): string | null {
  try {
    return parsePlaces(host)[0] ?? null;
  } catch {
    return null;
  }
}

/** `answers` holds the hosts of each search, the best first. Best are the sites of most searches, then those that stood highest. */
export function commonSites(answers: string[][], leftOut: (site: string) => boolean): FoundSite[] {
  const places = new Map<string, Map<number, number>>();
  const note = (site: string, answer: number, rank: number) => {
    const at = places.get(site) ?? new Map<number, number>();
    if (!at.has(answer)) at.set(answer, rank);
    places.set(site, at);
  };
  answers.forEach((hosts, answer) => hosts.forEach((host, rank) => {
    const site = safeSite(host);
    if (!site || leftOut(site)) return;
    note(site, answer, rank);
    const whole = wholeSite(site);
    if (whole !== site && safeSite(whole)) note(whole, answer, rank);
  }));
  const size = (site: string) => places.get(site)?.size ?? 0;
  const cameUpItself = (site: string) => answers.filter((hosts) => hosts.some((host) => safeSite(host) === site)).length >= TIMES;
  // Two unrelated pages may stand on one host of other people's pages. So where only parts of a site came up, all words must lead to it.
  const often = [...places].filter(([site, at]) => at.size >= (cameUpItself(site) ? TIMES : WORDS_ASKED));
  // Where one part of a site explains all of its times, that part is meant. Otherwise the whole site is, once.
  const isMeant = (site: string) => cameUpItself(site) || !often.some(([part]) => part.endsWith(`.${site}`) && size(part) === size(site));
  const kept = often.filter(([site]) => isMeant(site) && !(wholeSite(site) !== site && size(wholeSite(site)) > 0 && isMeant(wholeSite(site))));
  const height = (at: Map<number, number>) => [...at.values()].reduce((a, b) => a + b, 0) / at.size;
  return kept.sort(([, a], [, b]) => b.size - a.size || height(a) - height(b)).map(([site, at]) => ({ site, times: at.size }));
}
/** What stands in the place of a title that a page does not have. These are our words, so they are never quoted. */
export const untitled = (url: URL): string => `A page on ${url.hostname.replace(/^www\./, "")}`;
