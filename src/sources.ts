/**
 * Two basic checks have two sources each: the company register has GLEIF and UK Companies House, and the domains have the registrar and
 * the .com registry. This file makes one check of the two registers, and writes down for the record which source answered and through which
 * service, with the place that Produck's search gave it. A source that did not answer is named as not read, and never as "none".
 */
import { heldCom } from "./com-page.ts";
import type { Answer, CallRow, CheckResult, Part, RanRow, SearchRow, SourceRead, Sources } from "./facts.ts";
import { spellingsOf } from "./names.ts";

/** The check is answered when one of the two registers is. `unread` then says why GLEIF is not. */
export function joined({ checks: { legal }, followUps: { lei, uk } }: Pick<Answer, "checks" | "followUps">): CheckResult<"legal"> {
  const why = legal.state === "failed" ? legal.why : legal.facts.unread;
  if (why === undefined) return legal;
  const { id, service, ms } = legal;
  if (lei?.state === "answered") return { id, service, ms, cached: lei.cached, ...(lei.savedAt && { savedAt: lei.savedAt }), state: "answered", facts: lei.facts };
  if (legal.state === "failed" && uk?.state === "answered") return { id, service: uk.service, ms, cached: uk.cached, ...(uk.savedAt && { savedAt: uk.savedAt }), state: "answered", facts: { entities: [], total: 0, read: 0, unread: why } };
  return legal;
}

/** The .com about which the registry is asked: one that the registrar calls held, or the name's own when the registrar failed. Never one that it says can be registered. */
export function comToAsk(answer: Pick<Answer, "name" | "checks">): string | null {
  const { domains } = answer.checks;
  if (domains.state === "answered") return heldCom(answer);
  const [label] = spellingsOf(answer.name);
  return label === undefined ? null : `${label}.com`;
}

type By = Pick<SourceRead, "service" | "place" | "offered" | "insteadOf" | "saved" | "ours">;
/** Why one that is written in our code was taken, when the search itself was the reason. */
const noneOffered = (why: string | null): string => (/^search failed: no answer within/.test(why ?? "") ? "did not answer in time" : why?.startsWith("search failed") ? "failed" : why?.startsWith("search found only our spare") ? "gave no other" : "gave none that fits");
/** How a service came to read the page of a source, from the rows of the run. */
function pageBy(part: Part, service: string, ran: RanRow[]): { by: By; how: string } {
  const rows = ran.filter((r) => r.part === part);
  const search = rows.findLast((r): r is SearchRow => r.step === "search");
  const call = rows.findLast((r): r is CallRow => r.step === "call" && r.service === service && r.outcome === "ok");
  if (!search || call?.source === "saved") return { by: { service, saved: true }, how: "in an earlier check, at most a day ago" };
  const place = search.servicesFound.indexOf(service) + 1;
  const before = call?.switchedFrom;
  const isOurs = search.pinnedBecause !== null || call?.pinned === true || place === 0;
  const how = isOurs ? `the one written in our code${search.pinnedBecause === null && (before || call?.leftAlone) ? "" : `, as Produck's search ${noneOffered(search.pinnedBecause)}`}` : place === 1 ? "which Produck's search put first"
    : `number ${place} in the order of Produck's search${before || call?.leftAlone ? "" : " and the first that can do it"}`;
  const instead = before ? `, after ${before} had failed` : call?.leftAlone ? `, as ${call.leftAlone.service} had asked us to wait` : "";
  const insteadOf = before ?? call?.leftAlone?.service;
  return { by: { service, offered: search.servicesFound, ...(place > 0 && { place }), ...(insteadOf && { insteadOf }), ...(isOurs && { ours: true as const }) }, how: `${how}${instead}` };
}
const asPage = (source: string, part: Part, service: string, ran: RanRow[], what = "read"): SourceRead => {
  const { by, how } = pageBy(part, service, ran);
  return { source, state: "answered", ...by, said: `${source}, ${what} by ${service}${by.saved ? " " : ", "}${how}` };
};
const unread = (source: string): SourceRead => ({ source, state: "failed", service: "", said: source });
const own = (source: string, service: string): SourceRead => ({ source, state: "answered", service, said: `${source}, asked through ${service}` });

/** What each of the two checks rests on, as far as it is known. A source that is still to be read is not in it. */
export function sourcesOf({ checks: { legal, domains }, followUps: { lei, uk, registry }, ran }: Pick<Answer, "checks" | "followUps" | "ran">): Sources {
  const gleif = lei?.state === "answered" ? asPage("GLEIF", "lei", lei.service, ran, "read as a page")
    : legal.state === "failed" || legal.facts.unread !== undefined ? unread("GLEIF") : own("GLEIF", legal.service);
  return {
    legal: [gleif, ...(uk ? [uk.state === "answered" ? asPage("UK Companies House", "register", uk.service, ran) : unread("UK Companies House")] : [])],
    domains: [domains.state === "answered" ? own("the registrar", domains.service) : unread("the registrar"),
      ...(registry ? [registry.state === "answered" ? asPage("the .com registry", "registry", registry.service, ran) : unread("the .com registry")] : [])],
  };
}
