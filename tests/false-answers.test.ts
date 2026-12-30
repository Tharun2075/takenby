/** Answers that looked right and were not. */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FactsOf } from "../src/facts.ts";
import { mentions, parseName, sameName } from "../src/names.ts";
import { LIMITED } from "../src/needs.ts";
import { placePages } from "../src/readers.ts";
import { judge, NO_MATCH } from "../src/verdict.ts";
import { reply, type Sent, setup } from "./helpers.ts";

test("N1 letters that a domain spells in another way are kept, not dropped", () => {
  for (const [typed, label] of [["Søren", "soren"], ["Straße", "strasse"], ["Łódź", "lodz"], ["Æther", "aether"], ["Đuro", "duro"], ["Œuvre", "oeuvre"], ["Þór", "thor"], ["Café", "cafe"], ["AC-DC", "acdc"]] as const) {
    assert.equal(parseName(typed).slug, label, typed);
  }
  assert.ok(sameName("Strasse", "Straße"));
});

test("N2 a name with letters or signs that a domain cannot hold gets no domain check, and is told so", async () => {
  for (const typed of ["C++", "C#", "AT&T", "Кофе", "Cafe名"]) assert.equal(parseName(typed).slug, "", typed);
  const { checker, sent } = setup();
  const { checks } = await checker.check(parseName("C++"));
  assert.ok(checks.domains.state === "failed");
  assert.equal(checks.domains.why, 'a domain cannot hold "+", so no domain was checked');
  assert.ok(!sent.some((s) => s.route_id.startsWith("vercel")));
});

test("N3 C++ is not C, and a text about C does not mention C++", () => {
  assert.ok(!sameName("C++", "C"));
  assert.ok(!sameName("C#", "C++"));
  assert.ok(sameName("c++", "C++"));
  assert.ok(!mentions("The C language", "C++"));
  assert.ok(mentions("Learn C++ today", "C++"));
});

test("N4 a page that is not found under small letters is asked for once more in title case", async () => {
  const titles: string[] = [];
  const summary = (title: string) => reply(200, { type: "standard", title, description: "Question site for programmers", extract: `${title} is a website for programmers.`, content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/X" } } });
  const override = (s: Sent) => {
    if (s.route_id !== "wikipedia:get:/page/summary/{title}") return undefined;
    titles.push(s.path_params.title);
    return s.path_params.title === "Acme_Overflow" ? summary("Acme Overflow") : reply(404, {});
  };
  const { checker } = setup({ override });
  const entry = async (typed: string) => {
    const { encyclopedia } = (await checker.check(parseName(typed))).checks;
    return encyclopedia.state === "answered" ? encyclopedia.facts.entry?.title : undefined;
  };
  assert.equal(await entry("acme overflow"), "Acme Overflow");
  assert.deepEqual(titles, ["acme_overflow", "Acme_Overflow"]);
  assert.equal(await entry("Acme Overflow"), "Acme Overflow");
  assert.equal(titles.length, 2, "its saved answer is used");
  await entry("ACME overflow");
  assert.equal(titles[2], "ACME_overflow", "another way of typing is asked for itself");
  titles.length = 0;
  assert.equal(await entry("zuvaqen"), undefined);
  assert.deepEqual(titles, ["zuvaqen"], "the first letter alone makes no other page");
});

test("N5 no failed check, whichever it is, ever gives the best verdict", async () => {
  assert.equal(judge(await setup().checker.check(parseName("Zuvaqen"))).label, NO_MATCH);
  for (const route of ["gleif", "wikipedia:get:/page/summary", "companyenrich", "vercel"]) {
    const { checker } = setup({ override: (s) => (s.route_id.startsWith(route) ? reply(401, {}) : undefined) });
    assert.equal(judge(await checker.check(parseName("Zuvaqen"))).label, null, route);
  }
});

test("N6 a site's own search page is no page about the name, and the query part of an address does not count", () => {
  const found = (url: string, title = "Zuvaqen") => placePages.read({ results: [{ title, url }] }, { name: parseName("Zuvaqen"), place: "etsy.com" }, LIMITED);
  for (const url of ["https://www.etsy.com/search?q=zuvaqen", "https://www.etsy.com/search/zuvaqen", "https://www.etsy.com/market?query=zuvaqen", "https://www.etsy.com/s?k=zuvaqen"]) {
    assert.equal(found(url).page, null, url);
  }
  assert.equal(found("https://www.etsy.com/listing/1/lamp?ref=zuvaqen", "Lamp").page, null);
  assert.equal(found("https://www.etsy.com/shop/zuvaqen?ref=1").exact, true);
});

test("N7 when the encyclopedia could not be asked, web pages about what may be a common word are only a note", async () => {
  const results = Array.from({ length: 6 }, (_, i) => ({ title: `Zuvaqen: part ${i}`, url: `https://site${i}.example/` }));
  const override = (failing: boolean) => (s: Sent) => {
    if (failing && s.route_id.startsWith("wikipedia")) return reply(401, {});
    return s.route_id === "tavily:post:/search" && !s.body.include_domains ? reply(200, { results }) : undefined;
  };
  const level = async (failing: boolean) => judge(await setup({ override: override(failing) }).checker.check(parseName("Zuvaqen"))).reasons.find((r) => r.check === "web")!.level;
  assert.equal(await level(false), "clash");
  assert.equal(await level(true), "note");
});

test("N8 a badly written web address costs at most its own answer", async () => {
  const bad = "https://%zz/%E0%A4%A";
  const poison = (value: unknown): unknown =>
    typeof value === "string" ? (/^https?:/.test(value) ? bad : value)
    : Array.isArray(value) ? value.map(poison)
    : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, poison(v)])) : value;
  for (const service of ["gleif", "wikipedia", "companyenrich", "github", "tavily", "vercel"]) {
    const plain = setup();
    const answers = new Map<string, unknown>();
    await plain.checker.check(parseName("Linear"));
    for (const s of plain.sent) answers.set(s.route_id, plain.answerTo(s));
    const { checker } = setup({ override: (s) => (s.route_id.startsWith(service) ? poison(answers.get(s.route_id)) : undefined) });
    const answer = await checker.check(parseName("Linear"));
    assert.ok(judge(answer).line.length > 0, service);
    assert.equal(Object.values(answer.checks).filter((c) => c.state === "answered").length >= 5, true, service);
  }
});

test("N9 .in is not asked and is said to be not checked", async () => {
  const { checker, sent } = setup();
  const answer = await checker.check(parseName("Zuvaqen"));
  assert.ok(!sent.filter((s) => s.route_id.startsWith("vercel")).some((s) => JSON.stringify(s.body).includes(".in\"")));
  const { domains } = (answer.checks.domains as { facts: FactsOf["domains"] }).facts;
  assert.ok(!domains.some((d) => d.domain.endsWith(".in")));
  assert.ok(judge(answer).notChecked.some((line) => line.startsWith(".in domains are not checked")));
});

test("N10 beside the link it is said that India's trademark search asks for a code", async () => {
  const { trademarks } = judge(await setup().checker.check(parseName("Zuvaqen")));
  assert.match(trademarks.find((t) => t.title === "India")!.note!, /one-time code, so we did not check it/);
});
