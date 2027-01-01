/**
 * The short lines of the page that tell what is inside a closed part and what failed there, and the saved examples of the
 * first screen. All of it is read from the record of a run. The page and the server both run this file, so it uses nothing
 * that only one of them has.
 */
import { cameBack, noRouteSaid, notAsked } from "./place-said.ts";
import type { AskedAgain, Answer, CallRow, CheckId, FactsOf, KindPage, LeiAsked, Part, PlaceResult, RanRow, SearchRow, SitesResult, SourceRead } from "./facts.ts";
import { hasNoPage, isTitledWithKind, isUnsure, oneKind, talkSaid } from "./kind.ts";
import type { Known, Next } from "./known.ts";
import { isOnPlace } from "./places.ts";
import type { StepResult } from "./server.ts";
import type { Shortlist } from "./shortlist.ts";
import { wholeSite } from "./sites.ts";
import { ROUTER_DOWN } from "./told.ts";

export const SPOKEN: Record<CheckId, string> = {
  domains: "domains", legal: "the company register", encyclopedia: "the encyclopedia", companies: "companies", code: "code projects", web: "web pages",
};
/** The headings of the tiles. */
export const TITLES: Record<CheckId, string> = {
  domains: "Domains", legal: "Company register", encyclopedia: "Encyclopedia", companies: "Companies", code: "Code projects", web: "Web mentions",
};
/** "domains, companies and web pages" */
const spoken = (all: string[]): string => all.join(", ").replace(/, ([^,]*)$/, " and $1");
/** What the step looks at, in a sentence that says that it was not looked at. */
export const SITES_FOR_IT = "the websites where such things are listed";
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What is missing: no service was asked, it was asked and there is no answer, or only a part of the answer is there. */
export interface Gap { what: string; how: "unasked" | "failed" | "partly" }

// ---- Calls that failed ----------------------------------------------------

/** A call that got no usable answer from its service, and what came after it. */
export interface Failure {
  service: string; part: Part; place?: string; how: "timed out" | "refused" | "not run" | "gave no usable answer" | "failed"; caused?: true;
  /** It was the router's search for a service, and this was used in its place. */
  search?: "pinned" | "other";
  /** "again": its next try answered. Otherwise the service that took over, or null when none did. */
  then: string | null;
  /** Failed calls in the same run. */
  of: number;
}
/** Never sent, because of our own limits. Another service may still have answered. */
const UNSENT = new Set(["budget", "busy", "paused"]);
/** The same for the first try of a call that has an answer: a 404 for a page asked by its title is one. */
const NO_FAILED_TRY = new Set([...UNSENT, "ok", "not_found"]);
const howOf = (outcome: string): Failure["how"] => (outcome === "timeout" ? "timed out" : outcome === "auth" ? "refused" : outcome === "out_of_credits" ? "not run" : "failed");
/** Calls of this run, or of another check of the same name that was waited for. A saved answer is no call. */
const callsIn = (ran: RanRow[], parts?: Part[]) => ran.filter((r): r is CallRow => r.step === "call" && r.source !== "saved" && (!parts || parts.includes(r.part)));

/** What answered the same question after this call: another service, or the same one asked once more for an answer that was cut short. */
function answeredAfter(row: CallRow, calls: CallRow[]): CallRow | undefined {
  const later = calls.slice(calls.indexOf(row) + 1).filter((r) => r.part === row.part && r.place === row.place && r.about === row.about);
  const [next] = later;
  if (row.outcome === "unreadable" && next?.outcome === "ok" && next.service === row.service && !/cut short/.test(next.note)) return next;
  return later.find((r) => r.outcome === "ok" && r.switchedFrom);
}
/** `rans` holds what ran for each name, so that one name's answer never stands for another's. */
export function failuresIn(rans: RanRow[][], parts?: Part[]): Failure[] {
  const all = rans.flatMap((ran) => {
    const calls = callsIn(ran, parts);
    const failedLive = (row: CallRow) => calls.some((r) => r.source === "live" && r.outcome !== "ok" && r.routeId === row.routeId);
    const searches = ran.flatMap((row): Omit<Failure, "of">[] => {
      const bad = row.step === "search" && row.source === "live" && (!parts || parts.includes(row.part)) ? row.attempts.find((a) => a.outcome !== "ok") : undefined;
      if (row.step !== "search" || !bad) return [];
      const about = { service: "Produck’s search", part: row.part, ...(row.place && { place: row.place }), how: howOf(bad.outcome) };
      return [row.attempts.at(-1)!.outcome === "ok" ? { ...about, then: "again" } : { ...about, search: row.pinnedBecause ? "pinned" : "other", then: row.pinnedBecause ? "the service written in our code" : "another search" }];
    });
    return [...searches, ...calls.flatMap((row): Omit<Failure, "of">[] => {
      const about = { service: row.service, part: row.part, ...(row.place && { place: row.place }), ...(row.caused && { caused: true as const }) };
      const [first] = row.attempts;
      if (row.outcome === "ok") return first && !NO_FAILED_TRY.has(first.outcome) ? [{ ...about, how: howOf(first.outcome), then: "again" }] : [];
      // A call that two questions share is one call.
      if (UNSENT.has(row.outcome) || (row.source === "shared" && (!row.service || failedLive(row)))) return [];
      const next = answeredAfter(row, calls);
      return [{ ...about, how: cameBack(row) ? "gave no usable answer" : howOf(row.outcome), then: next ? (next.service === row.service ? "again" : next.service) : null }];
    })];
  });
  return all.map((f) => ({ ...f, of: all.length }));
}
export const firstFailure = (ran: RanRow[]): Failure | null => failuresIn([ran])[0] ?? null;

const SEEKING = "the searches for websites";
/** Every question that was put and that nobody answered, sent or not. */
export function unansweredIn(rans: RanRow[][], parts?: Part[]): Gap[] {
  return rans.flatMap((ran) => {
    const calls = callsIn(ran, parts);
    return calls.filter((row) => row.outcome !== "ok" && !answeredAfter(row, calls)).map(({ part, place, outcome }): Gap => ({
      what: part === "sites" ? SEEKING : part === "places" ? place! : part === "readback" || (part === "kind" && place) ? `the page on ${place}` : part === "com" ? `the page at ${place}` : part === "kind" || part === "register" || part === "registry" || part === "lei" ? PART_SAID[part] : part === "variants" ? "longer .com names" : SPOKEN[part === "meanings" ? "encyclopedia" : part === "repo" ? "code" : (part as CheckId)],
      how: UNSENT.has(outcome) || outcome === "out_of_credits" ? "unasked" : part === "meanings" || part === "repo" || part === "readback" || part === "sites" || part === "com" || part === "kind" || part === "register" || part === "registry" || part === "lei" ? "partly" : "failed",
    }));
  });
}

const DOING: Record<Part, string> = {
  domains: "looking up domains", variants: "looking up longer .com names", legal: "asking the company register", encyclopedia: "reading the encyclopedia", meanings: "reading the encyclopedia's list of meanings",
  companies: "looking up companies", code: "looking for code projects", repo: "reading a code project's details", web: "looking for web pages", places: "searching a site", readback: "reading a page", sites: "looking for websites", com: "reading the page at the .com", kind: "asking about the kind of thing", register: "reading the UK company register", registry: "reading the .com registry", lei: "reading GLEIF as a page", close: "looking up close spellings",
};
/** ["One call failed.", "firecrawl timed out reading the page on a.example. Its second try answered."] */
export function failedSaid({ service, part, place, how, caused, search, then, of }: Failure): [string, string] {
  const doing = place && part === "places" ? `searching ${place}` : place && (part === "readback" || part === "kind") ? `reading the page on ${place}` : place && part === "com" ? `reading the page at ${place}` : DOING[part];
  const what = how === "timed out" ? `timed out ${doing}` : how === "refused" ? `refused us when ${doing}` : how === "not run" ? `was not run when ${doing}` : how === "gave no usable answer" ? `${how} when ${doing}` : `failed when ${doing}`;
  const after = then === "again" ? "Its second try answered." : search ? `${then![0]!.toUpperCase()}${then!.slice(1)} was used instead.` : then ? `${then} took over.` : "No other service answered.";
  return [of === 1 ? "One call failed." : `${of} calls failed. The first:`, `${service} ${what}${caused ? ", because we made it fail on purpose" : ""}. ${after}`];
}

/** "1 service refused, tavily answered": only failures after which there was an answer. The others leave a gap, which is named. */
function mendedSaid(failures: Failure[]): string[] {
  const groups = Map.groupBy(failures.filter((f) => f.then !== null), (f) => `${f.caused ?? false} ${f.how} ${f.then === "again"} ${f.search ?? ""}`);
  return [...groups.values()].map((same) => {
    const { how, caused, search, then } = same[0]!;
    const again = then === "again";
    const by = spoken([...new Set(same.map((f) => f.then!))]);
    if (search) return `${count(same.length, "search for a service", "searches for a service")} ${how}, ${by} was used`;
    const after = again ? `${same.length === 1 ? "its second try" : "their second tries"} answered` : `${by} ${caused ? "took over" : "answered"}`;
    const what = caused ? `${count(same.length, "failure")} we caused on purpose` : again || same.length > 1 || how === "not run" ? `${count(same.length, "call")} ${how === "refused" || how === "not run" ? `${same.length === 1 ? "was" : "were"} ${how}` : how}` : `1 service ${how}`;
    return `${what}, ${after}`;
  });
}
/** "2 could not be checked: companies and web pages" */
function gapsCounted(gaps: Gap[]): string[] {
  return (["unasked", "failed", "partly"] as const).flatMap((how) => {
    const some = [...new Set(gaps.filter((g) => g.how === how).map((g) => g.what))];
    if (some.length === 0) return [];
    return [`${some.length} ${how === "unasked" ? `${some.length === 1 ? "was" : "were"} not checked` : how === "failed" ? "could not be checked" : "could not be checked in full"}: ${spoken(some)}`];
  });
}
/** `none` only when every call behind the line was answered, and at the first try. */
function whatFailed(gaps: Gap[], failures: Failure[], none: string, sites?: SitesOf): string {
  const lost = sites?.of !== undefined && sites.words ? sites.words.length - sites.of : 0;
  // Missing in full and in part is said once, and so are the searches for websites.
  const once = gaps.filter((gap, i) => gaps.findIndex((g) => g.what === gap.what) === i && !(gap.what === SEEKING && (lost > 0 || sites?.state === "failed")));
  return [...(lost > 0 ? [`${lost} of the ${sites!.words!.length} searches for websites got no answer`] : []), ...gapsCounted(once), ...mendedSaid(failures)].join(", ") || none;
}

// ---- The order in a tile ---------------------------------------------------

/** The addresses of what a check found: `first` with the one that weighs most in front, `last` what holds nothing, such as a plain word. */
export interface Weights { first: string[]; last: string[] }
/** The lines of a tile, the strongest first. What was not weighed stays in its order, before what holds nothing. */
export function byWeight<T>(lines: T[], urlOf: (line: T) => string | null | undefined, { first, last }: Weights): T[] {
  const place = (line: T) => {
    const url = urlOf(line) ?? "";
    return first.includes(url) ? first.indexOf(url) : last.includes(url) ? Infinity : first.length;
  };
  return lines.map((line) => ({ line, at: place(line) })).sort((a, b) => (a.at === b.at ? 0 : a.at - b.at)).map(({ line }) => line);
}

// ---- The closed lines -----------------------------------------------------

/** "Six basic checks: none failed" */
export function basicLine({ verdict, checks, followUps, ran }: Pick<Answer, "checks" | "followUps" | "ran"> & { verdict?: { missing: { check: CheckId; notRun?: true }[] } }): string {
  const { repo, meanings, sameKind, variants } = followUps;
  // With a verdict it is said there what is missing. Without one it is read from the answers.
  const partly = new Set<CheckId>(verdict ? verdict.missing.map((m) => m.check)
    : [...(repo?.state === "failed" ? ["code" as const] : []), ...(meanings?.state === "failed" || sameKind?.state === "failed" ? ["encyclopedia" as const] : [])]);
  const gaps = (Object.keys(SPOKEN) as CheckId[]).flatMap((id): Gap[] => {
    const check = checks[id];
    if (check.state === "failed") return [{ what: SPOKEN[id], how: check.notRun ? "unasked" : "failed" }];
    return partly.has(id) ? [{ what: SPOKEN[id], how: "partly" }] : [];
  });
  if (variants?.state === "failed") gaps.push({ what: "longer .com names", how: "failed" });
  // A second source has answered the check after its own service failed. Then only the register that is missing is named, or how it answered.
  const { legal } = checks;
  const asPage = followUps.lei?.state === "answered";
  const isMissing = legal.state === "answered" && legal.facts.unread !== undefined;
  if (isMissing) gaps.push({ what: "GLEIF", how: "failed" });
  const unanswered = unansweredIn([ran], BASIC).filter((gap) => gap.what !== SPOKEN.legal || !(isMissing || asPage));
  const failed = whatFailed([...gaps, ...unanswered], failuresIn([ran], BASIC), asPage ? "" : "none failed");
  return `Six basic checks: ${[failed, ...(asPage ? ["GLEIF answered only as a page"] : [])].filter(Boolean).join(", ")}`;
}
export const BASIC: Part[] = ["domains", "variants", "legal", "encyclopedia", "meanings", "companies", "code", "repo", "web"];
/** With the searches that found the websites. */
const ON_SITES: Part[] = ["places", "readback", "sites"];

/** What comes after the checks: the page at the .com, the question about the kind of thing, the second sources and the close names. */
export type Late = Pick<Answer["followUps"], "com" | "kindAsked" | "uk" | "lei" | "registry" | "close">;
/** The pages of exactly this name among it, by their hosts. The one at the .com has the name in its title, those to `look` at do not count, for a reason. */
function lateHosts({ com, kindAsked }: Late): { com: string[]; look: string[]; counts: string[] } {
  const own = com?.state === "answered" && com.from !== "companies" && com.holder ? [com.domain, hostOf(com.url)] : [];
  const pages = kindAsked?.state === "answered" ? kindAsked.pages : [];
  const of = (is: (page: KindPage) => boolean) => pages.filter(is).map((p) => hostOf(p.url)).filter((host) => !own.includes(host));
  return { com: own, look: of((p) => p.state === "look" && p.exact === true), counts: of((p) => p.state === "counts") };
}
/** "the one at the .com and one worth a look", for behind "no page with exactly this name was found, apart from". Empty when there is none. */
export function besideChecks(late: Late): { apart: string; hasLook: boolean; inDoubt?: string } {
  const { com, look } = lateHosts(late);
  const page = late.com;
  // A page of which the title says only that domains are traded names nobody, and it is a page all the same.
  const inDoubt = page?.state === "answered" && page.from === "page" && page.says === "unclear" ? page.domain : "";
  return { ...(inDoubt && { inDoubt }), apart: [...(com.length > 0 ? ["the one at the .com"] : []), ...(look.length > 0 ? [`${look.length === 1 ? "one" : look.length} worth a look`] : [])].join(" and "), hasLook: look.length > 0 };
}
/** The websites on which our own search found no page, and where one of these pages stands all the same. */
export function foundLater(places: PlaceResult[], late: Late): string[] {
  const { com, look, counts } = lateHosts(late);
  return places.filter((p) => hasNoPage(p) && [...com, ...look, ...counts].some((host) => isOnPlace(host, p.place))).map((p) => p.place);
}

type SiteState = "exact" | "kind" | "mentions" | "unconfirmed" | "none" | "unchecked";
export interface SiteFound { site: string; state: SiteState; url: string | null }
function stateOf(p: PlaceResult, name: string, kind: string): SiteState {
  if (p.state === "failed") return "unchecked";
  if (!p.page) return "none";
  if (isTitledWithKind(p, name, kind)) return "kind";
  if (isUnsure(p)) return "mentions";
  return p.readBack?.state === "answered" && p.readBack.works ? "exact" : "unconfirmed";
}
/** What the example says behind the name of a site. */
export const siteSaid = ({ state }: SiteFound): string => ({
  exact: "page with exactly this name", kind: "a page has the name and the kind in its title, look yourself", mentions: "a page there mentions the name, look yourself",
  unconfirmed: "a page with this name, not confirmed", none: "no page with exactly this name found", unchecked: "could not be checked",
})[state];
const ORDER: SiteState[] = ["exact", "unconfirmed", "kind", "mentions", "none", "unchecked"];
/** The sites that were searched, those with the name first. */
export const sitesFrom = ({ places = [], name, kind = "" }: Pick<Answer, "places" | "name" | "kind">): SiteFound[] => places
  .map((p) => ({ site: p.place, state: stateOf(p, name, kind), url: p.state === "answered" ? (p.page?.url ?? null) : null }))
  .sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state));

/** "The name on 3 sites: 2 pages with exactly this name; 1 service refused, tavily answered" */
export function chosenLine({ places = [], sites, name, kind = "", ran, followUps = {} }: Pick<Answer, "places" | "sites" | "name" | "kind" | "ran"> & { followUps?: Late }): string {
  const states = places.map((p) => stateOf(p, name, kind));
  const of = (state: SiteState) => states.filter((s) => s === state).length;
  const pages = ([["exact", "page with exactly this name", "pages with exactly this name"], ["unconfirmed", "page with this name, not confirmed", "pages with this name, not confirmed"],
    ["kind", "page titled with the name and the kind", "pages titled with the name and the kind"], ["mentions", "page that mentions it", "pages that mention it"]] as const)
    .flatMap(([state, one, many]) => (of(state) > 0 ? [count(of(state), one, many)] : []));
  const found = pages.length > 0 ? pages.join(", ") : of("none") > 0 ? `no page with exactly this name found${foundLater(places, followUps).length > 0 ? " by this search" : ""}` : "";
  const gaps = places.flatMap((p): Gap[] => (p.state === "failed" ? [{ what: p.place, how: p.notRun ? "unasked" : "failed" }]
    : p.readBack?.state === "failed" ? [{ what: `the page on ${p.place}`, how: "partly" }] : []));
  return `The name on ${count(places.length, "site")}: ${[found, whatFailed([...gaps, ...unansweredIn([ran], ON_SITES)], failuresIn([ran], ON_SITES), "no call failed", sites)].filter(Boolean).join("; ")}`;
}

/** What is missing for any of the names. */
const gapsOf = ({ names, unanswered }: Compared, unsought: Gap | null): Gap[] => [
  ...names.flatMap((n) => [
    ...n.missing.map((m): Gap => ({ what: SPOKEN[m.check], how: m.notRun ? "unasked" : n.cells[m.check].service === undefined ? "failed" : "partly" })),
    ...(n.places ?? []).flatMap((p): Gap[] => (p.state === "failed" ? [{ what: p.place, how: p.notRun ? "unasked" : "failed" }] : p.readBack?.state === "failed" ? [{ what: `the page on ${p.place}`, how: "partly" }] : [])),
  ]), ...(unsought ? [unsought] : []), ...unanswered];
type Compared = Pick<Shortlist, "names" | "top" | "failures" | "unanswered">;
const unsoughtIn = (sites?: { kind: string; state: string; notRun?: true; /** So many of the searches for `words` were answered. */ of?: number; words?: string[] }): Gap | null =>(sites?.state === "failed" ? { what: `websites for “${sites.kind}”`, how: sites.notRun ? "unasked" : "failed" } : null);
export type SitesOf = Parameters<typeof unsoughtIn>[0];

/** "Veltromi has weaker conflicts than the others", or which are level. Said only when every check answered for every name. */
export function resultOf(names: string[], top: string[]): string {
  if (top.length === 0) return "no winner";
  const others = names.filter((n) => !top.includes(n));
  const than = others.length === 1 ? others[0] : "the others";
  return top.length === 1 ? `${top[0]} has weaker conflicts than ${than}` : `${spoken(top)} are level${others.length > 0 ? `, with weaker conflicts than ${than}` : ""}`;
}
/** The closed line of a comparison. */
export function comparedLine(list: Compared, saved: boolean, sites?: SitesOf): string {
  const { names, top, failures } = list;
  const result = saved && top.length === 1 && names.length > 2 ? `${top[0]} has the weakest conflicts` : resultOf(names.map((n) => n.name), top);
  return `${saved ? "Saved comparison of" : "Compared"} ${names.length} names: ${result}, ${whatFailed(gapsOf(list, unsoughtIn(sites)), failures, "no check failed", sites)}`;
}
/** The closed line of its table. `places` is the number of websites in it. */
export const sideLine = (list: Compared, places: number, sites?: SitesOf): string =>
  `Side by side: 6 checks${places > 0 ? ` and ${count(places, "site")}` : ""} for ${list.names.length} names, ${whatFailed(gapsOf(list, unsoughtIn(sites)), list.failures, "none failed", sites)}`;

/** How many results a search is asked for. The company service takes no number and gives at most as many. */
export const MOST_ASKED = 10;
/** What a tile says when nothing has the name. A full list goes on behind what we read, so then it says how far that was. */
export const noProject = ({ noneOf }: FactsOf["code"]): string =>
  (noneOf ? `None of the first ${noneOf} projects found has exactly this name.` : "The code search listed no project with exactly this name.");
/** `late`: a page of this name has come after the checks, so it is said that this search did not find it. */
export const noPage = ({ nearNames: n }: FactsOf["web"], late = false): string => `${n >= MOST_ASKED ? `None of the first ${n} pages` : "No page"} found${late ? " by this search" : ""} has exactly this name in its title.`;
/** What became of the usual company service, when its spare was asked. One that was left alone has not failed. */
export const usualSaid = (waits: boolean): string => (waits ? "the usual service had asked us to wait, so it was not asked" : "the usual service failed");
export const noCompany = ({ nearNames: n, spare, usualWaits }: FactsOf["companies"]): string => (spare ? `No company with exactly this name found here. T${usualSaid(usualWaits === true).slice(1)}, and this one searches by meaning and may miss companies.` : n >= MOST_ASKED ? `None of the first ${n} companies found has exactly this name.` : "We found no company with exactly this name.");

export const newQuestion = ({ beside, notAsked: unasked }: AskedAgain): string => (unasked ? "A new question was to be asked, but it was not" : beside ? "As little time was left, we asked a new question at the same time" : "So we asked a new question");
/** A list that came back full, without the name in the part we read, is read only in part. It may stand further down. */
export const codeCut = ({ noneOf, timedOut, account }: FactsOf["code"]): string | null => (account ? null : timedOut ? "the code search ran out of time, so its list is not complete" : noneOf ? `of the code projects, only the first ${noneOf} were read` : null);
export const companiesCut = ({ companies, nearNames: n, spare, usualWaits }: FactsOf["companies"]): string | null => (companies.length > 0 ? null : spare ? `${usualSaid(usualWaits === true)}, and the one asked in its place may miss some` : n >= MOST_ASKED ? `of the companies, only the first ${n} were read` : null);
/** A search of the web has no end, so it is never called whole or cut. Its tile says how far it was read. */
export const webRead = ({ mentions, nearNames: near }: FactsOf["web"]): string => {
  const n = mentions.length + near;
  return n === 0 ? "The search gave no result." : mentions.length === 0 && n >= MOST_ASKED ? "" : `${count(n, "result")} ${n === 1 ? "was" : "were"} read.`;
};

/** Under the advice, when nobody said what is being named. Not while such a search would be refused: then it would be false. */
export const sayKind = ({ kind, places, saved, resting, known = false }: { kind: string; places: number; saved: boolean; resting: boolean; /** A kind was read from a source, and stands above this line. */ known?: boolean }): string =>
  (kind || places > 0 || saved || resting ? "" : known ? "Not naming that? Choose another kind." : "Say what you are naming, and we also look for the websites of that kind to check.");

/** A sentence whose sources are links: the text of each link, and where it leads. */
export type Piece = string | { text: string; url: string };
const says = ({ source }: Known): Piece => ({ text: new URL(source).hostname.replace(/^www\./, ""), url: source });
/**
 * Quotes what a source says of a holder, and tells which words of it are searched with. So it is true even when the words
 * were read wrongly, and it says nothing of what the visitor is naming.
 */
export function knownSaid(name: string, { known, also, level, starts, why }: Next): Piece[] {
  if (level) return ["Two holders of this name stand equally high. ", says(known), ` says of one: “${known.says}”. `, says(also!), ` says of the other: “${also!.says}”. We read two different kinds of things, so we did not look for websites by ourselves.`];
  return [
    `On ${name}, `, says(known), ` says: “${known.says}”. `, starts ? `With the words “${known.kind}” from it we also look for websites that list such things.`
      : `The words to search with are “${known.kind}”. We did not look at ${SITES_FOR_IT}, because ${why}.`,
    ...(also ? [" Something else has this name too, and ", says(also), ` says of it: “${also.says}”.`] : []),
  ];
}
/** What was asked to find websites, when none came up. */
const noSites = (sites: Extract<SitesResult, { state: "answered" }>): string => {
  const { kind, words, of } = sites;
  const talk = talkSaid(sites);
  return `We searched the web for ${spoken(words.map((word) => `“${kind} called ${word}”`))} and picked out no website that lists such things.${of < words.length ? ` Only ${of} of the ${words.length} searches got an answer.` : ""}${talk && ` ${talk}`}`;
};
/** What the record says of the search for websites: that it brought none that lists such things, or which ones we did not search. Empty when there is nothing to say. */
export const seekingSaid = (sites: SitesResult | null | undefined): string => (sites?.state !== "answered" ? ""
  : sites.sites.length === 0 ? `${noSites(sites)} That does not mean that nobody uses the name.` : talkSaid(sites));
const STAYS = "The advice stays as it is.";
/** The same line without that sentence, for when something after the step has changed the advice. */
export const withoutStays = (said: string): string => (said.endsWith(` ${STAYS}`) ? said.slice(0, -STAYS.length - 1) : said);
/** What came of it. It is said once, and read aloud. `ran` is the record of the check. */
export function stepSaid(name: string, { sites, places, changed, verdict }: Pick<StepResult, "sites" | "places" | "changed"> & { verdict?: Pick<StepResult["verdict"], "shown"> }, ran: RanRow[], followUps: Late = {}): string {
  const talk = talkSaid(sites) && `${talkSaid(sites)} `;
  if (changed) return `${changed.by.text}. ${changedSaid(changed)}${talk && ` ${talk.trim()}`}`;
  if (sites.state === "failed") return `We could not look for the websites: ${sites.why}. ${STAYS}`;
  if (sites.sites.length === 0) return `${noSites(sites)} That does not mean that nobody uses ${name}. ${STAYS}`;
  // Nothing found and nothing missing: in one line what was searched, and what that does not say.
  // The websites are named there only when nothing at all was found. Beside a finding they would read like one; they stand in their own part below.
  if (places.every((p) => stateOf(p, name, sites.kind) === "none") && sites.of === sites.words.length) return verdict?.shown === "No exact page found"
    ? `We searched ${spoken(places.map((p) => p.place))} for ${name} and found no page with exactly this name. That does not mean that nobody uses it there. ${talk}${STAYS}`
    : `We searched the websites found for “${sites.kind}” too, and that changed nothing. That does not mean that nobody uses ${name} there. ${talk}${STAYS}`;
  return `${chosenLine({ places, sites, name, kind: sites.kind, ran, followUps })}. ${talk}${STAYS}`;
}
export const STEP_STOPPED = `The search for the websites stopped before it was done. ${STAYS}`;

/**
 * Kinds that take one press, under that line. Only those for which a real check found websites: the first two are the
 * saved runs, the third is in tests/fixtures/font-visit.json, the last in NOTES.md, ninth session.
 */
export const KINDS_TO_PRESS = ["Board game", "Python package", "Font", "Knitting pattern"];

/** The one search that was made while the visitor watched: how long it took and what came of it. */
export function anewSaid({ anew, searchedAt, old }: Pick<SearchRow, "anew" | "searchedAt" | "old">, clock: (iso: string) => string, moment: (iso: string) => string): string | null {
  if (!anew) return null;
  const { came, ms, offered = 0, chosen, before, joined } = anew;
  const asked = `${joined ? "Used a search of Produck's that was already under way" : "Asked Produck's search during this check"}, ${(ms / 1000).toFixed(1)} s`;
  if (came === "used") return `${asked}: ${count(offered, "route")} offered, ${chosen} chosen, ${chosen === before ? "as before" : `where it was ${before} before`}.`;
  const why = { late: "no answer yet", failed: "it failed", empty: "no route in it fits", paid: "what fits first there would have been a paid lookup" }[came];
  return `${asked}: ${why}, so its answer of ${old ? moment(searchedAt) : clock(searchedAt)} was used.`;
}

/** When the router's search was asked for what. Two searches made at different times are two sentences, each with its own time. */
export function searchedSaid(row: Pick<SearchRow, "source" | "old" | "searchedAt" | "asked" | "beside" | "underWay">, clock: (iso: string) => string, moment: (iso: string) => string): string[] {
  const said = ({ source, old, searchedAt, asked, failed, underWay }: NonNullable<SearchRow["beside"]>) => {
    const goals = asked.map((goal) => `“${goal}”`).join(" and ");
    if (underWay) return `Used a search of the router that another check had just begun, for ${goals}${failed ? ", without an answer" : ""}`;
    const when = source === "live" ? "in this run" : old ? `on ${moment(searchedAt)} (used for at most 6 hours)` : failed ? `at ${clock(searchedAt)}` : `at ${clock(searchedAt)} (kept for 10 minutes)`;
    return `Asked the router's search ${when} for ${goals}${failed ? ", without an answer" : ""}`;
  };
  return [said(row), ...(row.beside ? [said(row.beside)] : [])];
}

/** A saved answer in the record. In a check that the page finished by itself a search may have come before it. */
export const savedSaid = ({ service, part, place }: CallRow, before: RanRow[]): string =>
  `Saved answer from ${service}, at most a day old. ${before.some((r) => r.step === "search" && r.part === part && r.place === place) ? "It was not called" : "Nothing was searched or called"} for it in this run`;
/** Why the next service was asked, from what became of the one before it. */
export function whySwitched(from: string, before: RanRow[], { part, place, about }: CallRow): string {
  const row = before.findLast((r): r is CallRow => r.step === "call" && r.service === from && r.part === part && r.place === place && r.about === about);
  return row && notAsked(row) ? `${from} was not asked` : row && cameBack(row) ? `${from} gave no usable answer` : `${from} failed`;
}
/** The time of saved answers. When they are of several times, it is that of the oldest, and is called so. */
export function savedFrom(times: string[], moment: (iso: string) => string): string {
  const [oldest, ...newer] = [...times].sort();
  return oldest ? `Saved answers${newer.some((iso) => moment(iso) !== moment(oldest)) ? ", the oldest" : ""} from ${moment(oldest)}, your time.` : "";
}
/** For a call that did not come from the search, though the search found others. */
export const LAST_RESORT = "This route is written down in our code as the last resort";

/** A saved record keeps the reason as it was written. We put this one more exactly since, and the page shows that. */
export const todays = (why: string) => (why === "needs an account we have not connected" ? "this route of theirs needs an account; others of the same service may not" : why);
/** The reasons of src/planner.ts, as sentences about one route and about several. */
const ABOUT_ROUTES: [RegExp, one: string, several: string][] = [
  [/^this route of theirs needs an account; others of the same service may not$/, "The route found needs an account of its own, so we did not call it; others of the same service may not", "The routes found need an account of their own, so we did not call them; others of the same services may not"],
  [/^a better match from this service was chosen$/, "A better match from the same service was chosen", "A better match from the same service was chosen"],
  [/^its description (.+)$/, "The description of the route found $1", "The descriptions of the routes found $1"],
  [/^its address is (.+)$/, "The address of the route found is $1", "The addresses of the routes found are $1"],
  [/^its address holds (.+)$/, "The address of the route found holds $1", "The addresses of the routes found hold $1"],
  [/^its answer has (.+)$/, "The answer of the route found has $1", "The answers of the routes found have $1"],
  [/^the check of code projects asks this route already$/, "The check of code projects asks the route found already, so it was not taken a second time", "The check of code projects asks the routes found already, so they were not taken a second time"],
  [/^it (.+)$/, "The route found $1", "The routes found $1"],
  [/^does not (.+)$/, "The route found does not $1", "The routes found do not $1"],
  [/^also requires (.+)$/, "The route found also requires $1", "The routes found also require $1"],
];
const CLOSED = "none of its routes answers without an account";
const NO_ROUTE = "the search inside this service returned no route for our question";
const UNREAD = "its description could not be read";
const BY_CODE = "the check of code projects asks this route already";
const serviceOf = (routeId: string) => routeId.split(":")[0]!;
/** One sentence for each reason, with all services it holds for, in the order in which they came. */
export function passedSaid(passed: SearchRow["passedOver"]): string[] {
  return [...Map.groupBy(passed, (p) => todays(p.why))].map(([why, all]) => {
    const services = [...Map.groupBy(all, (p) => serviceOf(p.routeId))];
    const names = spoken(services.map(([service, routes]) => (routes.length > 1 ? `${service} (${routes.length} routes)` : service)));
    if (why === CLOSED) return `${services.length > 1 ? "Each needs" : "Needs"} an account of its own, so we did not call it: ${names}`;
    if (why === NO_ROUTE) return `The search inside ${services.length > 1 ? "each of them" : "it"} returned no route for our question: ${names}`;
    for (const [reason, one, several] of ABOUT_ROUTES) if (reason.test(why)) return `${why.replace(reason, all.length > 1 ? several : one)}: ${names}`;
    return `${why}: ${names}`;
  });
}
/** Those that the router ranked before the chosen one, each with its first reason. */
export function passedBefore({ pinnedBecause, picked: [chosen], servicesFound, passedOver }: Pick<SearchRow, "picked" | "servicesFound" | "passedOver"> & { pinnedBecause?: string | null }): string[] {
  if (pinnedBecause || !chosen) return [];
  const before = servicesFound.slice(0, servicesFound.indexOf(chosen.service));
  const told = before.flatMap((service) => {
    const own = passedOver.filter((p) => serviceOf(p.routeId) === service);
    return own.filter((p) => p.why === own[0]!.why);
  });
  const untold = before.filter((service) => !told.some((p) => serviceOf(p.routeId) === service));
  return [...passedSaid(told), ...(untold.length > 0 ? [`No reason is in the record: ${spoken(untold)}`] : [])];
}

// ---- What ran, in sentences ------------------------------------------------

const PART_SAID: Record<Exclude<Part, "places" | "readback" | "com">, string> = {
  domains: "domains", variants: "longer .com names", legal: "the company register", encyclopedia: "the encyclopedia", meanings: "other meanings of the name",
  companies: "companies", code: "code projects", repo: "project details", web: "web mentions", sites: "finding websites", kind: "the question about the kind of thing", register: "the UK company register", registry: "the .com registry", lei: "GLEIF as a page", close: "close spellings",
};
const askedFor = ({ part, place }: RanRow): string => (part === "places" ? place! : part === "readback" || (part === "kind" && place) ? `the page on ${place}` : part === "com" ? `the page at ${place}` : PART_SAID[part]);
const once = (all: string[]) => [...new Set(all)];
/** Why a service that was offered got no call, for all of them that share it. `they` is one or several. */
const NOT_TRIED: [test: (whys: string[]) => boolean, one: string, several: string][] = [
  [(whys) => whys.length === 0, "the record gives no reason", "the record gives no reason"],
  [(whys) => whys.every((w) => w === NO_ROUTE), "the search inside it returned no route for our questions", "the search inside them returned no route for our questions"],
  [(whys) => whys.includes(BY_CODE), "it is kept for the check of code projects", "they are kept for the check of code projects"],
  // Offered for several questions: no route for one, and routes that we could not use for another.
  [(whys) => whys.includes(NO_ROUTE) && whys.every((w) => w === NO_ROUTE || w === UNREAD), "for some questions the search inside it returned no route, and for others the description of what it returned could not be read",
    "for some questions the search inside them returned no route, and for others the description of what it returned could not be read"],
  [(whys) => whys.includes(NO_ROUTE) && whys.includes(UNREAD), "for some questions the search inside it returned no route, and what it returned for others needs a login, does not fit or has a description that could not be read",
    "for some questions the search inside them returned no route, and what it returned for others needs a login, does not fit or has a description that could not be read"],
  [(whys) => whys.includes(NO_ROUTE), "for some questions the search inside it returned no route, and what it returned for others needs a login or does not fit",
    "for some questions the search inside them returned no route, and what it returned for others needs a login or does not fit"],
  [(whys) => whys.every((w) => w === CLOSED), "it needs a login", "they need a login"],
  [(whys) => whys.every(needsLogin), "what we found of it needs a login", "what we found of them needs a login"],
  [(whys) => whys.every((w) => w === UNREAD), "the description of what we found of it could not be read", "the description of what we found of them could not be read"],
  [(whys) => whys.includes(UNREAD) && whys.every((w) => w === UNREAD || needsLogin(w)), "what we found of it needs a login or has a description that could not be read", "what we found of them needs a login or has a description that could not be read"],
  [(whys) => whys.includes(UNREAD) && whys.some(needsLogin), "what we found of it needs a login, does not fit our questions or has a description that could not be read",
    "what we found of them needs a login, does not fit our questions or has a description that could not be read"],
  [(whys) => whys.includes(UNREAD), "what we found of it does not fit our questions or has a description that could not be read", "what we found of them does not fit our questions or has a description that could not be read"],
  [(whys) => whys.some(needsLogin), "what we found of it needs a login or does not fit our questions", "what we found of them needs a login or does not fit our questions"],
  [() => true, "it does not fit our questions", "they do not fit our questions"],
];
const needsLogin = (why: string) => why === CLOSED || /^this route of theirs needs an account/.test(todays(why));
/** One plain sentence for each service that was asked, and one for all that were not tried for the same reason. */
export function servicesSaid(ran: RanRow[]): string[] {
  const searches = ran.filter((r): r is SearchRow => r.step === "search");
  const calls = ran.filter((r): r is CallRow => r.step === "call");
  const answered = (r: CallRow) => r.outcome === "ok" || r.outcome === "not_found";
  const asked = [...Map.groupBy(calls.filter((r) => r.service !== ""), (r) => r.service)].map(([service, all]) => {
    const forAll = (rows: CallRow[]) => spoken(once(rows.map(askedFor)));
    const [now, before] = [all.filter((r) => answered(r) && r.source !== "saved"), all.filter((r) => answered(r) && r.source === "saved")];
    const later = now.filter((r) => r.attempts.length > 1).length;
    const said = [
      ...(now.length > 0 ? [`answered for ${forAll(now)}${later > 0 ? ` (${later === 1 ? "one call" : `${later} calls`} only at the second try)` : ""}`] : []),
      ...(before.length > 0 ? [`was not asked again for ${forAll(before)}, as its earlier answer is saved`] : []),
      ...[...Map.groupBy(all.filter((r) => !answered(r)), (r) => `${notAsked(r) ? "was not asked" : cameBack(r) ? "answered" : "failed"}|${r.note}|${r.caused ?? ""}`)].map(([, rows]) => {
        const [first] = rows as [CallRow];
        // Another service is named only for the questions that it answered.
        const nextFor = (r: CallRow) => calls.find((c) => c.switchedFrom === service && c.part === r.part && c.place === r.place && c.about === r.about && answered(c))?.service ?? "";
        const by = Map.groupBy(rows, nextFor);
        const next = [...by].flatMap(([other, those]) => (other ? [`${other} answered instead${by.size > 1 ? ` for ${forAll(those)}` : ""}`] : []));
        return `${notAsked(first) ? "was not asked" : cameBack(first) ? "answered" : "failed"} for ${forAll(rows)}${first.note ? `, ${cameBack(first) ? "but" : "because"} ${first.note}` : ""}${first.caused ? ", which we caused on purpose" : ""}${next.length > 0 ? `; ${spoken(next)}` : ""}`;
      }),
    ];
    return `${service} ${said.join("; it ")}.`;
  });
  const nobody = calls.filter((r) => r.service === "");
  const called = new Set(calls.map((r) => r.service));
  const offered = once(searches.flatMap((s) => [...s.servicesFound, ...s.passedOver.map((p) => serviceOf(p.routeId))]));
  const left = offered.filter((service) => !called.has(service));
  const next = left.filter((service) => searches.some((s) => s.picked.some((p) => p.service === service)));
  const reasons = Map.groupBy(left.filter((service) => !next.includes(service)), (service) => {
    const whys = searches.flatMap((s) => s.passedOver.filter((p) => serviceOf(p.routeId) === service).map((p) => p.why));
    return NOT_TRIED.findIndex(([fits]) => fits(whys));
  });
  const more = (n: number) => `${n} more ${n === 1 ? "was" : "were"} not tried`;
  return [
    ...(offered.length > 0 ? [`Produck's search offered ${count(offered.length, "service")} for ${count(searches.length, "question")}.`] : []),
    ...once(searches.flatMap((s) => (s.pinnedBecause ? [`For ${askedFor(s)} it ${noRouteSaid(s.pinnedBecause)}, so ${s.part === "kind" ? "nobody was asked" : "we took one that is written in our code"}.`] : []))),
    ...asked,
    ...once(nobody.map((r) => `No service was asked for ${askedFor(r)}${r.note ? `, because ${r.note}` : ""}.`)),
    ...(next.length > 0 ? [`${more(next.length)}: ${next.length === 1 ? "it stood" : "they stood"} further down the list, and ${next.length === 1 ? "its" : "their"} turn did not come.`] : []),
    ...[...reasons].sort(([, a], [, b]) => b.length - a.length).map(([i, services]) => `${more(services.length)}: ${NOT_TRIED[i]![services.length === 1 ? 1 : 2]}.`),
  ];
}
/** All that a search offered, with the router's rank. */
export const offeredSaid = ({ servicesFound }: Pick<SearchRow, "servicesFound">): string =>
  `${count(servicesFound.length, "service")} offered${servicesFound.length > 0 ? `, best first: ${servicesFound.map((service, i) => `${service} (${i + 1})`).join(", ")}` : ""}.`;

/** One of these two, by whether the UK register was read. */
export const NO_LEI: [short: string, text: string] = ["companies without an LEI", "The company register covers only companies with an LEI, a number mostly held by those that trade on financial markets."];
export const NO_LEI_ABROAD: [short: string, text: string] = ["companies outside the UK without an LEI", "Outside the UK, companies without an LEI are not checked. An LEI is a number mostly held by those that trade on financial markets. For the UK we searched Companies House."];
/** When the check rests on UK Companies House alone. */
export const NO_GLEIF: [short: string, text: string] = ["companies outside the UK", "GLEIF, the register of companies with an LEI, was not read, so companies outside the UK are not checked."];
/** What is never checked: the short name for the closed line, and the sentence inside. */
export const LEFT_OUT: [short: string, text: string][] = [
  ["trademarks", "Trademark registers are not searched."],
  ["similar names", "Similar names are not searched, only this exact one."],
  ["social media", "Social media handles are not checked."],
  ["app stores", "App stores' own lists are not checked."],
  [".in domains", ".in domains are not checked, because the registrar's answer about them says nothing: even invented names come back as not available."],
  NO_LEI,
];
/** In place of the one on similar names, for a check that has looked for some close spellings. Trademark registers stay as they are. */
export const NOT_ALL_CLOSE = "Only some close spellings are looked at, not every similar name.";
/** Said only while a domain is on the page of which no website is known. */
export const NOT_CONFIRMED = "\"Cannot be registered\" is the registrar's answer about a domain. It can also mean that the registrar could not confirm the domain just then.";
/** Said only where websites were searched. */
export const INDEX_ONLY = "Most places are looked up in a web search index, not in the site's own list. \"No page found\" does not mean that nobody uses the name there.";
export function notCheckedLine(texts: string[]): string {
  const short = new Map([...LEFT_OUT, NO_LEI_ABROAD, NO_GLEIF, ["other similar names", NOT_ALL_CLOSE], ["doubtful domain answers", NOT_CONFIRMED], ["websites' own lists", INDEX_ONLY]].map(([s, t]) => [t, s]));
  return `Not checked: ${texts.map((text) => {
    const name = short.get(text);
    if (!name) throw new Error(`no short name for "${text}"`);
    return name;
  }).join(", ")}`;
}

// ---- The saved examples of the first screen -------------------------------

export interface RouterExample { place: string; offered: number; open: number; /** How the first service that was tried failed. Null when it answered. */ first: { how: Failure["how"]; caused?: true } | null; answered: string }
/** One website of a run and what the search and the calls for it gave. A site whose first service failed says the most. */
export function routerExample({ lines }: { lines: { type: string }[] }): RouterExample | null {
  const ran = (lines.at(-1) as { answer?: Answer } | undefined)?.answer?.ran ?? [];
  const all = ran.filter((r): r is SearchRow => r.step === "search" && r.part === "places" && !r.pinnedBecause).flatMap((search): RouterExample[] => {
    const calls = ran.filter((r): r is CallRow => r.step === "call" && r.part === "places" && r.place === search.place);
    const answered = calls.find((c) => c.outcome === "ok");
    const [failed] = failuresIn([calls]);
    const first = failed && failed.then !== "again" && failed.service === search.picked[0]?.service ? { how: failed.how, ...(failed.caused && { caused: true as const }) } : null;
    if (!answered || (failed && !first)) return [];
    return [{ place: search.place!, offered: search.servicesFound.length, open: search.picked.filter((p) => !p.pinned).length, first, answered: answered.service }];
  });
  return all.find((e) => e.first) ?? all[0] ?? null;
}
/** For somebody who has never heard of a router: every number is from that saved run. */
export function routerSaid({ place, offered, open, first, answered }: RouterExample): string {
  const then = !first ? `The answer came from ${answered}` : `The first ${first.how === "refused" ? "refused us" : first.how}${first.caused ? " because we made it fail" : ""}, so ${answered} answered`;
  return `Produck’s search finds services that can look up a website. In a saved check of ${place} it offered ${count(offered, "service")}; we could use ${open}. ${then}.`;
}

/** "board games", "short stories" */
const several = (kind: string): string => (/(?:series|species|[^su]s)$/i.test(kind) ? kind : /[^aeiou]y$/i.test(kind) ? kind.replace(/y$/i, "ies") : `${kind}${/(?:x|ch|sh|s|z)$/i.test(kind) ? "es" : "s"}`);
export const triedSaid = (kind: string, words: string[]): string =>
  `We typed “${kind}” and named no site. A web search for ${several(kind)} called ${spoken(words)} brought these:`;
export const leftSaid = (n: number): string => (n === 0 ? "" : `${count(n, "more site")} came up and ${n === 1 ? "was" : "were"} not searched.`);

/** The one service behind each of these checks, and the one that answered for most websites, with how often. */
export interface Who { domains: string | null; legal: string | null; companies: string | null; sites: { service: string; count: number; of: number } | null }
export function whoAnswered(answers: Pick<Answer, "ran">[]): Who {
  const calls = (part: Part) => answers.flatMap((a) => a.ran.filter((r): r is CallRow => r.step === "call" && r.part === part && r.outcome === "ok"));
  const one = (part: Part) => { const all = new Set(calls(part).map((c) => c.service)); return all.size === 1 ? [...all][0]! : null; };
  const searches = calls("places").map((c) => c.service);
  const [most] = [...Map.groupBy(searches, (s) => s)].sort((a, b) => b[1].length - a[1].length);
  return { domains: one("domains"), legal: one("legal"), companies: one("companies"), sites: most ? { service: most[0], count: most[1].length, of: searches.length } : null };
}

const ADDRESS = /(?<![\p{L}\p{N}@.-])(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+\p{L}{2,}(?![\p{L}\p{N}])/gu;
/** Plain text as it is, and each web address in it as its parts, which end with a dot or a hyphen: a large heading may break only there. */
export function addressParts(text: string): (string | string[])[] {
  const pieces: (string | string[])[] = [];
  let from = 0;
  for (const { 0: address, index } of text.matchAll(ADDRESS)) {
    pieces.push(text.slice(from, index), address.match(/[^.-]+[.-]*/g)!);
    from = index + address.length;
  }
  return [...pieces, text.slice(from)].filter((piece) => piece.length > 0);
}

/** What was asked for a name that the page can say as a list. */
type Parts = Pick<Answer, "name" | "checks" | "places" | "sites"> & { followUps?: Answer["followUps"] };
/** What was and what was not checked, when the router itself did not answer for some of it. */
function partsOf({ name, checks, places = [], sites, followUps }: Partial<Parts>): { had: string[]; not: string[] } {
  const isDown = (r: object | null | undefined) => r != null && "down" in r && r.down === true;
  const ids = Object.keys(checks ?? {}) as CheckId[];
  const more: [string, object | null | undefined][] = [
    ["other meanings of the name", followUps?.meanings], ["details of the code project", followUps?.repo], ["similar .com names", followUps?.variants],
    [`the page “${name} (${sites?.kind ?? ""})”`, followUps?.sameKind],
    ...places.map((p): [string, object | null] => [`the page found on ${p.place}`, p.state === "answered" ? p.readBack : null]),
  ];
  return {
    had: [...ids.filter((id) => checks![id].state === "answered").map((id) => SPOKEN[id]), ...places.filter((p) => p.state === "answered").map((p) => p.place)],
    not: [...ids.filter((id) => isDown(checks![id])).map((id) => SPOKEN[id]), ...(isDown(sites) ? [`websites for “${sites!.kind}”`] : []), ...places.filter(isDown).map((p) => p.place), ...more.flatMap(([what, r]) => (isDown(r) ? [what] : []))],
  };
}
/** The two sentences of the box: who did not answer, and what is there and what is not. */
export const outageSaid = (names = 1, isTold = false): string => `${isTold ? "" : `${ROUTER_DOWN}. `}That says nothing about the ${names === 1 ? "name" : "names"}.`;
export function outageParts(of: Partial<Parts>, unasked: string[] = []): string {
  const { had, not } = partsOf(of);
  const missing = [...not, ...unasked];
  return `${had.length > 0 ? `Checked: ${spoken(had)}. ` : ""}${missing.length > 0 ? `Not checked: ${spoken(missing)}.` : "Not all of it was checked."}`;
}
/** The same for several names. Those that miss the same share one sentence. */
export function outageOfNames(names: { name: string; missing: { check: CheckId; why: string }[]; places?: PlaceResult[] }[], sites?: SitesResult): string {
  const each = names.map((n) => ({ name: n.name, not: [...n.missing.filter((m) => m.why === ROUTER_DOWN).map((m) => SPOKEN[m.check]), ...(n.places ?? []).filter((p) => p.state === "failed" && p.down).map((p) => p.place)].join("\n") }));
  const whole = each.filter((n) => n.not === "").map((n) => n.name);
  return [
    ...(sites?.state === "failed" && sites.down ? [`Not checked: websites for “${sites.kind}”.`] : []),
    ...[...Map.groupBy(each.filter((n) => n.not !== ""), (n) => n.not)].map(([not, of]) => `Not checked for ${of.length === names.length ? "any of the names" : spoken(of.map((n) => n.name))}: ${spoken(not.split("\n"))}.`),
    ...(whole.length > 0 ? [`Nothing of it is missing for ${spoken(whole)}.`] : []),
  ].join(" ");
}
/** How many registered names have the typed word in them, and how many of these were read. */
export const containSaid = (total: number, read: number): string => `${count(total, "registered name")} ${total === 1 ? "contains" : "contain"} it${read < total ? `; ${read === 0 ? "none was" : read === 1 ? "the first was" : `the first ${read} were`} read` : ""}.`;
/** What stands beside the button. `clock` is the time at which it can work. */
export const againFrom = (clock: string): string => `It can work from ${clock}.`;
export const AGAIN_NOW = "It can work now.";
export const ASKING_AGAIN = "Asking again for what is missing. What was found stays here meanwhile.";
export const tooEarly = (seconds: number): string => `Not yet: it can work in ${seconds} ${seconds === 1 ? "second" : "seconds"}. Nothing was used up.`;

/** While the page at the name's own .com is still to be read. The advice does not wait for it. */
export const comNext = (domain: string): string => `We quote here what the page at ${domain} calls itself, as soon as it is read. The advice does not wait for it.`;
export const comStopped = (domain: string): string => `The page at ${domain} was not read, because the check ended before that. That tells nothing about the name.`;
/** While the two registers are still to be read. The advice does not wait for them. */
export const ukNext = "We are still to read UK Companies House for this name. The advice does not wait for it.";
export const registryNext = (domain: string): string => `We are still to ask the .com registry about ${domain}. The advice does not wait for it.`;
export const ukStopped = "UK Companies House was not read, because the check ended before that. That says nothing about the name.";
/** The question about the kind was left out for the same reason, and that is on the page in full. */
export const ukSameReason = "UK Companies House was not read either, for the same reason as the question about the kind. That says nothing about the name.";
export const registryStopped = "The .com registry was not read, because the check ended before that.";
/** The first register by its name, which is also that of a service, so the page's own script does not write it. */
export const NO_FIRM = "We found no registered company with exactly this name in GLEIF, the register of companies with an LEI.";
export const leiUnread = (why: string): string => `GLEIF, the register of companies with an LEI, was not read: ${why}. So nothing is said of it.`;
export const LEI_PAGE = "GLEIF's answer as a page";
export const LEI_AGAIN = "GLEIF once more, because its own service failed: which service can load the same answer as a page?";
/** GLEIF once more, after its own service has failed. */
export const leiNext = "GLEIF did not answer. We are still to ask it once more, as a page. The advice does not wait for it.";
export const leiStopped = "GLEIF was not asked once more, because the check ended before that.";
export const leiSaid = (lei: LeiAsked): string => (lei.state === "answered" ? "" : lei.notRun ? `GLEIF was not asked once more as a page, because ${lei.why}.` : `We asked GLEIF once more, as a page, and that gave no answer we can read: ${lei.why}.`);
/** Which sources a check rests on, in the tile itself. */
export function sourcesSaid(sources: SourceRead[]): string {
  const [read, not] = [sources.filter((s) => s.state === "answered"), sources.filter((s) => s.state === "failed")];
  return [...(read.length > 0 ? [`Answered: ${read.map((s) => s.said).join("; ")}.`] : []), ...(not.length > 0 ? [`Not read: ${spoken(not.map((s) => s.said))}.`] : [])].join(" ");
}
/** The company register had no answer, and now one of its two registers gives it. */
export const answeredLate = (by: string): string => `The company register is answered after all, by ${by}.`;
export const registryChangedSaid = (changed: NonNullable<StepResult["changed"]>): string => `The .com registry says that the .com is registered. ${changedSaid(changed)}`;
export const leiChangedSaid = (changed: NonNullable<StepResult["changed"]>): string => `GLEIF, asked once more as a page, has a company with exactly this name. ${changedSaid(changed)}`;
/** Said where a late finding has changed the advice. */
export const ukChangedSaid = (changed: NonNullable<StepResult["changed"]>): string => `UK Companies House has a company with exactly this name. ${changedSaid(changed)}`;
/** While the question about the kind of thing is still under way. The advice does not wait for it. */
export const kindNext = (name: string, kind: string): string => `We put one more question to the web: is there ${oneKind(kind)} called ${name}? The advice does not wait for it.`;
export const kindStopped = "It stopped before it was done. That says nothing about the name.";
/** Beside a comparison, which has no such step. */
export const CLOSE_ALONE = "We look for close names only when one name is checked alone.";
/** While close names are still to be looked for. */
export const CLOSE_NEXT = "We look for close names when the rest is done. The advice does not wait for it.";
export const NOTHING_KNOWN = "That does not mean that there are none.";
export const CLOSE_STOPPED = `We did not get to look for close names, because the check ended before that. ${NOTHING_KNOWN}`;
const secondsSaid = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;
/** The step says what changed it in front of this, and the question about the kind has said it already. */
export const changedSaid = ({ from, to }: NonNullable<StepResult["changed"]>): string => `This changed the advice from “${from}” to “${to}”.`;
/** Beside what another check has told of already. */
export const foundTooSaid = ({ title, url, holder }: { title: string; url: string; holder?: true }): Piece[] =>
  [`The question about the kind of thing found ${holder ? "another page of this holder" : "this page"} too: `, { text: hostOf(url), url }, `, a page titled “${title}”.`];
/** A question in quotation marks, unless it has some of its own. */
export const quoted = (question: string): string => (question.includes('"') ? question : `“${question}”`);
/** How the question about the kind came about, from its rows of the record: the goal, when, how many services, which one was asked and why, and how long each took. */
export function kindHow(ran: RanRow[], question: string, clock: (iso: string) => string): string {
  const rows = ran.filter((r) => r.part === "kind");
  const search = rows.findLast((r): r is SearchRow => r.step === "search" && !r.place);
  const calls = rows.filter((r): r is CallRow => r.step === "call" && !r.place);
  const saved = calls.find((c) => c.source === "saved");
  const said: string[] = [];
  if (search) {
    const failed = search.servicesFound.length === 0 && search.pinnedBecause !== null;
    said.push(`We asked Produck's search during this check, at ${clock(search.searchedAt)}, for ${search.asked.map((goal) => `“${goal}”`).join(" and ")}.`,
      failed ? `It ${noRouteSaid(search.pinnedBecause!)}${/in time/.test(noRouteSaid(search.pinnedBecause!)) ? `: we waited ${secondsSaid(search.ms)}` : ""}.`
        : `It took ${secondsSaid(search.ms)} and offered ${count(search.servicesFound.length, "service")}${search.picked.length === 0 ? ", and none that takes this question" : ""}.`);
  }
  if (saved) said.push(`The question was ${quoted(question)}. ${saved.service} answered it at most a day ago, and that answer is used here.${search ? "" : " Nothing was searched or asked for it now."}`);
  for (const [i, call] of calls.filter((c) => c !== saved).entries()) {
    const why = search?.picked.find((p) => p.service === call.service)?.why;
    const end = call.source === "shared" ? "" : call.outcome === "ok" ? ` It answered after ${secondsSaid(call.ms)}.` : cameBack(call) ? ` It answered, but ${call.note}.` : ` It failed after ${secondsSaid(call.ms)}: ${call.note}.`;
    said.push(call.source === "shared" ? `Another check was already asking ${quoted(question)}${call.service && ` at ${call.service}`}, so its answer is used here.`
      : notAsked(call) ? `${call.service} was not asked, because ${call.note}.`
      : i === 0 ? `We asked ${call.service} for ${quoted(question)}${why ? `, because ${why}` : ""}.${end}` : `Then we asked ${call.service}.${end}`);
  }
  for (const read of rows.filter((r): r is CallRow => r.step === "call" && r.place !== undefined)) {
    said.push(read.source === "saved" ? `The page on ${read.place} was read at most a day ago.` : notAsked(read) ? `The page on ${read.place} was not read, because ${read.note}.`
      : read.outcome === "ok" ? `${read.service} read the page on ${read.place} in ${secondsSaid(read.ms)}.` : `${read.service} could not read the page on ${read.place}: ${read.note}.`);
  }
  return said.join(" ");
}
/** One line for each website: its first page, and how many more there are. */
export function onePerSite<P extends { url: string }>(pages: P[]): { page: P; more: number }[] {
  return [...Map.groupBy(pages, (p) => wholeSite(new URL(p.url).hostname)).values()].map((all) => ({ page: all[0]!, more: all.length - 1 }));
}
/** The line of the fold under a step whose result stands beside the advice already. */
export const searchedOn = (sites: string[]): string => `Websites searched: ${spoken(sites)}`;
/** When no line has come for so long, the page waits no longer. The longest check of the server is far shorter. */
export const SILENT_MS = 60_000;
export const silentSaid = (hasSome: boolean): string => `Nothing has come from the server for ${SILENT_MS / 1000} seconds, so this page has stopped waiting. ${hasSome ? "What was found until then stays here. " : ""}Press Check to ask again.`;
/** An ordinary word. It is nobody who holds the name, so the page keeps it apart from those who do. */
export const MEANING = "What the word means";
/** "1 star", "21,500 stars" */
export const starsSaid = (stars: number): string => `${stars.toLocaleString("en")} ${stars === 1 ? "star" : "stars"}`;
export const hostOf = (url: string): string => (URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, "") : url);

/** Of a domain that the registrar calls free and at which a page was seen (seen-there.ts). */
export const UNSURE = "not certain, because the registrar's answer and a page seen there do not agree";
