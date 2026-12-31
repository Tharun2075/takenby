import assert from "node:assert/strict";
import { test } from "node:test";
import { CODE_PLACE, NEED_IDS, needOf, type NeedId, searchKey } from "../src/needs.ts";
import { PLACE_EXAMPLES } from "./example-places.ts";
import { choose, Planner, type SearchFacts, searchScript } from "../src/planner.ts";
import { RouterClient } from "../src/router.ts";
import { plans as recorded, recordedSearch } from "./helpers.ts";

function setup(reply: (script: string) => unknown) {
  let searches = 0;
  let now = 0;
  const router = new RouterClient({
    policy: { sleep: async () => {} },
    tools: {
      run: async (tool, script) => {
        assert.equal(tool, "search");
        searches++;
        return reply(script);
      },
    },
  });
  return { planner: new Planner(router, () => now), searches: () => searches, pass: (ms: number) => { now += ms; } };
}
/** Every question: the needs, and one place of each kind. */
const QUESTIONS: [NeedId, string | undefined][] = [
  ...NEED_IDS.filter((id) => id !== "places").map((id): [NeedId, string | undefined] => [id, id === "code" ? CODE_PLACE : undefined]),
  ...PLACE_EXAMPLES.map((place): [NeedId, string] => ["places", place]),
];

test("S1 the recorded searches lead to a found route for every question, in the router's order", async () => {
  const { planner } = setup(recordedSearch);
  for (const [id, place] of QUESTIONS) {
    const { plan } = await planner.plan(id, place);
    const label = `${id} ${place ?? ""}`;
    assert.equal(plan.pinnedBecause, undefined, label);
    const found = plan.routes.filter((r) => r.origin === "search");
    assert.ok(found.length > 0, label);
    assert.deepEqual(plan.routes.slice(0, found.length), found, `${label}: written-down routes come last`);
    const ranks = found.filter((r) => !r.way.own).map((r) => plan.services.indexOf(r.service));
    assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b), `${label}: the router's ranking decides the order`);
  }
});

test("S1 a service of the place itself is used where the search returned one we may ask", async () => {
  const { planner } = setup(recordedSearch);
  const own: Record<string, string> = {};
  for (const place of PLACE_EXAMPLES) {
    const [first] = (await planner.plan("places", place)).plan.routes;
    if (first!.way.own) own[place] = first!.routeId;
  }
  assert.deepEqual(own, {
    "github.com": "github:get:/search/repositories",
    "wikipedia.org": "wikipedia:get:/page/summary/{title}",
    "replicate.com": "replicate:get:/search",
  });
});

test("S7 every need is asked as a goal and names no service", () => {
  const services = new Set(Object.values(recorded).flatMap((r) => (r as { result: SearchFacts }).result.services));
  for (const [id, place] of QUESTIONS) {
    const need = needOf(id, place);
    // A website's own address, typed or found, is the only name in a goal, and it does not come from our code.
    const own = id === "places" ? `${place!.split(".").at(-2)}: ` : "";
    const [first = "", ...others] = need.words;
    assert.ok(first.startsWith(own));
    const text = [first.slice(own.length), ...others, ...need.routeWords, ...(need.shared?.words ?? [])].join(" ").toLowerCase();
    for (const service of services) assert.ok(!text.includes(service.toLowerCase()), `${id} names ${service}`);
  }
});

/** The router's search tool as our script sees it. */
async function runScript(needId: NeedId, produck: object, services: object[]): Promise<SearchFacts> {
  const run = new Function("produck", "services", `return (${searchScript(needOf(needId))})()`) as (p: object, s: object[]) => Promise<SearchFacts>;
  return run(produck, services);
}

test("S1 the script asks for services, then routes, then descriptions, and follows references", async () => {
  const asked: string[] = [];
  const { words, routeWords } = needOf("web");
  const facts = await runScript("web", {
    search: async (text: string, o: { provider?: string }) => {
      asked.push(o.provider ? `routes of ${o.provider}` : text);
      return o.provider
        ? { candidates: [{ routeId: `${o.provider}:a`, auth_status: "public" }, { routeId: `${o.provider}:b`, auth_status: "connect_required" }] }
        : { providers: [{ id: text === words[0] ? "locked" : "seeker" }] }; // only the second wording finds it
    },
    getRoute: async (id: string) => {
      asked.push(`description of ${id}`);
      return { method: "GET", path: "/find", urlTemplate: "https://api.seeker.example/v1/find", schema: {
        parameters: [{ in: "query", name: "q", required: true }],
        requestBody: { content: { "application/json": { schema: { $ref: "#/x" } } } },
        responses: { 200: { content: { "application/json": { schema: { $ref: "#/list" } } } } },
        references: {
          "#/x": { required: ["query"], properties: { query: {}, numResults: {} } },
          "#/list": { properties: { results: { type: "array", items: { $ref: "#/thing" } } } },
          "#/thing": { properties: { title: {}, url: {}, parent: { $ref: "#/thing" } } },
        },
      } };
    },
  }, [{ id: "locked", route_auth_counts: { public: 0, instant: 0, managed: 3 } }, { id: "seeker", route_auth_counts: { public: 2, instant: 0 } }]);
  assert.deepEqual(asked, [...words, ...routeWords.map(() => "routes of seeker"), "description of seeker:a"]);
  assert.deepEqual([facts.services, facts.closed], [["locked", "seeker"], ["locked"]]);
  assert.deepEqual(facts.routes[0], {
    routeId: "seeker:a", service: "seeker", auth: "public", method: "GET", path: "/find", host: "api.seeker.example",
    schema: { accepts: ["query:q", "body:query", "body:numResults"], requires: ["query:q", "body:query"], gives: ["application/json"], fields: ["title", "url"] },
  });
});

const JSON_ANSWER = ["application/json"];
const route = (over: object, schema: object = {}): SearchFacts["routes"][number] => ({
  routeId: "vercel:x", service: "vercel", auth: "public", method: "GET", path: "/x", host: "api.vercel.example",
  schema: { accepts: ["body:domains"], requires: [], gives: JSON_ANSWER, fields: ["available", "price"], ...schema }, ...over,
});
const found = (services: string[], routes: SearchFacts["routes"], closed: string[] = []): SearchFacts => ({ services, closed, routes });

test("S3 of two routes that take the same input, the one with the content we read is used", () => {
  const page = (routeId: string, gives: string) => route({ routeId, service: "lexicon" }, { accepts: ["path:title"], requires: ["path:title"], gives: [gives], fields: null });
  const got = choose(needOf("meanings"), found(["lexicon"], [page("summary", "application/json"), page("html", "text/html; charset=utf-8")]));
  assert.deepEqual(got.routes.map((r) => r.routeId), ["html"]);
  assert.match(got.skipped[0]!.why, /does not answer with text\/html/);
});

test("S2 routes that need an account are dropped, and a service with no open route is named", () => {
  const got = choose(needOf("domains"), found(["locked", "vercel"], [route({ auth: "connect_required" }), route({ auth: "managed" })], ["locked"]));
  assert.equal(got.routes.length, 0);
  assert.deepEqual(got.skipped.map((s) => s.why), ["none of its routes answers without an account", ...Array(2).fill("this route of theirs needs an account; others of the same service may not")]);
});

test("S3 routes that do not fit are dropped, with why; nothing says that we have no reader", () => {
  const got = choose(needOf("domains"), found(["a", "vercel"], [
    route({ routeId: "a", service: "a" }, { accepts: ["path:domain"], requires: ["path:domain"] }),
    route({ routeId: "b" }, { accepts: ["body:domains", "query:teamId"], requires: ["query:teamId"] }),
    route({ routeId: "c" }, { fields: ["price"] }),
    route({ routeId: "d" }),
    route({ routeId: "e" }),
  ]));
  assert.deepEqual(got.routes.map((r) => r.routeId), ["d"]);
  assert.deepEqual(got.skipped.map((s) => s.why), [
    "does not take domains", "also requires query:teamId", "its answer has no available", "a better match from this service was chosen",
  ]);
});

test("S3 a route that does not describe its answer is used only when no described one fits", () => {
  const got = choose(needOf("domains"), found(["vercel"], [route({ routeId: "vague" }, { fields: null }), route({ routeId: "described" })]));
  assert.deepEqual(got.routes.map((r) => r.routeId), ["described"]);
  assert.deepEqual(choose(needOf("domains"), found(["vercel"], [route({ routeId: "vague" }, { fields: null })])).routes.map((r) => r.routeId), ["vague"]);
});

test("S4 S6 one search serves simultaneous checks, and lasts 10 minutes; each place has its own", async () => {
  const s = setup(recordedSearch);
  await Promise.all([s.planner.plan("legal"), s.planner.plan("legal")]);
  s.pass(9.9 * 60_000);
  assert.equal((await s.planner.plan("legal")).reused, true);
  assert.equal(s.searches(), 1);
  s.pass(0.2 * 60_000);
  assert.deepEqual([(await s.planner.plan("legal")).old, s.searches()], [true, 2], "then the old one is used while a new one is made");

  const github = await s.planner.plan("places", "github.com");
  const gitlab = await s.planner.plan("places", "gitlab.com");
  assert.notEqual(searchKey("places", "github.com"), searchKey("places", "gitlab.com"));
  assert.deepEqual([github.reused, gitlab.reused, s.searches()], [false, false, 5], "each website has its own goal, made of its address, and all share one general search");
  assert.deepEqual([github.plan.routes[0]!.way.own, gitlab.plan.routes[0]!.way.own], [true, undefined]);
  assert.equal((await s.planner.plan("places", "github.com")).reused, true);
});

test("S5 a failing, unreadable or useless search gives the written-down route, marked, and is retried soon", async () => {
  for (const reply of [
    { result: null, error: { status: 500 } },
    { result: { odd: true }, error: null },
    { result: { services: [], routes: [] }, error: null },
  ]) {
    const s = setup(() => reply);
    const { plan } = await s.planner.plan("web");
    assert.ok(plan.pinnedBecause);
    assert.deepEqual(plan.routes.map((r) => [r.service, r.origin, r.paid]), [["exa", "pinned", true], ["tavily", "pinned", true]]);
    const before = s.searches();
    s.pass(31_000);
    await s.planner.plan("web");
    assert.ok(s.searches() > before);
  }
});
