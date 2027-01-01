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
import { legalRegister, type Reader } from "./readers.ts";
import { CallError } from "./reliability.ts";

/** The most paid tries for each, a second try and another service included. */
export const MOST_ON_UK = 2;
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
const onePage = z.object({ data: z.object({ markdown: z.string().nullish(), metadata: z.object({ statusCode: z.number(), title: z.union([z.string(), z.array(z.string())]).nullish(), url: z.string().nullish() }) }) });
const listOfPages = z.object({ results: z.array(z.object({ url: z.string(), title: z.string().nullish(), raw_content: z.string().nullish(), text: z.string().nullish() })) });

/** Whether a service tells of the address that was asked for, with all that was asked there. */
const samePage = (given: string, asked: string): boolean => {
  const [one, other] = [URL.parse(given), URL.parse(asked)];
  return one !== null && other !== null && one.hostname === other.hostname && one.pathname.toLowerCase() === other.pathname.toLowerCase()
    && [...other.searchParams].every(([key, value]) => one.searchParams.get(key)?.toLowerCase() === value.toLowerCase());
};
/** The text of the page that was asked for, whichever kind of service loaded it. */
function textOf(body: unknown, url: string): { title: string; text: string } {
  const one = onePage.safeParse(body);
  if (one.success) {
    const { markdown, metadata } = one.data.data;
    if (metadata.statusCode !== 200) throw unreadable(`the page answered with the status ${metadata.statusCode}`);
    if (!samePage(metadata.url ?? "", url)) throw unreadable("the service answered about another page");
    return { title: [metadata.title ?? ""].flat()[0] ?? "", text: markdown ?? "" };
  }
  const list = listOfPages.safeParse(body);
  if (!list.success) throw unreadable("the service's answer had an unexpected shape");
  const page = list.data.results.find((r) => samePage(r.url, url));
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
/** "SC778846 - Incorporated on 11 August 2023", "BR011836 - Closed", and any other state, as we do not know them all. */
const NUMBER_LINE = /^((?=(?:[A-Z]*\d){5})[A-Z0-9]{6,8})\s+[-–]\s+([^\d\s][^\d]{0,80}?)(?:\s+on\s+(\d{1,2} [A-Z][a-z]+ \d{4}))?$/;
/** Only these states end a company. Every other one, also one that we have never seen, leaves it registered. */
const ENDED = /^(?:dissolved|converted ?\/ ?closed|closed|removed)$/i;
const USUAL = /^(?:incorporated|registered)$/i;
/** The heading or the title of the page with the results, a line that says by itself that there are none, and words of a page that failed. */
const RESULTS_PAGE = /^(?:#+ )?(?:company )?search results(?: - .*)?\s*$/im;
const NO_RESULTS = /^(?:there (?:are|were) |your search returned )?no (?:matching |company )?(?:results?|companies)(?: (?:were )?found)?(?: for (.+?))?\.?$/i;
const TROUBLE = /\b(?:an? (?:\w+ )?error|maintenance|problem with|temporarily|went wrong|could not|cannot be|(?:is|are|currently) unavailable|(?:a|are) (?:human|robot)|captcha|too many requests|access denied|forbidden)\b/i;
/** Whether the page itself says that no company came up: in a line of its own, for this name or for none in particular. */
const saysNone = (text: string, name: string): boolean => text.split("\n").some((raw) => {
  const said = NO_RESULTS.exec(plain(raw.trim().replace(/^#+ /, "")));
  return said !== null && (said[1] === undefined || ["your search", "this search", "this name", name.toLowerCase()].includes(said[1].replace(/^["'“‘]|["'”’]$/g, "").toLowerCase()));
});
/** Names and addresses stand in capitals, and a heading is a name, so there these words say nothing of the page. */
const hasTrouble = (text: string): boolean => text.split("\n").some((line) => TROUBLE.test(line) && line !== line.toUpperCase() && !/^\s*(?:[-*+]\s+)?#/.test(line));

/** The companies on the page, and the names of those whose own line we could not read. No other line of a row is looked at. `isCut`: it ends inside a row, or a row has another shape. */
export function rowsOf(text: string): { rows: UkCompany[]; broken: string[]; isCut: boolean } {
  const rows = new Map<string, UkCompany>();
  const broken: string[] = [];
  let isCut = /(?:^|\n)\s*(?:[-*+]|(?:[-*+]\s+)?#{1,6})\s*$/.test(text);
  let name: string | null = null;
  const end = () => { if (name !== null) broken.push(name); name = null; };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const heading = HEADING.exec(line)?.[1]?.trim();
    const linked = heading === undefined ? undefined : LINKED.exec(unmarked(heading))?.[1];
    if (heading !== undefined || /^#{1,6}\s/.test(line)) {
      end();
      if (heading !== undefined) name = plain(linked ?? heading).trim();
      isCut ||= linked === undefined && /^[*_`]*\[/.test(heading ?? "");
      continue;
    }
    const [, number, state, on = ""] = (name !== null && NUMBER_LINE.exec(plain(line))) || [];
    if (name === null || !number || !state) continue;
    if (!rows.has(number)) rows.set(number, { name, number, state: USUAL.test(state) || ENDED.test(state) ? state.toLowerCase() : state, on, active: !ENDED.test(state), url: `${UK_HOST}/company/${number}` });
    name = null;
  }
  isCut ||= name !== null;
  end();
  return { rows: [...rows.values()], broken, isCut };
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
    const { rows, broken, isCut } = rowsOf(text);
    const companies = rows.filter((row) => isExactly(row.name, name.display)).sort((a, b) => Number(b.active) - Number(a.active));
    if (broken.some((company) => isExactly(company, name.display))) throw unreadable("the line of a company with this name could not be read");
    // One that stands there is a finding, whatever became of the rest. Without one, only a whole page may say so.
    if (!companies[0]?.active && isCut) throw unreadable("the page ends inside a row, or its rows have another shape");
    if (!companies[0]?.active && hasTrouble(text)) throw unreadable("the page tells of an error");
    if (rows.length === 0 && !(RESULTS_PAGE.test(`${title}\n${text}`) && saysNone(text, name.display) && broken.length === 0)) throw unreadable("the page shows neither companies nor that there are none");
    return { read: rows.length, companies,
      // One that has ended uses no name any more.
      ...closeOnly(rows.filter((row) => row.active && !isExactly(row.name, name.display)).map((row) => ({ name: row.name, source: "UK Companies House", link: row.url })), name.display) };
  },
};

const STATE: Record<string, string> = { incorporated: "registered" };
export const stateSaid = ({ state, on }: Pick<UkCompany, "state" | "on">): string => `${STATE[state] ?? state}${on && `${USUAL.test(state) || ENDED.test(state) ? "" : " on"} ${on}`}`;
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
    const json = jsonIn(textOf(body, url).text);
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
/** An answer that we cannot read proves nothing, and neither does a 404: we have seen none through a service that loads pages. */
export const registryUnread = (domain: string, failed: Failed): RegistryAsked =>
  ({ domain, ...failed, said: failed.notRun ? `Second source for .com: the registry was not read, because ${failed.why}.` : "Second source for .com. The registry gave us no answer we can read." });

// ---- GLEIF as a page --------------------------------------------------------

/** The same answer that its own service gives, on a page, read by the same reader. */
export const leiPage: Reader<{ name: Name; url: string }, FactsOf["legal"]> = {
  say,
  read: (body, { name, url }, way) => legalRegister.read(jsonIn(textOf(body, url).text), name, way),
};
