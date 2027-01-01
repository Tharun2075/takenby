/**
 * The one rule by which a page on a place the visitor chose may move the verdict:
 *
 *   1. the search result is about something with exactly this name,
 *   2. the page was read again, answered, is still on that place, and carries exactly the name.
 *
 * A similar name, a dead link, or a page that only mentions the word never moves it.
 * Setting PLACES_COUNT=off turns the rule off: then no page is read again, so none counts.
 */
import type { PlaceResult, ReadBackFacts } from "./facts.ts";
import { withoutStore } from "./app-stores.ts";
import { partsOf } from "./kind.ts";
import { domainLabel, isOwnHost, mentions, type Name, sameName } from "./names.ts";
import { CODE_HOSTS } from "./needs.ts";
import { isOnPlace } from "./places.ts";
import { CallError } from "./reliability.ts";

export function countsForVerdict(result: PlaceResult): boolean {
  return result.state === "answered" && result.page !== null && result.exact && result.readBack?.state === "answered" && result.readBack.works;
}

/** Lists, searches and articles use a word without anybody holding it. */
const NOT_A_HOLDER =
  /^(?:search|find|market|tags?|topics?|category|categories|collections?|browse|explore|keywords?|discover|lists?|blogs?|articles?|news|wiki|posts?|stories|story|questions?|forums?|discussions?|threads?|comments?|help|docs|dictionary|definition)$/i;

/** First parts of a code host's addresses that are not accounts. */
const NOT_ACCOUNTS = new Set(["about", "apps", "collections", "contact", "customer-stories", "enterprise", "events", "explore", "features", "issues", "login", "marketplace", "orgs", "pricing", "pulls", "readme", "search", "security", "settings", "signup", "site", "solutions", "sponsors", "topics", "trending", "users"]);
export const isAccount = (part: string): boolean => /^[\w.-]+$/.test(part) && !NOT_ACCOUNTS.has(part.toLowerCase());

export interface Project { host: string; path: string; url: string }
/** The code project that an address on a code host leads to, when the project itself has this name. */
export function projectAt(url: URL, name: string): Project | null {
  const host = url.hostname.replace(/^www\./, "");
  if (!CODE_HOSTS.includes(host)) return null;
  let parts = url.pathname.split("/").filter(Boolean);
  if (host === "sourceforge.net") parts = parts[0] === "projects" || parts[0] === "p" ? parts.slice(0, 2) : [];
  // Groups may lie in groups there; "-" ends the project's own address.
  else if (host === "gitlab.com") parts = parts.includes("-") ? parts.slice(0, parts.indexOf("-")) : parts;
  else parts = parts.slice(0, 2);
  const [first, last] = [parts[0], parts.at(-1)];
  if (parts.length < 2 || !isAccount(first!) || !/^[\w.-]+$/.test(last!) || !sameName(last!.replace(/\.git$/, ""), name)) return null;
  const path = parts.join("/").replace(/\.git$/, "");
  return { host, path, url: `https://${host}/${path}` };
}

/** "Name: a short line | Site" is about Name; "Name guide - Site" is not. */
export function titleIs(title: string, name: string): boolean {
  const [first = ""] = title.split(/\s+[-–—|·•]\s+|:\s+|,\s+|\s+\(/);
  return sameName(first, name);
}

/** A site's own search shows any word that is typed, so such a page says nothing about the name. */
export function isSearchPage(url: URL): boolean {
  return /\/(?:search|find|s|results?|suche|recherche)(?:\/|$)/i.test(url.pathname)
    || [...url.searchParams.keys()].some((key) => /^(?:q|k|s|query|search(?:_?(?:query|term|text))?|keywords?|terms?)$/i.test(key));
}

/**
 * The part of an address that the site chose for this page. The site's own name is left out, and so
 * is the query part, which anybody can write; only an "id" there names the page itself.
 */
export function readableAddress(url: URL, place: string): string {
  const address = `${url.hostname.slice(0, -place.length)} ${url.pathname} ${url.searchParams.get("id") ?? ""}`;
  try {
    return decodeURIComponent(address);
  } catch {
    return address;
  }
}

/** False for a list, a search or an article. When the visitor is naming a blog, the site's blogs are what we look for. */
export const mayHold = (url: URL, kind = ""): boolean =>
  !isSearchPage(url) && !url.pathname.split("/").some((part) => NOT_A_HOLDER.test(part) && !mentions(kind, part) && !mentions(`${kind}s`, part));

export function isExactPage(title: string, url: URL, name: Name, place: string, kind?: string): boolean {
  return titleIs(withoutStore(title, place), name.display) && mentions(readableAddress(url, place), name.display) && mayHold(url, kind);
}

/** What a site shows in place of a page, as a whole part of its title or heading, and what we say of it. */
type Instead = { kind: "robot check" | "refused" | "failing" | "login" | "no page" | "suspended" | "maintenance" | "error"; why: string; /** The title of a search result says enough, so nobody is paid to open the page at the .com for it. */ enough?: true };
const ERROR = "the site showed us an error";
const ROWS: [Instead["kind"], RegExp, string][] = [
  ["robot check", /^(?:just a moment|one moment,? please|please wait|attention required|one more step|(?:security|robot|bot|browser|human) (?:check|checkpoint|verification)|vercel security checkpoint|client challenge|captcha|ddos-guard|pardon our interruption|(?:checking your browser|(?:(?:please|let['’]s|we (?:just )?(?:need|have|want) to|press (?:&|and) hold to|to continue) )*(?:verify|verifying|confirm|prove|make sure|making sure|checking)(?: that| if)? you(?:['’]re| are)(?: an?| not an?)? (?:human|robot|bot)|are you (?:an? )?(?:human|robot|bot)|robot or human)\b.*)$/i, "the site showed us a robot check"],
  ["refused", /^(?:(?:(?:http )?(?:error )?(?:401|403|429)(?: error)?:? )?(?:access (?:is )?(?:denied|forbidden|blocked|restricted)|forbidden|unauthori[sz]ed|not authori[sz]ed|permission denied|too many requests|request blocked|you have been blocked)|(?:http )?error (?:401|403|429)|access to this (?:page|site|website) (?:has been|is) (?:denied|blocked|restricted))$/i, "the site refused to show us the page"],
  ["failing", /^(?:(?:(?:http )?(?:error )?5\d\d(?: error)?:? )?(?:service (?:temporarily )?unavailable|temporarily unavailable|internal server error|bad gateway|gateway time-?out)|(?:http )?error 5\d\d|(?:service|site|website|page) (?:is )?(?:temporarily |currently )?(?:un|not )available)$/i, ERROR],
  ["login", /^(?:please |member |account |user )?(?:log|sign)[ -]?(?:in|on)(?: (?:to|or|with|and|required)\b.*)?$|^authentication required$/i, "the site asked us to sign in"],
];
/** The same words in the languages that the rule for offers knows (domain-offer.ts), and what a guard in front of a site says when the site is down. */
const MORE: typeof ROWS = [
  ["robot check", /^(?:(?:einen moment|ein moment|un instant|un momento)(?:,? (?:bitte|s['’]il vous pla[iî]t|por favor))?|sind sie ein (?:mensch|roboter)|[êe]tes-vous un (?:humain|robot)|¿?(?:es|eres) (?:usted )?(?:un )?(?:humano|robot)|(?:sicherheitsprüfung|sicherheitsüberprüfung|vérification de sécurité|verificación de seguridad))$/i, "the site showed us a robot check"],
  ["refused", /^(?:(?:zugriff|zugang) (?:verweigert|verboten|gesperrt)|verboten|nicht (?:autorisiert|berechtigt)|zu viele anfragen|accès (?:refusé|interdit)|interdit|non autorisé|trop de requêtes|acceso (?:denegado|prohibido|restringido)|prohibido|no autorizado|demasiadas solicitudes)$/i, "the site refused to show us the page"],
  ["failing", /^(?:(?:(?:the |a )?(?:connection|request|operation|gateway) )?(?:has )?timed out|a timeout occurred|connection (?:refused|reset|failed)|(?:the )?(?:web )?server (?:is (?:down|returning an unknown error|unavailable)|error)|origin (?:is unreachable|dns error)|ssl handshake failed|invalid ssl certificate|(?:http |error )*1\d{3}|this (?:site|page) can['’]t be reached|(?:an )?error establishing a database connection|something went wrong|(?:der |die )?(?:dienst|seite|webseite|website|server) (?:ist )?(?:derzeit |momentan |zurzeit |vorübergehend )?nicht (?:verfügbar|erreichbar)|(?:interner )?serverfehler|zeitüberschreitung(?: der verbindung)?|(?:le |la )?(?:service|site|page|serveur) (?:est )?(?:temporairement |momentanément |actuellement )?(?:indisponible|non disponible|inaccessible)|erreur (?:interne(?: du serveur)?|(?:du )?serveur)|délai (?:de connexion |d['’]attente )?dépassé|(?:el |la )?(?:servicio|sitio|página|servidor) (?:está )?(?:temporalmente |actualmente )?no disponible|error (?:interno(?: del servidor)?|del servidor)|tiempo de espera agotado)$/i, ERROR],
  ["login", /^(?:bitte |jetzt )?(?:anmelden|einloggen|anmeldung)(?: (?:bei|um|zu|oder)\b.*)?$|^(?:connexion|se connecter|connectez-vous|identifiez-vous)(?: (?:à|pour|ou)\b.*)?$|^(?:iniciar|inicia|inicie|inicio de) sesión(?: (?:en|para|o)\b.*)?$/i, "the site asked us to sign in"],
  ["refused", /^(?:(?:(?:sorry,? )?(?:this |our |the )?(?:site|website|page|service|content|store|shop|app)|[\w-]+(?:\.[\w-]+)+) )?(?:is )?(?:currently )?(?:not (?:yet |currently )?available|unavailable|blocked|restricted) in your (?:country|region|area|location|territory)(?: yet)?$|^unsupported (?:country|region|location|territory)$/i, "the site refused to show us the page"],
  ["login", /^(?:(?:this |the )?(?:store|shop|site|website|page) (?:is )?)?password[- ]protected(?: (?:store|shop|site|website|page|area))?$|^(?:please )?enter (?:the |your |store |site )*password$|^password required$/i, "the site asked us to sign in"],
  ["no page", /^(?:(?:(?:fehler|erreur|http) )*4(?:04|10)|(?:(?:die )?(?:seite|datei|website|webseite) (?:wurde )?)?nicht gefunden|(?:page|site|fichier) (?:introuvable|non trouvée?|inexistante?)|(?:(?:página|pagina|sitio|archivo) )?no encontrad[ao])$/i, "the site says that there is no such page"],
  ["suspended", /^(?:(?:this|your|the) (?:account|website|site|domain|page) (?:has been |is )?(?:suspended|expired|disabled|deactivated)|(?:dieses |das |diese |die )?(?:konto|account|website|webseite|seite|domain) (?:ist |wurde )?(?:gesperrt|deaktiviert|abgelaufen)|(?:ce |le )?(?:compte|site|domaine) (?:est |a été )?(?:suspendu|désactivé|expiré)|(?:esta |este |la |el )?(?:cuenta|sitio|dominio) (?:está |ha sido )?(?:suspendid[ao]|desactivad[ao]|caducad[ao]|expirad[ao]))$/i, "the site is suspended or has expired"],
  ["maintenance", /^(?:wartung(?:sarbeiten|smodus)?|(?:die |diese )?(?:seite|website|webseite) (?:wird gewartet|(?:ist )?in wartung)|(?:(?:le |ce )?site (?:est )?)?en maintenance|maintenance en cours|(?:(?:el |este )?sitio (?:está )?)?en mantenimiento|modo (?:de )?mantenimiento)$/i, "the site is down for maintenance"],
  ["error", /^(?:fehler|erreur|(?:fehler|erreur) [45]\d\d|(?:ein fehler ist aufgetreten|une erreur est survenue|se ha producido un error|an error (?:has )?occurred))$/i, ERROR],
];
const IN_ITS_PLACE: [Instead["kind"], RegExp, string, true?][] = [
  ...ROWS,
  ["no page", /^(?:(?:(?:http |error )*4(?:04|10)[:,]? ?)?(?:the )?(?:page|site|website|file)? ?(?:was |is )?not found|(?:http |error )*4(?:04|10))$/i, "the site says that there is no such page"],
  ["maintenance", /^(?:(?:the |our |this )?(?:web ?)?(?:site |page )?(?:is )?(?:currently )?(?:down for |under(?:going)? |in )?(?:scheduled )?maintenance(?: mode)?)$/i, "the site is down for maintenance"],
  ["suspended", /^(?:account|website|site|domain) (?:is |has been )?(?:suspended|expired|disabled)$/i, "the site is suspended or has expired"],
  ["error", /^(?:error|(?:http |error )*4\d\d)$/i, ERROR],
  ...MORE.map(([kind, words, why]): [Instead["kind"], RegExp, string, true] => [kind, words, why, true]),
];
/** A question about cookies is often the first line of a page that we saw, so it stands for the page only when there is no other title. */
const COOKIES = /^(?:(?:we|this (?:site|website|page)) uses? (?:\w+ )?cookies\b.*|we (?:value|respect|care about) your privacy\b.*|before you continue(?: to .*)?|(?:please )?(?:accept|allow|enable) (?:\w+ )?cookies\b.*|(?:your )?cookie (?:consent|settings|preferences|notice|choices))$/i;
const COOKIES_ONLY = "the site showed us only a question about cookies";
/** Whose name may stand beside such words, because their service shows them. */
const GUARDS = /^(?:cloudflare|cloudfront|akamai|sucuri(?: website firewall)?|imperva|incapsula|datadome|perimeterx|ddos-guard|vercel|nginx|apache|\S+ used cloudflare to restrict access)$/i;
const bare = (part: string) => part.replace(/[\s.…!?]+$/, "").replace(/^¿/, "");
/** What these parts of a title or heading say, when one stands in place of a page. */
function insteadOf(...parts: string[]): Instead | null {
  const [kind, , why, enough] = IN_ITS_PLACE.find(([, words]) => parts.some((part) => words.test(bare(part)))) ?? [];
  return kind && why ? { kind, why, ...(enough && { enough }) } : null;
}
/** "Name Login", which only the site of that name has as its title. "Name Login Systems" is a firm. */
const LOGIN = /^(?:(?:account|admin|client|customer|member|partner|user) )?(?:portal )?(?:(?:log|sign)[ -]?(?:in|on)|anmelden|anmeldung|einloggen|connexion|iniciar sesión)(?: page)?$/i;
/** A title that is nothing but a status, or "Denied". */
function statusTitle(title: string): Instead | null {
  const [whole, code] = /^(?:(?:http |error )*([45]\d\d)|denied)$/i.exec(bare(title)) ?? [];
  const says = whole === undefined ? null : code === undefined ? "refused" : statusSays(Number(code));
  return says === "refused" ? insteadOf("forbidden") : says === "not working" ? insteadOf("bad gateway") : null;
}
/** The three dots are only ever those of the robot check, also when the name is such words. */
const isJustAMoment = (title: string): boolean => /^just a moment\s*(?:\.{3}|…)/i.test(title);
/**
 * What a title says that shows only what the site did, with the name of the site or without. "Access Denied: the film" is a page, so what
 * stands beside such words must be understood too; behind a "|" it is the name of a site. A name that is such a word itself stays what it is.
 */
function onlyInstead(whole: string, name: string, host: string): Instead | null {
  // Only before this one sentence, for "Sorry" is a name too.
  const title = whole.replace(/^sorry[,!.]? (?=.* in your (?:country|region|area|location|territory)\b)/i, "");
  if (isJustAMoment(title)) return insteadOf("just a moment");
  if (sameName(title, name) || (titleIs(title, name) && insteadOf(name))) return null;
  const status = statusTitle(title);
  if (status) return status;
  const site = host.replace(/^www\./, "");
  const own = (part: string) => [name, site, domainLabel(site)].some((one) => sameName(part.replace(/^www\./i, ""), one));
  // "Name is down for maintenance"
  const isLogin = (part: string) => sameName(domainLabel(site), name) && [name, site].some((one) => part.toLowerCase().startsWith(`${one.toLowerCase()} `) && LOGIN.test(part.slice(one.length + 1)));
  const login: Instead = { ...insteadOf("login")!, enough: true };
  // "Name | Customer Login"
  const says = (part: string) => (own(part) ? null : isLogin(part) ? login : insteadOf(part.toLowerCase().startsWith(`${name.toLowerCase()} is `) ? part.slice(name.length + 1) : part) ?? (sameName(domainLabel(site), name) && LOGIN.test(part) ? login : null));
  const isKnown = (part: string) => own(part) || says(part) !== null || COOKIES.test(part) || GUARDS.test(part) || /^(?:error |http )*[1-5]?\d{3}$/i.test(part) || !/\p{L}/u.test(part);
  const [said] = title.split(/\s*[|·•»›]\s*/).map((text) => partsOf(text).map(bare)).filter((parts) => parts.some((part) => says(part) !== null));
  return said?.every(isKnown) ? IN_ITS_PLACE.flatMap(([kind]) => said.map(says).filter((one) => one?.kind === kind))[0]! : null;
}
/** What a site showed in place of the page that was opened, for every page that we open. Null when it is a page. */
export function shownInstead({ title, heading }: { title: string; heading: string }, name: string, host = ""): Instead | null {
  const only = onlyInstead(title, name, host);
  if (only || titleIs(title, name)) return only;
  return statusTitle(title) ?? insteadOf(...[title, heading].filter((text) => !titleIs(text, name)).flatMap(partsOf));
}
/** The same for a search result at an address of the name: the search saw no page either. */
export function refusedAt(title: string, name: string, host: string): Instead | { kind: "cookies"; why: string } | null {
  const only = onlyInstead(title, name, host);
  if (only || sameName(title, name) || COOKIES.test(name)) return only;
  const site = host.replace(/^www\./, "");
  const [said] = title.split(/\s*[|·•»›]\s*/).map((text) => partsOf(text).map(bare)).filter((parts) => parts.some((part) => COOKIES.test(part)));
  return said?.every((part) => COOKIES.test(part) || GUARDS.test(part) || [name, site, domainLabel(site)].some((one) => sameName(part, one))) ? { kind: "cookies", why: COOKIES_ONLY } : null;
}
export const refusedWhy = (title: string, name: string, host: string): string | null => refusedAt(title, name, host)?.why ?? null;
const SIGN_IN = /^(?:(?:wp-)?log[-_]?in|sign[-_]?in|authwall|sso)(?:\.\w+)?$/i;
export const isSignIn = (address: string, name: string): boolean => {
  const url = URL.parse(address);
  return url !== null && (/^(?:log-?in|sign-?in|accounts|auth|sso)\./i.test(url.hostname) || /\/sessions?\/new\/?$/i.test(url.pathname)
    || url.pathname.split("/").some((part) => SIGN_IN.test(part) && !sameName(part, name)));
};
/** What a status says of a page, or null when we saw one. Only 404 and 410 say that there is none. */
export function statusSays(status: number): "no page" | "refused" | "not working" | "error" | null {
  return status >= 200 && status <= 299 ? null : status === 404 || status === 410 ? "no page" : [401, 403, 407, 429, 451].includes(status) ? "refused" : status >= 500 ? "not working" : "error";
}
/** Why nothing is known of the page that was asked for, or null when we saw one, or when it is gone. */
function unreadWhy({ status, title, heading }: { status: number; title: string; heading: string }, name: string, place: string): string | null {
  const says = statusSays(status);
  if (says === "no page") return null;
  if (says) return `the site ${says === "refused" ? "refused to" : "did not"} show us the page (${status})`;
  if (!title.trim() && !heading.trim()) return "the page came back empty";
  // On another site a page that names the name first is one of the name, whatever its title says behind it.
  if (titleIs(title, name) && !isJustAMoment(title) && !isOwnHost(place, name)) return null;
  const instead = shownInstead({ title, heading }, name, place);
  // A page that says of itself that it is not there is gone, unless it has the name.
  return instead && !(instead.kind === "no page" && !titleIs(title, name)) ? instead.why : null;
}

/** What else than the name of the site stands in a title or a heading. */
const besideSite = (text: string, place: string): string[] => partsOf(text).map((part) => part.replace(/^(?:https?:\/\/)?www\./i, "")).filter((part) => ![place, domainLabel(place)].some((site) => sameName(part, site)));
/** The page shows only a question about cookies. */
export function asksCookies({ title, heading }: { title: string; heading: string }, place: string): boolean {
  const said = [title, heading].map((text) => besideSite(text, place)).find((parts) => parts.length > 0);
  return COOKIES.test(bare(said?.[0] ?? ""));
}
/** The same for a page of which we saw only what stands on every page of its site. On the name's own site the name of the site is the name. */
function onlyOfSite({ title, heading }: { title: string; heading: string }, name: string, place: string): string | null {
  if (asksCookies({ title, heading }, place)) return COOKIES_ONLY;
  return besideSite(title.trim() ? title : heading, place).length === 0 && !sameName(domainLabel(place), name) ? "the site showed us nothing but its own name" : null;
}

/**
 * Judges the page as it was read again, which was looked for at `asked`. `named` means that the site's own service gave the thing
 * exactly this name, so its page only has to show it: a page title there may read "Site - owner/name".
 */
export function judgeReadBack(page: { status: number; url: string; title: string; whole?: string; heading: string }, name: Name, place: string, named: boolean, kind?: string, asked = page.url): ReadBackFacts {
  const unread = unreadWhy(page, name.display, place);
  if (unread) return { works: false, why: unread, unread: true };
  if (page.status < 200 || page.status > 299) return { works: false, why: `the link answers ${page.status}` };
  if (!page.url) throw new CallError("unreadable", "the service did not say where the link ends, so the page could not be confirmed", { layer: "inner" });
  if (isSignIn(page.url, name.display) && !isSignIn(asked, name.display)) return { works: false, why: "the site asked us to sign in", unread: true };
  if (!isOnPlace(URL.parse(page.url)?.hostname ?? "", place)) return { works: false, why: "the link now leads to another site" };
  const carries = (text: string) => titleIs(withoutStore(text, place), name.display) || (named && mentions(text, name.display));
  if (!carries(page.whole ?? page.title) && !carries(page.heading)) {
    const why = onlyOfSite(page, name.display, place);
    return why ? { works: false, why, unread: true } : { works: false, why: "we did not find exactly this name in the page's title or first heading" };
  }
  return { works: true, ...(kind !== undefined && { titles: [page.title, page.heading].filter(Boolean) }) };
}
