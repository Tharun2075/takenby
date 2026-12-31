import { z } from "zod";
import type { CheckId } from "./facts.ts";
import { costsMoney, type Inputs, matchInputs, missingFact, type Need, type NeedId, needOf, searchKey, type Way } from "./needs.ts";
import { isOnPlace } from "./places.ts";
import { type Attempt, CallError } from "./reliability.ts";
import type { RouterClient } from "./router.ts";

const PLAN_MS = 10 * 60_000;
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
const isReading = (method: string, path: string) => !pathWords(path).some((word) => WRITE_WORDS.includes(word))
  && (method === "GET" || (method === "POST" && /\/(?:search|scrape|query|lookup|autocomplete)$/.test(path)));

type Route = SearchFacts["routes"][number];
/** How a found route can answer the need, or why it cannot. */
function fit(need: Need, route: Route, place: string | undefined): { way: Way; inputs: Inputs } | string {
  const { auth, schema, method, path, host } = route;
  if (!CALLABLE.includes(auth)) return "this route of theirs needs an account; others of the same service may not";
  if (!schema || !method || !path) return "its description could not be read";
  if (!isReading(method, path)) return "it may change something, and we only read";
  if (need.about && !need.about.words.test(path)) return `its address is not about ${need.about.what}`;
  const address = URL.parse(`https://${host}`);
  if (address?.username || address?.password) return "its address holds a login";
  let misfit = "";
  const belongs = place !== undefined && !!address && isOnPlace(address.hostname, place);
  for (const way of need.ways) {
    // Of several reasons the one about a service of the place itself says most.
    const no = (why: string) => { misfit = way.own && belongs ? why : misfit || why; };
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

/** Keeps the best fitting route of each service, in the router's order, and says why others were dropped. */
export function choose(need: Need, facts: SearchFacts, place?: string): Pick<Plan, "routes" | "skipped"> {
  const chosen = new Map<string, PlannedRoute>();
  const skipped: Plan["skipped"] = facts.closed.map((s) => ({ routeId: s, why: "none of its routes answers without an account" }));
  // A route that describes its answer says more about what it is for than one that does not.
  const described = (r: Route) => (r.schema?.fields ? 0 : 1);
  for (const route of [...facts.routes].sort((a, b) => described(a) - described(b))) {
    const { routeId, service, auth } = route;
    if (chosen.has(service) && CALLABLE.includes(auth)) { skipped.push({ routeId, why: "a better match from this service was chosen" }); continue; }
    const fits = fit(need, route, place);
    if (typeof fits === "string") { skipped.push({ routeId, why: fits }); continue; }
    const own = facts.routes.filter((r) => r.service === service);
    const inputs = Object.values(fits.inputs).map((p) => p.slice(p.indexOf(":") + 1)).join(", ");
    chosen.set(service, {
      service, routeId, ...(route.host && { host: route.host }), ...fits, way: need.known.some((k) => k.routeId === routeId) ? { ...fits.way, trusted: true } : fits.way, paid: auth === "instant" || costsMoney(service), origin: "search", why: "",
      detail: `route ${own.indexOf(route) + 1} of ${own.length} from ${service}; ${fits.way.name}; access is ${auth}; takes ${inputs}`,
    });
  }
  // A service of the place itself comes first. Otherwise the router's ranking decides, not ours.
  const ranked = facts.services.flatMap((s) => chosen.get(s) ?? []);
  const routes = [...ranked.filter((r) => r.way.own), ...ranked.filter((r) => !r.way.own)];
  routes.forEach((route, i) => {
    const rank = `the router ranked it ${facts.services.indexOf(route.service) + 1} of ${facts.services.length} for this goal`;
    route.why = route.way.own
      ? `it belongs to ${place} itself, and ${rank}`
      : `${rank}, and it is the ${i === 0 ? "first" : "next"} one that we may call and that takes our question`;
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

/** What a new search gave while an earlier plan was there. `plan` is null when it failed or offers nothing that fits. */
export interface Anew { plan: Plan | null; ms: number; offered: number; failed: boolean }

export class Planner {
  readonly #router: RouterClient;
  readonly #now: () => number;
  readonly #searches = new Map<string, { result: Promise<Searched>; until: number; last?: Searched }>();
  /** Searches made while a plan is still there, at most one for each question. */
  readonly #anew = new Map<string, Promise<Anew>>();

  constructor(router: RouterClient, now: () => number = Date.now) {
    this.#router = router;
    this.#now = now;
  }

  /** Never fails: the last resort is the written-down route. `place` is the website that is asked about. */
  async plan(id: NeedId, place?: string): Promise<{ plan: Plan; reused: boolean }> {
    const need = needOf(id, place);
    const [{ searched, reused }, shared] = await Promise.all([this.#searchOnce(need, searchKey(id, place)), need.shared && this.#searchOnce(need.shared, id)]);
    const plan = this.#planFrom(need, shared ? together(searched, shared.searched, shared.reused) : searched, place);
    const kept = this.#searches.get(searchKey(id, place));
    if (plan.pinnedBecause && !reused && kept) kept.until = this.#now() + FAILED_MS;
    return { plan, reused };
  }

  /** The same for a fact that a check could not get: a new goal, and never a written-down route. */
  async planMissing(id: CheckId): Promise<{ plan: Plan; reused: boolean }> {
    const need = missingFact(id);
    const { searched, reused } = await this.#searchOnce(need, `missing ${id}`);
    return { plan: this.#planFrom(need, searched, undefined), reused };
  }

  /** From the last 10 minutes, or from a search that is under way, or from a new one. */
  async #searchOnce(need: Need, key: string): Promise<{ searched: Searched; reused: boolean }> {
    // One search at a time for one question, also when the plan has just run out.
    const anew = this.#anew.get(key);
    if (anew && !((this.#searches.get(key)?.until ?? 0) > this.#now())) await anew;
    let kept = this.#searches.get(key);
    const reused = kept !== undefined && kept.until > this.#now();
    if (!kept || !reused) {
      // Each website has a search of its own, so old ones must not pile up.
      for (const [old, { until }] of this.#searches) if (until <= this.#now()) this.#searches.delete(old);
      kept = { result: this.#search(need), until: this.#now() + PLAN_MS };
      this.#searches.set(key, kept);
    }
    const searched = await kept.result;
    kept.last = searched;
    if (!searched.facts && !reused) kept.until = this.#now() + FAILED_MS;
    return { searched, reused };
  }

  /** The time by which searches are kept. */
  clock(): number {
    return this.#now();
  }

  /** The plan that is there now, or null when a search has to be waited for. Asks nobody. */
  look(id: NeedId, place?: string): Plan | null {
    const kept = this.#searches.get(searchKey(id, place));
    return kept?.last?.facts && kept.until > this.#now() ? this.#planFrom(needOf(id, place), kept.last, place) : null;
  }

  /** Searches again although a plan is there. Who comes while that runs gets the same answer. Only one that fits takes the place of the plan. */
  anew(id: NeedId, place?: string): { joined: boolean; result: Promise<Anew> } {
    const key = searchKey(id, place);
    const running = this.#anew.get(key);
    if (running) return { joined: true, result: running };
    const need = needOf(id, place);
    const at = this.#now();
    const result = this.#search(need).then((searched): Anew => {
      this.#anew.delete(key);
      const plan = searched.facts ? this.#planFrom(need, searched, place) : null;
      const fits = plan !== null && !plan.pinnedBecause;
      if (fits) this.#searches.set(key, { result: Promise.resolve(searched), until: at + PLAN_MS, last: searched });
      return { plan: fits ? plan : null, ms: searched.ms, offered: searched.facts?.routes.length ?? 0, failed: !searched.facts };
    });
    this.#anew.set(key, result);
    return { joined: false, result };
  }

  #planFrom(need: Need, { facts, problem, ...rest }: Searched, place: string | undefined): Plan {
    const { routes, skipped } = facts ? choose(need, facts, place) : { routes: [], skipped: [] };
    const known = need.known.filter((k) => !routes.some((r) => r.routeId === k.routeId)).map((k): PlannedRoute =>
      ({ ...k, way: { ...k.way, trusted: true }, origin: "pinned", why: "it is written down in our code as the last resort", detail: k.way.name }));
    const pinnedBecause = problem || (routes.length === 0 ? "search found no route that fits" : "");
    return {
      need: need.id, words: [...need.words, ...(need.shared?.words ?? [])], services: facts?.services ?? [], routes: [...routes, ...known], skipped, ...rest, ...(pinnedBecause && { pinnedBecause }),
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
