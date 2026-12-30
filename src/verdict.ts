/** Plain written rules. The same rules are in PLAN.md, in words. */
import { type Answer, CHECK_IDS, type CheckId, type FactsOf, type Link } from "./facts.ts";
import { madeFor } from "./code-project.ts";
import { hasNoPage, oneKind } from "./kind.ts";
import { isGame, TECH_WORDS } from "./meanings.ts";
import { domainLabel, projectName, sameName } from "./names.ts";
import { CODE_PLACE } from "./needs.ts";
import { countsForVerdict, projectAt } from "./place-rule.ts";
import { isOnPlace } from "./places.ts";

export interface Reason {
  level: "strong" | "clash" | "note";
  /** "places" is a website the visitor chose, or one found for what is being named; it is not one of the six checks. */
  check: CheckId | "places";
  /** What it means for the name, in two or three words. It says nothing about how good or big a holder is. */
  word: string;
  text: string;
  source: string;
  /** What the source leaves open. Nobody can act on it, so the page keeps it in the fold. */
  aside?: string;
}
const WORDS: Record<Reason["level"], string> = { strong: "Clearly in use", clash: "In use", note: "Note" };
const NOT_AVAILABLE = "Not available";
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
export interface Verdict {
  /** null means too little was answered to say anything. */
  label: typeof NO_MATCH | typeof FEW_USES | "Crowded" | "Avoid" | null;
  line: string;
  /** The exact uses that are remarks and no clash, each with its link. */
  uses: Link[];
  /** Belongs beside the verdict, wherever it is shown. */
  caution: string;
  /** The official searches, for a person to use. */
  trademarks: typeof TRADEMARK_SEARCHES;
  restsOn: number;
  of: number;
  reasons: Reason[];
  /** `resting` and `startsAgain` as in Failed. */
  missing: { check: CheckId; why: string; resting?: true; startsAgain?: string | null }[];
  cells: Record<CheckId, Cell>;
  notChecked: string[];
}

export const CAUTION = "Similar names and trademark registers were not checked.";
/** Each one was opened in a browser on 30 December 2026. */
export const TRADEMARK_SEARCHES: (Link & { note?: string })[] = [
  { title: "India", url: "https://tmrsearch.ipindia.gov.in/tmrpublicsearch/", note: "India's search asks for a one-time code, so we did not check it." },
  { title: "United States", url: "https://tmsearch.uspto.gov/search/search-information" },
  { title: "European Union", url: "https://euipo.europa.eu/eSearch/" },
];
export const NOT_CHECKED = [
  "Trademark registers are not searched.",
  "Similar names are not searched, only this exact one.",
  "Social media handles are not checked.",
  "App stores' own lists are not checked.",
  ".in domains are not checked, because the registrar's answer about them says nothing: even invented names come back as not available.",
  "\"Cannot be registered\" is the registrar's answer about a domain. It can also mean that the registrar could not confirm the domain just then.",
  "The legal register covers only firms with an LEI, a number mostly held by firms that trade on financial markets.",
];

const STRONG_STARS = 1000;
/** With fewer a project is somebody's own try, and tells nothing about who holds the name. */
const STARS_FOR_CLASH = 5;
/** So many separate websites must have a page for the name among their products or companies. */
const DIRECTORIES_FOR_STRONG = 3;
const PRODUCT_LIST = /^(?:products?|software|apps?|tools?)$/i;
const COMPANY_LIST = /^(?:compan(?:y|ies)|orgs?|organi[sz]ations?|startups?|vendors?|vendor[-_]listing)$/i;
const ENDINGS_FOR_CLASH = 3;
const PAGES_FOR_CLASH = 5;
const LEVELS = ["strong", "clash", "note"];
/** Who holds the name comes first, in this order; then domains, then everything else. */
const HOLDERS: Reason["check"][] = ["places", "companies", "legal", "encyclopedia", "code", "web"];
const TECH_TITLE = /\((?:[^()]*\b)?(?:software|apps?|application|website|web|search engine|internet|online|platform|operating system|programming|database|computing|technology)\b[^()]*\)$/i;

/** Only firms that make software have such pages. */
const SOFTWARE_PATH = /\/(?:download|docs|api|sdk|changelog)(?:\/|$)/i;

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

export function judge(answer: Answer): Verdict {
  const { checks, followUps } = answer;
  const found: (Reason & { place: number; lead: number })[] = [];
  /** `holder` is false for remarks that name nobody. `lead` is -1 for a page on a site found for the visitor, 0 for the main entry, 1 for the company on the name's .com. */
  interface More { holder?: boolean; word?: string; aside?: string | undefined; lead?: number }
  const add = (level: Reason["level"], check: Reason["check"], text: string, source: string, { holder = true, word, aside, lead = 2 }: More = {}) => {
    const place = check === "domains" ? HOLDERS.length : holder && HOLDERS.includes(check) ? HOLDERS.indexOf(check) : HOLDERS.length + 1;
    found.push({ level, check, word: word ?? WORDS[level], text, source, ...(aside && { aside }), place, lead });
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
  /** No service tells us a firm's trade, but a page of its own website may, by its title or its address. */
  const softwarePage = (domain: string) => facts("web")?.mentions.find((m) => {
    const url = new URL(m.url);
    return isOnPlace(url.hostname, domain) && (TECH_WORDS.test(m.title) || SOFTWARE_PATH.test(url.pathname));
  });
  const isNamed = (title: string) => sameName(title.replace(/ \([^()]*\)$/, ""), answer.name);

  for (const p of answer.places ?? []) {
    if (p.state === "failed" || !p.page) continue;
    if (p.kind !== undefined && countsForVerdict(p) && p.titled) {
      // The site was found for what the visitor is naming, so nothing says more than a page of exactly this name there.
      if (p.titled.exact) add("strong", "places", p.titled.kind ? `${p.place} already lists ${oneKind(p.kind)} called ${answer.name}` : `${p.place} has a page titled ${answer.name}`, p.page.url, { lead: -1 });
      else add("note", "places", `A page on ${p.place} has a longer or unclear title, so it does not count: "${p.page.title}"`, p.page.url);
    } else if (countsForVerdict(p)) add("clash", "places", `${p.place}, which you added, has a page for exactly this name, "${p.page.title}"`, p.page.url);
    else if (p.exact && p.readBack) {
      const why = p.readBack.state === "failed" ? `it could not be read again (${p.readBack.why})` : p.readBack.works ? "" : p.readBack.why;
      add("note", "places", `${p.place} was found to have a page "${p.page.title}", but it does not count, because ${why}`, p.page.url);
    } else add("note", "places", `A page on ${p.place} mentions the name, which does not count: "${p.page.title}"`, p.page.url);
  }

  /** Checks that answered, but not in full: they may hide a holder, so they do not count as done. */
  const partly: Partial<Record<CheckId, string>> = {};

  const domains = facts("domains")?.domains;
  if (domains) {
    const com = domains.find((d) => d.domain.endsWith(".com"));
    if (com?.state === "held") add("clash", "domains", `${com.domain} cannot be registered`, com.url, { word: NOT_AVAILABLE });
    if (!com || com.state === "unknown") partly.domains = `the registrar's answer about ${com?.domain ?? ".com"} says nothing`;
    const others = domains.filter((d) => d !== com && d.state === "held");
    if (others.length > 0) {
      const list = others.map((d) => d.domain).join(", ");
      add(others.length >= ENDINGS_FOR_CLASH ? "clash" : "note", "domains", `${list} cannot be registered`, others[0]!.url, { word: NOT_AVAILABLE });
    }
  }

  const legal = facts("legal");
  if (legal) {
    const active = legal.entities.filter((e) => e.active);
    const shown = active[0] ?? legal.entities[0];
    if (shown) {
      const more = (active.length || legal.entities.length) - 1;
      const text = `${shown.name}${shown.country && ` (${shown.country})`} is ${shown.active ? "an active" : "an inactive"} registered firm${more ? `, and ${more} more with this name` : ""}`;
      const aside = "The register does not say a firm's trade.";
      if (shown.active) add("clash", "legal", text, shown.url, { aside });
      else addUse("legal", text, shown.url, shown.name, { aside });
    }
    if (legal.total > legal.read) {
      if (!shown) partly.legal = `only the first ${legal.read} of ${legal.total} registered names containing the word were read`;
      add("note", "legal", `Only the first ${legal.read} of ${legal.total} registered names containing the word were read`, "https://search.gleif.org/", { holder: false });
    }
  }

  const heldCom = domains?.find((d) => d.domain.endsWith(".com") && d.state === "held");
  const activeFirm = legal?.entities.find((e) => e.active);
  /**
   * An encyclopedia entry about a thing that somebody makes or runs, an active registered firm and the .com that
   * cannot be registered, all with exactly this name. Each of the three alone is weak. Together they are one strong holder.
   */
  const together = activeFirm && heldCom && {
    text: `${activeFirm.name} is an active registered firm and ${heldCom.domain} cannot be registered`,
    aside: "The sources do not say whether the entry, the firm and the domain belong to the same owner.",
  };

  const entry = facts("encyclopedia")?.entry;
  if (entry?.kind === "organisation") {
    // The encyclopedia's main article under the bare name: known widely, so strong in any trade.
    if (entry.exact) add("strong", "encyclopedia", `${entry.title} is the encyclopedia's main entry for this name: ${entry.description || "an organisation or product, trade not stated"}`, entry.url, { lead: 0 });
    else add("clash", "encyclopedia", `The name leads to the encyclopedia entry ${entry.title}: ${entry.description}`, entry.url);
  } else if (entry?.kind === "common") {
    addUse("encyclopedia", "A common word with several meanings, so it is hard to own", entry.url, `${entry.title}, a word with several meanings`, { holder: false });
  } else if (entry && entry.kind !== "word") {
    const text = `${entry.exact ? "" : "The name leads to: "}${entry.title} is listed in the encyclopedia${entry.description && `: ${entry.description}`}`;
    if (entry.kind === "made" && entry.exact && together) {
      add("strong", "encyclopedia", `${text}. ${together.text}`, entry.url, { lead: 0, aside: together.aside });
    } else if (entry.kind === "made" || !entry.exact) add(entry.kind === "made" ? "clash" : "note", "encyclopedia", text, entry.url);
    else addUse("encyclopedia", text, entry.url, entry.title);
  } else if (entry) {
    const about = entry.description && `: ${entry.description}`;
    if (entry.exact) addUse("encyclopedia", `Already a word or subject${about}`, entry.url, entry.title, { holder: false });
    else add("note", "encyclopedia", `Leads to the subject ${entry.title}${about}`, entry.url, { holder: false });
  }
  const companies = facts("companies")?.companies ?? [];
  const onCom = companies.find((c) => c.domain.split(".").length === 2 && c.domain.endsWith(".com") && sameName(domainLabel(c.domain), answer.name));
  const { meanings } = followUps;
  if (meanings?.state === "failed") partly.encyclopedia = `the list of meanings could not be read: ${meanings.why}`;
  // Its stars may make it a strong holder.
  if (followUps.repo?.state === "failed") partly.code = `a project was found; ${followUps.repo.why}`;
  const webEntry = facts("web")?.entry?.url;
  /** The entry the web search found is also in the list, which says what it is. */
  let webEntryListed = false;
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
      if (m.url && samePage(m.url, entry?.url)) continue;
      const trade = m.description || (/\(.+\)$/.test(m.title) ? "" : "trade not stated");
      const text = `${m.title}${trade && `${trade.startsWith("(") ? " " : ", "}${trade}`}`;
      webEntryListed ||= (m.url !== null && samePage(m.url, webEntry)) || m.title === pageTitle(webEntry ?? null);
      // Software known well enough for the encyclopedia, with exactly this name. Where the bare name is another subject
      // and there is no list, the one entry titled "Name (company)" is the holder in any trade.
      const only = !meanings.page && !meanings.partly;
      const holds = exact && !m.past && !isGame(m);
      if ((m.tech || only) && holds) add("strong", "encyclopedia", text, url);
      // One firm and one domain can speak for one holder only, so not when a strong one is named already.
      else if (holds && !m.loose && together && !found.some((r) => r.check === "encyclopedia" && r.level === "strong")) {
        add("strong", "encyclopedia", `${text}. ${together.text}`, url, { aside: together.aside });
      }
      else if (m.past && exact) addUse("encyclopedia", `Listed as former or dated: ${text}`, url, m.title);
      else if (m.past) add("note", "encyclopedia", `Listed as former or dated: ${text}`, url);
      else add("clash", "encyclopedia", text, url, exact ? {} : { word: LONGER_NAME });
    }
    if (more > 0) add("note", "encyclopedia", `The encyclopedia lists ${more} more ${more === 1 ? "holder whose name begins" : "holders whose names begin"} with this one`, listUrl, { holder: false });
  }
  // What a search missed can only matter while it has shown no strong holder.
  if (meanings?.state === "answered" && meanings.partly && !found.some((r) => r.check === "encyclopedia" && r.level === "strong")) {
    partly.encyclopedia = "it was searched, not looked up, so other entries with this name may be missing";
  }

  if (companies.length > 0) {
    // On the name's own domain, whatever its ending, with a page that speaks of software.
    const inSoftware = companies.find((c) => sameName(domainLabel(c.domain), answer.name) && softwarePage(c.domain));
    const named = [...new Set([onCom, inSoftware].filter((c) => c !== undefined))];
    const shown = named.length > 0 ? named : [companies[0]!];
    const others = companies.length - shown.length;
    shown.forEach((c, i) => {
      const more = i === shown.length - 1 && others > 0 ? `, and ${others} more company ${others === 1 ? "record has" : "records have"} the name` : "";
      const page = softwarePage(c.domain);
      const trade = c === onCom && onComTrade ? `: ${onComTrade}` : "";
      const who = sameName(c.name, answer.name) ? `The company ${c.name}` : c.name;
      add(page && c === inSoftware ? "strong" : "clash", "companies", `${who} is on ${c.domain}${trade}${more}${page ? `; its own page "${page.title}" points to software` : ""}`, c.url,
        { lead: c === onCom ? 1 : 2, aside: page || trade ? undefined : "The source does not say a company's trade." });
    });
  }

  const web = facts("web");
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
      const text = `${nameless ? who : `${who}, a code project with this name,`} is ${details.life}, with ${details.stars.toLocaleString("en")} ${details.stars === 1 ? "star" : "stars"}, last changed ${details.pushedAt.slice(0, 10)}${found}`;
      const strong = details.stars >= STRONG_STARS && details.life === "alive";
      if (details.life === "abandoned") addUse("code", text, repo.url, repo.path);
      else if (details.stars < STARS_FOR_CLASH) addUse("code", `${text}; too few stars to count against the name`, repo.url, repo.path);
      else add(strong ? "strong" : "clash", "code", text, repo.url);
    }
  }
  if (helpers.length > 0) {
    const [first, ...more] = helpers;
    const known = entry?.exact && entry.kind !== "word" && entry.kind !== "common" ? entry.title
      : meanings?.state === "answered" ? meanings.shown.find((m) => m.exact && !m.past)?.title : undefined;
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
    add(known || onCom ? "strong" : "clash", "web", `The web search found ${copy ? `an encyclopedia page titled "${title}"` : `the encyclopedia entry ${web.entry.title}`}`, web.entry.url, { aside: known ? undefined : "The title of the entry does not say its trade." });
  }
  if (web?.site) {
    // One holder counts once: this domain may already be a clash above.
    const site = web.site.title;
    const counted = companies.some((c) => c.domain === site) || domains?.some((d) => d.domain === site && d.domain.endsWith(".com") && d.state === "held");
    add(counted ? "note" : "clash", "web", `The website ${site} has this name`, web.site.url);
  }
  const siteHost = web?.site && new URL(web.site.url).hostname;
  /** A website named after the product, such as its help pages, belongs to a holder counted above. */
  const namedSite = (host: string) => host === siteHost || sameName(domainLabel(host), answer.name);
  const elsewhere = (web?.mentions ?? []).filter((m) => !namedSite(new URL(m.url).hostname) && m.url !== web?.entry?.url && !samePage(m.url, entry?.url)
    && ![repo, ...helpers].some((r) => r && projectAt(new URL(m.url), answer.name)?.url.toLowerCase() === r.url.toLowerCase()));
  // Each website once. Pages alone may be about several holders; the company on the name's .com makes them one.
  const lists = new Map((web?.mentions ?? []).flatMap((m) => {
    const url = new URL(m.url);
    const as = isOnPlace(url.hostname, onCom?.domain ?? "") ? null : listedAs(url, answer.name);
    return as ? [[url.hostname, { ...m, as }] as const] : [];
  }));
  const [firstList] = lists.values();
  if (firstList && onCom && lists.size >= DIRECTORIES_FOR_STRONG && [...lists.values()].some((l) => l.as === "product")) {
    add("strong", "web", `${lists.size} websites have a product or company page for this name, for example "${firstList.title}"`, firstList.url);
  }
  const unsigned = "The source does not say who runs these pages.";
  // Pages about a common word say little about who holds it.
  // When the encyclopedia did not answer, the name may be such a word.
  const everyday = checks.encyclopedia.state === "failed" || entry?.kind === "word" || entry?.kind === "common";
  if (elsewhere.length < PAGES_FOR_CLASH) {
    for (const m of everyday ? [] : elsewhere) addUse("web", `The page "${m.title}" uses the name`, m.url, m.title, { aside: unsigned });
  } else {
    add(everyday ? "note" : "clash", "web", `${elsewhere.length} web pages use the name, for example "${elsewhere[0]!.title}"`, elsewhere[0]!.url, { holder: !everyday, aside: unsigned });
  }

  // The company on the name's own .com is never put below another holder. The verdict is "Avoid" already.
  if (found.some((r) => r.level === "strong")) for (const r of found) if (r.lead === 1) Object.assign(r, { level: "strong", word: WORDS.strong });
  // The strongest first; among equals who holds the name, then domains, then remarks. The visitor's own places lead their level.
  const reasons: Reason[] = found
    .sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || (a.level === "strong" ? a.lead - b.lead : 0) || a.place - b.place)
    .map(({ place: _place, lead: _lead, ...reason }) => reason);
  const missing = CHECK_IDS.flatMap((id) => {
    const result = checks[id];
    const why = result.state === "failed" ? result.why : partly[id];
    return why ? [{ check: id, why, ...(result.state === "failed" && result.resting && { resting: true as const, startsAgain: result.startsAgain ?? null }) }] : [];
  });
  const restsOn = CHECK_IDS.length - missing.length;
  const strong = reasons.filter((r) => r.level === "strong").length;
  const clashes = reasons.filter((r) => r.level === "clash");
  // A domain that is gone, and nobody known who uses the name, is no crowd. An entry in the encyclopedia and a website
  // of this name are findings too, even where they are only remarks. A failed check may hide a holder.
  const ownWebsite = web?.site || web?.entry || web?.mentions.some((m) => sameName(domainLabel(new URL(m.url).hostname), answer.name));
  const onlyDomains = missing.length === 0 && clashes.length > 0 && clashes.every((r) => r.check === "domains") && !entry && companies.length === 0 && !ownWebsite;

  // Many weak holders make a name crowded. Only a strong one makes it one to avoid.
  // A failed check may hide a holder, so the best verdict needs every one of them.
  const label = strong > 0 ? "Avoid" : onlyDomains ? FEW_USES : clashes.length > 0 ? "Crowded" : missing.length > 0 ? null : uses.length > 0 ? FEW_USES : NO_MATCH;
  const usesFound = `${uses.length} exact ${uses.length === 1 ? "use" : "uses"}`;
  const answered = missing.length === 0 ? `All ${CHECK_IDS.length} checks answered.` : `${restsOn} of ${CHECK_IDS.length} checks answered in full.`;
  const crowded = missing.length > 0 ? "At least Crowded" : "Crowded";
  const said =
    label === null ? `No verdict: ${unconfirmed(missing)} could not be confirmed${uses.length > 0 ? `, but ${usesFound} ${uses.length === 1 ? "was" : "were"} found` : ""}`
    : onlyDomains && uses.length === 0 ? `${FEW_USES}: ${clashes[0]!.text}, and no user of the name was found${answer.places?.some((p) => p.state === "answered" && p.page) ? " by the six checks" : ""}`
    : label === FEW_USES ? `${usesFound} found, too few for Crowded${onlyDomains ? `, and ${clashes[0]!.text}` : ""}`
    : label === "Avoid" && reasons[0]!.check === "places" ? `${label}, because ${reasons[0]!.text}`
    : label !== "Crowded" ? label
    : clashes.every((r) => r.check === "places") ? `${crowded}, because ${clashes[0]!.text}`
    : crowded;
  // The visitor's places are no part of the six, so what failed there is said beside them.
  const places = answer.places ?? [];
  const unread = places.filter((p) => p.state === "failed").map((p) => p.place);
  const unproven = places.filter((p) => p.state === "answered" && p.readBack?.state === "failed").map((p) => p.place);
  const without = places.filter((p) => p.kind !== undefined && hasNoPage(p)).map((p) => p.place);
  const beside = [
    ...(without.length > 0 ? [`No page with exactly this name was found on ${spoken(without)}.`] : []),
    ...(unread.length > 0 ? [`${spoken(unread)} could not be checked.`] : []),
    ...(unproven.length > 0 ? [`The ${unproven.length === 1 ? "page" : "pages"} found on ${spoken(unproven)} could not be read again.`] : []),
  ];
  const line = [`${said}.`, answered, ...beside].join(" ");
  const cells = Object.fromEntries(CHECK_IDS.map((id) => [id, { ...cellOf(id, answer, reasons, missing), ...answeredBy(id, answer) }])) as Verdict["cells"];
  return { label, line, uses, caution: CAUTION, trademarks: TRADEMARK_SEARCHES, restsOn, of: CHECK_IDS.length, reasons, missing, cells, notChecked: NOT_CHECKED };
}

const SPOKEN: Record<CheckId, string> = {
  domains: "domains", legal: "registered firms", encyclopedia: "the encyclopedia", companies: "companies", code: "code projects", web: "web pages",
};
/** "domains, companies and web pages" */
const spoken = (all: string[]): string => all.join(", ").replace(/, ([^,]*)$/, " and $1");
export const unconfirmed = (missing: Verdict["missing"]): string => spoken(missing.map((m) => SPOKEN[m.check]));

/** Read from the record of the run, never assumed. */
function answeredBy(id: CheckId, { checks, ran }: Answer): Pick<Cell, "service" | "insteadOf"> {
  if (checks[id].state === "failed") return {};
  const call = ran.find((r) => r.step === "call" && r.part === id && r.outcome === "ok");
  const before = call?.step === "call" ? (call.switchedFrom ?? call.leftAlone?.service) : undefined;
  return { service: checks[id].service, ...(before && { insteadOf: before }) };
}

/** The strongest thing found in one check. A failure is always in the text. */
function cellOf(id: CheckId, { checks }: Answer, reasons: Reason[], missing: Verdict["missing"]): Cell {
  const own = reasons.filter((r) => r.check === id).sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level));
  const [top] = own;
  const failed = missing.find((m) => m.check === id)?.why;
  const unknown = (text: string, source: string | null = null): Cell => ({ state: "unknown", word: "Could not check", text, source });
  if (failed && (!top || top.level === "note")) return unknown(failed);
  if (id === "domains" && checks.domains.state === "answered") {
    const { domains } = checks.domains.facts;
    const com = domains.find((d) => d.domain.endsWith(".com"));
    if (top?.level === "clash") return { state: "clash", word: top.word, text: `${domains.filter((d) => d.state === "held").map((d) => d.domain).join(", ")} cannot be registered`, source: top.source };
    if (com?.state !== "free") return unknown("the registrar's answer about .com says nothing", com?.url ?? null);
    return { state: "free", word: "Free", text: `${com.domain} is free`, source: com.url };
  }
  if (!top) return { state: "none", word: "No holder found", text: "", source: null };
  const more = own.filter((r) => r.level !== "note").length - 1;
  const text = `${top.text}${more > 0 ? `, and this check found ${more} more ${more === 1 ? "use" : "uses"}` : ""}${failed ? `; ${failed}` : ""}`;
  return { state: top.level, word: top.word, text, source: top.source };
}
