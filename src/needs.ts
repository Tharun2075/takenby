/**
 * What we need, in words, and which services we can read. The planner looks for
 * routes at run time; `pinned` is only used when that fails.
 */

export const NEED_IDS = ["domains", "legal", "encyclopedia", "companies", "code", "web", "meanings", "repo", "places", "readback"] as const;
export type NeedId = (typeof NEED_IDS)[number];

export interface ServiceReader {
  /** Provider id at the router. */
  service: string;
  pinned: string;
  /** Whether the pinned route costs credits. */
  paid: boolean;
  /** The parameters our reader fills. A route must accept all of them. */
  fills: { path?: string[]; query?: string[]; body?: string[] };
  /** The content type our reader understands, where a service has routes that differ only in that. */
  gives?: string;
}

export interface Need {
  id: NeedId;
  /**
   * The goal, sent to the router to find services. It never names a service, so the router
   * decides. Its ranking varies with the wording, so each need is asked in two ways.
   */
  words: [string, string];
  /** Sent to the router to find routes within a service it returned. */
  routeWords: string;
  timeoutMs: number;
  /** Services we have a reader for. The router's ranking decides which is tried first; this order counts only for pinned routes. */
  readers: ServiceReader[];
}

const exa: ServiceReader = { service: "exa", pinned: "exa:post:/search", paid: true, fills: { body: ["query", "numResults"] } };
const tavily: ServiceReader = { service: "tavily", pinned: "tavily:post:/search", paid: true, fills: { body: ["query", "max_results"] } };
/** The same two searches, limited to one website. */
const onOneSite: ServiceReader[] = [
  { ...exa, fills: { body: ["query", "numResults", "includeDomains"] } },
  { ...tavily, fills: { body: ["query", "max_results", "include_domains"] } },
];

export const NEEDS: Record<NeedId, Need> = {
  domains: {
    id: "domains",
    words: ["check if a domain name is available to register and its price", "buy a domain name"],
    routeWords: "search domain names for availability and price",
    timeoutMs: 10_000, // unknown names took 5 s at the registrar
    readers: [{ service: "vercel", pinned: "vercel:post:/v1/registrar/domains/search", paid: false, fills: { body: ["domains"] } }],
  },
  legal: {
    id: "legal",
    words: ["search the register of legal entities by name", "find a registered company by its legal name"],
    routeWords: "search legal entity records by legal name",
    timeoutMs: 6000,
    readers: [{
      service: "gleif", pinned: "gleif:get:/lei-records", paid: false,
      fills: { query: ["filter[entity.legalName]", "page[size]"] },
    }],
  },
  encyclopedia: {
    id: "encyclopedia",
    words: ["encyclopedia page summary by title", "short introduction of an encyclopedia article"],
    routeWords: "page summary by title",
    timeoutMs: 5000,
    readers: [{ service: "wikipedia", pinned: "wikipedia:get:/page/summary/{title}", paid: false, fills: { path: ["title"] }, gives: "application/json" }],
  },
  companies: {
    id: "companies",
    words: ["autocomplete companies by name", "suggest companies while typing a name"],
    routeWords: "autocomplete companies by name",
    timeoutMs: 6000, // about 1.4 s there, plus up to 2 s in the router
    readers: [{
      service: "companyenrich", pinned: "companyenrich:get:/v2/companies/autocomplete", paid: true, fills: { query: ["query"] },
    }],
  },
  code: {
    id: "code",
    words: ["web search limited to one website", "search public code projects on one website by name"],
    routeWords: "web search with include domains",
    timeoutMs: 8000,
    readers: onOneSite,
  },
  web: {
    id: "web",
    words: ["search the web for mentions of a name", "web search results for a query"],
    routeWords: "web search",
    timeoutMs: 8000,
    readers: [exa, tavily],
  },
  meanings: {
    id: "meanings",
    words: ["full page of an encyclopedia article as HTML by title", "encyclopedia page content by title"],
    routeWords: "page as HTML by title",
    timeoutMs: 6000,
    readers: [{ service: "wikipedia", pinned: "wikipedia:get:/page/html/{title}", paid: false, fills: { path: ["title"] }, gives: "text/html" }],
  },
  repo: {
    id: "repo",
    words: ["details of one public code repository by owner and name", "stars, last push and archived state of a code repository"],
    // No plain phrase finds this route among a service's hundreds, but its shape does (NOTES.md).
    routeWords: "GET /repos/{owner}/{repo} stargazers count pushed_at archived",
    timeoutMs: 4000,
    readers: [{ service: "github", pinned: "github:get:/repos/{owner}/{repo}", paid: false, fills: { path: ["owner", "repo"] } }],
  },
  places: {
    id: "places",
    words: ["search one chosen website for a name", "web search limited to chosen websites"],
    routeWords: "web search with include domains",
    timeoutMs: 8000,
    readers: onOneSite,
  },
  readback: {
    id: "readback",
    words: ["scrape a web page and return its title and text", "load a url and extract the page"],
    routeWords: "load one page by url",
    timeoutMs: 12_000, // a page nobody asked for lately took 6 s
    readers: [{ service: "firecrawl", pinned: "firecrawl:post:/scrape", paid: true, fills: { body: ["url", "formats", "includeTags"] } }],
  },
};
