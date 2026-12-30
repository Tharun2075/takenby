/** Plain written rules. The same rules are in PLAN.md, in words. */
import { type Answer, CHECK_IDS, type CheckId, type FactsOf } from "./facts.ts";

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
}
export interface Verdict {
  /** null means too little was answered to say anything. */
  label: "Clear" | "Crowded" | "Avoid" | null;
  line: string;
  restsOn: number;
  of: number;
  reasons: Reason[];
  missing: { check: CheckId; why: string }[];
  cells: Record<CheckId, Cell>;
  notChecked: string[];
}

export const NOT_CHECKED = [
  "Trademarks are not checked.",
  "Social media handles are not checked.",
  "App stores' own lists are not checked.",
  "The legal register covers only firms with an LEI, a number mostly held by firms that trade on financial markets.",
];

const STRONG_STARS = 1000;
const CLASHES_FOR_AVOID = 4;
const ENDINGS_FOR_CLASH = 3;
const PAGES_FOR_CLASH = 5;
const CHECKS_FOR_CLEAR = 5;
const LEVELS = ["strong", "clash", "note"];
/** Who holds the name comes first, in this order; then domains, then everything else. */
const HOLDERS: Reason["check"][] = ["companies", "legal", "encyclopedia", "code", "web"];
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
  /** Set when an answer is too incomplete for the word Clear. */
  let unsure = false;

  const domains = facts("domains")?.domains;
  if (domains) {
    const com = domains.find((d) => d.domain.endsWith(".com"));
    if (com?.state === "held") add("clash", "domains", `${com.domain} cannot be registered`, com.url);
    if (!com || com.state === "unknown") unsure = true;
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
      const text = `${shown.name}${shown.country && ` (${shown.country})`} is ${shown.active ? "an active" : "an inactive"} registered firm${more ? `, and ${more} more with this name` : ""}`;
      add(shown.active ? "clash" : "note", "legal", text, shown.url);
    }
    if (legal.total > legal.read) {
      if (!shown) unsure = true;
      add("note", "legal", `Only the first ${legal.read} of ${legal.total} registered names containing the word were read`, "https://search.gleif.org/", false);
    }
  }

  const entry = facts("encyclopedia")?.entry;
  if (entry?.kind === "organisation") {
    if (entry.exact) add("strong", "encyclopedia", `${entry.title} has an encyclopedia entry: ${entry.description || "an organisation or product"}`, entry.url);
    else add("clash", "encyclopedia", `The name leads to the encyclopedia entry ${entry.title}: ${entry.description}`, entry.url);
  } else if (entry?.kind === "common") {
    add("note", "encyclopedia", "A common word with several meanings, so it is hard to own", entry.url, false);
  } else if (entry) {
    add("note", "encyclopedia", `${entry.exact ? "Already a word or subject" : `Leads to the subject ${entry.title}`}${entry.description && `: ${entry.description}`}`, entry.url, false);
  }
  const { meanings } = followUps;
  // Unread meanings may hide a holder, so the word Clear is not allowed.
  if (meanings?.state === "failed") unsure = true;
  const webEntry = facts("web")?.entry?.url;
  /** The entry the web search found is also in the list, which says what it is. */
  let webEntryListed = false;
  if (meanings?.state === "answered" && meanings.page) {
    let { more } = meanings;
    for (const m of meanings.shown) {
      // Another trade under a longer name matters little: it stays in the tile and is counted here.
      if (!m.tech && !m.exact) {
        more++;
        continue;
      }
      const url = m.url ?? meanings.page.url;
      // One holder counts once: this page may already be named by another check.
      if (m.url && samePage(m.url, entry?.url)) continue;
      const text = `${m.title}${m.description && `${m.description.startsWith("(") ? " " : ", "}${m.description}`}`;
      const alsoOnWeb = m.url !== null && samePage(m.url, webEntry);
      webEntryListed ||= alsoOnWeb;
      if (alsoOnWeb && !m.past) add("strong", "encyclopedia", text, url);
      else if (m.past) add("note", "encyclopedia", `Listed as former or dated: ${text}`, url);
      else add("clash", "encyclopedia", text, url);
    }
    if (more > 0) add("note", "encyclopedia", `The encyclopedia lists ${more} more ${more === 1 ? "holder whose name begins" : "holders whose names begin"} with this one`, meanings.page.url, false);
  }

  const companies = facts("companies")?.companies ?? [];
  if (companies.length > 0) {
    const onCom = companies.find((c) => c.domain === domains?.find((d) => d.domain.endsWith(".com"))?.domain);
    const shown = onCom ?? companies[0]!;
    const more = companies.length > 1 ? `, and ${companies.length - 1} more companies use the name` : "";
    add(onCom ? "strong" : "clash", "companies", `The company ${shown.name} is on ${shown.domain}${more}`, shown.url);
  }

  const code = facts("code");
  const repo = code?.repos[0];
  if (repo) {
    const details = followUps.repo?.state === "answered" ? followUps.repo : null;
    if (!details) {
      add("clash", "code", `The code project ${repo.path} has this name`, repo.url);
    } else {
      const text = `The code project ${repo.path} is ${details.life}, with ${details.stars.toLocaleString("en")} stars, last changed ${details.pushedAt.slice(0, 10)}`;
      const strong = details.stars >= STRONG_STARS && repo.sameRepoName && details.life === "alive";
      add(details.life === "abandoned" ? "note" : strong ? "strong" : "clash", "code", text, repo.url);
    }
  } else if (code?.account) {
    add("note", "code", `The GitHub account ${code.account.title} has this name`, code.account.url);
  }

  const web = facts("web");
  if (web?.entry && !webEntryListed) add("strong", "web", `The web search found the encyclopedia entry ${web.entry.title}`, web.entry.url);
  if (web?.site) {
    // One holder counts once: this domain may already be a clash above.
    const site = web.site.title;
    const counted = companies.some((c) => c.domain === site) || domains?.some((d) => d.domain === site && d.domain.endsWith(".com") && d.state === "held");
    add(counted ? "note" : "clash", "web", `The website ${site} has this name`, web.site.url);
  }
  // A page on a chosen place is a note to look at. It can only weigh as one more web page.
  // "No page found" adds nothing here, so it can never improve the verdict.
  const onPlaces = (answer.places ?? []).flatMap((p) => (p.state === "answered" && p.page ? [{ ...p.page, place: p.place }] : []));
  for (const page of onPlaces) add("note", "places", `A page on ${page.place} uses the name: "${page.title}"`, page.url);
  const siteHost = web?.site && new URL(web.site.url).hostname;
  const pages = new Map([...(web?.mentions ?? []), ...onPlaces].map((page) => [page.url, page]));
  const byOthers = [...pages.values()].filter((m) => new URL(m.url).hostname !== siteHost && m.url !== web?.entry?.url);
  if (byOthers.length >= PAGES_FOR_CLASH) {
    // Pages about a common word say little about who holds it.
    const everyday = entry?.kind === "word" || entry?.kind === "common";
    add(everyday ? "note" : "clash", "web", `${byOthers.length} web pages by others use the name, for example "${byOthers[0]!.title}"`, byOthers[0]!.url, !everyday);
  }

  const group = (r: { place: number }) => Math.max(0, r.place - HOLDERS.length + 1);
  const reasons: Reason[] = found
    .sort((a, b) => group(a) - group(b) || LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.place - b.place)
    .map(({ place: _place, ...reason }) => reason);
  const missing = CHECK_IDS.flatMap((id) => {
    const result = checks[id];
    if (result.state === "failed") return [{ check: id, why: result.why }];
    if (id === "encyclopedia" && meanings?.state === "failed") return [{ check: id, why: `the list of meanings could not be read: ${meanings.why}` }];
    return [];
  });
  const restsOn = CHECK_IDS.length - missing.length;
  const strong = reasons.filter((r) => r.level === "strong").length;
  const clashes = reasons.filter((r) => r.level === "clash").length;
  const mayBeClear = !unsure && domains !== undefined && legal !== null && restsOn >= CHECKS_FOR_CLEAR;

  const label = strong > 0 || clashes >= CLASHES_FOR_AVOID ? "Avoid" : clashes > 0 ? "Crowded" : mayBeClear ? "Clear" : null;
  const rests = `rests on ${restsOn} of ${CHECK_IDS.length} checks`;
  const line =
    label === null ? `No verdict: too little could be confirmed (${rests})`
    : label === "Crowded" && missing.length > 0 ? `At least Crowded, ${rests}`
    : `${label}, ${rests}`;
  const cells = Object.fromEntries(CHECK_IDS.map((id) => [id, cellOf(id, answer, reasons, missing)])) as Verdict["cells"];
  return { label, line, restsOn, of: CHECK_IDS.length, reasons, missing, cells, notChecked: NOT_CHECKED };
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
