/** Plain written rules. The same rules are in PLAN.md, in words. */
import { quotable, wasShown, whoWith } from "./com-page.ts";
import { type Answer, CHECK_IDS, type CheckId, type CheckResult, type DomainFact, type FactsOf, type Failed, type Found, type Link, type PlaceResult, type SitesResult } from "./facts.ts";
import { madeFor } from "./code-project.ts";
import { MAY_OFFER, offerSaid } from "./domain-offer.ts";
import { agreed, NOT_SAID_WHICH, offeredIn, offersIn, ownHostSeen } from "./seen-there.ts";
import { articleSaid, hasNoPage, isUnopened, isUnsure, oneKind, saysItIs, titledWithKind, unopenedSaid, unsureSaid } from "./kind.ts";
import { isSameKind, isWhere, kindRead, type Known, type Leading, startOf } from "./known.ts";
import { ENDS_PHRASE, isGame, kindOf } from "./meanings.ts";
import { companyWords, domainLabel, projectName, sameName, spellingsOf } from "./names.ts";
import { CODE_PLACE } from "./needs.ts";
import { besideChecks, codeCut, companiesCut, foundLater, hostOf, newQuestion, type Gap, LEFT_OUT, NO_GLEIF, NO_LEI, NO_LEI_ABROAD, NOT_CONFIRMED, type Piece, SPOKEN, starsSaid, UNSURE, type Weights, NOT_ALL_CLOSE } from "./page-lines.ts";
import { alreadySaid, longerSaid } from "./page-first.ts";
import { countsForVerdict, projectAt, titleIs } from "./place-rule.ts";
import { isOnPlace } from "./places.ts";
import { stateSaid } from "./register.ts";
import { untitled, wholeSite } from "./sites.ts";
import { type Unchecked, uncheckedSaid, unansweredWhys } from "./unchecked.ts";

export interface Reason {
  level: "strong" | "clash" | "note";
  /** "places" is a website the visitor chose, or one found for what is being named; it is not one of the six checks. */
  check: CheckId | "places";
  /** What it means for the name, in two or three words. It says nothing about how good or big a holder is. */
  word: string;
  text: string;
  source: string;
  /** It says what the word means, and names nobody who holds it. The page keeps it apart from the holders. */
  meaning?: true;
  /** What the source leaves open. Nobody can act on it, so the page keeps it in the fold. */
  aside?: string;
}
const WORDS: Record<Reason["level"], string> = { strong: "Clearly in use", clash: "In use", note: "Note" };
/** Before "x.com cannot be registered". In a table cell the words themselves stand alone. One word for one state: the registrar never says "taken". */
const DOMAIN = "Domain";
const CANNOT = "Cannot be registered";
const LONGER_NAME = "Longer name";
const NOT_A_HOLDER = "Not a holder";
/** What one check comes down to, for its tile and for the shortlist. */
export interface Cell {
  /** "free" is a free .com; "none" is no holder found; "unknown" is could not check, wholly or in part. */
  state: "strong" | "clash" | "note" | "free" | "none" | "unknown";
  word: string;
  text: string;
  source: string | null;
  /** The service that answered in this run, and the one that failed before it. */
  service?: string;
  insteadOf?: string;
}
/** The best verdict. It says what was looked for, and never that a name is free to use. */
export const NO_MATCH = "No exact match found";
/** Somebody uses exactly this name, but too few to call it crowded. */
export const FEW_USES = "A few exact uses";
/** For programs. What a person reads is `shown`: it never tells anybody to take a name. */
export type Advice = "Take it" | "Look closer" | "Avoid";
const NO_PAGE = "No exact page found";
/** Nothing was looked at. */
const NOTHING_ASKED = "Not checked";
export interface Verdict {
  /** The grade by which names are compared. null means too little was answered. A person reads the advice. */
  label: typeof NO_MATCH | typeof FEW_USES | "Crowded" | "Avoid" | null;
  /** null when nothing at all answered. */
  advice: Advice | null;
  /** Only when nothing at all answered: then nothing is said about the name. `line` and `reason` are the same. */
  unchecked?: Unchecked;
  /** The first words of the line, which stand out: "Avoid", "Look closer" or "No exact page found". */
  shown: "Avoid" | "Look closer" | typeof NO_PAGE | typeof NOTHING_ASKED;
  /** The one reason, in a sentence. When no page was found, it names what was not checked. */
  reason: string;
  /** "Avoid. The reason.", or "No exact page found, but companies were not checked." */
  line: string;
  /** Which checks asked nobody at all, and why. Null when all ran. */
  notRun: string | null;
  /** How much was answered, what is missing, and the sites without a page. */
  rest: string;
  /** The three lines under the advice, and what else there is to say. */
  lines: Lines;
  /** Domains on which a website is known, and that cannot be registered or of which the registrar said nothing. */
  taken: string[];
  /** Domains of which a page says that they are for sale or parked, or may say it, and in what words. Whatever the registrar says, they are not told as free. Only there when there are some. */
  offered?: Record<string, string>;
  /** The exact uses that are remarks and no clash, each with its link. */
  uses: Link[];
  /** Pages on the visitor's websites of which we are not sure, for a person to open. */
  look: Link[];
  /** Belongs beside the verdict, wherever it is shown. */
  caution: string;
  /** The official searches, for a person to use. */
  trademarks: typeof TRADEMARK_SEARCHES;
  /** null when none answered. */
  restsOn: number | null;
  of: number;
  reasons: Reason[];
  /** `resting` and `startsAgain` as in Failed. */
  /** `then`: the new question that was asked for the missing fact, and what came back. */
  missing: { check: CheckId; why: string; then?: string; /** No service was asked at all. */ notRun?: true; resting?: true; startsAgain?: string | null }[];
  /** "Avoid", and no check that is still missing could take that back. */
  settled: boolean;
  cells: Record<CheckId, Cell>;
  /** In what order the lines of each tile stand. */
  tiles: Record<CheckId, Weights>;
  notChecked: string[];
}

export interface Lines {
  /** Who has the name, each once, with its source. Never a list of meanings, which holds no name. */
  who: Piece[];
  /** The encyclopedia's list of meanings, when it is the source of an item that would stand among the holders. When it is all there is, `who` names it. */
  listed?: Piece[];
  /** What is missing in this check, and what is never looked at. */
  lacks: string;
  /** What a person does now. The trademark searches stand behind it. */
  next: string;
  /** `rest` without what is missing. */
  found: string;
}
export const CAUTION = "Similar names and trademark registers were not checked.";
/** For a check that has looked for close names. A run without that step keeps the sentence above. */
export const CAUTION_CLOSE = "Trademark registers and some similar names were not checked.";
const LOOK_FIRST = "Look at the close names below first.";
/** Each one was opened in a browser on 30 December 2026. */
export const TRADEMARK_SEARCHES: (Link & { note?: string })[] = [
  { title: "India", url: "https://tmrsearch.ipindia.gov.in/tmrpublicsearch/", note: "India's search asks for a one-time code, so we did not check it." },
  { title: "United States", url: "https://tmsearch.uspto.gov/search/search-information" },
  { title: "European Union", url: "https://euipo.europa.eu/eSearch/" },
];
export const NOT_CHECKED = LEFT_OUT.map(([, text]) => text);
const SIMILAR = LEFT_OUT.find(([short]) => short === "similar names")![1];
export { NOT_CONFIRMED };

const STRONG_STARS = 1000;
/** With fewer a project is somebody's own try, and tells nothing about who holds the name. */
const STARS_FOR_CLASH = 5;
/** So many separate websites must have a page for the name among their products or companies. */
const DIRECTORIES_FOR_STRONG = 3;
const PRODUCT_LIST = /^(?:products?|software|apps?|tools?)$/i;
const COMPANY_LIST = /^(?:compan(?:y|ies)|orgs?|organi[sz]ations?|startups?|vendors?|vendor[-_]listing)$/i;
const ENDINGS_FOR_CLASH = 3;
/** Separate websites with a page titled exactly so, while no holder is known whom they may all be about. */
const WEBSITES_FOR_CLASH = 5;
const LEVELS = ["strong", "clash", "note"];
/** Who holds the name comes first, in this order; then domains, then everything else. */
const HOLDERS: Reason["check"][] = ["places", "companies", "legal", "encyclopedia", "code", "web"];
const TECH_TITLE = /\((?:[^()]*\b)?(?:software|apps?|application|website|web|search engine|internet|online|platform|operating system|programming|database|computing|technology)\b[^()]*\)$/i;

/** How far the register's list was read. */
export const firstRead = ({ read, total }: { read: number; total: number }): string =>
  (read === 0 ? `${total === 1 ? "the 1 registered name" : `none of the ${total} registered names`} containing the word was ${total === 1 ? "not " : ""}read` : `only the first ${read === 1 ? "" : `${read} `}of ${total} registered names containing the word ${read === 1 ? "was" : "were"} read`);
/**
 * A title that plainly names software. A page that only speaks of an app or an interface does not: any firm may have those.
 * "Software developer" alone is a job, and "your browser" is the reader's.
 */
const PLAIN_SOFTWARE = /\b(?:software(?! (?:engineers?|developers?|jobs?)\b(?! (?:kits?|platforms?|tools?|portal|docs|documentation|guides?)\b))|SDKs?|open[- ]source|operating system|(?:programming|scripting) language|(?:web|private|mobile) browser|browser (?:extension|plug-?in|add-?on)|(?<!\b(?:product|image|media|photo|press|recipe|dealer|customer|parts?) )databases?)\b/i;
const APP_TITLE = /\b(?:apps?|(?:web|mobile|desktop) applications?|APIs?|changelog|developer (?:documentation|docs|guides?|portal|tools?))\b/i;
/** Documentation of software, and no file that lies in such a folder. */
const SOFTWARE_PATH = /^(?!.*\.(?:pdf|docx?|xlsx?|pptx?|zip|jpe?g|png)$).*\/(?:docs|documentation|api|sdk|changelog)(?:\/|$)/i;
/** There an API is a substance. */
const MEDICINE = /\b(?:ingredients?|excipients?|pharma\w*)\b/i;

const FIRM = /^(?:compan(?:y|ies)|corporations?|firms?|conglomerates?|groups?|holdings?|business(?:es)?|brands?|enterprises?|start-?ups?|subsidiar(?:y|ies)|organi[sz]ations?|manufacturers?|makers?|suppliers?|distributors?|providers?|developers?|products?|services?)$/i;
const SAYS_NO_TRADE = /^(?:an?|the|and|or|technology|tech|publicly|privately|traded|listed|held|owned|public|private|holding|parent|family-(?:owned|run)|state-owned|large|major|leading|small|independent|limited|new|young)$/i;
/** Nouns that are a trade by themselves and that `kindOf` does not know. A noun that is missing here tells nothing: a protocol is no trade. */
const TRADE = /(?:^|\s)(?:(?:hotel|restaurant) groups?|chains?|cooperatives?|co-operatives?|shops?|stores?|bakery|bakeries|restaurants?|hotels?|hospitals?|clinics?|pharmac(?:y|ies)|winery|wineries|dairy|dairies|farms?|\p{L}+makers?)$/iu;
/**
 * Whether a source's words name a trade. Null when the thing is no firm, or when they only say whose and how large it is:
 * "American company", "a multinational technology group". Every other word before the firm is a trade.
 */
function tradeIn(words: string): "software" | "other" | null {
  // An online shop for furniture sells furniture.
  const said = words.replace(/\b(?:online|digital|web)\s/gi, "");
  const kind = kindOf(said);
  if (kind === "tech") return "software";
  const head = said.split(ENDS_PHRASE)[0]!.trim();
  if (TRADE.test(head)) return "other";
  if (kind !== "holder") return null;
  const main = head.replace(/[.,;:()"“”]/g, " ").trim().split(/\s+/);
  const isGeneral = main.every((word) => FIRM.test(word) || SAYS_NO_TRADE.test(word) || isWhere(word));
  return isGeneral && !/\b(?:makers?|manufacturers?|suppliers?|distributors?|providers?|developers?) of \S/i.test(said) ? null : "other";
}

/** "…/wiki/Name_(company)" is about something called Name. */
function pageTitle(url: string | null): string {
  try {
    return decodeURIComponent(url?.split("/wiki/")[1] ?? "").replaceAll("_", " ");
  } catch {
    return "";
  }
}
/** Whether an address such as "…/products/name" is a website's page for the name in its list of products or companies. */
function listedAs(url: URL, name: string): "product" | "company" | null {
  const parts = url.pathname.split("/").filter(Boolean);
  // Some add their own number or the name's ending: "name-17", "name-com".
  const last = (parts.pop() ?? "").replace(/-(?:com|\d+)$/, "");
  if (!sameName(last, name)) return null;
  return parts.some((p) => PRODUCT_LIST.test(p)) ? "product" : parts.some((p) => COMPANY_LIST.test(p)) ? "company" : null;
}
/** Capitals count: two titles that differ only in them are two pages. */
function samePage(a: string, b: string | undefined): boolean {
  try {
    return b !== undefined && decodeURIComponent(a) === decodeURIComponent(b);
  } catch {
    return a === b; // a badly written address from a service
  }
}

/**
 * How sure it is that a holder is active and widely used, the surest first. Between holders of one grade it decides who is
 * named first, when one name was typed alone. The words of it are in docs/DETAILS.md, "Who is named first".
 */
const RUNGS = ["article", "company on .com", "company with software", "living project", "dated article", "listed", "found by search", "ended article"] as const;
/** "1994 video game": the year in which it came out, and nothing on whether anybody uses it today. */
const CAME_OUT = /\b(?:1[5-9]|20)\d\ds?\b/;
type Rung = (typeof RUNGS)[number];
/** What a holder says of itself, and where that stands. */
interface Holds { rung: Rung; kind: string | null; /** The text in which the kind was read. */ says?: string }

interface JudgeOptions { /** One of several names that are compared. Their holders stand in the order they always had. */ compared?: boolean; /** A saved run, which is shown in the words that it always had. */ saved?: boolean }
export const judge = (answer: Answer, options?: JudgeOptions): Verdict => weigh(answer, options).verdict;
/** What kind of thing the leading holder is, by the words of its source. Null when they are not clear, or when none of the holders is strong and living. */
export const leadingOf = (answer: Answer): Leading | null => weigh(answer).leading;

function weigh(given: Answer, { compared = false, saved = false }: JudgeOptions = {}): { verdict: Verdict; leading: Leading | null } {
  const answer = agreed(given);
  const { checks, followUps } = answer;
  // A kind or websites given by the visitor lead by other rules, and so does a comparison.
  const alone = !compared && (answer.known !== undefined || (!answer.kind && !answer.places && !answer.sites));
  const found: (Reason & { place: number; lead: number; tileOnly: boolean; raised?: boolean; holds?: Holds; who?: string })[] = [];
  /**
   * `holder` is false for remarks that name nobody. `lead` is -2 for an entry that says the name is what the visitor is naming, -1 for a page on a site found for the visitor, 0 for the main entry, 1 for the company on the name's .com.
   * `tileOnly`: it helps nobody to decide, so it stands in the tile of its check and not among the reasons.
   */
  interface More { /** What the holder is called, where its source does not say it. */ who?: string; holder?: boolean; word?: string; meaning?: true; aside?: string | undefined; lead?: number; tileOnly?: boolean; holds?: Holds }
  const add = (level: Reason["level"], check: Reason["check"], text: string, source: string, { holder = true, word, aside, lead = 2, tileOnly = false, holds, who, meaning }: More = {}) => {
    const place = check === "domains" ? HOLDERS.length : holder && HOLDERS.includes(check) ? HOLDERS.indexOf(check) : HOLDERS.length + 1;
    found.push({ level, check, word: word ?? WORDS[level], text, source, ...(meaning && { meaning }), ...(aside && { aside }), place, lead, tileOnly, ...(holds && { holds }), ...(who && { who }) });
  };
  const uses: Link[] = [];
  /** A remark that names somebody or something with exactly this name. */
  const addUse = (check: CheckId, text: string, source: string, title: string, more: More = {}) => {
    uses.push({ title, url: source });
    add("note", check, text, source, more);
  };
  const facts = <Id extends CheckId>(id: Id): FactsOf[Id] | null => {
    const result = checks[id];
    return result.state === "answered" ? (result.facts as FactsOf[Id]) : null;
  };
  const allOfWeb = facts("web");
  /** Without the pages that only offer a domain, or that nobody was shown: they show nobody who uses the name. */
  const web = allOfWeb && { ...allOfWeb, mentions: allOfWeb.mentions.filter((m) => !m.offer && !m.refused) };
  const isNamed = (title: string) => sameName(title.replace(/ \([^()]*\)$/, ""), answer.name);
  /** The kind by which websites were found: the visitor's own words, or those of a source. */
  const kindOfSites = answer.kind ?? answer.known?.kind ?? "";

  for (const p of answer.places ?? []) {
    if (p.state === "failed" || !p.page) continue;
    const [withKind] = titledWithKind([p], answer.name, kindOfSites);
    // It may be the name or a plain word before the kind, so it says neither "taken" nor "nobody".
    if (withKind) add("note", "places", withKind, p.page.url);
    else if (p.kind !== undefined && countsForVerdict(p) && p.titled) {
      // The site was found for what the visitor is naming, so nothing says more than a page of exactly this name there.
      if (p.titled.exact) add("strong", "places", p.titled.kind ? `${p.place} already lists ${oneKind(p.kind)} called ${answer.name}` : `${p.place} has a page titled ${answer.name}`, p.page.url, { lead: -1 });
      else add("note", "places", `A page on ${p.place} has a longer or unclear title, so it does not count: "${p.page.title}"`, p.page.url, { tileOnly: true });
    } else if (countsForVerdict(p)) add("clash", "places", `${p.place}, which you added, has a page for exactly this name, "${p.page.title}"`, p.page.url);
    else if (p.readBack?.state === "spared") add("note", "places", `${p.place} has a page "${p.page.title}" too, which was not opened, because the one on ${p.readBack.by} is enough`, p.page.url);
    else if (p.exact && p.readBack) {
      const why = p.readBack.state === "failed" ? `it could not be read again (${p.readBack.why})` : p.readBack.works ? "" : p.readBack.why;
      add("note", "places", `${p.place} was found to have a page "${p.page.title}", but it does not count, because ${why}`, p.page.url);
    } else add("note", "places", `A page on ${p.place} mentions the name, which does not count: "${p.page.title}"`, p.page.url, { tileOnly: true });
  }

  /** Checks that answered, but not in full: they may hide a holder, so they do not count as done. */
  const partly: Partial<Record<CheckId, string>> = {};

  const domains = facts("domains")?.domains;
  const hasSite = (domain: string) => facts("companies")?.companies.some((c) => c.domain === domain) || web?.mentions.some((m) => isOnPlace(new URL(m.url).hostname, domain))
    || (web?.site && isOnPlace(new URL(web.site.url).hostname, domain));
  const taken = (domains ?? []).filter((d) => d.state === "held" && hasSite(d.domain)).map((d) => d.domain);
  /** Of these the registrar said nothing, and a website was seen there. */
  const withSite = (domains ? domains.filter((d) => d.state === "unknown").map((d) => d.domain) : spellingsOf(answer.name).map((label) => `${label}.com`)).filter(hasSite);
  if (domains) {
    const coms = comsOf(domains);
    const held = coms.filter((d) => d.state === "held");
    if (held.length > 0) add("clash", "domains", heldText(held, taken), held[0]!.url, { word: DOMAIN });
    const silent = coms.find((d) => d.state === "unknown");
    if (coms.length === 0 || silent) partly.domains = `the registrar's answer about ${silent?.domain ?? ".com"} says nothing`;
    const others = domains.filter((d) => !coms.includes(d) && d.state === "held");
    // An ending counts once, in however many spellings it was asked for.
    if (others.length > 0) add(new Set(others.map((d) => d.domain.split(".").pop())).size >= ENDINGS_FOR_CLASH ? "clash" : "note", "domains", heldText(others, taken), others[0]!.url, { word: DOMAIN });
  }

  const legal = facts("legal");
  const ukFirms = followUps.uk?.state === "answered" ? followUps.uk.companies : [];
  const isTold = (c: { name: string }) => legal?.entities.some((e) => e.active && e.country === "GB" && firmOf(e.name) === firmOf(c.name));
  const ukActive = ukFirms.filter((c) => c.active && !isTold(c));
  const active = legal?.entities.filter((e) => e.active) ?? [];
  const firmsOf = (entities: NonNullable<typeof legal>["entities"]) => entities.map((e): Firm => ({ name: e.name, url: e.url, where: countryName(e.country), id: e.lei }));
  /** The living companies of exactly this name in both registers, each once. The headline counts this list and "Who holds it" names it, so the two cannot differ. */
  const firms = [...firmsOf(active), ...ukActive.map((c): Firm => ({ name: c.name, url: c.url, where: countryName("GB"), id: c.number }))];
  /** Those that the register no longer has as active. They are only told when GLEIF has no living one. */
  const endedFirms = active.length > 0 ? [] : firmsOf(legal?.entities ?? []);
  if (legal) {
    const shown = active[0] ?? legal.entities[0];
    if (shown) {
      const more = (shown.active ? firms : endedFirms).length - 1;
      const text = `${shown.name}${shown.country && `, ${countryName(shown.country)},`} is a registered company${shown.active ? "" : ", but no longer an active one"}${more ? `, and so ${more === 1 ? "is 1 more" : `are ${more} more`} with this name` : ""}`;
      const aside = "The register does not say what a company does.";
      if (shown.active) add("clash", "legal", text, shown.url, { aside, who: shown.name });
      else addUse("legal", text, shown.url, shown.name, { aside });
    }
    if (legal.total > legal.read) {
      if (!shown) partly.legal = firstRead(legal);
      add("note", "legal", firstRead(legal).replace(/^./, (c) => c.toUpperCase()), "https://search.gleif.org/", { holder: false, tileOnly: true });
    }
  }

  // The second source for companies counts like the first and never more, so it has no part in `together` below. One company in both is told once.
  if (ukActive[0]) {
    const [{ name, number, url }, { length: more }] = [ukActive[0], ukActive.slice(1)];
    add("clash", "legal", `${name} is a registered company in the UK, number ${number}${more ? `, and so ${more === 1 ? "is 1 more" : `are ${more} more`} with this name` : ""}`, url, { aside: "We did not read what the company does.", who: name });
  } else if (ukFirms[0] && !ukFirms[0].active) add("note", "legal", `${ukFirms[0].name}, a UK company, is no longer registered: ${stateSaid(ukFirms[0])}`, ukFirms[0].url, { holder: false, tileOnly: true });

  // A full list without the name says nothing about what comes after it.
  const cut = { code: checks.code.state === "answered" && codeCut(checks.code.facts), companies: checks.companies.state === "answered" && companiesCut(checks.companies.facts) };
  if (cut.code) partly.code = partly.code ? `${partly.code}; ${cut.code}` : cut.code;
  if (cut.companies) partly.companies = cut.companies;

  const heldCom = domains?.find((d) => d.domain.endsWith(".com") && d.state === "held");
  const activeFirm = legal?.entities.find((e) => e.active);
  /**
   * An encyclopedia entry about a thing that somebody makes or runs, an active registered firm and the .com that
   * cannot be registered, all with exactly this name. Each of the three alone is weak. Together they are one strong holder.
   */
  const together = activeFirm && heldCom && {
    text: `${activeFirm.name} is a registered company, and ${heldText([heldCom], taken)}`,
    aside: "We did not check whether the entry, the company and the domain belong to the same owner.",
  };

  const entry = facts("encyclopedia")?.entry;
  // A kind that was only read from a source is not what the visitor is naming.
  const wanted = answer.kind ?? (answer.known ? undefined : answer.sites?.kind);
  /** The encyclopedia's own article under the bare name, about something that somebody makes or runs. */
  const article: Holds | undefined = entry?.exact && !entry.near && (entry.kind === "organisation" || entry.kind === "made")
    ? entry.past || entry.unclear ? { rung: "ended article", kind: null }
      : { rung: entry.kind === "made" && CAME_OUT.test(entry.description) ? "dated article" : "article", kind: kindRead(entry.description, answer.name, "phrase"), says: entry.description } : undefined;
  const sameKind = entry?.exact && entry.kind !== "common" && wanted ? saysItIs(entry.description, wanted) : null;
  if (entry?.near) {
    add("note", "encyclopedia", `A similar spelling, not this name: ${entry.title}${entry.description && `, ${entry.description}`}`, entry.url, { holder: false });
  } else if (entry && sameKind && (entry.past || entry.unclear) && entry.kind !== "organisation") {
    addUse("encyclopedia", entry.past ? `Former or dated: ${entry.title}: ${entry.description}` : unclearSaid(entry.title, entry.description), entry.url, entry.title);
  // What is known that widely stays strong when it is gone, but then it is not "already" one of the kind.
  } else if (entry && sameKind && !entry.past && !entry.unclear) {
    // The encyclopedia says itself that the name is one of the very things the visitor is naming. Nothing says more.
    add("strong", "encyclopedia", alreadySaid(entry.title, sameKind, entry.description, saved), entry.url, { lead: -2 });
  } else if (entry?.kind === "organisation") {
    // The encyclopedia's main article under the bare name: known widely, so strong in any trade.
    if (entry.exact) add("strong", "encyclopedia", `${entry.title} is already well known: ${entry.description || "an encyclopedia has an article about it"}`, entry.url, { lead: 0, ...(article && { holds: article }) });
    else add("clash", "encyclopedia", `In the encyclopedia this name leads to ${entry.title}: ${entry.description}`, entry.url);
  } else if (entry?.kind === "common") {
    addUse("encyclopedia", "A common word with several meanings, so it is hard to own", entry.url, `${entry.title}, a word with several meanings`, { holder: false, meaning: true });
  } else if (entry && entry.kind !== "word") {
    const text = wanted && entry.exact && entry.description ? `The encyclopedia has “${entry.title}”${articleSaid(entry.description, wanted, hasOwnPage(answer))}`
      : `${entry.exact ? "" : "The name leads to: "}${entry.title} is in the encyclopedia${entry.description && `: ${entry.description}`}`;
    if (entry.kind === "made" && entry.exact && together) {
      add("strong", "encyclopedia", `${text}. ${together.text}`, entry.url, { lead: 0, aside: together.aside, ...(article && { holds: article }) });
    } else if (entry.kind === "made" || !entry.exact) add(entry.kind === "made" ? "clash" : "note", "encyclopedia", text, entry.url, article && article.rung !== "ended article" ? { holds: article } : {});
    else addUse("encyclopedia", text, entry.url, entry.title);
  } else if (entry) {
    const about = entry.description && `: ${entry.description}`;
    if (entry.exact) addUse("encyclopedia", `Already a word or subject${about}`, entry.url, entry.title, { holder: false, meaning: true });
    else add("note", "encyclopedia", `Leads to the subject ${entry.title}${about}`, entry.url, { holder: false });
  }
  /** The page titled "Name (kind)", with the visitor's own words. Its own words decide, not its title. */
  const asKind = followUps.sameKind?.state === "answered" ? followUps.sameKind : null;
  const ownPage = asKind?.page;
  const what = oneKind(wanted ?? "");
  if (ownPage?.says && !ownPage.past && !ownPage.unclear) {
    add("strong", "encyclopedia", alreadySaid(answer.name, ownPage.says, ownPage.description, saved), ownPage.url, { lead: -2 });
  } else if (ownPage) {
    const about = ownPage.description && `: ${ownPage.description}`;
    addUse("encyclopedia", ownPage.past ? `Former or dated: ${ownPage.title}${about}` : ownPage.says ? unclearSaid(ownPage.title, ownPage.description) : `${ownPage.title} is in the encyclopedia${about}. Its own words do not say plainly that it is ${what}, so it does not count as one`, ownPage.url, ownPage.title);
  } else if (asKind?.ledTo) {
    const { title, url, isList } = asKind.ledTo;
    add("note", "encyclopedia", isList ? `The title "${asKind.title}" leads to a list of meanings, so look there: it may name several of that kind` : `The title "${asKind.title}" leads to ${title}. That is another title, so it does not count as ${what} of this name`, url, { holder: false, tileOnly: !isList });
  }
  const companies = facts("companies")?.companies ?? [], noTrade = facts("companies")?.spare ? "We picked out no trade from the answer." : "The source does not say a company's trade.";
  const onCom = companies.find((c) => c.domain.split(".").length === 2 && c.domain.endsWith(".com") && (sameName(domainLabel(c.domain), answer.name) || spellingsOf(answer.name).includes(domainLabel(c.domain))));
  /** A company on the name's own domain, whatever its ending. */
  const onOwnName = companies.some((c) => sameName(domainLabel(c.domain), answer.name));
  const { meanings } = followUps;
  if (meanings?.state === "failed") partly.encyclopedia = `the list of meanings could not be read: ${meanings.why}`;
  // Its stars may make it a strong holder.
  if (followUps.repo?.state === "failed") partly.code = `a project was found; ${followUps.repo.why}`;
  const webEntry = web?.entry?.url;
  /** The entry the web search found is also in the list, which says what it is. */
  let webEntryListed = ownPage != null && samePage(ownPage.url, webEntry);
  /** What the list says of the company on the name's .com. It is one holder, so it is named once. */
  let onComTrade = "";
  if (meanings?.state === "answered" && (meanings.page || meanings.shown.length > 0)) {
    const listUrl = meanings.page?.url ?? entry?.url ?? meanings.shown.find((m) => m.url)?.url ?? "https://en.wikipedia.org/";
    let { more } = meanings;
    for (const m of meanings.shown) {
      const exact = m.exact || isNamed(pageTitle(m.url));
      if (!exact && !m.past && m.description && onCom && sameName(m.title, onCom.name)) {
        onComTrade = m.description;
        continue;
      }
      // Another trade under a longer name matters little: it stays in the tile and is counted here.
      if (!m.tech && !exact) {
        more++;
        continue;
      }
      const url = m.url ?? listUrl;
      // One holder counts once: this page may already be named by another check.
      if (m.url && ((!entry?.near && samePage(m.url, entry?.url)) || ((ownPage?.says || ownPage?.past) && samePage(m.url, ownPage.url)))) continue;
      const trade = m.description || (/\(.+\)$/.test(m.title) ? "" : "trade not stated");
      const text = `${m.title}${trade && `${trade.startsWith("(") ? " " : ", "}${trade}`}`;
      webEntryListed ||= (m.url !== null && samePage(m.url, webEntry)) || m.title === pageTitle(webEntry ?? null);
      // Software known well enough for the encyclopedia, with exactly this name. Where the bare name is another subject
      // and there is no list, the one entry titled "Name (company)" is the holder in any trade.
      const only = !meanings.page && !meanings.partly;
      const holds = exact && !m.past && !m.unclear && !isGame(m);
      // "(web browser)" behind the name says it as well as a description does.
      const listed: Holds = { rung: "listed", kind: m.loose ? null : kindRead(m.description || (/ \(([^()]+)\)$/.exec(m.title)?.[1] ?? ""), answer.name, "phrase"), says: m.description || m.title };
      if ((m.tech || only) && holds) add("strong", "encyclopedia", text, url, { holds: listed });
      // One firm and one domain can speak for one holder only, so not when a strong one is named already.
      else if (holds && !m.loose && together && !found.some((r) => r.check === "encyclopedia" && r.level === "strong")) {
        add("strong", "encyclopedia", `${text}. ${together.text}`, url, { aside: together.aside, holds: listed });
      }
      else if (m.past && exact) addUse("encyclopedia", `Listed as former or dated: ${text}`, url, m.title);
      else if (m.unclear && exact) addUse("encyclopedia", unclearSaid(m.title, m.description), url, m.title);
      else if (m.past) add("note", "encyclopedia", `Listed as former or dated: ${text}`, url, { tileOnly: true });
      else if (exact) add("clash", "encyclopedia", text, url);
      // "Name Cloud" is not the name.
      else add("note", "encyclopedia", text, url, { word: LONGER_NAME, tileOnly: true });
    }
    if (more > 0) add("note", "encyclopedia", `The encyclopedia lists ${more} more ${more === 1 ? "holder whose name begins" : "holders whose names begin"} with this one`, listUrl, { holder: false, tileOnly: true });
  }
  if (meanings?.state === "answered" && meanings.cut) {
    partly.encyclopedia = `its list "${meanings.page!.title}" arrived only in part, so other entries with this name may be missing`;
  // Beside a strong holder too: another one would still change how this name stands against others.
  } else if (meanings?.state === "answered" && meanings.partly) {
    partly.encyclopedia = "it was searched, not looked up, so other entries with this name may be missing";
  }
  if (followUps.sameKind?.state === "failed") {
    partly.encyclopedia = [...(partly.encyclopedia ? [partly.encyclopedia] : []), `the page "${followUps.sameKind.title}" could not be read: ${followUps.sameKind.why}`].join("; ");
  }

  if (companies.length > 0) {
    // What the encyclopedia says of a holder with exactly this name. When that is another trade, no page makes the firm a software firm.
    const said = [entry?.exact && !entry.near && !entry.past && !entry.unclear && entry.kind !== "word" && entry.kind !== "common" ? entry.description : "", ownPage?.past ? "" : (ownPage?.description ?? ""),
      ...(meanings?.state === "answered" ? meanings.shown.filter((m) => m.exact && !m.past && !m.unclear && !m.loose && !isGame(m)).map((m) => m.description || (/ \(([^()]+)\)$/.exec(m.title)?.[1] ?? "")) : [])];
    const isOther = (all: string[]) => { const trades = all.map(tradeIn); return trades.includes("other") && !trades.includes("software"); };
    /** A page of a firm's own website that says that the thing is software: by a title that plainly says so, or else by one that speaks of an app or an interface, or by its address. */
    const helpful = (c: (typeof companies)[number]) => {
      const own = c.domain ? (web?.mentions.filter((m) => isOnPlace(new URL(m.url).hostname, c.domain)) ?? []) : [];
      // A namesake's trade says nothing against a plain title. Only what is said of this very firm does.
      const ofIt = c !== onCom ? [] : onComTrade ? [onComTrade] : said.slice(0, 1);
      const plain = isOther(ofIt) ? undefined : own.find((m) => PLAIN_SOFTWARE.test(m.title));
      if (plain || isOther(c === onCom && onComTrade ? ofIt : said)) return plain;
      const others = own.filter((m) => !MEDICINE.test(m.title));
      return others.find((m) => APP_TITLE.test(m.title)) ?? others.find((m) => SOFTWARE_PATH.test(new URL(m.url).pathname));
    };
    // On the name's own domain, whatever its ending, with a page that says it is software.
    const inSoftware = companies.find((c) => sameName(domainLabel(c.domain), answer.name) && helpful(c));
    const named = [...new Set([onCom, inSoftware].filter((c) => c !== undefined))];
    const shown = named.length > 0 ? named : [companies[0]!];
    const others = companies.length - shown.length;
    shown.forEach((c, i) => {
      const more = i === shown.length - 1 && others > 0 ? `, and ${others} more company ${others === 1 ? "record has" : "records have"} the name` : "";
      const page = helpful(c);
      const titled = page && page.title !== untitled(new URL(page.url)) ? page.title : "";
      const trade = c === onCom && onComTrade ? `: ${onComTrade}` : "";
      const who = sameName(c.name, answer.name) ? `The company ${c.name}` : c.name;
      if (!c.domain) return add("clash", "companies", `There is a company called ${c.name}. We picked out no website of its own from the source`, "", { lead: 2, aside: noTrade });
      add(page && c === inSoftware ? "strong" : "clash", "companies", `${who} is on ${c.domain}${trade}${more}${titled ? `; a page of its own website is titled "${titled}"` : ""}`, c.url,
        { lead: c === onCom ? 1 : 2, holds: { rung: c === onCom ? "company on .com" : "company with software", kind: null }, aside: page || trade ? undefined : noTrade });
    });
  }

  const code = facts("code");
  const samePath = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const detailsOf = (path: string) => (followUps.repo?.state === "answered" && samePath(followUps.repo.path, path) ? followUps.repo : code?.repos.find((r) => samePath(r.path, path))?.details);
  /** Projects made for the name, by their own description. They hold nothing. */
  const isMadeFor = ({ path }: { path: string }) => madeFor(detailsOf(path)?.about, path, answer.name);
  /** Projects that the web search found, the one whose details we can ask for first. */
  const onWeb = (web?.mentions ?? []).flatMap((m) => projectAt(new URL(m.url), answer.name) ?? []).sort((a, b) => Number(b.host === CODE_PLACE) - Number(a.host === CODE_PLACE));
  const listed = code?.repos.filter((r) => r.sameRepoName) ?? [];
  const own = listed.find((r) => !isMadeFor(r)) ?? code?.repos.find((r) => !r.sameRepoName);
  const repo = own?.sameRepoName ? own : (onWeb.find((p) => !isMadeFor(p)) ?? own);
  const helpers = [...listed, ...onWeb.filter((p) => !listed.some((r) => samePath(r.path, p.path)))].filter(isMadeFor);
  if (repo) {
    const byWeb = repo !== own;
    const details = detailsOf(repo.path);
    const found = byWeb ? ", found by the web check" : "";
    const who = projectName(repo.path);
    const nameless = who !== repo.path; // the account is left out of a saved run
    if (!byWeb && !own!.sameRepoName) {
      const [owner, project] = repo.path.split("/");
      addUse("code", `The GitHub account ${owner} has this name; its project ${project} has another`, `https://github.com/${owner}`, `${owner} on GitHub`);
    } else if (!details) {
      const where = "host" in repo && repo.host !== CODE_PLACE ? ` on ${repo.host}` : "";
      add("clash", "code", nameless ? `${who} exists${found}` : `${who}${where} is a code project with this name${found}`, repo.url);
    } else {
      const text = `${nameless ? who : `${who}, a code project with this name,`} is ${details.life}, with ${starsSaid(details.stars)}, last changed ${details.pushedAt.slice(0, 10)}${found}`;
      const strong = details.stars >= STRONG_STARS && details.life === "alive";
      if (details.life === "abandoned") addUse("code", text, repo.url, repo.path);
      else if (details.stars < STARS_FOR_CLASH) addUse("code", `${text}; too few stars to count against the name`, repo.url, repo.path);
      else add(strong ? "strong" : "clash", "code", text, repo.url, strong ? { holds: { rung: "living project", kind: kindRead(details.about ?? "", answer.name, "free"), says: details.about ?? "" } } : {});
    }
  }
  if (helpers.length > 0) {
    const [first, ...more] = helpers;
    const known = entry?.exact && entry.kind !== "word" && entry.kind !== "common" ? entry.title
      : meanings?.state === "answered" ? meanings.shown.find((m) => m.exact && !m.past && !m.unclear)?.title : undefined;
    const holder = onCom?.domain ?? (known ? `${known} in the encyclopedia` : "");
    addUse("code", `${projectName(first!.path)} is made for ${answer.name}, by its own description: “${detailsOf(first!.path)!.about}”${more.length > 0 ? `, and so ${more.length === 1 ? "is 1 more project" : `are ${more.length} more projects`}` : ""}. It points at the holder${holder ? `, ${holder}` : ", who is somebody else"}`,
      first!.url, first!.path, { word: NOT_A_HOLDER });
  } else if (!repo && code?.account) {
    addUse("code", `The GitHub account ${code.account.title} has this name`, code.account.url, `${code.account.title} on GitHub`);
  }

  if (web?.entry && !webEntryListed) {
    const title = pageTitle(web.entry.url);
    const known = TECH_TITLE.test(title);
    const copy = !/(^|\.)wikipedia\.org$/.test(new URL(web.entry.url).hostname);
    // "Name (company)" does not say its trade, but with that company on the name's own .com it is one clear holder.
    add(known || onCom ? "strong" : "clash", "web", `The web search found ${copy ? `an encyclopedia page titled "${title}"` : `the encyclopedia entry ${web.entry.title}`}`, web.entry.url, { aside: known ? undefined : "We picked out no trade from the title of the entry." });
  }
  if (web?.site) {
    // One holder counts once: this domain may already be a clash above.
    const site = web.site.title;
    const counted = companies.some((c) => c.domain === site) || domains?.some((d) => d.domain === site && d.domain.endsWith(".com") && d.state === "held");
    add(counted ? "note" : "clash", "web", `The website ${site} has this name`, web.site.url);
  }
  const siteHost = web?.site && new URL(web.site.url).hostname;
  /** A website named after the product, such as its help pages, belongs to a holder counted above. */
  const namedSite = (host: string) => host === siteHost || sameName(domainLabel(host), answer.name) || spellingsOf(answer.name).includes(domainLabel(host));
  // When none was counted, a page at such an address speaks for itself.
  const isCounted = Boolean(web?.site) || onOwnName || onCom !== undefined;
  const elsewhere = (web?.mentions ?? []).filter((m) => !(isCounted && namedSite(new URL(m.url).hostname)) && m.url !== web?.entry?.url && !samePage(m.url, entry?.url)
    && ![repo, ...helpers].some((r) => r && projectAt(new URL(m.url), answer.name)?.url.toLowerCase() === r.url.toLowerCase()));
  // Each website once. Pages alone may be about several holders; the company on the name's .com makes them one.
  const lists = new Map((web?.mentions ?? []).flatMap((m) => {
    const url = new URL(m.url);
    const as = isOnPlace(url.hostname, onCom?.domain ?? "") ? null : listedAs(url, answer.name);
    return as ? [[url.hostname, { ...m, as }] as const] : [];
  }));
  const [firstList] = lists.values();
  if (firstList && onCom && lists.size >= DIRECTORIES_FOR_STRONG && [...lists.values()].some((l) => l.as === "product")) {
    add("strong", "web", `${lists.size} websites list a product or company with this name, for example "${firstList.title}"`, firstList.url);
  }
  const unsigned = "We did not look for who runs these pages.";
  // Pages about a common word say little about who holds it.
  // When the encyclopedia did not answer, the name may be such a word.
  const everyday = checks.encyclopedia.state === "failed" || entry?.kind === "word" || entry?.kind === "common";
  // A page of somebody else about a known holder is no other holder, and "What is Name?" or "Name Help" is not the name.
  const holderKnown = onOwnName || web?.site || web?.entry || (entry?.exact && (entry.kind === "organisation" || entry.kind === "made")) || found.some((r) => r.level === "strong");
  const oncePerSite = (all: Link[]) => [...new Map([...all].reverse().map((m) => [wholeSite(new URL(m.url).hostname), m])).values()].reverse();
  const titled = oncePerSite(elsewhere.filter((m) => titleIs(m.title, answer.name)));
  const naming = oncePerSite(elsewhere);
  if (!holderKnown && !everyday && titled.length > 0 && titled.length < WEBSITES_FOR_CLASH) {
    for (const m of titled) addUse("web", `The page "${m.title}" has this name`, m.url, m.title, { aside: unsigned });
  } else if (!holderKnown && titled.length >= WEBSITES_FOR_CLASH) {
    add(everyday ? "note" : "clash", "web", `${titled.length} websites have a page with exactly this name, for example "${titled[0]!.title}"`, titled[0]!.url, { holder: !everyday, aside: unsigned });
  } else if (naming.length > 0) {
    const text = `${naming.length} ${naming.length === 1 ? "website writes" : "websites write"} about the name, for example "${naming[0]!.title}"`;
    // While no holder is known, somebody they write about may be one, so the name is not one to take unseen.
    if (!holderKnown && !everyday) addUse("web", text, naming[0]!.url, naming[0]!.title, { aside: unsigned });
    else add("note", "web", text, naming[0]!.url, { tileOnly: true });
  }

  const offers = offersIn(answer);
  const refused = (allOfWeb?.mentions ?? []).filter((m) => m.refused);
  // What a new question found where a check had no answer. The check still counts as missing.
  for (const id of CHECK_IDS) {
    const again = followUps.again?.[id];
    if (again?.state !== "answered" || !again.page) continue;
    const { title, url, offer } = again.page;
    if (again.page.refused) {
      refused.push(again.page);
      continue;
    }
    if (offer) continue;
    const host = wholeSite(new URL(url).hostname);
    if (id === "domains") {
      taken.push(host);
      add("clash", "domains", `${host} has a website`, url, { word: DOMAIN });
    } else if (!found.some((r) => samePage(r.source, url))) addUse(id, `The page "${title}" has this name`, url, title, { aside: unsigned });
  }

  // A page that the question about the kind has found, read again like a page on a website. It only ever adds: a holder that is strong
  // without it stays first, and what the checks have said stays among the reasons.
  const strongBefore = found.some((r) => r.level === "strong");
  for (const page of followUps.kindAsked?.state === "answered" ? followUps.kindAsked.pages : []) {
    if (page.state === "counts") add("strong", "places", `${hostOf(page.url)} has a page titled ${answer.name} that says it is ${oneKind(followUps.kindAsked!.kind)}`, page.url, { lead: strongBefore ? 3 : -1 });
  }

  /** Each address once, the .com first. */
  const isCom = ({ offer }: Found) => (offer!.own ?? offer!.named ?? "").endsWith(".com");
  const offersSaid = new Map(offers.sort((a, b) => Number(isCom(b)) - Number(isCom(a))).map((m) => [offerSaid(m.offer!, hostOf(m.url)), m.url] as const));
  const offered = offeredIn(answer);
  for (const [text, url] of offersSaid) add("note", "web", text, url, { holder: false });
  /** Pages at the name's own address that the search was not shown either. Where another page was seen, also the one that we opened at the .com, the site is known. */
  const notShown = new Map(refused.map((m) => ({ ...m, host: new URL(m.url).hostname.replace(/^www\./, "") })).filter(({ host }) => !hasSite(host) && !hasSite(wholeSite(host)) && !taken.includes(host) && !(wasShown(followUps.com) && host === followUps.com.domain)).reverse().map((m) => [m.host, m]));
  for (const { host, url, title, refused: why } of [...notShown.values()].reverse()) add("note", "web", why === MAY_OFFER ? `${host} opens a page titled “${quotable(title)}”, and ${why}` : `A page was found on ${host}, but it was not confirmed, because ${why}`, url, { holder: false });

  // A page at an address of the name of which nothing else is told, such as a part of it or an ending that the registrar is not asked for.
  const seenAt = ownHostSeen(answer);
  if (seenAt && !web?.site && !onOwnName && notShown.size === 0 && !found.some((r) => URL.parse(r.source)?.hostname.replace(/^www\./, "") === seenAt)) add("note", "web", `A page was seen on ${seenAt}, an address of this name`, `https://${seenAt}/`, { holder: false });

  // The registrar failed, and the registry tells of the .com. Whatever else was found at that address says more. The check still counts as
  // missing, as nothing is known of the other endings.
  const registered = followUps.registry?.state === "answered" && !followUps.registry.none ? followUps.registry : null;
  const isRegistered = registered !== null && !domains;
  if (isRegistered && !found.some((r) => r.text.includes(registered.domain))) add("clash", "domains", `${registered.domain} is registered, says the .com registry`, registered.url, { word: DOMAIN });

  // The company on the name's own .com is never put below another holder. The verdict is "Avoid" already. For a name typed
  // alone the same goes for the encyclopedia's own article about something that is still there.
  if (found.some((r) => r.level === "strong")) {
    for (const r of found) {
      if (r.lead === 1 || (alone && r.holds?.rung === "article")) Object.assign(r, { level: "strong", word: WORDS.strong, raised: r.level !== "strong" });
      // Beside a strong holder neither a remark nor somebody's small project helps to decide.
      else if (strongBefore && (r.level === "note" || (r.level === "clash" && r.check === "code"))) r.tileOnly = true;
    }
  }
  // The strongest first; among equals who holds the name, then domains, then remarks. The visitor's own places lead their level.
  // Only a page on a website found for the kind stands before the rungs. Of what is no strong holder, the article alone moves up.
  const rungOf = ({ lead, holds, level }: (typeof found)[number]) => (lead < 0 ? -1 : level === "strong" ? RUNGS.indexOf(holds?.rung ?? "found by search") : holds && holds === article ? 0 : 1);
  const sorted = [...found].sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || (alone ? rungOf(a) - rungOf(b) : 0) || (a.level === "strong" ? a.lead - b.lead : 0) || a.place - b.place);
  const plain = ({ place: _place, lead: _lead, tileOnly: _tileOnly, raised: _raised, holds: _holds, who: _who, ...reason }: (typeof found)[number]): Reason => reason;
  const reasons = sorted.filter((r) => !r.tileOnly).map(plain);
  const missing = CHECK_IDS.flatMap((id) => {
    const result = checks[id];
    const again = followUps.again?.[id];
    const then = again && `${newQuestion(again)}${again.notAsked ? ":" : ","} ${again.question}${again.notAsked ? ", because" : ":"} ${again.state === "failed" ? again.why : again.page ? `${again.service} found "${again.page.title}", which does not replace this check` : `we picked out no such page from the answer of ${again.service}, which does not prove that there is none`}`;
    const why = result.state === "failed" ? result.why : partly[id];
    return why ? [{ check: id, why, ...(then && { then }), ...(result.state === "failed" && result.notRun && { notRun: true as const }), ...(result.state === "failed" && result.resting && { resting: true as const, startsAgain: result.startsAgain ?? null }) }] : [];
  });
  const restsOn = CHECK_IDS.length - missing.length;
  const isMissing = (id: CheckId) => missing.some((m) => m.check === id);
  // More answers add holders and take none away, but for two: the list of meanings may call an entry from the web search
  // a former one, and the code search may name another project than the web search did.
  const settled = found.some((r) => r.level === "strong" && !(r.check === "web" && isMissing("encyclopedia")) && !(r.check === "code" && isMissing("code"))
    // It was raised above only because of another strong one.
    && !r.raised);
  const strong = reasons.filter((r) => r.level === "strong").length;
  const clashes = reasons.filter((r) => r.level === "clash");
  // A domain that is gone, and nobody known who uses the name, is no crowd. An entry in the encyclopedia and a website
  // of this name are findings too, even where they are only remarks. A failed check may hide a holder.
  const ownWebsite = web?.site || web?.entry || web?.mentions.some((m) => sameName(domainLabel(new URL(m.url).hostname), answer.name));
  const onlyDomains = missing.every((m) => isRegistered && m.check === "domains") && clashes.length > 0 && clashes.every((r) => r.check === "domains") && !entry && companies.length === 0 && !ownWebsite;

  // Many weak holders make a name crowded. Only a strong one makes it one to avoid.
  // A failed check may hide a holder, so the best verdict needs every one of them.
  const graded = strong > 0 ? "Avoid" : onlyDomains ? FEW_USES : clashes.length > 0 ? "Crowded" : missing.length > 0 ? null : uses.length > 0 ? FEW_USES : NO_MATCH;
  const open = missing.length > 0 ? `${unconfirmed(missing)} could not be checked in full` : "";
  const answered = missing.length === 0 ? `All ${CHECK_IDS.length} checks answered.` : `${restsOn} of ${CHECK_IDS.length} checks answered in full.`;
  // The visitor's places are no part of the six, so what failed there is said beside them.
  const places = answer.places ?? [];
  const unread = places.filter((p) => p.state === "failed").map((p) => p.place);
  const unproven = places.filter((p) => p.state === "answered" && p.readBack?.state === "failed").map((p) => p.place);
  const later = foundLater(places, followUps);
  const noneOn = places.filter((p) => p.kind !== undefined && hasNoPage(p) && !later.includes(p.place)).map((p) => p.place);
  const unsought = answer.sites?.state === "failed" ? answer.sites.kind : "";
  // One of the searches that find the websites was lost: another website may have come up.
  const lostSearches = answer.sites?.state === "answered" && answer.sites.of < answer.sites.words.length ? `${answer.sites.words.length - answer.sites.of} of the ${answer.sites.words.length} searches for websites got no answer` : "";
  const gaps = [...unread, ...unproven.map((place) => `the page found on ${place}`), ...(unsought ? [`sites for “${unsought}”`] : []), ...(lostSearches ? [lostSearches] : [])];
  // Checks that asked nobody at all. This stands before everything else.
  const idle: [string, Failed][] = [
    ...CHECK_IDS.map((id): [string, CheckResult] => [SPOKEN[id], checks[id]]),
    ...places.map((p): [string, PlaceResult] => [`the search on ${p.place}`, p]),
    ...(answer.sites ? [[`the search for websites about “${answer.sites.kind}”`, answer.sites] as [string, SitesResult]] : []),
  ].flatMap(([what, r]) => (r.state === "failed" && r.notRun ? [[what, r] as [string, Failed]] : []));
  const notRun = idle.length > 0 ? `Not checked: ${spoken(idle.map(([what]) => what))}. The reason: ${idle[0]![1].why}. What ${idle.length === 1 ? "it" : "they"} would have found is not known.` : null;
  // What did not run cannot say that there is no match, and with a gap anywhere nobody can say "take it".
  const label = graded === NO_MATCH && notRun ? null : graded;
  const withKind = titledWithKind(places, answer.name, kindOfSites);
  const advice: Advice = strong > 0 ? "Avoid" : label === NO_MATCH && gaps.length === 0 && withKind.length === 0 && offersSaid.size === 0 && notShown.size === 0 && !domains?.some((d) => d.state === "unsure") && !seenAt ? "Take it" : "Look closer";
  const used = found.filter((r) => uses.some((u) => u.url === r.source));
  // That the name is a word already says more than any single page.
  const word = used.find((r) => r.check === "encyclopedia")?.text;
  const example = used[0]?.text.replace(/^The /, "the ") ?? "";
  /** Pages of exactly this name that came after the checks. No sentence denies them, and they change nothing else. */
  const { apart, hasLook, inDoubt } = besideChecks(followUps);
  /** Pages that name nobody and are not denied. The one that we opened at the .com changes nothing else, so it is no reason. */
  const doubted = [...new Set([...(inDoubt ? [inDoubt] : []), ...[...notShown.keys()].reverse()])];
  const isDoubt = doubted.every((host) => host === inDoubt || notShown.get(host)?.refused === MAY_OFFER);
  const useFound = word ?? (uses.length === 1 ? `${apart ? "" : "only "}one small use was found: ${example}` : `${uses.length} small uses were found, for example ${example}`);
  const freeComs = comsOf(domains ?? []).filter((d) => d.state === "free").map((d) => d.domain);
  /** An address is taken, so neither "no page was found" nor "can be registered" is said beside it. */
  const [offerText] = offersSaid.keys();
  // Everything that could have shown an exact page and did not answer. It stands in the same sentence as "no page".
  const unseen = gapsSaid([
    ...missing.map((m): Gap => ({ what: SPOKEN[m.check], how: m.notRun ? "unasked" : checks[m.check].state === "failed" && !(isRegistered && m.check === "domains") ? "failed" : "partly" })),
    ...places.flatMap((p): Gap[] => (p.state === "failed" ? [{ what: p.place, how: p.notRun ? "unasked" : "failed" }] : [])),
    ...(answer.sites?.state === "failed" ? [{ what: `websites for “${unsought}”`, how: answer.sites.notRun ? "unasked" as const : "failed" as const }] : []),
  ]);
  // A page that was found is never denied, whether it counts or not.
  const unconfirmedOn = places.filter((p) => p.state === "answered" && p.page && (p.exact || p.titled?.exact) && !isUnsure(p) && (!p.readBack || p.readBack.state === "failed")).map((p) => p.place);
  const unsure = unsureSaid(places, answer.name, kindOfSites);
  const but = [...(unseen ? [unseen] : []), ...(lostSearches ? [lostSearches] : []), ...unsure.map((text) => `${text[0]!.toLowerCase()}${text.slice(1).replace(/\.$/, "")}`)].join(", and ");
  const denied = withKind.length === 0 && unconfirmedOn.length === 0 && doubted.length === 0;
  const nobody = withKind.length > 0 ? withKind[0]!
    : unconfirmedOn.length > 0 ? `a page with this name was found on ${spoken(unconfirmedOn)}, but it was not confirmed`
    : offerText ? offerText.replace(/^A /, "a ")
    : doubted.length > 0 ? `a page was found on ${spoken(doubted)}, but it was not confirmed${isDoubt ? " that somebody uses the name" : ""}`
    : but || apart ? `no page with exactly this name was found${apart && `, apart from ${apart}`}${but && `, but ${but}`}`
    : "no page with exactly this name was found in the checks that answered";
  const noPage = denied && !offerText && uses.length === 0 && !onlyDomains && (label === null || label === NO_MATCH);
  const shown: Verdict["shown"] = label === "Avoid" ? "Avoid" : noPage ? NO_PAGE : "Look closer";
  // Told beside the result only when nothing at all was found. Next to a finding it would read like one.
  const without = noPage ? noneOn : [];
  const canGet = noPage && !but && freeComs.length > 0 ? `, and ${spoken(freeComs)} can be registered` : "";
  const reason = capital(
    label === "Avoid" ? reasons[0]!.text
    : label === null && open && uses.length > 0 ? `${open}. ${capital(useFound)}`
    : onlyDomains ? `${clashes[0]!.text}, ${uses.length > 0 ? `and ${useFound}` : `${denied && !but && !offerText ? "but" : "and"} ${nobody}`}`
    : label === FEW_USES ? useFound
    : label === "Crowded" ? clashes[0]!.text
    : `${nobody}${canGet}`);
  /** Said in the reason already, so not again under it. */
  const inReason = (text: string) => reason.toLowerCase().includes(text.replace(/\.$/, "").toLowerCase());
  const rest = [
    answered,
    ...(open && !inReason(open) && !noPage ? [`${capital(open)}, ${settled ? "which can only add to this" : "so this may change"}.`] : []),
    ...(without.length > 0 ? [`No page with exactly this name was found on ${spoken(without)}.`] : []),
    ...(unread.length > 0 && !inReason(unseen) ? [`${spoken(unread)} could not be checked.`] : []),
    ...unopenedSaid(places),
    ...withKind.filter((text) => !inReason(text)).map((text) => `${text}.`),
    ...unsure.filter((text) => !inReason(text)),
  ].join(" ");
  // In full it stands under the websites.
  const kept = [answered, ...(without.length > 0 ? [`Not found on ${spoken(without)}.`] : []), ...withKind.filter((text) => !inReason(text)).map((text) => `${text}.`), ...unsure.filter((text) => !inReason(text))];
  const holders = sorted.filter((r) => r.level !== "note" && r.check !== "domains");
  const isHolding = (u: Link) => found.some((r) => r.source === u.url && !r.meaning && r.word !== NOT_A_HOLDER);
  // A list of meanings holds no name. What it is, the answers say themselves; its title often does not.
  const listPages: Link[] = [...(entry?.kind === "common" ? [entry] : []), ...(meanings?.state === "answered" && meanings.page ? [meanings.page] : []), ...(asKind?.ledTo?.isList ? [asKind.ledTo] : [])];
  const listAt = (url: string) => listPages.find((l) => samePage(l.url, url));
  const holding = uses.filter(isHolding);
  /** The list that would stand among the holders, as the source of an item without a page of its own. */
  const [cited] = (holders.length > 0 ? holders.map((r) => r.source) : holding.map((u) => u.url)).flatMap((url) => listAt(url) ?? []);
  /** Beside a page about one thing of this name, or beside other holders, the list is only named when it is a source. */
  const hasArticle = [entry && !entry.near ? entry.url : "", ownPage?.url ?? "", webEntry ?? "", ...(meanings?.state === "answered" ? meanings.shown.map((m) => (m.exact || isNamed(pageTitle(m.url)) ? m.url ?? "" : "")) : [])].some((url) => url !== "" && !listAt(url));
  const named = holders.filter((r) => !listAt(r.source));
  const small = holding.filter((u) => !listAt(u.url));
  const isUnclear = !denied || unsure.length > 0;
  const onlyList = named.length + small.length > 0 || isUnclear ? undefined : cited ?? (hasArticle ? undefined : listPages.find((l) => isNamed(l.title)));
  /** The headline names a thing of the list already, so it is not followed by "We name no holder". */
  const isInHeadline = found.some((r) => r.check === "encyclopedia" && r.place < HOLDERS.length && listAt(r.source) && inReason(r.text));
  const lines: Lines = {
    who: whoWith(onlyList ? [`${isInHeadline ? "" : "We name no holder. "}The encyclopedia `, { text: "lists this name with several meanings", url: onlyList.url }, "."] : whoSaid(named, saved ? [] : firms, saved ? [] : endedFirms, small.map((u) => (found.some((r) => r.source === u.url && r.check === "web") && u.title !== untitled(new URL(u.url)) ? { ...u, title: `${hostOf(u.url)}, titled “${u.title}”` } : u)), isUnclear || (hasLook && !offerText) ? "Not clear yet. Open the page that was found and see for yourself." : offerText ? "We name no holder." : gaps.length + missing.length > 0 ? "Nobody with exactly this name was found in the checks that answered." : "Nobody with exactly this name was found."), followUps.com),
    ...(cited && !onlyList && { listed: [{ text: cited.title, url: cited.url }, ", a list in the encyclopedia."] }),
    lacks: [
      ...(open ? [`${capital(open)}, ${settled ? "which can only add to this" : "so this may change"}.`] : []),
      ...(unread.length > 0 ? [`${spoken(unread)} could not be checked.`] : []),
      ...(unsought ? [`Websites for “${unsought}” could not be looked for.`] : []),
      ...(lostSearches ? [`${lostSearches}.`] : []),
      ...(legal?.unread !== undefined ? ["GLEIF, the register of companies with an LEI, was not read."] : []),
      ...unopenedSaid(places), CAUTION,
    ].join(" "),
    next: advice === "Avoid" ? `Look for another name.${saved ? "" : longerSaid(followUps.variants)} If you want to keep this one, search trademarks yourself first:`
      : holders.length + uses.filter(isHolding).length > 0 || !denied || unsure.length > 0 ? "Open the sources and see how close they are to what you make. Then search trademarks yourself:"
      : gaps.length + missing.length > 0 ? "Check again later for what is missing, and search trademarks yourself:" : "Search trademarks yourself before you decide:",
    found: kept.join(" "),
  };
  const close = followUps.close?.state === "answered" ? followUps.close : null;
  const caution = close ? CAUTION_CLOSE : CAUTION;
  const left = close ? NOT_CHECKED.map((text) => (text === SIMILAR ? NOT_ALL_CLOSE : text)) : NOT_CHECKED;
  // It only adds what to look at. The advice was made without it.
  if (advice === "Take it" && close && close.names.length > 0) lines.next = `${LOOK_FIRST} ${lines.next}`;
  lines.lacks = lines.lacks.replace(CAUTION, caution);
  const look = places.flatMap((p) => (p.state === "answered" && p.page && (isUnopened(p) || isUnsure(p)) ? [p.page] : []));
  const cells = Object.fromEntries(CHECK_IDS.map((id) => [id, { ...cellOf(id, answer, sorted.map(plain), missing, taken, offered, withSite), ...answeredBy(id, answer) }])) as Verdict["cells"];
  // Remarks that name nobody have the last place, and so have projects that are only made for the name.
  const tiles = Object.fromEntries(CHECK_IDS.map((id): [CheckId, Weights] => {
    const own = sorted.filter((r) => r.check === id);
    const of = (all: typeof own) => [...new Set(all.map((r) => r.source))];
    const helping = id === "code" ? helpers.map((r) => r.url) : [];
    const holding = own.filter((r) => r.place <= HOLDERS.length && !helping.includes(r.source));
    // A remark that helps nobody to decide is only one example of several, so it is not put before the others.
    const first = of(holding.filter((r) => r.level !== "note" || !r.tileOnly));
    return [id, { first, last: [...new Set([...helping, ...of(own.filter((r) => r.place > HOLDERS.length))])].filter((url) => !holding.some((r) => r.source === url)) }];
  })) as Verdict["tiles"];
  const doubtful = domains?.some((d) => d.state === "held" && !taken.includes(d.domain) && !offered[d.domain]);
  const verdict: Verdict = {
    label, advice, shown, notRun, reason: `${reason}.`, line: noPage && (but || apart) ? `${NO_PAGE}${apart && `, apart from ${apart}`}${but && `, but ${but}`}${canGet}.` : `${shown}. ${reason}.`, rest, lines, taken: [...new Set([...taken, ...withSite])], ...(offerText && { offered }), uses, look, caution, trademarks: TRADEMARK_SEARCHES, restsOn, of: CHECK_IDS.length, reasons, missing, settled, cells, tiles,
    notChecked: [...(followUps.uk?.state === "answered" ? left.map((text) => (text === NO_LEI[1] ? (legal?.unread === undefined ? NO_LEI_ABROAD : NO_GLEIF)[1] : text)) : left), ...(doubtful ? [NOT_CONFIRMED] : [])],
  };
  const whys = unansweredWhys(answer);
  if (whys) {
    const unchecked = uncheckedSaid([answer.name], whys);
    return { verdict: { ...verdict, ...unchecked, unchecked, label: null, advice: null, shown: NOTHING_ASKED, notRun: null, rest: unchecked.reason, lines: { who: [], lacks: "", next: "", found: "" }, restsOn: null }, leading: null };
  }
  // Without these three answers a holder that stands higher may be hidden. Only over the article nobody stands.
  const isSure = sorted[0]?.holds?.rung === "article" || !(["encyclopedia", "companies", "code"] as const).some(isMissing);
  return { verdict, leading: alone && isSure ? leads(sorted) : null };
}

/** `sorted` holds the holders in the order in which they are named. Read is what the first one is, when it is strong or has an article of its own. */
function leads(sorted: { source: string; level: Reason["level"]; holds?: Holds }[]): Leading | null {
  const [first] = sorted;
  if (!first?.holds?.kind) return null;
  const { kind, rung } = first.holds;
  const known = (r: { source: string }, { kind: read, says = "" }: Holds): Known => ({ kind: read!, source: r.source, says: startOf(says, read!) });
  const others = sorted.slice(1).flatMap((r) => (r.holds ? [{ source: r.source, level: r.level, ...r.holds }] : []));
  const beside = others.filter((r) => r.level === first.level && r.rung === rung);
  // It stands as high, and nobody can tell what it is.
  if (beside.some((r) => !r.kind)) return null;
  const isOther = (r: (typeof others)[number]) => r.kind !== null && !isSameKind(r.kind, kind);
  const other = beside.find(isOther) ?? others.find(isOther);
  return { known: known(first, first.holds), ...(other && { also: known(other, other) }), ...(other && beside.includes(other) && { level: true as const }) };
}

/** Its text says only that it was one. So nothing is said of today, neither that it is gone nor that it is there. */
const unclearSaid = (title: string, description: string): string => `The encyclopedia has “${title}”${description && `: ${description}`}. Its text says what it was, and not whether it still exists`;
/** The encyclopedia has another page for the name and what is being named, so its main article is about something else. */
export function hasOwnPage({ checks, followUps }: Pick<Answer, "checks" | "followUps">): boolean {
  const { encyclopedia } = checks;
  const page = followUps.sameKind?.state === "answered" ? followUps.sameKind.page : null;
  return page?.says != null && !page.past && !page.unclear && encyclopedia.state === "answered" && !samePage(page.url, encyclopedia.facts.entry?.url);
}
const NOUN: Record<Reason["check"], string> = { encyclopedia: "encyclopedia", companies: "company", legal: "registered company", code: "code project", web: "website", places: "page", domains: "domain" };
const MOST_NAMED = 4;
/** What a source is called in one or two words: the entry, the project or the website. */
function labelOf({ check, source, who }: { check: Reason["check"]; source: string; who?: string }): string {
  if (who || !URL.canParse(source)) return who ?? source;
  const path = decodeURIComponent(new URL(source).pathname);
  return check === "encyclopedia" && path.startsWith("/wiki/") ? path.slice(6).replaceAll("_", " ") : check === "code" && /^\/[^/]+\/[^/]+$/.test(path) ? path.slice(1) : hostOf(source);
}
/** A registered company that the headline counts. `where` and `id` tell it from another one that is called alike. */
interface Firm { name: string; url: string; where: string; id: string }
/** "Cascadia Limited" and "CASCADIA LTD." are one company: the registers write its ending each in their own way. */
const firmOf = (name: string): string => companyWords(name).join(" ").toLowerCase().replace(/ limited$/, " ltd");
/** A holder in the line, with what stands in brackets behind it. */
interface Named { text: string; url: string; what: string[] }
/** Each holder once, however many checks found it, with what it is. In full it stands in the list below and in the cards. */
function whoSaid(holders: { check: Reason["check"]; source: string; who?: string }[], firms: Firm[], ended: Firm[], uses: Link[], nobody: string): Piece[] {
  if (holders.length === 0) return uses.length === 0 ? [nobody] : ["Only small uses: ", ...nameAll(uses.map((u) => ({ text: u.title, url: u.url, what: [] })), ended, [], "companies with this name, no longer active")];
  const all = [...Map.groupBy(holders, labelOf)].map(([text, of]): Named => ({ text, url: of[0]!.source, what: [...new Set(of.map((r) => NOUN[r.check]))] }));
  // Found by its company check too, a registered company is in one of these already.
  const isFirm = new Set(holders.filter((r) => r.check === "legal").map(labelOf));
  return nameAll(all, firms, [...isFirm], "registered companies with this name");
}
/**
 * The first few holders by name, and the number of the others. All of `firms` stand where the first of them stood, by name or in
 * the number behind them, so that they come to the number in the headline. Of two that are called alike each has its country.
 */
function nameAll(all: Named[], firms: Firm[], called: string[], rest: string): Piece[] {
  const isFirm = (n: Named) => firms.length > 0 && (called.includes(n.text) || firms.some((f) => f.url === n.url));
  const at = all.findIndex(isFirm);
  const others = all.filter((n) => !isFirm(n));
  const before = all.slice(0, MOST_NAMED).filter((n) => !isFirm(n));
  const room = Math.max(1, MOST_NAMED - before.length);
  // A number that stands for one company only is longer than its name.
  const shown = firms.slice(0, firms.length - room === 1 ? firms.length : room).map((f): Named => {
    const alike = firms.filter((o) => firmOf(o.name) === firmOf(f.name));
    const beside = alike.length === 1 ? [] : [f.where, ...(alike.filter((o) => o.where === f.where).length > 1 ? [f.id] : [])].filter(Boolean);
    const what = all.find((n) => called.includes(n.text) && n.text === f.name)?.what ?? (called.length > 0 ? [NOUN.legal] : []);
    return { text: f.name, url: f.url, what: [...what, ...beside] };
  });
  const say = (list: Named[]) => list.map(({ text, url, what }): Piece[] => [{ text, url }, ...(what.length > 0 ? [` (${what.join(", ")})`] : [])]);
  const [first, second] = [before.filter((n) => all.indexOf(n) < at), before.filter((n) => all.indexOf(n) > at)];
  const company = say(shown);
  if (firms.length > shown.length) company.at(-1)!.push(` and ${firms.length - shown.length} more ${rest}`);
  const left = others.length - before.length;
  return [...[...say(first), ...company, ...say(second)].flatMap((pieces, i): Piece[] => [...(i > 0 ? [", "] : []), ...pieces]),
    ...(left > 0 ? [` and ${left} more${firms.length > 0 ? " of other kinds" : ""}`] : []), "."];
}
/** One for each spelling of the name; most names have one. */
const comsOf = (domains: DomainFact[]): DomainFact[] => domains.filter((d) => d.domain.endsWith(".com"));
/** "a.com cannot be registered and has a website; b.com and c.com cannot be registered". */
function heldText(held: DomainFact[], taken: string[]): string {
  const sure = held.filter((d) => taken.includes(d.domain)).map((d) => d.domain);
  const others = held.filter((d) => !taken.includes(d.domain)).map((d) => d.domain);
  return [...(sure.length > 0 ? [`${spoken(sure)} cannot be registered and ${sure.length === 1 ? "has a website" : "have websites"}`] : []), ...(others.length > 0 ? [`${spoken(others)} cannot be registered`] : [])].join("; ");
}
const COUNTRIES = new Intl.DisplayNames("en", { type: "region", fallback: "code" });
/** "SE" is Sweden. Anything that is no such code stays as it is. */
const countryName = (code: string): string => (/^[A-Z]{2}$/.test(code) ? (COUNTRIES.of(code) ?? code) : code);
/** A sentence begins with a capital, but an address, a project's path or a company's own spelling stays as it is. */
const capital = (text: string): string => (/^(?:no|only|a|an|the|companies|domains|registered|code|web|websites)\b(?![./])/.test(text) ? text[0]!.toUpperCase() + text.slice(1) : text);

/** "domains, companies and web pages" */
const spoken = (all: string[]): string => all.join(", ").replace(/, ([^,]*)$/, " and $1");
export const unconfirmed = (missing: Verdict["missing"]): string => spoken(missing.map((m) => SPOKEN[m.check]));
/** "companies and web pages were not checked, and domains could not be checked" */
export function gapsSaid(all: Gap[], forWhom = ""): string {
  return (["unasked", "failed", "partly"] as const).flatMap((how) => {
    const some = all.filter((g) => g.how === how).map((g) => g.what);
    if (some.length === 0) return [];
    const were = some.length === 1 && some[0]!.startsWith("the ") ? "was" : "were";
    return [`${spoken(some)} ${how === "unasked" ? `${were} not checked` : how === "failed" ? "could not be checked" : "could not be checked in full"}${forWhom}`];
  }).join(", and ");
}

/** Read from the record of the run, never assumed. */
function answeredBy(id: CheckId, { checks, ran }: Answer): Pick<Cell, "service" | "insteadOf"> {
  if (checks[id].state === "failed") return {};
  const call = ran.find((r) => r.step === "call" && r.part === id && r.outcome === "ok");
  const before = call?.step === "call" ? (call.switchedFrom ?? call.leftAlone?.service) : undefined;
  return { service: checks[id].service, ...(before && { insteadOf: before }) };
}

/** The strongest thing found in one check. A failure is always in the text. */
function cellOf(id: CheckId, { checks, followUps }: Answer, reasons: Reason[], missing: Verdict["missing"], taken: string[], offered: Record<string, string>, withSite: string[]): Cell {
  const own = reasons.filter((r) => r.check === id).sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level));
  const [top] = own;
  const failed = missing.find((m) => m.check === id)?.why;
  const unknown = (text: string, source: string | null = null): Cell => ({ state: "unknown", word: id === "companies" && checks.companies.state === "answered" ? "Checked in part" : "Could not check", text, source });
  if (failed && (!top || top.level === "note")) return unknown(id === "domains" && withSite.length > 0 ? `${spoken(withSite)} ${withSite.length === 1 ? "has" : "have"} a website; ${failed}` : failed);
  if (id === "domains" && checks.domains.state === "answered") {
    const { domains } = checks.domains.facts;
    const coms = comsOf(domains);
    if (top?.level === "clash") return { state: "clash", word: top.word === DOMAIN ? CANNOT : top.word, text: heldText(domains.filter((d) => d.state === "held"), taken), source: top.source };
    const silent = coms.find((d) => d.state === "unknown");
    if (silent || coms.length === 0) return unknown("the registrar's answer about .com says nothing", silent?.url ?? null);
    const unsure = coms.find((d) => d.state === "unsure" && !offered[d.domain]);
    if (unsure) return { state: "note", word: WORDS.note, text: `${unsure.domain} is ${UNSURE}`, source: unsure.url };
    const isOffered = coms.find((d) => offered[d.domain]);
    if (isOffered) return { state: "note", word: WORDS.note, text: offered[isOffered.domain] === NOT_SAID_WHICH ? NOT_SAID_WHICH : `${isOffered.domain} is ${offered[isOffered.domain]}`, source: reasons.find((r) => r.check === "web")?.source ?? null };
    return { state: "free", word: "Can be registered", text: `${spoken(coms.map((d) => d.domain))} can be registered`, source: coms[0]!.url };
  }
  if (!top) return { state: "none", word: id === "web" && besideChecks(followUps).apart || besideChecks(followUps).inDoubt ? "No holder found here" : "No holder found", text: "", source: null };
  const more = own.filter((r) => r.level !== "note").length - 1;
  const text = `${top.text}${more > 0 ? `, and this check found ${more} more ${more === 1 ? "use" : "uses"}` : ""}${failed ? `; ${failed}` : ""}`;
  return { state: top.level, word: top.source === (followUps.registry?.state === "answered" && followUps.registry.url) ? "Registered" : top.word, text, source: top.source };
}
