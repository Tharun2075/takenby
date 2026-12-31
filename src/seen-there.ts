/**
 * A domain at whose own address a page was seen is not told as one that can be registered, whatever that page was, and neither is
 * one that a page anywhere offers. When the registrar says that it is free, the two do not agree, and its price goes too.
 */
import type { Answer, ComPage, DomainFact, Found } from "./facts.ts";
import { hasLabel, spellingsOf } from "./names.ts";
import { isOnPlace } from "./places.ts";

export type Seen = Pick<Answer, "checks" | "followUps" | "places" | "sites" | "name">;
/** The page at the name's own .com, and where it led to. One that is not there was not seen, nor one that did not answer. The usual company service has seen no page. */
const hostsOfCom = (com: ComPage | undefined): string[] =>
  (com?.state !== "answered" || com.from === "companies" || (com.from === "page" && (com.status === 404 || com.status === 410)) ? [] : [com.domain, new URL(com.url).hostname]);
/** Every address at which a search or a service met a page, also one that its site did not show us. */
function hostsSeen({ checks, followUps, places = [], sites }: Seen): string[] {
  const web = checks.web.state === "answered" ? checks.web.facts : null;
  // Only the spare finds companies by their pages. The usual service has a record, and has seen no page.
  const spare = checks.companies.state === "answered" && checks.companies.facts.spare ? checks.companies.facts.companies : [];
  const again = Object.values(followUps.again ?? {}).flatMap((a) => (a.state === "answered" ? [a] : []));
  const looked = places.flatMap((p) => (p.state === "answered" ? [p] : []));
  const { com, kindAsked } = followUps;
  const asked = kindAsked?.state === "answered" ? kindAsked : null;
  const pages = [web?.site, web?.entry, ...(web?.mentions ?? []), ...spare, ...again.map((a) => a.page), ...looked.map((p) => p.page), ...(asked?.pages ?? [])];
  return [
    ...pages.flatMap((page) => (page?.url ? [new URL(page.url).hostname] : [])),
    ...[web, asked, ...again, ...looked].flatMap((part) => part?.seen ?? []),
    ...hostsOfCom(com),
    ...(sites?.state === "answered" ? sites.sites.map((s) => s.site) : []),
  ];
}

/** An address of the name at which a page was seen, but none of those that the registrar was asked about. */
export const ownHostSeen = (answer: Seen): string | undefined => {
  const { domains } = answer.checks;
  const asked = domains.state === "answered" ? domains.facts.domains : [];
  return hostsSeen(answer).find((host) => hasLabel(host, spellingsOf(answer.name)) && !asked.some((d) => isOnPlace(host, d.domain)))?.replace(/^www\./, "");
};

/** Every page of the check that offers a domain of the name, whatever was asked when it was found. */
export function offersIn({ checks, followUps, places = [] }: Seen): Found[] {
  const again = Object.values(followUps.again ?? {}).flatMap((a) => (a.state === "answered" ? [...(a.page?.offer ? [a.page] : []), ...(a.offers ?? [])] : []));
  const all = [
    ...(checks.web.state === "answered" ? checks.web.facts.mentions.filter((m) => m.offer) : []), ...again,
    ...places.flatMap((p) => (p.state === "answered" ? p.offers ?? [] : [])),
    ...(followUps.kindAsked?.state === "answered" ? followUps.kindAsked.offers ?? [] : []),
  ];
  return all.filter((m, i) => all.findIndex((other) => other.url === m.url) === i);
}
/** A website was seen at this domain: a page that offers nothing and that somebody was shown. The register of companies counts too. */
export function siteAt({ checks, followUps, places = [] }: Seen, domain: string): boolean {
  const web = checks.web.state === "answered" ? checks.web.facts : null;
  const again = Object.values(followUps.again ?? {}).flatMap((a) => (a.state === "answered" && a.page ? [a.page] : []));
  const { com } = followUps;
  const pages = [web?.site, ...[...(web?.mentions ?? []), ...again].filter((m) => !m.offer && !m.refused), ...places.flatMap((p) => (p.state === "answered" && p.exact ? [p.page] : []))];
  return (checks.companies.state === "answered" && checks.companies.facts.companies.some((c) => c.domain === domain))
    || pages.some((page) => page && isOnPlace(new URL(page.url).hostname, domain))
    || (com?.state === "answered" && com.from === "page" && com.says === "title" && com.domain === domain);
}
/** Beside the domain, when a page offers one of the name and does not say which. Then it may be a .com. */
export const NOT_SAID_WHICH = "not certain: a page offers a domain of this name for sale";
/** What pages elsewhere say of a domain. A website that was seen there says more than an offer, which may be an old one, and so does a page of which the registrar knows nothing. */
export function offeredIn(answer: Seen): Record<string, string> {
  const { domains } = answer.checks;
  const all = domains.state === "answered" ? domains.facts.domains : [];
  const hosts = hostsSeen(answer);
  const isTold = (domain: string) => !siteAt(answer, domain) && !all.some((d) => d.domain === domain && (d.state === "free" || d.state === "unsure") && hosts.some((host) => isOnPlace(host, domain)));
  const [offers, offered] = [offersIn(answer), {} as Record<string, string>];
  for (const { offer } of offers) {
    const said = offer!.named ?? offer!.own;
    if (said && isTold(said)) offered[said] ??= offer!.parked ? "parked" : offer!.toLet ? "offered" : "offered for sale";
  }
  if (offers.some(({ offer }) => !offer!.own && !offer!.named)) for (const { domain, state } of all) if (domain.endsWith(".com") && state !== "held" && isTold(domain)) offered[domain] ??= NOT_SAID_WHICH;
  return offered;
}

/** The same answer, with "unsure" for each domain that the registrar calls free and that has a page or is offered. */
export function agreed<Of extends Seen>(answer: Of): Of {
  const { checks: { domains }, followUps: { variants } } = answer;
  const [hosts, offered] = [hostsSeen(answer), offeredIn(answer)];
  const isSeen = (d: DomainFact) => d.state === "free" && (offered[d.domain] !== undefined || hosts.some((host) => isOnPlace(host, d.domain)));
  const now = { ...answer };
  if (domains.state === "answered" && domains.facts.domains.some(isSeen)) {
    const told = domains.facts.domains.map((d): DomainFact => (isSeen(d) ? { domain: d.domain, state: "unsure", ...(offered[d.domain] && { offered: offered[d.domain]! }), url: d.url } : d));
    now.checks = { ...answer.checks, domains: { ...domains, facts: { ...domains.facts, domains: told } } };
  }
  if (variants?.state === "answered" && variants.free.some(isSeen)) now.followUps = { ...answer.followUps, variants: { ...variants, free: variants.free.filter((d) => !isSeen(d)) } };
  return now;
}
/** The answer from which the advice on the page was read, with the domains as they are told now. */
export function toldAs<Of extends Seen>(of: Of, now: Seen): Of {
  const { checks: { domains }, followUps: { variants } } = agreed(now);
  return { ...of, checks: { ...of.checks, domains }, followUps: { ...of.followUps, variants } };
}
/** What the page draws of it. */
export const domainsOf = ({ checks: { domains }, followUps: { variants } }: Seen): { domains: DomainFact[]; longer: DomainFact[] } =>
  ({ domains: domains.state === "answered" ? domains.facts.domains : [], longer: variants?.state === "answered" ? variants.free : [] });
