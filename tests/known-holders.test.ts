/** A well-known holder decides the verdict and an unknown project does not; a page is read again in a second way. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { madeFor } from "../src/code-project.ts";
import type { Answer, CallRow } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { judge } from "../src/verdict.ts";
import { reply, repoBody, type Sent, setup } from "./helpers.ts";

/** Real answers of 30 December 2026, kept as the services gave them. */
const real = JSON.parse(readFileSync(new URL("fixtures/known-holders.json", import.meta.url), "utf8"));
const wiki = (title: string, description: string, extract: string, type = "standard") =>
  reply(200, { type, title, description, extract, content_urls: { desktop: { page: `https://en.wikipedia.org/wiki/${title.replaceAll(" ", "_")}` } } });
const isWeb = (s: Sent) => /^(tavily|exa):/.test(s.route_id) && !s.body.includeDomains && !s.body.include_domains;
const isPage = (s: Sent) => s.route_id === "wikipedia:get:/page/summary/{title}";
const titles = (sent: Sent[]) => sent.filter(isPage).map((s) => s.path_params.title);
const asked = (sent: Sent[]) => titles(sent).filter((t: string) => t.includes("("));

/** Everything recorded for one name; what was not recorded finds nothing. */
function recorded(name: string, more: (s: Sent) => unknown = () => undefined, options: Parameters<typeof setup>[0] = {}) {
  const from = real[name];
  return setup({ ...options, override: (s) => more(s) ?? (
    isPage(s) ? (from.pages[s.path_params.title] ? reply(200, from.pages[s.path_params.title]) : reply(404, null))
    : s.route_id.includes("/page/html/") ? reply(404, null)
    : s.route_id.startsWith("github:get:/search") ? reply(200, from.code)
    : s.route_id.startsWith("companyenrich") ? reply(200, from.companies)
    : s.route_id.startsWith("vercel") ? reply(200, { results: s.body.domains.map((domain: string) => ({ domain, available: false })) })
    : isWeb(s) ? reply(200, from.web) : undefined) });
}
const reasons = (a: Answer, check: string) => judge(a).reasons.filter((r) => r.check === check);

test("K1 when the bare name is another subject, an entry titled with the name and its kind is a clear holder", async () => {
  const { checker, sent } = recorded("Basecamp", (s) => (isWeb(s) ? reply(200, { results: [] }) : undefined));
  const answer = await checker.check(parseName("Basecamp"));
  assert.equal(judge(answer).label, "Avoid");
  const [top] = reasons(answer, "encyclopedia");
  assert.deepEqual([top!.level, top!.word], ["strong", "Clearly in use"]);
  assert.match(top!.text, /^Basecamp \(software\), .*37signals.*American web software company/);
  assert.deepEqual(asked(sent), ["Basecamp_(software)"], "it stops at the first that is there");
  assert.ok(answer.ran.some((r) => r.step === "call" && r.part === "meanings" && r.routeId.includes("/page/summary/")), "each is in the record");
});

test("K1 the same for a product whose bare name leads elsewhere, and it counts in any trade", async () => {
  const run = async (page: unknown, title = "Zuvaqen_(company)") => {
    const { checker } = setup({ override: (s) => (!isPage(s) ? (s.route_id.includes("/page/html/") ? reply(404, null) : undefined)
      : s.path_params.title === "Zuvaqen" ? wiki("Folding", "Activity of bending paper", "Folding is an activity. Zuvaqen is a word for it.")
      : s.path_params.title === title ? page : reply(404, null)) });
    return judge(await checker.check(parseName("Zuvaqen")));
  };
  assert.equal((await run(wiki("Zuvaqen (company)", "Maker of boats", "Zuvaqen is a maker of boats."))).label, "Avoid");
  assert.equal((await run(wiki("Zuvaqen (app)", "Drawing app", "Zuvaqen is a drawing app."), "Zuvaqen_(app)")).label, "Avoid");
  // Not a holder of today, not a holder at all, or only a word on somebody else's page.
  assert.notEqual((await run(wiki("Zuvaqen (company)", "Former maker of boats", "Zuvaqen was a maker of boats."))).label, "Avoid");
  assert.notEqual((await run(wiki("Paper River", "River in Asia", "The Paper River is a river in Asia."))).label, "Avoid");
  assert.notEqual((await run(wiki("Zuvaqen", "Topics referred to by the same term", "Zuvaqen may refer to:", "disambiguation"))).label, "Avoid");
});

test("K1 it is asked only when the plain page and its list say nothing of a holder", async () => {
  const invented = setup({ override: (s) => (isPage(s) ? reply(404, null) : undefined) });
  await invented.checker.check(parseName("Zuvaqen"));
  assert.deepEqual(asked(invented.sent), []);
  const listed = setup();
  await listed.checker.check(parseName("Linear"));
  assert.deepEqual(asked(listed.sent), []);
  const word = setup({ override: (s) => (isPage(s) && s.path_params.title === "Zuvaqen" ? wiki("Zuvaqen", "Kind of moss", "Zuvaqen is a kind of moss.") : isPage(s) || s.route_id.includes("/page/html/") ? reply(404, null) : undefined) });
  const answer = await word.checker.check(parseName("Zuvaqen"));
  assert.deepEqual(asked(word.sent), ["Zuvaqen_(software)", "Zuvaqen_(company)", "Zuvaqen_(app)"]);
  assert.notEqual(judge(answer).label, "Avoid", "an ordinary word stays one");
  assert.equal(judge(answer).restsOn, 6);
});

test("K1 when it cannot be asked, the check is not complete", async () => {
  const { checker } = setup({ override: (s) => (isPage(s) && s.path_params.title === "Zuvaqen" ? wiki("Zuvaqen", "Kind of moss", "Zuvaqen is a kind of moss.")
    : isPage(s) ? reply(500, null) : s.route_id.includes("/page/html/") ? reply(404, null) : s.body?.contents ? reply(500, null) : undefined) });
  const verdict = judge(await checker.check(parseName("Zuvaqen")));
  assert.equal(verdict.restsOn, 5);
  assert.match(verdict.missing[0]!.why, /could not be read/);
});

test("K2 an encyclopedia page with such a title in the web results is the same evidence, also on a copy of it", async () => {
  // The encyclopedia itself leads nowhere here.
  const { checker } = recorded("Basecamp", (s) => (isPage(s) && s.path_params.title.includes("(") ? reply(404, null) : undefined));
  const answer = await checker.check(parseName("Basecamp"));
  assert.equal(answer.checks.web.state === "answered" && answer.checks.web.facts.entry?.title, "Basecamp (company)");
  const [top] = reasons(answer, "web");
  assert.equal(top!.level, "strong", "with the company on the name's .com it is one clear holder");
  assert.match(top!.text, /encyclopedia page titled "Basecamp \(company\)"/);
  assert.equal(judge(answer).label, "Avoid");
});

test("K3 a name that several directories list as a product, with its company on the name's .com, is clearly in use", async () => {
  const answer = await recorded("Framer").checker.check(parseName("Framer"));
  const [top] = reasons(answer, "web");
  assert.equal(top!.level, "strong");
  assert.match(top!.text, /^5 websites list a product or company with this name, for example "Framer company information/);
  assert.equal(judge(answer).label, "Avoid");
  assert.equal(judge(answer).reasons[0]!.check, "companies", "the company on the .com leads");

  const without = await recorded("Framer", (s) => (s.route_id.startsWith("companyenrich") ? reply(200, { companies: [] }) : undefined)).checker.check(parseName("Framer"));
  assert.notEqual(judge(without).label, "Avoid", "pages alone are no clear holder");
});

test("K3 an ordinary word with a company on its .com is not made strong by it", () => {
  const run = JSON.parse(readFileSync(new URL("../runs/saved-run.json", import.meta.url), "utf8"));
  assert.equal(judge(run.lines.at(-1).answer).label, "Crowded");
});

const project = (stars: number, over: object = {}) => ({ override: (s: Sent) => (s.route_id === "github:get:/search/repositories"
  ? reply(200, { total_count: 1, items: [{ name: "zuvaqen", description: "Folding", ...repoBody({ full_name: "someone/zuvaqen", html_url: "https://github.com/someone/zuvaqen", stargazers_count: stars }), ...over }] }) : undefined) });

test("K4 a project with almost no stars is a note that says so, and never makes a name crowded", async () => {
  for (const stars of [0, 1, 4]) {
    const verdict = judge(await setup(project(stars)).checker.check(parseName("Zuvaqen")));
    assert.equal(verdict.label, "A few exact uses", `${stars} stars`);
    const [code] = verdict.reasons.filter((r) => r.check === "code");
    assert.deepEqual([code!.level, code!.word], ["note", "Note"]);
    assert.match(code!.text, new RegExp(`^someone/zuvaqen, a code project with this name, is alive, with ${stars} stars?, last changed 2026-12-01; too few stars to count against the name$`));
  }
  assert.equal(judge(await setup(project(5)).checker.check(parseName("Zuvaqen"))).label, "Crowded");
});

test("K4 it leaves the other findings as they are", async () => {
  const { override } = project(0);
  const verdict = judge(await setup({ override: (s) => override(s) ?? (s.route_id.startsWith("vercel") ? reply(200, { results: s.body.domains.map((domain: string) => ({ domain, available: false })) }) : undefined) }).checker.check(parseName("Zuvaqen")));
  assert.equal(verdict.line, "Look closer. zuvaqen.com cannot be registered, and only one small use was found: someone/zuvaqen, a code project with this name, is alive, with 0 stars, last changed 2026-12-01; too few stars to count against the name.");
  assert.ok(verdict.reasons.filter((r) => r.level === "clash").every((r) => r.check === "domains"));
});

test("K5 the name's API in some language is made for the name", () => {
  for (const about of ["Zuvaqen API in Go", "Zuvaqen API client for Node and browsers.", "Zuvaqen Web API for Python", "A simple PHP package for sending messages to Zuvaqen, with a focus on ease of use"]) {
    assert.ok(madeFor(about, "zuvaqen-go/zuvaqen", "Zuvaqen"), about);
  }
  for (const about of ["Zuvaqen API", "Zuvaqen API in the cloud", "API in Go", "A package for sending parcels"]) assert.ok(!madeFor(about, "someone/zuvaqen", "Zuvaqen"), about);
});

test("K6 another record in the company list is called a record, because it may be the same company", async () => {
  const { checker } = setup({ override: (s) => (s.route_id.startsWith("companyenrich")
    ? reply(200, { companies: [{ name: "Zuvaqen", domain: "zuvaqen.com" }, { name: "Zuvaqen", domain: "zuvaqen.net" }] }) : undefined) });
  const [company] = reasons(await checker.check(parseName("Zuvaqen")), "companies");
  assert.equal(company!.text, "The company Zuvaqen is on zuvaqen.com, and 1 more company record has the name");
});

// ---- Reading a found page again ------------------------------------------

const PAGE_URL = "https://github.com/someone/zuvaqen";
const found = (s: Sent) => (s.route_id === "github:get:/search/repositories" ? project(12).override(s) : undefined);
const reads = (s: Sent) => s.route_id.startsWith("exa") && s.body.includeDomains?.[0] === "github.com/someone/zuvaqen";
const again = (results: object[]) => (s: Sent) => found(s) ?? (reads(s) ? reply(200, { results }) : undefined);
const good = [{ title: "GitHub - someone/zuvaqen: Folding", url: PAGE_URL, text: "# zuvaqen" }];
const lookedAt = async (override: (s: Sent) => unknown, fail = "firecrawl:500") => {
  const { checker, sent } = setup({ override, fail });
  const answer = await checker.check(parseName("Zuvaqen"), undefined, ["github.com"]);
  return { answer, sent, place: answer.places![0]!, calls: answer.ran.filter((r): r is CallRow => r.step === "call" && r.part === "readback") };
};

test("R1 when the page cannot be read again, the next service of the same search reads it", async () => {
  const { answer, place, calls, sent } = await lookedAt(again(good));
  assert.deepEqual(calls.map((c) => [c.service, c.outcome, c.attempts.length, c.switchedFrom, c.caused]), [["firecrawl", "server_error", 2, undefined, true], ["exa", "ok", 1, "firecrawl", undefined]]);
  assert.deepEqual(place.state === "answered" && place.readBack, { state: "answered", works: true });
  assert.match(place.how, /To see whether the link works, firecrawl was asked to read the page again\. It failed \(the service had an error \(500\); we caused it\), so exa read it\.$/);
  assert.equal(sent.find(reads)!.body.contents.maxAgeHours, 0, "a fresh copy is asked for");
  assert.ok(judge(answer).reasons.some((r) => r.check === "places" && r.level === "clash"));
});

test("R2 only the same address with the name on it counts, and finding nothing proves nothing", async () => {
  for (const [results, wanted] of [
    [[], "failed"], [[{ title: "someone/other", url: "https://github.com/someone/other" }], "failed"],
    [[{ title: "Something else", url: PAGE_URL }], "no"],
  ] as const) {
    const { place } = await lookedAt(again([...results]));
    const back = place.state === "answered" ? place.readBack! : null;
    assert.equal(back!.state !== "answered" ? back!.state : back!.works ? "yes" : "no", wanted, JSON.stringify(results));
  }
});

test("R3 when every service fails, the place's own line and the verdict say so", async () => {
  const { answer, place } = await lookedAt(again(good), "firecrawl:500,exa:500");
  assert.match(place.how, /firecrawl was asked to read the page again\. It failed \(the service had an error \(500\); we caused it\), and so did exa \(the service had an error \(500\); we caused it\)\. So we do not know whether the link works\.$/);
  const { rest, reasons: all } = judge(answer);
  assert.match(rest, /All 6 checks answered\. The page found on github\.com could not be read again\.$/);
  assert.ok(all.every((r) => r.check !== "places" || r.level === "note"));
});

test("R4 a website that could not be checked is said beside the six checks", async () => {
  const { checker } = setup({ fail: "exa:500,tavily:500", override: (s) => (isWeb(s) ? reply(200, { results: [] }) : undefined) });
  const { line, rest } = judge(await checker.check(parseName("Zuvaqen"), undefined, ["etsy.com", "pypi.org"]));
  assert.match(line, /, etsy\.com and pypi\.org could not be checked\.$/);
  assert.match(rest, /checks answered in full\.$/);
});

test("R5 a route that needs an account is not said of the whole service", async () => {
  const { answer } = await lookedAt(again(good));
  const search = answer.ran.find((r) => r.step === "search" && r.part === "readback")!;
  const closed = search.step === "search" ? search.passedOver.filter((p) => p.routeId.startsWith("tavily:")) : [];
  assert.ok(closed.length > 0);
  assert.ok(closed.every((p) => !/^needs an account/.test(p.why)));
  assert.ok(closed.some((p) => p.why === "this route of theirs needs an account; others of the same service may not"));
});
