/** Sentences that a visitor reads must be true and clear. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { NameError, parseName } from "../src/names.ts";
import { LIMITED, needOf } from "../src/needs.ts";
import { placePages, webMentions } from "../src/readers.ts";
import { createApp, NO_KEY, type ShownComparison } from "../src/server.ts";
import { rank } from "../src/shortlist.ts";
import { judge } from "../src/verdict.ts";
import { noCodeSearch, reply, setup } from "./helpers.ts";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const page = read("web/index.html");
const script = read("web/app.ts");
const MADE_UP = parseName("Zuvaqen");

test("T1 pages that use the name are not said to be by others, and the holder's own help site is not among them", async () => {
  const web = (hosts: string[]) => setup({ override: (s) => (s.route_id === "tavily:post:/search" && !s.body.include_domains
    ? reply(200, { results: hosts.map((host, i) => ({ title: `Zuvaqen: part ${i}`, url: `https://${host}/${i}` })) }) : undefined) }).checker.check(MADE_UP);
  const others = judge(await web(["a.example", "b.example", "c.example", "d.example", "e.example"])).reasons.find((r) => r.check === "web")!;
  assert.equal(others.text, '5 websites have a page with exactly this name, for example "Zuvaqen: part 0"');
  assert.equal(others.aside, "The source does not say who runs these pages.");
  const own = judge(await web(["help.zuvaqen.com", "www.zuvaqen.com", "learn.zuvaqen.com", "zuvaqen.com", "docs.zuvaqen.com", "a.example"]));
  assert.ok(!own.reasons.some((r) => /websites? (?:have|write)/.test(r.text)), "one holder counts once");
});

test("T2 a project under the account's name is not said to have the name itself", async () => {
  const { checker } = setup({ override: (s) => (s.body?.include_domains?.[0] === "github.com"
    ? reply(200, { results: [{ title: "dotfiles", url: "https://github.com/zuvaqen/dotfiles" }] }) : s.route_id.startsWith("github:get:/repos/") ? reply(500, null) : noCodeSearch(s)) });
  const reason = judge(await checker.check(MADE_UP)).reasons.find((r) => r.check === "code")!;
  assert.equal(reason.text, "The GitHub account zuvaqen has this name; its project dotfiles has another");
  assert.equal(reason.level, "note");
});

test("T3 a web address is not shown as the title of a page", () => {
  const title = (given: string) => webMentions.read({ results: [{ title: given, url: "https://www.shop.example/zuvaqen" }, { title: "Zuvaqen", url: "https://zuvaqen.example/" }] }, parseName("shop"), needOf("web").ways[0]!).mentions[0]?.title;
  for (const raw of ["https://www.shop.example/zuvaqen", "www.shop.example/zuvaqen?id=1", "shop.example/zuvaqen", ""]) assert.equal(title(raw), "A page on shop.example", raw);
  assert.equal(title("Shop: lamps"), "Shop: lamps");
  const place = placePages.read({ results: [{ title: "https://etsy.com/listing/1/zuvaqen", url: "https://etsy.com/listing/1/zuvaqen" }] }, { name: MADE_UP, place: "etsy.com" }, LIMITED);
  assert.equal(place.page!.title, "A page on etsy.com");
});

test("T3 a customer's page under the name's domain is not called the website that has the name", () => {
  const site = (host: string) => webMentions.read({ results: [{ title: "Zuvaqen", url: `https://${host}/a` }] }, MADE_UP, needOf("web").ways[0]!).site?.title;
  assert.equal(site("happy-shop-123.zuvaqen.app"), undefined);
  assert.equal(site("www.zuvaqen.app"), "zuvaqen.app");
  assert.equal(site("zuvaqen.co.uk"), "zuvaqen.co.uk");
});

test("T4 the comparison and the single view use the same words, and a domain is no holder", async () => {
  const judged = async (name: string, over: Parameters<typeof setup>[0] = {}) => ({ name, verdict: judge(await setup(over).checker.check(parseName(name))) });
  const held = { override: (s: any) => (s.route_id.startsWith("vercel") ? reply(200, { results: s.body.domains.map((domain: string) => ({ domain, available: false })) }) : undefined) };
  const crowded = await judged("Zuvaqen", held);
  const { why } = rank([crowded, crowded]);
  assert.match(why, /zuvaqen\.com cannot be registered, but no page with exactly this name was found/);
  for (const text of [why, rank([await judged("Linear"), await judged("Linear")]).why, page, script.replace(/\bclash\b(?=:|"|\s*\|)/g, "")].map((t) => t.replace(/\/\*\*.*?\*\//gs, ""))) assert.doesNotMatch(text, /clash/i);
  assert.equal(crowded.verdict.cells.domains.word, "Cannot be registered");
  assert.ok(crowded.verdict.reasons.every((r) => r.check !== "domains" || r.word === "Domain"));
});

test("T5 the page says who it is for, invites several names, and claims no more than is true", () => {
  assert.match(page, /About to name a product, app or shop\?/);
  assert.match(page, /<label for="name">Names you are considering/);
  assert.doesNotMatch(page + script, /which service is best|by others|no reader for/);
  assert.match(page, /For code projects and web mentions, Produck’s search offers the services/);
  assert.match(script, /searchedSaid\(row, clock, moment\)/);
  assert.match(read("src/page-lines.ts"), /kept for 10 minutes/);
});

test("T14 nowhere is it claimed that every kind of thing can be checked: websites are looked for, shown, and it is said when there are none", () => {
  for (const file of ["web/index.html", "web/app.ts", "README.md", "docs/DETAILS.md", "PLAN.md"]) {
    assert.doesNotMatch(read(file), /\b(?:any|every|all) kinds? of (?:thing|product|name)|whatever you(?: are|'re) naming|sites (?:that|where) (?:such things|list such)|for anything you/i, file);
  }
  assert.match(read("README.md").replace(/\s+/g, " "), /looks for websites about your kind of thing while it runs.*It does not find every website that matters/);
  assert.match(read("docs/DETAILS.md").replace(/\s+/g, " "), /looks for websites about it.*When it finds none, it says so.*It does not find every website that matters/);
  assert.match(page.replace(/\s+/g, " "), /we look for the websites to check\..*Sometimes we find no site, and then we say so\./);
});

test("T6 markup is refused with a plain sentence and never turned into another name", () => {
  assert.throws(() => parseName("<b>x</b>"), (e) => e instanceof NameError && e.message === 'A name cannot contain "<". Type the plain name.');
  assert.throws(() => parseName(""), (e) => e instanceof NameError && e.message === "Type a name to check.");
  assert.match(page, /<form id="form" novalidate>/, "our own sentence is shown for an empty field");
});

/** What the first screen gets, with or without a key. */
async function firstScreen(withKey = true) {
  const { checker, sent } = setup();
  const server = createApp({ checker: withKey ? checker : undefined, visitorCredits: 0, visitorChecks: 0 });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const shown = await (await fetch(`${base}/saved-comparison.json`)).json() as ShownComparison;
    const check = await fetch(`${base}/api/check?name=Zuvaqen`);
    const run = await fetch(`${base}/saved-run.json`);
    return { shown, sent, saved: JSON.parse(read("runs/saved-comparison.json")), check: { status: check.status, body: await check.json() as any }, run: run.status };
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

test("T12 without a key what is saved stands alone, a name is never checked in pretence, and the way to add a key is told to us only", async () => {
  const { shown, sent, check, run } = await firstScreen(false);
  assert.ok(shown.shortlist.names.length >= 2);
  assert.deepEqual(shown, (await firstScreen()).shown, "the first screen is the same with and without a key");
  assert.deepEqual([check.status, run, sent.length], [503, 200, 0]);
  assert.equal(check.body.error, "Zuvaqen could not be checked now. This says nothing about the name. The reason: this server has no key for the router. Every check goes through Produck’s router.");
  assert.match(NO_KEY, /PRODUCK_API_KEY=your-key npm start$/);
});

test("T7 the first screen shows the saved comparison: with its date, in order, and without asking any service", async () => {
  const { shown, sent } = await firstScreen();
  assert.match(shown.recordedAt, /^20\d\d-\d\d-\d\dT/);
  assert.ok(shown.shortlist.names.length >= 2 && shown.shortlist.why.length > 20);
  assert.equal(sent.length, 0);
  assert.match(script, /Saved comparison, not live\./);
  const saved = JSON.parse(read("runs/saved-comparison.json"));
  for (const answer of saved.answers) {
    assert.ok(answer.ran.every((r: any) => !r.caused), "nothing in it was made to fail");
    for (const repo of answer.checks.code.facts.repos) assert.match(repo.path, new RegExp(`^(\\(account left out\\)|[^/]*${answer.name}[^/]*)/`, "i"), "only accounts that carry the name");
  }
});

test("T9 the comparison says which service answered each check, and which one took over, from the record of that run", async () => {
  const down = { override: (s: any) => (s.route_id === "tavily:post:/search" ? reply(401, {}) : undefined) };
  const [one, two] = await Promise.all([setup().checker.check(MADE_UP), setup(down).checker.check(parseName("Linear"))]);
  const { names } = rank([one, two].map((a) => ({ name: a.name, verdict: judge(a) })));
  const by = (name: string) => names.find((n) => n.name === name)!.cells.web;
  assert.deepEqual([by("Zuvaqen").service, by("Zuvaqen").insteadOf], ["tavily", undefined]);
  assert.deepEqual([by("Linear").service, by("Linear").insteadOf], ["exa", "tavily"]);
  const failed = judge(await setup({ fail: "gleif:500" }).checker.check(MADE_UP)).cells.legal;
  assert.equal(failed.service, undefined, "a service that failed did not answer");

  const { shown, saved } = await firstScreen();
  const answered = saved.answers.flatMap((a: any) => a.ran.filter((r: any) => r.step === "call" && r.outcome === "ok").map((r: any) => r.service));
  assert.deepEqual([...shown.services].sort(), [...new Set(answered)].sort());
  assert.match(script, /\$\{run\.services\.length\} services answered/);
  const typed = ["gleif", "vercel", "companyenrich", "tavily"].filter((s) => (page + script).toLowerCase().includes(s));
  assert.deepEqual(typed, [], "no service is typed in by hand");
});

test("T13 the parts of a route's name stay whole, and are cut only after a slash or a colon", () => {
  const cut = /const route = .*split\((\/.+\/)\)\.map/.exec(script)?.[1];
  assert.equal(cut, "/(?<=[/:])(?=[^/:])/");
  assert.deepEqual("vercel:post:/v1/registrar/domains/search".split(/(?<=[/:])(?=[^/:])/), ["vercel:", "post:/", "v1/", "registrar/", "domains/", "search"]);
  assert.match(readFileSync(new URL("../web/app.css", import.meta.url), "utf8"), /\.route span \{ display: inline-block; max-width: 100%; \}/);
});

test("T10a project whose account is left out reads as a sentence", async () => {
  const saved = JSON.parse(read("runs/saved-comparison.json"));
  const texts = saved.answers.flatMap((a: any) => judge(a).reasons.map((r) => r.text));
  assert.ok(texts.some((t: string) => /^A code project named \w+ is alive, with [\d,]+ stars, last changed/.test(t)));
  assert.ok(!texts.some((t: string) => t.includes("account left out")));
  assert.match(script, /projectName\(r\.path\)/, "in the tile too");
});

test("T11 the saved comparison shows all three verdicts, and says under each name what weighs most", async () => {
  const { shown } = await firstScreen();
  assert.deepEqual(new Set(shown.shortlist.names.map((n) => n.label)), new Set(["No exact match found", "Crowded", "Avoid"]));
  const famous = shown.shortlist.names.find((n) => n.label === "Avoid")!;
  assert.match(famous.reason, new RegExp(`^${famous.name} is already well known: `));
  assert.deepEqual(new Set(shown.shortlist.names.map((n) => n.advice)), new Set(["Take it", "Look closer", "Avoid"]));
});

test("T8 after Check the verdict comes before the places, and is brought into view", () => {
  assert.ok(page.indexOf('id="outcome"') < page.indexOf('id="chosen"'));
  assert.match(script, /scrollIntoView/);
});
