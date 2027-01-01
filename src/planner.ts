import { z } from "zod";
import type { CheckId } from "./facts.ts";
import { costsMoney, type Inputs, matchInputs, missingFact, type Need, type NeedId, needOf, searchKey, type Way } from "./needs.ts";
import { isOnPlace } from "./places.ts";
import { type Attempt, CallError } from "./reliability.ts";
import type { RouterClient } from "./router.ts";

const PLAN_MS = 10 * 60_000;
/** An older plan is used at once up to this age, while a new search runs for the next visitor. */
const OLD_MS = 6 * 3_600_000;
const IN_BACKGROUND = 2;
const MOST_KEPT = 300;
/** A failed search is forgotten soon, so it is tried again. */
const FAILED_MS = 30_000;
const SEARCH_TIMEOUT_MS = 10_000;
const CALLABLE = ["public", "instant", "ready"];
const schemaFacts = z.object({
  /** "path:title", "query:page[size]", "body:query" */
  accepts: z.array(z.string()),
  requires: z.array(z.string()),
  /** Content types of a good answer. */
  gives: z.array(z.string()).default([]),
  /** Those fields we look for that are in the described answer. Null when it is not described. */
  fields: z.array(z.string()).nullable(),
});
const searchFacts = z.object({
  services: z.array(z.string()),
  /** Those of them that have no route we may call. */
  closed: z.array(z.string()).default([]),
  routes: z.array(z.object({
    routeId: z.string(),
    service: z.string(),
    auth: z.string(),
    /** These four are read with getRoute, only for routes we may call. */
    method: z.string().nullish(),
    path: z.string().nullish(),
    host: z.string().nullish(),
    schema: schemaFacts.nullish(),
  })),
});
export type SearchFacts = z.infer<typeof searchFacts>;

export interface PlannedRoute {
  service: string;
  routeId: string;
  /** Where the service answers. Not known for a written-down route. */
  host?: string;
  paid: boolean;
  origin: "search" | "pinned";
  way: Way;
  inputs: Inputs;
  /** Why this service, in plain words. */
  why: string;
  /** How its route was picked, for the small print. */
  detail: string;
}

export interface Plan {
  need: NeedId;
  words: string[];
  /** In the router's own order, the best match first. */
  services: string[];
  /** In the order they are tried. */
  routes: PlannedRoute[];
  skipped: { routeId: string; why: string }[];
  /** Why only written-down routes are used, if it is so. */
  pinnedBecause?: string;
  searchedAt: string;
  attempts: Attempt[];
  ms: number;
}

/**
 * Runs inside the router's search tool: services for the need, their routes, and the
 * parameters and described answer of each route we may call. It is sent as text, so it
 * may use nothing from this file. `all` is the router's own list of services: it tells which
 * have no route that is open to everyone, and asking about those would only cost time. We
 * have connected no account, so no other route could be open to us.
 */
async function gather(produck: any, all: any[], words: string[], routeWords: string[], callable: string[], wanted: string[]) {
  const found = await Promise.all(words.map((w) => produck.search(w, { limit: 5 })));
  // Two rankings become one: a service stands where it stood best.
  const best = new Map<string, number>();
  for (const f of found) f.providers.forEach((p: any, i: number) => best.set(p.id, Math.min(i, best.get(p.id) ?? i)));
  const services = [...best].sort((a, b) => a[1] - b[1]).map(([id]) => id);
  const names = (prefix: string, list: string[]) => list.map((name) => prefix + ":" + name);
  const read = async (routeId: string) => {
    const { schema, method, path, urlTemplate } = await produck.getRoute(routeId);
    const parameters = schema.parameters ?? [];
    const follow = (s: any): any => (s && s.$ref ? follow((schema.references ?? {})[s.$ref]) : s);
    const content = Object.values(follow(schema.requestBody)?.content ?? {}) as any[];
    const body = follow(content[0]?.schema) ?? {};
    const parts = [body, ...(body.allOf ?? []).map(follow)];
    const answer = follow((schema.responses ?? {})["200"])?.content ?? {};
    const fields = new Set<string>();
    let looked = 0;
    const walk = (given: any, depth: number): void => {
      const s = follow(given);
      if (!s || typeof s !== "object" || depth > 6 || ++looked > 3000) return;
      for (const [name, value] of Object.entries(s.properties ?? {})) {
        fields.add(name);
        walk(value, depth + 1);
      }
      [s.items, ...(s.allOf ?? []), ...(s.anyOf ?? []), ...(s.oneOf ?? [])].forEach((part) => walk(part, depth + 1));
    };
    Object.values(answer).forEach((c: any) => walk(c?.schema, 0));
    return {
      // As it is written, a login and a port included. We read it on our side.
      method, path, host: /^https?:\/\/([^/?#]+)/.exec(urlTemplate ?? "")?.[1] ?? "",
      schema: {
        accepts: [
          ...parameters.map((p: any) => p.in + ":" + p.name),
          ...names("body", parts.flatMap((p: any) => Object.keys(p.properties ?? {}))),
        ],
        requires: [
          ...parameters.filter((p: any) => p.required).map((p: any) => p.in + ":" + p.name),
          ...names("body", parts.flatMap((p: any) => p.required ?? [])),
        ],
        gives: Object.keys(answer),
        fields: fields.size > 0 ? wanted.filter((f) => fields.has(f)) : null,
      },
    };
  };
  const closed = services.filter((id) => {
    const count = all.find((s) => s.id === id)?.route_auth_counts;
    return count && count.public + count.instant === 0;
  });
  const perService = await Promise.all(services.filter((s) => !closed.includes(s)).map(async (service) => {
    const lists = await Promise.all(routeWords.map((w) => produck.search(w, { provider: service, limit: 5 })));
    const candidates = new Map<string, any>(lists.flatMap((l) => l.candidates).map((c: any) => [c.routeId, c]));
    return Promise.all([...candidates.values()].map(async (c) => {
      const more = callable.includes(c.auth_status) ? await read(c.routeId).catch(() => ({})) : {};
      return { routeId: c.routeId, service, auth: c.auth_status, ...more };
    }));
  }));
  return { services, closed, routes: perService.flat() };
}

/** Our `any`-typed script, as the JavaScript text the search tool runs. */
export function searchScript(need: Need): string {
  const wanted = [...new Set(need.ways.flatMap((w) => w.fields.flat()))];
  const args = [need.words, need.routeWords, CALLABLE, wanted];
  return `async () => (${gather.toString()})(produck, services, ${args.map((a) => JSON.stringify(a)).join(", ")})`;
}

/** The words of a path: "/createCompany" holds "create", and "/created_after" does not. */
const pathWords = (path: string) => path.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z]+/);
const WRITE_WORDS = ["delete", "remove", "create", "update", "send"];
/** We only read. A GET may still change something, and a POST is used only where its address says that it is a question. */
const isReading = (method: string, path: string, also?: RegExp) => !pathWords(path).some((word) => WRITE_WORDS.includes(word))
  && (method === "GET" || (method === "POST" && /\/(?:search|scrape|query|lookup|autocomplete)$/.test(path)) || (method === "POST" && also?.test(path) === true));

type Route = SearchFacts["routes"][number];
/** How a found route can answer the need, or why it cannot. */
function fit(need: Need, route: Route, place: string | undefined): { way: Way; inputs: Inputs } | string {
  const { auth, schema, method, path, host } = route;
  if (!CALLABLE.includes(auth)) return "this route of theirs needs an account; others of the same service may not";
  if (!schema || !method || !path) return "its description could not be read";
  if (!isReading(method, path, need.alsoReads)) return "it may change something, and we only read";
  const address = URL.parse(`https://${host}`);
  if (address?.username || address?.password) return "its address holds a login";
  let misfit = "";
  const belongs = place !== undefined && !!address && isOnPlace(address.hostname, place);
  for (const way of need.ways) {
    // Of several reasons the one about a service of the place itself says most.
    const no = (why: string) => { misfit = way.own && belongs ? why : misfit || why; };
    if (way.spare ? !need.known.some((k) => k.routeId === route.routeId) : need.about && !need.about.words.test(path)) { no(`its address is not about ${need.about?.what}`); continue; }
    if (way.own && !belongs) { no(`does not belong to ${place ?? "the website"}`); continue; }
    const match = matchInputs(way, schema);
    if ("misfit" in match) { no(match.misfit); continue; }
    if (!schema.gives.some((type) => type.startsWith(way.gives))) { no(`does not answer with ${way.gives}`); continue; }
    const described = schema.fields;
    const absent = described && way.fields.find((group) => !group.some((f) => described.includes(f)));
    if (absent) { no(`its answer has no ${absent[0]}`); continue; }
    return { way, inputs: match.inputs };
  }
  return misfit;
}

/** Why a service was picked. `own` is the website that it belongs to. */
export function rankSaid({ rank, of, first, own, spare }: { rank: number; of: number; first: boolean; own: string | undefined; spare: boolean }): string {
  const said = `the router ranked it ${rank} of ${of} for this goal`;
  return own !== undefined ? `it belongs to ${own} itself, and ${said}`
    : spare ? `${said}; we keep it as a spare, for when the one before it fails`
    : `${said}, and it is the ${first ? "first" : "next"} one that we may call and that takes our question`;
}

/** Why nothing found was chosen. */
export const NONE_FITS = "search found no route that fits";
export const ASKED_BY_CODE = "the check of code projects asks this route already";
/** Keeps the best fitting route of each service, in the router's order, and says why others were dropped. */
export function choose(need: Need, facts: SearchFacts, place?: string): Pick<Plan, "routes" | "skipped"> {
  const chosen = new Map<string, PlannedRoute>();
  const withRoutes = new Set(facts.routes.map((r) => r.service));
  const without = facts.services.filter((s) => !facts.closed.includes(s) && !withRoutes.has(s));
  // Every other service has its reason, or is chosen, by its routes below.
  const skipped: Plan["skipped"] = [
    ...facts.closed.map((s) => ({ routeId: s, why: "none of its routes answers without an account" })),
    ...without.map((s) => ({ routeId: s, why: "the search inside this service returned no route for our question" })),
  ];
  // A route that describes its answer says more about what it is for than one that does not.
  const described = (r: Route) => (r.schema?.fields ? 0 : 1);
  const inOrder = [...facts.routes].sort((a, b) => described(a) - described(b));
  // Passed over, unless nothing else fits. One that does not fit has that reason, as before.
  const isAsked = ({ routeId }: Route) => need.askedBefore?.includes(routeId) === true;
  const passes = inOrder.some((r) => !isAsked(r) && typeof fit(need, r, place) !== "string");
  for (const route of inOrder) {
    const { routeId, service, auth } = route;
    if (chosen.has(service) && CALLABLE.includes(auth)) { skipped.push({ routeId, why: "a better match from this service was chosen" }); continue; }
    const fits = fit(need, route, place);
    if (typeof fits === "string") { skipped.push({ routeId, why: fits }); continue; }
    if (passes && isAsked(route)) { skipped.push({ routeId, why: ASKED_BY_CODE }); continue; }
    const own = facts.routes.filter((r) => r.service === service);
    const inputs = Object.values(fits.inputs).map((p) => p.slice(p.indexOf(":") + 1)).join(", ");
    chosen.set(service, {
      service, routeId, ...(route.host && { host: route.host }), ...fits, way: need.known.some((k) => k.routeId === routeId) ? { ...fits.way, trusted: true } : fits.way, paid: auth === "instant" || costsMoney(service), origin: "search", why: "",
      detail: `route ${own.indexOf(route) + 1} of ${own.length} from ${service}; ${fits.way.name}; access is ${auth}; takes ${inputs}`,
    });
  }
  // A service of the place itself comes first. Otherwise the router's ranking decides, not ours.
  const ranked = facts.services.flatMap((s) => chosen.get(s) ?? []);
  const routes = [...ranked.filter((r) => r.way.own), ...ranked.filter((r) => !r.way.own && !r.way.spare), ...ranked.filter((r) => r.way.spare)];
  routes.forEach((route, i) => {
    route.why = rankSaid({ rank: facts.services.indexOf(route.service) + 1, of: facts.services.length, first: i === 0, own: route.way.own ? place : undefined, spare: route.way.spare === true });
  });
  return { routes, skipped };
}

interface Searched { facts: SearchFacts | null; problem: string; attempts: Attempt[]; ms: number; searchedAt: string }

/** Two answers as one: a service stands where it stood best, as within one search. The first answer tells the time and the tries, and tries of the second that failed in this run stand there too. */
function together({ ...first }: Searched, second: Searched, reused: boolean): Searched {
  if (!reused && second.attempts.some((a) => a.outcome !== "ok")) first.attempts = first.facts ? [...first.attempts, ...second.attempts] : [...second.attempts, ...first.attempts];
  if (!first.facts || !second.facts) return { ...first, facts: first.facts ?? second.facts, problem: first.facts || second.facts ? "" : first.problem };
  const lists = [first.facts, second.facts];
  const best = (service: string) => Math.min(...lists.map((f) => f.services.indexOf(service)).filter((i) => i >= 0));
  const services = [...new Set(lists.flatMap((f) => f.services))].sort((a, b) => best(a) - best(b));
  const routes = new Map(lists.flatMap((f) => f.routes).map((r) => [r.routeId, r]));
  return { ...first, facts: { services, closed: [...new Set(lists.flatMap((f) => f.closed))], routes: [...routes.values()] } };
}

/** What a new search gave while an earlier plan was there. `planned` is null when it failed or offers nothing that fits. */
export interface Anew { planned: Planned | null; ms: number; offered: number; failed: boolean }
/** The last answer for one question, and the search for a newer one. */
interface Kept {
  last: Searched | null;
  /** When that search began, and until when nobody searches again. */
  at: number;
  until: number;
  /** One of its routes failed or was refused, or none fits: it is not used beyond `until`. */
  doubtful: boolean;
  /** How often one failed. A search clears only the doubt there was when it began. */
  failures: number;
  running: Promise<Searched> | null;
  /** It waits for its turn in the background. */
  queued: boolean;
  /** After a failure in the background, when the next one may begin. */
  notBefore: number;
}
interface Found { searched: Searched; reused: boolean; old: boolean }
/**
 * `reused`: not searched for this caller. `old`: older than 10 minutes. `keys` name the searches behind it, for `failed`.
 * `beside`: a plan of a website rests on a second search. When that was not made together with the first, it has its own time.
 */
export interface Planned { plan: Plan; reused: boolean; old: boolean; keys: string[]; beside?: { words: string[]; searchedAt: string; reused: boolean; old: boolean; failed: boolean } }
/** The plans of one request. What it was priced with is what it uses, also when a newer search ends meanwhile. */
export type Plans = Pick<Planner, "plan" | "planMissing"> & { /** When the request began, on the clock of the searches. */ began?: number };

export class Planner {
  readonly #router: RouterClient;
  readonly #now: () => number;
  readonly #searches = new Map<string, Kept>();
  readonly #queue: (() => Promise<void>)[] = [];
  #inBackground = 0;

  constructor(router: RouterClient, now: () => number = Date.now) {
    this.#router = router;
    this.#now = now;
  }

  forOne(): Plans {
    const seen = new Map<string, Promise<Planned>>();
    const once = (key: string, work: () => Promise<Planned>) => {
      const had = seen.get(key);
      if (had) return had.then((p) => ({ ...p, reused: true, ...(p.beside && { beside: { ...p.beside, reused: true } }) }));
      const first = work();
      seen.set(key, first);
      return first;
    };
    return { began: this.#now(), plan: (id, place) => once(searchKey(id, place), () => this.plan(id, place)), planMissing: (id) => once(`missing ${id}`, () => this.planMissing(id)) };
  }

  /** Never fails: the last resort is the written-down route. `place` is the website that is asked about. */
  async plan(id: NeedId, place?: string): Promise<Planned> {
    const need = needOf(id, place);
    const own = searchKey(id, place);
    const keys = need.shared ? [own, id] : [own];
    // When one of two must be waited for, the other is searched beside it, so that "searched in this run" is true of both.
    const mayBeOld = keys.every((key) => this.#isUsable(key));
    const [first, shared] = await Promise.all([this.#searchOnce(need, own, mayBeOld, place), need.shared && this.#searchOnce(need.shared, id, mayBeOld)]);
    const { searched, reused } = first;
    const plan = this.#planFrom(need, shared ? together(searched, shared.searched, shared.reused) : searched, place);
    const second = (iso: string) => iso.slice(0, 19); // the page shows no more than that
    const apart = shared && (shared.reused !== reused || (reused && second(shared.searched.searchedAt) !== second(searched.searchedAt)));
    const kept = this.#searches.get(own);
    // An older answer that stayed in place of this one is not touched.
    if (plan.pinnedBecause && kept?.last === searched) {
      kept.doubtful = true;
      if (!reused) kept.until = this.#now() + FAILED_MS;
    }
    return { plan, reused, old: first.old, keys, ...(apart && { beside: { words: need.shared!.words, searchedAt: shared.searched.searchedAt, reused: shared.reused, old: shared.old, failed: !shared.searched.facts } }) };
  }

  /** The same for a fact that a check could not get: a new goal, and never a written-down route. */
  async planMissing(id: CheckId): Promise<Planned> {
    const need = missingFact(id);
    const key = `missing ${id}`;
    const { searched, reused, old } = await this.#searchOnce(need, key, true);
    return { plan: this.#planFrom(need, searched, undefined), reused, old, keys: [key] };
  }

  /**
   * A search for this check alone: always a new one, and never kept for another. What the check has asked by itself is known only later, so
   * the plan is made from the answer then. Never fails.
   */
  async once(need: Need): Promise<(askedBefore: string[]) => Plan> {
    const searched = await this.#search(need);
    return (askedBefore) => this.#planFrom({ ...need, askedBefore }, searched, undefined);
  }

  /** A route of these searches failed or was refused, so they are made again after 10 minutes, before anybody uses them. */
  failed(keys: string[]): void {
    for (const key of keys) {
      const kept = this.#searches.get(key);
      if (!kept) continue;
      kept.doubtful = true;
      kept.failures++;
    }
  }

  #isUsable(key: string): boolean {
    const kept = this.#searches.get(key);
    return kept?.last != null && (kept.until > this.#now() || this.#isGoodOld(kept));
  }
  #isGoodOld(kept: Kept): boolean {
    return kept.last?.facts != null && !kept.doubtful && kept.at + OLD_MS > this.#now();
  }

  /** From the last 10 minutes; or an older one, and then a newer one is looked for in the background; or a search that is waited for. */
  async #searchOnce(need: Need, key: string, mayBeOld: boolean, place?: string): Promise<Found> {
    const now = this.#now();
    const kept = this.#searches.get(key) ?? this.#remember(key);
    // The one used last stands last, and goes last when there are too many.
    this.#searches.delete(key);
    this.#searches.set(key, kept);
    if (kept.last && kept.until > now) return { searched: kept.last, reused: true, old: kept.at + PLAN_MS <= now };
    if (mayBeOld && kept.last && this.#isGoodOld(kept)) {
      if (!kept.running && !kept.queued && now >= kept.notBefore) this.#later(kept, need, place);
      return { searched: kept.last, reused: true, old: true };
    }
    const reused = kept.running !== null;
    return { searched: await (kept.running ?? this.#renew(kept, need, place)), reused, old: false };
  }

  /** Each website has a search of its own, so old ones must not pile up. */
  #remember(key: string): Kept {
    for (const [old, kept] of this.#searches) {
      if (!kept.running && !kept.queued && (this.#searches.size >= MOST_KEPT || (kept.until <= this.#now() && !this.#isGoodOld(kept)))) this.#searches.delete(old);
    }
    const kept: Kept = { last: null, at: 0, until: 0, doubtful: false, failures: 0, running: null, queued: false, notBefore: 0 };
    this.#searches.set(key, kept);
    return kept;
  }

  /** Searches, and keeps what came. An answer that may still be used is not given up for a failure. */
  #renew(kept: Kept, need: Need, place: string | undefined): Promise<Searched> {
    const at = this.#now();
    const { failures } = kept;
    const fits = (s: Searched | null) => s?.facts != null && choose(need, s.facts, place).routes.length > 0;
    const running = this.#search(need).then((searched) => {
      kept.running = null;
      const now = this.#now();
      const stays = kept.last?.facts != null && (kept.until > now || this.#isGoodOld(kept));
      if (stays && (!searched.facts || (fits(kept.last) && !fits(searched)))) kept.notBefore = now + PLAN_MS;
      else Object.assign(kept, { last: searched, at, until: searched.facts ? at + PLAN_MS : now + FAILED_MS, doubtful: kept.failures !== failures });
      return searched;
    });
    kept.running = running;
    return running;
  }

  /** The same for the next visitor, a few at a time: more at once would slow down the searches somebody waits for. */
  #later(kept: Kept, need: Need, place: string | undefined): void {
    kept.queued = true;
    this.#queue.push(async () => {
      kept.queued = false;
      // Somebody may have searched it meanwhile.
      if (!kept.running && kept.until <= this.#now()) await this.#renew(kept, need, place);
    });
    if (this.#inBackground < IN_BACKGROUND) void this.#work();
  }
  async #work(): Promise<void> {
    this.#inBackground++;
    for (let next = this.#queue.shift(); next; next = this.#queue.shift()) await next();
    this.#inBackground--;
  }

  /** The plan that would be used now, or null when a search has to be waited for. Asks nobody. */
  look(id: NeedId, place?: string): Planned | null {
    const key = searchKey(id, place);
    const kept = this.#searches.get(key);
    if (!kept?.last?.facts || !this.#isUsable(key)) return null;
    return { plan: this.#planFrom(needOf(id, place), kept.last, place), reused: true, old: kept.at + PLAN_MS <= this.#now(), keys: [key] };
  }

  /** Searches again although a plan is there. When such a search is under way already, its answer is used. */
  anew(id: NeedId, place?: string): { joined: boolean; result: Promise<Anew> } {
    const need = needOf(id, place);
    const key = searchKey(id, place);
    const kept = this.#searches.get(key) ?? this.#remember(key);
    const joined = kept.running !== null;
    const result = (kept.running ?? this.#renew(kept, need, place)).then((searched): Anew => {
      const plan = searched.facts ? this.#planFrom(need, searched, place) : null;
      const planned = plan && !plan.pinnedBecause ? { plan, reused: joined, old: false, keys: [key] } : null;
      return { planned, ms: searched.ms, offered: searched.facts?.routes.length ?? 0, failed: !searched.facts };
    });
    return { joined, result };
  }

  #planFrom(need: Need, { facts, problem, ...rest }: Searched, place: string | undefined): Plan {
    const { routes, skipped } = facts ? choose(need, facts, place) : { routes: [], skipped: [] };
    const known = need.known.filter((k) => !routes.some((r) => r.routeId === k.routeId)).map((k): PlannedRoute =>
      ({ ...k, way: { ...k.way, trusted: true }, origin: "pinned", why: `it is written down in our code as ${k.way.spare ? "a spare, for when the one before it fails" : "the last resort"}`, detail: k.way.name }));
    const isSpare = (r: PlannedRoute) => r.way.spare === true;
    const pinnedBecause = problem || (routes.length === 0 ? NONE_FITS : routes.every(isSpare) ? `search found only our spare, ${routes[0]!.service}` : "");
    return {
      need: need.id, words: [...need.words, ...(need.shared?.words ?? [])], services: facts?.services ?? [], routes: [...routes, ...known].sort((a, b) => Number(isSpare(a)) - Number(isSpare(b))), skipped, ...rest, ...(pinnedBecause && { pinnedBecause }),
    };
  }

  /** Never rejects. */
  async #search(need: Need): Promise<Searched> {
    const started = performance.now();
    const searchedAt = new Date(this.#now()).toISOString();
    const done = (facts: SearchFacts | null, problem: string, attempts: Attempt[]): Searched =>
      ({ facts, problem, attempts, ms: Math.round(performance.now() - started), searchedAt });
    try {
      const { value, attempts } = await this.#router.search(searchScript(need), SEARCH_TIMEOUT_MS);
      const facts = searchFacts.safeParse(value);
      return facts.success ? done(facts.data, "", attempts) : done(null, "the search answer could not be read", attempts);
    } catch (error) {
      const known = error instanceof CallError ? error : null;
      return done(null, `search failed: ${known?.message ?? "unexpected fault"}`, known?.attempts ?? []);
    }
  }
}
