/** One plain line for each check and each website: how many services the router's search offered, which was taken and why, and how old the search is. */
import type { CallRow, RanRow, SearchRow } from "./facts.ts";

export const inWords = (all: string[], last = "and"): string => all.join(", ").replace(/, ([^,]*)$/, ` ${last} $1`);

const andSo = (more: CallRow[]) => more.map((f) => `, and so did ${f.service} (${f.note})`).join("");

/** Only a failure to read the page again is said here; the page's weight says the rest. */
function howReadAgain(place: string, ran: RanRow[]): string {
  const calls = ran.filter((r): r is CallRow => r.step === "call" && r.part === "readback" && r.place === place);
  const answered = calls.find((c) => c.outcome === "ok");
  const [one, ...more] = calls.filter((c) => c.outcome !== "ok");
  if (!one) return "";
  const asked = one.service ? `${one.service} was asked to read the page again. It failed` : "the page was to be read again. That failed";
  return ` To see whether the link works, ${asked} (${one.note})${andSo(more)}${answered ? `, so ${answered.service} read it.` : ". So we do not know whether the link works."}`;
}

/** Read from the record of this run, so it says only what happened in it. */
export const howFound = (place: string, ran: RanRow[]): string => `${chosenSaid(ran.filter((r) => r.part === "places" && r.place === place), true)}${howReadAgain(place, ran)}`;

const answered = (call: CallRow) => call.outcome === "ok" || call.outcome === "not_found";
const HOUR = 60;
function ageSaid({ source, ageMs, inCheck }: Pick<SearchRow, "source" | "ageMs" | "inCheck">): string {
  if (source === "live" || inCheck) return "during this check";
  if (ageMs === undefined) return "before this check";
  const minutes = Math.round(ageMs / 60_000);
  const [n, unit] = minutes < HOUR ? [minutes, "minute"] : [Math.round(minutes / HOUR), "hour"];
  return `${n < 1 ? "less than a minute" : `${n} ${unit}${n === 1 ? "" : "s"}`} before this check`;
}
/** The record of a run with the age of each kept search, as of the time at which the check began. */
export function withAges(row: SearchRow, began: number): SearchRow;
export function withAges(row: RanRow, began: number): RanRow;
export function withAges(row: RanRow, began: number): RanRow {
  if (row.step === "call") return row;
  const age = (s: Pick<SearchRow, "source" | "searchedAt">) => {
    if (s.source !== "kept") return {};
    const ageMs = began - Date.parse(s.searchedAt);
    return ageMs > 0 ? { ageMs } : { inCheck: true as const };
  };
  return { ...row, ...age(row), ...(row.beside && { beside: { ...row.beside, ...age(row.beside) } }) };
}
/** A plan may stand on two searches, each made at its own time. */
function searchedWhen({ beside, ...own }: SearchRow): string {
  const times = [...new Set([own, ...(beside && !beside.failed ? [beside] : [])].map(ageSaid))];
  return ` Searched ${times.length === 2 ? `${times[0]}, and for all websites ${times[1]}` : times[0]}.`;
}

/** Why a written-down route was taken, from the planner's own words. A search that failed did not find nothing. */
export function noRouteSaid(pinnedBecause: string): string {
  if (/^search failed: no answer within/.test(pinnedBecause)) return "did not answer in time";
  const [, why] = /^search failed: (.+)$/.exec(pinnedBecause) ?? [];
  return why ? `failed: ${why}` : /could not be read/.test(pinnedBecause) ? "gave an answer that could not be read" : "gave no service that fits";
}
/** `rows` is what ran for one check or one website, without its follow-ups. Empty until a service was chosen. */
export function chosenSaid(rows: RanRow[], site = false): string {
  const again = rows.findIndex((r) => r.step === "search" && r.again);
  // The new question may run beside the check, so its calls are known by the question they name.
  const named = rows.some((r, i) => i > again && r.step === "call" && r.about !== undefined);
  const isNew = (r: RanRow, i: number) => again >= 0 && i >= again && (i === again || !named || (r.step === "call" && r.about !== undefined));
  const before = rows.filter((r, i) => !isNew(r, i));
  const calls = before.filter((r): r is CallRow => r.step === "call");
  const search = before.find((r): r is SearchRow => r.step === "search");
  const [first] = calls;
  if (!first) return "";
  if (first.source === "saved") return `A saved answer from ${first.service}, at most a day old. Nothing was searched or called now.`;
  if (!search || first.source === "shared") return `The same question was already on its way to ${first.service || "a service"}, so its answer is used here.`;
  const open = [...new Set(search.picked.filter((p) => !p.pinned && !p.spare).map((p) => p.service))];
  const isOwn = (service: string) => search.picked.some((p) => p.own && p.service === service);
  const limited = (service: string) => (site && !isOwn(service) ? "a web search limited to this site" : "");
  const n = search.servicesFound.length;
  const offered = `Produck's search offered ${n} service${n === 1 ? "" : "s"}`;
  const took = first.service || search.picked[0]?.service;
  // It is only for when the others fail, so it never was a choice between two.
  const spare = search.picked.find((p) => p.spare);
  const ofSpare = spare && (spare.pinned ? "which is written in our code" : "which the search offered too");
  const said: string[] = [];
  if (!took) said.push(`${offered}, and none that we can use.`);
  else {
    const what = limited(took) && `: ${limited(took)}`;
    const why = isOwn(took) ? (site ? "the site's own" : "the code host's own") : took === open[0] ? "the first one that fits" : "the next one that fits";
    said.push(search.pinnedBecause ? `Produck's search ${noRouteSaid(search.pinnedBecause)}, so we took ${took}, which is written in our code${what}.`
      : first.leftAlone ? `${offered}. ${first.leftAlone.service} had asked us to wait, so we ${took === spare?.service ? `asked our spare, ${took}, ${ofSpare}` : `took ${took}${what}`}.`
      : spare && !spare.pinned ? `${offered}, we took ${took}.${calls.some((c) => c.service === spare.service) ? "" : ` ${spare.service}, offered too, is only our spare for when that fails.`}`
      : first.pinned ? `${offered}, but we took ${took}, which is written in our code${what}.`
      : open.length === 1 ? `${offered}, only ${took} fits${what}.`
      : `${offered}, we took ${took}, ${why}${what}.`);
  }
  if (search.servicesFound.length > 0 || !search.pinnedBecause) said[0] += searchedWhen(search);
  const good = calls.filter(answered);
  const [one, ...more] = calls.filter((c) => !answered(c) && !good.some((g) => g.service === c.service));
  if (one && NOT_SENT.has(one.outcome)) said.push(`It was not called, because ${one.note}.`);
  else if (one) {
    const next = good.find((g) => g !== one);
    said.push(`It failed (${one.note}${one.caused ? "; we caused it" : ""})${andSo(more)}${next ? next.service === spare?.service ? `, so we asked our spare, ${next.service}, ${ofSpare}` : `, so ${next.service} answered${limited(next.service) && `, with ${limited(next.service)}`}` : ""}.`);
  }
  const later = rows.filter(isNew).find((r): r is CallRow => r.step === "call" && answered(r));
  if (later) said.push(`Asked anew, the search gave ${later.service}. Its answer does not replace this check.`);
  return said.join(" ");
}
const NOT_SENT = new Set<string>(["budget", "busy"]);
