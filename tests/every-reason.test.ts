/** Every service that Produck's search offered is either picked, or the record holds a reason why not. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CHECK_IDS, type SearchRow } from "../src/facts.ts";
import { missingFact, NEED_IDS, needOf, type NeedId } from "../src/needs.ts";
import { passedBefore, passedSaid, servicesSaid } from "../src/page-lines.ts";
import { choose, type Plan, Planner, type SearchFacts } from "../src/planner.ts";
import { RouterClient } from "../src/router.ts";
import { plans } from "./helpers.ts";

const NONE = "the search inside this service returned no route for our question";
const CLOSED = "none of its routes answers without an account";
const UNREAD = "its description could not be read";
const LOGIN = "this route of theirs needs an account; others of the same service may not";
const serviceOf = (routeId: string) => routeId.split(":")[0]!;
/** As the page reads it: a route belongs to the service that its id begins with. */
const whysOf = (skipped: Plan["skipped"], service: string) => skipped.filter((s) => serviceOf(s.routeId) === service).map((s) => s.why);

function everyOneHasAReason({ services, routes, skipped }: Pick<Plan, "services" | "routes" | "skipped">, label: string): void {
  for (const service of services) {
    const whys = whysOf(skipped, service);
    assert.ok(whys.length > 0 || routes.some((r) => r.service === service), `${label}: ${service} ends without a reason`);
    assert.ok(whys.every((why) => why !== ""), `${label}: ${service} has an empty reason`);
  }
}
/** The new reason stands once for each service that was open and returned nothing, and for no other. */
function newReasonIsTrue(facts: SearchFacts, skipped: Plan["skipped"], label: string): void {
  const empty = facts.services.filter((s) => !facts.closed.includes(s) && !facts.routes.some((r) => r.service === s));
  assert.deepEqual(skipped.filter((s) => s.why === NONE).map((s) => s.routeId), empty, label);
}

const search = (over: Partial<SearchRow>): SearchRow =>
  ({ step: "search", part: "web", source: "live", searchedAt: "", asked: [], servicesFound: [], picked: [], passedOver: [], pinnedBecause: null, ms: 1, attempts: [], ...over });

test("ER1 in every recorded search each offered service is picked or has a reason", () => {
  let without = 0;
  for (const [key, { result }] of Object.entries(plans as Record<string, { result: SearchFacts }>)) {
    const [id, of] = key.split(" ") as [string, string | undefined];
    const place = id === "places" ? of : undefined;
    const need = id === "missing" ? missingFact(CHECK_IDS.find((c) => c === of)!) : needOf(NEED_IDS.find((n) => n === id)!, place);
    const { routes, skipped } = choose(need, result, place);
    everyOneHasAReason({ services: result.services, routes, skipped }, key);
    newReasonIsTrue(result, skipped, key);
    without += skipped.filter((s) => s.why === NONE).length;
  }
  assert.ok(without > 0, "one of the recorded searches holds such a service");
});

/** The same numbers in every run, so that a failure can be seen again. */
function dice(seed: number): (n: number) => number {
  return (n) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
}
const NAMES = ["exa", "tavily", "vercel", "github", "wikipedia", "firecrawl", "companyenrich", "gleif", "frankfurter", "hackernews", "spotify"];
/** Any answer the router's search may give: services without a route, closed ones, routes of every sort. */
function madeUp(roll: (n: number) => number): SearchFacts {
  const one = <T>(all: readonly T[]): T => all[roll(all.length)]!;
  const some = <T>(all: readonly T[], of = 2): T[] => all.filter(() => roll(of) === 0);
  const services = some(NAMES).sort(() => roll(3) - 1);
  const closed = some(services, 4);
  const routes = services.filter((s) => !closed.includes(s)).flatMap((service) => Array.from({ length: roll(4) }, (_, i): SearchFacts["routes"][number] => {
    const path = one(["/search", "/find", "/createThing", "/page/{title}", "/companies/search", "/repos/{owner}/{repo}", "/scrape"]);
    return {
      routeId: `${service}:get:${path}/${i}`, service, auth: one(["public", "instant", "ready", "managed", "connect_required"]),
      // One in five came without a description that could be read.
      ...(roll(5) > 0 && {
        method: one(["GET", "GET", "POST", "DELETE"]), path, host: one([`api.${service}.com`, `${service}.com`, `me:secret@${service}.com`, ""]),
        schema: {
          accepts: some(["query:q", "body:query", "path:title", "body:domains", "body:include_domains", "body:url", "path:owner", "path:repo", "query:filter[entity.legalName]", "body:contents", "body:category"]),
          requires: some(["query:q", "query:api_key"], 4), gives: one([["application/json"], ["text/html"], []]),
          fields: one([null, ["title", "url"], ["name", "domain"], ["available", "price"], ["extract"], ["statusCode"], []]),
        },
      }),
    };
  }));
  return { services, closed, routes };
}

test("ER2 for 3,000 made-up search answers too, also when two searches are put together, one fails, or only written-down routes are left", async () => {
  const roll = dice(12);
  const seen = { none: 0, unread: 0, pinned: 0, together: 0, oneFailed: 0, nothing: 0 };
  const questions: [NeedId, string | undefined][] = [...NEED_IDS.filter((id) => id !== "places").map((id): [NeedId, undefined] => [id, undefined]), ["places", "github.com"], ["places", "etsy.com"], ["places", "spotify.com"]];
  for (let run = 0; run < 3000; run++) {
    const [id, place] = questions[run % questions.length]!;
    const given: SearchFacts[] = [];
    let failed = 0;
    const router = new RouterClient({ policy: { sleep: async () => {} }, tools: { run: async () => {
      if (roll(8) === 0) { failed++; return { result: { odd: true }, error: null }; }
      given.push(madeUp(roll));
      return { result: given.at(-1), error: null };
    } } });
    const { plan } = await new Planner(router, () => 0).plan(id, place);
    const label = `run ${run}, ${id} ${place ?? ""}`;
    assert.deepEqual([...plan.services].sort(), [...new Set(given.flatMap((f) => f.services))].sort(), `${label}: all that was offered is in the plan`);
    everyOneHasAReason(plan, label);
    newReasonIsTrue({ services: plan.services, closed: given.flatMap((f) => f.closed), routes: given.flatMap((f) => f.routes) }, plan.skipped, label);
    // The page finds a reason for each of them too.
    const row = search({ servicesFound: plan.services, passedOver: plan.skipped, picked: plan.routes, pinnedBecause: plan.pinnedBecause ?? null });
    assert.doesNotMatch([...servicesSaid([row]), ...passedBefore(row)].join("\n"), /gives no reason|No reason is in the record/, label);
    if (plan.skipped.some((s) => s.why === NONE)) seen.none++;
    if (plan.skipped.some((s) => s.why === "its description could not be read")) seen.unread++;
    if (plan.pinnedBecause && plan.services.length > 0) seen.pinned++;
    if (given.length === 2) seen.together++;
    if (given.length === 1 && failed === 1) seen.oneFailed++;
    if (given.length === 0) seen.nothing++;
  }
  for (const [what, times] of Object.entries(seen)) assert.ok(times > 20, `${what}: ${times}`);
});

test("ER3 the page says it in a clause of its own, for one service and for several", () => {
  const none = (service: string) => ({ routeId: service, why: NONE });
  const picked = [{ service: "exa", routeId: "exa:post:/search", why: "", detail: "" }];
  const said = (...rows: Partial<SearchRow>[]) => servicesSaid(rows.map(search)).slice(1);
  assert.deepEqual(said({ servicesFound: ["a"], passedOver: [none("a")] }), ["1 more was not tried: the search inside it returned no route for our questions."]);
  assert.deepEqual(said({ servicesFound: ["a", "b"], passedOver: [none("a"), none("b")] }), ["2 more were not tried: the search inside them returned no route for our questions."]);
  assert.deepEqual(said({ servicesFound: ["a", "b", "c"], passedOver: [{ routeId: "a", why: CLOSED }, none("b"), { routeId: "c:get:/x", why: "does not take domains" }] }),
    ["1 more was not tried: it needs a login.", "1 more was not tried: the search inside it returned no route for our questions.", "1 more was not tried: it does not fit our questions."]);
  // Offered for two questions, and only one of them brought a route.
  for (const why of [LOGIN, "does not take domains"]) {
    const both = (...services: string[]) => said({ servicesFound: services, passedOver: services.map(none) }, { servicesFound: services, passedOver: services.map((s) => ({ routeId: `${s}:get:/x`, why })) });
    assert.deepEqual(both("a"), ["1 more was not tried: for some questions the search inside it returned no route, and what it returned for others needs a login or does not fit."]);
    assert.deepEqual(both("a", "b"), ["2 more were not tried: for some questions the search inside them returned no route, and what it returned for others needs a login or does not fit."]);
  }
  assert.deepEqual(passedSaid([none("a")]), ["The search inside it returned no route for our question: a"]);
  assert.deepEqual(passedSaid([none("a"), { routeId: "c", why: CLOSED }, none("b")]), ["The search inside each of them returned no route for our question: a and b", "Needs an account of its own, so we did not call it: c"]);
  assert.deepEqual(passedBefore({ servicesFound: ["a", "exa", "b"], picked, passedOver: [none("a"), none("b")] }), ["The search inside it returned no route for our question: a"], "only the one before the chosen one");
});

test("ER5 a description that could not be read has a clause of its own, for one and for several services and beside every other reason", () => {
  const MISFIT = "does not take domains";
  const said = (whys: string[], services: string[]) => servicesSaid([search({ servicesFound: services, passedOver: services.flatMap((s) => whys.map((why, i) => ({ routeId: why === NONE || why === CLOSED ? s : `${s}:get:/${i}`, why }))) })]).slice(1);
  const cases: [string[], string][] = [
    [[UNREAD], "the description of what we found of IT could not be read"],
    [[UNREAD, UNREAD], "the description of what we found of IT could not be read"],
    [[UNREAD, LOGIN], "what we found of IT needs a login or has a description that could not be read"],
    [[UNREAD, MISFIT], "what we found of IT does not fit our questions or has a description that could not be read"],
    [[MISFIT, UNREAD, LOGIN], "what we found of IT needs a login, does not fit our questions or has a description that could not be read"],
    [[NONE, UNREAD], "for some questions the search inside IT returned no route, and for others the description of what it returned could not be read"],
    [[NONE, UNREAD, MISFIT], "for some questions the search inside IT returned no route, and what it returned for others needs a login, does not fit or has a description that could not be read"],
    [[LOGIN, MISFIT], "what we found of IT needs a login or does not fit our questions"],
  ];
  for (const [whys, clause] of cases) {
    assert.deepEqual(said(whys, ["a"]), [`1 more was not tried: ${clause.replace("IT", "it")}.`]);
    assert.deepEqual(said(whys, ["a", "b"]), [`2 more were not tried: ${clause.replace("IT", "them")}.`]);
    if (!whys.includes(MISFIT)) assert.doesNotMatch(said(whys, ["a"])[0]!, /fit/);
  }
  // The reason is the one the planner writes.
  const facts: SearchFacts = { services: ["a"], closed: [], routes: [{ routeId: "a:get:/x", service: "a", auth: "public" }] };
  assert.deepEqual(choose(needOf("web"), facts).skipped, [{ routeId: "a:get:/x", why: UNREAD }]);
});

test("ER4 a record saved before this keeps its sentence", () => {
  const { lines } = JSON.parse(readFileSync(new URL("../runs/other-kind.json", import.meta.url), "utf8"));
  const { ran } = lines.at(-1).answer;
  assert.ok(servicesSaid(ran).includes("1 more was not tried: the record gives no reason."));
  assert.doesNotMatch(servicesSaid(ran).join("\n"), /returned no route/);
});
