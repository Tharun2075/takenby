/**
 * The encyclopedia read through a web search that is limited to it and gives the start of each page.
 * An entry is only taken from its own address and title. A search never proves that a page is
 * missing, so finding nothing is no answer.
 */
import type { Item } from "./items.ts";
import { timeOf, withTime } from "./former.ts";
import { byWeight, type Meaning, phraseOf, readItem } from "./meanings.ts";
import { sameName, withoutHidden } from "./names.ts";

export const WIKI = "https://en.wikipedia.org/wiki/";
/** Enough for the first paragraph after the table of facts, and for most lists of meanings. */
export const PAGE_START = 5000;
const NOT_ENTRIES = /^(?:File|Category|Talk|User|Wikipedia|Template|Help|Portal|Special|Draft|Module|MediaWiki)(?: talk)?:/i;
export const LISTS_MEANINGS = /\b(?:may|can|could|commonly|usually|often)\b[^.]{0,40}\brefers? to\b/i;

export interface SearchedEntry { title: string; url: string; extract: string; isList: boolean }
export interface Searched { main: SearchedEntry | null; list: { title: string; url: string; cut: boolean } | null; meanings: Meaning[] }

const bare = (title: string) => title.replace(/ \([^()]*\)$/, "");
/** Text only: no notes, no marks for bold, no links. */
const plain = (line: string) => withoutHidden(line).replace(/<sup>.*?<\/sup>/gi, "").replace(/<[^>]*>/g, "").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`\\]+/g, "").replace(/\s+/g, " ").trim();

function linesOf(item: Item): { lines: string[]; cut: boolean } {
  const text = typeof item.from.text === "string" ? item.from.text : "";
  const cut = text.length >= PAGE_START;
  const lines = text.split("\n");
  // The last line of a text that was cut may be half a line.
  return { lines: cut ? lines.slice(0, -1) : lines, cut };
}

/** The first line that is running text: no heading, table, list or remark about the article. */
function firstParagraph(lines: string[], title: string): string {
  return lines.map((line) => line.trim())
    .filter((line) => line && !/^(?:[#|>*-]|\d+\.\s|:)/.test(line) && !/^(?:This (?:article|section|page)|For |See also|Not to be confused|\W+$)/i.test(line))
    .map(plain).find((line) => line.replace(/ - Wikipedia$/, "") !== title && /\s\S+\s/.test(line)) ?? "";
}

/** "- Name (software), a build tool" under its headings. */
function listedIn(lines: string[], name: string): Omit<Meaning, "url">[] {
  const headings: string[] = [];
  return lines.flatMap((line) => {
    const heading = /^(#{2,6})\s+(.+)$/.exec(line.trim());
    if (heading) {
      const level = heading[1]!.length - 2;
      headings.length = Math.min(headings.length, level);
      headings[level] = plain(heading[2]!);
      return [];
    }
    const item = /^\s*[-*]\s+(.+)$/.exec(line);
    return item ? (readItem(plain(item[1]!), headings.filter(Boolean).join(", "), name) ?? []) : [];
  });
}

export function readEntries(items: Item[], name: string): Searched {
  const pages = items.filter((i) => i.url.startsWith(WIKI)).flatMap((item) => {
    let title: string;
    try {
      title = plain(decodeURIComponent(new URL(item.url).pathname.slice("/wiki/".length)).replaceAll("_", " "));
    } catch {
      return [];
    }
    const { lines, cut } = linesOf(item);
    return NOT_ENTRIES.test(title) || !title ? [] : [{ title, url: item.url, lines, cut, extract: firstParagraph(lines, title) }];
  });
  const found = pages.find((p) => sameName(p.title, name));
  const main = found ? { title: found.title, url: found.url, extract: found.extract, isList: LISTS_MEANINGS.test(found.extract) } : null;
  const listPage = main?.isList ? found! : pages.find((p) => / \(disambiguation\)$/i.test(p.title) && sameName(bare(p.title), name));

  const meanings: Meaning[] = [];
  const add = (meaning: Omit<Meaning, "url"> | null, url: string | null) => {
    if (meaning && !meanings.some((m) => m.title === meaning.title)) meanings.push({ ...meaning, url });
  };
  for (const p of pages) {
    if (p === found || p === listPage) continue;
    const meaning = readItem(`${p.title}, ${phraseOf(p.extract)}`, "", name, p.title);
    add(meaning && withTime(meaning, timeOf(p.extract, bare(p.title))), p.url);
  }
  for (const listed of listPage ? listedIn(listPage.lines, name) : []) {
    // "Name, an app" may be the main entry itself.
    if (!(main && !main.isList && listed.title === main.title)) add(listed, null);
  }
  return { main, list: listPage ? { title: listPage.title, url: listPage.url, cut: listPage.cut } : null, meanings: byWeight(meanings) };
}
