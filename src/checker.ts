import type { AnswerCache } from "./cache.ts";
import {
  type Answer, type CallRow, CHECK_IDS, type CheckEvent, type CheckId, type CheckResult, type DomainFact, type FactsOf,
  type Failed, type MeaningsFacts, type MeaningsFollowUp, type Part, type PlaceFact, type PlaceResult, type RanRow, type ReadBack, type ReadBackFacts, type RepoFacts, type RepoFollowUp, type VariantsFollowUp,
} from "./facts.ts";
import type { Name } from "./names.ts";
import { NEED_IDS, NEEDS, type NeedId } from "./needs.ts";
import type { Planner } from "./planner.ts";
import {
  ENDINGS, companyenrich, exaCode, exaPlace, exaWeb, firecrawl, github, gleif, type PlaceInput, type ReadBackInput, type Reader,
  tavilyCode, tavilyPlace, tavilyWeb, vercel, wikipedia, type MeaningsInput, wikipediaMeanings,
} from "./readers.ts";
import { CallError } from "./reliability.ts";
import type { RouterClient } from "./router.ts";

interface Job<Input, Facts> {
  need: NeedId;
  /** What it is for, when that is not simply the need. */
  part?: Part;
  /** The website, for the places the visitor chose. */
  place?: string;
  cacheKey: string;
  cacheHours: number;
  input: Input;
  readers: Record<string, Reader<Input, Facts>>;
  /** What an inner 404 means. Left out where a 404 cannot mean "nothing found". */
  nothing?: Facts;
}
interface Outcome<Facts> { facts: Facts; service: string; routeId: string; cached: boolean }
type Report = (event: CheckEvent) => void;

export class Checker {
  readonly #router: RouterClient;
  readonly #planner: Planner;
  readonly #cache: AnswerCache;
  readonly #now: () => number;
  readonly #placesCount: boolean;
  /** Calls under way, so two visitors with one name share them. */
  readonly #underWay = new Map<string, Promise<Outcome<unknown>>>();

  /** `placesCount: false` turns off the rule in place-rule.ts. */
  constructor(parts: { router: RouterClient; planner: Planner; cache: AnswerCache; now?: () => number; placesCount?: boolean }) {
    this.#placesCount = parts.placesCount ?? true;
    this.#router = parts.router;
    this.#planner = parts.planner;
    this.#cache = parts.cache;
    this.#now = parts.now ?? Date.now;
  }

  /** Runs the six checks and the chosen places side by side, and the follow-ups as soon as they can start. */
  async check(name: Name, listen: Report = () => {}, chosen: string[] = []): Promise<Answer> {
    const ran: RanRow[] = [];
    const followUps: Answer["followUps"] = { meanings: null, repo: null, variants: null };
    const report: Report = (event) => {
      if (event.type === "ran") ran.push(event.row);
      listen(event);
    };
    const jobs = this.#jobs(name);
    const noLabel = name.slug ? undefined : "the name has no Latin letters or digits to search with";

    const run = async <Id extends CheckId>(id: Id, skip?: string): Promise<CheckResult<Id>> => {
      const started = performance.now();
      const took = () => Math.round(performance.now() - started);
      const service = NEEDS[id].readers[0]!.service;
      let result: CheckResult<Id>;
      try {
        if (skip) throw new CallError("bad_request", skip);
        const { facts, service: answeredBy, cached } = await this.#run(jobs[id], report);
        result = { id, service: answeredBy, cached, ms: took(), state: "answered", facts };
      } catch (error) {
        result = { id, service, ms: took(), cached: false, ...failed(error) };
      }
      report({ type: "check", result: result as CheckResult });
      return result;
    };

    const lookedAt = Promise.all(chosen.map((place) => this.#place(name, place, report)));
    const [domains, legal, encyclopedia, companies, code, web] = await Promise.all([
      run("domains", noLabel).then(async (result) => {
        const com = result.state === "answered" ? result.facts.domains.find((d) => d.domain.endsWith(".com")) : undefined;
        if (com?.state === "held") {
          followUps.variants = await this.#variants(name, report);
          report({ type: "variants", result: followUps.variants });
        }
        return result;
      }),
      run("legal"),
      run("encyclopedia").then(async (result) => {
        const entry = result.state === "answered" ? result.facts.entry : null;
        if (entry) {
          followUps.meanings = await this.#meanings({ name, plain: entry.title, listed: entry.kind === "common" }, report);
          report({ type: "meanings", result: followUps.meanings });
        }
        return result;
      }),
      run("companies", noLabel),
      run("code").then(async (result) => {
        const top = result.state === "answered" ? result.facts.repos[0] : undefined;
        if (top) {
          followUps.repo = await this.#repo(top.path, report);
          report({ type: "repo", result: followUps.repo });
        }
        return result;
      }),
      run("web"),
    ]);
    const places = await lookedAt;
    const checks = { domains, legal, encyclopedia, companies, code, web };
    return { name: name.display, ...(places.length > 0 && { places }), checks, followUps, ran };
  }

  /** The most paid calls a check needs when every service answers at the first try, and whether all its answers are saved. */
  cost(name: Name, chosen: string[] = []): { paid: number; saved: boolean } {
    const isSaved = (need: NeedId, key: string) => this.#cache.get(`${need}:${key}`) !== undefined;
    const toAsk: NeedId[] = CHECK_IDS.filter((id) => !((id === "companies" || id === "domains") && !name.slug) && !isSaved(id, name.key));
    for (const place of chosen) {
      const found = this.#cache.get<{ facts: PlaceFact }>(`places:${placeKey(name, place)}`)?.facts;
      if (!found) toAsk.push("places");
      // A page that is found may be read again, which is one more call.
      if (this.#placesCount && (!found || (found.exact && found.page && !isSaved("readback", readBackKey(name, found.page.url))))) toAsk.push("readback");
    }
    return { paid: toAsk.filter((need) => NEEDS[need].readers[0]!.paid).length, saved: toAsk.length === 0 };
  }

  /** Finds the routes before the first visitor comes. Reaches no service. */
  async warm(): Promise<void> {
    await Promise.all(NEED_IDS.map((id) => this.#planner.plan(id)));
  }

  #jobs(name: Name): { [Id in CheckId]: Job<any, FactsOf[Id]> } {
    const base = (need: CheckId, cacheHours: number) => ({ need, cacheKey: name.key, cacheHours, input: name });
    return {
      domains: {
        ...base("domains", 24),
        input: ENDINGS.map((ending) => `${name.slug}.${ending}`),
        readers: { vercel: { ask: vercel.ask, read: (body, input) => ({ domains: vercel.read(body, input) }) } },
      },
      legal: { ...base("legal", 24), readers: { gleif }, nothing: { entities: [], total: 0, read: 0 } },
      encyclopedia: { ...base("encyclopedia", 24), readers: { wikipedia }, nothing: { entry: null } },
      companies: { ...base("companies", 24), readers: { companyenrich }, nothing: { companies: [], nearNames: 0 } },
      code: { ...base("code", 24), readers: { exa: exaCode, tavily: tavilyCode } },
      web: { ...base("web", 24), readers: { exa: exaWeb, tavily: tavilyWeb } },
    };
  }

  async #place(name: Name, place: string, report: Report): Promise<PlaceResult> {
    const started = performance.now();
    const took = () => Math.round(performance.now() - started);
    const job: Job<PlaceInput, PlaceFact> = {
      need: "places", place, cacheKey: placeKey(name, place), cacheHours: 24, input: { name, place }, readers: { exa: exaPlace, tavily: tavilyPlace },
    };
    let result: PlaceResult;
    try {
      const { facts, service, cached } = await this.#run(job, report);
      const readBack = this.#placesCount && facts.exact && facts.page ? await this.#readBack({ name, place, url: facts.page.url }, report) : null;
      result = { place, service, ms: took(), cached, state: "answered", ...facts, readBack };
    } catch (error) {
      result = { place, service: NEEDS.places.readers.at(-1)!.service, ms: took(), cached: false, ...failed(error) };
    }
    report({ type: "place", result });
    return result;
  }

  /** Has the found page read again, because only a page that works may move the verdict. */
  async #readBack(input: ReadBackInput, report: Report): Promise<ReadBack> {
    const job: Job<ReadBackInput, ReadBackFacts> = {
      need: "readback", place: input.place, cacheKey: readBackKey(input.name, input.url), cacheHours: 24, input, readers: { firecrawl },
    };
    try {
      return { state: "answered", ...(await this.#run(job, report)).facts };
    } catch (error) {
      return failed(error);
    }
  }

  /** The page that lists what the name means: the plain page itself, or a second one that may not exist. */
  async #meanings(input: MeaningsInput, report: Report): Promise<MeaningsFollowUp> {
    const job: Job<MeaningsInput, MeaningsFacts> = {
      need: "meanings", cacheKey: input.name.key, cacheHours: 24, input, readers: { wikipedia: wikipediaMeanings },
      ...(!input.listed && { nothing: { page: null, shown: [], more: 0 } }),
    };
    try {
      return { state: "answered", ...(await this.#run(job, report)).facts };
    } catch (error) {
      return { state: "failed", why: reason(error) };
    }
  }

  async #repo(path: string, report: Report): Promise<RepoFollowUp> {
    const job: Job<{ path: string; now: number }, RepoFacts> = {
      need: "repo", cacheKey: path.toLowerCase(), cacheHours: 24, input: { path, now: this.#now() }, readers: { github },
    };
    try {
      return { state: "answered", ...(await this.#run(job, report)).facts };
    } catch (error) {
      const gone = error instanceof CallError && error.kind === "not_found";
      return { state: "failed", path, why: gone ? "the repository is gone or private" : "details not available right now" };
    }
  }

  async #variants(name: Name, report: Report): Promise<VariantsFollowUp> {
    const tried = [`get${name.slug}`, `try${name.slug}`, `${name.slug}hq`, `${name.slug}app`].map((label) => `${label}.com`);
    const job: Job<string[], DomainFact[]> = {
      need: "domains", part: "variants", cacheKey: `variants of ${name.key}`, cacheHours: 24, input: tried, readers: { vercel },
    };
    try {
      const { facts } = await this.#run(job, report);
      const free = facts.filter((d) => d.state === "free").sort((a, b) => a.price! - b.price!).slice(0, 3);
      return { state: "answered", tried, free };
    } catch (error) {
      return { state: "failed", why: reason(error) };
    }
  }

  /** From the cache, from a call already under way, or from a new call. */
  async #run<Input, Facts>(job: Job<Input, Facts>, report: Report): Promise<Outcome<Facts>> {
    const key = `${job.need}:${job.cacheKey}`;
    const shared = this.#underWay.get(key) as Promise<Outcome<Facts>> | undefined;
    if (shared) {
      const started = performance.now();
      const row = (rest: Pick<CallRow, "service" | "routeId" | "outcome" | "status">) => report({ type: "ran", row: {
        step: "call", part: job.part ?? job.need, place: job.place, source: "shared", ms: Math.round(performance.now() - started), attempts: [], paid: 0,
        note: "another check of this name was already asking", ...rest,
      } });
      try {
        const done = await shared;
        row({ service: done.service, routeId: done.routeId, outcome: "ok", status: null });
        return done;
      } catch (error) {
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
        step: "call", part, place, source: "saved", service, routeId, outcome: "ok", status: null, ms: 0, attempts: [], paid: 0, note: "saved from an earlier check, at most a day old",
      } });
      return { facts, service, routeId, cached: true };
    }

    const { plan, reused } = await this.#planner.plan(job.need);
    report({ type: "ran", row: {
      step: "search", part, place, source: reused ? "kept" : "live", searchedAt: plan.searchedAt, asked: plan.words, servicesFound: plan.services,
      picked: plan.routes.map(({ service, routeId, why, detail }) => ({ service, routeId, why, detail })), passedOver: plan.skipped,
      pinnedBecause: plan.pinnedBecause ?? null, ms: reused ? 0 : plan.ms, attempts: reused ? [] : plan.attempts,
    } });

    let last: unknown;
    let switchedFrom: string | undefined;
    for (const route of plan.routes) {
      const reader = job.readers[route.service];
      if (!reader) continue;
      // Our own limit stops every paid service alike.
      if (route.paid && last instanceof CallError && last.kind === "budget") continue;
      const started = performance.now();
      const { service, routeId } = route;
      const row = {
        step: "call", part, place, source: "live", service, routeId, ...(switchedFrom && { switchedFrom }), ...(this.#router.isFaulted(service) && { caused: true as const }),
      } as const;
      const done = (rest: Pick<CallRow, "outcome" | "status" | "attempts" | "paid" | "note">) =>
        report({ type: "ran", row: { ...row, ms: Math.round(performance.now() - started), ...rest } });
      try {
        const answer = await this.#router.call({
          service, routeId, paid: route.paid, timeoutMs: NEEDS[job.need].timeoutMs, args: reader.ask(job.input),
        });
        let facts: Facts;
        try {
          if (answer.truncated) throw new CallError("unreadable", "the service's answer was cut short", { layer: "inner" });
          facts = reader.read(answer.body, job.input);
        } catch (error) {
          if (error instanceof CallError) Object.assign(error, { attempts: answer.attempts, paid: answer.paid });
          throw error;
        }
        done({ outcome: "ok", status: 200, attempts: answer.attempts, paid: answer.paid, note: answer.warnings ? `${answer.warnings} warnings from the router` : "" });
        this.#cache.set(key, { facts, service, routeId }, job.cacheHours);
        return { facts, service, routeId, cached: false };
      } catch (error) {
        if (!(error instanceof CallError)) throw error;
        const nothing = error.kind === "not_found" && error.layer === "inner" ? job.nothing : undefined;
        done({ outcome: nothing ? "ok" : error.kind, status: error.status ?? null, attempts: error.attempts, paid: error.paid, note: nothing ? "a real nothing found" : error.message });
        if (nothing) {
          this.#cache.set(key, { facts: nothing, service, routeId }, job.cacheHours);
          return { facts: nothing, service, routeId, cached: false };
        }
        last = error;
        switchedFrom = service;
      }
    }
    throw last ?? new CallError("bad_request", "no route could be used");
  }
}

const placeKey = (name: Name, place: string) => `${name.key} on ${place}`;
const readBackKey = (name: Name, url: string) => `${name.key} at ${url}`;

function failed(error: unknown): Failed {
  return { state: "failed", why: reason(error), ...(error instanceof CallError && error.kind === "budget" && { resting: true }) };
}

/** Only our own fixed sentences reach the visitor. */
function reason(error: unknown): string {
  return error instanceof CallError ? error.message : "something went wrong on our side";
}
