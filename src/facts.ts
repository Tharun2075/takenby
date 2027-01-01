/** The facts each check brings back, in our own shapes. */
import type { TitleSays } from "./kind.ts";
import type { Known } from "./known.ts";
import type { Meaning, PageKind } from "./meanings.ts";
import type { Attempt, FailKind } from "./reliability.ts";
import type { NeedId } from "./needs.ts";
import type { Piece } from "./page-lines.ts";
import type { Verdict } from "./verdict.ts";

export const CHECK_IDS = ["domains", "legal", "encyclopedia", "companies", "code", "web"] as const;
export type CheckId = (typeof CHECK_IDS)[number];

export interface DomainFact {
  domain: string;
  /** "held" means the registrar will not register it; "unknown" means its answer says nothing; "unsure" means it says free, but a page was seen there, or offers it (seen-there.ts). */
  state: "free" | "held" | "unknown" | "unsure";
  /** What a page elsewhere says of it. */
  offered?: string;
  price?: number;
  renewal?: number;
  /** The price is for this many years. */
  years?: number;
  premium?: boolean;
  url: string;
}
export interface Link { title: string; url: string }
/** The page only offers a domain (domain-offer.ts): `own` is the name's own address at which it stands, `named` the domain it speaks of when that is another. */
export interface Offer { own?: string; named?: string; /** It says only that the domain is parked. */ parked?: true; /** For lease or rent, and nothing says that it is for sale. */ toLet?: true }
/** A page that a search found. */
export type Found = Link & { offer?: Offer; /** It stands at an address of the name, and its title shows only a refusal, or may be an offer or speaks only of the trade in domains. This is why it was not confirmed. */ refused?: string };
/** Addresses with the name in their domain at which a search met a page that says nothing else of the name. */
interface SeenAt { seen?: string[]; /** Pages that offer a domain of the name, whatever else the search was asked for. */ offers?: Found[] }

/** A name as a source has it, for the search for close names. The first three are all that a source must give. */
export interface CloseRow { name: string; source: string; link: string; /** What the source says beside it. */ about?: string; /** It was listed where things of this kind are. */ sameKind?: true; /** Only a page is called so, and not surely a thing. */ title?: true; stars?: number; /** Only an address that is taken. */ taken?: true }
/** One that is told. `taken`: nobody is known to use it, only the address is taken. */
export interface CloseName { name: string; source: string; link: string; sameKind?: true; taken?: true }
/** Names nearly like this one. `said` is all that is claimed beside the list. It never changes the advice. */
export type CloseNames = { said: string[] } & ({ state: "answered"; names: CloseName[]; /** The spellings that were looked up. */ tried: string[]; /** Why some of it has no answer. */ missing?: string } | { state: "failed"; why: string; notRun?: true });
/** Rows of an answer that are not this name but nearly it. Left out when there are none. */
interface Near { close?: CloseRow[] }

export interface FactsOf {
  /** `spelled` says which spellings were checked, when a domain cannot hold the name as typed. */
  domains: { domains: DomainFact[]; spelled?: string };
  legal: {
    entities: { name: string; lei: string; active: boolean; country: string; url: string }[];
    /** Records whose name contains the word, and how many of them we read. */
    total: number;
    read: number;
    /** GLEIF did not answer, and this is why. The check then rests on UK Companies House alone, and nothing is known from GLEIF. */
    unread?: string;
  } & Near;
  encyclopedia: {
    entry: (Link & {
      /** What the page is about. "common" is a list of meanings: a word with several of them. */
      kind: PageKind | "common";
      description: string;
      /** False when the name only leads to an entry with another title. */
      exact: boolean;
      /** Its title is nearly the same letters, and its text never uses the name as it was typed. So it is about another name. */
      near?: true;
      /** What its text says of its end, as in SameKindFacts. */
      past?: true;
      unclear?: true;
      /** The title of the list of meanings that the page links to, or null when it links to none. Not every service tells. */
      list?: string | null;
    }) | null;
    /** A search of the encyclopedia tells the other entries with this name at once. It may miss some. */
    meanings?: MeaningsFacts;
  };
  companies: {
    /** `domain` and `url` are empty when no website of the company itself is known. */
    companies: { name: string; domain: string; url: string }[];
    nearNames: number;
    /** From the service that is only asked when the usual one fails. It searches by meaning and may miss companies. */
    spare?: true;
    /** The usual one was not asked, because it had asked us to wait. */
    usualWaits?: true;
    /** Names in the answer that are only spelled nearly like this one. */
    similar?: string[];
  } & Near;
  /** `details` are there when the search itself told them. */
  code: { repos: { path: string; url: string; sameRepoName: boolean; details?: RepoFacts }[]; account: Link | null; nearNames: number; /** So many projects came back, as many as asked for, and none has exactly this name. */ noneOf?: number; /** The search ran out of time, says its answer, and what it gave has no such project. */ timedOut?: true } & Near;
  web: { /** Never a page that only offers the domain. */ site: Link | null; entry: Link | null; mentions: Found[]; nearNames: number } & SeenAt & Near;
}

/** `savedAt` is when a saved answer was given. */
export interface CheckBase { id: CheckId; service: string; ms: number; cached: boolean; savedAt?: string }
export type CheckResult<Id extends CheckId = CheckId> = CheckBase &
  ({ state: "answered"; facts: FactsOf[Id] } | Failed);
/** Something is missing because the router itself did not answer. `seconds` until a paid call may be sent again; 0 is now. */
export interface Outage { seconds: number }
/**
 * `resting` means that no paid call can be made now: our own limit is reached, or the router's credits are used
 * up. `startsAgain` is then the time at which it goes on, or null when nobody knows.
 */
export interface Failed { state: "failed"; why: string; /** No service was asked at all. */ notRun?: true; /** It got no turn, or no time was left for it. */ waited?: true; resting?: true; startsAgain?: string | null; /** The router itself did not answer, or a paid call was held back because of that. Asked again in a minute it may have an answer. */ down?: true }
/** The same for a follow-up. */
type NotRead = { state: "failed"; why: string; waited?: true; down?: true };

export interface RepoFacts {
  path: string;
  url: string;
  stars: number;
  pushedAt: string;
  archived: boolean;
  /** Alive: a push within a year. Abandoned: archived, or no push for two years. */
  life: "alive" | "quiet" | "abandoned";
  /** The project's description of itself, shortened. */
  about?: string;
}
/** Holders of the name listed on the encyclopedia's page of meanings. No page means there is no such list. */
export interface MeaningsFacts {
  page: Link | null; shown: Meaning[]; more: number;
  /** They come from a search and there may be more, which it did not find or cut off. */
  partly?: true;
  /** The page itself arrived only in part, and asking once more did not give the whole. */
  cut?: true;
  /** Something came back that is no page of the encyclopedia, so nothing is known. This is why. */
  unread?: string;
}
export type MeaningsFollowUp = ({ state: "answered" } & MeaningsFacts) | NotRead;
/** The encyclopedia's page titled "Name (kind)", with the visitor's own words. `title` is the one asked for. */
export interface SameKindFacts {
  /** About exactly this name. `says` is what its own words say it is, "a musical", or null when they do not say the visitor's kind. */
  page: (Link & { description: string; says: string | null; past?: true; /** Its text says only what it was, and not whether it is still there. */ unclear?: true }) | null;
  /** The title leads to a page about something else, or to a list of meanings, which may name several of that kind. */
  ledTo?: Link & { isList?: true };
}
export type SameKindFollowUp = { title: string } & (({ state: "answered" } & SameKindFacts) | NotRead);
export type RepoFollowUp =({ state: "answered" } & RepoFacts) | (NotRead & { path: string });
export type VariantsFollowUp = { state: "answered"; tried: string[]; free: DomainFact[] } | NotRead;

/** The page at an address, as a service read it: its status, its title, and where it led to. `copy`: from a search service, which did not open it for us. */
export interface PageAt { status: number; title: string; url: string; copy?: true; /** Its first heading, or the start of its text. */ start?: string }
/** What the title and the status say of a page. Only "title" may name somebody. */
export type PageSays = "title" | "no title" | "empty title" | "for sale" | "unclear" | "parked" | "not ready" | "no page" | "refused" | "not working" | "maintenance" | "error" | "login" | "robot check" | "cookies";
/**
 * Who is at the name's own .com, when that cannot be registered: a company or a page that a check has found there, or how the
 * page calls itself. `said` is all that is claimed. `holder`: the title has exactly this name. It never changes the advice.
 */
export type ComPage = { domain: string; said: string } & (
  | { state: "answered"; from: "companies"; service: string; company: string; url: string }
  | { state: "answered"; from: "web"; service: string; title: string; url: string; says: PageSays; holder?: true }
  | { state: "answered"; from: "page"; service: string; cached: boolean; savedAt?: string; title: string; url: string; says: PageSays; status: number; /** The page is at another host. */ leadsTo?: string; holder?: true }
  | Failed);

/**
 * A page that the question about the kind has found: its title is this name, and its own title or text says that it is one of the kind.
 * "counts": it was read again and works. "look": it does not count, for `why`. "known": another check has told of it, or of its holder.
 */
export type KindPage = Link & { site: string } & ({ state: "counts" } | { state: "look"; why: string; /** Its title is this name and says no more. */ exact?: true } | { state: "known"; by: { check: CheckId } | { place: string } | { com: true }; /** Another page of a holder that is named there already. */ holder?: true });
/** What came of the one question about the kind of thing. `said` is all that is claimed, one sentence or more in each. It only ever adds. */
export type KindAsked = { kind: string; question: string; said: Piece[][] } & (
  | { state: "answered"; service: string; ms: number; cached: boolean; savedAt?: string; results: number; pages: KindPage[] } & SeenAt & Near
  | (Failed & { /** What went wrong: the router's search, or the question itself. */ at: "search" | "question" }));

/** A company of the UK register with exactly this name. `state` and `on` as the register writes them, `also` what its line says besides, `active` when it is still registered. Its address is never kept. */
export interface UkCompany { name: string; number: string; state: string; on: string; also?: string; active: boolean; url: string }
/** `read`: how many companies the one page of results showed. */
export interface UkFacts extends Near { read: number; companies: UkCompany[] }
/** The second source for the company register. `said` is all that is claimed. */
export type UkAsked = { said: Piece[][] } & (({ state: "answered"; service: string; cached: boolean; savedAt?: string } & UkFacts) | Failed);
/** GLEIF once more, as a page, after its own service had failed. */
export type LeiAsked = { state: "answered"; service: string; cached: boolean; savedAt?: string; facts: FactsOf["legal"] } | Failed;
/** Since when the .com registry has the domain, and the registrar. `none`: it says itself that it has no entry, which never means that the domain is free. */
export type RegistryFacts = { since: string; registrar: string; none?: undefined } | { none: true };
/** The second source for the .com. It changes the advice only where the registrar gave no answer. */
export type RegistryAsked = { domain: string; said: string } & (({ state: "answered"; service: string; cached: boolean; savedAt?: string; url: string } & RegistryFacts) | Failed);

/** One source of a check in this run. `place`: of its service in the order of Produck's search, `offered`: that order. Both only for a source that is read as a page. */
export interface SourceRead { source: string; state: "answered" | "failed"; /** Empty when it did not answer. */ service: string; place?: number; offered?: string[]; insteadOf?: string; /** Read in an earlier check. */ saved?: true; /** By a service that stands in our code, and that the search did not give. */ ours?: true; /** All this in words. */ said: string }
/** Of the two checks that have two sources each. */
export type Sources = Record<"legal" | "domains", SourceRead[]>;

/** A new question for a fact that a check could not get. It never completes the check. */
export type AskedAgain = { question: string; /** Asked beside the spare, because there was no sure time left for one after the other. */ beside?: true; /** No service was asked, so there was no answer to wait for. */ notAsked?: true } & ({ state: "answered"; service: string; page: Found | null } & SeenAt | { state: "failed"; why: string });

/** No page means "no page found" in a search index. It never means "free". */
export interface PlaceFact {
  page: Link | null;
  /** The page is about something with exactly this name, going by the search result. */
  exact: boolean;
  /** A service of the website itself was asked, not a web search limited to it. */
  own: boolean;
  /** Only for a site found for what the visitor is naming: what the page's titles say in that light. */
  titled?: TitleSays;
  seen?: string[];
  offers?: Found[];
  close?: CloseRow[];
}
/** What came back when the found page was read again. `titles` only for a found site. */
export type ReadBackFacts = { works: true; titles?: string[] } | { works: false; why: string; /** The site did not show us the page, so nothing is known about it. */ unread?: true };
/** `spared`: not read, because the page found on the site `by` works and settles it already. */
export type ReadBack = ({ state: "answered" } & ReadBackFacts) | { state: "spared"; by: string } | Failed;
/** One website the visitor chose. `readBack` is null when there was no exact page to read, or the rule is off. */
export type PlaceResult = {
  place: string; service: string; ms: number; cached: boolean; savedAt?: string; /** What the search offered and what was taken, in a sentence. */ how: string;
  /** What the visitor is naming, when the site was found for it and not chosen by hand. */
  kind?: string;
} & (({ state: "answered"; readBack: ReadBack | null } & PlaceFact) | Failed);

/** `times`: for how many of the example words the site came up. */
export interface FoundSite { site: string; times: number }
/** The sites found for what the visitor is naming. `words` are the example words asked, `of` how many of those searches answered. */
export type SitesResult = { kind: string; words: string[]; service: string; ms: number; cached: boolean; savedAt?: string; /** From another check, after searches of this one had got no turn. */ afterWaiting?: true } &
  ({ state: "answered"; of: number; sites: FoundSite[]; /** They came up as well, but are not searched. */ more: number; /** General talk sites that came up and were not searched. */ talk?: string[]; /** The app stores among `sites`. They were not found: the visitor is naming an app. */ stores?: string[]; /** One of the searches got no answer, because the router itself did not answer. */ down?: true } | Failed);

/** What a step was for. "variants" uses the domains need a second time, and "com", the page at the name's own .com, that of reading a page. "kind" is the question about the kind of thing, with a need made of its words, and "close" the free lookups of close spellings. */
export type Part = NeedId | "variants" | "com" | "kind" | "registry" | "lei" | "close";

/** How the routes for a need were found. */
export interface SearchRow {
  step: "search";
  part: Part;
  /** The website, for the "places", "readback" and "com" parts, and for the page that the "kind" part reads again. */
  place?: string;
  /** "live": searched in this run. "kept": the plan of a search made at `searchedAt`. */
  source: "live" | "kept";
  /**
   * The router's search was asked anew while the visitor watched. `used`: its answer chose the call. Otherwise the plan
   * that was there did, because the answer was late, failed, held nothing that fits, or would have cost a paid call.
   */
  anew?: { came: "used" | "late" | "failed" | "empty" | "paid"; /** How long it took, or how long it was waited for. */ ms: number; offered?: number; chosen?: string; before: string; /** It was already under way for somebody else. */ joined?: true };
  /** Kept for longer than 10 minutes. A new search was started for the next visitor. */
  old?: true;
  /** A new question, because the check had ended without an answer. */
  again?: true;
  searchedAt: string;
  /** How old a kept plan was when this check began. */
  ageMs?: number;
  /** Kept, but since this check began: another website or name of it, or another visitor, had searched. */
  inCheck?: true;
  /** Made for another check, and still under way when this one began. */
  underWay?: true;
  /** The goal, in the words sent to the router's search. */
  asked: string[];
  /** Another search stands behind the plan too, made at another time. Its words are not in `asked`. */
  beside?: { asked: string[]; source: "live" | "kept"; searchedAt: string; ageMs?: number; inCheck?: true; underWay?: true; old?: true; /** It found nothing that could be read. */ failed?: true };
  /** In the router's order, the best match first. */
  servicesFound: string[];
  /** In the order they are tried. */
  picked: { service: string; routeId: string; why: string; detail: string; /** It belongs to the place itself. */ own?: true; /** Written in our code, not found. */ pinned?: true; /** Only for when the others fail. */ spare?: true }[];
  passedOver: { routeId: string; why: string }[];
  /** Why written-down routes were used in place of found ones. */
  pinnedBecause: string | null;
  ms: number;
  /** Empty when nothing was searched in this run. */
  attempts: Attempt[];
}

/** One service asked, or an answer we already had. */
export interface CallRow {
  step: "call";
  part: Part;
  place?: string;
  /** The question, where one part asks several. */
  about?: string;
  /** "live": called in this run. "saved": from an earlier check. "shared": from a check of the same name under way. */
  source: "live" | "saved" | "shared";
  service: string;
  routeId: string;
  /** The service that failed just before, so this one was asked instead. */
  switchedFrom?: string;
  /** The search found other routes, but this one is written down in our code as the last resort. */
  pinned?: true;
  /** A service that would have come first, but had answered 429, so it was not asked before `until`. */
  leftAlone?: { service: string; until: string };
  /** We caused the failure ourselves with the failure switch. */
  caused?: true;
  outcome: "ok" | FailKind;
  status: number | null;
  ms: number;
  /** Empty when nothing was called in this run. */
  attempts: Attempt[];
  /** How many of the tries were paid calls. */
  paid: number;
  note: string;
}
export type RanRow = SearchRow | CallRow;

export interface Answer {
  name: string;
  /** What the visitor is naming, when it was said, also when the websites were chosen by hand. */
  kind?: string;
  /** The websites were looked for because a source calls a holder this. It is not what the visitor said. */
  known?: Known;
  /** Only there when the visitor chose places, or some were found. */
  places?: PlaceResult[];
  /** Only there when the visitor said what is being named, and chose no places, or when a source told a kind. */
  sites?: SitesResult;
  checks: { [Id in CheckId]: CheckResult<Id> };
  followUps: { meanings: MeaningsFollowUp | null; repo: RepoFollowUp | null; variants: VariantsFollowUp | null; /** Only there when a kind was typed and the page was asked for. */ sameKind?: SameKindFollowUp; /** Only for a single name whose .com cannot be registered. */ com?: ComPage; /** Only for a single name of which the kind is known. */ kindAsked?: KindAsked; /** Only for a single name. */ uk?: UkAsked; /** Only when GLEIF's own service had failed. */ lei?: LeiAsked; /** Only for a single name whose .com the registrar does not call free. */ registry?: RegistryAsked; /** Only for a single name. Not there in runs saved before this was looked for. */ close?: CloseNames; again?: Partial<Record<CheckId, AskedAgain>> };
  ran: RanRow[];
}

/** What is being waited for right now. No service means the router's own search, and "plans" all those that a check or a comparison begins with. */
export interface Asking { id: number; part: Part | "plans"; place?: string | undefined; about?: string | undefined; service: string | null }
export type CheckEvent =
  | ({ type: "asking" } & Asking)
  | { type: "over"; id: number }
  | { type: "again"; check: CheckId; result: AskedAgain }
  | { type: "check"; result: CheckResult }
  | { type: "meanings"; result: MeaningsFollowUp }
  | { type: "sameKind"; result: SameKindFollowUp }
  | { type: "repo"; result: RepoFollowUp }
  | { type: "variants"; result: VariantsFollowUp }
  /** The domains once more, because a page was seen at one that was told as free. */
  | { type: "domains"; domains: DomainFact[]; longer: DomainFact[]; /** After the first answer: the advice that stands, in words that fit. */ verdict?: Verdict }
  | { type: "sites"; result: SitesResult }
  | { type: "place"; result: PlaceResult }
  | { type: "ran"; row: RanRow };
