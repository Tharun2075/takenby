/**
 * A domain at whose own address a page was seen is not told as one that can be registered, whatever that page was. When
 * the registrar says that it is free, the two do not agree, and its price goes too.
 */
import type { Answer, DomainFact } from "./facts.ts";
import { isOnPlace } from "./places.ts";

export type Seen = Pick<Answer, "checks" | "followUps" | "places" | "sites">;
/** Every address at which a search or a service met a page, also one that its site did not show us. */
function hostsSeen({ checks, followUps, places = [], sites }: Seen): string[] {
  const web = checks.web.state === "answered" ? checks.web.facts : null;
  // Only the spare finds companies by their pages. The usual service has a record, and has seen no page.
  const spare = checks.companies.state === "answered" && checks.companies.facts.spare ? checks.companies.facts.companies : [];
  const again = Object.values(followUps.again ?? {}).flatMap((a) => (a.state === "answered" ? [a] : []));
  const looked = places.flatMap((p) => (p.state === "answered" ? [p] : []));
  const pages = [web?.site, web?.entry, ...(web?.mentions ?? []), ...spare, ...again.map((a) => a.page), ...looked.map((p) => p.page)];
  return [
    ...pages.flatMap((page) => (page?.url ? [new URL(page.url).hostname] : [])),
    ...[web, ...again, ...looked].flatMap((part) => part?.seen ?? []),
    ...(sites?.state === "answered" ? sites.sites.map((s) => s.site) : []),
  ];
}

/** The same answer, with "unsure" for each domain that the registrar calls free and that has a page. */
export function agreed<Of extends Seen>(answer: Of): Of {
  const { checks: { domains }, followUps: { variants } } = answer;
  const hosts = hostsSeen(answer);
  const isSeen = (d: DomainFact) => d.state === "free" && hosts.some((host) => isOnPlace(host, d.domain));
  const now = { ...answer };
  if (domains.state === "answered" && domains.facts.domains.some(isSeen)) {
    const told = domains.facts.domains.map((d): DomainFact => (isSeen(d) ? { domain: d.domain, state: "unsure", url: d.url } : d));
    now.checks = { ...answer.checks, domains: { ...domains, facts: { ...domains.facts, domains: told } } };
  }
  if (variants?.state === "answered" && variants.free.some(isSeen)) now.followUps = { ...answer.followUps, variants: { ...variants, free: variants.free.filter((d) => !isSeen(d)) } };
  return now;
}
/** What the page draws of it. */
export const domainsOf = ({ checks: { domains }, followUps: { variants } }: Seen): { domains: DomainFact[]; longer: DomainFact[] } =>
  ({ domains: domains.state === "answered" ? domains.facts.domains : [], longer: variants?.state === "answered" ? variants.free : [] });
