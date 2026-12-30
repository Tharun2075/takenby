/** The facts each check brings back, in our own shapes. */
import type { FailKind } from "./reliability.ts";
import type { NeedId } from "./needs.ts";

export const CHECK_IDS = ["domains", "legal", "encyclopedia", "companies", "code", "web"] as const;
export type CheckId = (typeof CHECK_IDS)[number];

export interface DomainFact {
  domain: string;
  /** "held" means taken or not confirmed; "unknown" means this service cannot tell. */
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
  ({ state: "answered"; facts: FactsOf[Id] } | { state: "failed"; why: string });

export interface RepoFacts {
  path: string;
  url: string;
  stars: number;
  pushedAt: string;
  archived: boolean;
  /** Alive: a push within a year. Abandoned: archived, or no push for two years. */
  life: "alive" | "quiet" | "abandoned";
}
export type RepoFollowUp = ({ state: "answered" } & RepoFacts) | { state: "failed"; path: string; why: string };
export type VariantsFollowUp = { state: "answered"; tried: string[]; free: DomainFact[] } | { state: "failed"; why: string };

/** One line of the "what ran" panel. */
export interface RanRow {
  step: "search" | "call";
  need: NeedId;
  service: string;
  routeId: string;
  origin: "search" | "pinned" | "cache";
  outcome: "ok" | FailKind;
  status: number | null;
  ms: number;
  tries: number;
  note: string;
}

export interface Answer {
  name: string;
  checks: { [Id in CheckId]: CheckResult<Id> };
  followUps: { repo: RepoFollowUp | null; variants: VariantsFollowUp | null };
  ran: RanRow[];
}

export type CheckEvent =
  | { type: "check"; result: CheckResult }
  | { type: "repo"; result: RepoFollowUp }
  | { type: "variants"; result: VariantsFollowUp }
  | { type: "ran"; row: RanRow };
