/**
 * What we need, in words, and what we can say and read. The planner looks for routes at run
 * time. A route is chosen by the inputs it takes and the answer it describes, never by the
 * name of its service. The `known` routes are only the last resort.
 */
import { isStorePlace } from "./app-stores.ts";
import type { CheckId } from "./facts.ts";
import { LIST_FIELDS } from "./items.ts";
import { oneKind } from "./kind.ts";
import { domainLabel } from "./names.ts";

export const NEED_IDS = ["domains", "legal", "encyclopedia", "companies", "code", "web", "meanings", "repo", "places", "readback", "sites", "register"] as const;
export type NeedId = (typeof NEED_IDS)[number];

/** The things we can tell a service, and the words in which services ask for them. */
const SPELLINGS = {
  text: ["query:q", "query:query", "query:search", "query:keyword", "query:term", "body:query", "body:q"],
  sites: ["body:include_domains", "body:includeDomains"],
  count: ["query:per_page", "query:limit", "query:page_size", "query:count", "body:max_results", "body:numResults", "body:limit"],
  title: ["path:title"],
  domains: ["body:domains"],
  legalName: ["query:filter[entity.legalName]"],
  legalCount: ["query:page[size]"],
  owner: ["path:owner"],
  repo: ["path:repo"],
  url: ["body:url"],
  /** A list of addresses, for a service that loads several pages at once. */
  urls: ["body:urls"],
  /** With each address, the text of its page. */
  pageText: ["body:text"],
  formats: ["body:formats"],
  tags: ["body:includeTags"],
  /** With each result, the start of its page. */
  contents: ["body:contents"],
  /** What the results are to be, such as a company. */
  category: ["body:category"],
} satisfies Record<string, string[]>;
export type Role = keyof typeof SPELLINGS;
/** What we say, by role. */
export type Said = Partial<Record<Role, unknown>>;
/** Where a route takes each thing, for example text: "query:q". */
export type Inputs = Partial<Record<Role, string>>;

/** One way to put a question. */
export interface Way {
  /** For the small print. */
  name: string;
  needs: Role[];
  /** Said too when the route takes it. */
  uses?: Role[];
  /** The content type of the answer. */
  gives: string;
  /** Of each group, one field must be in the answer that the route describes. */
  fields: string[][];
  /** The route must belong to the website that is asked about. */
  own?: true;
  /** One page is asked for by its title, so 404 means that there is none. */
  byTitle?: true;
  /** When this way takes longer than the need allows for. */
  timeoutMs?: number;
  /** Only for when the others fail, whatever place the router gives it. Taken for a written-down route alone, as only of that do we know the categories. */
  spare?: true;
  /** The planner sets it for a route that is written down here: we know what it answers about. */
  trusted?: true;
}

export interface KnownRoute { service: string; routeId: string; paid: boolean; way: Way; inputs: Inputs }

export interface Need {
  id: NeedId;
  /**
   * The goal, sent to the router to find services. It never names a service, so the router
   * decides. Its ranking varies with the wording, so each need is asked in two ways.
   */
  words: string[];
  /** Sent to the router to find routes within each service it returned. */
  routeWords: string[];
  /** A second search whose answer serves other questions too. Both answers make one list. */
  shared?: Need;
  timeoutMs: number;
  /** Other endings of a POST address that only reads, for this need alone. */
  alsoReads?: RegExp;
  /** Free calls to one service start a little apart, because it limits all users of the router together. */
  spaced?: true;
  /** What the address of a route must speak of, where the fields we look for are common to many things. */
  about?: { what: string; words: RegExp };
  /** In the order we prefer them, for one route. */
  ways: Way[];
  /** Tried last, when the search or the routes it found fail. */
  known: KnownRoute[];
  /** Routes that this check has asked already, for its code projects. Taken only when no other fits. */
  askedBefore?: string[];
}

const JSON_TYPE = "application/json";
const LIST = { gives: JSON_TYPE, fields: LIST_FIELDS };
const WEB_SEARCH: Way = { name: "web search", needs: ["text"], uses: ["count"], ...LIST };
/** Another site's search that can be limited to one website. */
export const LIMITED: Way = { name: "web search of one website", needs: ["text", "sites"], uses: ["count"], ...LIST };
const OWN_SEARCH: Way = { name: "the site's own search", needs: ["text"], uses: ["count"], own: true, ...LIST };
const OWN_PAGE: Way = { name: "the site's own page by title", needs: ["title"], own: true, byTitle: true, gives: JSON_TYPE, fields: [LIST_FIELDS[0]!] };
const SITE_WAYS = [LIMITED, OWN_SEARCH, OWN_PAGE];

const DOMAINS: Way = { name: "domain prices", needs: ["domains"], gives: JSON_TYPE, fields: [["available"], ["price"]] };
const LEGAL: Way = { name: "register by name", needs: ["legalName"], uses: ["legalCount"], gives: "application/", fields: [] };
const PAGE: Way = { name: "page by title", needs: ["title"], gives: JSON_TYPE, fields: [["extract"]], byTitle: true };
const PAGE_HTML: Way = { name: "whole page by title", needs: ["title"], gives: "text/html", fields: [], byTitle: true };
const COMPANIES: Way = { name: "companies by name", needs: ["text"], gives: JSON_TYPE, fields: [["name"], ["domain"]] };
/**
 * The spare: a web search for companies. It searches by meaning and missed a company that the first service has
 * (Everdell, recorded on 31 December 2026), so it never comes first. It took 2.3 to 4.3 s.
 */
const COMPANY_SEARCH: Way = { name: "web search for companies by meaning", needs: ["text", "category"], uses: ["count"], ...LIST, timeoutMs: 8000, spare: true };
const REPO: Way = { name: "one repository", needs: ["owner", "repo"], gives: JSON_TYPE, fields: [["stargazers_count"], ["pushed_at"]], byTitle: true };
const LOAD: Way = { name: "load a page", needs: ["url"], uses: ["formats", "tags"], gives: JSON_TYPE, fields: [["statusCode"]] };

/** The second way to the encyclopedia: a web search limited to it, which gives the start of each page. One call gives the entry and the others with this name. */
const SEARCHED_ENTRY: Way = { name: "web search of the encyclopedia with the start of each page", needs: ["text", "sites", "contents"], uses: ["count"], ...LIST, timeoutMs: 8000 };
/** The third: another service loads the ordinary page. The encyclopedia refuses it pages of which it holds no copy. */
const LOADED_ENTRY: Way = { ...LOAD, name: "the entry's ordinary page", timeoutMs: 12_000 };
/** The second way to read a page again: a web search limited to its address, which fetches a fresh copy. */
const SEARCHED_PAGE: Way = { ...SEARCHED_ENTRY, name: "web search limited to the page's address, with a fresh copy of the page", timeoutMs: 12_000 };
/** The same for services that take a list of addresses. */
const LOAD_LIST: Way = { name: "load a list of pages", needs: ["urls"], uses: ["pageText"], gives: JSON_TYPE, fields: [["results"]] };
const LOAD_WORDS = "load one page by url";
const LOAD_ROUTE: KnownRoute = { service: "firecrawl", routeId: "firecrawl:post:/scrape", paid: true, way: LOAD, inputs: { url: "body:url", formats: "body:formats", tags: "body:includeTags" } };

const LIMITED_ROUTE = "web search with include domains";
const ENTRY_SEARCH: KnownRoute = {
  service: "exa", routeId: "exa:post:/search", paid: true, way: SEARCHED_ENTRY,
  inputs: { text: "body:query", sites: "body:includeDomains", contents: "body:contents", count: "body:numResults" },
};

const LIMITED_ROUTES: KnownRoute[] = [
  { service: "exa", routeId: "exa:post:/search", paid: true, way: LIMITED, inputs: { text: "body:query", sites: "body:includeDomains", count: "body:numResults" } },
  { service: "tavily", routeId: "tavily:post:/search", paid: true, way: LIMITED, inputs: { text: "body:query", sites: "body:include_domains", count: "body:max_results" } },
];

const LIMITED_WORDS = "web search limited to chosen websites";

/** Looking a name up at one website: first with a service of that website, then with a web search limited to it. */
const ON_ONE_SITE = { timeoutMs: 8000, ways: SITE_WAYS, known: LIMITED_ROUTES };
/** The half that is the same for every website, so it is asked once and is there before a website is known. */
export const ANY_PLACE: Need = { id: "places", words: [LIMITED_WORDS], routeWords: [LIMITED_ROUTE], ...ON_ONE_SITE };
/** The goal is made of the website's own address, typed by the visitor or found in this run. Apart from the app stores we know no website beforehand. */
const atPlace = (place: string): Need =>
  // An app store is searched by the limited web search alone, never by a service that asks the store's own search.
  isStorePlace(place) ? { ...ANY_PLACE, ways: [LIMITED] } : ({ id: "places", words: [`${domainLabel(place)}: search by name`], routeWords: ["search by name", "one page by title"], shared: ANY_PLACE, ...ON_ONE_SITE });

/** For the check of code projects: where it looks, and the addresses at which a web page is such a project. */
export const CODE_PLACE = "github.com";
export const CODE_HOSTS = [CODE_PLACE, "gitlab.com", "bitbucket.org", "codeberg.org", "sourceforge.net"];

const NEEDS: Record<Exclude<NeedId, "places">, Need> = {
  domains: {
    id: "domains",
    words: ["check if a domain name is available to register and its price", "buy a domain name"],
    routeWords: ["search domain names for availability and price"],
    timeoutMs: 10_000, // unknown names took 5 s at the registrar
    ways: [DOMAINS],
    known: [{ service: "vercel", routeId: "vercel:post:/v1/registrar/domains/search", paid: false, way: DOMAINS, inputs: { domains: "body:domains" } }],
  },
  legal: {
    id: "legal",
    words: ["search the register of legal entities by name", "find a registered company by its legal name"],
    routeWords: ["search legal entity records by legal name"],
    timeoutMs: 6000,
    ways: [LEGAL],
    known: [{ service: "gleif", routeId: "gleif:get:/lei-records", paid: false, way: LEGAL, inputs: { legalName: "query:filter[entity.legalName]", legalCount: "query:page[size]" } }],
  },
  encyclopedia: {
    id: "encyclopedia",
    words: ["encyclopedia page summary by title", "short introduction of an encyclopedia article"],
    routeWords: ["page summary by title", LIMITED_ROUTE, LOAD_WORDS],
    timeoutMs: 5000,
    spaced: true,
    ways: [PAGE, SEARCHED_ENTRY, LOADED_ENTRY],
    known: [{ service: "wikipedia", routeId: "wikipedia:get:/page/summary/{title}", paid: false, way: PAGE, inputs: { title: "path:title" } }, ENTRY_SEARCH, { ...LOAD_ROUTE, way: LOADED_ENTRY }],
  },
  companies: {
    id: "companies",
    // Of seven plain wordings tried on 31 December 2026 only the first offered the spare too (docs/DETAILS.md).
    words: ["find a company by its name", "autocomplete companies by name"],
    routeWords: ["autocomplete companies by name", "web search"],
    timeoutMs: 6000, // about 1.4 s there, plus up to 2 s in the router
    about: { what: "companies", words: /compan(?:y|ies)|organi[sz]ation|business|firm/i },
    ways: [COMPANIES, COMPANY_SEARCH],
    known: [{ service: "companyenrich", routeId: "companyenrich:get:/v2/companies/autocomplete", paid: true, way: COMPANIES, inputs: { text: "query:query" } },
      { service: "exa", routeId: "exa:post:/search", paid: true, way: COMPANY_SEARCH, inputs: { text: "body:query", category: "body:category", count: "body:numResults" } }],
  },
  code: { id: "code", words: ["find a public code repository by name", LIMITED_WORDS], routeWords: ["search repositories by keyword", LIMITED_ROUTE], ...ON_ONE_SITE },
  web: {
    id: "web",
    words: ["search the web for mentions of a name", "web search results for a query"],
    routeWords: ["web search"],
    timeoutMs: 8000,
    ways: [WEB_SEARCH],
    known: LIMITED_ROUTES.map((r) => ({ ...r, way: WEB_SEARCH })),
  },
  sites: {
    id: "sites",
    words: ["find websites that list things of one kind", "discover directories and catalogues on the web"],
    routeWords: ["web search"],
    timeoutMs: 8000,
    ways: [WEB_SEARCH],
    known: LIMITED_ROUTES.map((r) => ({ ...r, way: WEB_SEARCH })),
  },
  meanings: {
    id: "meanings",
    words: ["full page of an encyclopedia article as HTML by title", "encyclopedia page content by title"],
    routeWords: ["page as HTML by title", LIMITED_ROUTE],
    timeoutMs: 6000,
    spaced: true,
    // Not the loaded page: the encyclopedia refused it such a list, and one search tells more (NOTES.md).
    ways: [PAGE_HTML, SEARCHED_ENTRY],
    known: [{ service: "wikipedia", routeId: "wikipedia:get:/page/html/{title}", paid: false, way: PAGE_HTML, inputs: { title: "path:title" } }, ENTRY_SEARCH],
  },
  repo: {
    id: "repo",
    words: ["details of one public code repository by owner and name", "stars, last push and archived state of a code repository"],
    // No plain phrase finds this route among a service's hundreds, but its shape does (NOTES.md).
    routeWords: ["GET /repos/{owner}/{repo} stargazers count pushed_at archived"],
    timeoutMs: 4000,
    ways: [REPO],
    known: [{ service: "github", routeId: "github:get:/repos/{owner}/{repo}", paid: false, way: REPO, inputs: { owner: "path:owner", repo: "path:repo" } }],
  },
  readback: {
    id: "readback",
    words: ["scrape a web page and return its title and text", "load a url and extract the page"],
    routeWords: [LOAD_WORDS, LIMITED_ROUTE],
    timeoutMs: 12_000, // a page nobody asked for lately took 6 s
    ways: [LOAD, SEARCHED_PAGE],
    known: [LOAD_ROUTE, { ...ENTRY_SEARCH, way: SEARCHED_PAGE }],
  },
  // An official register that has a page and no service of its own (register.ts).
  register: {
    id: "register",
    words: [LOAD_WORDS, "open a web page by its address and return its text"],
    routeWords: [LOAD_WORDS],
    timeoutMs: 4500, // the .com registry took 2.8 to 3.4 s. UK Companies House has more: UK_MS in register.ts
    alsoReads: /\/(?:extract|contents)$/,
    ways: [LOAD, LOAD_LIST],
    known: [LOAD_ROUTE],
  },
};

export const needOf = (id: NeedId, place = "example.com"): Need => (id === "places" ? atPlace(place) : NEEDS[id]);
/** Needs with one key share one search. */
const webFor = (id: CheckId, words: string[]): Need => ({ id, words, routeWords: ["web search"], timeoutMs: 8000, ways: [WEB_SEARCH], known: [] });
/**
 * A check that ends without an answer asks the router something new: not for the same service again, but for the fact
 * that is missing. Nothing is written down as a last resort here, so what is not found is not asked.
 */
const MISSING: Record<CheckId, Need> = {
  domains: { ...webFor("domains", ["find out whether a web address is in use", LIMITED_WORDS]), routeWords: [LIMITED_ROUTE], ways: [LIMITED] },
  legal: webFor("legal", ["search the web for a registered firm by its name"]),
  encyclopedia: webFor("encyclopedia", ["search the web for what a name stands for"]),
  companies: webFor("companies", ["search the web for a company and its website"]),
  code: webFor("code", ["search the web for a software project by its name"]),
  web: webFor("web", ["find recent pages and news that mention a name"]),
};
export const missingFact = (id: CheckId): Need => MISSING[id];

/**
 * One more question about the kind of thing that the visitor typed, or that a source told. The goal is made of its words, so this need stands in no
 * list, and nothing is written down for it: what the search does not find is not asked. The words are data in the search script, never code.
 */
export function kindNeed(kind: string): Need {
  const one = oneKind(kind);
  return { ...webFor("web", [`find ${one} by ${one === kind ? "name" : "its name"}`, `${kind} database`]), routeWords: ["search by name", "web search"] };
}

export const searchKey =(id: NeedId, place = "example.com"): string => (id === "places" ? `places ${place}` : id);

/** Services that cost money, whatever the router's label says. */
const PAID = new Set(NEED_IDS.flatMap((id) => needOf(id).known).filter((r) => r.paid).map((r) => r.service));
export const costsMoney = (service: string): boolean => PAID.has(service);

/** Where a route takes what this way must say, or the first thing that does not fit. */
export function matchInputs(way: Way, schema: { accepts: string[]; requires: string[] }): { inputs: Inputs } | { misfit: string } {
  const inputs: Inputs = {};
  for (const role of [...way.needs, ...(way.uses ?? [])]) {
    const spelling = SPELLINGS[role].find((s) => schema.accepts.includes(s));
    if (spelling) inputs[role] = spelling;
    else if (way.needs.includes(role)) return { misfit: `does not take ${role === "text" ? "a search text" : role}` };
  }
  const filled = Object.values(inputs);
  const unmet = schema.requires.filter((r) => !filled.includes(r));
  return unmet.length > 0 ? { misfit: `also requires ${unmet.join(", ")}` } : { inputs };
}

/** Puts what we say where the route takes it. */
export function argsFor(inputs: Inputs, said: Said): { path_params?: Record<string, unknown>; query?: Record<string, unknown>; body?: Record<string, unknown> } {
  const args: Record<string, Record<string, unknown>> = {};
  for (const [role, at] of Object.entries(inputs) as [Role, string][]) {
    if (said[role] === undefined) continue;
    const place = at.slice(0, at.indexOf(":"));
    (args[place === "path" ? "path_params" : place] ??= {})[at.slice(at.indexOf(":") + 1)] = said[role];
  }
  return args;
}
