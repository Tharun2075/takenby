/** Plain written rules. The same rules are in PLAN.md, in words. */
import { type Answer, CHECK_IDS, type CheckId, type FactsOf, type Link } from "./facts.ts";
import { TECH_WORDS } from "./meanings.ts";
import { domainLabel, projectName, sameName } from "./names.ts";
import { countsForVerdict } from "./place-rule.ts";
import { isOnPlace } from "./places.ts";

export interface Reason {
  level: "strong" | "clash" | "note";
  /** "places" is a website the visitor chose; it is not one of the six checks. */
  check: CheckId | "places";
  text: string;
  source: string;
}
/** What one check comes down to, for its tile and for the shortlist. */
export interface Cell {
  /** "free" is a free .com; "none" is no holder found; "unknown" is could not check, wholly or in part. */
  state: "strong" | "clash" | "note" | "free" | "none" | "unknown";
  text: string;
  source: string | null;
  /** The service that answered in this run, and the one that failed before it. */
  service?: string;
  insteadOf?: string;
}
/** The best verdict. It says what was looked for, and never that a name is free to use. */
export const NO_MATCH = "No exact match found";
export interface Verdict {
  /** null means too little was answered to say anything. */
  label: typeof NO_MATCH | "Crowded" | "Avoid" | null;
  line: string;
  /** Belongs beside the verdict, wherever it is shown. */
  caution: string;
  /** The official searches, for a person to use. */
  trademarks: typeof TRADEMARK_SEARCHES;
  restsOn: number;
  of: number;
  reasons: Reason[];
  missing: { check: CheckId; why: string }[];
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
const ENDINGS_FOR_CLASH = 3;
const PAGES_FOR_CLASH = 5;
const LEVELS = ["strong", "clash", "note"];
/** Who holds the name comes first, in this order; then domains, then everything else. */
const HOLDERS: Reason["check"][] = ["places", "companies", "legal", "encyclopedia", "code", "web"];
/** A game is another trade than software for work, even if both are programs. */
const GAME = /\bgame\)$|\bgames?\b(?! (?:developer|publisher|studio|engine|compan|platform|console|maker))/i;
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
  const found: (Reason & { place: number })[] = [];
  /** `holder` is false for remarks that name nobody. */
  const add = (level: Reason["level"], check: Reason["check"], text: string, source: string, holder = true) => {
    const place = check === "domains" ? HOLDERS.length : holder && HOLDERS.includes(check) ? HOLDERS.indexOf(check) : HOLDERS.length + 1;
    found.push({ level, check, text, source, place });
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
    if (countsForVerdict(p)) add("clash", "places", `Because of the site you added: ${p.place} has a page for exactly this name, "${p.page.title}"`, p.page.url);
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
    if (com?.state === "held") add("clash", "domains", `${com.domain} cannot be registered`, com.url);
    if (!com || com.state === "unknown") partly.domains = `the registrar's answer about ${com?.domain ?? ".com"} says nothing`;
    const others = domains.filter((d) => d !== com && d.state === "held");
    if (others.length > 0) {
      const list = others.map((d) => d.domain).join(", ");
      add(others.length >= ENDINGS_FOR_CLASH ? "clash" : "note", "domains", `${list} cannot be registered`, others[0]!.url);
    }
  }

  const legal = facts("legal");
  if (legal) {
    const active = legal.entities.filter((e) => e.active);
    const shown = active[0] ?? legal.entities[0];
    if (shown) {
      const more = (active.length || legal.entities.length) - 1;
      const text = `${shown.name}${shown.country && ` (${shown.country})`} is ${shown.active ? "an active" : "an inactive"} registered firm${more ? `, and ${more} more with this name` : ""}; the register does not say its trade`;
      add(shown.active ? "clash" : "note", "legal", text, shown.url);
    }
    if (legal.total > legal.read) {
      if (!shown) partly.legal = `only the first ${legal.read} of ${legal.total} registered names containing the word were read`;
      add("note", "legal", `Only the first ${legal.read} of ${legal.total} registered names containing the word were read`, "https://search.gleif.org/", false);
    }
  }

  const entry = facts("encyclopedia")?.entry;
  if (entry?.kind === "organisation") {
    // The encyclopedia's main article under the bare name: known widely, so strong in any trade.
    if (entry.exact) add("strong", "encyclopedia", `${entry.title} is the encyclopedia's main entry for this name: ${entry.description || "an organisation or product, trade not stated"}`, entry.url);
    else add("clash", "encyclopedia", `The name leads to the encyclopedia entry ${entry.title}: ${entry.description}`, entry.url);
  } else if (entry?.kind === "common") {
    add("note", "encyclopedia", "A common word with several meanings, so it is hard to own", entry.url, false);
  } else if (entry && entry.kind !== "word") {
    const text = `${entry.exact ? "" : "The name leads to: "}${entry.title} is listed in the encyclopedia${entry.description && `: ${entry.description}`}`;
    const com = domains?.find((d) => d.domain.endsWith(".com") && d.state === "held");
    const firm = legal?.entities.find((e) => e.active);
    // Each of the three alone is weak. Together, about a thing that somebody makes or runs, they are one strong holder.
    if (entry.kind === "made" && entry.exact && firm && com) {
      add("strong", "encyclopedia", `${text}. ${firm.name} is an active registered firm and ${com.domain} cannot be registered`, entry.url);
    } else add(entry.kind === "made" ? "clash" : "note", "encyclopedia", text, entry.url);
  } else if (entry) {
    add("note", "encyclopedia", `${entry.exact ? "Already a word or subject" : `Leads to the subject ${entry.title}`}${entry.description && `: ${entry.description}`}`, entry.url, false);
  }
  const { meanings } = followUps;
  if (meanings?.state === "failed") partly.encyclopedia = `the list of meanings could not be read: ${meanings.why}`;
  // Its stars may make it a strong holder.
  if (followUps.repo?.state === "failed") partly.code = `a project was found; ${followUps.repo.why}`;
  const webEntry = facts("web")?.entry?.url;
  /** The entry the web search found is also in the list, which says what it is. */
  let webEntryListed = false;
  if (meanings?.state === "answered" && meanings.page) {
    let { more } = meanings;
    for (const m of meanings.shown) {
      const exact = m.exact || isNamed(pageTitle(m.url));
      // Another trade under a longer name matters little: it stays in the tile and is counted here.
      if (!m.tech && !exact) {
        more++;
        continue;
      }
      const url = m.url ?? meanings.page.url;
      // One holder counts once: this page may already be named by another check.
      if (m.url && samePage(m.url, entry?.url)) continue;
      const trade = m.description || (/\(.+\)$/.test(m.title) ? "" : "trade not stated");
      const text = `${m.title}${trade && `${trade.startsWith("(") ? " " : ", "}${trade}`}`;
      webEntryListed ||= m.url !== null && samePage(m.url, webEntry);
      // Software known well enough for the encyclopedia, with exactly this name.
      if (m.tech && exact && !m.past && !GAME.test(m.title) && !GAME.test(m.description)) add("strong", "encyclopedia", text, url);
      else if (m.past) add("note", "encyclopedia", `Listed as former or dated: ${text}`, url);
      else add("clash", "encyclopedia", text, url);
    }
    if (more > 0) add("note", "encyclopedia", `The encyclopedia lists ${more} more ${more === 1 ? "holder whose name begins" : "holders whose names begin"} with this one`, meanings.page.url, false);
  }

  const companies = facts("companies")?.companies ?? [];
  if (companies.length > 0) {
    const onCom = companies.find((c) => c.domain === domains?.find((d) => d.domain.endsWith(".com"))?.domain);
    // On the name's own domain, whatever its ending, with a page that speaks of software.
    const inSoftware = companies.find((c) => sameName(domainLabel(c.domain), answer.name) && softwarePage(c.domain));
    const shown = inSoftware ?? onCom ?? companies[0]!;
    const others = companies.length - 1;
    const more = others > 0 ? `, and ${others} more ${others === 1 ? "company uses" : "companies use"} the name` : "";
    const page = softwarePage(shown.domain);
    const trade = page ? `its own page "${page.title}" points to software` : "the source does not say its trade";
    add(inSoftware ? "strong" : "clash", "companies", `The company ${shown.name} is on ${shown.domain}${more}; ${trade}`, shown.url);
  }

  const code = facts("code");
  const repo = code?.repos[0];
  if (repo) {
    const details = followUps.repo?.state === "answered" ? followUps.repo : null;
    if (!repo.sameRepoName) {
      const [owner, project] = repo.path.split("/");
      add("note", "code", `The GitHub account ${owner} has this name; its project ${project} has another`, `https://github.com/${owner}`);
    } else if (!details) {
      add("clash", "code", `${projectName(repo.path)} has this name`, repo.url);
    } else {
      const text = `${projectName(repo.path)} is ${details.life}, with ${details.stars.toLocaleString("en")} stars, last changed ${details.pushedAt.slice(0, 10)}`;
      const strong = details.stars >= STRONG_STARS && details.life === "alive";
      add(details.life === "abandoned" ? "note" : strong ? "strong" : "clash", "code", text, repo.url);
    }
  } else if (code?.account) {
    add("note", "code", `The GitHub account ${code.account.title} has this name`, code.account.url);
  }

  const web = facts("web");
  if (web?.entry && !webEntryListed) {
    const title = pageTitle(web.entry.url);
    const known = TECH_TITLE.test(title);
    add(known ? "strong" : "clash", "web", `The web search found the encyclopedia entry ${web.entry.title}${known ? "" : "; its trade is not stated"}`, web.entry.url);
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
  const elsewhere = (web?.mentions ?? []).filter((m) => !namedSite(new URL(m.url).hostname) && m.url !== web?.entry?.url && !samePage(m.url, entry?.url));
  if (elsewhere.length >= PAGES_FOR_CLASH) {
    // Pages about a common word say little about who holds it.
    // When the encyclopedia did not answer, the name may be such a word.
    const everyday = checks.encyclopedia.state === "failed" || entry?.kind === "word" || entry?.kind === "common";
    add(everyday ? "note" : "clash", "web", `${elsewhere.length} web pages use the name, for example "${elsewhere[0]!.title}"; the source does not say who runs them`, elsewhere[0]!.url, !everyday);
  }

  /** What counts on the visitor's own places comes before everything else. */
  const group = (r: Reason & { place: number }) => (r.check === "places" && r.level !== "note" ? -1 : Math.max(0, r.place - HOLDERS.length + 1));
  const reasons: Reason[] = found
    .sort((a, b) => group(a) - group(b) || LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.place - b.place)
    .map(({ place: _place, ...reason }) => reason);
  const missing = CHECK_IDS.flatMap((id) => {
    const result = checks[id];
    const why = result.state === "failed" ? result.why : partly[id];
    return why ? [{ check: id, why }] : [];
  });
  const restsOn = CHECK_IDS.length - missing.length;
  const strong = reasons.filter((r) => r.level === "strong").length;
  const clashes = reasons.filter((r) => r.level === "clash");

  // Many weak holders make a name crowded. Only a strong one makes it one to avoid.
  // A failed check may hide a holder, so the best verdict needs every one of them.
  const label = strong > 0 ? "Avoid" : clashes.length > 0 ? "Crowded" : missing.length === 0 ? NO_MATCH : null;
  const rests = `rests on ${restsOn} of ${CHECK_IDS.length} checks`;
  const crowded = missing.length > 0 ? "At least Crowded" : "Crowded";
  const line =
    label === null ? `No verdict: ${unconfirmed(missing)} could not be confirmed (${rests})`
    : label !== "Crowded" ? `${label}, ${rests}`
    : clashes.every((r) => r.check === "places") ? `${crowded} because of the site you added: ${clashes[0]!.text.replace(/^[^:]*: /, "")} (${rests})`
    : `${crowded}, ${rests}`;
  const cells = Object.fromEntries(CHECK_IDS.map((id) => [id, { ...cellOf(id, answer, reasons, missing), ...answeredBy(id, answer) }])) as Verdict["cells"];
  return { label, line, caution: CAUTION, trademarks: TRADEMARK_SEARCHES, restsOn, of: CHECK_IDS.length, reasons, missing, cells, notChecked: NOT_CHECKED };
}

const SPOKEN: Record<CheckId, string> = {
  domains: "domains", legal: "registered firms", encyclopedia: "the encyclopedia", companies: "companies", code: "code projects", web: "web pages",
};
/** "domains, companies and web pages" */
export const unconfirmed = (missing: Verdict["missing"]): string =>
  missing.map((m) => SPOKEN[m.check]).join(", ").replace(/, ([^,]*)$/, " and $1");

/** Read from the record of the run, never assumed. */
function answeredBy(id: CheckId, { checks, ran }: Answer): Pick<Cell, "service" | "insteadOf"> {
  if (checks[id].state === "failed") return {};
  const call = ran.find((r) => r.step === "call" && r.part === id && r.outcome === "ok");
  return { service: checks[id].service, ...(call?.step === "call" && call.switchedFrom && { insteadOf: call.switchedFrom }) };
}

/** The strongest thing found in one check. A failure is always in the text. */
function cellOf(id: CheckId, { checks }: Answer, reasons: Reason[], missing: Verdict["missing"]): Cell {
  const own = reasons.filter((r) => r.check === id).sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level));
  const [top] = own;
  const failed = missing.find((m) => m.check === id)?.why;
  if (failed && (!top || top.level === "note")) return { state: "unknown", text: failed, source: null };
  if (id === "domains" && checks.domains.state === "answered" && top?.level !== "clash") {
    const com = checks.domains.facts.domains.find((d) => d.domain.endsWith(".com"));
    if (com?.state !== "free") return { state: "unknown", text: "the registrar's answer about .com says nothing", source: com?.url ?? null };
    return { state: "free", text: `${com.domain} is free`, source: com.url };
  }
  if (!top) return { state: "none", text: "", source: null };
  const more = own.filter((r) => r.level !== "note").length - 1;
  const text = `${top.text}${more > 0 ? `, and ${more} more` : ""}${failed ? `; ${failed}` : ""}`;
  return { state: top.level, text, source: top.source };
}
