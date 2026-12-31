/** The words beside each finding: a stranger must not read them as a mistake. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { madeFor } from "../src/code-project.ts";
import type { Answer, RepoFacts } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { passedSaid } from "../src/page-lines.ts";
import { rank } from "../src/shortlist.ts";
import { judge } from "../src/verdict.ts";
import { places as recordedPlaces, reply, setup } from "./helpers.ts";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const page = read("web/index.html");
const script = read("web/app.ts");

/** The made-up name, checked by the whole pipeline, with some facts put in. */
async function checked(change: (a: Answer) => void = () => {}): Promise<Answer> {
  const answer = await setup().checker.check(parseName("Zuvaqen"));
  change(answer);
  return answer;
}
const project = (a: Answer, about: string, path = "someone/zuvaqen", over: Partial<RepoFacts> = {}) => {
  const details: RepoFacts = { path, url: `https://github.com/${path}`, stars: 1585, pushedAt: "2026-12-01T00:00:00Z", archived: false, life: "alive", about, ...over };
  if (a.checks.code.state === "answered") a.checks.code.facts.repos.push({ path, url: details.url, sameRepoName: true, details });
  a.followUps.repo ??= { state: "answered", ...details };
};
const company = (a: Answer, name = "Zuvaqen", domain = "zuvaqen.com") => {
  if (a.checks.companies.state === "answered") a.checks.companies.facts.companies.push({ name, domain, url: `https://${domain}` });
};
const mainEntry = (a: Answer) => {
  if (a.checks.encyclopedia.state === "answered") a.checks.encyclopedia.facts.entry = { title: "Zuvaqen", url: "https://en.wikipedia.org/wiki/Zuvaqen", kind: "organisation", description: "Audio streaming service", exact: true };
};
const listed = (a: Answer, ...titles: [title: string, description: string, exact: boolean][]) => {
  a.followUps.meanings = { state: "answered", page: { title: "Zuvaqen (disambiguation)", url: "https://en.wikipedia.org/wiki/Zuvaqen_(disambiguation)" }, more: 0,
    shown: titles.map(([title, description, exact]) => ({ title, description, exact, tech: true, past: false, url: null })) };
};
const heldDomains = (a: Answer, ...endings: string[]) => {
  if (a.checks.domains.state === "answered") for (const d of a.checks.domains.facts.domains) if (endings.some((e) => d.domain.endsWith(`.${e}`))) d.state = "held";
};
const CLEAR = "No page with exactly this name was found in the checks that answered, and zuvaqen.com can be registered.";
const words = (a: Answer) => judge(a).reasons.map((r) => [r.check, r.word]);

test("J1 a project is made for the name only when its own description says so", () => {
  for (const about of ["A Go wrapper for the Zuvaqen Web API", "Unofficial desktop app of Zuvaqen", "Zuvaqen clone in React", "Zuvaqen API wrapper", "A client library for Zuvaqen.",
    "Dark theme for Zuvaqen", "plugins for zuvaqen and others", "An open source clone of Zuvaqen"]) assert.ok(madeFor(about, "someone/zuvaqen", "Zuvaqen"), about);
  for (const about of ["", "Zuvaqen is a library for folding paper", "Zuvaqen HTTP client", "Zuvaqen theme", "A library for zuvaqen segmentation in images", "A client for mail", "Source code for Zuvaqen",
    "Wrapper for Zuvaqenium", "Fast build tool"]) assert.ok(!madeFor(about, "someone/zuvaqen", "Zuvaqen"), about);
  assert.ok(!madeFor("SDK for Zuvaqen", "zuvaqen/zuvaqen", "Zuvaqen"), "the holder's own account");
});

test("J1 such a project is no holder, makes no verdict stronger, and points at the holder", async () => {
  const alone = judge(await checked((a) => project(a, "A Go wrapper for the Zuvaqen Web API")));
  assert.equal(alone.label, "A few exact uses", "1,585 stars do not make it a strong holder");
  assert.deepEqual([alone.reasons[0]!.word, alone.reasons[0]!.level], ["Not a holder", "note"]);
  assert.match(alone.reasons[0]!.text, /^someone\/zuvaqen is made for Zuvaqen, by its own description: “A Go wrapper for the Zuvaqen Web API”/);
  const both = judge(await checked((a) => { project(a, "A Go wrapper for the Zuvaqen Web API"); company(a); }));
  assert.equal(both.label, "Crowded");
  assert.match(both.reasons.find((r) => r.check === "code")!.text, /It points at the holder, zuvaqen\.com$/);
});

test("J1 another project with the name is still found beside it, and is called a code project with this name", async () => {
  const verdict = judge(await checked((a) => { project(a, "A wrapper for Zuvaqen"); project(a, "Fast build tool", "other/zuvaqen", { stars: 12 }); a.followUps.repo = null; }));
  const code = verdict.reasons.filter((r) => r.check === "code");
  assert.deepEqual(code.map((r) => r.word), ["In use", "Not a holder"]);
  assert.match(code[0]!.text, /^other\/zuvaqen, a code project with this name, is alive, with 12 stars/);
  assert.doesNotMatch(JSON.stringify(verdict.reasons.map((r) => r.word)), /strong|weak/i);
});

test("J1 the description comes from the code host's own answers", async () => {
  const repo = { name: "zuvaqen", full_name: "someone/zuvaqen", html_url: "https://github.com/someone/zuvaqen", stargazers_count: 1585, pushed_at: "2026-12-01T00:00:00Z", archived: false, description: "A Go wrapper for the Zuvaqen Web API" };
  const { checker } = setup({ override: (s) => (s.route_id === "github:get:/search/repositories" ? reply(200, { total_count: 1, items: [repo] }) : undefined) });
  assert.equal(judge(await checker.check(parseName("Zuvaqen"))).reasons.find((r) => r.check === "code")!.word, "Not a holder");
});

test("J2 the company on the name's own .com is never put below a code project", async () => {
  const verdict = judge(await checked((a) => { project(a, "Fast build tool"); company(a); }));
  assert.deepEqual(verdict.reasons.slice(0, 2).map((r) => [r.check, r.word]), [["companies", "Clearly in use"], ["code", "Clearly in use"]]);
  assert.equal(verdict.label, "Avoid");
  assert.equal(judge(await checked((a) => company(a))).label, "Crowded", "alone it is what it was");
  const elsewhere = judge(await checked((a) => { project(a, "Fast build tool"); company(a, "Zuvaqen", "zuvaqen-boats.com"); }));
  assert.equal(elsewhere.reasons.find((r) => r.check === "companies")!.word, "In use");
});

test("J2 the leading holder comes first: the main entry, then the company on .com, then the others", async () => {
  const all = await checked((a) => { project(a, "Fast build tool"); company(a); mainEntry(a); heldDomains(a, "com"); listed(a, ["Zuvaqen Cloud", "a hosting company", false]); });
  assert.deepEqual(words(all), [["encyclopedia", "Clearly in use"], ["companies", "Clearly in use"], ["code", "Clearly in use"], ["domains", "Domain"]], "a longer name helps nobody beside them");
});

test("J2 a longer name is no reason, and the firm on the .com is named once, with its trade", async () => {
  const verdict = judge(await checked((a) => { company(a, "Zuvaqen Technologies"); listed(a, ["Zuvaqen Technologies", "telecommunications company", false], ["Zuvaqen (dating app)", "", true]); }));
  assert.deepEqual(verdict.reasons.map((r) => r.text), ["Zuvaqen Technologies is on zuvaqen.com: telecommunications company", "Zuvaqen (dating app)"]);
  assert.deepEqual(verdict.reasons.map((r) => r.word), ["Clearly in use", "Clearly in use"]);
  const alone = judge(await checked((a) => listed(a, ["Zuvaqen Cloud", "a hosting company", false])));
  assert.deepEqual([alone.reasons, alone.cells.encyclopedia.word], [[], "Longer name"], "it stays in its tile");
});

test("J2 the strongest come first, whatever check they are from, and remarks that decide nothing stay in their tiles",async () => {
  const verdict = judge(await checked((a) => { project(a, "Fast build tool"); heldDomains(a, "com", "io"); if (a.checks.legal.state === "answered") a.checks.legal.facts.entities.push({ name: "ZUVAQEN LTD", lei: "X", active: false, country: "GB", url: "https://x.example/" }); }));
  assert.deepEqual(verdict.reasons.map((r) => r.level), ["strong", "clash"]);
  assert.match(verdict.cells.legal.text, /no longer an active one/);
  assert.match(verdict.cells.domains.text, /zuvaqen\.io/);
  assert.match(script, /reasons\.slice\(0, MOST_SHOWN\)/);
  assert.match(script, /reasons\.slice\(MOST_SHOWN\)/);
  assert.match(script, /"details"/);
});

test("J3 three known kinds of name read well: a firm, an ordinary word, an invented name", async () => {
  const firm = judge(await checked((a) => { mainEntry(a); company(a); project(a, "A Go wrapper for the Zuvaqen Web API"); heldDomains(a, "com"); }));
  assert.deepEqual([firm.line, firm.rest], ["Avoid. Zuvaqen is already well known: Audio streaming service.", "All 6 checks answered."]);
  assert.deepEqual(firm.reasons.map((r) => r.word), ["Clearly in use", "Clearly in use", "Domain"], "somebody's helper project is not beside a famous holder");
  const ordinary = judge(await checked((a) => {
    if (a.checks.encyclopedia.state === "answered") a.checks.encyclopedia.facts.entry = { title: "Zuvaqen", url: "https://en.wikipedia.org/wiki/Zuvaqen", kind: "word", description: "Volcanic glass", exact: true };
    company(a, "Zuvaqen", "zuvaqen.shop");
  }));
  assert.deepEqual([ordinary.line, ordinary.reasons.map((r) => r.word)], ["Look closer. The company Zuvaqen is on zuvaqen.shop.", ["In use", "Note"]]);
  assert.equal(judge(await checked()).line, `No exact page found. ${CLEAR}`);
});

const named = (name: string, answer: Answer) => ({ name, verdict: judge(answer) });
test("J4 a comparison says first whether any name is clear, and does not praise and warn in one breath", async () => {
  const clear = named("One", await checked());
  const avoid = named("Bad", await checked(mainEntry));
  const crowded = named("Two", await checked((a) => company(a, "Zuvaqen", "zuvaqen.shop")));
  const few = named("Few", await checked((a) => project(a, "", undefined, { life: "abandoned", stars: 0 })));
  assert.equal(rank([avoid, clear]).why, `One has weaker conflicts than Bad. One: ${CLEAR} Bad: Zuvaqen is already well known: Audio streaming service.`);
  assert.equal(rank([clear, { ...clear, name: "Too" }, avoid]).why, `One and Too are level, with weaker conflicts than Bad: ${CLEAR}`);
  assert.equal(rank([avoid, crowded]).why, "Two has weaker conflicts than Bad. Two: The company Zuvaqen is on zuvaqen.shop. Bad: Zuvaqen is already well known: Audio streaming service.");
  assert.match(rank([crowded, few]).why, /^Few has weaker conflicts than Two\. Few: Only one small use was found: someone\/zuvaqen, a code project/);
  assert.match(rank([avoid, { ...avoid, name: "Bad2" }]).why, /^Bad and Bad2 are level: Zuvaqen is already well known/);
  for (const { why } of [rank([avoid, clear]), rank([avoid, crowded]), rank([crowded, few])]) assert.doesNotMatch(why, /comes first|main point|good choice/);
});

test("J5 the small sentences", async () => {
  const domains = judge(await checked((a) => heldDomains(a, "com", "io", "dev"))).cells.domains;
  assert.equal(domains.text, "zuvaqen.com, zuvaqen.dev and zuvaqen.io cannot be registered");
  const two = judge(await checked((a) => listed(a, ["Zuvaqen (app)", "a messenger", true], ["Zuvaqen (software)", "a build tool", true]))).cells.encyclopedia;
  assert.match(two.text, /, and this check found 1 more use$/);
  const pages = judge(await checked((a) => {
    if (a.checks.web.state === "answered") a.checks.web.facts.mentions = Array.from({ length: 6 }, (_, i) => ({ title: `Zuvaqen: ${i}`, url: `https://s${i}.example/` }));
  })).reasons.find((r) => r.check === "web")!;
  assert.deepEqual([pages.text, pages.aside], ['6 websites have a page with exactly this name, for example "Zuvaqen: 0"', "The source does not say who runs these pages."]);
  assert.match(script, /aside/, "what nobody can act on is in the fold");
  assert.doesNotMatch(page, /which one is least taken/, "the page does not promise a winner");
  assert.doesNotMatch(page + script + read("README.md") + read("docs/DETAILS.md"),/best choice|Strong holder|Weak holder|rests on|we have no reader/);
});

test("J5 a finding on a visitor's own website has one label", async () => {
  const place = recordedPlaces.raycast;
  const { checker } = setup({ override: (s) => (s.body?.include_domains?.[0] === "producthunt.com" ? place : undefined) });
  const reason = judge(await checker.check(parseName("Raycast"), undefined, ["producthunt.com"])).reasons.find((r) => r.check === "places")!;
  assert.match(reason.text, /^producthunt\.com, which you added, has a page for exactly this name, "/);
  assert.equal(reason.word, "In use");
});

test("J5 saved runs are shown in today's words", () => {
  for (const file of ["saved-run.json", "caused-failure.json", "saved-comparison.json"]) assert.doesNotMatch(read(`runs/${file}`), /no reader for this service/, file);
  const said = (why: string) => passedSaid([{ routeId: "a:get:/x", why }]);
  assert.deepEqual(said("needs an account we have not connected"), said("this route of theirs needs an account; others of the same service may not"));
  assert.match(said("needs an account we have not connected")[0]!, /others of the same service may not: a$/);
  assert.deepEqual([script.match(/passedOver/g)?.length, script.match(/passedSaid\(row\.passedOver\)/g)?.length, script.match(/passedBefore\(row\)/g)?.length], [1, 1, 1], "wherever a reason is shown");
});

const how = async (place: string, options: Parameters<typeof setup>[0] = {}) => (await setup(options).checker.check(parseName("Raycast"), undefined, [place])).places![0]!.how;
test("J6 each place says in one sentence what the search offered and what was taken", async () => {
  assert.match(await how("github.com"), /^Produck's search offered \d+ services, we took github, the site's own\. Searched during this check\.$/);
  assert.match(await how("producthunt.com"), /^Produck's search offered \d+ services, we took tavily, the first one that fits: a web search limited to this site\. Searched during this check\.$/);
  assert.match(await how("replicate.com"), /we took replicate, the site's own\..* It failed \(.*401.*\), so tavily answered, with a web search limited to this site\.$/);
  assert.match(await how("producthunt.com", { fail: "tavily:500" }), /we took tavily,.* It failed \(.*500.*; we caused it\), so exa answered, with a web search limited to this site\.$/);
  assert.match(await how("producthunt.com", { fail: "tavily:500,exa:500" }), /we took tavily,.* It failed \(.*\), and so did exa \(.*\)\.$/);
  assert.match(script, /result\.how/, "without opening anything");
});

test("J6 a saved answer does not claim a search in this run, and no usable service is said plainly", async () => {
  const { checker } = setup();
  await checker.check(parseName("Raycast"), undefined, ["producthunt.com"]);
  const again = await checker.check(parseName("Raycast"), undefined, ["producthunt.com"]);
  assert.equal(again.places![0]!.how, "A saved answer from tavily, at most a day old, so nothing was searched or called for it now.");
  assert.match(await how("producthunt.com", { fail: "search:500" }), /^Produck's search failed: the service had an error \(500\), so we took exa, which is written in our code: a web search limited to this site\.$/);
});

test("J7 the page offers no site of its own: the sites come from the visitor's words or hand", () => {
  assert.doesNotMatch(read("web/index.html"), /id="sets"|Add places/);
  assert.match(script, /kindInput\.value = example\.kind;/, "the example takes its words from a saved run");
});
