import type { AnswerCache } from "./cache.ts";
import {
  type Answer, type AskedAgain, type CallRow, CHECK_IDS, type ComPage, type PageAt, type CheckEvent, type CheckId, type CheckResult, type CloseRow, type DomainFact, type FactsOf,
  type Failed, type Found, type FoundSite, type KindAsked, type KindPage, type MeaningsFacts, type MeaningsFollowUp, type Part, type PlaceFact, type PlaceResult, type RanRow, type ReadBack, type ReadBackFacts, type RepoFacts, type RepoFollowUp, type SameKindFacts, type SameKindFollowUp, type SearchRow, type SitesResult, type UkAsked, type LeiAsked, type RegistryAsked, type VariantsFollowUp,
} from "./facts.ts";
import { isTooShort, spellingsNear, type Tried } from "./close-names.ts";
import { quotable, readCom, unreadCom } from "./com-page.ts";
import { WIKI } from "./entry-search.ts";
import { askedByCode, KIND_SEARCH_MS, MOST_ON_KIND, NOT_NEEDED, pagesSaid, toldBefore, unasked } from "./kind-question.ts";
import { saysItIs, titleKinds, whatPageSays } from "./kind.ts";
import { inTitleCase, longerOf, lostInDomain, mentions, type Name, sameName, spellingsOf, titleKey } from "./names.ts";
import { storesFor } from "./app-stores.ts";
import { anyWords, commonSites, EXAMPLE_WORDS, MOST_FOUND, pickSites, wholeSite, WORDS_ASKED } from "./sites.ts";
import { argsFor, CODE_PLACE, kindNeed, missingFact, type Need, NEED_IDS, needOf, type NeedId } from "./needs.ts";
import { comRegistry, leiPage, leiUrl, registryAsked, registryUnread, registryUrl, ukAsked, ukRegister, ukUnread, ukUrl, UK_MS } from "./register.ts";
import { type Anew, NONE_FITS, type Plan, type Planned, type PlannedRoute, type Planner, type Plans } from "./planner.ts";
import type { Purse } from "./purse.ts";
import {
  closeDomains, closeProjects, codeProjects, companiesByName, domainPrices, encyclopediaPage, ENDINGS, ENTRY_KINDS, exampleHosts, type KindFound, type KindInput, kindPage, kindPages, type KindQuestion, kindQuestion, legalRegister, loadedPage, pageAt, type MeaningsInput, meaningsPage, type MissingInput, missingPage, missingQuestion,
  type PlaceInput, placePages, type ReadBackInput, type Reader, repoDetails, type SameKindInput, sameKindPage, webMentions, NAMES_NONE,
} from "./readers.ts";
import { CallError, noTime, outlasting, ROUTER_DOWN } from "./reliability.ts";
import type { Down } from "./outage.ts";
import { usualSaid } from "./page-lines.ts";
import { madeFor } from "./code-project.ts";
import { projectAt } from "./place-rule.ts";
import { NOT_FOR_COMPANIES } from "./gate.ts";
import { howFound, noneLeftSaid, notAsked, withAges } from "./place-said.ts";
import type { Trouble } from "./heard.ts";
import { LEAST_PAID_MS, type RouteAnswer, type RouterClient } from "./router.ts";

interface Job<Input, Facts> {
  need: NeedId;
  /** What it is for, when that is not simply the need. */
  part?: Part;
  /** The website, for the places the visitor chose. */
  place?: string;
  /** The question, where one part asks several. */
  about?: string;
  cacheKey: string;
  /** 0 keeps nothing. */
  cacheHours: number;
  input: Input;
  reader: Reader<Input, Facts>;
  /** What a 404 means when one page is asked for by its title. A list that answers 404 has failed. */
  nothing?: Facts;
  /** The search for this question is already in the record of this part. */
  sameSearch?: boolean;
  /** Only a free route that gives one page by its title. When its service has asked us to wait, it is not asked at all. */
  freeByTitle?: true;
  /** Only routes like this, for a question that we could leave out. When their services have asked us to wait, nothing is asked. */
  only?: (route: PlannedRoute) => boolean;
  /** A new question for the fact that this check could not get, not to be put to the services that failed. */
  missing?: { id: CheckId; not: string[]; ended: CallRow[]; lately: string[]; plan?: Promise<Planned> | undefined };
  /** A need of its own, with the plan of a search that was made for this check alone. */
  own?: { need: Need; plan: Plan } | undefined;
  /** How long one try may take, when that is not the time of the need. */
  timeoutMs?: number;
  /** Told just before the spare is asked, with the longest that one try of it takes. */
  onSpare?: (service: string, waitMs: number) => void;
  /** A cut answer is not asked for again at once: a CutShort is thrown, and given back here when the time has come. */
  cut?: "later" | FirstPart;
}
/** A free answer that arrived in part. It waits until everything else was asked. */
interface FirstPart { route: PlannedRoute; answer: RouteAnswer; ms: number; /** Another check asked for it. */ shared: boolean }
class CutShort extends Error {
  readonly part: FirstPart;
  constructor(part: FirstPart) {
    super("cut short");
    this.part = part;
  }
}
interface Outcome<Facts> { facts: Facts; service: string; routeId: string; cached: boolean; savedAt?: string | undefined }
/** Where a check tells its steps. */
type Listen = (event: CheckEvent) => void;
/** The same inside a check, with the calls it has made. */
type Report = Listen & { asked: Asked; plans: Plans; /** The search made anew for this check, and the moment at which at most one other check is still open. */ anew?: Promise<AskedAnew | null> | undefined; others?: (than: CheckId) => Promise<void>; purse?: Purse | undefined; limit: Limit };
/** The time that the six checks, the websites and the places may take. What has no answer by then is named as not checked. */
export const CHECK_MS = 18_500;
/** What follows after the advice, the question about the kind and the page at the .com, has at least so long, both together. */
export const LATE_MS = 10_000;
/** What has to do with websites is larger work. All else belongs to the six checks. */
const ON_WEBSITES: Part[] = ["sites", "places", "readback", "com", "kind", "register", "registry", "lei"];

/** The new search for the question about the kind, begun beside the first answers, as it costs nothing. */
export interface KindSearch { need: Need; began: number; searchedAt: string; found: Promise<(askedBefore: string[]) => Plan> }
/** What the question about the kind may do and must keep to. `why` tells why no paid call may be made, `isGone` that nobody waits any more. */
export interface KindTerms { purse: Purse; plans: Plans; until: number; search: KindSearch | null; why?: () => Promise<string | null>; isGone?: () => boolean }

/** More at once make the router's search so slow that it gives up. */
const SEARCHES_AT_ONCE = 5;
/** How long a service that answered 429 is left alone when it does not say. */
const PAUSE_MS = 60_000;
const SPACING_MS = 250;
const NO_LIST: MeaningsFacts = { page: null, shown: [], more: 0 };
/** What the visitor is naming, and at most how many of the sites found for it are searched. Or the search for them that is under way. */
export interface Naming {
  /** Empty when the visitor did not say. */
  kind: string; most?: number; sites?: Promise<SitesResult>;
  /** Takes the lookups that must come after those of every other name. The answer is whole only when they have run. */
  last?: (ask: () => Promise<void>) => void;
  /** The same check was made a moment ago, and some of it had to wait. */
  finishing?: boolean | undefined;
  /** When the request came, when it is one of several names. A time of performance.now(). */
  since?: number;
  /** The one search that is made anew for all names together. */
  anew?: Promise<AskedAnew | null>;
}
/** One search made anew during a check, for the free check whose plan is the oldest. */
interface AskedAnew { need: CheckId; before: Planned; joined: boolean; since: number; result: Promise<Anew> }
/**
 * So long the check waits for it at most, and no longer than until all others but one have ended: the visitor's result
 * must not come more than about a second later. A taken .com has a follow-up, so the domains wait less (NOTES.md).
 */
const ANEW_MS: Partial<Record<CheckId, number>> = { domains: 1500, legal: 3000, code: 3000 };
/** Free checks. The encyclopedia is left out: its service limits all users of the router together. */
const MAY_BE_ANEW = ["domains", "legal", "code"] as const;
/** Longer than any plan takes. The planner has limits of its own. */
const PLANS_MS = 600_000;
/**
 * A check begins before all its plans are there: its free calls at once, and its paid ones when everything is priced.
 * They then go in the order in which they came up, so the quickest search does not decide who gets the last lookups.
 */
class Pricing {
  done = false;
  #cameUp = 0;
  readonly #waiting: { at: number; go: () => void }[] = [];
  constructor(priced: Promise<unknown>, then: () => void) {
    void priced.catch(() => {}).then(() => {
      this.done = true;
      then();
      for (const { go } of this.#waiting.sort((a, b) => a.at - b.at)) go();
    });
  }
  next(): number {
    return ++this.#cameUp;
  }
  turn(at: number): Promise<void> | undefined {
    return this.done ? undefined : new Promise((go) => this.#waiting.push({ at, go }));
  }
}
/**
 * When a check must be done, as a time of performance.now(). Its time counts from the moment at which all is priced. But a
 * router that has answered nothing at all since the request came gets no time beside that: the whole ends then.
 */
class Limit {
  pricing?: Pricing;
  readonly #since: number;
  readonly #ms: number;
  readonly #isSilent: () => boolean;
  #until: number;
  constructor(ms: number, since: number, isSilent: () => boolean, priced?: Promise<unknown>) {
    this.#since = since;
    this.#ms = ms;
    this.#isSilent = isSilent;
    this.#until = performance.now() + (priced ? PLANS_MS : ms);
    if (priced) this.pricing = new Pricing(priced, () => { this.#until = performance.now() + ms; });
  }
  get until(): number {
    return this.#isSilent() ? Math.min(this.#until, this.#since + this.#ms) : this.#until;
  }
  atLeast(ms: number): void {
    this.#until = Math.max(this.#until, performance.now() + ms);
  }
}
/** What is being named, and all names of the check when it is asked again. */
interface CostNaming { kind: string; most: number; finishing?: Name[] | undefined }
/** The time for those lookups, when the other names have taken what this one had. */
const LAST_MS = 5000;
/** What reading the found page again adds to a place. */
type Seen = Pick<Extract<PlaceResult, { state: "answered" }>, "readBack" | "titled">;
/** The site whose page was read again and is about this name, and the reading that is under way. */
interface Settled { by: string | null; turn: Promise<unknown> }
/** What the searches for websites have so far, when some of them had to wait. In the order of the words. */
interface SitesSoFar { words: string[]; answers: (Omit<KeptSites, "words" | "sites"> & { hosts: string[] } | null)[] }
/** Searches enough to say which sites came up more than once. */
const ENOUGH = 2;
interface SitesOptions { most: number; /** A source told the kind, so the visitor did not say that an app is being named. */ told?: true; plans?: Plans; /** Of the check it belongs to. */ limit?: Limit; finishing?: boolean | undefined; purse?: Purse | undefined; /** Names that must not be asked as example words. */ not: Name[]; pick?: (pool: string[]) => string[] }
interface KeptSites { words: string[]; service: string; routeId: string; sites: FoundSite[] }
/** The calls of one check that are made or under way, so the same question is not sent twice. */
type Asked = Map<string, Promise<RouteAnswer>>;

export class Checker {
  readonly #router: RouterClient;
  readonly #planner: Planner;
  readonly #cache: AnswerCache;
  readonly #now: () => number;
  readonly #placesCount: boolean;
  /** Calls under way, so two visitors with one name share them. */
  readonly #underWay = new Map<string, Promise<Outcome<unknown>>>();

  /** Websites whose router search was started early and is not in a record yet. */
  readonly #early = new Set<string>();
  /** Services that answered 429, and until when they are left alone. */
  readonly #paused = new Map<string, number>();
  /** The same, told to a call that we could have left out. It keeps back only others of that sort, and sends nothing to a paid service. */
  readonly #pausedExtras = new Map<string, number>();
  /** When the next call to a service may start. */
  readonly #turns = new Map<string, number>();
  readonly #spacingMs: number;
  readonly #checkMs: number;
  /** Numbers what is waited for, so that a page can show it and take it away again. */
  #waits = 0;

  /** `placesCount: false` turns off the rule in place-rule.ts. */
  constructor(parts: { router: RouterClient; planner: Planner; cache: AnswerCache; now?: () => number; placesCount?: boolean; spacingMs?: number; checkMs?: number }) {
    this.#checkMs = parts.checkMs ?? CHECK_MS;
    this.#spacingMs = parts.spacingMs ?? SPACING_MS;
    this.#placesCount = parts.placesCount ?? true;
    this.#router = parts.router;
    this.#planner = parts.planner;
    this.#cache = parts.cache;
    this.#now = parts.now ?? Date.now;
  }

  /**
   * One new search while the visitor watches, so that no check stands wholly on searches made before. For the free check
   * whose plan is the oldest. Null when a check has to wait for a search anyway, or when no free one has anything to ask.
   */
  async askAnew(names: Name[]): Promise<AskedAnew | null> {
    const asking = MAY_BE_ANEW.filter((id) => names.some((name) => !(id === "domains" && spellingsOf(name.display).length === 0) && this.#cache.get(`${id}:${name.key}`) === undefined));
    const all = asking.map((need) => ({ need, before: this.#planner.look(need, need === "code" ? CODE_PLACE : undefined) }));
    if (all.some(({ before }) => before === null)) return null;
    const [oldest] = all.flatMap(({ need, before }) => (before && !this.#next(before.plan.routes).paid ? [{ need, before }] : [])).sort((a, b) => Date.parse(a.before.plan.searchedAt) - Date.parse(b.before.plan.searchedAt));
    if (!oldest) return null;
    return { ...oldest, since: performance.now(), ...this.#planner.anew(oldest.need, oldest.need === "code" ? CODE_PLACE : undefined) };
  }

  /** The new answer chooses the call when it came in time and the call stays free. Otherwise the plan that was there does. */
  #chooseAnew({ before, joined, since }: AskedAnew, now: Anew | null): Planned & { came: NonNullable<SearchRow["anew"]> } {
    const chosen = now?.planned ? this.#next(now.planned.plan.routes) : undefined;
    const used = now?.planned && chosen && !chosen.paid ? now.planned : null;
    return { ...(used ?? before), came: {
      came: used ? "used" : !now ? "late" : now.failed ? "failed" : now.planned ? "paid" : "empty", before: this.#next(before.plan.routes).service,
      ms: now?.ms ?? Math.round(performance.now() - since), ...(now && { offered: now.offered }), ...(used && { chosen: chosen!.service }), ...(joined && { joined: true as const }),
    } };
  }

  /** Why no paid call can run, as the router's last answers told. For /healthz only. */
  trouble(): Trouble | null {
    return this.#router.trouble();
  }
  /** Since when the router itself does not answer, and until when no paid call is sent because of it. */
  outage(): Promise<Down | null> {
    return this.#router.outage();
  }
  /** Whether no paid call at all may be sent at this moment, because the router did not answer. */
  isPaused(): Promise<boolean> {
    return this.#router.isPaused();
  }
  /** Whether the router or a service behind it has been silent since then, a time of performance.now(). One that our own limit has cut short is not. */
  anyHangsSince(at: number): boolean {
    return this.#router.anyHangsSince(at);
  }

  /** For one request, from its price to its end. */
  plans(): Plans {
    return this.#planner.forOne();
  }

  #limit(priced?: Promise<unknown>, since = performance.now()): Limit {
    return new Limit(this.#checkMs, since, () => this.#router.silentSince(since), priced);
  }
  /** Says once that the router's search is asked, when there is something to wait for. */
  #tellPlans(report: Report): void {
    const { pricing } = report.limit;
    setImmediate(() => {
      if (!pricing || pricing.done) return;
      const id = ++this.#waits;
      report({ type: "asking", id, part: "plans", service: null });
      void pricing.turn(-1)!.then(() => report({ type: "over", id }));
    });
  }

  /** Runs the six checks and the chosen places side by side, and the follow-ups as soon as they can start. */
  async check(name: Name, listen: Listen = () => {}, chosen: string[] = [], naming?: Naming, purse?: Purse, plans = this.plans(), /** Everything the check begins with is priced. */ priced?: Promise<unknown>): Promise<Answer> {
    const ran: RanRow[] = [];
    const open = new Set<CheckId>(CHECK_IDS);
    const watching: (() => void)[] = [];
    const others = (than: CheckId) => new Promise<void>((resolve) => {
      const look = () => { if ([...open].filter((id) => id !== than).length <= 1) resolve(); };
      watching.push(look);
      look();
    });
    const followUps: Answer["followUps"] = { meanings: null, repo: null, variants: null };
    const report: Report = Object.assign((event: CheckEvent) => {
      if (event.type === "ran") ran.push(event.row);
      listen(event);
    }, { asked: new Map() as Asked, plans, purse, limit: this.#limit(priced, naming?.since), anew: naming?.finishing ? undefined : naming?.anew ?? this.askAnew([name]), others });
    if (priced) this.#tellPlans(report);
    const jobs = this.#jobs(name);
    /** Domains tell the reason. Companies say only that they depend on it, so that it is told once. */
    const noLabel = (id: "domains" | "companies") => (spellingsOf(name.display).length > 0 ? undefined
      : id === "domains" ? `a domain cannot hold "${lostInDomain(name.display)}", so no domain was checked` : "companies are looked up by their domain, and there is none for this name");

    const run = async <Id extends CheckId>(id: Id, skip?: string): Promise<CheckResult<Id>> => {
      const started = performance.now();
      const took = () => Math.round(performance.now() - started);
      const service = needOf(id).known[0]!.service;
      let result: CheckResult<Id>;
      let asking: Promise<AskedAgain> | undefined;
      let late: NodeJS.Timeout | undefined;
      /** A slow spare would leave no time for the new question. Then both are asked at the same time. The free search for it is made at once. */
      const onSpare = (spare: string, waitMs: number) => {
        const plan = report.plans.planMissing(id);
        plan.catch(() => {}); // told when it is used
        const both = () => { asking ??= this.#askAgain({ id, name }, ran, report, { spare, plan }); };
        const holdsBoth = report.limit.until - performance.now() >= waitMs + LEAST_PAID_MS;
        if (holdsBoth) late = setTimeout(both, waitMs); // a second try of the spare would take the rest
        else both();
      };
      try {
        if (skip) throw new CallError("bad_request", skip);
        let outcome = await this.#run({ ...jobs[id], onSpare }, report);
        // The encyclopedia's titles know capitals: "acme overflow" may stand under "Acme Overflow".
        // A search ignores capitals.
        const { entry, meanings } = id === "encyclopedia" ? (outcome.facts as FactsOf["encyclopedia"]) : {};
        const titled = entry === null && !meanings ? inTitleCase(name.display) : undefined;
        if (titled) outcome = await this.#run(this.#jobs({ ...name, display: titled })[id], report);
        const { facts, service: answeredBy, cached, savedAt } = outcome;
        result = { id, service: answeredBy, cached, ...(savedAt && { savedAt }), ms: took(), state: "answered", facts };
      } catch (error) {
        result = { id, service, ms: took(), cached: false, ...failed(error) };
      } finally {
        clearTimeout(late);
      }
      report({ type: "check", result: result as CheckResult });
      open.delete(id);
      watching.forEach((look) => look());
      // The spare may have missed the company, so what is asked after a failure is asked here too.
      const inPart = result.state === "answered" && jobs[id].reader.isPart?.(result.facts) === true;
      if (inPart || (result.state === "failed" && !skip && !result.resting && !result.down)) asking ??= this.#askAgain({ id, name }, ran, report);
      if (asking) {
        const again = await asking;
        (followUps.again ??= {})[id] = again;
        report({ type: "again", check: id, result: again });
      }
      return result;
    };

    // Sites chosen by hand win. Otherwise they are looked for beside the six checks, and searched as soon as they are known.
    const finding = chosen.length === 0 && naming?.kind ? (naming.sites ?? this.sites(naming.kind, { most: naming.most ?? MOST_FOUND, not: [name], purse, finishing: naming.finishing, plans, limit: report.limit }, report)) : undefined;
    const lookedAt = finding ? finding.then((found) => this.#onFound(name, found, report, naming?.finishing)) : Promise.all(chosen.map((place) => this.#place(name, place, report)));
    const web = run("web");
    /** Free lookups that could use up what the encyclopedia allows, and so send another one to a paid service. */
    const last: (() => Promise<void>)[] = [];
    /** A project with exactly this name that only the web search found, on the host whose details we can ask for. */
    const projectOnWeb = async () => {
      const result = await web;
      if (result.state !== "answered") return undefined;
      return result.facts.mentions.map((m) => projectAt(new URL(m.url), name.display)).find((p) => p?.host === CODE_PLACE) ?? undefined;
    };
    const [domains, legal, encyclopedia, companies, code] = await Promise.all([
      run("domains", noLabel("domains")).then(async (result) => {
        const com = result.state === "answered" ? result.facts.domains.find((d) => d.domain.endsWith(".com") && d.state === "held") : undefined;
        if (com) {
          followUps.variants = await this.#variants(name, com.domain.slice(0, -".com".length), report);
          report({ type: "variants", result: followUps.variants });
        }
        return result;
      }),
      run("legal"),
      run("encyclopedia").then(async (result) => {
        const { entry = null, meanings } = result.state === "answered" ? result.facts : {};
        if (entry || meanings) {
          const listed = entry?.kind === "common";
          const tell = async (list: MeaningsFollowUp) => {
            // The bare name is another subject and no list names others, so a holder may stand under "Name (company)".
            const elsewhere = entry && !meanings && (entry.near || entry.kind === "word" || entry.kind === "unknown" || (entry.kind === "made" && !entry.exact));
            followUps.meanings = elsewhere && list.state === "answered" && !list.page && list.shown.length === 0 ? await this.#kinds(name, report) : list;
            report({ type: "meanings", result: followUps.meanings });
          };
          if (meanings || !entry) await tell({ state: "answered", ...(meanings ?? NO_LIST) });
          else if (!listed && entry.list === null) await tell({ state: "answered", ...NO_LIST }); // the page itself says that there is none
          else {
            const input = { name, plain: entry.title, listed, at: entry.list ?? undefined };
            const list = await this.#meanings(input, report);
            if (list instanceof CutShort) last.push(async () => tell((await this.#meanings(input, report, list.part)) as MeaningsFollowUp));
            else await tell(list);
          }
        }
        return result;
      }),
      run("companies", noLabel("companies")),
      run("code").then(async (result) => {
        const repos = result.state === "answered" ? result.facts.repos : [];
        const listed = repos.find((r) => !madeFor(r.details?.about, r.path, name.display)) ?? repos[0];
        const top = listed?.sameRepoName ? listed : ((await projectOnWeb()) ?? listed);
        if (top) {
          // The code host's own search tells the details at once. A web search does not.
          followUps.repo = "details" in top && top.details ? { state: "answered", ...top.details } : await this.#repo(top.path, report);
          report({ type: "repo", result: followUps.repo });
        }
        return result;
      }),
    ]);
    const places = await lookedAt;
    const sites = await finding;
    const checks = { domains, legal, encyclopedia, companies, code, web: await web };
    // The visitor's own words may name a page of their own: "Name (kind)". Not when the bare name is that thing already.
    // It is asked for after everything else, in a comparison after every name. The encyclopedia limits requests, so
    // before another lookup it could use up what that one needs, and send it to a paid service. The same goes for the
    // second try of a list that was cut short, which comes last of all.
    const kind = naming?.kind;
    const entry = encyclopedia.state === "answered" ? encyclopedia.facts.entry : null;
    if (kind && encyclopedia.state === "answered" && !(entry?.exact && saysItIs(entry.description, kind))) {
      last.unshift(async () => {
        followUps.sameKind = await this.#sameKind(name, kind, entry, report);
        report({ type: "sameKind", result: followUps.sameKind });
      });
    }
    const askLast = async () => {
      for (const ask of last) await ask();
    };
    if (last.length > 0 && naming?.last) naming.last(() => {
      report.limit.atLeast(LAST_MS);
      return askLast();
    });
    else await askLast();
    return { name: name.display, ...(naming?.kind && { kind: naming.kind }), ...(places.length > 0 && { places }), ...(sites && { sites }), checks, followUps, ran };
  }

  /** The name on the websites that were found. One page that works settles it, so their pages are read again one after the other, until one does. */
  #onFound(name: Name, found: SitesResult, report: Report, finishing = false): Promise<PlaceResult[]> {
    const settled: Settled = { by: null, turn: Promise.resolve() };
    const all = found.state === "answered" ? found.sites.map(({ site }) => site) : [];
    // What was read the first time settles it again, before another page is read.
    const wasRead = (site: string) => finishing && this.#wasRead(name, site, found.kind);
    const looked = new Map([...all.filter(wasRead), ...all.filter((site) => !wasRead(site))].map((site) => [site, this.#place(name, site, report, found.kind, settled)]));
    return Promise.all(all.map((site) => looked.get(site)!));
  }

  /** After a check: the websites for a kind that its answers told, and the name on them. Nothing of the six checks is asked again. Never rejects. */
  async onSites(name: Name, kind: string, purse: Purse, plans: Plans, listen: Listen = () => {}): Promise<{ sites: SitesResult; places: PlaceResult[]; ran: RanRow[] }> {
    const ran: RanRow[] = [];
    const report: Report = Object.assign((event: CheckEvent) => {
      if (event.type === "ran") ran.push(event.row);
      listen(event);
    }, { asked: new Map() as Asked, plans, purse, limit: this.#limit() });
    const sites = await this.sites(kind, { most: MOST_FOUND, told: true, not: [name], purse, plans, limit: report.limit }, report);
    return { sites, places: await this.#onFound(name, sites, report), ran };
  }

  /** Whether the page at this address was read in the last day, so that nobody is asked. */
  hasCom(domain: string): boolean {
    const kept = this.#cache.get<{ service: string }>(`readback:${comKey(domain)}`);
    return kept !== undefined && !this.#router.isFaulted(kept.service);
  }
  /** After a check: what the page at the name's own .com calls itself. `until` is a time of performance.now(). Never rejects. */
  async comPage(name: Name, domain: string, purse: Purse, plans: Plans, until: number, listen: Listen = () => {}): Promise<{ com: ComPage; ran: RanRow[] }> {
    const ran: RanRow[] = [];
    const now = performance.now();
    const report: Report = Object.assign((event: CheckEvent) => {
      if (event.type === "ran") ran.push(event.row);
      listen(event);
    }, { asked: new Map() as Asked, plans, purse, limit: new Limit(Math.max(0, until - now), now, () => this.#router.silentSince(now)) });
    const job: Job<{ url: string }, PageAt> = { need: "readback", part: "com", place: domain, cacheKey: comKey(domain), cacheHours: 24, input: { url: `https://${domain}/` }, reader: pageAt };
    try {
      const { facts, ...by } = await this.#run(job, report);
      return { com: readCom(domain, name.display, facts, by), ran };
    } catch (error) {
      const calls = ran.filter((r) => r.step === "call");
      return { com: unreadCom(domain, { ...failed(error), ...(calls.every(notAsked) && { notRun: true as const }) }), ran };
    }
  }
  /** Whether this source was read in the last day: the UK register or GLEIF for this name, or the .com registry for a domain. */
  hasRegister(of: { uk: Name } | { lei: Name } | { registry: string }): boolean {
    const kept = this.#cache.get<{ service: string }>(`register:${"uk" in of ? ukKey(of.uk) : "lei" in of ? leiKey(of.lei) : registryKey(of.registry)}`);
    return kept !== undefined && !this.#router.isFaulted(kept.service);
  }
  /** After a check: the companies of the UK register with exactly this name, from one page of its public search. Never rejects. */
  async readUk(name: Name, purse: Purse, plans: Plans, until: number, listen: Listen = () => {}): Promise<{ uk: UkAsked; ran: RanRow[] }> {
    const { got, ran } = await this.#readPage({ need: "register", cacheKey: ukKey(name), cacheHours: 24, timeoutMs: UK_MS, input: { name, url: ukUrl(name.display) }, reader: ukRegister }, purse, plans, until, listen);
    return { uk: "facts" in got ? ukAsked(name, got.facts, got) : ukUnread(got), ran };
  }
  /** After a check in which GLEIF's own service failed: the same question once more, as a page. Never rejects. */
  async readLei(name: Name, purse: Purse, plans: Plans, until: number, listen: Listen = () => {}): Promise<{ lei: LeiAsked; ran: RanRow[] }> {
    const { got, ran } = await this.#readPage({ need: "register", part: "lei", cacheKey: leiKey(name), cacheHours: 24, input: { name, url: leiUrl(name.display) }, reader: leiPage }, purse, plans, until, listen);
    return { lei: "facts" in got ? { state: "answered", service: got.service, cached: got.cached, ...(got.savedAt && { savedAt: got.savedAt }), facts: got.facts } : got, ran };
  }
  /** After a check: since when the .com registry has this domain. `registrar` as in `registryAsked`. Never rejects. */
  async readRegistry(domain: string, registrar: string | null, purse: Purse, plans: Plans, until: number, listen: Listen = () => {}): Promise<{ registry: RegistryAsked; ran: RanRow[] }> {
    const { got, ran } = await this.#readPage({ need: "register", part: "registry", place: domain, cacheKey: registryKey(domain), cacheHours: 24, input: { domain, url: registryUrl(domain) }, reader: comRegistry }, purse, plans, until, listen);
    return { registry: "facts" in got ? registryAsked(domain, got.facts, got, registrar) : registryUnread(domain, got), ran };
  }
  async #readPage<Input, Facts>(job: Job<Input, Facts>, purse: Purse, plans: Plans, until: number, listen: Listen): Promise<{ got: Outcome<Facts> | Failed; ran: RanRow[] }> {
    const ran: RanRow[] = [];
    const now = performance.now();
    const report: Report = Object.assign((event: CheckEvent) => {
      if (event.type === "ran") ran.push(event.row);
      listen(event);
    }, { asked: new Map() as Asked, plans, purse, limit: new Limit(Math.max(0, until - now), now, () => this.#router.silentSince(now)) });
    try {
      return { got: await this.#run(job, report), ran };
    } catch (error) {
      const calls = ran.filter((r) => r.step === "call");
      return { got: { ...failed(error), ...(calls.every(notAsked) && { notRun: true as const }) }, ran };
    }
  }
  /**
   * After a check: a few close spellings, all in one free question to the registrar and one to the code host's own search. Nothing is
   * paid for them, and no service that has asked us to wait is asked. `until` is a time of performance.now(). Never rejects.
   */
  async closeSpellings(name: Name, plans: Plans, until: number, listen: Listen = () => {}): Promise<{ tried: Tried; ran: RanRow[] }> {
    const spellings = isTooShort(name.display) ? [] : spellingsNear(spellingsOf(name.display)[0] ?? "");
    const ran: RanRow[] = [];
    if (spellings.length === 0) return { tried: { spellings, rows: [] }, ran };
    const now = performance.now();
    const report: Report = Object.assign((event: CheckEvent) => {
      if (event.type === "ran") ran.push(event.row);
      listen(event);
    }, { asked: new Map() as Asked, plans, limit: new Limit(Math.max(0, until - now), now, () => this.#router.silentSince(now)) });
    const base = { part: "close" as const, cacheHours: 24, sameSearch: true };
    const answers = await Promise.allSettled([
      this.#run({ ...base, need: "domains", about: "close spellings as .com addresses", cacheKey: `close to ${name.key}`, input: spellings.map((label) => `${label}.com`), reader: closeDomains, only: (route) => !route.paid }, report),
      this.#run({ ...base, need: "code", about: "close spellings among code projects", cacheKey: `close to ${name.key}`, input: { spellings, name, now: this.#now() }, reader: closeProjects, only: (route) => !route.paid && route.way.own === true }, report),
    ]);
    const whys = [...new Set(answers.flatMap((a) => (a.status === "rejected" ? [reason(a.reason)] : [])))];
    return { tried: { spellings, rows: answers.flatMap((a) => (a.status === "fulfilled" ? a.value.facts : [])), ...(whys.length > 0 && { missing: whys.join("; ") }), ...(ran.every((r) => r.step === "call" && notAsked(r)) && { notRun: true as const }) }, ran };
  }
  /** Begins the search for the question about the kind. Null when its answer is saved: then nobody is asked. */
  beginKind(name: Name, kind: string): KindSearch | null {
    if (this.#keptKind(name, kind)) return null;
    const need = kindNeed(kind);
    const found = this.#planner.once(need);
    return { need, began: performance.now(), searchedAt: new Date(this.#now()).toISOString(), found };
  }
  #keptKind(name: Name, kind: string): { found: KindFound[] } | undefined {
    const kept = this.#cache.get<{ facts: { found: KindFound[] }; service: string }>(`web:${kindKey(name, kind)}`);
    return kept && !this.#router.isFaulted(kept.service) ? kept.facts : undefined;
  }
  /** The page that is worth opening again: one that nobody has told of, and only while it could change the advice. */
  #toOpen(found: KindFound[], kind: string, before: Answer, isAvoid: boolean): KindFound | undefined {
    return this.#placesCount && !isAvoid ? found.find((page) => !page.past && !toldBefore(before, page, kind)) : undefined;
  }
  /** The most paid calls that `askKind` may make now. None when all that it needs is saved. `before` is what the check has found. */
  mostOnKind(name: Name, kind: string, before: Answer, isAvoid: boolean): number {
    const kept = this.#keptKind(name, kind);
    const page = kept && this.#toOpen(kept.found, kind, before, isAvoid);
    return kept && (!page || this.#isSaved("readback", readBackKey(name, page.url, kind))) ? 0 : MOST_ON_KIND;
  }
  /**
   * After a check: the name and the kind as one question to the service that a new search ranks first, and at most one page of the answer
   * read again. Only what the purse still has is spent. Never rejects.
   */
  async askKind(name: Name, kind: string, before: Answer, isAvoid: boolean, { purse, plans, until, search: begun, why, isGone = () => false }: KindTerms, listen: Listen = () => {}): Promise<{ result: KindAsked; ran: RanRow[] }> {
    const ran: RanRow[] = [];
    const now = performance.now();
    const report: Report = Object.assign((event: CheckEvent) => {
      if (event.type === "ran") ran.push(event.row);
      listen(event);
    }, { asked: new Map() as Asked, plans, purse, limit: new Limit(Math.max(0, until - now), now, () => this.#router.silentSince(now)) });
    const question = kindQuestion({ name, kind });
    const stopped = (): Failed => ({ state: "failed", why: "the visitor went on to something else", notRun: true });
    const done = (result: KindAsked) => ({ result, ran });
    let own: Job<unknown, unknown>["own"];
    const search = begun ?? this.beginKind(name, kind); // a saved answer may have run out meanwhile
    if (search) {
      const plan = await this.#kindPlan(search, askedByCode(before.ran), until, report);
      const failed = (text: string): Failed => ({ state: "failed", why: text, notRun: true });
      if (isGone()) return done(unasked(kind, question, "search", stopped()));
      if (plan.services.length === 0 && plan.pinnedBecause !== NONE_FITS) return done(unasked(kind, question, "search", failed(plan.pinnedBecause!.replace(/^search failed: /, "")), { late: /no answer within/.test(plan.pinnedBecause!) }));
      if (plan.routes.length === 0) return done(unasked(kind, question, "search", failed("no service that takes this question was offered"), { none: true }));
      const no = this.#next(plan.routes).paid ? await why?.() : null;
      if (no != null) return done(unasked(kind, question, "question", failed(no)));
      if (isGone()) return done(unasked(kind, question, "question", stopped()));
      own = { need: search.need, plan };
    }
    const job: Job<KindQuestion, { found: KindFound[]; results: number; seen?: string[]; offers?: Found[]; close?: CloseRow[] }> = { need: "web", part: "kind", about: question, cacheKey: kindKey(name, kind), cacheHours: 24, input: { name, kind }, reader: kindPages, sameSearch: true, own };
    let outcome: Outcome<{ found: KindFound[]; results: number; seen?: string[]; offers?: Found[]; close?: CloseRow[] }>;
    const asked = performance.now();
    try {
      outcome = await this.#run(job, report);
    } catch (error) {
      const calls = ran.filter((r): r is CallRow => r.step === "call");
      const late = error instanceof CallError && !error.down && (error.kind === "timeout" || (error.kind === "busy" && !calls.every(notAsked)));
      return done(unasked(kind, question, "question", { ...failed(error), ...(calls.every(notAsked) && { notRun: true as const }) }, { late, service: calls.findLast((r) => !notAsked(r))?.service ?? "" }));
    }
    const { facts: { found, results, seen, offers, close }, service, cached, savedAt } = outcome;
    const open = isGone() ? undefined : this.#toOpen(found, kind, before, isAvoid);
    const pages: KindPage[] = [];
    for (const { title, url, site, exact, past } of found) {
      const link = { title: quotable(title), url, site };
      const look = (why: string): KindPage => ({ ...link, state: "look", why, ...(exact && { exact: true as const }) });
      const told = toldBefore(before, { url }, kind);
      if (told) pages.push({ ...link, state: "known", ...told });
      else if (past) pages.push(look("its text speaks of the past"));
      else if (open?.url === url) {
        const again = await this.#openAgain(name, kind, { url, site, exact }, report);
        pages.push(again.state === "look" ? look(again.why) : { ...link, ...again });
      }
      else pages.push(look(isAvoid ? NOT_NEEDED : !this.#placesCount ? "no page is opened again here" : isGone() ? stopped().why : "we did not open it, as only one page is opened"));
    }
    return done({ kind, question, state: "answered", service, ms: Math.round(performance.now() - asked), cached, ...(savedAt && { savedAt }), results, pages, ...(seen && { seen }), ...(offers && { offers }), ...(close && { close }), said: pagesSaid(kind, pages, results) });
  }
  /** The plan of the new search, waited for until it has had its time. Its row is told once, also when it gave nothing. */
  async #kindPlan(search: KindSearch, askedBefore: string[], until: number, report: Report): Promise<Plan> {
    const { need, began, searchedAt } = search;
    const id = ++this.#waits;
    report({ type: "asking", id, part: "kind", service: null });
    let plan: Plan;
    try {
      plan = (await inTime(search.found, Math.min(Math.max(began + KIND_SEARCH_MS, performance.now() + 50), until)))(askedBefore);
    } catch {
      const ms = Math.round(performance.now() - began);
      plan = { need: need.id, words: need.words, services: [], routes: [], skipped: [], searchedAt, ms, attempts: [{ outcome: "timeout", ms, waitedMs: 0 }], pinnedBecause: `search failed: no answer within ${Math.round(ms / 1000)} seconds` };
    } finally {
      report({ type: "over", id });
    }
    report({ type: "ran", row: {
      step: "search", part: "kind", source: "live", searchedAt: plan.searchedAt, asked: plan.words, servicesFound: plan.services,
      picked: plan.routes.map(({ service, routeId, why, detail }) => ({ service, routeId, why, detail })), passedOver: plan.skipped, pinnedBecause: plan.pinnedBecause ?? null, ms: plan.ms, attempts: plan.attempts,
    } });
    return plan;
  }
  /** Reads the found page again, by the rule for a page on a website that was found. */
  async #openAgain(name: Name, kind: string, { url, site, exact }: Pick<KindFound, "url" | "site" | "exact">, report: Report): Promise<{ state: "counts" } | { state: "look"; why: string }> {
    const job: Job<ReadBackInput, ReadBackFacts> = { need: "readback", part: "kind", place: site, cacheKey: readBackKey(name, url, kind), cacheHours: 24, input: { name, place: site, url, named: exact, kind }, reader: loadedPage };
    try {
      const { facts } = await this.#run(job, report);
      if (!facts.works) return { state: "look", why: facts.why };
      const { exact: again } = whatPageSays(facts.titles ?? [], new URL(url), { name: name.display, kind, place: site });
      return exact || again ? { state: "counts" } : { state: "look", why: "its title says more than the name" };
    } catch (error) {
      return { state: "look", why: `it could not be read again (${reason(error)})` };
    }
  }

  /** How long a check may take, for what follows on it. */
  get checkMs(): number {
    return this.#checkMs;
  }

  /** The most paid calls that `onSites` may make, second tries included. It asks nobody and waits for nothing: what is not known counts as paid. */
  mostOnSites(name: Name, kind: string): number {
    const kept = this.#cache.get<KeptSites>(sitesKey(kind))?.sites;
    const toAsk: [NeedId, string?][] = [...(kept ? [] : Array.from({ length: WORDS_ASKED }, (): [NeedId] => ["sites"])), ...this.#placesToAsk(name, kept && pickSites(kept, MOST_FOUND).sites.map((s) => s.site), kind, MOST_FOUND)];
    const paid = toAsk.filter(([need, place]) => {
      const planned = this.#planner.look(need, place);
      return !planned || this.#next(planned.plan.routes).paid;
    });
    return toAsk.length === 0 ? 0 : paid.length + MORE_TRIES;
  }

  /**
   * The sites where things of this kind are listed, found by three example searches side by side. Kept for a day,
   * unless a search failed or nothing was found. Never rejects.
   */
  async sites(kind: string, { most, told, not, purse, finishing, plans = this.plans(), limit, pick = anyWords }: SitesOptions, listen: Listen = () => {}): Promise<SitesResult> {
    const started = performance.now();
    const stores = told ? [] : storesFor(kind);
    const earlier = finishing ? await this.#soFar(kind, not) : undefined;
    const report: Report = Object.assign((event: CheckEvent) => listen(event), { asked: new Map() as Asked, plans, purse, limit: limit ?? this.#limit() });
    const done = (words: string[], service: string, cached: boolean, rest: { all: FoundSite[]; of: number; down?: true } | Failed): SitesResult => {
      const savedAt = cached ? this.#cache.savedAt(earlier?.sites ? soFarKey(kind, not) : sitesKey(kind)) : undefined;
      const result: SitesResult = { kind, words, service, ms: Math.round(performance.now() - started), cached, ...(savedAt && { savedAt }),
        ...("all" in rest ? { state: "answered", of: rest.of, ...pickSites(rest.all, most, stores), ...(rest.down && { down: true as const }) } : rest) };
      report({ type: "sites", result });
      return result;
    };
    const kept = earlier?.sites ? undefined : this.#cache.get<KeptSites>(sitesKey(kind));
    if (kept && !this.#router.isFaulted(kept.service)) {
      const { words, service, routeId, sites } = kept;
      if (!finishing && this.#cache.get(soFarKey(kind, not))) this.#cache.set(soFarKey(kind, not), null, SO_FAR_HOURS); // this check does not rest on it
      report({ type: "ran", row: {
        step: "call", part: "sites", source: "saved", service, routeId, outcome: "ok", status: null, ms: 0, attempts: [], paid: 0, note: "saved from an earlier check, at most a day old",
      } });
      return done(words, service, true, { all: sites, of: words.length });
    }
    const usedAgain = (word: string) => {
      const had = earlier?.answers[earlier.words.indexOf(word)];
      if (had) report({ type: "ran", row: {
        step: "call", part: "sites", about: `${kind} called ${word}`, source: "saved", service: had.service, routeId: had.routeId, outcome: "ok", status: null, ms: 0, attempts: [], paid: 0, note: "saved from an earlier check, at most a day old",
      } });
      return had;
    };
    if (earlier?.sites) {
      // The name was searched on these sites already, so they stay the same.
      const services = earlier.words.flatMap((word) => usedAgain(word)?.service ?? []);
      return done(earlier.words, [...new Set(services)].join(" and "), true, { all: earlier.sites, of: earlier.had });
    }
    const words = earlier?.words ?? pick(EXAMPLE_WORDS.filter((word) => !mentions(kind, word) && !not.some((name) => sameName(name.display, word))));
    const ownSites = this.#sitesOfServices();
    const soFar: string[][] = earlier?.answers.flatMap((a) => (a ? [a.hosts] : [])) ?? [];
    const firstAsked = words.findIndex((_, i) => !earlier?.answers[i]);
    const answers = await Promise.allSettled(words.map(async (word, i) => {
      const again = usedAgain(word);
      if (again) return { facts: again.hosts, service: again.service, routeId: again.routeId, cached: true };
      const about = `${kind} called ${word}`;
      const job: Job<{ text: string }, string[]> = { need: "sites", about, cacheKey: `sites by ${about}`, cacheHours: 0, input: { text: about }, reader: exampleHosts, sameSearch: i > firstAsked };
      const outcome = await this.#run(job, report);
      soFar.push(outcome.facts);
      // What two answers share is found already, so its service is looked for while the third is on its way.
      if (soFar.length === 2) {
        const own = await ownSites;
        for (const { site } of pickSites(commonSites(soFar.slice(0, 2), (s) => own.includes(wholeSite(s))), most, stores).sites) this.#planEarly(site);
      }
      return outcome;
    }));
    // Kept for the same check only, asked again at once.
    const isDown = answers.some((a) => a.status === "rejected" && a.reason instanceof CallError && a.reason.down);
    if (answers.every((a) => a.status === "fulfilled" || waited(a.reason) || (a.reason instanceof CallError && a.reason.down))) {
      this.#cache.set(soFarKey(kind, not), { words, answers: answers.map((a) => (a.status === "fulfilled" ? { hosts: a.value.facts, service: a.value.service, routeId: a.value.routeId } : null)) } satisfies SitesSoFar, SO_FAR_HOURS);
    }
    const answered = answers.flatMap((a) => (a.status === "fulfilled" ? [a.value] : []));
    const [first, second] = answered;
    if (!first || !second) return done(words, first?.service ?? "", false, failed(answers.findLast((a) => a.status === "rejected")?.reason));
    const own = await ownSites;
    const all = commonSites(answered.map((a) => a.facts), (site) => own.includes(wholeSite(site)));
    if (all.length > 0 && answered.length === words.length) {
      this.#cache.set(sitesKey(kind), { words, service: first.service, routeId: first.routeId, sites: all } satisfies KeptSites, 24);
    }
    return done(words, [...new Set(answered.map((a) => a.service))].join(" and "), false, { all, of: answered.length, ...(isDown && { down: true as const }) });
  }

  /** Starts the router's search for a website before it is needed. It is a search of this run, not a kept one. */
  #planEarly(site: string): void {
    void this.#planner.plan("places", site).then(({ reused }) => { if (!reused) this.#early.add(site); });
  }

  /** The websites of the services that our own checks use, read from the routes the search returned. They are looked at already. */
  async #sitesOfServices(): Promise<string[]> {
    const plans = await Promise.all(CHECK_IDS.map((id) => this.#planner.plan(id, id === "code" ? CODE_PLACE : undefined)));
    const hosts = plans.flatMap(({ plan }) => plan.routes.flatMap((r) => r.host ?? []));
    return [...hosts, CODE_PLACE, new URL(WIKI).hostname].map(wholeSite);
  }

  /** The most paid calls that looking for the sites of a kind needs, when every service answers at the first try. */
  async sitesCost(kind: string, finishing?: Name[], plans = this.plans()): Promise<number> {
    const had = (finishing && (await this.#soFar(kind, finishing))?.had) || 0;
    if (had >= ENOUGH || this.#cache.get(sitesKey(kind))) return 0;
    return this.#next((await plans.plan("sites")).plan.routes).paid ? WORDS_ASKED - had : 0;
  }

  /**
   * The most paid calls a check needs when every service answers at the first try, and whether all
   * its answers are saved. What is asked first depends on the router's search, so the plan is read.
   */
  async cost(name: Name, chosen: string[] = [], naming?: CostNaming, plans = this.plans()): Promise<{ paid: number; saved: boolean }> {
    const toAsk = await this.#toAsk(name, chosen, naming);
    const paid = await Promise.all(toAsk.map(async ([need, place]) => {
      return this.#next((await plans.plan(need, place)).plan.routes).paid ? 1 : 0;
    }));
    return { paid: paid.reduce((a: number, b) => a + b, 0), saved: toAsk.length === 0 };
  }

  /** Whether nothing must be asked for this check. No route is needed for that, so nobody waits for one. */
  async isSaved(name: Name, chosen: string[] = [], naming?: CostNaming): Promise<boolean> {
    return (await this.#toAsk(name, chosen, naming)).length === 0;
  }

  /** What has no saved answer, with the website. */
  async #toAsk(name: Name, chosen: string[], naming: CostNaming | undefined): Promise<[NeedId, string?][]> {
    const isSaved = (need: NeedId, key: string) => this.#isSaved(need, key);
    const toAsk: [NeedId, string?][] = CHECK_IDS.filter((id) => !((id === "companies" || id === "domains") && spellingsOf(name.display).length === 0) &&!isSaved(id, id === "encyclopedia" ? titleKey(name.display) : name.key))
      .map((id) => (id === "code" ? [id, CODE_PLACE] : [id]));
    const kind = chosen.length === 0 ? naming?.kind : undefined;
    const kept = kind ? (naming!.finishing && (await this.#soFar(kind, naming!.finishing))?.sites) || this.#cache.get<KeptSites>(sitesKey(kind))?.sites : undefined;
    const known = kind ? kept && pickSites(kept, naming!.most, storesFor(kind)).sites.map((s) => s.site) : chosen;
    return [...toAsk, ...this.#placesToAsk(name, known, kind, naming?.most ?? 0)];
  }
  #isSaved(need: NeedId, key: string): boolean {
    return this.#cache.get(`${need}:${key}`) !== undefined;
  }
  /** What has no saved answer on these websites, or on `most` that are still to be found. */
  #placesToAsk(name: Name, known: string[] | undefined, kind: string | undefined, most: number): [NeedId, string?][] {
    const toAsk: [NeedId, string?][] = [];
    for (const place of known ?? []) {
      const found = this.#cache.get<{ facts: PlaceFact }>(`places:${placeKey(name, place, kind)}`)?.facts;
      if (!found) toAsk.push(["places", place]);
      // A page that is found may be read again, which is one more call.
      if (this.#placesCount && (!found || (found.exact && found.page && !this.#isSaved("readback", readBackKey(name, found.page.url, kind))))) toAsk.push(["readback"]);
    }
    // Sites that are still to be found: most are searched through the web, as the check of the web is.
    if (!known) for (let i = 0; i < most; i++) toAsk.push(["web"], ...(this.#placesCount ? [["readback"] as [NeedId]] : []));
    return toAsk;
  }

  /** What the first time has left of the searches for websites, and the sites themselves when that is enough to name them. */
  async #soFar(kind: string, names: Name[]): Promise<(SitesSoFar & { had: number; sites: FoundSite[] | null }) | undefined> {
    const kept = this.#cache.get<SitesSoFar | null>(soFarKey(kind, names));
    if (!kept) return undefined;
    const had = kept.answers.flatMap((a) => a?.hosts ? [a.hosts] : []);
    const own = await this.#sitesOfServices();
    return { ...kept, had: had.length, sites: had.length < ENOUGH ? null : commonSites(had, (site) => own.includes(wholeSite(site))) };
  }
  /** Its page was found and read, and both answers are kept. */
  #wasRead(name: Name, site: string, kind: string): boolean {
    const page = this.#cache.get<{ facts: PlaceFact }>(`places:${placeKey(name, site, kind)}`)?.facts.page;
    return page ? this.#cache.get(`readback:${readBackKey(name, page.url, kind)}`) !== undefined : false;
  }

  /** Finds the routes before the first visitor comes, a few at a time. Reaches no service. */
  async warm(): Promise<void> {
    const waiting = NEED_IDS.values();
    const worker = async () => {
      for (const id of waiting) await this.#planner.plan(id, id === "code" ? CODE_PLACE : undefined);
    };
    await Promise.all(Array.from({ length: SEARCHES_AT_ONCE }, worker));
  }

  #jobs(name: Name): { [Id in CheckId]: Job<any, FactsOf[Id]> } {
    const base = (need: CheckId, cacheHours: number) => ({ need, cacheKey: name.key, cacheHours, input: name });
    const labels = spellingsOf(name.display);
    const spelled = `A domain cannot hold "${lostInDomain(name.display)}", so ${labels.length === 1 ? "this spelling was" : "these spellings were"} checked: ${labels.join(" and ")}.`;
    return {
      domains: {
        ...base("domains", 24),
        input: ENDINGS.flatMap((ending) => labels.map((label) => `${label}.${ending}`)),
        reader: { say: domainPrices.say, read: (body, input, way) => ({ domains: domainPrices.read(body, input, way), ...(!name.slug && { spelled }) }) },
      },
      legal: { ...base("legal", 24), reader: legalRegister },
      // As typed: capitals lead to other pages there.
      encyclopedia: { ...base("encyclopedia", 24), cacheKey: titleKey(name.display), reader: encyclopediaPage, nothing: { entry: null } },
      companies: { ...base("companies", 24), reader: companiesByName },
      code: { ...base("code", 24), input: { name, now: this.#now() }, reader: codeProjects },
      web: { ...base("web", 24), reader: webMentions },
    };
  }

  /** `kind` when the place was found for what the visitor is naming. */
  async #place(name: Name, place: string, report: Report, kind?: string, settled?: Settled): Promise<PlaceResult> {
    const started = performance.now();
    const took = () => Math.round(performance.now() - started);
    const job: Job<PlaceInput, PlaceFact> = {
      need: "places", place, cacheKey: placeKey(name, place, kind), cacheHours: 24, input: { name, place, kind }, reader: placePages,
      nothing: { page: null, exact: false, own: true }, // only a service of the place itself is asked by title
    };
    let result: PlaceResult;
    const forKind = kind === undefined ? {} : { kind };
    const rows: RanRow[] = [];
    const how = () => howFound(place, rows);
    const told: Report = Object.assign((event: CheckEvent) => {
      if (event.type === "ran") rows.push(event.row);
      report(event);
    }, { asked: report.asked, plans: report.plans, purse: report.purse, limit: report.limit });
    try {
      const { facts, service, cached, savedAt } = await this.#run(job, told);
      const { page, titled } = facts;
      const read = async (): Promise<Seen> => {
        const readBack = await this.#readBack({ name, place, url: page!.url, named: facts.own || titled?.exact === true, kind }, told);
        if (!kind || !titled || readBack.state !== "answered" || !readBack.works) return { readBack, ...(titled && { titled }) };
        // The page's own title and heading may say more than the search result did.
        const again = whatPageSays(readBack.titles ?? [], new URL(page!.url), { name: name.display, kind, place });
        return { readBack, titled: { exact: titled.exact || again.exact, kind: titled.kind || again.kind } };
      };
      let seen: Seen = { readBack: null };
      if (this.#placesCount && facts.exact && page) {
        if (!settled) seen = await read();
        else {
          const mine = settled.turn.then(async (): Promise<Seen> => {
            if (settled.by) return { readBack: { state: "spared", by: settled.by }, ...(titled && { titled }) };
            const now = await read();
            if (now.readBack?.state === "answered" && now.readBack.works && now.titled?.exact) settled.by = place;
            return now;
          });
          settled.turn = mine;
          seen = await mine;
        }
      }
      result = { place, ...forKind, service, ms: took(), cached, ...(savedAt && { savedAt }), how: how(), state: "answered", ...facts, ...seen };
    } catch (error) {
      result = { place, ...forKind, service: "", ms: took(), cached: false, how: how(), ...failed(error) };
    }
    report({ type: "place", result });
    return result;
  }

  /** Has the found page read again, because only a page that works may move the verdict. */
  async #readBack(input: ReadBackInput, report: Report): Promise<ReadBack> {
    const job: Job<ReadBackInput, ReadBackFacts> = {
      need: "readback", place: input.place, cacheKey: readBackKey(input.name, input.url, input.kind), cacheHours: 24, input, reader: loadedPage,
    };
    try {
      const { facts } = await this.#run(job, report);
      return !facts.works && facts.unread ? { state: "failed", why: facts.why } : { state: "answered", ...facts };
    } catch (error) {
      return failed(error);
    }
  }

  /**
   * The page that lists what the name means: the plain page itself, or a second one that may not exist. Gives a CutShort
   * when only a part of it arrived; with that part it asks once more, and uses what there is.
   */
  async #meanings(input: MeaningsInput, report: Report, part?: FirstPart): Promise<MeaningsFollowUp | CutShort> {
    const job: Job<MeaningsInput, MeaningsFacts> = {
      need: "meanings", cacheKey: titleKey(input.name.display), cacheHours: 24, input, reader: meaningsPage, cut: part ?? "later", sameSearch: part !== undefined,
      ...(!input.listed && { nothing: NO_LIST }),
    };
    try {
      return { state: "answered", ...(await this.#run(job, report)).facts };
    } catch (error) {
      if (error instanceof CutShort) return error;
      return notRead(error);
    }
  }

  /** An entry titled with the name and its kind, such as "Name (company)": the first that is there. */
  async #kinds(name: Name, report: Report): Promise<MeaningsFollowUp> {
    const because = (why: string) => `entries such as "${name.display} (company)" could not be read, because ${why}`;
    try {
      for (const kind of ENTRY_KINDS) {
        const job: Job<KindInput, MeaningsFacts> = {
          need: "encyclopedia", part: "meanings", cacheKey: `${titleKey(name.display)} as ${kind}`, cacheHours: 24, input: { name, kind }, reader: kindPage, nothing: NO_LIST, sameSearch: kind !== ENTRY_KINDS[0],
        };
        const { facts } = await this.#run(job, report);
        if (facts.unread) return { state: "failed", why: because(facts.unread) };
        if (facts.shown.length > 0 || facts.page) return { state: "answered", ...facts };
      }
      return { state: "answered", ...NO_LIST };
    } catch (error) {
      return { ...notRead(error), why: because(reason(error)) };
    }
  }

  /** The page titled with the name and what the visitor is naming, such as "Name (garden lamp)". Asked for only where it is free. */
  async #sameKind(typed: Name, kind: string, entry: FactsOf["encyclopedia"]["entry"], report: Report): Promise<SameKindFollowUp> {
    // "Name (kind)" may be what was typed. Then the kind is not put behind it a second time.
    const [, plain, words] = /^(.+?) ?\(([^()]+)\)$/.exec(typed.display) ?? [];
    const name = plain && titleKinds(words!).some((t) => titleKinds(kind).includes(t)) ? { ...typed, display: plain } : typed;
    // The encyclopedia's own spelling, when it has the name.
    const spelled = entry?.exact ? entry.title.replace(/ \([^()]*\)$/, "") : (inTitleCase(name.display) ?? name.display);
    const own = titleKey(sameName(spelled, name.display) ? spelled : name.display);
    const titles = titleKinds(kind).map((words) => `${own} (${words})`);
    /** When none is there, the one nearest to what was typed is named. */
    const nearest = titles.find((t) => t.toLowerCase().endsWith(` (${kind.toLowerCase()})`)) ?? titles[0]!;
    let title = nearest;
    try {
      let facts: SameKindFacts = { page: null };
      for (title of titles) {
        const job: Job<SameKindInput, SameKindFacts> = {
          need: "encyclopedia", part: "meanings", about: title, cacheKey: `page ${titleKey(title)}`, cacheHours: 24, input: { name, title, kind }, reader: sameKindPage, nothing: { page: null }, sameSearch: true, freeByTitle: true,
        };
        ({ facts } = await this.#run(job, report));
        // Back to the page we have read, which has said already that it is something else.
        if (facts.page && !facts.page.says && facts.page.url === entry?.url) facts = { page: null, ledTo: { title: facts.page.title, url: facts.page.url } };
        if (facts.page || facts.ledTo) break;
      }
      return { title: facts.page || facts.ledTo ? title : nearest, state: "answered", ...facts };
    } catch (error) {
      return { title, ...notRead(error) };
    }
  }

  /** The check has no answer, so the router is asked for the missing fact in new words. What comes back narrows the gap and never closes it. */
  async #askAgain(input: MissingInput, ran: RanRow[], report: Report, beside?: { spare: string; plan: Promise<Planned> }): Promise<AskedAgain> {
    const { id, name } = input;
    const question = missingQuestion(input);
    const ended = ran.filter((r): r is CallRow => r.step === "call" && r.part === id && r.outcome !== "ok");
    const not = ended.map((r) => r.service);
    const lately = ran.flatMap((r) => (r.step === "call" && r.part === id && r.outcome === "ok" ? [r.service] : [])).concat(beside?.spare ?? []);
    const job: Job<MissingInput, { page: Found | null; seen?: string[]; offers?: Found[] }> = {
      need: id, about: question, cacheKey: `missing ${name.key}`, cacheHours: 24, input, reader: missingPage, missing: { id, not, ended, lately, plan: beside?.plan },
    };
    const asked = { question, ...(beside && { beside: true as const }) };
    try {
      const { facts, service } = await this.#run(job, report);
      return { ...asked, state: "answered", service, page: facts.page, ...(facts.seen && { seen: facts.seen }), ...(facts.offers && { offers: facts.offers }) };
    } catch (error) {
      const unasked = error instanceof CallError && (error.unsent || error.attempts.every((a) => a.outcome === "out_of_credits"));
      return { ...asked, state: "failed", why: reason(error), ...(unasked && { notAsked: true as const }) };
    }
  }

  async #repo(path: string, report: Report): Promise<RepoFollowUp> {
    const job: Job<{ path: string; now: number }, RepoFacts> = {
      need: "repo", cacheKey: path.toLowerCase(), cacheHours: 24, input: { path, now: this.#now() }, reader: repoDetails,
    };
    try {
      return { state: "answered", ...(await this.#run(job, report)).facts };
    } catch (error) {
      const gone = error instanceof CallError && error.kind === "not_found";
      return { ...notRead(error), path, why: gone ? "the repository is gone or private" : `details not available right now, because ${reason(error)}` };
    }
  }

  /** `label` is the spelling whose .com is gone. */
  async #variants(name: Name, label: string, report: Report): Promise<VariantsFollowUp> {
    const tried = longerOf(label).map((longer) => `${longer}.com`);
    const job: Job<string[], DomainFact[]> = {
      need: "domains", part: "variants", cacheKey: `variants of ${name.key}`, cacheHours: 24, input: tried, reader: domainPrices,
    };
    try {
      const { facts } = await this.#run(job, report);
      const free = facts.filter((d) => d.state === "free").sort((a, b) => a.price! - b.price!).slice(0, 3);
      return { state: "answered", tried, free };
    } catch (error) {
      return notRead(error);
    }
  }

  /** From the cache, from a call already under way, or from a new call. */
  async #run<Input, Facts>(job: Job<Input, Facts>, report: Report): Promise<Outcome<Facts>> {
    const key = `${job.need}:${job.cacheKey}`;
    const shared = this.#underWay.get(key) as Promise<Outcome<Facts>> | undefined;
    if (shared) {
      const started = performance.now();
      const row = (rest: Pick<CallRow, "service" | "routeId" | "outcome" | "status">) => report({ type: "ran", row: {
        step: "call", part: job.part ?? job.need, place: job.place, ...(job.about && { about: job.about }), source: "shared", ms: Math.round(performance.now() - started), attempts: [], paid: 0,
        note: "another check was already asking the same question", ...rest,
      } });
      try {
        const done = await shared;
        row(job.reader.unread?.(done.facts) ? { service: "", routeId: "", outcome: "unreadable", status: null } : { service: done.service, routeId: done.routeId, outcome: "ok", status: null });
        return done;
      } catch (error) {
        if (error instanceof CutShort) throw new CutShort({ ...error.part, shared: true });
        // The other visitor may make no more calls. This one still may.
        if (error instanceof CallError && (error.kind === "budget" || error.heldBack)) return this.#run(job, report);
        const known = error instanceof CallError ? error : new CallError("network", "");
        row({ service: "", routeId: "", outcome: known.kind, status: known.status ?? null });
        throw error;
      }
    }
    const call = this.#fetch(job, key, report).finally(() => this.#underWay.delete(key));
    this.#underWay.set(key, call);
    return call;
  }

  /** Plan, then try each planned route in turn until one gives a readable answer. */
  async #fetch<Input, Facts>(job: Job<Input, Facts>, key: string, report: Report): Promise<Outcome<Facts>> {
    const part = job.part ?? job.need;
    const { place } = job;
    const kept = this.#cache.get<{ facts: Facts; service: string; routeId: string }>(key);
    // A saved answer must not hide a failure that was switched on to be seen.
    if (kept && !this.#router.isFaulted(kept.service)) {
      const { facts, service, routeId } = kept;
      report({ type: "ran", row: {
        step: "call", part, place, ...(job.about && { about: job.about }), source: "saved", service, routeId, outcome: "ok", status: null, ms: 0, attempts: [], paid: 0, note: "saved from an earlier check, at most a day old",
      } });
      return { facts, service, routeId, cached: true, savedAt: this.#cache.savedAt(key) };
    }

    const { reader } = job;
    /** Tells what is waited for, until it is over. */
    const wait = <T>(service: string | null, work: Promise<T>): Promise<T> => {
      const id = ++this.#waits;
      report({ type: "asking", id, part, ...(place && { place }), ...(job.about && { about: job.about }), service });
      return work.finally(() => report({ type: "over", id }));
    };
    const { pricing } = report.limit;
    const cameUp = pricing?.next() ?? 0;
    const anew = !job.missing && MAY_BE_ANEW.some((id) => id === part) ? await report.anew : null;
    let planned: Planned & { came?: NonNullable<SearchRow["anew"]> };
    if (anew?.need === part) {
      const enough = report.others!(anew.need).then(() => null);
      planned = this.#chooseAnew(anew, await wait(null, inTime(Promise.race([anew.result, enough]), anew.since + ANEW_MS[anew.need]!).catch(() => null)));
    } else if (job.own) {
      planned = { plan: job.own.plan, reused: false, old: false, keys: [] };
    } else {
      const search = inTime(job.missing ? job.missing.plan ?? report.plans.planMissing(job.missing.id) : report.plans.plan(job.need, job.need === "code" ? CODE_PLACE : place), report.limit.until);
      planned = await (pricing && !pricing.done ? search : wait(null, search)); // one line tells of all plans the check begins with
    }
    const { plan } = planned;
    const reused = planned.reused && !(job.need === "places" && this.#early.delete(place!));
    if (!job.sameSearch) report({ type: "ran", row: withAges({
      step: "search", part, place, ...(job.missing && { again: true as const }), source: reused ? "kept" : "live", ...(planned.old && { old: true as const }), searchedAt: plan.searchedAt, ...besideOf(planned), servicesFound: plan.services,
      picked: plan.routes.map(({ service, routeId, why, detail, way, origin }) => ({ service, routeId, why, detail, ...(way.own && { own: true as const }), ...(origin === "pinned" && { pinned: true as const }), ...(way.spare && { spare: true as const }) })), passedOver: plan.skipped,
      pinnedBecause: plan.pinnedBecause ?? null, ms: reused ? 0 : plan.ms, attempts: reused ? [] : plan.attempts, ...(planned.came && { anew: planned.came }),
    }, report.plans.began ?? this.#now()) });

    const need = job.missing ? missingFact(job.missing.id) : job.own?.need ?? needOf(job.need);
    const { asked } = report;
    let last: CallError | undefined;
    let noMorePaid = false;
    let switchedFrom: string | undefined;
    let waiting = typeof job.cut === "object" ? job.cut : undefined;
    const left = plan.routes.filter((r) => r.routeId !== waiting?.route.routeId &&!job.missing?.not.includes(r.service) && (!job.freeByTitle || (!r.paid && r.way.byTitle)) && (job.only?.(r) ?? true));
    const isExtra = job.freeByTitle === true || job.only !== undefined;
    // Another service sees more than the one that has just answered in part.
    if (job.missing) left.sort((a, b) => Number(job.missing!.lately.includes(a.service)) - Number(job.missing!.lately.includes(b.service)));
    if (job.missing && left.length === 0) throw new CallError("bad_request", noneLeftSaid(plan, job.missing.ended));
    if (isExtra && left.every((r) => this.#pausedUntil(r.service) ?? this.#pausedUntil(r.service, this.#pausedExtras))) throw new CallError("bad_request", left.length > 0 ? `${left[0]!.service} has asked us to wait` : "no free service for it is open to us");
    while (waiting || left.length > 0) {
      if (last && performance.now() >= report.limit.until) break; // the first reason says more than "no time left"
      /** The part that came earlier, until it is asked for again. */
      let earlier = waiting;
      const begun = waiting?.answer;
      const route = waiting?.route ?? this.#next(left);
      waiting = undefined;
      let passed: PlannedRoute | undefined;
      if (!begun) {
        if (route.paid) await pricing?.turn(cameUp);
        // While this call waited for its turn, the service may have told another one to stop.
        if (need.spaced && !route.paid) await this.#turn(route.service);
        if (this.#next(left) !== route) continue;
        passed = left.slice(0, left.indexOf(route)).find((r) => this.#pausedUntil(r.service));
        left.splice(left.indexOf(route), 1);
        // Our own limit, or no credits at the router, stops every paid service alike.
        if (route.paid && noMorePaid) continue;
        // The usual service was never asked, so it has not failed: it only has to wait.
        if (route.way.spare && last?.unsent) continue;
        if (route.way.spare && !(await this.#router.isPaused())) job.onSpare?.(route.service, route.way.timeoutMs ?? need.timeoutMs);
      }
      const usualWaits = passed !== undefined && !last;
      let started = performance.now();
      const { service, routeId } = route;
      const args = argsFor(route.inputs, reader.say(job.input, route.way));
      let first: Promise<RouteAnswer> | undefined;
      // What the first asker has in the record is not counted twice.
      const done = (rest: Pick<CallRow, "outcome" | "status" | "attempts" | "paid" | "note">) => {
        const shared = earlier ? earlier.shared : first !== undefined;
        report({ type: "ran", row: {
          step: "call", part, place, ...(job.about && { about: job.about }), source: shared ? "shared" : "live", service, routeId, ...(switchedFrom && { switchedFrom }), ...(route.origin === "pinned" && !plan.pinnedBecause && { pinned: true as const }),
          ...(passed && !switchedFrom && { leftAlone: { service: passed.service, until: new Date(this.#pausedUntil(passed.service)!).toISOString() } }),
          ...(this.#router.isFaulted(service) && { caused: true as const }),
          ms: earlier?.ms ?? Math.round(performance.now() - started), ...rest, ...(shared && { attempts: [], paid: 0 }),
        } });
      };
      const failedWith = (error: CallError, extra = isExtra) => {
        if (error.status === 429 && error.layer === "inner") (extra ? this.#pausedExtras : this.#paused).set(service, this.#now() + (error.retryAfterMs ?? PAUSE_MS));
        return { outcome: error.kind, status: error.status ?? null, attempts: error.attempts, paid: error.paid, note: error.down ? "the router or some of the services behind it did not answer" : error.message };
      };
      const read = ({ body, truncated }: Pick<RouteAnswer, "body" | "truncated">, parts = [body]): Facts => {
        if (truncated && !reader.readCut) throw new CallError("unreadable", "the service's answer was cut short", { layer: "inner" });
        return truncated ? reader.readCut!(parts, job.input, route.way) : reader.read(body, job.input, route.way);
      };
      const isUseless = (answer: Pick<RouteAnswer, "body" | "truncated">) => {
        try {
          read(answer);
          return false;
        } catch {
          return true;
        }
      };
      const ask = (time: "" | "once more") => {
        const sameCall = JSON.stringify([routeId, args, time]);
        started = performance.now();
        earlier = undefined;
        first = asked.get(sameCall);
        const call = first ?? this.#router.call({ service, routeId, paid: route.paid, timeoutMs: job.timeoutMs ?? route.way.timeoutMs ?? need.timeoutMs, args, isUseless, hasNext: left.some((r) => !r.way.spare), until: () => report.limit.until, spender: report.purse?.[ON_WEBSITES.includes(part) ? "sites" : "checks"], ...(need.id === "companies" && !job.missing && { keep: NOT_FOR_COMPANIES }) });
        asked.set(sameCall, call);
        return wait(service, call);
      };
      try {
        let answer = begun ?? await ask("");
        // A cut answer comes and goes, so the encyclopedia is asked once more. A paid answer is not paid for twice.
        const parts = [answer.body];
        const mayAgain = answer.truncated && need.spaced && !route.paid;
        if (mayAgain && job.cut === "later") throw new CutShort({ route, answer, ms: Math.round(performance.now() - started), shared: first !== undefined });
        if (mayAgain && !this.#pausedUntil(service) && !this.#pausedUntil(service, this.#pausedExtras) && performance.now() < report.limit.until) {
          done({ outcome: "unreadable", status: 200, attempts: answer.attempts, paid: answer.paid, note: "the answer was cut short, so it was asked once more" });
          await this.#turn(service);
          try {
            answer = await ask("once more");
            parts.push(answer.body);
          } catch (error) {
            if (!(error instanceof CallError)) throw error;
            done(failedWith(error, true)); // the part that arrived first is still there
          }
        }
        const { truncated } = answer;
        let facts: Facts;
        try {
          facts = read(answer, parts);
          if (route.way.spare && usualWaits && reader.usualWaits) facts = reader.usualWaits(facts);
        } catch (thrown) {
          // Whatever a strange answer does to a reader, it is this answer that failed and no more.
          const error = thrown instanceof CallError ? thrown : new CallError("unreadable", "the service's answer could not be read", { layer: "inner" });
          await answer.broke();
          throw Object.assign(error, { attempts: answer.attempts, paid: answer.paid });
        }
        const unread = reader.unread?.(facts);
        done({ outcome: unread ? "unreadable" : "ok", status: 200, attempts: answer.attempts, paid: answer.paid,
          note: unread ?? (truncated ? `the answer was cut short${parts.length > 1 ? " again" : ""}; only the part that arrived was used` : answer.warnings ? `${answer.warnings} ${answer.warnings === 1 ? "warning" : "warnings"} from the router` : "") });
        // A part is not kept: the next check may get the whole.
        if (job.cacheHours > 0 && !truncated && !reader.isPart?.(facts)) this.#cache.set(key, { facts, service, routeId }, job.cacheHours);
        return { facts, service, routeId, cached: false };
      } catch (error) {
        if (!(error instanceof CallError)) throw error;
        const nothing = error.kind === "not_found" && error.layer === "inner" && route.way.byTitle ? job.nothing : undefined;
        done({ ...failedWith(error), ...(nothing && { outcome: "ok", note: job.freeByTitle ? "no page under that title" : "a real nothing found" }) });
        if (nothing) {
          this.#cache.set(key, { facts: nothing, service, routeId }, job.cacheHours);
          return { facts: nothing, service, routeId, cached: false };
        }
        if (route.origin === "search" && !error.unsent && !error.noMorePaid && !error.down) this.#planner.failed(planned.keys);
        noMorePaid ||= error.noMorePaid || error.heldBack || error.down;
        // A service that was never asked does not hide what the one before it answered.
        const before = last;
        last = last && !last.unsent && error.unsent ? outlasting(last, error) : error;
        // That a spare names nothing is told with the reason why it was asked.
        if (route.way.spare && error.message === NAMES_NONE && (before || usualWaits)) {
          last = Object.assign(new CallError(error.kind, `${usualSaid(usualWaits)}, and the one asked in its place answered, but ${NAMES_NONE}`, { layer: error.layer }), { attempts: error.attempts, paid: error.paid });
        }
        switchedFrom = service;
      }
    }
    throw last ?? new CallError("bad_request", "no route could be used");
  }

  /** Until when a service that answered 429 is left alone. Undefined when it is not, or no longer. */
  #pausedUntil(service: string, paused = this.#paused): number | undefined {
    const until = paused.get(service);
    return until !== undefined && until > this.#now() ? until : undefined;
  }
  /** The first route whose service is not left alone. When all are, or nothing else is left, the first of all. */
  #next(routes: PlannedRoute[]): PlannedRoute {
    return routes.find((r) => !this.#pausedUntil(r.service)) ?? routes[0]!;
  }
  /** Waits so long that calls to one service start a little apart. */
  async #turn(service: string): Promise<void> {
    const now = performance.now();
    const at = Math.max(now, this.#turns.get(service) ?? 0);
    this.#turns.set(service, at + this.#spacingMs);
    if (at > now) await new Promise((resolve) => setTimeout(resolve, at - now));
  }
}

/** What was asked for a plan, and apart from it what was asked at another time. */
function besideOf({ plan, beside }: Planned): { asked: string[]; beside?: NonNullable<SearchRow["beside"]> } {
  if (!beside) return { asked: plan.words };
  const { words, searchedAt, reused, old, failed } = beside;
  return { asked: plan.words.slice(0, -words.length), beside: { asked: words, source: reused ? "kept" : "live", searchedAt, ...(old && { old: true as const }), ...(failed && { failed: true as const }) } };
}
/** Waits no longer than the check has time. The work goes on, and its result is kept for the next check. */
async function inTime<T>(work: Promise<T>, until: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(noTime()), Math.max(0, until - performance.now())); });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

const asKind = (kind?: string) => (kind === undefined ? "" : ` as ${kind.toLowerCase()}`);
const placeKey = (name: Name, place: string, kind?: string) => `${name.key} on ${place}${asKind(kind)}`;
const readBackKey = (name: Name, url: string, kind?: string) => `${name.key} at ${url}${asKind(kind)}`;
const kindKey = (name: Name, kind: string) => `${name.key}, asked as ${kind.toLowerCase()}`;
const comKey = (domain: string) => `the page at ${domain}`;
const ukKey = (name: Name) => `UK companies called ${name.key}`;
const leiKey = (name: Name) => `gleif ${name.key}`;
const registryKey = (domain: string) => `the registry on ${domain}`;
const sitesKey = (kind: string) => `sites:${kind.toLowerCase()}`;
const soFarKey = (kind: string, names: Name[]) => `${sitesKey(kind)} so far, for ${names.map((n) => n.key).join(",")}`;
/** Second tries and other services that a search for websites begun by the app may need beyond its first questions. */
const MORE_TRIES = 4;
/** The second time follows the first within seconds. */
const SO_FAR_HOURS = 0.25;

const downOf = (error: unknown) => error instanceof CallError && error.down && { down: true as const };
const waited = (error: unknown) => error instanceof CallError && error.kind === "busy";
const notRead = (error: unknown) => ({ state: "failed" as const, why: reason(error), ...(waited(error) && { waited: true as const }), ...downOf(error) });
function failed(error: unknown): Failed {
  return { state: "failed", why: reason(error), ...(error instanceof CallError && (error.noMorePaid || error.kind === "busy") && { notRun: true }), ...(waited(error) && { waited: true }), ...(error instanceof CallError && error.noMorePaid && error.kind !== "paused" && !error.onlyThis && { resting: true, startsAgain: error.startsAgain }), ...downOf(error) };
}

/** Only our own fixed sentences reach the visitor. */
function reason(error: unknown): string {
  return error instanceof CallError ? (error.down ? ROUTER_DOWN : error.message) : "something went wrong on our side";
}
