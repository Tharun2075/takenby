/** A comparison names no winner while a check is missing, also when it is missing for every name alike. All names are invented. */
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { parseName } from "../src/names.ts";
import { createApp } from "../src/server.ts";
import { type Judged, rank } from "../src/shortlist.ts";
import { judge } from "../src/verdict.ts";
import { creditsFor, reply, repoBody, type Sent, setup } from "./helpers.ts";

const WINNER = /weaker conflicts|least taken|\bbest\b|\bTake \w|level with|comes first/;
const wiki = (title: string, description: string) => reply(200, { type: "standard", title, description, extract: `${title} is a ${description}.`, content_urls: { desktop: { page: `https://en.wikipedia.org/wiki/${title}` } } });

interface World { entry?: string; firm?: true; held?: true; stars?: number; web?: { title: string; url: string }[]; company?: string; list?: string; codeOwn?: number }
/** What the services answer about one name. */
const answers = (world: World) => (s: Sent): unknown => {
  if (s.route_id.includes("/page/summary/") && world.entry) return wiki("Zuvaqen", world.entry);
  if (s.route_id.includes("/page/html/") && world.list) return reply(200, `<html><head><meta property="mw:PageProp/disambiguation"/></head><body><ul><li>${world.list}</li></ul></body></html>`);
  if (s.route_id.startsWith("vercel") && world.held) return reply(200, { results: s.body.domains.map((domain: string) => ({ domain, available: false })) });
  if (s.route_id.startsWith("gleif") && world.firm) return reply(200, { meta: { pagination: { total: 1 } }, data: [{ id: "A".repeat(20), attributes: { entity: { legalName: { name: "ZUVAQEN LTD" }, status: "ACTIVE", legalAddress: { country: "GB" } } } }] });
  if (s.route_id.startsWith("companyenrich") && world.company) return reply(200, { companies: [{ name: "Zuvaqen", domain: world.company }] });
  const repo = (stars: number) => ({ name: "zuvaqen", description: "Folding", ...repoBody({ full_name: "someone/zuvaqen", html_url: "https://github.com/someone/zuvaqen", stargazers_count: stars }) });
  if (s.route_id === "github:get:/search/repositories" && (world.codeOwn ?? world.stars) !== undefined) return reply(200, { total_count: 1, items: [repo((world.codeOwn ?? world.stars)!)] });
  if (s.route_id.startsWith("github:get:/repos") && world.stars !== undefined) return reply(200, repo(world.stars));
  if (/^(tavily|exa):/.test(s.route_id) && !s.body.includeDomains && !s.body.include_domains && world.web) return reply(200, { results: world.web });
  return undefined;
};
async function judged(name: string, world: World = {}, fail = "", places: string[] = []): Promise<Judged> {
  const { checker } = setup({ ...(fail && { fail }), override: answers(world) });
  const answer = await checker.check(parseName("Zuvaqen"), undefined, places);
  return { name, verdict: judge(answer), ...(answer.places && { places: answer.places }) };
}
/** As with no paid call left: companies and web pages ask nobody. */
const closed = async (name: string, world: World = {}): Promise<Judged> => {
  const { checker } = setup({ credits: creditsFor(0), override: answers(world) });
  return { name, verdict: judge(await checker.check(parseName("Zuvaqen"))) };
};

test("O1 one name is clearly taken and one looks clear: no winner while the same checks are missing for both, and what is known stays", async () => {
  const [taken, open] = [await closed("Taken", { entry: "software company" }), await closed("Open")];
  for (const typed of [[taken, open], [open, taken]]) {
    const list = rank(typed);
    assert.equal(list.why, "No winner yet: companies and web pages were not checked for any of them. Avoid Taken in any case: a missing check can only add to what was found.");
    assert.deepEqual([list.equal, list.ranked], [true, false]);
    assert.deepEqual(list.names.map((n) => n.name), typed.map((n) => n.name), "as typed");
    assert.equal(list.names.find((n) => n.name === "Taken")!.advice, "Avoid");
    assert.ok(list.names.every((n) => n.missing.length === 2));
  }
});

test("O2 both taken, or both looking clear: no winner either", async () => {
  const taken = await closed("One", { entry: "software company" });
  assert.equal(rank([taken, { ...taken, name: "Two" }]).why,
    "Avoid all of these in any case: a missing check can only add to what was found. No winner yet: companies and web pages were not checked for any of them.");
  const open = await closed("One");
  const both = rank([open, { ...open, name: "Two" }]);
  assert.equal(both.why, "No winner yet: companies and web pages were not checked for any of them.");
  assert.doesNotMatch(both.why, WINNER);
});

test("O3 checks that were asked and gave no answer are said to be unfinished", async () => {
  const [a, b] = [await judged("One", {}, "gleif:500"), await judged("Two", { held: true }, "gleif:500")];
  assert.equal(rank([a, b]).why, "No winner yet: the company register could not be checked for any of them.");
  const site = [await judged("One", {}, "exa:500,tavily:500", ["etsy.com"]), await judged("Two", { held: true }, "exa:500,tavily:500", ["etsy.com"])];
  assert.match(rank(site).why, /^No winner yet: web pages and etsy\.com could not be checked for any of them\.$/);
});

test("O4 with every check answered there is a winner as before, and a check missing for one name only is told as before", async () => {
  const [a, b, c] = [await judged("One"), await judged("Two", { held: true }), await judged("Three", {}, "gleif:500")];
  const whole = rank([b, a]);
  assert.equal(whole.ranked, true);
  assert.match(whole.why, /^One has weaker conflicts than Two\. One: No page with exactly this name was found in the checks that answered, and zuvaqen\.com can be registered\. Two: /);
  const one = rank([a, c]);
  assert.deepEqual([one.ranked, one.equal, one.why], [false, false, "No winner: the names were not checked equally. Not checked in full for Three: the company register."]);
});

test("O5 websites for the kind that could not be looked for are such a gap too, and the API says it all", async () => {
  const { checker } = setup({ credits: creditsFor(0), override: answers({ held: true }) });
  const server = createApp({ checker, visitorCredits: 1000, credits: creditsFor(0) });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const body = await (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/shortlist?names=Zuvaqen,Tolvarin&kind=garden%20lamp`)).json() as any;
    assert.match(body.why, /^No winner yet: companies, web pages and websites for “garden lamp” were not checked for any of them\.$/);
    assert.equal(body.ranked, false);
    assert.doesNotMatch(JSON.stringify([body.why, body.cost, body.names.map((n: any) => [n.line, n.rest, n.notRun])]), WINNER);
  } finally {
    server.close();
  }
});

/** Every world, each time with some services away: is what is called Avoid "in any case" still Avoid when all of them answer? */
test("O6 a name that is called Avoid in any case is Avoid too when the missing checks answer", async () => {
  const soft = { title: "Zuvaqen (software) - Wikipedia", url: "https://en.wikipedia.org/wiki/Zuvaqen_(software)" };
  const page = (host: string, path = "zuvaqen") => ({ title: "Zuvaqen", url: `https://${host}/${path}` });
  const worlds: World[] = [
    { entry: "software company" }, { entry: "music album" }, { entry: "soft stone", list: "Zuvaqen (software), a former drawing program" }, { entry: "soft stone", web: [soft], list: "Zuvaqen (software), a former drawing program" },
    { web: [soft] }, { web: [soft], company: "zuvaqen.com" }, { stars: 90_000 }, { stars: 90_000, web: [page("github.com", "other/zuvaqen")], codeOwn: 2 }, { stars: 90_000, web: [page("github.com", "someone/zuvaqen")] },
    { entry: "music album", firm: true, held: true }, { company: "zuvaqen.com", web: [page("a.example", "products/zuvaqen"), page("b.example", "company/zuvaqen"), page("c.example", "products/zuvaqen")] },
    { firm: true, held: true, company: "zuvaqen.io", web: [page("zuvaqen.io", "download")] },
    { firm: true, held: true, company: "zuvaqen.io", web: [page("zuvaqen.io", "docs")] },
  ];
  const services = ["gleif", "wikipedia", "companyenrich", "github", "vercel", "exa,tavily"];
  let certain = 0;
  await Promise.all(worlds.flatMap(async (world, w) => {
    const whole = (await judged("x", world)).verdict;
    for (let away = 1; away < 1 << services.length; away++) {
      const fail = services.filter((_, i) => away & (1 << i)).flatMap((s) => s.split(",")).map((s) => `${s}:closed`).join(",");
      const { verdict } = await judged("x", world, fail);
      if (!verdict.settled) continue;
      certain++;
      assert.equal(whole.advice, "Avoid", `world ${w} without ${fail}: ${verdict.line} But with all: ${whole.line}`);
    }
  }));
  assert.ok(certain > 100, `${certain} cases`);
});
