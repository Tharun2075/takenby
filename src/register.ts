/**
 * Official registers that are read as a page, through whichever service the router's search ranks first: the public search of UK
 * Companies House, the answer of the .com registry, and that of GLEIF when its own service has failed. Each way to load a page gives its text in a shape of its own. What is not plainly
 * one of these pages could not be read, and is never "none". The address line of a company is never kept: it can be a private home.
 */
import { z } from "zod";
import { closeOnly } from "./close-names.ts";
import { quotable } from "./com-page.ts";
import type { FactsOf, Failed, RegistryAsked, RegistryFacts, UkAsked, UkCompany, UkFacts } from "./facts.ts";
import { type Name, sameLegalName, withoutLegalEnding } from "./names.ts";
import type { Said } from "./needs.ts";
import type { Piece } from "./page-lines.ts";
import { hasError, legalRegister, type Reader } from "./readers.ts";
import { CallError } from "./reliability.ts";
import { isFoot, isKnownLine, isOfRow } from "./results-page.ts";

/** The most paid tries for each, a second try and another service included. */
export const MOST_ON_UK = 2;
/**
 * How long one try of UK Companies House may take. Measured on 1 January 2027: a page without a result took 4.0 s in all. A fresh one with 20 results was
 * ready after about 4 s, and the way back takes 1 to 2.7 s more, so about 5 to 7 s in all. At 4.5 s it was cut off.
 * It has LATE_MS (10 s) for all, begins 0.3 s after the steps before it, and keeps the rest for its turn. After a whole try no second one fits, as that needs LEAST_PAID_MS.
 */
export const UK_MS = 9000;
export const MOST_ON_REGISTRY = 1;
export const MOST_ON_LEI = 1;
/** The register's search shows so many on its first page, and no second page is read. */
const PAGE_ROWS = 20;
const SHOWN = 3;
const UK_HOST = "https://find-and-update.company-information.service.gov.uk";

export const ukUrl = (name: string): string => `${UK_HOST}/search/companies?q=${encodeURIComponent(name)}`;
export const leiUrl = (name: string): string => `https://api.gleif.org/api/v1/lei-records?filter%5Bentity.legalName%5D=${encodeURIComponent(name)}`;
export const registryUrl = (domain: string): string => `https://rdap.verisign.com/com/v1/domain/${domain}`;

const unreadable = (why: string) => new CallError("unreadable", why, { layer: "inner" });
const onePage = z.object({ data: z.object({ markdown: z.string().nullish(), metadata: z.object({ statusCode: z.number(), title: z.union([z.string(), z.array(z.string())]).nullish(), url: z.string().nullish(), error: z.unknown().optional() }) }).loose() });
const listOfPages = z.object({ results: z.array(z.object({ url: z.string(), title: z.string().nullish(), raw_content: z.string().nullish(), text: z.string().nullish() }).loose()) });

/** Whether a service tells of the address that was asked for, with all that was asked there. */
const samePage = (given: string, asked: string): boolean => {
  const [one, other] = [URL.parse(given), URL.parse(asked)];
  return one !== null && other !== null && one.hostname === other.hostname && one.pathname.toLowerCase() === other.pathname.toLowerCase()
    && [...other.searchParams].every(([key, value]) => one.searchParams.get(key)?.toLowerCase() === value.toLowerCase());
};
/** The text of the page that was asked for, whichever kind of service loaded it. */
function textOf(body: unknown, url: string, allowed = [200]): { title: string; text: string; status?: number } {
  const one = onePage.safeParse(body);
  if (one.success) {
    const { markdown, metadata } = one.data.data;
    if (hasError(body, one.data.data) || (metadata.error && metadata.statusCode === 200)) throw unreadable("the service told of an error beside the page");
    if (!allowed.includes(metadata.statusCode)) throw unreadable(`the page answered with the status ${metadata.statusCode}`);
    if (!samePage(metadata.url ?? "", url)) throw unreadable("the service answered about another page");
    return { title: [metadata.title ?? ""].flat()[0] ?? "", text: markdown ?? "", status: metadata.statusCode };
  }
  const list = listOfPages.safeParse(body);
  if (!list.success) throw unreadable("the service's answer had an unexpected shape");
  const page = list.data.results.find((r) => samePage(r.url, url));
  if (hasError(body, page)) throw unreadable("the service told of an error beside the page");
  if (!page) throw unreadable("the service did not give us the page");
  return { title: page.title ?? "", text: page.raw_content ?? page.text ?? "" };
}
const say = ({ url }: { url: string }): Said => ({ url, urls: [url], formats: ["markdown"], pageText: true });

// ---- UK companies ---------------------------------------------------------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", lsquo: "‘", rsquo: "’", nbsp: " " };
/** The sign with this number, or null when no sign can be shown for it. */
const signOf = (code: number): string | null => (code === 160 ? " " : code < 32 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? null : String.fromCodePoint(code));
/** Without the marks for bold, italic and code around words. One with a backslash before it belongs to the text. */
const unmarked = (text: string): string => {
  const less = text.replace(/(?<!\\)(\*{1,3}|`+)(?=\S)(.+?)(?<=[^\s\\])\1/g, "$2").replace(/(?<![\\\p{L}\p{N}])(_{1,3})(?=\S)(.+?)(?<=[^\s\\])\1(?![\p{L}\p{N}])/gu, "$2");
  return less === text ? text : unmarked(less);
};
/** Markdown puts a backslash before a sign, and a page writes "&" as "&amp;" or "&#038;". */
const plain = (text: string): string => unmarked(text).replace(/\\([\\`*_{}[\]()#+\-.!<>|~&/'])/g, "$1")
  .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, number?: string, hex?: string, word?: string) => (word ? ENTITIES[word.toLowerCase()] : signOf(number ? Number(number) : parseInt(hex!, 16))) ?? all);
const HEADING = /^(?:[-*+]\s+)?###\s+(.+)$/;
const LINKED = /^\[(.+)\]\([^()\s]*(?:\s+"[^"]*")?\)$/;
/** "SC778846 - Incorporated on 11 August 2023", "BR011836 - Closed", "00104206 - Incorporated on 23 July 1909 - Liquidation", and any other state, as we do not know them all. */
const NUMBER_LINE = /^((?=(?:[A-Z]*\d){5})[A-Z0-9]{6,8})\s+[-–]\s+(.+)$/;
const STATE_PART = /^([^\d\s–-]\D{0,80}?)(?:\s+on\s+(\d{1,2} [A-Z][a-z]+ \d{4}))?$/;
/** Only these states end a company. Every other one, also one that we have never seen, leaves it registered. */
const ENDED = /^(?:dissolved|converted ?\/ ?closed|closed|removed)$/i;
const USUAL = /^(?:incorporated|registered)$/i;
/** The state of the line, or null when a part of it is not understood. One part that ends the company is enough, and it is told first. */
function stateOf(said: string): Pick<UkCompany, "state" | "on" | "also" | "active"> | null {
  const parts = said.split(/\s+[-–]\s+/).map((part) => STATE_PART.exec(part));
  if (!parts.every((part) => part !== null)) return null;
  const ended = parts.find(([, state]) => ENDED.test(state!));
  const first = ended ?? parts[0]!;
  const [, state = "", on = ""] = first;
  const also = parts.filter((part) => part !== first).map(([whole]) => whole).join(", ");
  return { state: USUAL.test(state) || ended ? state.toLowerCase() : state, on, ...(also && { also }), active: !ended };
}
/** The heading or the title of the page with the results, and a line that says by itself that there are none. */
const RESULTS_PAGE = /^(?:#+ )?(?:(?:company )?search results|company results)(?: - .*)?\s*$/im;
const NO_RESULTS = /^(?:there (?:are|were) |your search returned )?no (?:matching |company )?(?:results?|companies)(?: (?:were )?found)?(?: (?:that match|matching) your search| for (.+?))?\.?(?: try searching again(?: using different search criteria)?\.?)?$/i;
/** The names of companies stand in capitals, so such a line may be one of them. */
const isCapitals = (line: string): boolean => line === line.toUpperCase();
/** Whether a line says by itself that no company came up, for this name or for none in particular. */
const saysNone = (line: string, name: string): boolean => {
  const words = plain(line.replace(/^#+ /, "")).trim();
  const said = isCapitals(words) ? null : NO_RESULTS.exec(words);
  return said !== null && (said[1] === undefined || ["your search", "this search", "this name", name.toLowerCase()].includes(said[1].replace(/^["'“‘]|["'”’]$/g, "").toLowerCase()));
};

/**
 * The companies on the page, and the names of those whose own line we could not read. No other line of a row is looked at.
 * `isCut`: it ends inside a row, or a row has another shape. `isNone`: it says that there are none. That may be a heading like those of the rows.
 * `isStrange`: above its foot it says something that the real page does not.
 */
export function rowsOf(text: string, typed = ""): { rows: UkCompany[]; broken: string[]; isCut: boolean; isNone: boolean; isStrange: boolean } {
  const rows = new Map<string, UkCompany>();
  const broken: string[] = [];
  let [isCut, isNone, isStrange, isAddress, isInRows, isAtFoot] = [false, false, false, false, false, false];
  let name: string | null = null;
  /** The name so far is the heading that says that there are none. Only a number under it would make it a company. */
  let isSaying = false;
  const end = () => { if (name !== null) { if (isSaying) isNone ||= !isAtFoot; else broken.push(name); isStrange ||= !isSaying && !isCapitals(name); } name = null; };
  const isOther = (line: string) => {
    // The page may be given twice, one after the other.
    if (RESULTS_PAGE.test(line)) isAtFoot = false;
    isStrange ||= !isAtFoot && !isKnownLine(plain(line), rows.size > 0);
    isAtFoot ||= isFoot(plain(line));
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const heading = HEADING.exec(line)?.[1]?.trim();
    const linked = heading === undefined ? undefined : LINKED.exec(unmarked(heading))?.[1];
    if (heading !== undefined || /^#{1,6}\s/.test(line)) {
      end();
      isAddress = false;
      isSaying = heading !== undefined && linked === undefined && /\b(?:found|for|match)/i.test(heading) && saysNone(heading, typed);
      isInRows = heading !== undefined && !isSaying;
      if (heading !== undefined) name = plain(linked ?? heading).trim();
      else if (saysNone(line, typed)) isNone ||= !isAtFoot;
      else isOther(line);
      isCut ||= linked === undefined && /^[*_`]*\[/.test(heading ?? "");
      continue;
    }
    const [, number, said] = (name !== null && NUMBER_LINE.exec(plain(line))) || [];
    const state = said === undefined ? null : stateOf(said);
    if (name !== null && number && state) {
      if (!rows.has(number)) rows.set(number, { name, number, ...state, url: `${UK_HOST}/company/${number}` });
      [name, isAddress, isInRows] = [null, true, true];
      continue;
    }
    if (saysNone(line, typed)) isNone ||= !isAtFoot;
    // An address may hold any word. It is the one line after that of the number, and no sentence.
    else if (name !== null && !isSaying ? !isOfRow(plain(line)) : !isAddress || line.endsWith(".")) isOther(line);
    isAddress = false;
  }
  isCut ||= (name !== null && !isSaying) || (isInRows && /(?:^|\n)\s*(?:[-*+]|(?:[-*+]\s+)?#{1,6})\s*$/.test(text));
  end();
  return { rows: [...rows.values()], broken, isCut, isNone, isStrange };
}

/** Endings that the list for every country does not have. */
const UK_ENDING = /[\s,]+(?:C\.?I\.?C|C\.?I\.?O|community interest company|public limited company|limited liability partnership|limited partnership)\.?$/i;
const bare = (name: string): string => withoutLegalEnding(name.replace(UK_ENDING, ""));
/** The name alone, without "Ltd" and the like on either side. A company called only "Limited" has just that name. */
const isExactly = (company: string, name: string): boolean => sameLegalName(bare(company), bare(name));

export const ukRegister: Reader<{ name: Name; url: string }, UkFacts> = {
  say,
  read: (body, { name, url }) => {
    const { title, text } = textOf(body, url);
    const { rows, broken, isCut, isNone, isStrange } = rowsOf(text, name.display);
    const companies = rows.filter((row) => isExactly(row.name, name.display)).sort((a, b) => Number(b.active) - Number(a.active));
    if (broken.some((company) => isExactly(company, name.display))) throw unreadable("the line of a company with this name could not be read");
    // One that stands there is a finding, whatever became of the rest. Without one, only a whole page may say so.
    if (!companies[0]?.active && isCut) throw unreadable("the page ends inside a row, or its rows have another shape");
    if (!companies[0]?.active && (isStrange || !isKnownLine(title, false))) throw unreadable("the page says something that its results do not say");
    if (!companies[0]?.active && isNone && rows.length > 0) throw unreadable("the page shows companies and says that there are none");
    if (rows.length === 0 && !(RESULTS_PAGE.test(`${title}\n${text}`) && isNone && broken.length === 0)) throw unreadable("the page shows neither companies nor that there are none");
    return { read: rows.length, companies,
      // One that has ended uses no name any more.
      ...closeOnly(rows.filter((row) => row.active && !isExactly(row.name, name.display)).map((row) => ({ name: row.name, source: "UK Companies House", link: row.url })), name.display) };
  },
};

const STATE: Record<string, string> = { incorporated: "registered" };
/** With what else its line says, as the register writes it. */
export const stateSaid = ({ state, on, also }: Pick<UkCompany, "state" | "on" | "also">): string => `${STATE[state] ?? state}${on && `${USUAL.test(state) || ENDED.test(state) ? "" : " on"} ${on}`}${also ? `, ${also}` : ""}`;
interface By { service: string; cached: boolean; savedAt?: string | undefined }
const byOf = ({ service, cached, savedAt }: By) => ({ service, cached, ...(savedAt && { savedAt }) });

/** What the page says of it: each company with its number, its state and its link, or that none has the name. */
export function ukAsked(name: Name, { read, companies, close }: UkFacts, by: By): UkAsked {
  const more = companies.length - SHOWN;
  const source: Piece[] = ["Source: ", { text: "UK Companies House", url: ukUrl(name.display) }, "."];
  return { state: "answered", ...byOf(by), read, companies, ...(close && { close }), said: [
    ...companies.slice(0, SHOWN).map((c): Piece[] => [{ text: c.name, url: c.url }, `, company ${c.number}, ${stateSaid(c)}`]),
    ...(more > 0 ? [[`and ${more} more`]] : []),
    ...(companies.length > 0 ? [] : [[read === 0 ? "The register's search gave no results for this name." : `No company with exactly this name among the ${read === 1 ? "1 result" : `${read} results`} we read.`]]),
    [...(read >= PAGE_ROWS ? [`We read the first ${read} results. `] : []), ...source],
  ] };
}
export const ukUnread = (failed: Failed): UkAsked => ({ ...failed, said: [[`UK Companies House was not read: ${failed.why}. That says nothing about the name.`]] });

// ---- The .com registry ----------------------------------------------------

/**
 * For a domain that it does not have, the registry of .com answers 404 with an empty body (seen on 1 January 2027). So that is its own answer
 * when a service reports just that for this address, with no failure of its own beside it. Only firecrawl is known to report a status.
 */
const isEmpty404 = (body: unknown, { status, text, title }: { status?: number; text: string; title: string }): boolean =>
  status === 404 && text.trim() === "" && only404.safeParse(title.trim()).success && noTrouble.safeParse(body).success;
const only404 = z.string().regex(/^(?:404)?[\s:-]*(?:not found)?$/i).nullish();
const noTrouble = z.object({ data: z.object({ metadata: z.object({ error: only404 }) }) });
/** What a registry says itself of a domain that it does not have (RFC 9083), with the mark that each of its answers has. A page that merely could not be loaded is none of it. */
const rdapNone = z.object({ rdapConformance: z.array(z.string()).min(1), errorCode: z.literal(404), ldhName: z.undefined().optional() });
const rdapBody = z.object({
  ldhName: z.string(),
  events: z.array(z.object({ eventAction: z.string(), eventDate: z.string() })),
  entities: z.array(z.object({ roles: z.array(z.string()).nullish(), vcardArray: z.tuple([z.string(), z.array(z.array(z.unknown()))]).nullish() })).nullish(),
});
/** The JSON on the page, as it is or with the backslashes that markdown adds. */
function jsonIn(text: string): unknown {
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  for (const one of [json, json.replace(/\\([\\_[\]/*`{}()#+\-.!<>|~&])/g, "$1")]) {
    try {
      return JSON.parse(one);
    } catch {
      // the other writing, or none
    }
  }
  throw unreadable("the page holds no answer of the register");
}
export const comRegistry: Reader<{ domain: string; url: string }, RegistryFacts> = {
  say,
  read: (body, { domain, url }) => {
    const page = textOf(body, url, [200, 404]);
    if (isEmpty404(body, page)) return { none: true };
    if (page.status === 404) throw unreadable("the page answered with the status 404");
    const json = jsonIn(page.text);
    if (hasError(json)) throw unreadable("the registry told of an error");
    if (rdapNone.safeParse(json).success) return { none: true };
    const parsed = rdapBody.safeParse(json);
    if (!parsed.success || "errorCode" in (json as object) || parsed.data.ldhName.toLowerCase() !== domain.toLowerCase()) throw unreadable("the page is no answer about this domain");
    const since = new Date(parsed.data.events.find((e) => e.eventAction === "registration")?.eventDate ?? "");
    if (Number.isNaN(since.getTime())) throw unreadable("the registry's answer has no date of registration");
    const card = parsed.data.entities?.find((e) => e.roles?.includes("registrar"))?.vcardArray?.[1] ?? [];
    const registrar = card.find(([field]) => field === "fn")?.[3];
    return { since: since.toISOString().slice(0, 10), registrar: typeof registrar === "string" ? quotable(registrar) : "" };
  },
};
const dayOf = (iso: string): string => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
/** What the registry says beside the registrar. `registrar` is the service through which that one called the .com held, or null when it gave no answer about it. A difference never makes the .com look free. */
export function registryAsked(domain: string, facts: RegistryFacts, by: By, registrar: string | null): RegistryAsked {
  const has = facts.none ? "" : `since ${dayOf(facts.since)}${facts.registrar && `, at ${facts.registrar.replace(/\.$/, "")}`}`;
  const said = facts.none
    ? registrar !== null ? `The two differ: the registrar says that ${domain} cannot be registered, and the .com registry says that it has no entry for it. Look again before you count on either. We do not call it free.`
      : `The .com registry says that it has no entry for ${domain}, and the registrar gave no answer about it. That does not prove that it can be registered.`
    : registrar !== null ? `Both say ${domain} is registered: the registrar, and the .com registry ${has}.`
      : `The .com registry says ${domain} is registered ${has}. The registrar gave no answer about it, and the registry says nothing about other endings.`;
  return { domain, state: "answered", ...byOf(by), ...facts, url: registryUrl(domain), said };
}
/** An answer that we cannot read proves nothing. */
export const registryUnread = (domain: string, failed: Failed): RegistryAsked =>
  ({ domain, ...failed, said: failed.notRun ? `Second source for .com: the registry was not read, because ${failed.why}.` : "Second source for .com. The registry gave us no answer we can read." });

// ---- GLEIF as a page --------------------------------------------------------

/** The same answer that its own service gives, on a page, read by the same reader. */
export const leiPage: Reader<{ name: Name; url: string }, FactsOf["legal"]> = {
  say,
  read: (body, { name, url }, way) => legalRegister.read(jsonIn(textOf(body, url).text), name, way),
};
