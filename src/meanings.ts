/**
 * Reads an encyclopedia page that lists the meanings of a name, and keeps those that
 * are a company, software, product, service or brand. The page is written by
 * strangers: only its text is used, and links only when they stay in the encyclopedia.
 *
 * What an item is, is read from the noun it calls itself: "a hard disk manufacturer"
 * is a manufacturer, "a software paradigm" is a paradigm and holds no name.
 */
import { type DefaultTreeAdapterMap, parse } from "parse5";
import { fold, sameLegalName, withoutHidden } from "./names.ts";

type Node = DefaultTreeAdapterMap["node"];
type Element = DefaultTreeAdapterMap["element"];

export interface Meaning {
  title: string;
  description: string;
  /** Null when the item has no link of its own to an encyclopedia page. */
  url: string | null;
  /** Software, internet or technology. */
  tech: boolean;
  /** Its title is the name itself, not a longer one such as "Name Motors". */
  exact: boolean;
  /** The text says it is former or gives it a date. False does not mean it is active. */
  past: boolean;
  /** Only a heading such as "Business" suggests a holder; the item itself does not say what it is. */
  loose?: true;
}

const WIKI = "https://en.wikipedia.org/wiki/";
const MOST_TEXT = 160;

const words = (list: string) => list.trim().split(/\s*\n\s*|\s*,\s*/).join("|");
const endsWith = (list: string) => new RegExp(`(?:^|[\\s/-])(?:${words(list)})$`, "i");

/** Always software or technology. */
const TECH_KIND = endsWith(`
  software, apps?, applications?, websites?, web ?sites?, web portal, browsers?, search engines?, operating systems?,
  (?:programming|scripting|query|markup|modell?ing) languages?, databases?, (?:video|computer|mobile|browser|arcade|online) ?games?,
  social network, social media, (?:web|online|internet|cloud|streaming|messaging|email|hosting) (?:service|platform)s?, instant messengers?,
  chatbots?, compilers?, (?:text|code|image|video|audio) editors?, plug-?ins?, microprocessors?, smartphones?, computers?, supercomputers?,
  laptops?, chipsets?, semiconductors?, microarchitectures?, video game consoles?, computing platforms?, web frameworks?, software librar(?:y|ies),
  e-?readers?, smart ?watch(?:es)?, smart speakers?`);

/** A company, product, service or brand of any trade. */
const HOLDER_KIND = endsWith(`
  compan(?:y|ies), corporations?, firms?, business(?:es)?, enterprises?, start-?ups?, conglomerates?, manufacturers?, makers?, vendors?,
  suppliers?, providers?, publishers?, developers?, retailers?, discounters?, distributors?, wholesalers?, insurers?, subsidiar(?:y|ies),
  (?:store|shop|retail|hotel|restaurant|supermarket|pharmacy|grocery|food|cinema|clothing) chains?, (?:department|online|book|web) stores?,
  supermarkets?, banks?, airlines?, breweries, brewery, consultanc(?:y|ies), marketplaces?, record labels?, brands?, brand names?, trademarks?, marques?,
  products?, services?, phones?, tablets?, cameras?, printers?, cars?, automobiles?, motorcycles?, (?:animation|game|design|software) studios?,
  (?:telecommunications|network|telephone|mobile|satellite|cable) (?:operator|carrier)s?, (?:insurance|financial|commercial) organi[sz]ations?`);

/** Only a holder when something else says it is about technology: "a carpentry tool" is not. */
const MAYBE_KIND = endsWith(`
  tools?, toolkits?, systems?, frameworks?, librar(?:y|ies), platforms?, engines?, servers?, clients?, languages?, packages?, modules?,
  networks?, environments?, assistants?, kernels?, distributions?, suites?, projects?, programs?, utilit(?:y|ies), games?, processors?, chips?, consoles?`);

/** People, places and works. They end the search for a better reading. */
const NOT_KIND = endsWith(`
  characters?, superhero(?:es)?, films?, movies?, songs?, singles?, albums?, eps?, bands?, musicians?, singers?, rappers?, duo, trio, orchestra,
  (?:music|musical|rock|pop|vocal|girl|boy|folk) groups?, (?:record|film|music|television|tv) producers?, novels?, books?, poems?, plays?, operas?, comics?,
  magazines?, newspapers?, journals?, episodes?, series, telenovela, soundtracks?, people, persons?, surnames?, given names?, names?, actors?, actress(?:es)?,
  writers?, politicians?, footballers?, players?, artists?, wrestlers?, towns?, villages?, cit(?:y|ies), count(?:y|ies), communit(?:y|ies), localit(?:y|ies),
  suburbs?, rivers?, lakes?, mountains?, islands?, stations?, ships?, schools?, teams?, clubs?, gods?, goddess(?:es)?, deit(?:y|ies), planets?, moons?, asteroids?,
  (?:radio|tv|television|game|talk|stage) (?:shows?|programs?|programmes?), shows?, theatres?, theaters?, venues?, museums?, shopping (?:centre|center|mall)s?,
  (?:court|law|legal) cases?, lawsuits?, decisions?, entit(?:y|ies), (?<!(?:insurance|financial|commercial) )organi[sz]ations?, think tanks?, charit(?:y|ies),
  foundations?, associations?, universit(?:y|ies), political part(?:y|ies), paradigms?, concepts?, techniques?, methods?`);

export const TECH_WORDS =
  /\b(?:software|comput(?:er|ing)|internet|online|web(?:-based)?|digital|apps?|mobile|smartphone|cloud|databases?|data|programming|open[- ]source|(?:information )?technolog(?:y|ies)|tech|semiconductors?|microprocessors?|(?:hard|solid-state) (?:disk|drive)|electronics?|telecom(?:munications?)?|e-?commerce|messaging|texting|messenger|video games?|search engine|operating system|browser|networking|cyber\w*|artificial intelligence|machine learning|robotics?|fintech|streaming|hosting|e-?mail|javascript|developer tools?|blockchain|cryptocurrency|hardware|virtual (?:reality|machine)|graphical)\b/i;
const TECH_HEADING = /\b(?:comput|software|internet|web|electronics|information technology|video games?|programming)/i;
const HOLDER_HEADING = /\b(?:compan(?:y|ies)|business(?:es)?|brands?|enterprises?|corporations?|commerc(?:e|ial)|products?)\b/i;
/** What stands under "Business" or "Commerce" may also be an idea. Under these it is a holder. */
const SURE_HEADING = /\b(?:compan(?:y|ies)|brands?|enterprises?|corporations?|products?)\b/i;
/** A firm's own name says what it is: "… Corporation". */
const COMPANY_NAME = endsWith("company, corporation, corp\\.?, inc\\.?, incorporated, ltd\\.?, limited, llc, gmbh, plc, industries, technologies, software, electronics, motors, airlines, bank");
const TECH_NAME = endsWith("technologies, software, electronics");
/** Often listed under one heading with firms. */
const SCHOOL = /\b(?:schools?|colleges?|academ(?:y|ies)|universit(?:y|ies)|institut(?:e|ion)|cent(?:er|re)|prison|hospital)\b/i;
const INVENTED = /\bfictional\b|\bin the (?:[\w'-]+ ){0,3}(?:video games?|comics?|novels?|films?|anime|manga|television|tv)\b/i;
const LEGAL_ENDING =/^(?:inc|ltd|llc|corp|co|gmbh|plc|limited|incorporated|l\.?l\.?c|s\.?a|ag)\.?$/i;

/** "a line of phones" is about phones. */
const LIGHT = /\b(?:line|family|series|range|suite|brand|version|collection|make|set) of (.+)$/i;
const ENDS_PHRASE =
  /[;:]\s|(?<=\p{Ll}{2})\.\s|\s(?:set up|first|now|originally|currently|initially|previously|primarily|mainly|mostly|active|responsible|specialized|specialised|co-founded|of|for|in|on|at|by|from|with|within|that|which|who|whose|where|to|under|and formerly|used|based|developed|made|owned|released|created|published|built|designed|written|produced|manufactured|headquartered|founded|established|launched|located|operated|operating|specializing|specialising|providing|offering|formerly|known|headed|acquired)\s/iu;

const START = "since|founded|established|formed|started|launched|created|set up|introduced|released|incorporated|founded and based";
const YEAR = "(?:1[5-9]|20)\\d\\ds?";
/** A date of birth is not a date of death. */
const BEGINNINGS = new RegExp(`\\b(?:${START})\\b[^,;()]{0,40}?\\b${YEAR}|\\b${YEAR}\\s*(?:to|until|-|–|—)\\s*(?:the )?(?:present|today|now)\\b`, "gi");
const ANY_YEAR = new RegExp(`\\b${YEAR}\\b`);
const GONE =
  /(?<!\b(?:by|of|for|two|three|several|with) )\bformer\b|\bhistorical (?!\w+ (?:video )?game)|\b(?:defunct|discontinued|dissolved|bankrupt|obsolete|merged|ceased|no longer|shut ?down|closed (?:down|in)|(?:later|since|was) renamed|now (?:called|known as|named|part of))\b/i;

function isPast(text: string): boolean {
  return GONE.test(text) || ANY_YEAR.test(text.replace(BEGINNINGS, ""));
}

type Kind = "tech" | "holder" | "maybe" | "not" | undefined;

/** Reads the noun at the end of "a former hard disk manufacturer in …". */
export function kindOf(phrase: string): Kind {
  const bare = phrase.replace(/\([^()]*\)/g, " ").replace(/\s+/g, " ").trim();
  const light = LIGHT.exec(bare.split(/[;:]/)[0]!);
  const words = (light ? light[1]! : bare).replace(/^(?:an?|the) /i, "");
  const head = `${words} `.split(ENDS_PHRASE)[0]!.replace(/["“”()]|\.$/g, "").trim();
  // A brand is a holder, whatever it is a brand of.
  if (light && /^(?:an? |the )?(?:[\w-]+ ){0,3}(?:brand|make) of /i.test(bare)) return TECH_KIND.test(head) || TECH_WORDS.test(head) ? "tech" : "holder";
  if (NOT_KIND.test(head) || /^(?:type|kind|form|style|variety|genus|species|class) of /i.test(words)) return "not";
  if (TECH_KIND.test(head)) return "tech";
  // What a firm trades in may come after the noun: "provider of … software".
  if (HOLDER_KIND.test(head)) return TECH_WORDS.test(words.split(/\s(?:that|which|who|whose|where|by|in|at|from)\s/i)[0]!) ? "tech" : "holder";
  if (MAYBE_KIND.test(head)) return TECH_WORDS.test(head) ? "tech" : "maybe";
  return undefined;
}

/** What a whole page is about. "made": it is made or run by somebody, but we do not know the noun. "word": an ordinary word, a person, a place or a work. */
export type PageKind = "organisation" | "made" | "unknown" | "word";

const isHolder = (kind: Kind) => kind === "tech" || kind === "holder";
/** True for a phrase such as "software" or "search engine", and not for "software design pattern". */
export const namesHolder = (phrase: string): boolean => isHolder(kindOf(phrase));

const PREDICATE = /\b(?:is|was|are|were) (?:an?|the) (.+)$/s;
const MADE_OR_RUN =
  /\b(?:developed|published|owned|operated|manufactured|marketed|maintained|designed|distributed|released|founded|run) (?:and \w+ )?by\b|\bheadquartered\b|\bsubsidiary of\b|\bpublicly traded\b|\b(?:released|licen[sc]ed|distributed) under\b|\b(?:launched|released) (?:in|on) (?:\w+ )?(?:19|20)\d\d\b/i;

/** What the first sentence with "is a" says after these words. */
const saidIn = (extract: string): string => (PREDICATE.exec(extract)?.[1] ?? "").split(/(?<=\p{Ll}{2})\.(?:\s|$)/u)[0]!;
/** The same, short enough to show. */
export function phraseOf(extract: string): string {
  const said = tidy(saidIn(extract));
  return said.length > MOST_TEXT ? `${said.slice(0, MOST_TEXT).replace(/\s+\S*$/, "")}…` : said;
}

/** With one of these a new sentence can begin that is not about the name, or that says when: "In 2003 …". */
const WHEN = "(?:In|On|At|By|During|Since|After|Before|From|Until|When|While|As|For|With|Around)";
/** More of a firm's name: "Inc.", "& Co. KG", "plc". A pronoun with a capital begins a new sentence. */
const LONGER_NAME = String.raw`(?:[\s,]+(?!(?:It|He|She|They|This|That|These|Those|There|Its|His|Her|Their|The|An?)\b)(?!${WHEN}\s+(?:the\s+)?\d)(?!(?<=\.\s+)${WHEN}\b)(?:[\p{Lu}\p{N}&][\p{L}\p{M}\p{N}.&'’/-]*|(?:plc|ltd|inc|llc|gmbh|a\.?s|s\.?a|s\.?r\.?o)\b\.?))*`;
/** ", also known as Other," or ", originally called Other until 1990,", and not ", known for its lamps,". */
const OTHER_NAME = String.raw`(?:,\s+(?:\p{L}+\s+){0,3}(?:(?:called|named|styled|stylized|abbreviated|spelled|titled|shortened)\b(?!\s+(?:for|by)\b)|(?:known|written|trading)\b(?!\s+(?:for|by)\b)(?:\s+[\p{L}\p{M}]+){0,4}?\s+as\b)[^,]*(?=,))*`;
const WAS_ONE = new RegExp(String.raw`^${LONGER_NAME}${OTHER_NAME}[\s,]+(?:was|were) (?:an?|the) `, "u");
/** "First to sell lamps", "the only shop to open": what happened once, and no word on whether the thing is gone. */
const ONE_EVENT = /^(?:(?:very|second|third)[- ])?(?:first|last|only|most|\p{L}+est)\b[^,;]*?\sto\s\p{Ll}/u;
/** After the noun, what only a thing has: a seat, or a time in which it was there. */
const WAS_THERE = /^(?:based|headquartered|located|founded|established|operated|operating|active|(?:that|which) (?:existed|operated|traded))\b/i;
/** The noun at the end of what something is called. */
const nounOf = (phrase: string): string => fold(`${phrase} `.split(ENDS_PHRASE)[0]!.split(/[,;:(]/)[0]!.replace(/\.\s*$/, "").trim().split(/\s+/).at(-1)!);
/**
 * The text says of the thing itself that it was one: "Name was a …". Only when "was" is the first verb after the name, with
 * nothing between them but the rest of the name, a bracket, or another name for it. "Name opened in 2003 and was a hit"
 * is no proof, nor is a sentence that begins with something else, that says "still", or that tells one event: "was a sponsor
 * in 2012", "was the first to sell lamps". What it was must be a kind of thing: one we know, one that `called` (the words in
 * the title's bracket, the description) names too, or one that had a seat.
 */
export function wasOne(extract: string, title: string, called: string[] = []): boolean {
  let text = extract.replace(/["“”„«»]/g, "").trim().replace(/^the\s+/i, "");
  for (let i = 0; i < 3; i++) text = text.replace(/\s*\([^()]*\)/g, "");
  const end = endOfName(text, title.replace(/^the\s+/i, ""));
  const start = end > 0 ? WAS_ONE.exec(text.slice(end))?.[0] : undefined;
  if (start === undefined) return false;
  const said = text.slice(end + start.length).split(/(?<=\p{Ll}{2})[.!?](?:\s|$)/u)[0]!;
  if (/\bstill\b/i.test(start + said) || ONE_EVENT.test(said)) return false;
  const noun = nounOf(said);
  return kindOf(said) !== undefined || called.some((c) => c !== "" && nounOf(c) === noun) || WAS_THERE.test(said.slice(`${said} `.split(ENDS_PHRASE)[0]!.length).trimStart());
}

/** "A lantern is …", or "marble" in lower case although a sentence can begin with "Marble". */
function isCommonNoun(name: string, extract: string): boolean {
  const word = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (new RegExp(`^(?:In [^,.]{2,60}, )?an? ${word}(?:,| \\(| (?:is|are|was|were|or)\\b)`, "i").test(extract)) return true;
  const written = extract.match(new RegExp(`(?<![\\p{L}\\p{N}./@-])${word}(?![\\p{L}\\p{N}/-]|\\.\\p{L})`, "giu")) ?? [];
  const small = (text: string) => text === text.toLowerCase();
  return written.some(small) && written.some((text) => !small(text));
}

/** The first noun we know decides, in the description and then in the first sentence. */
export function kindOfPage(name: string, description: string, extract: string): PageKind {
  if (isCommonNoun(name, extract)) return "word";
  const sentence = saidIn(extract);
  for (const phrase of [description, ...segments(sentence).slice(0, 3)]) {
    const kind = kindOf(phrase);
    if (isHolder(kind)) return "organisation";
    if (kind === "not") return "word";
  }
  return MADE_OR_RUN.test(`${description}. ${extract}`) ? "made" : "unknown";
}

/** Where the name ends when the text begins with it as whole words, or -1. */
function endOfName(text: string, name: string): number {
  const wanted = fold(name);
  for (let end = 1; end <= text.length && end <= name.length * 2 + 4; end++) {
    if (fold(text.slice(0, end)) !== wanted) continue;
    return /^(?:[\p{L}\p{M}\p{N}]|[-‐‑–/][\p{L}\p{N}])/u.test(text.slice(end)) ? -1 : end;
  }
  return -1;
}

/** Splits at commas that are not inside brackets. */
function segments(text: string): string[] {
  const parts = [""];
  let depth = 0;
  for (const char of text) {
    if (char === "(") depth++;
    if (char === ")") depth = Math.max(0, depth - 1);
    if (char === "," && depth === 0) parts.push("");
    else parts[parts.length - 1] += char;
  }
  return parts.map((p) => p.trim()).filter(Boolean);
}

/**
 * The meaning in one list item, or null when it is not a holder of the name.
 * `linked` is the text of the item's link, which often is the exact title.
 */
export function readItem(text: string, heading: string, name: string, linked = ""): Omit<Meaning, "url"> | null {
  const end = endOfName(text, name);
  if (end < 0 || INVENTED.test(text) || /\bfiction/i.test(heading) || /\svs?\.\s/.test(text)) return null;
  // The label runs to the first comma, bracket, colon or dash after the name.
  const stop = /,|\s\(|:\s|\s[-–—]\s|;/.exec(text.slice(end));
  const label = stop ? text.slice(0, end + stop.index) : text;
  let rest = text.slice(label.length).trim();
  const bracket = /^\(([^()]*)\)/.exec(rest);
  const qualifier = bracket?.[1] ?? "";
  if (/\bdisambiguation\b/i.test(qualifier)) return null;
  // "(1901–1902)" and "(also known as …)" stay in the text; "(software)" belongs to the title.
  const inTitle = bracket !== null && /\p{L}{3}/u.test(qualifier) && !/\b(?:aka|known as|previously|formerly|to present|until)\b/i.test(qualifier);
  if (inTitle) rest = rest.slice(bracket[0].length);
  let title = inTitle ? `${label} (${qualifier})` : label;
  let about = rest.replace(/^[\s,:;–—-]+/, "");

  let kind: Kind;
  let legalForm = false;
  for (const part of [...(inTitle ? segments(qualifier) : []), ...segments(about)]) {
    if (LEGAL_ENDING.test(part)) { legalForm = true; continue; }
    const found = kindOf(part);
    // A clear word wins over a vague one, and a trade over none: "(company), a messaging app".
    if (kind === undefined || (kind === "maybe" && found)) kind = found;
    else if (kind === "holder" && found === "tech") kind = "tech";
    if (kind === "not" || kind === "tech") break;
  }
  // "a type of dairy product" is a kind of thing, whatever the bracket says.
  if (kind === "not" || (kind !== "tech" && /^(?:an? )?(?:type|kind|form|variety) of /i.test(about))) return null;
  const technical = TECH_HEADING.test(heading);
  const labelHead = label.split(ENDS_PHRASE)[0]!;
  if (kind === "maybe") kind = technical || TECH_WORDS.test(qualifier) ? "tech" : undefined;
  if (kind === undefined && (legalForm || COMPANY_NAME.test(labelHead))) kind = "holder";
  let loose = false;
  if (kind === undefined && HOLDER_HEADING.test(heading) && !NOT_KIND.test(labelHead) && !SCHOOL.test(labelHead)) {
    kind = "holder";
    loose = !SURE_HEADING.test(heading);
  }
  if (kind === undefined) return null;
  const past = isPast(`${qualifier} ${about}`);

  // "Name Company of Town" is titled "Name Company"; "Name, Inc." keeps its ending.
  const longer = linked.startsWith(title) && text.startsWith(linked);
  if (longer || (title.startsWith(linked) && /^ (?:of|in|at|an?) /i.test(title.slice(linked.length)) && endOfName(linked, name) >= 0)) {
    title = linked;
    about = text.slice(linked.length).replace(/^[\s,:;–—-]+/, "");
  }
  const [first = "", ...others] = segments(about);
  if (LEGAL_ENDING.test(first)) {
    title = `${title}, ${first}`;
    about = others.join(", ");
  }
  return {
    title,
    description: about.length > MOST_TEXT ? `${about.slice(0, MOST_TEXT).replace(/\s+\S*$/, "")}…` : about,
    tech: kind === "tech" || technical || TECH_NAME.test(labelHead),
    exact: sameLegalName(title.replace(/ \([^()]*\)$/, ""), name),
    past,
    ...(loose && { loose }),
  };
}

const isElement = (node: Node): node is Element => "tagName" in node;
const childrenOf = (node: Node): Node[] => ("childNodes" in node ? node.childNodes : []);
const attribute = (node: Element, name: string) => node.attrs.find((a) => a.name === name)?.value ?? "";
const SILENT = new Set(["script", "style", "sup", "template", "noscript", "link", "meta"]);
const LISTS = new Set(["ul", "ol", "dl"]);

function textOf(node: Node, skip: Set<string> = SILENT): string {
  if (node.nodeName === "#text") return (node as DefaultTreeAdapterMap["textNode"]).value;
  if (isElement(node) && skip.has(node.tagName)) return "";
  return childrenOf(node).map((child) => textOf(child, skip)).join("");
}
const tidy = (text: string) => withoutHidden(text).replace(/\p{Cc}/gu, " ").replace(/\s+/g, " ").trim();

/** The first link of an item, if it leads to an existing page of the encyclopedia. */
function linkOf(item: Element): { url: string; text: string } | null {
  for (const child of childrenOf(item)) {
    if (!isElement(child) || LISTS.has(child.tagName)) continue;
    if (child.tagName === "a") {
      const target = /^\.\/([^?]+)$/.exec(attribute(child, "href"));
      const url = target && attribute(child, "rel").split(/\s+/).includes("mw:WikiLink") ? URL.parse(target[1]!.replace(/^\/+/, ""), WIKI) : null;
      return url?.href.startsWith(WIKI) ? { url: url.href, text: tidy(textOf(child)) } : null;
    }
    const inside = linkOf(child);
    if (inside) return inside;
  }
  return null;
}

/** The title a "moved" page points to, or null when the page is not one. */
export function movedTo(html: string): string | null {
  let title = "";
  let target: string | null = null;
  const walk = (node: Node): void => {
    if (isElement(node) && node.tagName === "title") title = textOf(node);
    if (isElement(node) && node.tagName === "a") target ??= /\/page\/(?:html\/)?([^/?]+)/.exec(attribute(node, "href"))?.[1] ?? null;
    childrenOf(node).forEach(walk);
  };
  // A real page is far longer than this notice.
  if (html.length > 2000) return null;
  walk(parse(html));
  return title === "Redirect" ? target : null;
}

const classOf = (node: Element) => attribute(node, "class").split(/\s+/);
/** The box at the foot of every page that lists meanings. */
const LIST_BOX = "dmbox-disambig";
/** The parts of an ordinary page that readOrdinaryPage needs. */
export const ENTRY_TAGS = ["h1", ".shortdescription", ".hatnote", ".mw-redirectedfrom", "#disambigbox", `section[data-mw-section-id="0"] > p`];

export interface OrdinaryPage {
  title: string;
  description: string;
  /** The first paragraph with text. */
  extract: string;
  isList: boolean;
  /** The titles of the lists of meanings that the page points to at its top. */
  lists: string[];
  /** "(Redirected from …)" */
  redirect: string;
}
/** An encyclopedia page as every reader sees it. Null when it has no title. */
export function readOrdinaryPage(html: string): OrdinaryPage | null {
  const page: OrdinaryPage = { title: "", description: "", extract: "", isList: false, lists: [], redirect: "" };
  const walk = (node: Node, inNote: boolean): void => {
    let note = inNote;
    if (isElement(node)) {
      const names = classOf(node);
      const text = () => tidy(textOf(node));
      if (node.tagName === "h1") page.title ||= text();
      else if (names.includes("shortdescription")) page.description ||= text();
      else if (names.includes("mw-redirectedfrom")) page.redirect ||= text();
      else if (names.includes(LIST_BOX)) page.isList = true;
      else if (node.tagName === "p" && !names.some((n) => n.startsWith("cdx-"))) page.extract ||= text();
      note ||= names.includes("hatnote");
      if (note && node.tagName === "a" && / \(disambiguation\)$/.test(attribute(node, "title"))) page.lists.push(attribute(node, "title"));
    }
    childrenOf(node).forEach((child) => walk(child, note));
  };
  walk(parse(html), false);
  return page.title ? page : null;
}

/** The encyclopedia's software marks its own pages. A maintenance page that comes with status 200 has no such mark. */
export function isEncyclopediaPage(html: string): boolean {
  const marked = (node: Node): boolean => (isElement(node) && attribute(node, "property").startsWith("mw:")) || childrenOf(node).some(marked);
  return marked(parse(html));
}

/** Every holder on the page, software and technology first. Null when the page is not such a list. */
export function readMeanings(html: string, name: string): Meaning[] | null {
  const { isList, meanings } = readList(html, name);
  return isList ? meanings : null;
}
/** The title and the holders in the first part of a page that was cut short. The last item may be half a line, so it is left out. */
export function readStart(html: string, name: string): { title: string; meanings: Meaning[] } {
  return readList(html.slice(0, html.lastIndexOf("<li") > html.lastIndexOf("</li>") ? html.lastIndexOf("<li") : html.length), name);
}
function readList(html: string, name: string): { title: string; isList: boolean; meanings: Meaning[] } {
  const found: Meaning[] = [];
  const headings: string[] = [];
  let isList = false;
  let title = "";
  const walk = (node: Node): void => {
    if (isElement(node)) {
      if (node.tagName === "title") title ||= tidy(textOf(node));
      if (attribute(node, "property") === "mw:PageProp/disambiguation") isList = true;
      const level = /^h([2-6])$/.exec(node.tagName)?.[1];
      if (level) {
        headings.length = Math.min(headings.length, Number(level) - 2);
        headings[Number(level) - 2] = tidy(textOf(node));
      }
      if (node.tagName === "li") {
        const text = tidy(textOf(node, new Set([...SILENT, ...LISTS])));
        const link = linkOf(node);
        const meaning = readItem(text, headings.filter(Boolean).join(", "), name, link?.text);
        const url = link && endOfName(link.text, name) >= 0 ? link.url : null;
        if (meaning && !found.some((f) => (url ? f.url === url : f.title === meaning.title))) {
          found.push({ ...meaning, url });
        }
      }
    }
    childrenOf(node).forEach(walk);
  };
  walk(parse(html));
  return { title, isList, meanings: byWeight(found) };
}
const GAME = /\bgame\)$|\bgames?\b(?! (?:developer|publisher|studio|engine|compan|platform|console|maker))/i;
/** A game is another trade than software for work, even if both are programs. */
export const isGame = ({ title, description }: Meaning): boolean => GAME.test(title) || GAME.test(description);

/** Software and technology first, then what is not former, then exact names. */
export function byWeight(meanings: Meaning[]): Meaning[] {
  const rank = (m: Meaning) => (m.tech ? 0 : 4) + (m.past ? 2 : 0) + (m.exact ? 0 : 1);
  return meanings.sort((a, b) => rank(a) - rank(b));
}
