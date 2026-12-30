import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import type { Answer, CallRow, PlaceResult, SearchRow } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { isOnPlace, MOST_PLACES, parsePlaces, PlacesError, READY_SETS } from "../src/places.ts";
import { LIMITED, needOf } from "../src/needs.ts";
import { loadedPage, placePages } from "../src/readers.ts";
import { createApp } from "../src/server.ts";
import { judge, NO_MATCH } from "../src/verdict.ts";
import { places as recorded, readBacks, reply, setup } from "./helpers.ts";

const RAYCAST = parseName("Raycast");
const MADE_UP = parseName("Zuvaqen");
const page = (result: PlaceResult | undefined) => (result?.state === "answered" ? result.page : undefined);
/** One harmless page of the place is always there: an answer with none at all is about something else. */
const read = (name: string, place: string, results: { title: string; url: string }[]) =>
  placePages.read({ results: [{ title: "Welcome", url: `https://${place}/welcome` }, ...results] }, { name: parseName(name), place }, LIMITED).page;

test("P1 recorded: Raycast is found on producthunt.com, with its link", async () => {
  const answer = await setup().checker.check(RAYCAST, undefined, ["producthunt.com"]);
  const found = page(answer.places?.[0]);
  assert.equal(new URL(found!.url).hostname, "www.producthunt.com");
  assert.match(found!.title, /\bRaycast\b/);
  const [first] = judge(answer).reasons;
  assert.deepEqual([first!.check, first!.level, first!.source], ["places", "clash", found!.url], "the visitor's own places come first");
});

/** A name nobody else holds, with what the search and the read-back answer for one place. */
async function placed(options: { results?: object[]; again?: unknown; placesCount?: boolean; fail?: string }) {
  const { checker, sent } = setup({
    ...(options.placesCount !== undefined && { placesCount: options.placesCount }), ...(options.fail && { fail: options.fail }),
    override: (s) => {
      if (s.route_id.startsWith("firecrawl")) return options.again;
      const sites = s.body?.includeDomains ?? s.body?.include_domains;
      return sites?.[0] === "etsy.com" && options.results ? reply(200, { results: options.results }) : undefined;
    },
  });
  const answer = await checker.check(MADE_UP, undefined, ["etsy.com"]);
  return { answer, sent, verdict: judge(answer), place: answer.places![0]!, readBacks: sent.filter((s) => s.route_id.startsWith("firecrawl")).length };
}
const HIT = { title: "Zuvaqen: lamps by hand - Etsy", url: "https://www.etsy.com/shop/Zuvaqen" };
const again = (over: object = {}, markdown = "# Zuvaqen") =>
  reply(200, { success: true, data: { markdown, metadata: { statusCode: 200, title: "Zuvaqen - Etsy", url: HIT.url, sourceURL: HIT.url, ...over } } });

test("P9 an exact page whose link works moves the verdict, and the line says it is because of that site", async () => {
  const { verdict, readBacks } = await placed({ results: [HIT], again: again() });
  assert.equal(readBacks, 1);
  assert.equal(verdict.label, "Crowded");
  assert.equal(verdict.line, `Crowded, because etsy.com, which you added, has a page for exactly this name, "${HIT.title}". All 6 checks answered.`);
  assert.equal(verdict.reasons[0]!.source, HIT.url);
});

test("P9 with the rule turned off the same page moves nothing, and is not read again", async () => {
  const { verdict, readBacks, place } = await placed({ results: [HIT], again: again(), placesCount: false });
  assert.equal(readBacks, 0);
  assert.equal(verdict.label, NO_MATCH);
  assert.ok(page(place), "the page is still shown");
  assert.deepEqual(verdict.reasons.map((r) => r.level), ["note"]);
});

test("P9 a dead link, one that leads away, a page under another name, or one that cannot be read never moves it", async () => {
  const cases: [unknown, RegExp][] = [
    [again({ statusCode: 404 }), /the link answers 404/],
    [again({ url: "https://evil.example/Zuvaqen" }), /leads to another site/],
    [again({ title: "Lamps - Etsy" }, "# Lamps"), /does not carry exactly this name/],
    // The second way finds nothing either, and its reason is the last one.
    [reply(500, null), /could not be read again.*does not prove that the link is dead/],
    [reply(200, {}), /could not be read again/],
  ];
  for (const [answer, why] of cases) {
    const { verdict } = await placed({ results: [HIT], again: answer });
    assert.equal(verdict.label, NO_MATCH, String(why));
    assert.match(verdict.reasons.find((r) => r.check === "places")!.text, why);
  }
});

test("P9 a similar name, or a page that only mentions the word, never moves it and is not read again", async () => {
  for (const result of [
    { title: "Zuvaqen Labs - Etsy", url: "https://www.etsy.com/shop/ZuvaqenLabs" },
    { title: "Zuvaqen Labs - Etsy", url: "https://www.etsy.com/shop/zuvaqen-labs" },
    { title: "Lamp in the style of Zuvaqen - Etsy", url: "https://www.etsy.com/listing/1/lamp-zuvaqen" },
    { title: "Zuvaqen - Etsy", url: "https://www.etsy.com/market/zuvaqen" },
    { title: "Zuvaqen - Etsy", url: "https://www.etsy.com/search?q=zuvaqen" },
    { title: "Zuvaqen: what the word means", url: "https://www.etsy.com/blog/zuvaqen" },
  ]) {
    const { verdict, readBacks } = await placed({ results: [result], again: again() });
    assert.deepEqual([verdict.label, readBacks], [NO_MATCH, 0], `${result.title} ${result.url}`);
  }
});

test("P9 an exact page is preferred to one that only mentions the name", async () => {
  const { place } = await placed({ results: [{ title: "About Zuvaqen", url: "https://www.etsy.com/listing/1" }, HIT], again: again() });
  assert.equal(page(place)!.url, HIT.url);
});

test("P9 the recorded read-backs: a real product page works, a real dead link does not", async () => {
  const answer = await setup().checker.check(RAYCAST, undefined, ["producthunt.com"]);
  const place = answer.places![0]!;
  assert.deepEqual(place.state === "answered" && place.readBack, { state: "answered", works: true });
  const row = answer.ran.find((r) => r.step === "call" && r.part === "readback")!;
  assert.deepEqual([row.place, row.step === "call" && row.service], ["producthunt.com", "firecrawl"]);
  const dead = loadedPage.read(readBacks.dead.result.body, { name: MADE_UP, place: "npmjs.com", url: "https://www.npmjs.com/package/zuvaqen", named: false }, needOf("readback").ways[0]!);
  assert.deepEqual(dead, { works: false, why: "the link answers 404" });
});

test("P2 recorded: Zuvaqen is not found there, and nothing calls the place free or available", async () => {
  const answer = await setup().checker.check(MADE_UP, undefined, ["producthunt.com"]);
  assert.equal(page(answer.places?.[0]), null);
  assert.doesNotMatch(JSON.stringify(answer.places), /free|available/i);
  assert.ok(!judge(answer).reasons.some((r) => r.check === "places"));
});

test("P2 no page found never improves the verdict", async () => {
  const without = judge(await setup({ fail: "gleif:500" }).checker.check(MADE_UP));
  const withPlace = judge(await setup({ fail: "gleif:500" }).checker.check(MADE_UP, undefined, ["producthunt.com"]));
  assert.equal(without.label, null);
  assert.deepEqual(withPlace, without);
});

test("P3 results from another host, or with the name only inside a longer word, are dropped", () => {
  assert.equal(read("Raycast", "producthunt.com", [{ title: "Raycast", url: "https://raycast.com/" }]), null);
  assert.equal(read("Ray", "producthunt.com", [{ title: "Raycast", url: "https://producthunt.com/products/raycast" }]), null);
  assert.equal(read("npmjs", "npmjs.com", [{ title: "left-pad", url: "https://www.npmjs.com/package/left-pad" }]), null, "the place's own name does not count");
  assert.ok(read("fastify", "npmjs.com", [{ title: "Fast web framework", url: "https://www.npmjs.com/package/fastify" }]), "the address counts too");
  assert.ok(read("Acme", "etsy.com", [{ title: "Acme prints", url: "https://shop.etsy.com/x" }]), "a part of the site counts");
});

test("P4 lookalike hosts are not the place", () => {
  for (const host of ["notetsy.com", "etsy.com.evil.example", "etsy.co", "etsy-com.example", "etsy.comm"]) {
    assert.equal(isOnPlace(host, "etsy.com"), false, host);
    assert.equal(read("Acme", "etsy.com", [{ title: "Acme", url: `https://${host}/acme` }]), null, host);
  }
  for (const host of ["etsy.com", "www.etsy.com", "a.b.etsy.com"]) assert.equal(isOnPlace(host, "etsy.com"), true, host);
  assert.equal(read("Acme", "etsy.com", [{ title: "Acme", url: "https://etsy.com@evil.example/acme" }]), null, "a login that looks like the place");
});

const BAD: [string, RegExp][] = [
  ["etsy.com/shop", /path/], ["https://etsy.com", /full address/], ["etsy.com?x=1", /path/], ["etsy.com:8080", /port/],
  ["me:pass@etsy.com", /login/], ["me@etsy.com", /login/], ["127.0.0.1", /IP number/], ["0x7f.1", /IP number/], ["2130706433", /IP number/],
  ["[::1]", /IP number/], ["localhost", /not a public website/], ["app.localhost", /not a public website/], ["printer.local", /not a public website/],
  ["etsy", /no dot/], ["-etsy.com", /not a website name/], ["et_sy.com", /not a website name/], ["etsy..com", /not a website name/],
  ["a.com,b.com,c.com,d.com,e.com,f.com", /up to 5 places.*6/],
];

test("P5 bad places are refused with a sentence that says what is wrong", () => {
  for (const [input, why] of BAD) assert.throws(() => parsePlaces(input), (e) => e instanceof PlacesError && why.test(e.message), input);
});

test("P5 a typed login is not repeated in the message", () => {
  for (const input of ["me:s3cret@etsy.com", "https://me:s3cret@etsy.com/"]) {
    assert.throws(() => parsePlaces(input), (e: Error) => /login/.test(e.message) && !e.message.includes("s3cret"));
  }
});

test("P5 good places are tidied, and the ready sets are good", () => {
  assert.deepEqual(parsePlaces(" Etsy.com, www.etsy.com\nPYPI.org "), ["etsy.com", "pypi.org"]);
  assert.deepEqual(parsePlaces(""), []);
  for (const sites of Object.values(READY_SETS)) {
    assert.deepEqual(parsePlaces(sites.join(", ")), sites);
    assert.ok(sites.length <= MOST_PLACES);
  }
});

test("P5 the API refuses bad places before any call is made", async () => {
  const { checker, sent } = setup();
  const server = createApp({ checker, visitorCredits: 1000 });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/check?name=Raycast&places=`;
    for (const [input, why] of BAD) {
      const response = await fetch(base + encodeURIComponent(input));
      assert.equal(response.status, 400, input);
      assert.match(((await response.json()) as { error: string }).error, why);
    }
    assert.equal(sent.length, 0);
    const good = (await (await fetch(`${base}producthunt.com`)).json()) as Answer;
    assert.equal(good.places?.length, 1);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

test("P6 with both searches failing, each place could not be checked and the other checks still answer", async () => {
  const answer = await setup({ fail: "exa:500,tavily:500" }).checker.check(MADE_UP, undefined, ["producthunt.com", "etsy.com"]);
  assert.deepEqual(answer.places?.map((p) => [p.place, p.state]), [["producthunt.com", "failed"], ["etsy.com", "failed"]]);
  assert.ok(answer.places?.every((p) => p.state === "failed" && /500/.test(p.why)));
  for (const id of ["domains", "legal", "encyclopedia", "companies"] as const) assert.equal(answer.checks[id].state, "answered", id);
});

test("P6 when the chosen search fails, the next one the router returned answers, and the switch is in the record", async () => {
  const answer = await setup({ fail: "tavily:500" }).checker.check(RAYCAST, undefined, ["producthunt.com"]);
  assert.equal(answer.places?.[0]?.service, "exa");
  assert.ok(page(answer.places?.[0]));
  const rows = answer.ran.filter((r) => r.part === "places");
  const [search, first, second] = rows as [SearchRow, CallRow, CallRow];
  assert.deepEqual(search.picked.map((p) => p.service), ["tavily", "exa"]);
  assert.deepEqual(search.asked, ["search launched products by name on a product launch site", "web search limited to chosen websites"]);
  assert.deepEqual([first.service, first.outcome, first.attempts.length], ["tavily", "server_error", 2]);
  assert.deepEqual([second.service, second.outcome, second.switchedFrom], ["exa", "ok", "tavily"]);
});

test("P7 without places no extra call is made and the answer is the same", async () => {
  const none = setup();
  const plain = await none.checker.check(MADE_UP);
  assert.equal(none.sent.length, 6);
  assert.ok(!("places" in plain));
  assert.ok(!plain.ran.some((r) => r.part === "places"));
  const some = setup();
  const more = await some.checker.check(MADE_UP, undefined, ["producthunt.com"]);
  assert.equal(some.sent.length, 7);
  const facts = (a: Answer) => Object.values(a.checks).map((c) => (c.state === "answered" ? c.facts : c.why));
  assert.deepEqual(facts(more), facts(plain));
});

test("P9 many pages that only mention the name do not add up to a clash", async () => {
  const answer = await setup().checker.check(MADE_UP);
  const places = Array.from({ length: 5 }, (_, i) => ({
    place: `p${i}.example`, service: "exa", ms: 1, cached: false, how: "", state: "answered" as const, exact: false, own: false, readBack: null, page: { title: "About Zuvaqen", url: `https://p${i}.example/` },
  }));
  assert.equal(judge({ ...answer, places }).label, NO_MATCH);
});

test("one search per place: in the recorded shared search, two of five places were pushed out", () => {
  const hosts = recorded.crowded.result.body.results.map((r: { url: string }) => new URL(r.url).hostname) as string[];
  const count = (place: string) => hosts.filter((h) => isOnPlace(h, place)).length;
  assert.deepEqual(["play.google.com", "apps.apple.com", "pypi.org", "etsy.com", "producthunt.com"].map(count), [16, 7, 2, 0, 0]);
});
