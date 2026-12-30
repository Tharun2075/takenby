/** Names with "&": companies by name, domains in two spellings, and each reason told once. All names are invented. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseName } from "../src/names.ts";
import { spellingsOf } from "../src/names.ts";
import { gapLines, onceEach } from "../src/told.ts";
import { judge, NO_MATCH } from "../src/verdict.ts";
import { creditsFor, reply, type Sent, setup } from "./helpers.ts";

const NAME = parseName("Zuvaqen & Tolvarin");
const [AND, BARE] = ["zuvaqenandtolvarin", "zuvaqentolvarin"];
const paid = (s: Sent) => /^(?:companyenrich|exa|tavily|firecrawl):/.test(s.route_id);
interface World { held?: string[]; companies?: { name: string; domain: string }[]; web?: { title: string; url: string }[] }
const world = ({ held = [], companies = [], web = [] }: World = {}, more: Parameters<typeof setup>[0] = {}) => setup({ ...more, override: (s) => {
  if (s.route_id.startsWith("vercel")) return reply(200, { results: s.body.domains.map((domain: string) => (held.includes(domain) ? { domain, available: false } : { domain, available: true, price: 11, renewalPrice: 11, years: 1, premium: false })) });
  if (s.route_id.startsWith("companyenrich")) return reply(200, { companies });
  if (/^(tavily|exa):/.test(s.route_id)) return reply(200, { results: web });
  if (s.route_id.startsWith("gleif")) return reply(200, { data: [], meta: { pagination: { total: 0 } } });
  if (s.route_id.startsWith("wikipedia")) return reply(404, {});
  if (s.route_id.startsWith("github")) return reply(200, { total_count: 0, items: [] });
  return undefined;
} });

test("O50 the spellings a domain can have: with \"and\", and without it", () => {
  assert.deepEqual(spellingsOf("Zuvaqen & Tolvarin"), [AND, BARE]);
  assert.deepEqual(spellingsOf("Q&Z"), ["qandz", "qz"]);
  assert.deepEqual(spellingsOf("Zuvaqen"), ["zuvaqen"]);
  assert.deepEqual(spellingsOf("Zuvaqen &"), ["zuvaqen"], "nothing is joined");
  for (const typed of ["Zuvaqen++", "Zuvaqen+ & Tolvarin", "名前", "Кофе & Tolvarin"]) assert.deepEqual(spellingsOf(typed), [], typed);
});

test("O51 the company is looked up by its name, and both spellings of the domain are asked for in one call", async () => {
  const { checker, sent } = world({ companies: [{ name: "Zuvaqen & Tolvarin", domain: "zt.example" }, { name: "Zuvaqen and Tolvarin", domain: "zt.test" }, { name: "Somebody", domain: `${AND}.com` }, { name: "Zuvaqen", domain: "zuvaqen.com" }] });
  const { checks } = await checker.check(NAME);
  assert.equal(sent.find((s) => s.route_id.startsWith("companyenrich"))!.query.query, "Zuvaqen & Tolvarin");
  assert.ok(checks.companies.state === "answered");
  assert.deepEqual(checks.companies.facts.companies.map((c) => c.domain), ["zt.example", "zt.test", `${AND}.com`]);
  const asked = sent.filter((s) => s.route_id.startsWith("vercel"));
  assert.equal(asked.length, 1);
  assert.deepEqual(asked[0]!.body.domains.filter((d: string) => d.endsWith(".com")), [`${AND}.com`, `${BARE}.com`]);
  assert.ok(checks.domains.state === "answered");
  assert.equal(checks.domains.facts.spelled, `A domain cannot hold "&", so these spellings were checked: ${AND} and ${BARE}.`);
  const plain = (await world().checker.check(parseName("Zuvaqen"))).checks.domains;
  assert.ok(plain.state === "answered" && plain.facts.spelled === undefined);
});

test("O52 either .com that is gone is a finding, and names which one; the best verdict needs both", async () => {
  const free = judge(await world().checker.check(NAME));
  assert.equal(free.label, NO_MATCH);
  assert.match(free.reason, new RegExp(`${AND}\\.com and ${BARE}\\.com can be registered`));
  for (const gone of [AND, BARE]) {
    const w = world({ held: [`${gone}.com`] });
    const verdict = judge(await w.checker.check(NAME));
    assert.notEqual(verdict.label, NO_MATCH);
    assert.match(verdict.reason, new RegExp(`^${gone}\\.com cannot be registered`));
    assert.match(verdict.cells.domains.text, new RegExp(gone));
    // Longer names are tried for the spelling that is gone.
    assert.ok(w.sent.some((s) => s.route_id.startsWith("vercel") && s.body.domains.includes(`get${gone}.com`)));
  }
  // The same ending in two spellings counts once: three endings make a clash, not two.
  const two = judge(await world({ held: [".io", ".dev"].flatMap((e) => [AND + e, BARE + e]) }).checker.check(NAME));
  assert.equal(two.reasons.find((r) => r.check === "domains")!.level, "note");
});

test("O53 a website on either spelling is the name's own website", async () => {
  for (const label of [AND, BARE]) {
    const { checks } = await world({ web: [{ title: "Home", url: `https://${label}.com/` }] }).checker.check(NAME);
    assert.ok(checks.web.state === "answered");
    assert.equal(checks.web.facts.site?.title, `${label}.com`, label);
  }
});

test("O54 with the budget closed no paid call is made, the free checks answer, and the reason is the budget", async () => {
  const { checker, sent } = world({}, { credits: creditsFor(0) });
  const answer = await checker.check(NAME);
  assert.deepEqual(sent.filter(paid), []);
  assert.ok(answer.checks.domains.state === "answered" && answer.checks.legal.state === "answered");
  assert.ok(answer.checks.companies.state === "failed" && answer.checks.companies.resting);
  assert.doesNotMatch(JSON.stringify(judge(answer).missing), /cannot hold/);
  assert.equal((await checker.cost(NAME)).paid, 2, "the company and the web");
});

test("O55 the reason that a domain cannot hold a sign is given once", async () => {
  const verdict = judge(await world().checker.check(parseName("Zuvaqen+")));
  assert.equal(JSON.stringify([verdict.missing, verdict.notRun, verdict.rest]).match(/cannot hold/g)!.length, 1);
});

test("O56 one line per reason", () => {
  const [one, two] = ["the service took too long", "today's lookups are used up"];
  assert.deepEqual(gapLines([{ what: "Domains", why: one }, { what: "Web mentions", why: two }, { what: "Companies", why: one }]), [`Domains and Companies: ${one}.`, `Web mentions: ${two}.`]);
  assert.deepEqual(gapLines([{ what: "Companies", why: two }, { what: "Domains", why: one, then: "So we asked again" }]), [`Companies: ${two}.`, `Domains: ${one}. So we asked again.`]);
});

test("O56 after its first place on the page a reason is only pointed to", () => {
  const [one, two] = ["the service took too long", "today's lookups are used up (60)"];
  const open = (...texts: string[]) => texts.map((text) => ({ text, folded: false }));
  assert.deepEqual(onceEach(open(
    `Not checked: companies. The reason: ${two}. What it would have found is not known.`, `Reason: ${two}.`, `Nothing was called, because ${two}`, `It failed (${two}). So we do not know.`, two,
    `Reason: ${one}.`, `Domains: ${one}.`, `Reason: ${one}.`, "Nothing to do with it.",
  ), [one, two]), [
    `Not checked: companies. The reason: ${two}. What it would have found is not known.`, "The same reason as above.", "Nothing was called, for the reason above", "It failed (for the reason above). So we do not know.", "The same reason as above.",
    `Reason: ${one}.`, "Domains, for the reason above.", "The same reason as above.", "Nothing to do with it.",
  ]);
  // What stands in a closed fold is not seen, so it is not the first place.
  assert.deepEqual(onceEach([{ text: `Reason: ${one}.`, folded: true }, { text: `Reason: ${one}.`, folded: false }, { text: `Reason: ${one}.`, folded: true }], [one]), [`Reason: ${one}.`, `Reason: ${one}.`, "The same reason as above."]);
});

test("O58 when another reason stands between, the reason is written again, and shortly", () => {
  const [one, two] = ["the service took too long", "today's lookups are used up, so nothing new was asked"];
  const now = (...texts: string[]) => onceEach(texts.map((text) => ({ text, folded: false })), [one, two]);
  assert.deepEqual(now(`Companies: ${two}.`, `Domains: ${one}.`, `Web: nothing was called, because ${two}`, `Reason: ${two}.`, `It failed (${one}).`, one), [
    `Companies: ${two}.`, `Domains: ${one}.`, "Web: nothing was called, because today's lookups are used up", "The same reason as above.", `It failed (${one}).`, "The same reason as above.",
  ]);
  // Two reasons in one text: the later one is the one that "above" would mean.
  assert.deepEqual(now(`The reason: ${two}; ${one}.`, `Reason: ${two}.`, `Reason: ${two}.`), [`The reason: ${two}; ${one}.`, "Reason: today's lookups are used up.", "The same reason as above."]);
  // A reason that is part of another one is not that one.
  assert.deepEqual(onceEach([`Reason: ${one}.`, `Reason: ${one} twice.`].map((text) => ({ text, folded: false })), [one, `${one} twice`]), [`Reason: ${one}.`, `Reason: ${one} twice.`]);
  // The lines of what is missing, under a sentence that gave one of the reasons.
  const lines = (...gaps: { what: string; why: string }[]) => now(`Not checked: companies. The reason: ${two}.`, ...gapLines(gaps)).slice(1);
  assert.deepEqual(lines({ what: "Companies", why: two }, { what: "Domains", why: one }), ["Companies, for the reason above.", `Domains: ${one}.`]);
  assert.deepEqual(lines({ what: "Domains", why: one }, { what: "Companies", why: two }), [`Domains: ${one}.`, "Companies: today's lookups are used up."]);
});

test("O59 the reason for companies stands on its own, and a page that could not be read again is told twice at most", async () => {
  for (const name of ["Zuvaqen+", "Зувакен"]) {
    const { missing } = judge(await world().checker.check(parseName(name)));
    assert.equal(missing.find((m) => m.check === "companies")!.why, "companies are looked up by their domain, and there is none for this name");
  }
  const { checker } = setup({ override: (s) => {
    if ((s.body?.includeDomains ?? s.body?.include_domains)?.[0] === "shelf.example") return reply(200, { results: [{ title: "Zuvaqen", url: "https://shelf.example/zuvaqen" }] });
    return s.route_id.startsWith("firecrawl") || (s.body?.includeDomains?.[0] ?? "").startsWith("shelf.example/") ? reply(500, null) : undefined;
  } });
  const answer = await checker.check(parseName("Zuvaqen"), undefined, ["shelf.example"]);
  const verdict = judge(answer);
  // Beside the advice, and among the reasons with the cause. The website's own tile only says that it was not confirmed.
  assert.equal([verdict.line, verdict.rest, ...verdict.reasons.map((r) => r.text)].join("\n").match(/could not be read again/g)?.length, 2);
  assert.doesNotMatch(readFileSync(new URL("../web/app.ts", import.meta.url), "utf8"), /could not be read again/);
});

test("O57 the page tells the reasons with that code, and the server serves it", () => {
  const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  assert.match(read("web/app.ts"), /gapLines\(/);
  assert.equal(read("web/app.ts").match(/\btellOnce\(/g)!.length, 3, "for one name and for a comparison");
  assert.doesNotMatch(read("web/app.ts"), /" Look yourself: "/, "the sentence before the links says it already");
  assert.match(read("src/server.ts"), /"\/src\/told\.ts"/);
});
