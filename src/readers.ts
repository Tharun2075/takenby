/**
 * One reader per question: what to say, and how to turn an answer into facts. A reader
 * knows the shape of an answer, not the service that gives it. Answers are checked before
 * use; a shape we do not know is a failure, never "nothing found".
 */
import { z } from "zod";
import type { CheckId, CloseRow, DomainFact, FactsOf, Found, Link, MeaningsFacts, PageAt, PlaceFact, ReadBackFacts, RepoFacts, SameKindFacts } from "./facts.ts";
import { type Item, itemsOf } from "./items.ts";
import { closeOnly, rowsOfPage, rowsOnPlace } from "./close-names.ts";
import { LISTS_MEANINGS, PAGE_START, readEntries, type Searched, WIKI } from "./entry-search.ts";
import { byWeight, ENTRY_TAGS, isEncyclopediaPage, isGame, kindOfPage, type Meaning, movedTo, namesHolder, type OrdinaryPage, phraseOf, readItem, readMeanings, readOrdinaryPage, readStart } from "./meanings.ts";
import { timeOf, withTime } from "./former.ts";
import { cutTitle, isNearSpelling, isSameCompany, isSameWriting, domainLabel, isOwnHost, longerOf, mentions, type Name, ownHosts, sameName, spellingsOf, titleKey, webLink, withoutHidden, wordsOf } from "./names.ts";
import { MAY_OFFER, mayOffer, offerOf } from "./domain-offer.ts";
import { CODE_PLACE, type Said, type Way } from "./needs.ts";
import { MOST_ASKED } from "./page-lines.ts";
import { isNameWithKind, partsOf, saysItIs, saysOneOf, whatPageSays } from "./kind.ts";
import { isAccount, isExactPage, isSearchPage, judgeReadBack, mayHold, projectAt, readableAddress, refusedWhy, titleIs } from "./place-rule.ts";
import { isOnPlace } from "./places.ts";
import { untitled, wholeSite } from "./sites.ts";
import { CallError } from "./reliability.ts";

export interface Reader<Input, Facts> {
  say(input: Input, way: Way): Said;
  read(body: unknown, input: Input, way: Way): Facts;
  /** What an answer that was cut short does show, from every part that arrived. Without it such an answer is a failure. */
  readCut?(parts: unknown[], input: Input, way: Way): Facts;
  /** Why these facts say nothing of what was asked for: something came back, and it was not that. No other service is asked for it. */
  unread?(facts: Facts): string | undefined;
  /** True when these facts may miss something, so they are not kept: the next check may get the whole. */
  isPart?(facts: Facts): boolean;
  /** The facts of a spare that was asked while the usual service was left alone. */
  usualWaits?(facts: Facts): Facts;
}

const unreadable = (why: string) => new CallError("unreadable", why, { layer: "inner" });
const oddShape = () => unreadable("the service's answer had an unexpected shape");
const somethingElse = () => unreadable("the service answered about something else");

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw oddShape();
  return parsed.data;
}
/** `whole` is the title before it was cut. It decides only whether the page writes the name, or a page that does would be denied. */
type Listed = Item & { whole: string };
function listOf(body: unknown): Listed[] {
  const items = itemsOf(body);
  if (!items) throw oddShape();
  return items.map((item) => ({ ...item, title: cutTitle(item.title), whole: item.title }));
}

// ---- Domains -------------------------------------------------------------

/** Without .in: invented .in names also come back as not available, so that answer says nothing. */
export const ENDINGS = ["com", "dev", "io", "app", "ai"];

/** Whether one of these tells of an error beside what it gives. Then it is no whole answer, so it proves neither "none" nor "free". */
export const hasError = (...given: unknown[]): boolean => given.some((one) => typeof one === "object" && one !== null
  && ["error", "errors", "message"].some((key) => { const said = (one as Record<string, unknown>)[key]; return said != null && said !== "" && said !== false && !(Array.isArray(said) && said.length === 0); })
  || (one as { success?: unknown } | null)?.success === false);
const domainsBody = z.object({
  results: z.array(z.union([
    z.object({ domain: z.string(), available: z.literal(true), price: z.number(), renewalPrice: z.number(), years: z.number(), premium: z.boolean() }).loose(),
    z.object({ domain: z.string(), available: z.literal(false) }).loose(),
  ])),
});

export const domainPrices: Reader<string[], DomainFact[]> = {
  say: (domains) => ({ domains }),
  read: (body, domains) => {
    const { results } = parse(domainsBody, body);
    if (hasError(body)) throw oddShape();
    return domains.map((domain): DomainFact => {
      const url = `https://www.whois.com/whois/${domain}`;
      const [found, ...more] = results.filter((r) => r.domain === domain);
      if (!found || hasError(found) || more.some((r) => r.available !== found.available)) return { domain, state: "unknown", url };
      if (!found.available) return { domain, state: "held", url };
      return { domain, state: "free", price: found.price, renewal: found.renewalPrice, years: found.years, premium: found.premium, url };
    });
  },
};

// ---- Legal register ------------------------------------------------------

const legalBody = z.object({
  meta: z.object({ pagination: z.object({ total: z.number().int().nonnegative() }) }).loose(),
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

const isOnly = (body: unknown, keys: string[]): boolean => Object.keys(body as object).every((key) => keys.includes(key));
/** Only the word INACTIVE ends a company. One without a state, or with one that we do not know, is still registered. */
const isActive = ({ status }: { status?: string | null | undefined }): boolean => status?.trim().toUpperCase() !== "INACTIVE";
export const legalRegister: Reader<Name, FactsOf["legal"]> = {
  say: (name) => ({ legalName: name.display, legalCount: 50 }),
  read: (body, name) => {
    const { meta, data } = parse(legalBody, body);
    // An empty list is believed only in the shape of the real one, with nothing beside it.
    if (hasError(body, meta) || (data.length === 0 && !(isOnly(body, ["meta", "links", "data"]) && isOnly(meta, ["goldenCopy", "pagination"])))) throw oddShape();
    return {
      entities: data.filter((d) => isSameCompany(d.attributes.entity.legalName.name, name.display)).map(({ id, attributes: { entity } }) => ({
        name: entity.legalName.name,
        lei: id,
        active: isActive(entity),
        country: entity.legalAddress?.country ?? "",
        url: `https://search.gleif.org/#/record/${id}`,
      })),
      total: meta.pagination.total,
      read: data.length,
      ...closeOnly(data.filter((d) => isActive(d.attributes.entity)).map(({ id, attributes: { entity } }) => ({ name: entity.legalName.name, source: "the company register", link: `https://search.gleif.org/#/record/${id}` })), name.display),
    };
  },
};

// ---- Encyclopedia --------------------------------------------------------

const pageBody = z.object({
  type: z.string(),
  title: z.string(),
  description: z.string().nullish(),
  extract: z.string(),
  content_urls: z.object({ desktop: z.object({ page: z.string() }) }),
});

const wikiUrl = (title: string) => WIKI + encodeURIComponent(title.replaceAll(" ", "_")).replaceAll("%2F", "/");
const bare = (title: string) => title.replace(/ \(.*\)$/, "");
/** As the facts say it: nothing for what is still there, or of which no text says that it was. */
const saidTime = (time: ReturnType<typeof timeOf>) => ({ ...(time === "former" && { past: true as const }), ...(time === "unclear" && { unclear: true as const }) });

/** `trace` is all the text in which an entry with another title may say why the name leads to it. */
function entryFrom(page: { title: string; description: string; extract: string; isList: boolean; url: string }, name: Name, trace: string | null): NonNullable<FactsOf["encyclopedia"]["entry"]> {
  const exact = sameName(bare(page.title), name.display);
  if (!exact && trace !== null && !mentions(trace, name.display)) throw somethingElse();
  const kind = page.isList ? "common" : kindOfPage(bare(page.title), page.description, page.extract);
  // "Maker Name" for something made: the bare name leads there because it is that thing's name.
  const called = exact || (kind === "organisation" && ` ${wordsOf(page.title)}`.endsWith(` ${wordsOf(name.display)}`));
  return {
    title: page.title, url: page.url, kind, description: page.description || (trace !== null && !page.isList ? phraseOf(page.extract) : ""),
    exact: called,
    // "Postgres" leads to PostgreSQL, "also known as Postgres": the same thing. "Addidas" leads to Adidas, whose text never says it.
    ...(!called && isNearSpelling(bare(page.title), name.display) && !mentions(`${page.description} ${page.extract}`, name.display) && { near: true as const }),
    ...(!page.isList && saidTime(timeOf(page.extract, bare(page.title), page.description))),
  };
}

const loadedHtml = z.object({
  success: z.literal(true),
  data: z.object({ html: z.string().nullish(), metadata: z.object({ statusCode: z.number(), url: z.string().nullish() }) }),
});
/**
 * An ordinary page of the encyclopedia that another service loaded. Null is the encyclopedia's
 * own "no such page", under the title that was asked for. All that is not clearly one or the other is a failure.
 */
function loadedWiki(body: unknown, asked: string): { page: OrdinaryPage; html: string } | null {
  const { html, metadata } = parse(loadedHtml, body).data;
  const page = metadata.url?.startsWith(WIKI) ? readOrdinaryPage(html ?? "") : null;
  if (metadata.statusCode === 404 && page && sameName(page.title, asked)) return null;
  if (metadata.statusCode !== 200 || !page) throw unreadable("the answer is not a page of the encyclopedia");
  return { page, html: html! };
}
const byAddress = (way: Way) => way.needs.includes("url");
const bySearch = (way: Way) => way.needs.includes("contents");
/** The same words for the entry and for its list of meanings, so one call answers both. */
const entrySearch = (name: Name): Said => ({ text: name.display, sites: ["en.wikipedia.org"], contents: { text: { maxCharacters: PAGE_START } }, count: 10 });

export const encyclopediaPage: Reader<Name, FactsOf["encyclopedia"]> = {
  say: (name) => ({ title: name.display.replaceAll(" ", "_"), url: wikiUrl(name.display), formats: ["html"], tags: ENTRY_TAGS, ...entrySearch(name) }),
  read: (body, name, way) => {
    if (bySearch(way)) {
      const { main, list, meanings } = readEntries(listOf(body), name.display);
      if (!main && !list && meanings.length === 0) throw unreadable("a search found no entry with this title, which does not prove that there is none");
      if (main && !main.extract && !main.isList) throw unreadable("the answer does not hold the text of the entry");
      return { entry: main && entryFrom({ ...main, description: "" }, name, ""), meanings: searchedList(list, meanings) };
    }
    if (byAddress(way)) {
      const loaded = loadedWiki(body, name.display);
      if (!loaded) return { entry: null };
      const { page } = loaded;
      if (!page.extract && !page.isList) throw unreadable("the answer is not a page of the encyclopedia");
      const entry = entryFrom({ ...page, url: wikiUrl(page.title) }, name, `${page.title} ${page.description} ${page.extract} ${page.redirect}`);
      return { entry: { ...entry, list: page.lists.find((title) => sameName(bare(title), name.display) || sameName(bare(title), bare(page.title))) ?? null } };
    }
    const page = parse(pageBody, body);
    const description = page.description ?? "";
    const url = webLink(page.content_urls.desktop.page)?.href ?? wikiUrl(page.title);
    // A name may lead to an entry with another title. From a route we do not know, that entry must say why.
    return { entry: entryFrom({ ...page, description, isList: page.type === "disambiguation", url }, name, way.trusted ? null : `${page.title} ${description} ${page.extract}`) };
  },
};

// ---- The encyclopedia's list of meanings -----------------------------------

const MOST_MEANINGS = 5;
/** `plain` is the title of the page already read; `listed` says that page is itself the list; `at` is where it links to one. */
export interface MeaningsInput { name: Name; plain: string; listed: boolean; at?: string | undefined }
/** The first holder of exactly this name is always among them, because the verdict looks for it. */
function shownOf(page: Link | null, all: Meaning[]): MeaningsFacts {
  const shown = all.slice(0, MOST_MEANINGS);
  const isHolder = (m: Meaning) => m.exact && !m.past && !m.unclear && !m.loose && !isGame(m);
  const holder = all.find(isHolder);
  if (holder && !shown.includes(holder)) shown[MOST_MEANINGS - 1] = holder;
  return { page, shown, more: all.length - shown.length };
}
/** A search may miss an entry, and gives only the start of a long list. */
const searchedList = (list: Searched["list"], all: Meaning[]): MeaningsFacts =>
  ({ ...shownOf(list && { title: list.title, url: list.url }, all), ...((!list || list.cut) && { partly: true as const }) });
/** The encyclopedia's own spelling where we have it: a title in small letters only forwards to the real one. */
const listTitle = ({ name, plain, listed, at }: MeaningsInput) => (listed ? plain : (at ?? `${sameName(bare(plain), name.display) ? bare(plain) : titleKey(name.display)} (disambiguation)`));

export const meaningsPage: Reader<MeaningsInput, MeaningsFacts> = {
  say: (input) => ({ title: listTitle(input).replaceAll(" ", "_"), ...entrySearch(input.name) }),
  read: (body, input, way) => {
    const { name, plain, listed } = input;
    const none = { page: null, shown: [], more: 0 };
    if (bySearch(way)) {
      const { list, meanings } = readEntries(listOf(body), name.display);
      if (!list && meanings.length === 0) throw unreadable("we picked out no list of meanings from the results of a search, which does not prove that there is none");
      return searchedList(list, meanings);
    }
    if (typeof body !== "string" || !body) throw oddShape();
    const moved = movedTo(body);
    if (moved !== null) {
      // It leads back to the page we have read, so there is no separate list.
      if (sameName(decodeURIComponent(moved), plain)) return none;
      throw unreadable("the list is under another title");
    }
    if (!isEncyclopediaPage(body)) throw unreadable("the answer is not a page of the encyclopedia");
    const meanings = readMeanings(body, name.display);
    if (!meanings) {
      if (!listed) return none;
      throw unreadable("the page is not a list of meanings");
    }
    const title = listTitle(input);
    return shownOf({ title, url: wikiUrl(title) }, meanings);
  },
  readCut: (parts, input) => {
    const title = listTitle(input);
    // The mark of a list stands at the end of the page, so here only the title at its start can say what it is.
    const starts = parts.flatMap((body) => (typeof body === "string" && isEncyclopediaPage(body) ? [readStart(body, input.name.display)] : [])).filter((start) => sameName(start.title, title));
    if (starts.length === 0) throw unreadable("the service's answer was cut short");
    const all = starts.flatMap((start) => start.meanings);
    const once = all.filter((m, i) => all.findIndex((o) => o.title === m.title && o.description === m.description) === i);
    return { ...shownOf({ title, url: wikiUrl(title) }, byWeight(once)), partly: true, cut: true };
  },
};

/**
 * The kinds by which the encyclopedia tells two entries with one name apart, as in "Name (software)".
 * In the order they are asked for, and few, because the encyclopedia limits all users of the router together.
 */
export const ENTRY_KINDS = ["software", "company", "app"];
export interface KindInput { name: Name; kind: string }
const kindTitle = ({ name, kind }: KindInput) => `${name.display} (${kind})`;

/** One entry titled with the name and its kind. Such a title says that the thing is called exactly this. */
export const kindPage: Reader<KindInput, MeaningsFacts> = {
  unread: (facts) => facts.unread,
  say: (input) => ({ title: kindTitle(input).replaceAll(" ", "_"), url: wikiUrl(kindTitle(input)), formats: ["html"], tags: ENTRY_TAGS, ...entrySearch(input.name) }),
  read: (body, input, way) => {
    // One search tells all the kinds at once.
    if (bySearch(way)) return meaningsPage.read(body, { name: input.name, plain: "", listed: false }, way);
    const none = { page: null, shown: [], more: 0 };
    let page: { title: string; description: string; extract: string; isList: boolean; url: string };
    if (byAddress(way)) {
      const loaded = loadedWiki(body, kindTitle(input));
      if (!loaded) return none;
      page = { ...loaded.page, url: wikiUrl(loaded.page.title) };
    } else {
      const given = parse(pageBody, body);
      page = { ...given, description: given.description ?? "", isList: given.type === "disambiguation", url: webLink(given.content_urls.desktop.page)?.href ?? wikiUrl(given.title) };
    }
    if (page.isList) return none;
    const own = sameName(bare(page.title), input.name.display);
    const about = page.description || phraseOf(page.extract);
    const what = kindOfPage(bare(page.title), page.description, page.extract);
    // A robot check or an error has a heading too, but nothing that the encyclopedia puts on its pages.
    if (byAddress(way) && !own && !about) return { ...none, unread: "the answer is not a page of the encyclopedia" };
    // Under another title the page itself must say that it is about a holder.
    if (what === "word" || (!own && what === "unknown")) return none;
    const meaning = readItem(`${kindTitle(input)}, ${about}`, "", input.name.display);
    if (!meaning) return none;
    const time = timeOf(page.extract, bare(page.title), page.description);
    return { ...none, shown: [{ ...withTime(meaning, time), description: own ? about : `which leads to the entry ${page.title}, ${about}`, url: page.url }] };
  },
};

/** `title` is "Name (kind)" with the visitor's own words, and `kind` those words. */
export interface SameKindInput { name: Name; title: string; kind: string }
/** The page under the name and the visitor's kind. Its title is not enough: its own words must say that it is one. */
export const sameKindPage: Reader<SameKindInput, SameKindFacts> = {
  say: ({ title }) => ({ title: title.replaceAll(" ", "_") }),
  read: (body, { name, kind }) => {
    const { type, title, description, extract, content_urls } = parse(pageBody, body);
    const url = webLink(content_urls.desktop.page)?.href ?? wikiUrl(title);
    // The title may lead elsewhere: "Name (2016 kind)" and "Name: The Kind" are still this name, "Name Nights" is not.
    // Nor is "Name Kind": an encyclopedia puts a kind in brackets, so without them it is part of a longer name.
    const isNamed = sameName(bare(title), name.display) || whatPageSays([title], new URL(url), { name: name.display, kind, place: "" }).exact;
    if (type === "disambiguation" || !isNamed) return { page: null, ledTo: { title, url, ...(type === "disambiguation" && { isList: true as const }) } };
    const said = phraseOf(extract);
    return { page: {
      title, url, description: description || said, says: (description && saysItIs(description, kind)) || saysItIs(said, kind),
      ...saidTime(timeOf(extract, bare(title), description ?? "")),
    } };
  },
};

// ---- Companies -----------------------------------------------------------

const company = z.object({ name: z.string().nullish(), domain: z.string().regex(/^[\p{L}\p{N}.-]+$/u) });
/** A published schema says `items`; the live answer says `companies`. */
const companyBody = z.union([
  z.object({ companies: z.array(company) }).transform((b) => b.companies),
  z.object({ items: z.array(company) }).transform((b) => b.items),
]);

const foundCompany = z.object({ url: z.string(), entities: z.array(z.object({ type: z.string(), properties: z.object({ name: z.string().nullish() }) })).nullish() });
/** The search's own pages about companies. They are never a company's website. */
const SEARCH_PAGES = "exa.ai";
/** The website of the company itself: the start page of a whole site. A profile, a deeper page or a part of a site is none. */
function ownSite(url: string): { domain: string; url: string } | null {
  const at = webLink(url);
  const domain = at?.hostname.replace(/^www\./, "") ?? "";
  return at && at.pathname === "/" && !at.search && wholeSite(domain) === domain && !isOnPlace(domain, SEARCH_PAGES) ? { domain, url: `https://${domain}` } : null;
}
/** It answered. Read next to what became of the usual service. */
export const NAMES_NONE = "we picked out no company from the answer, which does not prove that there is none";
const COMPANY_RECORDS = "company records";
/** The spare's answer. Only a record that says itself that it is a company of this name is one. */
function searchedCompanies(body: unknown, name: Name): FactsOf["companies"] {
  const all = parse(z.object({ results: z.array(foundCompany) }), body).results.flatMap(({ url, entities }) => {
    const called = entities?.find((e) => e.type === "company")?.properties.name;
    return called ? [{ called, site: ownSite(url) }] : [];
  });
  // It always finds something near. Without any company the answer is not what was asked for, and says nothing.
  if (all.length === 0) throw unreadable(NAMES_NONE);
  const isNamed = (called: string) => isSameCompany(called, name.display);
  const same = all.filter((c) => isNamed(c.called));
  const sites = new Map(same.flatMap(({ called, site }) => (site ? [[site.domain, { name: called, ...site }] as const] : [])));
  return {
    // One without a website may be any of the others with this name, so it is an entry only when there is no other.
    companies: sites.size > 0 ? [...sites.values()] : same.slice(0, 1).map((c) => ({ name: c.called, domain: "", url: "" })),
    nearNames: all.length - same.length, spare: true,
    similar: [...new Set(all.map((c) => c.called).filter((called) => !isNamed(called) && isNearSpelling(called, name.display)))],
    ...closeOnly(all.flatMap(({ called, site }) => (site && !isNamed(called) ? [{ name: called, source: COMPANY_RECORDS, link: site.url }] : [])), name.display),
  };
}

export const companiesByName: Reader<Name, FactsOf["companies"]> = {
  // A company's name may hold a sign that its domain cannot, so then it is asked for by its name as typed.
  say: (name, way) => (way.spare ? { text: name.display, category: "company", count: MOST_ASKED } : { text: name.slug || name.display }),
  isPart: ({ spare, companies }) => spare === true && companies.length === 0,
  usualWaits: (facts) => ({ ...facts, usualWaits: true }),
  read: (body, name, way) => {
    if (way.spare) return searchedCompanies(body, name);
    const all = parse(companyBody, body);
    const labels = spellingsOf(name.display);
    // The service matches the start of the domain, so most results are other names.
    const same = all.filter((c) => isSameWriting(c.name ?? "", name.display) || labels.includes(domainLabel(c.domain)));
    return {
      companies: same.map((c) => ({ name: c.name ?? c.domain, domain: c.domain, url: `https://${c.domain}` })),
      nearNames: all.length - same.length,
      ...closeOnly(all.filter((c) => !same.includes(c)).map((c) => ({ name: c.name || domainLabel(c.domain), source: COMPANY_RECORDS, link: `https://${c.domain}` })), name.display),
    };
  },
};

// ---- Code and web --------------------------------------------------------

function accountAndRepo(url: URL): { owner: string; repo: string | undefined } | null {
  let parts = url.pathname.split("/").filter(Boolean);
  if (url.hostname !== CODE_PLACE && url.hostname !== `www.${CODE_PLACE}`) return null;
  if (parts[0] === "orgs") parts = parts.slice(1, 2);
  const [owner, repo] = parts;
  if (!owner || !isAccount(owner)) return null;
  return { owner, repo: repo && /^[\w.-]+$/.test(repo) ? repo.replace(/\.git$/, "") : undefined };
}

/** A missing title, or a bare web address in its place, says less than where the page is. */
const titleOf = (title: string, url: URL): string =>
  (!title.trim() || /^(?:https?:\/\/|www\.)\S*$|^[\w-]+(?:\.[\w-]+)+\/\S*$/i.test(title.trim()) ? untitled(url) : title);

/** When none of the things found is on the website asked about, another question was answered. */
function onlyOn(place: string, items: Listed[]): (Omit<Listed, "url"> & { url: URL })[] {
  const here = items.map((item) => ({ ...item, url: new URL(item.url) })).filter(({ url }) => isOnPlace(url.hostname, place));
  if (items.length > 0 && here.length === 0) throw somethingElse();
  return here;
}

const repoBody = z.object({
  full_name: z.string(), html_url: z.string(), stargazers_count: z.number(), pushed_at: z.string(), archived: z.boolean(), description: z.string().nullish(),
});
const MOST_ABOUT = 160;
const DAY = 86_400_000;
function repoFacts(repo: z.infer<typeof repoBody>, now: number): RepoFacts {
  const quietDays = (now - Date.parse(repo.pushed_at)) / DAY;
  const about = withoutHidden(repo.description ?? "").replace(/\s+/g, " ").trim();
  return {
    ...(about && { about: about.length > MOST_ABOUT ? `${about.slice(0, MOST_ABOUT).replace(/\s+\S*$/, "")}…` : about }),
    path: repo.full_name,
    url: `https://${CODE_PLACE}/${repo.full_name}`,
    stars: repo.stargazers_count,
    pushedAt: repo.pushed_at,
    archived: repo.archived,
    life: repo.archived || quietDays > 730 ? "abandoned" : quietDays > 365 ? "quiet" : "alive",
  };
}

/**
 * For every name, plain words too: the code host looks in descriptions as well, so known projects that only speak of
 * the name push those with exactly this name out of the first results. "obsidian" gave none of them in the first ten,
 * and "obsidian in:name" gave eight. It also reads "my_name" as "my name" and takes "a:b" for a command, and
 * AND, OR and NOT in capitals for operators, so a name with such a sign or word stands in quotes.
 */
const asOneName = (display: string) => `${/[^\p{L}\p{N}\s]|(?<!\S)(?:AND|OR|NOT)(?!\S)/u.test(display) ? `"${display.replaceAll('"', "")}"` : display} in:name`;

/** A project under another name. The account it belongs to is not told. */
function projectRow(name: string, url: URL, from: unknown, now: number): CloseRow {
  const told = repoBody.safeParse(from);
  const facts = told.success ? repoFacts(told.data, now) : undefined;
  return { name, source: CODE_PLACE, link: url.href, ...(facts && { stars: facts.stars, ...(facts.about && { about: facts.about }) }) };
}
/** The same search for a few close spellings at once: it reads OR between them, and up to five of them. */
export const closeProjects: Reader<{ spellings: string[]; name: Name; now: number }, CloseRow[]> = {
  say: ({ spellings }) => ({ text: `${spellings.join(" OR ")} in:name`, count: MOST_ASKED }),
  read: (body, { name, now }) => closeOnly(onlyOn(CODE_PLACE, listOf(body)).flatMap(({ url, from }) => { const repo = accountAndRepo(url)?.repo; return repo ? [projectRow(repo, url, from, now)] : []; }), name.display).close ?? [],
};
/** Addresses of close spellings. That one is held says only that it is taken. */
export const closeDomains: Reader<string[], CloseRow[]> = {
  say: domainPrices.say,
  read: (body, domains, way) => {
    const all = domainPrices.read(body, domains, way);
    if (all.every((d) => d.state === "unknown")) throw somethingElse();
    return all.filter((d) => d.state === "held").map((d) => ({ name: d.domain, source: "the registrar", link: d.url, taken: true }));
  },
};

export const codeProjects: Reader<{ name: Name; now: number }, FactsOf["code"]> = {
  // A project search wants the name alone; a web search needs to be told what kind of thing it is.
  say: ({ name }, way) => ({ text: way.own ? asOneName(name.display) : `${name.display} code repository`, sites: [CODE_PLACE], count: MOST_ASKED }),
  read: (body, { name, now }) => {
    /** Results that are projects. One that stands there twice filled two places of the list. */
    let read = 0;
    const repos = new Map<string, FactsOf["code"]["repos"][number]>();
    let account: Link | null = null;
    let nearNames = 0;
    const others: CloseRow[] = [];
    for (const { url, from } of onlyOn(CODE_PLACE, listOf(body))) {
      const at = accountAndRepo(url);
      if (!at) continue;
      if (at.repo) read++;
      const sameOwner = sameName(at.owner, name.display);
      const sameRepoName = at.repo !== undefined && sameName(at.repo, name.display);
      if (!sameOwner && !sameRepoName) {
        nearNames++;
        if (at.repo) others.push(projectRow(at.repo, url, from, now));
        continue;
      }
      if (sameOwner) account = { title: at.owner, url: `https://${CODE_PLACE}/${at.owner}` };
      if (at.repo) {
        const path = `${at.owner}/${at.repo}`;
        const told = repoBody.safeParse(from);
        repos.set(path.toLowerCase(), { path, url: `https://${CODE_PLACE}/${path}`, sameRepoName, ...(told.success && { details: repoFacts(told.data, now) }) });
      }
    }
    // A repository with the name itself comes before other work of the same account, then the best known.
    const stars = (r: { details?: RepoFacts }) => r.details?.stars ?? 0;
    // A full list without the name does not say that there is no such project.
    const cut = read >= MOST_ASKED && ![...repos.values()].some((r) => r.sameRepoName);
    return { repos: [...repos.values()].sort((a, b) => Number(b.sameRepoName) - Number(a.sameRepoName) || stars(b) - stars(a)), account, nearNames, ...closeOnly(others, name.display), ...(cut && { noneOf: read }),
      ...((body as { incomplete_results?: unknown }).incomplete_results === true && ![...repos.values()].some((r) => r.sameRepoName) && { timedOut: true as const }) };
  },
};

/** A part of an address as text. A badly written one stays as it is. */
function readable(part: string): string {
  try {
    return decodeURIComponent(part).replaceAll("_", " ");
  } catch {
    return part.replaceAll("_", " ");
  }
}

/** What a page at an address of the name shows in place of a page, or that it may be an offer. */
const notShown = (page: { title: string; url: URL }, name: Name): string | null =>
  (!isOwnHost(page.url.hostname, name.display) ? null : mayOffer(page, name.display, spellingsOf(name.display)) ? MAY_OFFER : refusedWhy(page.title, name.display, page.url.hostname));
/** What a search has met besides its answer: pages at addresses of the name, and offers of its domains. A longer name that is offered is as good as seen. */
function besides(items: { title: string; url: URL }[], name: Name, met = items): { seen?: string[]; offers?: Found[] } {
  const labels = spellingsOf(name.display);
  const longer = labels.flatMap(longerOf).flatMap((label) => items.flatMap((item) => { const offer = offerOf(item, label, [label]); return offer?.named ?? offer?.own ?? []; }));
  const seen = [...new Set([...ownHosts(met.map((i) => i.url), name.display), ...longer])];
  const offers = items.flatMap((item): Found[] => { const offer = offerOf(item, name.display, labels); return offer ? [{ title: titleOf(item.title, item.url), url: item.url.href, offer }] : []; });
  return { ...(seen.length > 0 && { seen }), ...(offers.length > 0 && { offers }) };
}

/** So many results from a single website mean that it was not the web that was searched. */
const ENOUGH_RESULTS = 5;

export const webMentions: Reader<Name, FactsOf["web"]> = {
  say: (name) => ({ text: `"${name.display.replaceAll('"', "")}" company, product or app`, count: MOST_ASKED }),
  read: (body, name) => {
    const items = listOf(body);
    if (items.length >= ENOUGH_RESULTS && new Set(items.map((i) => new URL(i.url).hostname)).size === 1) throw somethingElse();
    const facts: FactsOf["web"] = { site: null, entry: null, mentions: [], nearNames: 0 };
    const labels = spellingsOf(name.display);
    const left: { title: string; url: URL }[] = [];
    for (const item of items) {
      const url = new URL(item.url);
      const title = titleOf(item.title, url);
      const offer = offerOf({ title: item.title, url }, name.display, labels);
      // Not a part of it, such as a customer's page or the help pages.
      const isSite = isOwnHost(url.hostname, name.display) && url.hostname.replace(/^www\./, "").split(".")[0] === domainLabel(url.hostname);
      // Also at a part of it: a page to sign in there is a page.
      const refused = offer ? null : notShown({ title: item.title, url }, name);
      const link: Found = { title, url: url.href, ...(offer && { offer }), ...(refused && { refused }) };
      // A copy of the encyclopedia at another host has the same addresses and titles.
      const page = readable(url.pathname).match(/^\/wiki\/(.+) \(([^()]+)\)$/);
      const isEntry = page !== null && (/(^|\.)wikipedia\.org$/.test(url.hostname) || title.startsWith(`${page[1]} (${page[2]})`));
      if (isSite && !offer && !refused) facts.site ??= { title: url.hostname.replace(/^www\./, ""), url: `${url.origin}/` };
      if (isEntry && sameName(page[1]!, name.display) && namesHolder(page[2]!)) facts.entry ??= link;
      if (isSite || offer || refused || mentions(titleOf(item.whole, url), name.display) || projectAt(url, name.display)) facts.mentions.push(link);
      else {
        facts.nearNames++;
        left.push({ title: item.title, url });
      }
    }
    const { seen } = besides(items.map((i) => ({ title: i.title, url: new URL(i.url) })), name, left);
    return { ...facts, ...(seen && { seen }), ...closeOnly(items.flatMap((i) => rowsOfPage({ title: i.title, url: new URL(i.url) })), name.display) };
  },
};

// ---- A new question for a fact that a check could not get -------------------

const ASK_WEB: Record<CheckId, (quoted: string) => string> = {
  domains: (name) => name, legal: (name) => `${name} registered company`, companies: (name) => `${name} company official website`,
  code: (name) => `${name} open source project`, encyclopedia: (name) => `what is ${name}`, web: (name) => `pages about ${name}`,
};
export interface MissingInput { id: CheckId; name: Name }
/** The address whose use is asked about, when the registrar did not answer. */
const dotCom = (name: Name) => `${spellingsOf(name.display)[0] ?? ""}.com`;
export const missingQuestion = ({ id, name }: MissingInput): string => (id === "domains" ? `pages on ${dotCom(name)}` : ASK_WEB[id](`"${name.display.replaceAll('"', "")}"`));

/** Only a page on the name's own address, or one titled with exactly the name, is an answer. */
export const missingPage: Reader<MissingInput, { page: Found | null; seen?: string[]; offers?: Found[] }> = {
  say: (input) => ({ text: input.id === "domains" ? input.name.display : missingQuestion(input), count: 10, sites: [dotCom(input.name)] }),
  read: (body, { id, name }) => {
    const items = id === "domains" ? onlyOn(dotCom(name), listOf(body)) : listOf(body).map((item) => ({ ...item, url: new URL(item.url) }));
    const labels = spellingsOf(name.display);
    const pages = items.flatMap(({ title, url }): Found[] => {
      const offer = offerOf({ title, url }, name.display, labels);
      const refused = offer ? null : notShown({ title, url }, name);
      if (!refused && id !== "domains" && !titleIs(title, name.display) && !(id === "code" && projectAt(url, name.display) !== null)) return [];
      return [{ title: titleOf(title, url), url: url.href, ...(offer && { offer }), ...(refused && { refused }) }];
    });
    // A page that only offers the domain, or that nobody was shown, is told when there is no other.
    const page = pages.find((p) => !p.offer && !p.refused) ?? pages.find((p) => p.offer) ?? pages[0] ?? null;
    const { seen = [], offers = [] } = besides(items, name);
    // What stands in the page itself is not told twice.
    const [more, others] = [seen.filter((host) => page === null || host !== new URL(page.url).hostname), offers.filter((o) => o.url !== page?.url)];
    return { page, ...(more.length > 0 && { seen: more }), ...(others.length > 0 && { offers: others }) };
  },
};

// ---- Sites where a kind of thing is listed ---------------------------------

/** One example search. Only the hosts of its results matter, the best first. */
export const exampleHosts: Reader<{ text: string }, string[]> = {
  say: ({ text }) => ({ text, count: 10 }),
  read: (body) => listOf(body).map((item) => new URL(item.url).hostname),
};

// ---- Places the visitor chose, or that were found --------------------------

/** What a search result holds of the page's own text, whatever the service calls it. */
const textOf = (from: Record<string, unknown>): string => ["content", "text", "snippet", "description", "excerpt"].map((field) => from[field]).filter((value) => typeof value === "string").join("\n").slice(0, 2000);

/** `kind` is what the visitor is naming, when the place was found for it. Its titles are then read more strictly. */
export interface PlaceInput { name: Name; place: string; kind?: string | undefined }

/**
 * Keeps a page only when it is on the place and names the name as a whole word. An exact page
 * comes before one that only mentions it. One question per place: in a shared search, busy
 * sites push the others out (see NOTES.md).
 */
export const placePages: Reader<PlaceInput, PlaceFact> = {
  say: ({ name, place }, way) => ({ text: way.own && place === CODE_PLACE ? asOneName(name.display) : name.display, title: name.display.replaceAll(" ", "_"), sites: [place], count: 10 }),
  read: (body, { name, place, kind }, way) => {
    const own = way.own === true;
    const items = onlyOn(place, listOf(body));
    // What the site adds to the titles of its other pages says nothing about this one.
    const usual = kind === undefined ? [] : items.map((i) => partsOf(i.title)).filter(([first = ""]) => !sameName(first, name.display)).flatMap((parts) => parts.slice(1));
    const { seen, offers } = besides(items, name);
    const met = { ...(offers && { offers }), ...closeOnly(items.flatMap(({ title, url }) => rowsOnPlace({ title, url, place, kind })), name.display) };
    let exact: PlaceFact | null = null;
    let mentioned: PlaceFact | null = null;
    /** "Name Kind" tells more than any other page that only mentions the name. */
    let withKind: PlaceFact | null = null;
    for (const { title, whole, url, from } of items) {
      if (isSearchPage(url)) continue;
      const text = textOf(from);
      const titled = kind === undefined ? undefined : whatPageSays([title], url, { name: name.display, kind, place, usual, text });
      const fact = { page: { title: titleOf(title, url), url: url.href }, own, ...(titled && { titled }) };
      // The site's address may be a number, so a title of nothing but the name is enough.
      if (titled?.exact && mayHold(url, kind)) return { ...fact, exact: true, ...met };
      const quoted = kind !== undefined && isNameWithKind(title, name.display, kind, place, text);
      if (!quoted && isExactPage(title, url, name, place, kind)) {
        if (!titled) return { ...fact, exact: true, ...met };
        exact ??= { ...fact, exact: true };
      }
      // "Name by Maker" may be the name or a longer one. The page's own heading tells, so the page is read again.
      else if (!quoted && titled && isExactPage(title.replace(/\s+by\s.+$/i, ""), url, name, place, kind)) exact ??= { ...fact, exact: true };
      // The place's own name is left out of the address, or a site's own name would be found on it.
      else if (mentions(whole, name.display) || mentions(readableAddress(url, place), name.display)) {
        const only = { ...fact, exact: false, ...(titled && { titled: { ...titled, exact: false } }) };
        mentioned ??= only;
        if (quoted) withKind ??= only;
      }
    }
    const best = exact ?? withKind ?? mentioned;
    return { ...(best ?? { page: null, exact: false, own, ...(seen && { seen }) }), ...met };
  },
};

// ---- One more question about the kind of thing -------------------------------

export interface KindQuestion { name: Name; kind: string }
/** `exact`: the title is this name with nothing behind it but the site, the kind or a year. `past`: its text tells of the past only. */
export interface KindFound extends Link { site: string; exact: boolean; past?: true }
export const kindQuestion = ({ name, kind }: KindQuestion): string => `"${name.display.replaceAll('"', "")}" ${kind}`;

/** Only a page whose title is exactly this name, and that says itself that it is one of the kind. A list, a search or an article is no holder. */
export const kindPages: Reader<KindQuestion, { found: KindFound[]; results: number; seen?: string[]; offers?: Found[]; close?: CloseRow[] }> = {
  say: (input) => ({ text: kindQuestion(input), count: MOST_ASKED }),
  read: (body, { name, kind }) => {
    const items = listOf(body).map((item) => ({ ...item, url: new URL(item.url), site: wholeSite(new URL(item.url).hostname) }));
    const found = items.flatMap(({ title, url, site, from }): KindFound[] => {
      const text = textOf(from);
      if (!mayHold(url, kind) || LISTS_MEANINGS.test(text) || /\(disambiguation\)/i.test(title)) return [];
      const usual = items.filter((i) => i.site === site && i.url !== url).map((i) => partsOf(i.title)).filter(([first = ""]) => !sameName(first, name.display)).flatMap((parts) => parts.slice(1));
      const context = { name: name.display, kind, place: site, usual, text };
      const { exact } = whatPageSays([title], url, context);
      if ((!exact && !titleIs(title, name.display)) || !saysOneOf(title, context)) return [];
      return [{ title, url: url.href, site, exact, ...(timeOf(text, name.display) !== null && timeOf(text, name.display) !== "living" && { past: true as const }) }];
    });
    // One website is told once, by the page that says it most plainly.
    const best = [...found].sort((a, b) => Number(a.past ?? false) - Number(b.past ?? false) || Number(b.exact) - Number(a.exact));
    return { found: best.filter((page, i) => best.findIndex((other) => other.site === page.site) === i), results: items.length, ...besides(items, name), ...closeOnly(items.flatMap(({ title, url, from }) => rowsOfPage({ title, url, about: `${title} ${textOf(from).slice(0, 300)}` })), name.display) };
  },
};

// ---- Reading a found page again --------------------------------------------

/** `named`: the site's own service gave the thing exactly this name. */
export interface ReadBackInput extends PlaceInput { url: string; named: boolean }

const loadedBody = z.object({
  success: z.literal(true),
  data: z.object({
    markdown: z.string().nullish(),
    metadata: z.object({ statusCode: z.number(), title: z.union([z.string(), z.array(z.string())]).nullish(), url: z.string().nullish() }),
  }),
});

/** "example.com/page", by which a search can be limited. */
function withoutScheme(address: string): string {
  const { hostname, pathname } = new URL(address);
  return `${hostname.replace(/^www\./, "")}${pathname.replace(/\/$/, "")}`;
}
/** Of the query part only an "id" names the page. */
export const sameAddress = (a: string, b: string): boolean =>
  withoutScheme(a).toLowerCase() === withoutScheme(b).toLowerCase() && new URL(a).searchParams.get("id") === new URL(b).searchParams.get("id");

/** The service opens the page, not we. Only its headings, title, status and final address are asked for or used. */
export const loadedPage: Reader<ReadBackInput, ReadBackFacts> = {
  unread: (facts) => (!facts.works && facts.unread ? facts.why : undefined),
  say: ({ url, name }) => ({
    url, formats: ["markdown"], tags: ["h1"],
    text: name.display, sites: [withoutScheme(url)], count: 5, contents: { text: { maxCharacters: 500 }, maxAgeHours: 0 },
  }),
  read: (body, { name, place, named, url, kind }, way) => {
    if (bySearch(way)) {
      const page = listOf(body).find((item) => sameAddress(item.url, url));
      if (!page) throw unreadable("a search of the address gave no such page, which does not prove that the link is dead");
      const heading = typeof page.from.text === "string" ? page.from.text.split("\n").find((line) => line.trim())?.replace(/^#+\s*/, "").trim() : "";
      return judgeReadBack({ status: 200, url: page.url, title: page.title, whole: page.whole, heading: heading ?? "" }, name, place, named, kind, url);
    }
    const { markdown, metadata } = parse(loadedBody, body).data;
    return judgeReadBack({
      status: metadata.statusCode,
      url: metadata.url ?? "", // never the address we asked for: the page may have led elsewhere
      title: [metadata.title ?? ""].flat()[0] ?? "",
      heading: (markdown ?? "").split("\n").find((line) => line.trim())?.replace(/^#+\s*/, "").trim() ?? "",
    }, name, place, named, kind, url);
  },
};

// ---- Repository details --------------------------------------------------

export const repoDetails: Reader<{ path: string; now: number }, RepoFacts> = {
  say: ({ path }) => {
    const [owner, repo] = path.split("/");
    return { owner, repo };
  },
  read: (body, { now }) => repoFacts(parse(repoBody, body), now),
};

const startOf = (text: unknown): { start?: string } => {
  const start = typeof text === "string" ? text.replace(/^#+\s*/gm, "").trim().slice(0, 600) : "";
  return start === "" ? {} : { start };
};
/** The first page of a website, read the same way. What it says is judged where it is told, so the answer serves every name. */
export const pageAt: Reader<{ url: string }, PageAt> = {
  say: ({ url }) => ({ url, formats: ["markdown"], tags: ["h1"], text: withoutScheme(url), sites: [withoutScheme(url)], count: 5, contents: { text: { maxCharacters: 500 }, maxAgeHours: 0 } }),
  read: (body, { url }, way) => {
    if (bySearch(way)) {
      const page = listOf(body).find((item) => sameAddress(item.url, url));
      if (!page) throw unreadable("a search of the address gave no such page, which does not prove that there is none");
      return { status: 200, title: page.title, url: page.url, copy: true, ...startOf(page.from.text) };
    }
    const { markdown, metadata } = parse(loadedBody, body).data;
    if (!metadata.url) throw unreadable("the service did not say where the address leads");
    return { status: metadata.statusCode, title: [metadata.title ?? ""].flat()[0] ?? "", url: metadata.url, ...startOf(markdown) };
  },
};
