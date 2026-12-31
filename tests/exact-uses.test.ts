/** "No exact match found" may be said only when no answer holds an exact use of the name. */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import type { Answer, CallRow } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { needOf } from "../src/needs.ts";
import { noCompany, noPage, noProject, sayKind, webRead } from "../src/page-lines.ts";
import { projectAt } from "../src/place-rule.ts";
import { codeProjects } from "../src/readers.ts";
import { rank } from "../src/shortlist.ts";
import { gapLines } from "../src/told.ts";
import { FEW_USES, judge, NO_MATCH } from "../src/verdict.ts";
import { reply, repoBody, type Sent, setup } from "./helpers.ts";

const NAME = parseName("zuva_qen");
const isWeb = (s: Sent) => /^(tavily|exa):/.test(s.route_id) && !s.body.includeDomains && !s.body.include_domains;
const page = (n: number, title = `zuva_qen: page ${n}`) => ({ title, url: `https://site${n}.example/a` });
const run = (results: object[], more: (s: Sent) => unknown = () => undefined) =>
  setup({ override: (s) => more(s) ?? (isWeb(s) ? reply(200, { results }) : undefined) }).checker.check(NAME);

test("Z1 a few pages that use exactly the name are said in the verdict, with their number and links", async () => {
  const three = judge(await run([page(1), page(2), page(3), page(4, "Something else")]));
  assert.equal(three.label, FEW_USES);
  assert.deepEqual([three.line, three.rest], ['Look closer. 3 small uses were found, for example the page "zuva_qen: page 1" has this name.', "All 6 checks answered."]);
  assert.deepEqual(three.uses.map((u) => u.url), [1, 2, 3].map((n) => page(n).url));
  assert.deepEqual(three.reasons.filter((r) => r.check === "web").map((r) => r.source), three.uses.map((u) => u.url), "each with its own link");
  assert.equal(judge(await run([page(1)])).line, 'Look closer. Only one small use was found: the page "zuva_qen: page 1" has this name.');
  assert.equal(judge(await run([1, 2, 3, 4, 5].map((n) => page(n)))).label, "Crowded");
});

test("Z1 without any exact use the best verdict stays", async () => {
  const none = judge(await run([page(1, "Something else")]));
  assert.deepEqual([none.label, none.uses], [NO_MATCH, []]);
});

test("Z1 other exact uses that are only remarks count too: an old firm, an account, an entry", async () => {
  const firm = await run([], (s) => (s.route_id.startsWith("gleif") ? reply(200, { meta: { pagination: { total: 1 } }, data: [{ id: "A".repeat(20), attributes: { entity: { legalName: { name: "ZUVA QEN LTD" }, status: "INACTIVE" } } }] }) : undefined));
  assert.deepEqual([judge(firm).label, judge(firm).uses.length], [FEW_USES, 1]);
  const word = await run([], (s) => (s.route_id.includes("/page/summary/")
    ? reply(200, { type: "standard", title: "Zuva qen", description: "Kind of moss", extract: "Zuva qen is a kind of moss.", content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Zuva_qen" } } }) : undefined));
  assert.equal(judge(word).label, FEW_USES);
});

test("Z1 with a check missing there is still no verdict, and the uses are said", async () => {
  const answer = await run([page(1), page(2)], (s) => (s.route_id.startsWith("gleif") ? reply(500, null) : undefined));
  assert.equal(judge(answer).line, 'Look closer. The company register could not be checked in full. 2 small uses were found, for example the page "zuva_qen: page 1" has this name.');
});

test("Z2 a page on a code host whose address is a project of this name is that project", () => {
  const at = (url: string) => projectAt(new URL(url), "zuva_qen");
  assert.deepEqual(at("https://github.com/someone/zuva_qen"), { host: "github.com", path: "someone/zuva_qen", url: "https://github.com/someone/zuva_qen" });
  assert.equal(at("https://github.com/someone/zuva_qen/issues/3")!.url, "https://github.com/someone/zuva_qen");
  assert.equal(at("https://gitlab.com/group/team/zuva_qen/-/tree/main")!.path, "group/team/zuva_qen");
  assert.equal(at("https://codeberg.org/someone/zuva_qen")!.host, "codeberg.org");
  assert.equal(at("https://sourceforge.net/projects/zuva_qen/files")!.url, "https://sourceforge.net/projects/zuva_qen");
  for (const no of [
    "https://github.com/zuva_qen", "https://github.com/someone/zuva_qen-tools", "https://github.com/topics/zuva_qen", "https://github.com.evil.example/someone/zuva_qen",
    "https://gist.github.com/someone/zuva_qen", "https://gitlab.com/explore/zuva_qen", "https://site.example/someone/zuva_qen", "https://github.com/search/zuva_qen",
  ]) assert.equal(at(no), null, no);
});

test("Z2 such a project counts although the code search did not list it, once, and its details are asked for", async () => {
  const github = { title: "GitHub - someone/zuva_qen: folding", url: "https://github.com/someone/zuva_qen" };
  const details = (over: object) => (s: Sent) => (s.route_id.startsWith("github:get:/repos/") ? reply(200, repoBody({ full_name: "someone/zuva_qen", html_url: github.url, ...over })) : undefined);
  const known = judge(await run([github], details({ stargazers_count: 5 })));
  assert.equal(known.label, "Crowded");
  const reasons = known.reasons.filter((r) => r.level === "clash");
  assert.deepEqual(reasons.map((r) => [r.check, r.source]), [["code", github.url]]);
  assert.match(reasons[0]!.text, /^someone\/zuva_qen, a code project with this name, is alive, .*found by the web check$/);
  assert.equal(judge(await run([github], details({ stargazers_count: 9000 }))).label, "Avoid");

  const elsewhere = judge(await run([{ title: "Folding tools", url: "https://codeberg.org/someone/zuva_qen" }]));
  assert.deepEqual(elsewhere.reasons.filter((r) => r.level === "clash").map((r) => r.text), ["someone/zuva_qen on codeberg.org is a code project with this name, found by the web check"]);
});

test("Z3 the code search is asked for names only, and a name with signs stands in quotes", async () => {
  const asked = async (name: string) => {
    const { checker, sent } = setup();
    await checker.check(parseName(name));
    return sent.find((s) => s.route_id === "github:get:/search/repositories")!.query.q;
  };
  assert.deepEqual(await Promise.all(["zuva_qen", "zuva-qen", "zuva.qen", "user:zuva"].map(asked)), ['"zuva_qen" in:name', '"zuva-qen" in:name', '"zuva.qen" in:name', '"user:zuva" in:name']);
  assert.deepEqual(await Promise.all(["Zuvaqen", "Zuva Qen", "obsidian", "my_name", "Zuva's", 'Zuva"qen'].map(asked)),
    ["Zuvaqen in:name", "Zuva Qen in:name", "obsidian in:name", '"my_name" in:name', '"Zuva\'s" in:name', '"Zuvaqen" in:name']);
  // The code host reads the three words as operators only in capitals, and only when they stand alone.
  assert.deepEqual(await Promise.all(["DO NOT DISTURB", "Salt AND Straw", "NOW OR NEVER", "Zuva NOT", "NOT Zuva"].map(asked)),
    ['"DO NOT DISTURB" in:name', '"Salt AND Straw" in:name', '"NOW OR NEVER" in:name', '"Zuva NOT" in:name', '"NOT Zuva" in:name']);
  assert.deepEqual(await Promise.all(["do not disturb", "Salt and Straw", "Now Or Never", "NOTION", "ORLIVANE", "ANDROMEDA LAND", "KNOT FOR"].map(asked)),
    ["do not disturb in:name", "Salt and Straw in:name", "Now Or Never in:name", "NOTION in:name", "ORLIVANE in:name", "ANDROMEDA LAND in:name", "KNOT FOR in:name"]);
});

test("Z5 a chosen github.com is asked with the same question, and another site with the name alone", async () => {
  const { checker, sent } = setup();
  await checker.check(parseName("Zuvaqen"), () => {}, ["github.com", "gitlab.com"]);
  const asked = sent.filter((s) => s.route_id === "github:get:/search/repositories").map((s) => s.query.q);
  assert.ok(asked.length > 0 && asked.every((q) => q === "Zuvaqen in:name"), asked.join());
  assert.ok(sent.some((s) => /gitlab\.com/.test(JSON.stringify(s)) && Object.values({ ...s.body, ...s.query }).includes("Zuvaqen")));
});

test("Z6 a plain common word: the recorded answer holds eight projects of exactly this name, and the best known stands first", async () => {
  const { checker } = setup();
  const answer = await checker.check(parseName("Obsidian"));
  const { code } = answer.checks;
  assert.ok(code.state === "answered");
  const exact = code.facts.repos.filter((r) => r.sameRepoName);
  assert.deepEqual([exact.length, exact[0]!.path, exact[0]!.details!.stars, code.facts.nearNames, code.facts.noneOf], [8, "primary-theme/obsidian", 1759, 2, undefined]);
  assert.notEqual(judge(answer).cells.code.word, "No holder found");
});

test("Z7 a full list without the name says how far it was read, and a shorter one says what it said before", async () => {
  const read = (n: number, last = `someone/other-${n}`) => {
    const items = [...Array.from({ length: n - 1 }, (_, i) => `someone/other-${i + 1}`), last].map((path) => ({ name: path.split("/")[1], full_name: path, html_url: `https://github.com/${path}`, url: `https://api.github.com/repos/${path}`, stargazers_count: 1, pushed_at: "2026-12-01T00:00:00Z", archived: false }));
    return codeProjects.read({ total_count: 300, items }, { name: parseName("Zuvaqen"), now: Date.now() }, { ...needOf("code").known[0]!.way, own: true });
  };
  assert.equal(noProject(read(10)), "None of the first 10 projects found has exactly this name.");
  assert.equal(noProject(read(9)), "The code search listed no project with exactly this name.");
  assert.equal(noProject(read(10, "someone/other-1")), "None of the first 10 projects found has exactly this name.", "a full list, also when a project stands in it twice");
  assert.equal(noProject(read(9, "someone/other-1")), "The code search listed no project with exactly this name.", "nine are no full list");
  assert.equal(read(10, "someone/other-1").noneOf, 10);
  assert.equal(read(10, "someone/zuvaqen").noneOf, undefined, "one has the name");
  assert.equal(noPage({ site: null, entry: null, mentions: [], nearNames: 10 }), "None of the first 10 pages found has exactly this name in its title.");
  assert.equal(noPage({ site: null, entry: null, mentions: [], nearNames: 9 }), "No page found has exactly this name in its title.");
  assert.equal(noCompany({ companies: [], nearNames: 10 }), "None of the first 10 companies found has exactly this name.");
  assert.equal(noCompany({ companies: [], nearNames: 0 }), "No company with exactly this name.");
  const items = Array.from({ length: 10 }, (_, i) => ({ name: `other-${i}`, full_name: `someone/other-${i}`, html_url: `https://github.com/someone/other-${i}`, url: "https://api.github.com/x", stargazers_count: 1, pushed_at: "2026-12-01T00:00:00Z", archived: false }));
  const { checker } = setup({ override: (s) => (s.route_id === "github:get:/search/repositories" ? reply(200, { total_count: 300, items }) : undefined) });
  const answer = await checker.check(parseName("Zuvaqen"));
  assert.match(judge(answer).rest, /^5 of 6 checks answered in full\./);
  assert.equal(answer.checks.code.state === "answered" && noProject(answer.checks.code.facts), "None of the first 10 projects found has exactly this name.");
});

test("Z8 the line about what is being named stands there only when it is true and new", () => {
  const nothing = { kind: "", places: 0, saved: false, resting: false };
  assert.equal(sayKind(nothing), "Say what you are naming, and we also look for the websites of that kind to check.");
  for (const not of [{ kind: "lamp" }, { places: 1 }, { saved: true }, { resting: true }]) assert.equal(sayKind({ ...nothing, ...not }), "", JSON.stringify(not));
  const page = readFileSync(new URL("../web/index.html", import.meta.url), "utf8");
  const script = readFileSync(new URL("../web/app.ts", import.meta.url), "utf8");
  assert.equal(sayKind({ ...nothing, known: true }), "Not naming that? Choose another kind.", "when a source told a kind, which stands above it");
  assert.match(page, /<p id="verdict-rest" class="after"><\/p>\n\s*<div role="status"><p id="known" class="after" hidden><\/p><\/div>\n\s*<p id="say-kind" class="quiet after" hidden><\/p>/, "right under the advice");
  assert.match(page, /<p id="why"[^>]*><\/p>\n\s*<p id="list-say-kind" class="quiet after" hidden><\/p>/);
  assert.match(script, /showSayKind\("say-kind", \{ kind: kindNow, places: answer\.places\?\.length \?\? 0, saved: form\.hidden !== false,/, "the saved pages have no form");
  assert.match(script, /"say-kind", "kinds", "list-say-kind"[^\n]*get\(id\)\.hidden = true/, "and it goes when another check starts");
});

test("Z4 in a comparison a few uses stand between none and crowded, and the first use is named", async () => {
  const judged = async (name: string, results: object[]) => ({ name, verdict: judge(await run(results)) });
  const [none, few, many] = await Promise.all([judged("None", []), judged("Few", [page(1), page(2)]), judged("Many", [1, 2, 3, 4, 5].map((n) => page(n)))]);
  const { names } = rank([many, few, none]);
  assert.deepEqual(names.map((n) => n.name), ["None", "Few", "Many"]);
  assert.match(rank([many, few]).why, /^Few has weaker conflicts than Many\. Few: 2 small uses were found, for example the page .*page 1/);
  assert.match(names[1]!.reason, /page 1/);
});

test("Z5 the record of a run still tells which service answered", async () => {
  const answer: Answer = await run([page(1)]);
  assert.ok((answer.ran.filter((r) => r.step === "call") as CallRow[]).every((r) => r.service));
});

const projects = (n: number, exact = false) => ({ total_count: 300, items: Array.from({ length: n }, (_, i) => (exact && i === 0 ? "someone/zuvaqen" : `someone/other-${i}`)).map((path) => ({
  name: path.split("/")[1], full_name: path, html_url: `https://github.com/${path}`, url: `https://api.github.com/repos/${path}`, stargazers_count: 1, pushed_at: "2026-12-01T00:00:00Z", archived: false })) });
const firms = (n: number, exact = false) => ({ companies: Array.from({ length: n }, (_, i) => (exact && i === 0 ? { name: "Zuvaqen", domain: "zuvaqen.com" } : { name: `Zuvaqen ${i} Works`, domain: `zuvaqen-works-${i}.example` })) });
const lists = (code: object, companies: object = firms(0)) => (s: Sent) => (s.route_id === "github:get:/search/repositories" ? reply(200, code)
  : s.route_id.startsWith("companyenrich:") ? reply(200, companies) : undefined);
const PLAIN = parseName("Zuvaqen");
const ALL = "All 6 checks answered.";

test("Z9 a full list without the name is read only in part, and the check is not counted as whole", async () => {
  const seen = async (code: object, companies?: object) => {
    const verdict = judge(await setup({ override: lists(code, companies) }).checker.check(PLAIN));
    return { rest: verdict.rest.match(/^[^.]*\./)![0], missing: gapLines(verdict.missing.map((m) => ({ what: m.check, why: m.why }))), advice: verdict.advice, label: verdict.label };
  };
  const whole = await seen(projects(0));
  assert.deepEqual([whole.rest, whole.missing, whole.advice], [ALL, [], "Take it"], "an empty list is whole");
  assert.deepEqual(await seen(projects(9), firms(9)), whole, "and so is a short one");
  const code = await seen(projects(10));
  assert.deepEqual([code.rest, code.missing, code.advice, code.label], ["5 of 6 checks answered in full.", ["Of the code projects, only the first 10 were read."], "Look closer", null]);
  assert.deepEqual((await seen(projects(0), firms(10))).missing, ["Of the companies, only the first 10 were read."]);
  const both = await seen(projects(10), firms(10));
  assert.deepEqual([both.rest, both.missing.length], ["4 of 6 checks answered in full.", 2]);
  // With the name in the part that was read, nothing changes.
  for (const [n, m] of [[projects(10, true), firms(0)], [projects(0), firms(10, true)]] as const) assert.deepEqual([(await seen(n, m)).rest, (await seen(n, m)).missing], [ALL, []]);
});

test("Z9 an account of exactly this name is a use, and the web is never counted this way, but its tile says how far it was read", async () => {
  const account = { ...projects(10), items: projects(10).items.map((item, i) => (i === 0 ? { ...item, full_name: "zuvaqen/tools", html_url: "https://github.com/zuvaqen/tools" } : item)) };
  assert.match(judge(await setup({ override: lists(account) }).checker.check(PLAIN)).rest, /^All 6 checks answered\./);
  const link = { title: "Zuvaqen", url: "https://a.example/" };
  const web = (mentions: number, nearNames: number) => ({ site: null, entry: null, mentions: Array(mentions).fill(link), nearNames });
  assert.deepEqual([[4, 6], [1, 0], [0, 3], [0, 0], [0, 10]].map(([m, n]) => webRead(web(m!, n!))), ["10 results were read.", "1 result was read.", "3 results were read.", "The search gave no result.", ""]);
  assert.match(noPage(web(0, 10)), /first 10/, "there the sentence says it");
  const answer = await setup({ override: lists(projects(0)) }).checker.check(PLAIN);
  assert.ok(answer.checks.web.state === "answered" && answer.checks.web.facts.nearNames === 10);
  assert.match(judge(answer).rest, /^All 6 checks answered\./);
});

test("Z9 compared, a name with such a check wins only as one with a missing check does", async () => {
  const both = async (code: object) => {
    const name = async (text: string, own: object) => { const answer = await setup({ override: lists(own) }).checker.check(PLAIN); return { name: text, verdict: judge(answer), ran: answer.ran }; };
    return rank([await name("Zuvaqen", code), await name("Tavoriq", projects(0))]);
  };
  const list = await both(projects(10));
  assert.deepEqual([list.ranked, list.top], [false, []]);
  assert.equal(list.why, "No winner: the names were not checked equally. Not checked in full for Zuvaqen: code projects.");
  assert.equal((await both(projects(9))).ranked, true);
});

test("Z9 after a restart the saved answer says the same", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "takenby-")), "answers.json");
  const first = judge(await setup({ cache: new AnswerCache(file), override: lists(projects(10), firms(10)) }).checker.check(PLAIN));
  await new Promise((resolve) => setTimeout(resolve, 50));
  const { checker, sent } = setup({ cache: new AnswerCache(file) });
  const again = await checker.check(PLAIN);
  assert.ok(again.checks.code.cached && again.checks.companies.cached && !sent.some((s) => s.route_id === "github:get:/search/repositories"));
  assert.deepEqual([judge(again).rest, judge(again).missing], [first.rest, first.missing]);
  assert.match(first.rest, /^4 of 6/);
});
