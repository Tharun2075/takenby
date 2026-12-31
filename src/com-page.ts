/**
 * Who is at the name's own .com. It quotes how the page there calls itself, or what a check of ours has found there already,
 * and claims no more: a title proves neither an owner nor a company. So nothing here changes the advice or the headline.
 */
import { offerOf } from "./domain-offer.ts";
import type { Answer, ComPage, Failed, PageAt, PageSays } from "./facts.ts";
import { partsOf } from "./kind.ts";
import { mentions, sameName, spellingsOf, webLink, withoutHidden } from "./names.ts";
import { hostOf, type Piece } from "./page-lines.ts";
import { asksCookies, isSignIn, shownInstead, statusSays } from "./place-rule.ts";
import { untitled } from "./sites.ts";

/** The most paid tries for it, the second try and another service included. */
export const MOST_ON_COM = 2;
/** So much of a title is quoted. */
const LONGEST = 120;

/** Text of a page in one line, as text. Quotation marks like ours would let it end the quotation by itself. */
export function quotable(text: string, most = LONGEST): string {
  const plain = withoutHidden(text).replace(/[\p{Cc}\s]+/gu, " ").replace(/[“”„‟]/g, '"').trim();
  const signs = [...plain];
  return signs.length > most ? `${signs.slice(0, most - 1).join("").trimEnd()}…` : plain;
}

/** Where names are offered for sale, or stand until somebody uses them. */
const SELLERS = ["sedo.com", "sedoparking.com", "dan.com", "afternic.com", "hugedomains.com", "godaddy.com", "undeveloped.com", "brandbucket.com", "squadhelp.com", "atom.com", "buydomains.com",
  "domainmarket.com", "efty.com", "above.com", "bodis.com", "parkingcrew.net", "namecheap.com", "porkbun.com", "dynadot.com", "uniregistry.com", "domainnamesales.com", "spaceship.com",
  "namebrokers.com", "domainnames.com", "domainagents.com", "snapnames.com", "namejet.com", "dropcatch.com", "saw.com", "mediaoptions.com", "gritbrokerage.com", "brandpa.com", "brandroot.com", "novanym.com", "flippa.com",
  "epik.com", "name.com", "namesilo.com", "sav.com", "parklogic.com", "networksolutions.com"];
const NOT_READY = /\b(?:coming soon|under construction|launching soon|opening soon)\b|^(?:welcome to (?:nginx|openresty|centos|apache)\b.*|apache2? .*default page.*|iis (?:windows|\d).*|it works!?|(?:web ?site |web ?server(?:'s)? |plesk |cpanel )?default (?:web ?)?(?:page|site)|test page.*|future home of .*|index of \/.*|hello,? world!?|(?:just )?another wordpress site)$/i;
/** Titles of an error page. A refusal, and a page that did not work just then, are read by the rule for every page that is opened. */
const [NO_PAGE, MAINTENANCE, BROKEN] = [
  /^(?:(?:(?:http |error )*4(?:04|10)[:,]? ?)?(?:the )?(?:page|site|website|file)? ?(?:was |is )?not found|(?:http |error )*4(?:04|10))$/i,
  /^(?:(?:the |our |this )?(?:web ?)?(?:site |page )?(?:is )?(?:currently )?(?:down for |under(?:going)? |in )?(?:scheduled )?maintenance(?: mode)?)$/i,
  /^(?:error|(?:account|website|site|domain) (?:is |has been )?(?:suspended|expired|disabled)|(?:http |error )*4\d\d)$/i,
];
/** A title that stands on any page. */
const EMPTY = /^(?:home(?: ?page)?|index|welcome!?|untitled(?: (?:document|page|site))?|web ?site|web ?page|document|page|main|start|new tab|loading\.*|\W*)$/i;
const ADDRESS = /^(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}\/?$/i;

/**
 * What the page at the .com says of itself. When it looks like none of these, it is a title. An offer and a refusal are read by the rules
 * for every page (domain-offer.ts, place-rule.ts). Only here the status and the address it led to are known too.
 */
export function readTitle({ title, url, status, start = "" }: Pick<PageAt, "title" | "url" | "status" | "start">, domain: string, name: string): PageSays {
  const page = { title, heading: start.split("\n")[0]! };
  const instead = shownInstead(page, name);
  if (instead?.kind === "robot check") return "robot check";
  const failed = statusSays(status);
  if (failed) return failed;
  const host = hostOf(url);
  if (!isSameHost(host, domain) && SELLERS.some((seller) => host === seller || host.endsWith(`.${seller}`))) return "for sale";
  // Wherever it led, it is the first page of this address.
  const offer = offerOf({ title, url: new URL(`https://${domain}/`) }, name, spellingsOf(name));
  if (offer) return offer.parked ? "parked" : "for sale";
  if (instead) return ({ login: "login", refused: "refused", failing: "not working" } as const)[instead.kind];
  if (isSignIn(url, name)) return "login";
  if (asksCookies(page, domain)) return "cookies";
  return title === "" ? "no title" : titleSays(title, name);
}
/** What is left to say of a title, also of one that a search gave: no page, no content yet, or nothing of who is there. */
function titleSays(title: string, name: string): PageSays {
  // The name may be such a word itself.
  const parts = partsOf(title).filter((part) => !sameName(part, name));
  const has = (what: RegExp) => parts.some((part) => what.test(part.replace(/[\s.!]+$/, "")));
  // "Name is down for maintenance"
  if (parts.some((part) => part.toLowerCase().startsWith(`${name.toLowerCase()} is `) && MAINTENANCE.test(part.slice(name.length + 1).replace(/[\s.!]+$/, "")))) return "maintenance";
  for (const [words, says] of [[NO_PAGE, "no page"], [MAINTENANCE, "maintenance"], [BROKEN, "error"], [NOT_READY, "not ready"]] as const) if (has(words)) return says;
  return ADDRESS.test(title) || (EMPTY.test(title) && !sameName(title, name)) ? "empty title" : "title";
}
/** Nothing is known then, and nobody is denied. */
const UNSEEN = "so we did not see who is there.";
const LOOKS: Record<Exclude<PageSays, "title" | "no title">, string> = {
  "for sale": "That looks like an offer to sell the domain, so it shows nobody who uses the name.",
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

/** What the companies check or the web check has found at exactly this address, so that nobody is asked. */
export function knownCom({ name, checks: { companies, web } }: Pick<Answer, "name" | "checks">, domain: string): ComPage | null {
  const company = companies.state === "answered" ? companies.facts.companies.find((c) => c.domain !== "" && isSameHost(c.domain, domain)) : undefined;
  if (company && companies.state === "answered") {
    const called = quotable(company.name);
    return { domain, state: "answered", from: "companies", service: companies.service, company: called, url: webLink(company.url)?.href ?? `https://${domain}/`, said: `The companies service lists ${called} with this domain, ${domain}.` };
  }
  if (web.state !== "answered") return null;
  // One that refused the search too is opened. A question about cookies stands on a page that the search did see, so that costs no call.
  const isCookies = (m: { title: string }) => asksCookies({ title: m.title, heading: "" }, domain);
  const there = web.facts.mentions.filter((m) => (!m.refused || isCookies(m)) && isSameHost(new URL(m.url).hostname, domain) && m.title !== untitled(new URL(m.url)));
  // The first page of the website tells more than a page below it.
  const pages = [...there].sort((a, b) => Number(new URL(a.url).pathname !== "/") - Number(new URL(b.url).pathname !== "/")).map((m) => {
    const title = quotable(m.title);
    return { url: m.url, title, says: m.offer ? (m.offer.parked ? "parked" as const : "for sale" as const) : m.refused ? "cookies" as const : titleSays(title, name) };
  });
  // A title that says nothing of who is there is no answer yet.
  const page = pages.find(({ says }) => says === "title" || says === "for sale" || says === "parked") ?? pages.find(({ says }) => says === "cookies");
  if (!page) return null;
  const { pathname } = new URL(page.url);
  const at = pathname === "/" ? domain : `the page ${quotable(`${domain}${pathname}`, 80)}`;
  return { domain, state: "answered", from: "web", service: web.service, ...page, ...holds(page, name), said: [`The web search lists ${at} with the title “${page.title}”.`, ...looksOf(page.says)].join(" ") };
}
const holds = ({ says, title }: { says: PageSays; title: string }, name: string) => (says === "title" && mentions(title, name) ? { holder: true as const } : {});
const looksOf = (says: PageSays): string[] => (says === "title" || says === "no title" ? [] : [LOOKS[says]]);

/** What the page said that a service opened, or that a search service has a copy of. */
export function readCom(domain: string, name: string, page: PageAt, by: { service: string; cached: boolean; savedAt?: string | undefined }): ComPage {
  const title = quotable(page.title);
  const url = webLink(page.url)?.href ?? `https://${domain}/`;
  const host = hostOf(url);
  const says = readTitle({ title, url, status: page.status, ...(page.start && { start: page.start }) }, domain, name);
  const leadsTo = isSameHost(host, domain) ? undefined : host;
  const failed = says === "robot check" ? null : statusSays(page.status);
  const what = title === "" ? "a page without a title" : `a page titled “${title}”`;
  const who = leadsTo ? `${domain} leads to ${leadsTo}, which` : domain;
  const said = failed ? `${who} ${{ "no page": `answers that there is no page (${page.status}), so it shows nobody who uses the name.`, refused: `refused to show us the page (${page.status}), ${UNSEEN}`,
    "not working": `did not work when we asked (${page.status}), ${UNSEEN}`, error: `answers with the status ${page.status}, ${UNSEEN}` }[failed]}`
    : [page.copy ? `The search service ${by.service} has a copy of ${domain}, ${what}.` : leadsTo ? `${domain} leads to ${leadsTo}, ${what}.` : `${domain} opens ${what}.`, ...looksOf(says)].join(" ");
  return { domain, state: "answered", from: "page", service: by.service, cached: by.cached, ...(by.savedAt && { savedAt: by.savedAt }), title, url, says, status: page.status, ...(leadsTo && { leadsTo }), ...holds({ says, title }, name), said };
}

/** We saw a page there. Not when it refused us, did not work, or was not there. */
export const wasShown = (com: ComPage | undefined): com is Extract<ComPage, { from: "page" }> =>
  com?.state === "answered" && com.from === "page" && ["title", "no title", "empty title", "for sale", "parked", "not ready"].includes(com.says);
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
