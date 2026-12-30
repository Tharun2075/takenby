import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { NEED_IDS, NEEDS, type NeedId } from "../src/needs.ts";
import { choose, Planner, searchScript } from "../src/planner.ts";
import { RouterClient } from "../src/router.ts";

const recorded = JSON.parse(readFileSync(new URL("fixtures/plans.json", import.meta.url), "utf8")) as Record<NeedId, { result: any }>;

function setup(reply: (need: NeedId, n: number) => unknown) {
  let searches = 0;
  let now = 0;
  const router = new RouterClient({
    policy: { sleep: async () => {} },
    tools: {
      run: async (tool, code) => {
        assert.equal(tool, "search");
        const need = NEED_IDS.find((id) => code === searchScript(NEEDS[id]));
        return reply(need!, ++searches);
      },
    },
  });
  return { planner: new Planner(router, () => now), searches: () => searches, pass: (ms: number) => { now += ms; } };
}

test("S1 the recorded searches lead to a route for every need, none pinned", async () => {
  const { planner } = setup((need) => recorded[need]);
  for (const id of NEED_IDS) {
    const { plan } = await planner.plan(id);
    assert.equal(plan.pinnedBecause, undefined, id);
    assert.deepEqual(plan.routes.map((r) => r.routeId).sort(), NEEDS[id].readers.map((r) => r.pinned).sort(), id);
    assert.ok(plan.routes.every((r) => r.origin === "search"));
    const ranks = plan.routes.map((r) => plan.services.indexOf(r.service));
    assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b), `${id}: the router's ranking decides the order`);
  }
  const paid = (await planner.plan("web")).plan.routes.map((r) => r.paid);
  assert.deepEqual(paid, [true, true]);
});

test("S7 every need is asked as a goal and names no service", () => {
  const services = new Set(NEED_IDS.flatMap((id) => [...recorded[id].result.services, ...NEEDS[id].readers.map((r) => r.service)]) as string[]);
  for (const id of NEED_IDS) {
    const text = [...NEEDS[id].words, NEEDS[id].routeWords].join(" ").toLowerCase();
    for (const service of services) assert.ok(!text.includes(service.toLowerCase()), `${id} names ${service}`);
  }
});

test("S1 the script asks for services, then routes, then schemas, and follows references", async () => {
  const asked: string[] = [];
  const produck = {
    search: async (words: string, o: { provider?: string }) => {
      asked.push(o.provider ? `routes of ${o.provider}` : words);
      return o.provider
        ? { candidates: [{ routeId: `${o.provider}:a`, auth_status: "public" }, { routeId: `${o.provider}:b`, auth_status: "connect_required" }] }
        : { providers: [{ id: words === NEEDS.code.words[0] ? "other" : "exa" }] }; // only the second wording finds it
    },
    getRoute: async (id: string) => {
      asked.push(`schema of ${id}`);
      return { schema: {
        parameters: [{ in: "query", name: "q", required: true }],
        requestBody: { content: { "application/json": { schema: { $ref: "#/x" } } } },
        responses: { 200: { content: { "text/html": {} } } },
        references: { "#/x": { required: ["query"], properties: { query: {}, numResults: {} } } },
      } };
    },
  };
  const run = new Function("produck", `return (${searchScript(NEEDS.code)})()`) as (p: object) => Promise<any>;
  const facts = await run(produck);
  assert.deepEqual(asked, [...NEEDS.code.words, "routes of exa", "schema of exa:a"]);
  assert.deepEqual(facts.services, ["other", "exa"]);
  assert.deepEqual(facts.routes[0].schema, { accepts: ["query:q", "body:query", "body:numResults"], requires: ["query:q", "body:query"], gives: ["text/html"] });
});

const route = (over: object) =>
  ({ routeId: "vercel:x", service: "vercel", auth: "public", schema: { accepts: ["body:domains"], requires: [] as string[], gives: [] as string[] }, ...over });

test("S3 of two routes that take the same input, the one with the content we read is used", () => {
  const wikipedia = (routeId: string, gives: string) => route({ routeId, service: "wikipedia", schema: { accepts: ["path:title"], requires: ["path:title"], gives: [gives] } });
  const got = choose(NEEDS.meanings, { services: ["wikipedia"], routes: [wikipedia("summary", "application/json"), wikipedia("html", "text/html; charset=utf-8")] });
  assert.deepEqual(got.routes.map((r) => r.routeId), ["html"]);
  assert.match(got.skipped[0]!.why, /does not answer with text\/html/);
});

test("S2 routes that need an account are dropped", () => {
  const got = choose(NEEDS.domains, { services: [], routes: [route({ auth: "connect_required" }), route({ auth: "managed" })] });
  assert.equal(got.routes.length, 0);
  assert.equal(got.skipped.length, 2);
});

test("S3 routes whose parameters do not fit are dropped, with why", () => {
  const got = choose(NEEDS.domains, { services: ["stranger", "vercel"], routes: [
    route({ routeId: "a", schema: { accepts: ["path:domain"], requires: ["path:domain"], gives: [] } }),
    route({ routeId: "b", schema: { accepts: ["body:domains", "query:teamId"], requires: ["query:teamId"], gives: [] } }),
    route({ routeId: "d" }),
    route({ routeId: "e" }),
  ] });
  assert.deepEqual(got.routes.map((r) => r.routeId), ["d"]);
  assert.match(got.skipped[0]!.why, /no reader/);
  assert.match(got.skipped[1]!.why, /does not accept body:domains/);
  assert.match(got.skipped[2]!.why, /also requires query:teamId/);
});

test("S4 S6 one search serves simultaneous checks and lasts 10 minutes", async () => {
  const s = setup((need) => recorded[need]);
  await Promise.all([s.planner.plan("legal"), s.planner.plan("legal")]);
  s.pass(9.9 * 60_000);
  assert.equal((await s.planner.plan("legal")).reused, true);
  assert.equal(s.searches(), 1);
  s.pass(0.2 * 60_000);
  assert.equal((await s.planner.plan("legal")).reused, false);
  assert.equal(s.searches(), 2);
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
