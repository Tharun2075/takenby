import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import type { Answer, PlaceResult } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { isOnPlace, MOST_PLACES, parsePlaces, PlacesError, READY_SETS } from "../src/places.ts";
import { exaPlace } from "../src/readers.ts";
import { createApp } from "../src/server.ts";
import { judge } from "../src/verdict.ts";
import { places as recorded, setup } from "./helpers.ts";

const RAYCAST = parseName("Raycast");
const MADE_UP = parseName("Zuvaqen");
const page = (result: PlaceResult | undefined) => (result?.state === "answered" ? result.page : undefined);
const read = (name: string, place: string, results: { title: string; url: string }[]) =>
  exaPlace.read({ results }, { name: parseName(name), place }).page;

test("P1 recorded: Raycast is found on producthunt.com, with its link", async () => {
  const answer = await setup().checker.check(RAYCAST, undefined, ["producthunt.com"]);
  const found = page(answer.places?.[0]);
  assert.equal(new URL(found!.url).hostname, "www.producthunt.com");
  assert.match(found!.title, /\bRaycast\b/);
  const note = judge(answer).reasons.find((r) => r.check === "places")!;
  assert.deepEqual([note.level, note.source], ["note", found!.url]);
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
  const server = createApp({ checker, checksPerMinute: 100 });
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

test("P6 when only the first search fails, the second one answers for the place", async () => {
  const answer = await setup({ fail: "exa:500" }).checker.check(RAYCAST, undefined, ["producthunt.com"]);
  assert.equal(answer.places?.[0]?.service, "tavily");
  assert.ok(page(answer.places?.[0]));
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

test("a found page can only weigh under the rule for web pages", async () => {
  const answer = await setup().checker.check(MADE_UP);
  const pages = (n: number): Answer => ({ ...answer, places: Array.from({ length: n }, (_, i) =>
    ({ place: `p${i}.example`, service: "exa", ms: 1, cached: false, state: "answered" as const, page: { title: "Zuvaqen", url: `https://p${i}.example/` } })) });
  assert.equal(judge(pages(4)).label, "Clear");
  assert.equal(judge(pages(5)).label, "Crowded");
});

test("one search per place: in the recorded shared search, two of five places were pushed out", () => {
  const hosts = recorded.crowded.result.body.results.map((r: { url: string }) => new URL(r.url).hostname) as string[];
  const count = (place: string) => hosts.filter((h) => isOnPlace(h, place)).length;
  assert.deepEqual(["play.google.com", "apps.apple.com", "pypi.org", "etsy.com", "producthunt.com"].map(count), [16, 7, 2, 0, 0]);
});
