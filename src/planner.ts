import { z } from "zod";
import { NEEDS, type Need, type NeedId, type ServiceReader } from "./needs.ts";
import { type Attempt, CallError } from "./reliability.ts";
import type { RouterClient } from "./router.ts";

const PLAN_MS = 10 * 60_000;
/** A written-down plan is kept briefly, so search is tried again soon. */
const PINNED_MS = 30_000;
const SEARCH_TIMEOUT_MS = 8000;
const CALLABLE = ["public", "instant", "ready"];

const schemaFacts = z.object({
  /** "path:title", "query:page[size]", "body:query" */
  accepts: z.array(z.string()),
  requires: z.array(z.string()),
  /** Content types of a good answer. */
  gives: z.array(z.string()).default([]),
});
const searchFacts = z.object({
  services: z.array(z.string()),
  routes: z.array(z.object({
    routeId: z.string(),
    service: z.string(),
    auth: z.string(),
    /** Read with getRoute; absent when it was not worth reading or failed. */
    schema: schemaFacts.nullish(),
  })),
});
type SearchFacts = z.infer<typeof searchFacts>;

export interface PlannedRoute {
  service: string;
  routeId: string;
  paid: boolean;
  origin: "search" | "pinned";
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
  /** In the order they should be tried: the router's. */
  routes: PlannedRoute[];
  skipped: { routeId: string; why: string }[];
  /** Why the written-down route was used, if it was. */
  pinnedBecause?: string;
  searchedAt: string;
  attempts: Attempt[];
  ms: number;
}

/**
 * Runs inside the router's search tool: services for the need, the routes of those
 * we can read, and the parameters of each route we may call. It is sent as
 * text, so it may use nothing from this file.
 */
async function gather(produck: any, words: string[], routeWords: string, readable: string[], callable: string[]) {
  const found = await Promise.all(words.map((w) => produck.search(w, { limit: 5 })));
  // Two rankings become one: a service stands where it stood best.
  const best = new Map<string, number>();
  for (const f of found) f.providers.forEach((p: any, i: number) => best.set(p.id, Math.min(i, best.get(p.id) ?? i)));
  const services = [...best].sort((a, b) => a[1] - b[1]).map(([id]) => id);
  const names = (prefix: string, list: string[]) => list.map((name) => prefix + ":" + name);
  const read = async (routeId: string) => {
    const { schema } = await produck.getRoute(routeId);
    const parameters = schema.parameters ?? [];
    const follow = (s: any): any => (s && s.$ref ? follow((schema.references ?? {})[s.$ref]) : s);
    const content = Object.values(follow(schema.requestBody)?.content ?? {}) as any[];
    const body = follow(content[0]?.schema) ?? {};
    const parts = [body, ...(body.allOf ?? []).map(follow)];
    return {
      accepts: [
        ...parameters.map((p: any) => p.in + ":" + p.name),
        ...names("body", parts.flatMap((p: any) => Object.keys(p.properties ?? {}))),
      ],
      requires: [
        ...parameters.filter((p: any) => p.required).map((p: any) => p.in + ":" + p.name),
        ...names("body", parts.flatMap((p: any) => p.required ?? [])),
      ],
      gives: Object.keys(follow((schema.responses ?? {})["200"])?.content ?? {}),
    };
  };
  const perService = await Promise.all(services.filter((s) => readable.includes(s)).map(async (service) => {
    const { candidates } = await produck.search(routeWords, { provider: service, limit: 5 });
    return Promise.all(candidates.map(async (c: any) => {
      const schema = callable.includes(c.auth_status) ? await read(c.routeId).catch(() => null) : null;
      return { routeId: c.routeId, service, auth: c.auth_status, schema };
    }));
  }));
  return { services, routes: perService.flat() };
}

/** Our `any`-typed script, as the JavaScript text the search tool runs. */
export function searchScript(need: Need): string {
  const args = [need.words, need.routeWords, need.readers.map((r) => r.service), CALLABLE];
  return `async () => (${gather.toString()})(produck, ${args.map((a) => JSON.stringify(a)).join(", ")})`;
}

function filled(reader: ServiceReader): string[] {
  const { path = [], query = [], body = [] } = reader.fills;
  return [...path.map((n) => `path:${n}`), ...query.map((n) => `query:${n}`), ...body.map((n) => `body:${n}`)];
}

/** Keeps the best fitting route of each service we can read, and says why others were dropped. */
export function choose(need: Need, facts: SearchFacts): Pick<Plan, "routes" | "skipped"> {
  const chosen = new Map<string, PlannedRoute>();
  const skipped: Plan["skipped"] = facts.services
    .filter((s) => !need.readers.some((r) => r.service === s))
    .map((s) => ({ routeId: s, why: "we have no reader for this service" }));
  for (const { routeId, service, auth, schema } of facts.routes) {
    const reader = need.readers.find((r) => r.service === service);
    if (!reader) continue;
    const skip = (why: string) => skipped.push({ routeId, why });
    if (!CALLABLE.includes(auth)) skip("needs an account we have not connected");
    else if (chosen.has(service)) skip("a better match from this service was chosen");
    else if (!schema) skip("its description could not be read");
    else {
      const ours = filled(reader);
      const missing = ours.filter((p) => !schema.accepts.includes(p));
      const unmet = schema.requires.filter((p) => !ours.includes(p));
      const { gives } = reader;
      if (gives && !schema.gives.some((type) => type.startsWith(gives))) skip(`does not answer with ${gives}`);
      else if (missing.length) skip(`does not accept ${missing.join(", ")}`);
      else if (unmet.length) skip(`also requires ${unmet.join(", ")}`);
      else {
        const own = facts.routes.filter((r) => r.service === service);
        const inputs = ours.map((p) => p.slice(p.indexOf(":") + 1)).join(", ");
        const detail = `route ${own.findIndex((r) => r.routeId === routeId) + 1} of ${own.length} from ${service}; access is ${auth}; takes ${inputs}`;
        chosen.set(service, { service, routeId, paid: auth === "instant", origin: "search", why: "", detail });
      }
    }
  }
  // The router's ranking decides the order, not ours.
  const routes = facts.services.flatMap((s) => chosen.get(s) ?? []);
  routes.forEach((route, i) => {
    const rank = `the router ranked it ${facts.services.indexOf(route.service) + 1} of ${facts.services.length} for this goal`;
    route.why = `${rank}, and it is the ${i === 0 ? "first" : "next"} one that we may call and can read`;
  });
  return { routes, skipped };
}

export class Planner {
  readonly #router: RouterClient;
  readonly #now: () => number;
  readonly #plans = new Map<NeedId, { plan: Promise<Plan>; until: number }>();

  constructor(router: RouterClient, now: () => number = Date.now) {
    this.#router = router;
    this.#now = now;
  }

  /** Never fails: the last resort is the written-down route. */
  async plan(id: NeedId): Promise<{ plan: Plan; reused: boolean }> {
    const kept = this.#plans.get(id);
    if (kept && kept.until > this.#now()) return { plan: await kept.plan, reused: true };
    const entry = { plan: this.#make(NEEDS[id]), until: this.#now() + PLAN_MS };
    this.#plans.set(id, entry);
    const plan = await entry.plan;
    if (plan.pinnedBecause) entry.until = this.#now() + PINNED_MS;
    return { plan, reused: false };
  }

  async #make(need: Need): Promise<Plan> {
    const started = performance.now();
    const base = {
      need: need.id, words: need.words, services: [] as string[], skipped: [] as Plan["skipped"], searchedAt: new Date(this.#now()).toISOString(),
    };
    const took = () => Math.round(performance.now() - started);
    const pinned = need.readers.map((r): PlannedRoute =>
      ({ service: r.service, routeId: r.pinned, paid: r.paid, origin: "pinned", why: "it is written down in our code as the last resort", detail: "" }));
    try {
      const { value, attempts } = await this.#router.search(searchScript(need), SEARCH_TIMEOUT_MS);
      const facts = searchFacts.safeParse(value);
      if (!facts.success) {
        return { ...base, routes: pinned, attempts, ms: took(), pinnedBecause: "the search answer could not be read" };
      }
      const { routes, skipped } = choose(need, facts.data);
      const plan = { ...base, services: facts.data.services, skipped, attempts, ms: took() };
      return routes.length > 0 ? { ...plan, routes } : { ...plan, routes: pinned, pinnedBecause: "search found no route that fits" };
    } catch (error) {
      const why = error instanceof CallError ? error.message : "unexpected fault";
      const attempts = error instanceof CallError ? error.attempts : [];
      return { ...base, routes: pinned, attempts, ms: took(), pinnedBecause: `search failed: ${why}` };
    }
  }
}
