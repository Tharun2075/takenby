/**
 * The short lines of the page that tell what is inside a closed part and what failed there, and the saved examples of the
 * first screen. All of it is read from the record of a run. The page and the server both run this file, so it uses nothing
 * that only one of them has.
 */
import type { Answer, CallRow, CheckId, Part, PlaceResult, RanRow, SearchRow } from "./facts.ts";
import { isTitledWithKind, isUnsure } from "./kind.ts";
import type { Ranked, Shortlist } from "./shortlist.ts";

export const SPOKEN: Record<CheckId, string> = {
  domains: "domains", legal: "the company register", encyclopedia: "the encyclopedia", companies: "companies", code: "code projects", web: "web pages",
};
/** "domains, companies and web pages" */
const spoken = (all: string[]): string => all.join(", ").replace(/, ([^,]*)$/, " and $1");
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What is missing: no service was asked, it was asked and there is no answer, or only a part of the answer is there. */
export interface Gap { what: string; how: "unasked" | "failed" | "partly" }

// ---- Calls that failed ----------------------------------------------------

/** A call that got no usable answer from its service, and what came after it. */
export interface Failure { service: string; part: Part; place?: string; how: "timed out" | "refused" | "failed"; caused?: true; /** "again": its next try answered. Otherwise the service that took over, or null when none did. */ then: string | null; /** Failed calls in the same run. */ of: number }
/** A 404 for a page asked by its title is an answer. The last three were never sent. */
const NO_FAILURE = new Set(["ok", "not_found", "budget", "busy", "out_of_credits"]);
const howOf = (outcome: string): Failure["how"] => (outcome === "timeout" ? "timed out" : outcome === "auth" ? "refused" : "failed");

export function failuresIn(ran: RanRow[], parts?: Part[]): Failure[] {
  const calls = ran.filter((r): r is CallRow => r.step === "call" && r.source === "live" && (!parts || parts.includes(r.part)));
  const all = calls.flatMap((row): Omit<Failure, "of">[] => {
    const about = { service: row.service, part: row.part, ...(row.place && { place: row.place }), ...(row.caused && { caused: true as const }) };
    const [first] = row.attempts;
    if (row.outcome === "ok") return first && !NO_FAILURE.has(first.outcome) ? [{ ...about, how: howOf(first.outcome), then: "again" }] : [];
    if (NO_FAILURE.has(row.outcome)) return [];
    const next = calls.find((r) => r.outcome === "ok" && r.switchedFrom && r.part === row.part && r.place === row.place && r.about === row.about);
    return [{ ...about, how: howOf(row.outcome), then: next?.service ?? null }];
  });
  return all.map((f) => ({ ...f, of: all.length }));
}
export const firstFailure = (ran: RanRow[]): Failure | null => failuresIn(ran)[0] ?? null;

const DOING: Record<Part, string> = {
  domains: "looking up domains", variants: "looking up longer .com names", legal: "asking the company register", encyclopedia: "reading the encyclopedia", meanings: "reading the encyclopedia's list of meanings",
  companies: "looking up companies", code: "looking for code projects", repo: "reading a code project's details", web: "looking for web pages", places: "searching a site", readback: "reading a page", sites: "looking for websites",
};
/** ["One call failed.", "firecrawl timed out reading the page on a.example. Its second try answered."] */
export function failedSaid({ service, part, place, how, caused, then, of }: Failure): [string, string] {
  const doing = place && part === "places" ? `searching ${place}` : place && part === "readback" ? `reading the page on ${place}` : DOING[part];
  const what = how === "timed out" ? `timed out ${doing}` : how === "refused" ? `refused us when ${doing}` : `failed when ${doing}`;
  const after = then === "again" ? "Its second try answered." : then ? `${then} took over.` : "No other service answered.";
  return [of === 1 ? "One call failed." : `${of} calls failed. The first:`, `${service} ${what}${caused ? ", because we made it fail on purpose" : ""}. ${after}`];
}

/** "1 service refused, tavily answered": only failures after which there was an answer. The others leave a gap, which is named. */
function mendedSaid(failures: Failure[]): string[] {
  const groups = Map.groupBy(failures.filter((f) => f.then !== null), (f) => `${f.caused ?? false} ${f.how} ${f.then === "again"}`);
  return [...groups.values()].map((same) => {
    const { how, caused, then } = same[0]!;
    const again = then === "again";
    const by = spoken([...new Set(same.map((f) => f.then!))]);
    const after = again ? `${same.length === 1 ? "its second try" : "their second tries"} answered` : `${by} ${caused ? "took over" : "answered"}`;
    const what = caused ? `${count(same.length, "failure")} we caused on purpose` : again || same.length > 1 ? `${count(same.length, "call")} ${how === "refused" ? (same.length === 1 ? "was refused" : "were refused") : how}` : `1 service ${how}`;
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
const whatFailed = (gaps: Gap[], failures: Failure[], none: string): string => [...gapsCounted(gaps), ...mendedSaid(failures)].join(", ") || none;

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
  return `Six basic checks: ${whatFailed(gaps, failuresIn(ran, ["domains", "variants", "legal", "encyclopedia", "meanings", "companies", "code", "repo", "web"]), "none failed")}`;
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
export function chosenLine(places: PlaceResult[], name: string, kind: string, ran: RanRow[]): string {
  const states = places.map((p) => stateOf(p, name, kind));
  const of = (state: SiteState) => states.filter((s) => s === state).length;
  const pages = ([["exact", "page with exactly this name", "pages with exactly this name"], ["unconfirmed", "page with this name, not confirmed", "pages with this name, not confirmed"],
    ["kind", "page titled with the name and the kind", "pages titled with the name and the kind"], ["mentions", "page that mentions it", "pages that mention it"]] as const)
    .flatMap(([state, one, many]) => (of(state) > 0 ? [count(of(state), one, many)] : []));
  const found = pages.length > 0 ? pages.join(", ") : of("none") > 0 ? "no page with exactly this name found" : "";
  const gaps = places.flatMap((p): Gap[] => (p.state === "failed" ? [{ what: p.place, how: p.notRun ? "unasked" : "failed" }]
    : p.readBack?.state === "failed" ? [{ what: `the page on ${p.place}`, how: "partly" }] : []));
  return `The name on ${count(places.length, "site")}: ${[found, whatFailed(gaps, failuresIn(ran, ["places", "readback", "sites"]), "no call failed")].filter(Boolean).join("; ")}`;
}

/** What is missing for any of the names. */
function gapsOf(names: Ranked[], unsought: Gap | null): Gap[] {
  return [...names.flatMap((n) => [
    ...n.missing.map((m): Gap => ({ what: SPOKEN[m.check], how: m.notRun ? "unasked" : n.cells[m.check].service === undefined ? "failed" : "partly" })),
    ...(n.places ?? []).flatMap((p): Gap[] => (p.state === "failed" ? [{ what: p.place, how: p.notRun ? "unasked" : "failed" }] : p.readBack?.state === "failed" ? [{ what: `the page on ${p.place}`, how: "partly" }] : [])),
  ]), ...(unsought ? [unsought] : [])]
    // Missing for one name in full and for another in part is said once.
    .filter((gap, i, all) => all.findIndex((g) => g.what === gap.what) === i);
}
type Compared = Pick<Shortlist, "names" | "top" | "failures">;
const unsoughtIn = (sites?: { kind: string; state: string; notRun?: true }): Gap | null => (sites?.state === "failed" ? { what: `websites for “${sites.kind}”`, how: sites.notRun ? "unasked" : "failed" } : null);
export type SitesOf = Parameters<typeof unsoughtIn>[0];

/** "Veltromi has weaker conflicts than the others", or which are level. Said only when every check answered for every name. */
export function resultOf(names: string[], top: string[]): string {
  if (top.length === 0) return "no winner";
  const others = names.filter((n) => !top.includes(n));
  const than = others.length === 1 ? others[0] : "the others";
  return top.length === 1 ? `${top[0]} has weaker conflicts than ${than}` : `${spoken(top)} are level${others.length > 0 ? `, with weaker conflicts than ${than}` : ""}`;
}
/** The closed line of a comparison. */
export function comparedLine({ names, top, failures }: Compared, saved: boolean, sites?: SitesOf): string {
  const result = saved && top.length === 1 && names.length > 2 ? `${top[0]} has the weakest conflicts` : resultOf(names.map((n) => n.name), top);
  return `${saved ? "Saved comparison of" : "Compared"} ${names.length} names: ${result}, ${whatFailed(gapsOf(names, unsoughtIn(sites)), failures, "no check failed")}`;
}
/** The closed line of its table. `places` is the number of websites in it. */
export const sideLine = ({ names, failures }: Compared, places: number, sites?: SitesOf): string =>
  `Side by side: 6 checks${places > 0 ? ` and ${count(places, "site")}` : ""} for ${names.length} names, ${whatFailed(gapsOf(names, unsoughtIn(sites)), failures, "none failed")}`;

/** What is never checked: the short name for the closed line, and the sentence inside. */
export const LEFT_OUT: [short: string, text: string][] = [
  ["trademarks", "Trademark registers are not searched."],
  ["similar names", "Similar names are not searched, only this exact one."],
  ["social media", "Social media handles are not checked."],
  ["app stores", "App stores' own lists are not checked."],
  [".in domains", ".in domains are not checked, because the registrar's answer about them says nothing: even invented names come back as not available."],
  ["companies without an LEI", "The company register covers only companies with an LEI, a number mostly held by those that trade on financial markets."],
];
/** Said only while a domain is on the page of which no website is known. */
export const NOT_CONFIRMED = "\"Cannot be registered\" is the registrar's answer about a domain. It can also mean that the registrar could not confirm the domain just then.";
/** Said only where websites were searched. */
export const INDEX_ONLY = "Most places are looked up in a web search index, not in the site's own list. \"No page found\" does not mean that nobody uses the name there.";
export function notCheckedLine(texts: string[]): string {
  const short = new Map([...LEFT_OUT, ["doubtful domain answers", NOT_CONFIRMED], ["websites' own lists", INDEX_ONLY]].map(([s, t]) => [t, s]));
  return `Not checked: ${texts.map((text) => {
    const name = short.get(text);
    if (!name) throw new Error(`no short name for "${text}"`);
    return name;
  }).join(", ")}`;
}

// ---- The saved examples of the first screen -------------------------------

export interface RouterExample { place: string; byHand: boolean; offered: number; open: number; /** How the first service that was tried failed. Null when it answered. */ first: { how: Failure["how"]; caused?: true } | null; answered: string }
/** One website of a run and what the search and the calls for it gave. A site whose first service failed says the most. */
export function routerExample({ places, lines }: { places: string[]; lines: { type: string }[] }): RouterExample | null {
  const ran = (lines.at(-1) as { answer?: Answer } | undefined)?.answer?.ran ?? [];
  const all = ran.filter((r): r is SearchRow => r.step === "search" && r.part === "places" && !r.pinnedBecause).flatMap((search): RouterExample[] => {
    const calls = ran.filter((r): r is CallRow => r.step === "call" && r.part === "places" && r.place === search.place);
    const answered = calls.find((c) => c.outcome === "ok");
    const [failed] = failuresIn(calls);
    const first = failed && failed.then !== "again" && failed.service === search.picked[0]?.service ? { how: failed.how, ...(failed.caused && { caused: true as const }) } : null;
    if (!answered || (failed && !first)) return [];
    return [{ place: search.place!, byHand: places.includes(search.place!), offered: search.servicesFound.length, open: search.picked.filter((p) => !p.pinned).length, first, answered: answered.service }];
  });
  return all.find((e) => e.first) ?? all[0] ?? null;
}
export function routerSaid({ place, byHand, offered, open, first, answered }: RouterExample): string {
  const tried = !first ? `and ${answered} answered` : `the first ${first.how === "refused" ? "refused us" : first.how}${first.caused ? " because we made it fail" : ""}, then ${answered} answered`;
  return `Produck’s search finds the services for each site, and we try one that we may call. Saved example, ${place}${byHand ? ", typed by hand" : ""}: ${offered} offered, ${open} we could try, ${tried}.`;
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
