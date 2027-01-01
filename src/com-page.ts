/**
 * Who is at the name's own .com. It quotes how the page there calls itself, or what a check of ours has found there already,
 * and claims no more: a title proves neither an owner nor a company. So nothing here changes the advice or the headline.
 */
import { isSeller, MAY_OFFER, mayOffer, offerOf, speaksOfDomains } from "./domain-offer.ts";
import type { Answer, ComPage, Failed, PageAt, PageSays } from "./facts.ts";
import { partsOf } from "./kind.ts";
import { cutTitle, mentions, sameName, spellingsOf, webLink } from "./names.ts";
import { hostOf, type Piece } from "./page-lines.ts";
import { asksCookies, isSignIn, refusedAt, shownInstead, statusSays, titleIs } from "./place-rule.ts";
import { untitled } from "./sites.ts";

/** The most paid tries for it, the second try and another service included. */
export const MOST_ON_COM = 2;

/** Text of a page in one line, as text. Quotation marks like ours would let it end the quotation by itself. */
export const quotable = (text: string, most?: number): string => cutTitle(text, most).replace(/[“”„‟]/g, '"');

const NOT_READY = /\b(?:coming soon|under construction|launching soon|opening soon)\b|^(?:welcome to (?:nginx|openresty|centos|apache)\b.*|apache2? .*default page.*|iis (?:windows|\d).*|it works!?|(?:web ?site |web ?server(?:'s)? |plesk |cpanel )?default (?:web ?)?(?:page|site)|test page.*|future home of .*|index of \/.*|hello,? world!?|(?:just )?another wordpress site)$/i;
/** A title that stands on any page. */
const EMPTY = /^(?:home(?: ?page)?|index|welcome!?|untitled(?: (?:document|page|site))?|web ?site|web ?page|document|page|main|start|about(?: us)?|contact(?: us)?|new tab|loading\.*|\W*)$/i;
/** It says only that one can sign in, and not where. */
const ONLY_LOGIN = /^(?:log|sign)[ -]?in$/i;
const ADDRESS = /^(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}\/?$/i;

/**
 * What the page at the .com says of itself. When it looks like none of these, it is a title. An offer and a refusal are read by the rules
 * for every page (domain-offer.ts, place-rule.ts). Only here the status and the address it led to are known too.
 */
export function readTitle({ title, url, status, start = "" }: Pick<PageAt, "title" | "url" | "status" | "start">, domain: string, name: string): PageSays {
  const page = { title, heading: start.split("\n")[0]! };
  const instead = shownInstead(page, name, domain);
  if (instead?.kind === "robot check") return "robot check";
  const failed = statusSays(status);
  if (failed) return failed;
  const host = hostOf(url);
  // Where the address led to says it too, whatever the title is. Of a host that we do not know, only when the title says nothing.
  if (!isSameHost(host, domain) && (isSeller(host) || (speaksOfDomains(host) && saysNothing(title, name)))) return "for sale";
  // Wherever it led, it is the first page of this address.
  const [there, labels] = [{ title, url: new URL(`https://${domain}/`) }, spellingsOf(name)];
  const offer = offerOf(there, name, labels);
  if (offer) return offer.parked ? "parked" : "for sale";
  if (mayOffer(there, name, labels)) return "unclear";
  if (instead) return SAYS[instead.kind];
  if (isSignIn(url, name)) return "login";
  if (asksCookies(page, domain)) return "cookies";
  return title === "" ? "no title" : titleSays(title, name);
}
const SAYS = { "robot check": "robot check", login: "login", refused: "refused", failing: "not working", "no page": "no page", maintenance: "maintenance", suspended: "error", error: "error", cookies: "cookies" } as const;
/** What is left to say of a title, also of one that a search gave: no page, no content yet, or nothing of who is there. */
function titleSays(title: string, name: string): PageSays {
  // The name may be such a word itself.
  const parts = partsOf(title).filter((part) => !sameName(part, name));
  const kindOf = (part: string) => shownInstead({ title: part, heading: "" }, "")?.kind;
  // "Name is down for maintenance"
  if (parts.some((part) => part.toLowerCase().startsWith(`${name.toLowerCase()} is `) && kindOf(part.slice(name.length + 1)) === "maintenance")) return "maintenance";
  for (const kind of ["no page", "maintenance", "suspended", "error"] as const) if (parts.some((part) => kindOf(part) === kind)) return SAYS[kind];
  if (parts.some((part) => NOT_READY.test(part.replace(/[\s.!]+$/, "")))) return "not ready";
  return saysNothing(title, name) ? "empty title" : "title";
}
const saysNothing = (title: string, name: string): boolean => title === "" || ADDRESS.test(title) || (EMPTY.test(title) && !sameName(title, name));
/** Nothing is known then, and nobody is denied. */
const UNSEEN = "so we did not see who is there.";
const LOOKS: Record<Exclude<PageSays, "title" | "no title">, string> = {
  "for sale": "That looks like an offer to sell the domain, so it shows nobody who uses the name.",
  unclear: "It was not confirmed that somebody uses the name.",
  parked: "That looks like a parked page, so it shows nobody who uses the name.",
  "not ready": "That looks like a page without content yet, so it shows nobody who uses the name.",
  "no page": "That says that there is no page, so it shows nobody who uses the name.",
  refused: `That is a refusal, ${UNSEEN}`,
  "not working": `That says that the page did not work when we asked, ${UNSEEN}`,
  maintenance: `That says only that the website is down for maintenance, ${UNSEEN}`,
  error: `That looks like an error page, ${UNSEEN}`,
  login: "That looks like a login page, so we did not see what is behind it.",
  "robot check": "That is a check for robots, so we did not see the page behind it.",
  cookies: `That is only a question about cookies, ${UNSEEN}`,
  "empty title": "That title does not say who is there.",
};

const isSameHost = (a: string, b: string): boolean => a.replace(/^www\./, "").toLowerCase() === b.replace(/^www\./, "").toLowerCase();
const TELLS_NOTHING = "That tells nothing about the name.";

/** The name's own .com that cannot be registered. Null when there is none, or when the registrar did not say. */
export const heldCom = ({ checks: { domains } }: Pick<Answer, "checks">): string | null =>
  (domains.state === "answered" ? domains.facts.domains.find((d) => d.domain.endsWith(".com") && d.state === "held")?.domain ?? null : null);

/** The name's own .com domains when none is known to be held. A page read there in the last day is still known, whatever the registrar says now. */
export const otherComs = ({ name, checks: { domains } }: Pick<Answer, "name" | "checks">): string[] =>
  (domains.state === "answered" ? domains.facts.domains.map((d) => d.domain).filter((d) => d.endsWith(".com")) : spellingsOf(name).map((label) => `${label}.com`));

/** "Error 403" says less than words do, so the page is opened. "1020: Access denied" is what a guard in front of the site says to everybody like us. */
const ONLY_NUMBER = /\berror 4\d\d\b/i;
const GUARD_NUMBER = /(?:^|[|·•] *)1\d{3}: /;

/** What the companies check or the web check has found at exactly this address, so that nobody is asked. */
export function knownCom({ name, checks: { companies, web } }: Pick<Answer, "name" | "checks">, domain: string): ComPage | null {
  const company = companies.state === "answered" ? companies.facts.companies.find((c) => c.domain !== "" && isSameHost(c.domain, domain)) : undefined;
  if (company && companies.state === "answered") {
    const called = quotable(company.name);
    return { domain, state: "answered", from: "companies", service: companies.service, company: called, url: webLink(company.url)?.href ?? `https://${domain}/`, said: `The companies service lists ${called} with this domain, ${domain}.` };
  }
  if (web.state !== "answered") return null;
  const there = web.facts.mentions.filter((m) => isSameHost(new URL(m.url).hostname, domain) && m.title !== untitled(new URL(m.url)));
  // The first page of the website tells more than a page below it.
  const pages = [...there].sort((a, b) => Number(new URL(a.url).pathname !== "/") - Number(new URL(b.url).pathname !== "/")).map((m) => {
    const [title, instead] = [quotable(m.title), m.refused === undefined ? null : refusedAt(m.title, name, domain)];
    // A page that refused the search too is opened, unless its title says enough already.
    const isEnough = instead !== null && (instead.kind === "cookies" || ("enough" in instead && instead.enough === true) || GUARD_NUMBER.test(m.title) || (titleIs(m.title, name) && !ONLY_NUMBER.test(m.title) && ["robot check", "refused", "failing", "login"].includes(instead.kind)));
    return { url: m.url, title, says: m.offer ? (m.offer.parked ? "parked" as const : "for sale" as const) : m.refused === MAY_OFFER ? "unclear" as const : instead ? SAYS[instead.kind] : titleSays(title, name), isEnough };
  });
  // A title that says nothing of who is there is no answer yet.
  const said = pages.find(({ says }) => says === "title" || says === "for sale" || says === "parked") ?? pages.find(({ says, isEnough }) => says === "unclear" || isEnough);
  const { isEnough: _, ...page } = said ?? { isEnough: false, url: "", title: "", says: "no title" as const };
  if (!said) return null;
  const { pathname } = new URL(page.url);
  const at = pathname === "/" ? domain : `the page ${quotable(`${domain}${pathname}`, 80)}`;
  return { domain, state: "answered", from: "web", service: web.service, ...page, ...holds(page, name), said: [`The web search lists ${at} with the title “${page.title}”.`, ...looksOf(page.says, page.title, domain, name)].join(" ") };
}
const holds = ({ says, title }: { says: PageSays; title: string }, name: string) => (says === "title" && mentions(title, name) ? { holder: true as const } : {});
const looksOf = (says: PageSays, title: string, domain: string, name: string): string[] => {
  if (says === "title" || says === "no title") return [];
  return [says === "for sale" && offerOf({ title, url: new URL(`https://${domain}/`) }, name, spellingsOf(name))?.toLet ? "That looks like an offer of the domain, so it shows nobody who uses the name." : LOOKS[says]];
};

/** What the page said that a service opened, or that a search service has a copy of. */
export function readCom(domain: string, name: string, page: PageAt, by: { service: string; cached: boolean; savedAt?: string | undefined }): ComPage {
  const title = quotable(page.title);
  const url = webLink(page.url)?.href ?? `https://${domain}/`;
  const host = hostOf(url);
  const says = readTitle({ title, url, status: page.status, ...(page.start && { start: page.start }) }, domain, name);
  const leadsTo = isSameHost(host, domain) ? undefined : host;
  const failed = says === "robot check" ? null : statusSays(page.status);
  const isBare = says === "empty title" || (says === "login" && ONLY_LOGIN.test(page.title.trim()) && !sameName(page.title, name));
  const what = isBare ? "a page that does not say who is there" : title === "" ? "a page without a title" : `a page titled “${title}”`;
  const who = leadsTo ? `${domain} leads to ${leadsTo}, which` : domain;
  const said = failed ? `${who} ${{ "no page": `answers that there is no page (${page.status}), so it shows nobody who uses the name.`, refused: `refused to show us the page (${page.status}), ${UNSEEN}`,
    "not working": `did not work when we asked (${page.status}), ${UNSEEN}`, error: `answers with the status ${page.status}, ${UNSEEN}` }[failed]}`
    : [page.copy ? `The search service ${by.service} has a copy of ${domain}, ${what}.` : leadsTo ? `${domain} leads to ${leadsTo}, ${what}.` : `${domain} opens ${what}.`, ...(isBare ? [] : looksOf(says, title, domain, name))].join(" ");
  return { domain, state: "answered", from: "page", service: by.service, cached: by.cached, ...(by.savedAt && { savedAt: by.savedAt }), title, url, says, status: page.status, ...(leadsTo && { leadsTo }), ...holds({ says, title }, name), said };
}

/** We saw a page there. Not when it refused us, did not work, or was not there. */
export const wasShown = (com: ComPage | undefined): com is Extract<ComPage, { from: "page" }> =>
  com?.state === "answered" && com.from === "page" && ["title", "no title", "empty title", "for sale", "unclear", "parked", "not ready"].includes(com.says);
/** A search has found a page below an address whose first page is not there. Then only the first page is denied. */
export function besideFound(com: ComPage, { checks: { web } }: Pick<Answer, "checks">): ComPage {
  if (com.state !== "answered" || com.from !== "page" || com.says !== "no page" || web.state !== "answered" || !web.facts.mentions.some((m) => isSameHost(new URL(m.url).hostname, com.domain))) return com;
  return com.said.startsWith("The first page") ? com : { ...com, said: `The first page of ${com.said.replace("so it shows", "so that page shows")}` };
}

/** It was not asked, or got no answer. */
export function unreadCom(domain: string, failed: Failed): ComPage {
  return { domain, ...failed, said: `The page at ${domain} ${failed.notRun ? "was not read" : "could not be read"}: ${failed.why}. ${TELLS_NOTHING}` };
}
export const notReadCom = (domain: string, why: string): ComPage => unreadCom(domain, { state: "failed", why, notRun: true });

/** "Who holds it" with the page at the .com, when its title has the name. The title itself stands in the line of the .com. A website that stands there already is not named twice. */
export function whoWith(who: Piece[], com: ComPage | undefined): Piece[] {
  if (com?.state !== "answered" || com.from === "companies" || !com.holder) return who;
  const hosts = [com.domain, hostOf(com.url)];
  if (who.some((piece) => typeof piece !== "string" && hosts.includes(hostOf(piece.url)))) return who;
  const own: Piece[] = [{ text: com.domain, url: com.url }, ": the page there has this name in its title."];
  const [first, ...rest] = who;
  if (typeof first !== "string") return [...who, " And ", ...own];
  // What was true without this page is not said beside it.
  if (first.startsWith("Nobody with exactly this name was found") || first === "We name no holder.") return own;
  return [first.replace(/^We name no holder\. /, ""), ...rest, " And ", ...own];
}
