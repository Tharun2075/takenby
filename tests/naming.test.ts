/**
 * "What are you naming?": the visitor's words decide which sites are searched, and the sites are
 * found while the check runs. All kinds and sites here are invented and stand nowhere in our code.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import { Checker } from "../src/checker.ts";
import type { Answer, CallRow, CheckEvent, SitesResult } from "../src/facts.ts";
import { KindError, parseKind, sitesSaid, whatPageSays } from "../src/kind.ts";
import { parseName } from "../src/names.ts";
import { Planner } from "../src/planner.ts";
import { RouterClient } from "../src/router.ts";
import { createApp } from "../src/server.ts";
import { rank } from "../src/shortlist.ts";
import { commonSites, EXAMPLE_WORDS } from "../src/sites.ts";
import { judge } from "../src/verdict.ts";
import { creditsFor, reply, type Sent } from "./helpers.ts";

const NAME = parseName("Zuvaqen");
const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

const webSearch = (service: string, host = `api.${service}.example`) => ({
  routeId: `${service}:post:/search`, service, auth: "instant", method: "POST", path: "/search", host,
  schema: { accepts: ["body:query", "body:include_domains", "body:max_results"], requires: ["body:query"], gives: ["application/json"], fields: ["title", "url"] },
});
const loader = {
  routeId: "opener:post:/scrape", service: "opener", auth: "instant", method: "POST", path: "/scrape", host: "api.opener.example",
  schema: { accepts: ["body:url"], requires: ["body:url"], gives: ["application/json"], fields: ["statusCode"] },
};
const ownSearch = (service: string, host: string) => ({
  routeId: `${service}:get:/find`, service, auth: "public", method: "GET", path: "/find", host,
  schema: { accepts: ["query:q"], requires: ["query:q"], gives: ["application/json"], fields: ["name", "url"] },
});

/** Where the things of an invented kind are listed. */
const LISTED: Record<string, string[]> = {
  zindle: ["zindlebarn.example", "zindles.plurble.example"],
  quorb: ["quorbery.example"],
};
interface World {
  /** What a search for the name on one site gives. */
  onSite?: (site: string) => { title: string; url: string }[];
  /** What the example search for a kind gives, when it is not the invented one. */
  examples?: (kind: string, word: string) => string[] | null;
  heading?: string;
  /** Services of which every call fails. */
  down?: string[];
  routes?: object[];
  cache?: AnswerCache;
  daily?: number;
}
/** A router with invented services over an invented web. */
function world({ onSite = () => [], examples, heading = "Zuvaqen", down = [], routes = [webSearch("seeker"), webSearch("spare"), loader], cache = new AnswerCache(), daily }: World = {}) {
  const sent: Sent[] = [];
  /** A service of a site is offered only when that site is asked about. */
  const offered = (script: string) => {
    const now = routes.filter((r) => !(r as { routeId: string }).routeId.endsWith(":/find") || script.includes(`"${(r as { service: string }).service}: search by name"`));
    return { services: [...new Set(now.map((r) => (r as { service: string }).service))], routes: now };
  };
  const router = new RouterClient({
    ...(daily !== undefined && { credits: creditsFor(daily) }), policy: { sleep: async () => {} },
    tools: { run: async (tool, code) => {
      if (tool === "search") return { result: offered(code), error: null };
      const call = JSON.parse(code.slice(code.indexOf("(", 12) + 1, -1)) as Sent;
      sent.push(call);
      const [service = ""] = call.route_id.split(":");
      if (down.includes(service)) return reply(500, null);
      if (service === "opener") return reply(200, { success: true, data: { markdown: `# ${heading}`, metadata: { statusCode: 200, title: heading, url: call.body.url } } });
      if (call.route_id.endsWith(":/find")) return reply(200, { results: [] });
      const asked = /^(.+) called (.+)$/.exec(call.body?.query ?? "");
      if (asked) {
        const [, kind = "", word = ""] = asked;
        const hosts = examples ? examples(kind, word) : [...(LISTED[kind.toLowerCase()] ?? []), `${word}-only.example`];
        return hosts ? reply(200, { results: hosts.map((host) => ({ title: `${word} on ${host}`, url: `https://${host}/${word}` })) }) : reply(500, null);
      }
      const [site] = call.body?.include_domains ?? call.body?.includeDomains ?? [];
      if (site) return reply(200, { results: onSite(site) });
      return reply(call.route_id.startsWith("seeker") || call.route_id.startsWith("spare") ? 200 : 404, { results: [] });
    } },
  });
  const checker = new Checker({ router, planner: new Planner(router), cache, spacingMs: 0 });
  const examplesAsked = () => sent.map((s) => String(s.body?.query)).filter((q) => q.includes(" called "));
  return { checker, sent, examplesAsked };
}
const check = (w: ReturnType<typeof world>, kind: string, name = NAME, listen?: (event: CheckEvent) => void) => w.checker.check(name, listen, [], { kind });
const found = (answer: Answer) => (answer.sites?.state === "answered" ? answer.sites.sites.map((s) => [s.site, s.times]) : answer.sites?.why);
const placeReasons = (answer: Answer) => judge(answer).reasons.filter((r) => r.check === "places");

test("I1 free words are tidied; markup, addresses, searches in disguise and long texts are refused with a sentence", () => {
  assert.equal(parseKind("  a   Zindle "), "Zindle");
  assert.equal(parseKind("C++ library"), "C++ library");
  assert.equal(parseKind("kids' toy, wooden"), "kids' toy, wooden");
  assert.equal(parseKind(""), "");
  for (const [input, why] of [
    ["<b>x</b>", /cannot contain "<"/], ["site:x.example zindle", /cannot contain ":"/], ['"zindle"', /cannot contain "/], ["a".repeat(41), /40 characters/],
    ["12", /at least one letter/], ["zin\u0000dle", /cannot be used/],
  ] as const) assert.throws(() => parseKind(input), (e) => e instanceof KindError && why.test(e.message), input);
});

test("I2 a site counts when it comes up for at least two of the three words, best first", () => {
  const sites = commonSites([["one.example", "both.example", "x.example"], ["both.example", "two.example"], ["www.both.example", "two.example"]], () => false);
  assert.deepEqual(sites, [{ site: "both.example", times: 3 }, { site: "two.example", times: 2 }]);
  assert.deepEqual(commonSites([["a.example"], ["b.example"], ["c.example"]], () => false), []);
  assert.deepEqual(commonSites([["a.example", "a.example"], ["b.example"], []], () => false), [], "twice in one answer is once");
});

test("I2 a site that gives each thing its own part of the address is one site", () => {
  assert.deepEqual(commonSites([["lamp.maker.example"], ["boat.maker.example"], ["x.maker.example"]], () => false), [{ site: "maker.example", times: 3 }]);
  assert.deepEqual(commonSites([["lamp.maker.example"], ["boat.maker.example"], ["x.example"]], () => false), [], "two pages of two people on one host are no list");
  assert.deepEqual(commonSites([["a.example", "help.a.example"], ["help.a.example"], ["a.example", "help.a.example"]], () => false).map((s) => s.site), ["a.example"], "the site itself came up, so its parts are not extra sites");
  assert.deepEqual(commonSites([["lamp.co.uk"], ["boat.co.uk"], ["kite.co.uk"]], () => false), [], "an ending is no site");
});

test("I2 what is not a public website, or is read by another check, is left out", () => {
  assert.deepEqual(commonSites([["127.0.0.1", "printer.local", "a.example"], ["127.0.0.1", "printer.local", "a.example"], []], (host) => host === "a.example"), []);
});

test("I3 two unknown kinds lead to two different sites, which stand nowhere in our code", async () => {
  const w = world();
  const [one, two] = [await check(w, "zindle"), await check(w, "quorb")];
  assert.deepEqual(found(one), [["zindlebarn.example", 3], ["zindles.plurble.example", 3]]);
  assert.deepEqual(found(two), [["quorbery.example", 3]]);
  assert.deepEqual([one.places!.map((p) => p.place), two.places!.map((p) => p.place)], [["zindlebarn.example", "zindles.plurble.example"], ["quorbery.example"]]);
  const limited = w.sent.filter((s) => s.body?.query === "Zuvaqen" && s.body.include_domains).map((s) => s.body.include_domains[0]);
  assert.ok(["zindlebarn.example", "zindles.plurble.example", "quorbery.example"].every((site) => limited.includes(site)), "the exact name was asked on each");

  const code = ["src", "web"].flatMap((folder) => readdirSync(new URL(`../${folder}`, import.meta.url), { withFileTypes: true }).filter((f) => f.isFile()).map((f) => read(`${folder}/${f.name}`))).join("\n").toLowerCase();
  for (const word of ["zindle", "quorb", "plurble"]) assert.ok(!code.includes(word), word);
});

test("I3 the source holds no list of kinds or of sites to look at", () => {
  const code = ["src/needs.ts", "src/places.ts", "src/kind.ts", "src/sites.ts", "web/app.ts", "web/index.html"].map(read).join("\n");
  assert.doesNotMatch(code, /READY_SETS|EXAMPLE_PLACES|const KINDS|Makers|Launches/);
  for (const site of ["etsy", "producthunt", "npmjs", "pypi", "spotify", "apple.com", "play.google", "steampowered", "boardgamegeek", "goodreads", "itch.io"]) assert.ok(!code.toLowerCase().includes(site), site);
});

test("I4 three different ordinary words are asked, side by side, and never the visitor's own name", async () => {
  const w = world();
  const events: CheckEvent[] = [];
  const answer = await check(w, "zindle", NAME, (e) => events.push(e));
  const asked = w.examplesAsked();
  assert.equal(asked.length, 3);
  assert.equal(new Set(asked).size, 3);
  for (const text of asked) assert.ok(EXAMPLE_WORDS.includes(/^zindle called (.+)$/.exec(text)![1]!), text);
  assert.ok(answer.sites?.state === "answered" && answer.sites.words.every((word) => asked.includes(`zindle called ${word}`)));
  assert.ok(events.findIndex((e) => e.type === "sites") < events.findIndex((e) => e.type === "place"));
  const rows = answer.ran.filter((r) => r.part === "sites");
  assert.equal(rows.filter((r) => r.step === "search").length, 1, "how the service was found, once");
  assert.deepEqual(rows.filter((r) => r.step === "call").map((r) => (r as CallRow).about).sort(), [...asked].sort());
  for (const own of EXAMPLE_WORDS) {
    const again = world();
    await check(again, "zindle", parseName(own));
    assert.ok(!again.examplesAsked().includes(`zindle called ${own}`), own);
  }
});

test("I4 the next service takes over when the first fails; one lost search leaves two; two lost searches are a failure", async () => {
  const w = world({ down: ["seeker"] });
  const answer = await check(w, "zindle");
  assert.equal(answer.sites!.service, "spare");
  assert.ok(answer.ran.some((r) => r.step === "call" && r.part === "sites" && r.switchedFrom === "seeker" && r.outcome === "ok"));

  let n = 0;
  const lost = (most: number) => world({ routes: [webSearch("seeker"), loader], examples: (kind, word) => (word === words[0] || (most > 1 && word === words[1]) ? null : [...LISTED[kind]!, `${word}.example`]) });
  const words: string[] = [];
  /** Which words are asked is known only then, so the first ones asked are the ones that fail. */
  const losing = async (most: number) => {
    words.length = 0;
    const l = lost(most);
    const run = l.checker.sites("zindle", { most: 3, not: [], pick: (pool) => { words.push(...pool.slice(0, 3)); return words.slice(0, 3); } });
    n++;
    return run;
  };
  const two = await losing(1);
  assert.ok(two.state === "answered");
  assert.deepEqual([two.of, two.sites[0]!.times], [2, 2]);
  const one = await losing(2);
  assert.equal(one.state, "failed");
  assert.equal(n, 2);
});

test("I4 found sites are kept for a day per kind; an empty or failed result is not", async () => {
  const w = world();
  await check(w, "Zindle");
  const again = await check(w, "zindle", parseName("Tavoriq"));
  assert.equal(w.examplesAsked().length, 3, "the same kind costs nothing the second time");
  assert.equal(again.sites!.cached, true);
  assert.deepEqual(found(again), [["zindlebarn.example", 3], ["zindles.plurble.example", 3]]);

  const none = world({ examples: (_kind, word) => [`${word}.example`] });
  const first = await check(none, "zindle");
  assert.deepEqual([found(first), first.places], [[], undefined], "no site is added");
  await check(none, "zindle");
  assert.equal(none.examplesAsked().length, 6);
});

test("I4 sites of the services that our checks use, and the encyclopedia, are left out", async () => {
  const busy = ["seeker.example", "docs.seeker.example", "en.wikipedia.org", "fr.wikipedia.org", "github.com", "zindlebarn.example"];
  assert.deepEqual(found(await check(world({ examples: () => busy }), "zindle")), [["zindlebarn.example", 3]]);
});

test("I4 at most three sites for one name, and sites chosen by hand win", async () => {
  const many = ["a", "b", "c", "d", "e"].map((x) => `${x}-list.example`);
  const w = world({ examples: () => many });
  const answer = await check(w, "zindle");
  assert.equal(answer.places!.length, 3);
  assert.ok(answer.sites!.state === "answered" && answer.sites!.more === 2);
  const chosen = await w.checker.check(NAME, undefined, ["mine.example"], { kind: "zindle" });
  assert.deepEqual([chosen.places!.map((p) => p.place), chosen.sites], [["mine.example"], undefined]);
});

test("I5 the site's own service is asked where the router offers one that is open", async () => {
  const w = world({ routes: [webSearch("seeker"), ownSearch("zindlebarn", "api.zindlebarn.example"), loader] });
  const answer = await check(w, "zindle");
  const calls = answer.ran.filter((r) => r.step === "call" && r.part === "places") as CallRow[];
  assert.deepEqual(calls.map((r) => [r.place, r.service]).sort(), [["zindlebarn.example", "zindlebarn"], ["zindles.plurble.example", "seeker"]]);
});

test("I6 what a title says: exactly the name, with nothing after it but the site and the kind", () => {
  const says = (title: string, url = "https://www.zindlebarn.example/x/zuvaqen", usual: string[] = []) => whatPageSays([title], new URL(url), { name: "Zuvaqen", kind: "wooden zindle", place: "zindlebarn.example", usual });
  assert.deepEqual(says("Zuvaqen"), { exact: true, kind: false });
  for (const title of ["Zuvaqen | Zindlebarn", "Zuvaqen - Zindle Barn", "Zuvaqen on ZindleBarn", "Zuvaqen · zindlebarn.example"]) assert.deepEqual(says(title), { exact: true, kind: false }, title);
  for (const title of ["Zuvaqen - Wooden Zindle - Zindlebarn", "Zuvaqen | A wooden zindle on Zindlebarn", "Zuvaqen (wooden zindle)", "Zuvaqen (2018) Wooden Zindle – Zindle Barn"]) assert.deepEqual(says(title), { exact: true, kind: true }, title);
  assert.deepEqual(says("Zuvaqen | Zindlebarn", "https://zindlebarn.example/wooden-zindles/zuvaqen"), { exact: true, kind: true }, "the site keeps it among them");
  for (const title of ["Zuvaqen: the long way home", "Zuvaqen Zindle", "Zuvaqen Wooden", "Zuvaqen Wooden Zindle", "Zuvaqen by Somebody", "Zuvaqen, part two | Zindlebarn", "The Zuvaqen | Zindlebarn", "Zuvaqen | Wooden zindles on Zindlebarn"]) assert.equal(says(title).exact, false, title);
  assert.equal(says("Zuvaqen - Fine Things Registry", undefined, ["Fine Things Registry"]).exact, true, "the site ends its other titles in the same way");
});

const at = (title: string, path = "/zindles/zuvaqen") => (site: string) => (site === "zindlebarn.example" ? [{ title, url: `https://zindlebarn.example${path}` }, { title: "Other thing | Zindlebarn", url: "https://zindlebarn.example/zindles/other" }] : []);

test("I6 a page with exactly this name on a found site is a strong holder, comes first, and says what it is", async () => {
  const answer = await check(world({ onSite: at("Zuvaqen | Zindlebarn") }), "zindle");
  const { label, line, reasons } = judge(answer);
  assert.equal(label, "Avoid");
  assert.deepEqual([reasons[0]!.check, reasons[0]!.level, reasons[0]!.text], ["places", "strong", "zindlebarn.example already lists a zindle called Zuvaqen"]);
  assert.equal(line, "Avoid. zindlebarn.example already lists a zindle called Zuvaqen.");
  const other = await check(world({ onSite: at("Zuvaqen | Zindlebarn", "/x/zuvaqen") }), "zindle");
  assert.equal(judge(other).reasons[0]!.text, "zindlebarn.example has a page titled Zuvaqen", "the page does not say what it is");
});

test("I6 the address may be a number, when the title is exactly the name", async () => {
  assert.equal(judge(await check(world({ onSite: at("Zuvaqen | Zindlebarn", "/item/77120") }), "zindle")).label, "Avoid");
});

test("I6 a longer or unclear title does not count, unless the page's own heading is exactly the name", async () => {
  const unclear = await check(world({ onSite: at("Zuvaqen: the long way home"), heading: "Zuvaqen: the long way home" }), "zindle");
  assert.notEqual(judge(unclear).label, "Avoid");
  assert.deepEqual(placeReasons(unclear), [], "it is in the tile of its site");
  assert.match(judge(unclear).line, /^No exact page found, but .+, and a page on zindlebarn\.example mentions the name/, "the page is not denied");
  const longer = await check(world({ onSite: at("Zuvaqen Labs", "/x/zuvaqen-labs"), heading: "Zuvaqen Labs" }), "zindle");
  assert.deepEqual(placeReasons(longer), []);
  assert.equal(judge(await check(world({ onSite: at("Zuvaqen by Somebody") }), "zindle")).label, "Avoid", "its heading is the name");
});

test("I6 lists, searches and dead links on a found site do not count", async () => {
  for (const path of ["/tags/zuvaqen", "/search?q=zuvaqen", "/blog/zuvaqen"]) assert.notEqual(judge(await check(world({ onSite: at("Zuvaqen | Zindlebarn", path) }), "zindle")).label, "Avoid", path);
  const dead = await check(world({ onSite: at("Zuvaqen | Zindlebarn"), down: ["opener"], routes: [webSearch("seeker"), loader] }), "zindle");
  assert.notEqual(judge(dead).label, "Avoid");
  assert.match(judge(dead).rest, /could not be read again/);
});

test("I6 nothing found is said as no page found, never as free", async () => {
  const { rest, line } = judge(await check(world(), "zindle"));
  assert.match(rest, /No page with exactly this name was found on zindlebarn\.example and zindles\.plurble\.example\./);
  assert.doesNotMatch(rest, /free|available/i);
  assert.doesNotMatch(line, /plurble/, "the large line keeps to the advice and its reason");
});

const saidOf = async (over: World = {}, kind = "zindle") => {
  const answer = await check(world(over), kind);
  return { lines: sitesSaid(answer.sites!, answer.name, answer.places ?? []), sites: answer.sites! };
};
test("I7 the page tells in three short lines how the sites were found", async () => {
  const { lines, sites } = await saidOf();
  assert.equal(lines.length, 3);
  assert.ok(sites.state === "answered");
  for (const word of sites.words) assert.ok(lines[0]!.includes(`“zindle called ${word}”`));
  assert.match(lines[0]!, /^We did not know the sites beforehand\. We asked a web search \(seeker\) for /);
  assert.equal(lines[1], "Sites that came up again and again: zindlebarn.example (3 of 3) and zindles.plurble.example (3 of 3).");
  assert.equal(lines[2], "Then Zuvaqen was searched on each of them. No page with exactly this name was found on zindlebarn.example and zindles.plurble.example.");
  const { lines: listed } = await saidOf({ onSite: at("Zuvaqen | Zindlebarn") });
  assert.equal(listed[2], "Then Zuvaqen was searched on each of them. A page with exactly this name was found on zindlebarn.example. No page with exactly this name was found on zindles.plurble.example.");
  const { lines: none } = await saidOf({ examples: (_k, word) => [`${word}.example`] });
  assert.equal(none[1], "No website came up for two of the three words, so none was searched for Zuvaqen. That does not mean that nobody uses Zuvaqen.");
  const { lines: failed } = await saidOf({ down: ["seeker", "spare", "exa", "tavily"] });
  assert.match(failed.join(" "), /^Sites for “zindle” could not be looked for\. The reason: .*500.*No site was added\.$/);
});

test("I7 saved sites are said to be saved", async () => {
  const w = world();
  await check(w, "zindle");
  const again = await check(w, "zindle");
  assert.match(sitesSaid(again.sites as SitesResult, "Zuvaqen", again.places!)[0]!, /kept for a day.*Nothing was asked for them now/);
});

test("I8 the estimate holds the three searches and the sites that are not known yet", async () => {
  const w = world();
  const plain = (await w.checker.cost(NAME)).paid;
  assert.equal((await w.checker.cost(NAME, [], { kind: "zindle", most: 3 })).paid, plain + 3 * 2, "each site may need two calls");
  assert.equal(await w.checker.sitesCost("zindle"), 3);
  await check(w, "zindle");
  assert.equal(await w.checker.sitesCost("zindle"), 0);
  assert.deepEqual(await w.checker.cost(NAME, [], { kind: "zindle", most: 3 }), await w.checker.cost(NAME), "the sites and what was found on them are saved");
});

async function served<T>(w: ReturnType<typeof world>, visitorCredits: number, work: (get: (path: string) => Promise<{ status: number; body: any }>) => Promise<T>, credits?: ReturnType<typeof creditsFor>): Promise<T> {
  const server = createApp({ checker: w.checker, visitorCredits, ...(credits && { credits }) });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    return await work(async (path) => {
      const response = await fetch(base + path);
      return { status: response.status, body: await response.json() };
    });
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

test("I8 a comparison looks for the sites once and searches two of them for every name", async () => {
  const w = world({ examples: () => ["a-list.example", "b-list.example", "c-list.example"], onSite: (site) => [{ title: "Zuvaqen", url: `https://${site}/zuvaqen` }] });
  await served(w, 1000, async (get) => {
    const plain = (await get("/api/shortlist/cost?names=Zuvaqen,Tavoriq")).body.paid;
    assert.equal((await get("/api/shortlist/cost?names=Zuvaqen,Tavoriq&kind=zindle")).body.paid, plain + 3 + 2 * 2 * 2);
    const { body } = await get("/api/shortlist?names=Zuvaqen,Tavoriq&kind=zindle");
    assert.equal(w.examplesAsked().length, 3);
    assert.deepEqual(body.names.map((n: any) => [n.name, n.label === "Avoid", n.places.map((p: any) => p.place)]),
      [["Zuvaqen", true, ["a-list.example", "b-list.example"]], ["Tavoriq", false, ["a-list.example", "b-list.example"]]], "as typed, since the free checks have no answer in this world");
    assert.equal(body.sites.sites.length, 2);
    assert.match(body.names[0].full, /&kind=zindle$/);
  });
  assert.ok(rank);
});

test("I8 the API refuses bad words before any call, and hand-chosen sites win there too", async () => {
  const w = world();
  await served(w, 1000, async (get) => {
    const bad = await get(`/api/check?name=Zuvaqen&kind=${encodeURIComponent("<b>")}`);
    assert.deepEqual([bad.status, w.sent.length], [400, 0]);
    assert.match(bad.body.error, /cannot contain/);
    const { body } = await get("/api/check?name=Zuvaqen&kind=zindle&places=mine.example");
    assert.deepEqual([body.places.map((p: any) => p.place), body.sites, w.examplesAsked().length], [["mine.example"], undefined, 0]);
  });
});

test("I8 a visitor's limit counts the searches for sites, and without any left the free checks still answer", async () => {
  const w = world();
  await served(w, 2, async (get) => {
    const { status, body } = await get("/api/check?name=Zuvaqen&kind=zindle");
    assert.equal(status, 200);
    assert.equal(body.ran.reduce((sum: number, r: any) => sum + (r.paid ?? 0), 0), 2);
    assert.equal(body.sites.state === "failed" ? body.sites.resting : body.sites.of < 3, true, "three searches did not fit");
    assert.notEqual(body.checks.web.resting && body.sites.resting, true, "two lookups were made");
  });
});

test("I8 one page that works settles it, so the pages found on the other sites are not opened", async () => {
  const w = world({ onSite: (site) => [{ title: "Zuvaqen", url: `https://${site}/zuvaqen` }] });
  const answer = await check(w, "zindle");
  const states = answer.places!.map((p) => (p.state === "answered" ? p.readBack?.state : p.state)).sort();
  assert.deepEqual(states, ["answered", "spared"]);
  assert.equal(answer.ran.filter((r) => r.step === "call" && r.part === "readback").length, 1);
  assert.match(sitesSaid(answer.sites!, "Zuvaqen", answer.places!).join(" "), /found on \S+ too, but not opened, because one that works is enough/);
  assert.equal(judge(answer).advice, "Avoid");
});

test("I8 with no paid calls left the sites rest and say so, and the free checks still answer", async () => {
  const w = world({ daily: 0 });
  const answer = await check(w, "zindle");
  assert.ok(answer.sites!.state === "failed" && answer.sites!.resting);
  assert.equal(answer.places, undefined);
  assert.ok(!answer.ran.some((r) => r.step === "call" && r.paid > 0));
  assert.match(sitesSaid(answer.sites!, "Zuvaqen", []).join(" "), /could not be looked for\. The reason: .*No site was added/);
});

test("I9 the page asks what is being named right after the names, and keeps the hand-chosen sites in a fold", () => {
  const [page, script] = [read("web/index.html"), read("web/app.ts")];
  assert.match(page, /<label for="kind">What are you naming\?/);
  assert.match(page, /id="kind"[^>]*maxlength="40"/);
  const order = ['id="name"', 'id="kind"', "or choose the sites yourself", 'id="places"'].map((text) => page.indexOf(text));
  assert.ok(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1]!)), order.join());
  assert.match(page, /<details[^>]*>\s*<summary>or choose the sites yourself<\/summary>/);
  assert.match(script, /sitesSaid\(/);
  assert.match(script, /as another kind/);
});
