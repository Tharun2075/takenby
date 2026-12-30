/**
 * One reader per service: how to ask, and how to turn the answer into facts.
 * Answers are checked before use; a shape we do not know is a failure, never
 * "nothing found".
 */
import { z } from "zod";
import type { DomainFact, FactsOf, Link, MeaningsFacts, PlaceFact, ReadBackFacts, RepoFacts } from "./facts.ts";
import { kindOf, movedTo, readMeanings } from "./meanings.ts";
import { domainLabel, mentions, type Name, sameLegalName, sameName, webLink } from "./names.ts";
import { isExactPage, judgeReadBack, readableAddress } from "./place-rule.ts";
import { isOnPlace } from "./places.ts";
import { CallError } from "./reliability.ts";
import type { RouteCall } from "./router.ts";

export interface Reader<Input, Facts> {
  ask(input: Input): NonNullable<RouteCall["args"]>;
  read(body: unknown, input: Input): Facts;
}

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new CallError("unreadable", "the service's answer had an unexpected shape", { layer: "inner" });
  return parsed.data;
}

// ---- Domains -------------------------------------------------------------

export const ENDINGS = ["com", "dev", "io", "app", "ai", "in"];
/** Invented .in names also come back as not available, so that answer says nothing. */
const CANNOT_TELL = new Set(["in"]);

const vercelBody = z.object({
  results: z.array(z.union([
    z.object({ domain: z.string(), available: z.literal(true), price: z.number(), renewalPrice: z.number(), years: z.number(), premium: z.boolean() }),
    z.object({ domain: z.string(), available: z.literal(false) }),
  ])),
});

export const vercel: Reader<string[], DomainFact[]> = {
  ask: (domains) => ({ body: { domains } }),
  read: (body, domains) => {
    const { results } = parse(vercelBody, body);
    return domains.map((domain): DomainFact => {
      const url = `https://www.whois.com/whois/${domain}`;
      const found = results.find((r) => r.domain === domain);
      if (!found) return { domain, state: "unknown", url };
      if (!found.available) return { domain, state: CANNOT_TELL.has(domain.split(".").at(-1)!) ? "unknown" : "held", url };
      return { domain, state: "free", price: found.price, renewal: found.renewalPrice, years: found.years, premium: found.premium, url };
    });
  },
};

// ---- Legal register ------------------------------------------------------

const gleifBody = z.object({
  meta: z.object({ pagination: z.object({ total: z.number() }) }),
  data: z.array(z.object({
    id: z.string().regex(/^[A-Z0-9]{20}$/),
    attributes: z.object({
      entity: z.object({
        legalName: z.object({ name: z.string() }),
        status: z.string().nullish(),
        legalAddress: z.object({ country: z.string().nullish() }).nullish(),
      }),
    }),
  })),
});

export const gleif: Reader<Name, FactsOf["legal"]> = {
  ask: (name) => ({ query: { "filter[entity.legalName]": name.display, "page[size]": 50 } }),
  read: (body, name) => {
    const { meta, data } = parse(gleifBody, body);
    return {
      entities: data.filter((d) => sameLegalName(d.attributes.entity.legalName.name, name.display)).map(({ id, attributes: { entity } }) => ({
        name: entity.legalName.name,
        lei: id,
        active: entity.status === "ACTIVE",
        country: entity.legalAddress?.country ?? "",
        url: `https://search.gleif.org/#/record/${id}`,
      })),
      total: meta.pagination.total,
      read: data.length,
    };
  },
};

// ---- Encyclopedia --------------------------------------------------------

const ORGANISATION =
  /\b(company|corporation|conglomerate|manufacturer|retailer|bank|airline|start-?up|business|brand|software|app|application|platform|website|search engine|web service|online service|social network|operating system|programming language|web framework|database|video game|organi[sz]ation|non-?profit)\b/i;

const wikipediaBody = z.object({
  type: z.string(),
  title: z.string(),
  description: z.string().nullish(),
  extract: z.string(),
  content_urls: z.object({ desktop: z.object({ page: z.string() }) }),
});

export const wikipedia: Reader<Name, FactsOf["encyclopedia"]> = {
  ask: (name) => ({ path_params: { title: name.display.replaceAll(" ", "_") } }),
  read: (body, name) => {
    const page = parse(wikipediaBody, body);
    const description = page.description ?? "";
    // The short description is the best sign; the first sentence is used when there is none.
    const about = description || (page.extract.split(". ")[0] ?? "");
    const noun = kindOf(about);
    const holds = noun === "tech" || noun === "holder" || (noun !== "not" && ORGANISATION.test(about));
    const kind = page.type === "disambiguation" ? "common" : holds ? "organisation" : "word";
    return {
      entry: {
        title: page.title,
        url: webLink(page.content_urls.desktop.page)?.href ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title)}`,
        kind,
        description,
        exact: sameName(page.title.replace(/ \(.*\)$/, ""), name.display),
      },
    };
  },
};

// ---- The encyclopedia's list of meanings -----------------------------------

const MOST_MEANINGS = 5;
/** `plain` is the title of the page already read; `listed` says that page is itself the list. */
export interface MeaningsInput { name: Name; plain: string; listed: boolean }

export const wikipediaMeanings: Reader<MeaningsInput, MeaningsFacts> = {
  ask: ({ name, plain, listed }) => ({ path_params: { title: (listed ? plain : `${name.display}_(disambiguation)`).replaceAll(" ", "_") } }),
  read: (body, { name, plain, listed }) => {
    if (typeof body !== "string" || !body) throw new CallError("unreadable", "the service's answer had an unexpected shape", { layer: "inner" });
    const none = { page: null, shown: [], more: 0 };
    const moved = movedTo(body);
    if (moved !== null) {
      // It leads back to the page we have read, so there is no separate list.
      if (sameName(decodeURIComponent(moved), plain)) return none;
      throw new CallError("unreadable", "the list is under another title", { layer: "inner" });
    }
    const meanings = readMeanings(body, name.display);
    if (!meanings) {
      if (!listed) return none;
      throw new CallError("unreadable", "the page is not a list of meanings", { layer: "inner" });
    }
    const title = listed ? plain : `${name.display} (disambiguation)`;
    return {
      page: { title, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}` },
      shown: meanings.slice(0, MOST_MEANINGS),
      more: Math.max(0, meanings.length - MOST_MEANINGS),
    };
  },
};

// ---- Companies -----------------------------------------------------------

const company = z.object({ name: z.string().nullish(), domain: z.string().regex(/^[\p{L}\p{N}.-]+$/u) });
/** The published schema says `items`; the live answer says `companies`. */
const companyBody = z.union([
  z.object({ companies: z.array(company) }).transform((b) => b.companies),
  z.object({ items: z.array(company) }).transform((b) => b.items),
]);

export const companyenrich: Reader<Name, FactsOf["companies"]> = {
  ask: (name) => ({ query: { query: name.slug } }),
  read: (body, name) => {
    const all = parse(companyBody, body);
    // The service matches the start of the domain, so most results are other names.
    const same = all.filter((c) => sameName(c.name ?? "", name.display) || domainLabel(c.domain) === name.slug);
    return {
      companies: same.map((c) => ({ name: c.name ?? c.domain, domain: c.domain, url: `https://${c.domain}` })),
      nearNames: all.length - same.length,
    };
  },
};

// ---- Code and web --------------------------------------------------------

const resultsBody = z.object({ results: z.array(z.object({ title: z.string().nullish(), url: z.string() })) });

/** First parts of github.com addresses that are not accounts. */
const NOT_ACCOUNTS = new Set(["about", "apps", "collections", "contact", "customer-stories", "enterprise", "events", "explore", "features", "issues", "login", "marketplace", "orgs", "pricing", "pulls", "readme", "search", "security", "settings", "signup", "site", "solutions", "sponsors", "topics", "trending", "users"]);

function accountAndRepo(url: URL): { owner: string; repo: string | undefined } | null {
  let parts = url.pathname.split("/").filter(Boolean);
  if (url.hostname === "api.github.com" && parts[0] === "repos") parts = parts.slice(1);
  else if (url.hostname !== "github.com" && url.hostname !== "www.github.com") return null;
  else if (parts[0] === "orgs") parts = parts.slice(1, 2);
  const [owner, repo] = parts;
  const plain = /^[\w.-]+$/;
  if (!owner || !plain.test(owner) || NOT_ACCOUNTS.has(owner.toLowerCase())) return null;
  return { owner, repo: repo && plain.test(repo) ? repo.replace(/\.git$/, "") : undefined };
}

function readCode(body: unknown, name: Name): FactsOf["code"] {
  const { results } = parse(resultsBody, body);
  const repos = new Map<string, FactsOf["code"]["repos"][number]>();
  let account: Link | null = null;
  let nearNames = 0;
  for (const result of results) {
    const url = webLink(result.url);
    const at = url && accountAndRepo(url);
    if (!at) continue;
    const sameOwner = sameName(at.owner, name.display);
    const sameRepoName = at.repo !== undefined && sameName(at.repo, name.display);
    if (!sameOwner && !sameRepoName) {
      nearNames++;
      continue;
    }
    if (sameOwner) account = { title: at.owner, url: `https://github.com/${at.owner}` };
    if (at.repo) {
      const path = `${at.owner}/${at.repo}`;
      repos.set(path.toLowerCase(), { path, url: `https://github.com/${path}`, sameRepoName });
    }
  }
  // A repository with the name itself comes before other work of the same account.
  return { repos: [...repos.values()].sort((a, b) => Number(b.sameRepoName) - Number(a.sameRepoName)), account, nearNames };
}

const codeQuery = (name: Name) => `${name.display} github repository`;

export const exaCode: Reader<Name, FactsOf["code"]> = {
  ask: (name) => ({ body: { query: codeQuery(name), numResults: 10, includeDomains: ["github.com"] } }),
  read: readCode,
};
export const tavilyCode: Reader<Name, FactsOf["code"]> = {
  ask: (name) => ({ body: { query: codeQuery(name), max_results: 10, include_domains: ["github.com"] } }),
  read: readCode,
};

function readWeb(body: unknown, name: Name): FactsOf["web"] {
  const { results } = parse(resultsBody, body);
  const facts: FactsOf["web"] = { site: null, entry: null, mentions: [], nearNames: 0 };
  for (const result of results) {
    const url = webLink(result.url);
    if (!url) continue;
    const title = result.title || url.hostname;
    const link = { title, url: url.href };
    const isSite = name.slug !== "" && domainLabel(url.hostname) === name.slug;
    const page = /(^|\.)wikipedia\.org$/.test(url.hostname) ? url.pathname.match(/^\/wiki\/(.+)_\((.+)\)$/) : null;
    if (isSite) facts.site ??= { title: url.hostname.replace(/^www\./, ""), url: `${url.origin}/` };
    if (page && sameName(page[1]!, name.display) && ORGANISATION.test(page[2]!.replaceAll("_", " "))) facts.entry ??= link;
    if (isSite || mentions(title, name.display)) facts.mentions.push(link);
    else facts.nearNames++;
  }
  return facts;
}

const webQuery = (name: Name) => `"${name.display.replaceAll('"', "")}" company, product or app`;

export const exaWeb: Reader<Name, FactsOf["web"]> = {
  ask: (name) => ({ body: { query: webQuery(name), numResults: 10 } }),
  read: readWeb,
};
export const tavilyWeb: Reader<Name, FactsOf["web"]> = {
  ask: (name) => ({ body: { query: webQuery(name), max_results: 10 } }),
  read: readWeb,
};

// ---- Places the visitor chose --------------------------------------------

export interface PlaceInput { name: Name; place: string }

/** Keeps a page only when it is on the place and names the name as a whole word. An exact page comes before one that only mentions it. */
function readPlace(body: unknown, { name, place }: PlaceInput): PlaceFact {
  let mentioned: Link | null = null;
  for (const result of parse(resultsBody, body).results) {
    const url = webLink(result.url);
    if (!url || !isOnPlace(url.hostname, place)) continue;
    const title = result.title ?? "";
    const page = { title: title || url.hostname, url: url.href };
    if (isExactPage(title, url, name, place)) return { page, exact: true };
    // The place's own name is left out of the address, or npmjs would be found on npmjs.com.
    if (mentions(title, name.display) || mentions(readableAddress(url, place), name.display)) mentioned ??= page;
  }
  return { page: mentioned, exact: false };
}

// One search per place: in a shared search, busy sites push the others out (see NOTES.md).
export const exaPlace: Reader<PlaceInput, PlaceFact> = {
  ask: ({ name, place }) => ({ body: { query: name.display, numResults: 5, includeDomains: [place] } }),
  read: readPlace,
};
export const tavilyPlace: Reader<PlaceInput, PlaceFact> = {
  ask: ({ name, place }) => ({ body: { query: name.display, max_results: 5, include_domains: [place] } }),
  read: readPlace,
};

// ---- Reading a found page again --------------------------------------------

export interface ReadBackInput extends PlaceInput { url: string }

const scrapeBody = z.object({
  success: z.literal(true),
  data: z.object({
    markdown: z.string().nullish(),
    metadata: z.object({ statusCode: z.number(), title: z.union([z.string(), z.array(z.string())]).nullish(), url: z.string().nullish(), sourceURL: z.string().nullish() }),
  }),
});

/** The service opens the page, not we. Only its headings, title, status and final address are asked for or used. */
export const firecrawl: Reader<ReadBackInput, ReadBackFacts> = {
  ask: ({ url }) => ({ body: { url, formats: ["markdown"], includeTags: ["h1"] } }),
  read: (body, { name, place, url }) => {
    const { markdown, metadata } = parse(scrapeBody, body).data;
    return judgeReadBack({
      status: metadata.statusCode,
      url: metadata.url ?? metadata.sourceURL ?? url,
      title: [metadata.title ?? ""].flat()[0] ?? "",
      heading: (markdown ?? "").split("\n").find((line) => line.trim())?.replace(/^#+\s*/, "").trim() ?? "",
    }, name, place);
  },
};

// ---- Repository details --------------------------------------------------

const githubBody = z.object({
  full_name: z.string(), html_url: z.string(), stargazers_count: z.number(), pushed_at: z.string(), archived: z.boolean(),
});
const DAY = 86_400_000;

export const github: Reader<{ path: string; now: number }, RepoFacts> = {
  ask: ({ path }) => {
    const [owner, repo] = path.split("/");
    return { path_params: { owner, repo } };
  },
  read: (body, { now }) => {
    const repo = parse(githubBody, body);
    const quietDays = (now - Date.parse(repo.pushed_at)) / DAY;
    return {
      path: repo.full_name,
      url: `https://github.com/${repo.full_name}`,
      stars: repo.stargazers_count,
      pushedAt: repo.pushed_at,
      archived: repo.archived,
      life: repo.archived || quietDays > 730 ? "abandoned" : quietDays > 365 ? "quiet" : "alive",
    };
  },
};
