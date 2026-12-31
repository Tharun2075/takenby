/** Found by somebody who read the code and did not build it. One test or more for each point. */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Answer } from "../src/facts.ts";
import { mentions, parseName, sameName } from "../src/names.ts";
import { type NeedId, needOf } from "../src/needs.ts";
import { choose, type SearchFacts, searchScript } from "../src/planner.ts";
import { loadedPage, meaningsPage } from "../src/readers.ts";
import { costOf, rank } from "../src/shortlist.ts";
import { judge, NO_MATCH } from "../src/verdict.ts";
import { noCodeSearch, pages, reply, repoBody, setup } from "./helpers.ts";

const MADE_UP = parseName("Zuvaqen");

type Route = SearchFacts["routes"][number];
const route = (over: object, schema: object = {}): Route => ({
  routeId: "seeker:get:/find", service: "seeker", auth: "public", method: "GET", path: "/find", host: "api.seeker.example",
  schema: { accepts: ["query:query", "query:limit"], requires: ["query:query"], gives: ["application/json"], fields: ["name", "domain", "url", "title"], ...schema }, ...over,
});
const chosen = (need: NeedId, one: Route, place?: string) => choose(needOf(need, place), { services: [one.service], closed: [], routes: [one] }, place);

test("X1 when the details of a project fail, the check is not complete, the reason is named, and the verdict is only a lower limit", async () => {
  // Nobody else holds this name, so the verdict hangs on the project alone.
  const run = async (details: unknown) => judge(await setup({ override: (s) => {
    if (s.route_id.startsWith("github:get:/repos/")) return details;
    if (s.body?.includeDomains || s.body?.include_domains) return reply(200, { results: [{ title: "zuvaqen/zuvaqen", url: "https://github.com/zuvaqen/zuvaqen" }] });
    return noCodeSearch(s);
  } }).checker.check(MADE_UP));
  const whole = await run(reply(200, repoBody({ full_name: "zuvaqen/zuvaqen", html_url: "https://github.com/zuvaqen/zuvaqen", stargazers_count: 90_000 })));
  assert.deepEqual([whole.advice, whole.rest], ["Avoid", "All 6 checks answered."]);
  assert.deepEqual(whole.reasons.filter((r) => r.level !== "note").map((r) => r.check), ["code"]);

  const partly = await run(reply(500, null));
  assert.equal(partly.restsOn, 5);
  assert.deepEqual(partly.missing, [{ check: "code", why: "a project was found; details not available right now, because the service had an error (500)" }]);
  assert.equal(partly.advice, "Look closer");
  assert.equal(partly.rest, "5 of 6 checks answered in full. Code projects could not be checked in full, so this may change.");
  assert.match(partly.cells.code.text, /details not available right now/);
  assert.match(rank([{ name: "a", verdict: partly }, { name: "b", verdict: partly }]).why, /^No winner yet: code projects could not be checked in full for any of them\.$/);
});

test("X2 a maintenance page with status 200 is no empty list: the check failed, and the next service is asked", async () => {
  const maintenance = "<!DOCTYPE html><html><head><title>Maintenance</title></head><body><h1>Back soon</h1></body></html>";
  const input = { name: MADE_UP, plain: "Zuvaqen", listed: false };
  const way = needOf("meanings").ways[0]!;
  for (const page of [maintenance, "Back soon", "<p>mw:PageProp and wikipedia.org are only words here</p>"]) {
    assert.throws(() => meaningsPage.read(page, input, way), /not a page of the encyclopedia/, page);
  }
  for (const real of Object.values(pages)) assert.doesNotThrow(() => meaningsPage.read(real, input, way));

  const { checker } = setup({ override: (s) => {
    if (s.route_id === "wikipedia:get:/page/html/{title}") return reply(200, maintenance);
    if (s.route_id.startsWith("wikipedia")) return reply(200, { type: "standard", title: "Zuvaqen", description: "River in Asia", extract: "The Zuvaqen is a river.", content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Zuvaqen" } } });
    return undefined;
  } });
  const verdict = judge(await checker.check(MADE_UP));
  assert.equal(verdict.restsOn, 5);
  assert.deepEqual(verdict.missing.map((m) => m.check), ["encyclopedia"]);
  assert.equal(verdict.label, null);
});

test("X3 saved answers are named only when there are saved answers", () => {
  assert.match(costOf([0, 0], 60, null, true).text, /saved from earlier checks/);
  const unsaved = costOf([0, 0], 60, null, false);
  assert.doesNotMatch(unsaved.text, /saved/);
  assert.equal(unsaved.text, "Comparing 2 names needs none of the lookups that we limit, unless a service fails or a check has to wait, and another service is asked instead.");
});

test("X4 the host of a route is the host that is called, and an address with a user part is refused", async () => {
  const hostOf = async (urlTemplate: string) => {
    const run = new Function("produck", "services", `return (${searchScript(needOf("places", "etsy.com"))})()`) as (p: object, s: object[]) => Promise<SearchFacts>;
    const facts = await run({
      search: async (_: string, o: { provider?: string }) => (o.provider ? { candidates: [{ routeId: "seeker:get:/search", auth_status: "public" }] } : { providers: [{ id: "seeker" }] }),
      getRoute: async () => ({ method: "GET", path: "/search", urlTemplate, schema: {
        parameters: [{ in: "query", name: "query", required: true }],
        responses: { 200: { content: { "application/json": { schema: { properties: { name: {}, url: {} } } } } } },
      } }),
    }, [{ id: "seeker", route_auth_counts: { public: 1, instant: 0 } }]);
    return choose(needOf("places", "etsy.com"), facts, "etsy.com");
  };
  assert.equal((await hostOf("https://api.etsy.com/search")).routes[0]?.way.own, true);
  assert.equal((await hostOf("https://API.etsy.com:443/search")).routes[0]?.way.own, true);
  for (const trick of ["https://etsy.com:x@evil.com/search", "https://etsy.com@evil.com/search"]) {
    const { routes, skipped } = await hostOf(trick);
    assert.deepEqual(routes, [], trick);
    assert.match(skipped[0]!.why, /address holds a login/, trick);
  }
  for (const other of ["https://evil.com/etsy.com", "https://evil.com?x=.etsy.com", "https://{shop}.evil.com/search", ""]) assert.deepEqual((await hostOf(other)).routes, [], other);
});

test("X5 a path with a word for changing something is refused, also with GET", () => {
  for (const path of ["/companies/delete", "/delete-company", "/v1/companies/{id}/remove", "/createCompany", "/companies:update", "/send"]) {
    const { routes, skipped } = chosen("companies", route({ path }));
    assert.deepEqual(routes, [], path);
    assert.match(skipped[0]!.why, /may change something/, path);
  }
  for (const path of ["/companies/search", "/companies/updates", "/companies/created_after"]) assert.equal(chosen("companies", route({ path })).routes.length, 1, path);
});

test("X6 a page read back without its final address is not confirmed", () => {
  const read = (metadata: object) => loadedPage.read({ success: true, data: { markdown: "# Zuvaqen", metadata: { statusCode: 200, title: "Zuvaqen", ...metadata } } },
    { name: MADE_UP, place: "etsy.com", url: "https://etsy.com/shop/zuvaqen", named: false }, needOf("readback").ways[0]!);
  assert.deepEqual(read({ url: "https://etsy.com/shop/zuvaqen" }), { works: true });
  // sourceURL only repeats the address that was asked for.
  for (const without of [{}, { url: null }, { url: "" }, { sourceURL: "https://etsy.com/shop/zuvaqen" }]) assert.throws(() => read(without), /could not be confirmed/);
  assert.deepEqual(read({ statusCode: 404 }), { works: false, why: "the link answers 404" }, "a dead link is dead without it too");
});

test("X7 signs that nobody can see are taken out of a name, and out of what is found", () => {
  for (const hidden of ["\u200b", "\u200d", "\u00ad", "\u2060", "\ufeff", "\u202e", "\ufe0f", "\u3164"]) {
    assert.deepEqual(parseName(`Not${hidden}ion`), parseName("Notion"), JSON.stringify(hidden));
    assert.ok(sameName(`Not${hidden}ion`, "Notion"));
    assert.ok(mentions(`Welcome to Not${hidden}ion`, "Notion"));
  }
  assert.throws(() => parseName("\u200b\u200b"), /Type a name to check/);
});

test("X8 a route about something else than companies is not asked for companies, though its fields have the same names", () => {
  const { routes, skipped } = chosen("companies", route({ path: "/dns/zones" }));
  assert.deepEqual(routes, []);
  assert.match(skipped[0]!.why, /is not about companies/);
  for (const path of ["/v2/companies/autocomplete", "/company/search", "/organizations", "/v1/businesses"]) assert.equal(chosen("companies", route({ path })).routes.length, 1, path);
});

test("X9 no verdict names what was not confirmed, and such a check does not count as complete", async () => {
  const answer = await setup().checker.check(MADE_UP);
  assert.equal(judge(answer).label, NO_MATCH);
  const changed = (change: (a: Answer) => void) => {
    const copy = structuredClone(answer);
    change(copy);
    return judge(copy);
  };
  const com = changed((a) => { if (a.checks.domains.state === "answered") a.checks.domains.facts.domains[0]!.state = "unknown"; });
  const said = (what: string) => `No exact page found, but ${what} could not be checked in full.`;
  assert.deepEqual([com.line, com.rest], [said("domains"), "5 of 6 checks answered in full."]);
  assert.deepEqual(com.missing, [{ check: "domains", why: "the registrar's answer about zuvaqen.com says nothing" }]);
  const register = changed((a) => { if (a.checks.legal.state === "answered") Object.assign(a.checks.legal.facts, { entities: [], total: 300, read: 50 }); });
  assert.equal(register.line, said("the company register"));
  assert.match(register.missing[0]!.why, /only the first 50 of 300/);
  const two = judge(await setup({ fail: "gleif:500,companyenrich:500" }).checker.check(MADE_UP));
  assert.equal(two.line, "No exact page found, but the company register and companies could not be checked.");
});

test("X10 the details do not call ready routes free", async () => {
  const { readFileSync } = await import("node:fs");
  assert.match(readFileSync(new URL("../docs/DETAILS.md", import.meta.url), "utf8").replaceAll("\n", " "), /`ready`[^.]*unpaid by assumption/);
});
