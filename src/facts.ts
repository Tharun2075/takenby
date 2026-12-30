/** The facts each check brings back, in our own shapes. */
import type { Meaning } from "./meanings.ts";
import type { Attempt, FailKind } from "./reliability.ts";
import type { NeedId } from "./needs.ts";

export const CHECK_IDS = ["domains", "legal", "encyclopedia", "companies", "code", "web"] as const;
export type CheckId = (typeof CHECK_IDS)[number];

export interface DomainFact {
  domain: string;
  /** "held" means the registrar will not register it; "unknown" means its answer says nothing. */
  state: "free" | "held" | "unknown";
  price?: number;
  renewal?: number;
  /** The price is for this many years. */
  years?: number;
  premium?: boolean;
  url: string;
}
export interface Link { title: string; url: string }

export interface FactsOf {
  domains: { domains: DomainFact[] };
  legal: {
    entities: { name: string; lei: string; active: boolean; country: string; url: string }[];
    /** Records whose name contains the word, and how many of them we read. */
    total: number;
    read: number;
  };
  encyclopedia: {
    entry: (Link & {
      /** "common" is a disambiguation page: a common word with several meanings. */
      kind: "organisation" | "word" | "common";
      description: string;
      /** False when the name only leads to an entry with another title. */
      exact: boolean;
    }) | null;
  };
  companies: { companies: { name: string; domain: string; url: string }[]; nearNames: number };
  code: { repos: { path: string; url: string; sameRepoName: boolean }[]; account: Link | null; nearNames: number };
  web: { site: Link | null; entry: Link | null; mentions: Link[]; nearNames: number };
}

export interface CheckBase { id: CheckId; service: string; ms: number; cached: boolean }
export type CheckResult<Id extends CheckId = CheckId> = CheckBase &
  ({ state: "answered"; facts: FactsOf[Id] } | Failed);
/** `resting` means it was not tried, because our own limit for paid calls is reached. */
export interface Failed { state: "failed"; why: string; resting?: true }

export interface RepoFacts {
  path: string;
  url: string;
  stars: number;
  pushedAt: string;
  archived: boolean;
  /** Alive: a push within a year. Abandoned: archived, or no push for two years. */
  life: "alive" | "quiet" | "abandoned";
}
/** Holders of the name listed on the encyclopedia's page of meanings. No page means there is no such list. */
export interface MeaningsFacts { page: Link | null; shown: Meaning[]; more: number }
export type MeaningsFollowUp = ({ state: "answered" } & MeaningsFacts) | { state: "failed"; why: string };
export type RepoFollowUp =({ state: "answered" } & RepoFacts) | { state: "failed"; path: string; why: string };
export type VariantsFollowUp = { state: "answered"; tried: string[]; free: DomainFact[] } | { state: "failed"; why: string };

/** No page means "no page found" in a search index. It never means "free". */
export interface PlaceFact { page: Link | null }
/** One website the visitor chose. */
export type PlaceResult = { place: string; service: string; ms: number; cached: boolean } &
  (({ state: "answered" } & PlaceFact) | Failed);

/** What a step was for. "variants" uses the domains need a second time. */
export type Part = NeedId | "variants";

/** How the routes for a need were found. */
export interface SearchRow {
  step: "search";
  part: Part;
  /** The website, for the "places" part. */
  place?: string;
  /** "live": searched in this run. "kept": the plan of a search made at `searchedAt`. */
  source: "live" | "kept";
  searchedAt: string;
  asked: string[];
  servicesFound: string[];
  /** In the order they are tried. */
  picked: { service: string; routeId: string; why: string }[];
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
  /** "live": called in this run. "saved": from an earlier check. "shared": from a check of the same name under way. */
  source: "live" | "saved" | "shared";
  service: string;
  routeId: string;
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
  checks: { [Id in CheckId]: CheckResult<Id> };
  followUps: { meanings: MeaningsFollowUp | null; repo: RepoFollowUp | null; variants: VariantsFollowUp | null };
  /** Only there when the visitor chose places. */
  places?: PlaceResult[];
  ran: RanRow[];
}

export type CheckEvent =
  | { type: "check"; result: CheckResult }
  | { type: "meanings"; result: MeaningsFollowUp }
  | { type: "repo"; result: RepoFollowUp }
  | { type: "variants"; result: VariantsFollowUp }
  | { type: "place"; result: PlaceResult }
  | { type: "ran"; row: RanRow };
