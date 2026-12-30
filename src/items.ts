/**
 * Reads a list of things from any service by its shape: each has a name or title and a
 * link to a page. No service is named here, so one we have never seen can be used. What
 * the things are is judged elsewhere, by their exact name and link.
 */
import { webLink } from "./names.ts";

/** `from` is the thing as the service gave it, for facts that only some lists hold. */
export interface Item { title: string; url: string; from: Record<string, unknown> }

/** In order of preference. */
const TITLES = ["title", "name", "display_name", "displayName", "full_name", "label"];
const LINKS = ["html_url", "web_url", "url", "link", "href", "permalink", "page_url", "page"];
/** An empty list under one of these is a real "nothing found". Under any other word it may mean anything. */
const LISTS = new Set(["results", "items", "data", "hits", "entries", "records", "matches", "documents", "pages", "models", "packages", "products", "projects", "repositories"]);
const DEEPEST = 3;
/** The fields by which a described answer is known to be such a list. */
export const LIST_FIELDS = [TITLES, LINKS];

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The value nearest to the top; at the same depth the preferred word wins. */
function nearest(thing: Record<string, unknown>, words: string[], fits: (value: string) => boolean): string | undefined {
  let level = [thing];
  for (let depth = 0; depth <= DEEPEST && level.length > 0; depth++) {
    for (const word of words) for (const one of level) {
      const value = one[word];
      if (typeof value === "string" && fits(value)) return value;
    }
    level = level.flatMap((one) => Object.values(one).filter(isObject));
  }
  return undefined;
}

function itemOf(thing: unknown): Item | null {
  if (!isObject(thing)) return null;
  // A link to the service's own programming interface is not a page to look at.
  const url = nearest(thing, LINKS, (value) => webLink(value) !== null && !webLink(value)!.hostname.startsWith("api."));
  return url === undefined ? null : { title: nearest(thing, TITLES, () => true) ?? "", url: webLink(url)!.href, from: thing };
}

/** Null means that the answer is not such a list. */
export function itemsOf(body: unknown): Item[] | null {
  let level: { word: string; value: unknown }[] = [{ word: "results", value: body }];
  for (let depth = 0; depth < DEEPEST; depth++) {
    const lists = level.filter((l): l is { word: string; value: unknown[] } => Array.isArray(l.value));
    const found = lists.flatMap((l) => l.value).map(itemOf).filter((i) => i !== null);
    if (found.length > 0) return found;
    if (lists.some((l) => l.value.length === 0 && LISTS.has(l.word))) return [];
    level = level.flatMap((l) => (isObject(l.value) ? Object.entries(l.value).map(([word, value]) => ({ word, value })) : []));
  }
  const single = itemOf(body);
  return single && single.title ? [single] : null;
}
