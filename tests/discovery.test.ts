/** The router's search decides what is called. Nothing here changes our code, only what the search returns. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LAST_RESORT } from "../src/page-lines.ts";
import { AnswerCache } from "../src/cache.ts";
import { Checker } from "../src/checker.ts";
import type { Answer, CallRow, SearchRow } from "../src/facts.ts";
import { itemsOf } from "../src/items.ts";
import { parseName } from "../src/names.ts";
import { Planner } from "../src/planner.ts";
import { RouterClient } from "../src/router.ts";
import { judge } from "../src/verdict.ts";
import { reply, type Sent, setup } from "./helpers.ts";

const NAME = parseName("Zuvaqen");

/** A route as the search script brings it back. */
const route = (service: string, over: object = {}, schema: object = {}) => ({
  routeId: `${service}:get:/find`, service, auth: "public", method: "GET", path: "/find", host: `api.${service}.example`,
  schema: { accepts: ["query:q", "query:limit"], requires: ["query:q"], gives: ["application/json"], fields: ["name", "url"], ...schema }, ...over,
});
const webSearch = (service: string) => route(service, { routeId: `${service}:post:/search`, auth: "instant", method: "POST", path: "/search" },
  { accepts: ["body:query", "body:include_domains", "body:max_results"], requires: ["body:query"], fields: ["title", "url"] });

/** A router with invented services. `found` is what its search returns for every need. */
function world(found: object[], answer: (sent: Sent) => unknown) {
  const sent: Sent[] = [];
  const services = [...new Set(found.map((r) => (r as { service: string }).service))];
  const router = new RouterClient({
    policy: { sleep: async () => {} },
    tools: { run: async (tool, code) => {
      if (tool === "search") return { result: { services, routes: found }, error: null };
      const call = JSON.parse(code.slice(code.indexOf("(", 12) + 1, -1)) as Sent;
      sent.push(call);
      return answer(call);
    } },
  });
  return { checker: new Checker({ router, planner: new Planner(router), cache: new AnswerCache() }), sent };
}
const placeCalls = (answer: Answer) => answer.ran.filter((r) => r.step === "call" && r.part === "places") as CallRow[];
const hit = (url: string) => reply(200, { things: 1, results: [{ name: "Zuvaqen", url }] });

test("S8 another search answer gives another call, with no change in our code", async () => {
  const run = async (found: object[]) => {
    const { checker, sent } = world(found, (s) => (s.route_id.startsWith("lampworld") ? hit("https://shop.lampworld.example/zuvaqen") : reply(200, { results: [] })));
    const answer = await checker.check(NAME, undefined, ["lampworld.example"]);
    return { answer, asked: sent.find((s) => placeCalls(answer).some((r) => r.routeId === s.route_id && JSON.stringify(s).includes("Zuvaqen")))! };
  };
  const own = await run([webSearch("seeker"), route("lampworld")]);
  assert.deepEqual(own.asked, { route_id: "lampworld:get:/find", query: { q: "Zuvaqen", limit: 10 } }, "a service nobody named in the code");
  assert.deepEqual(placeCalls(own.answer).map((r) => r.service), ["lampworld"]);

  const index = await run([webSearch("seeker")]);
  assert.deepEqual(index.asked, { route_id: "seeker:post:/search", body: { query: "Zuvaqen", include_domains: ["lampworld.example"], max_results: 10 } });
  assert.deepEqual(placeCalls(index.answer).map((r) => r.service), ["seeker"]);
});

test("S8 two places of different kinds lead to two services, because of what the recorded searches returned", async () => {
  const { checker } = setup();
  const answer = await checker.check(NAME, undefined, ["github.com", "wikipedia.org", "producthunt.com"]);
  const by = (place: string) => placeCalls(answer).find((r) => r.place === place)!;
  assert.deepEqual(["github.com", "wikipedia.org", "producthunt.com"].map((p) => by(p).service), ["github", "wikipedia", "tavily"]);
  const goals = (place: string) => (answer.ran.find((r) => r.step === "search" && r.place === place) as SearchRow).asked[0];
  assert.equal(new Set(["github.com", "wikipedia.org", "producthunt.com"].map(goals)).size, 3, "each kind of place has its own goal");
  assert.deepEqual(answer.places!.map((p) => p.state === "answered" && p.own), [true, true, false]);
});

test("S9 a service belongs to a place by the address its route calls, not by its name", async () => {
  for (const host of ["lampworld.example.evil.test", "notlampworld.example", "api.other.example"]) {
    const { checker } = world([route("lampworld", { host }), webSearch("seeker")], () => reply(200, { results: [] }));
    const answer = await checker.check(NAME, undefined, ["lampworld.example"]);
    assert.deepEqual(placeCalls(answer).map((r) => r.service), ["seeker"], host);
  }
});

test("S9 when the site's own service refuses us, the next one is asked and the switch is shown", async () => {
  const { checker } = world([route("lampworld"), webSearch("seeker")], (s) => (s.route_id.startsWith("lampworld") ? reply(401, { title: "Unauthenticated" }) : reply(200, { results: [] })));
  const answer = await checker.check(NAME, undefined, ["lampworld.example"]);
  assert.deepEqual(placeCalls(answer).map((r) => [r.service, r.outcome, r.status, r.attempts.length, r.switchedFrom, r.caused]),
    [["lampworld", "auth", 401, 1, undefined, undefined], ["seeker", "ok", 200, 1, "lampworld", undefined]]);
  assert.equal(answer.places![0]!.state, "answered");
});

test("S10 a route that takes the same input but answers about something else does not win", async () => {
  const other = route("lampworld", { routeId: "lampworld:get:/weather" });
  const right = webSearch("seeker");
  // Nothing in the answer is on the place, so it did not answer our question.
  const { checker } = world([other, right], (s) => (s.route_id.includes("weather") ? hit("https://weather.example/zuvaqen") : reply(200, { results: [] })));
  const answer = await checker.check(NAME, undefined, ["lampworld.example"]);
  assert.deepEqual(placeCalls(answer).map((r) => [r.service, r.outcome]), [["lampworld", "unreadable"], ["seeker", "ok"]]);
  assert.match(placeCalls(answer)[0]!.note, /something else/);
});

test("S10 related pages before the page itself: the encyclopedia check still reads the page about the name", async () => {
  const title = (path: string, fields: string[]) => route("lexicon", { routeId: `lexicon:get:${path}`, path, host: "en.lexicon.example" },
    { accepts: ["path:title"], requires: ["path:title"], fields });
  const about = (name: string) => ({ type: "standard", title: name, description: "", extract: `${name} is a lamp maker.`, content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/X" } } });
  const answer = async (found: object[], body: (s: Sent) => unknown) => {
    const { checker, sent } = world(found, (s) => (/title/.test(JSON.stringify(s)) ? body(s) : reply(500, null)));
    const { checks } = await checker.check(NAME);
    return { entry: checks.encyclopedia.state === "answered" ? checks.encyclopedia.facts.entry : checks.encyclopedia.why, sent: sent.map((s) => s.route_id).filter((id) => /title/.test(id)) };
  };
  // The described answer has no text about the page, so it is not even called.
  const first = await answer([title("/page/related/{title}", ["title", "page"]), title("/page/summary/{title}", ["extract", "type"])], () => reply(200, about("Zuvaqen")));
  assert.ok(typeof first.entry === "object" && first.entry?.title === "Zuvaqen");
  assert.equal(first.sent[0], "lexicon:get:/page/summary/{title}");
  // It looks right in its description, but answers about another page: the known route is asked after it.
  const second = await answer([title("/page/random/{title}", ["extract", "type"])], (s) => reply(200, s.route_id.includes("random") ? about("Teapot") : about("Zuvaqen")));
  assert.ok(typeof second.entry === "object" && second.entry?.title === "Zuvaqen", String(second.entry));
  assert.deepEqual(second.sent.slice(0, 2), ["lexicon:get:/page/random/{title}", "wikipedia:get:/page/summary/{title}"]);
});

test("S11 only reading routes are called: a POST must be a search or a page load", async () => {
  const { checker, sent } = world([route("lampworld", { method: "POST", path: "/shops", routeId: "lampworld:post:/shops" }), route("lampworld", { method: "DELETE" }), webSearch("seeker")], () => reply(200, { results: [] }));
  await checker.check(NAME, undefined, ["lampworld.example"]);
  assert.ok(!sent.some((s) => s.route_id.startsWith("lampworld")));
});

test("S12 the known route is tried when the found ones fail, and is marked as written down", async () => {
  const { checker } = world([webSearch("seeker")], (s) => (s.route_id.startsWith("seeker") ? reply(500, null) : reply(200, { results: [] })));
  const answer = await checker.check(NAME, undefined, ["etsy.com"]);
  assert.deepEqual(placeCalls(answer).slice(0, 2).map((r) => [r.service, r.outcome, r.switchedFrom]), [["seeker", "server_error", undefined], ["exa", "ok", "seeker"]]);
  const picked = (answer.ran.find((r) => r.step === "search" && r.part === "places") as SearchRow).picked;
  assert.match(picked.find((p) => p.service === "exa")!.why, /written down in our code as the last resort/);
  assert.deepEqual(placeCalls(answer).slice(0, 2).map((r) => r.pinned), [undefined, true], "the call itself says so, for the page");
  const page = readFileSync(new URL("../web/app.ts", import.meta.url), "utf8");
  assert.match(page, /\.\.\.\(row\.pinned \? \[item\(LAST_RESORT\)\] : \[\]\)/);
  assert.match(LAST_RESORT, /written down in our code as the last resort/);
});

test("S13 a call counts as paid when the router says so or when we know that the service costs money", async () => {
  const label = async (auth: string, service: string) => {
    const { checker } = world([{ ...webSearch(service), auth }], () => reply(200, { results: [] }));
    return placeCalls(await checker.check(NAME, undefined, ["etsy.com"]))[0]!.paid;
  };
  assert.equal(await label("instant", "seeker"), 1);
  assert.equal(await label("public", "tavily"), 1, "the label says public, but we know better");
  assert.equal(await label("public", "seeker"), 0);
});

test("S14 a list is read by its shape: a name or title, and a link to a page", () => {
  const read = (body: unknown) => itemsOf(body)?.map((i) => [i.title, i.url]);
  assert.deepEqual(read({ results: [{ title: "A", url: "https://a.example/" }] }), [["A", "https://a.example/"]]);
  assert.deepEqual(read({ total: 1, items: [{ name: "a", full_name: "x/a", url: "https://api.host.example/x/a", html_url: "https://host.example/x/a", owner: { html_url: "https://host.example/x" } }] }), [["a", "https://host.example/x/a"]]);
  assert.deepEqual(read([{ label: "A", link: "https://a.example/" }]), [["A", "https://a.example/"]]);
  assert.deepEqual(read({ models: [{ model: { name: "a", url: "https://a.example/m" }, metadata: {} }], pages: [{ name: "Docs", href: "https://a.example/d" }] }), [["a", "https://a.example/m"], ["Docs", "https://a.example/d"]]);
  assert.deepEqual(read({ title: "A", content_urls: { mobile: { page: "https://m.a.example/A" }, desktop: { page: "https://a.example/A" } } }), [["A", "https://m.a.example/A"]]);
  assert.deepEqual(read({ results: [] }), []);
  assert.deepEqual(read({ results: [{ title: null, url: "https://a.example/" }] }), [["", "https://a.example/"]]);
  for (const odd of [null, "text", {}, { unexpected: [] }, { results: [1, 2] }, { results: [{ title: "no link" }] }, { results: [{ title: "A", url: "javascript:alert(1)" }] }]) assert.equal(itemsOf(odd), null, JSON.stringify(odd));
});

test("S8 a page found by the site's own service is judged by the same rules as any other", async () => {
  const outcome = async (name: string, url: string) => {
    const { checker } = world([route("lampworld"), webSearch("seeker")], (s) => (s.route_id.startsWith("lampworld") ? reply(200, { results: [{ name, url }] }) : reply(200, { results: [] })));
    return judge(await checker.check(NAME, undefined, ["lampworld.example"])).reasons.filter((r) => r.check === "places");
  };
  assert.deepEqual(await outcome("Zuvaqen Labs", "https://lampworld.example/zuvaqen-labs"), []);
  assert.deepEqual(await outcome("Zuvaqenium", "https://lampworld.example/zuvaqenium"), []);
});
