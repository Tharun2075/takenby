/** "No exact match found" may be said only when no answer holds an exact use of the name. */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Answer, CallRow } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { projectAt } from "../src/place-rule.ts";
import { rank } from "../src/shortlist.ts";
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

test("Z3 a name with signs is asked for as one name in the code search", async () => {
  const asked = async (name: string) => {
    const { checker, sent } = setup();
    await checker.check(parseName(name));
    return sent.find((s) => s.route_id === "github:get:/search/repositories")!.query.q;
  };
  assert.deepEqual(await Promise.all(["zuva_qen", "zuva-qen", "zuva.qen", "user:zuva"].map(asked)), ['"zuva_qen" in:name', '"zuva-qen" in:name', '"zuva.qen" in:name', '"user:zuva" in:name']);
  assert.deepEqual(await Promise.all(["Zuvaqen", "Zuva Qen"].map(asked)), ["Zuvaqen", "Zuva Qen"], "a plain name is asked for as before");
});

test("Z4 in a comparison a few uses stand between none and crowded, and the first use is named", async () => {
  const judged = async (name: string, results: object[]) => ({ name, verdict: judge(await run(results)) });
  const [none, few, many] = await Promise.all([judged("None", []), judged("Few", [page(1), page(2)]), judged("Many", [1, 2, 3, 4, 5].map((n) => page(n)))]);
  const { names } = rank([many, few, none]);
  assert.deepEqual(names.map((n) => n.name), ["None", "Few", "Many"]);
  assert.match(rank([many, few]).why, /^Look closer: none of these is clear\. Few is the least taken\. 2 small uses were found, for example the page .*page 1/);
  assert.match(names[1]!.reason, /page 1/);
});

test("Z5 the record of a run still tells which service answered", async () => {
  const answer: Answer = await run([page(1)]);
  assert.ok((answer.ran.filter((r) => r.step === "call") as CallRow[]).every((r) => r.service));
});
