/**
 * The two app stores. They are two of the places when the visitor types that an app is being named, and they are searched
 * only by a web search limited to them: their rules for robots forbid their own search pages, so none is ever loaded. The
 * page and the server both run this file, so it uses nothing that only one of them has.
 */
import { isOnPlace } from "./places.ts";

const APPLE = "apps.apple.com";
const GOOGLE = "play.google.com";
const STORES = [APPLE, GOOGLE];

/** What the thing runs on. "app" is among them for "app game". */
const DEVICES = /^(?:apps?|iphones?|ipads?|ios|ipados|mac|macs|macos|watchos|tvos|android|smartphones?|phones?|mobile|tablets?)$/;
/** What is an app when it is for one of those. "Mobile home" and "iPhone case" are none. */
const PROGRAMS = /^(?:applications?|games?|widgets?|software|programs?|programmes?)$/;
/** With one of these begins what the thing is for: "game for iPhone" is a game. */
const IS_FOR = /\s+(?:for|from|by|on|in|with|about|that|which|to)\s+/;

/** Whether these words name an app for phones, tablets or computers. What runs on a website is none. */
export function isApp(kind: string): boolean {
  const wordsOf = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const thing = wordsOf(kind.trim().toLowerCase().split(IS_FOR)[0]!);
  const last = thing.at(-1) ?? "";
  if (thing.includes("web") || thing.includes("browser")) return false;
  return /^apps?$/.test(last) || (PROGRAMS.test(last) && wordsOf(kind).some((word) => DEVICES.test(word)));
}
export const storesFor = (kind: string): string[] => (isApp(kind) ? STORES : []);

/** The store itself, a part of it, or the whole site that it belongs to. */
export const isStorePlace = (place: string): boolean => STORES.some((store) => isOnPlace(place, store) || isOnPlace(store, place));

/** What each store writes behind the name of every app. */
const STORE_WORDS: [store: string, words: RegExp][] = [
  [APPLE, /(?:\s*[-–—|]\s*|\s+on\s+the\s+)(?:mac\s+)?app\s+store\s*$/i],
  [GOOGLE, /(?:\s*[-–—|]\s*(?:android\s+)?apps\s+on|\s*[-–—|]|\s+on)\s+google\s+play\s*$/i],
];
/** The title of a page in a store without the store's own words. Any other title stays as it is. */
export const withoutStore = (title: string, place: string): string =>
  STORE_WORDS.reduce((rest, [store, words]) => (isOnPlace(place, store) ? rest.replace(words, "") || rest : rest), title);

/** Always true, also while the search runs or when it failed. `isDone` only when both were searched. */
export const storesSaid = (isDone: boolean): string =>
  `You are naming an app, so we also ${isDone ? "looked" : "look"} in the App Store and on Google Play, by a web search limited to them. That is not the stores' own list.`;
