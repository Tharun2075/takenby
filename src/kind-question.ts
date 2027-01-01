/**
 * One more question about the kind of thing: after the six checks and the websites, the name and the kind are put to the service that a
 * new search of the router ranks first. What comes back only ever adds a use that was found. "Nothing found" changes nothing.
 */
import { quotable } from "./com-page.ts";
import type { Answer, CheckId, Failed, KindAsked, KindPage, PlaceResult, RanRow } from "./facts.ts";
import { oneKind, saysItIs } from "./kind.ts";
import { domainLabel, sameName } from "./names.ts";
import { CODE_PLACE } from "./needs.ts";
import { hostOf, type Piece } from "./page-lines.ts";
import { projectAt } from "./place-rule.ts";
import { isOnPlace } from "./places.ts";
import { type KindFound, sameAddress } from "./readers.ts";

/** Paid tries for the question and for reading one page again, together. */
export const MOST_ON_KIND = 2;
/** So long the router's search is waited for, from its beginning. Of 14 kinds that were tried it took 3.4 to 6 seconds. */
export const KIND_SEARCH_MS = 8000;

type Before = Pick<Answer, "name" | "checks" | "places" | "followUps" | "ran">;
/** The code host's own routes that the check of code projects has asked in this check, or whose saved answer it used. */
export const askedByCode = (ran: RanRow[]): string[] =>
  [...new Set(ran.flatMap((r) => (r.step === "call" && r.part === "code" && r.about === undefined && r.routeId.startsWith(`${domainLabel(CODE_PLACE)}:`) && r.outcome !== "budget" && r.outcome !== "busy" && r.outcome !== "paused" ? [r.routeId] : [])))];

/** The check whose holder is said to be one of this kind. */
function holderOfKind({ checks: { encyclopedia, code }, followUps: { meanings, sameKind, repo } }: Before, kind: string): CheckId | null {
  const entry = encyclopedia.state === "answered" ? encyclopedia.facts.entry : null;
  const says = (text: string | undefined) => saysItIs(text ?? "", kind) !== null;
  if (entry?.exact && !entry.past && says(entry.description)) return "encyclopedia";
  if (sameKind?.state === "answered" && sameKind.page?.says && !sameKind.page.past) return "encyclopedia";
  if (meanings?.state === "answered" && meanings.shown.some((m) => m.exact && !m.past && (says(m.description) || says(/ \(([^()]+)\)$/.exec(m.title)?.[1])))) return "encyclopedia";
  const abouts = [repo?.state === "answered" ? repo.about : undefined, ...(code.state === "answered" ? code.facts.repos.filter((r) => r.sameRepoName).map((r) => r.details?.about) : [])];
  return abouts.some(says) ? "code" : null;
}

/** Who has told of this page already, or of the holder whose own website it is on. Null when nobody has. */
export function toldBefore(answer: Before, page: Pick<KindFound, "url">, kind: string): Pick<Extract<KindPage, { state: "known" }>, "by" | "holder"> | null {
  const { checks: { companies, web, encyclopedia, code }, followUps: { meanings, sameKind, com }, places = [] } = answer;
  const url = new URL(page.url);
  const is = (other: string | null | undefined) => other != null && URL.canParse(other) && sameAddress(other, page.url);
  const by = (check: CheckId, holder = false) => ({ by: { check }, ...(holder && { holder: true as const }) });
  if (companies.state === "answered" && companies.facts.companies.some((c) => c.domain !== "" && isOnPlace(url.hostname, c.domain.replace(/^www\./, "")))) return by("companies", true);
  if (encyclopedia.state === "answered" && is(encyclopedia.facts.entry?.url)) return by("encyclopedia");
  if (meanings?.state === "answered" && (is(meanings.page?.url) || meanings.shown.some((m) => is(m.url)))) return by("encyclopedia");
  if (sameKind?.state === "answered" && (is(sameKind.page?.url) || is(sameKind.ledTo?.url))) return by("encyclopedia");
  const project = projectAt(url, answer.name)?.url.toLowerCase();
  if (code.state === "answered" && code.facts.repos.some((r) => r.url.toLowerCase() === project || is(r.url))) return by("code");
  const place = places.find((p): p is Extract<PlaceResult, { state: "answered" }> => p.state === "answered" && p.page !== null && p.exact && isOnPlace(url.hostname, p.place));
  if (place) return { by: { place: place.place }, ...(!is(place.page!.url) && { holder: true as const }) };
  if (web.state === "answered") {
    const { site, entry, mentions } = web.facts;
    if (is(entry?.url) || mentions.some((m) => is(m.url) || (project !== undefined && projectAt(new URL(m.url), answer.name)?.url.toLowerCase() === project))) return by("web");
    if (site && isOnPlace(url.hostname, site.title)) return by("web", true);
  }
  if (com?.state === "answered" && is(com.url)) return { by: { com: true } };
  // On a domain of this very name, and a holder of this kind is named: that is its maker's own page, and no second holder.
  const holder = sameName(domainLabel(url.hostname), answer.name) ? holderOfKind(answer, kind) : null;
  return holder && by(holder, true);
}

const NOTHING = "That says nothing about the name.";
/** What was asked for and did not come: no answer in time, or another reason. */
const lost = (service: string, isLate: boolean, why: string) => (isLate ? `${service} did not answer it in time.` : `It got no answer: ${why}.`);
const text = (title: string) => `titled “${quotable(title)}”`;

/** Nothing that the page could say would change the advice. */
export const NOT_NEEDED = "we did not open it, as the advice stands without it";
/** The sentences about the pages. `results` is how many the service gave. */
export function pagesSaid(kind: string, pages: KindPage[], results: number): Piece[][] {
  const one = oneKind(kind);
  const at = ({ url }: KindPage): Piece => ({ text: hostOf(url), url });
  const again = pages.filter((p) => p.state === "known").length;
  const said = pages.flatMap((page): Piece[][] => (page.state === "counts" ? [["It found ", at(page), `, a page ${text(page.title)} that says it is ${one}. We opened the page, and it works.`]]
    : page.state === "look" ? [["Worth a look: ", at(page), `, a page ${text(page.title)} that says it is ${one}. ${page.why === NOT_NEEDED ? "We found it and did not open it, as the advice stands without it" : `It does not count here, because ${page.why}`}.`]] : []));
  if (again > 0) said.push([`${again === 1 ? "One page that it found is" : `${again} pages that it found are`} told of by another check already, so ${again === 1 ? "it is" : "they are"} marked there.`]);
  return said.length > 0 ? said : [[`${results === 0 ? "It brought no results" : `${results === 1 ? "Its one result is not" : `None of its ${results} results is`} a page of exactly this name that says it is ${one}`}. That does not mean that there is none.`]];
}

/** No question was put, or it got no answer. */
export function unasked(kind: string, question: string, at: "search" | "question", failed: Failed, { late = false, service = "", none = false }: { /** No answer came in time. */ late?: boolean; service?: string; /** The search answered, and nothing in it fits. */ none?: boolean } = {}): KindAsked {
  const said = none ? `Produck's search offered no service that takes it, so it was not put to anybody. ${NOTHING}`
    : at === "search" ? `Produck's search for a service ${late ? "did not answer in time" : `failed: ${failed.why}`}, so it was not put to anybody. ${NOTHING}`
    : failed.notRun && !late ? `It was not put to anybody: ${failed.why}. ${NOTHING}` : `${lost(service || "The service", late, failed.why)} ${NOTHING}`;
  return { kind, question, at, ...failed, said: [[said]] };
}
