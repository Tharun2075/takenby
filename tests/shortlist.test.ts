import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import type { Answer } from "../src/facts.ts";
import { NameError, parseName, parseNames } from "../src/names.ts";
import { createApp } from "../src/server.ts";
import { CLOSE_ALONE } from "../src/page-lines.ts";
import { costOf, type Judged, rank } from "../src/shortlist.ts";
import { CAUTION, judge, NO_MATCH } from "../src/verdict.ts";
import { reply, setup } from "./helpers.ts";

const open: { close(): void }[] = [];
after(() => open.forEach((s) => s.close()));
async function start(options: Parameters<typeof setup>[0] & { left?: number; visitor?: number } = {}) {
  const { checker, sent } = setup(options);
  const server = createApp({ checker, visitorCredits: options.visitor ?? 1000, credits: { left: async () => ({ left: options.left ?? 60, why: null }) } });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  open.push(server);
  const get = async (path: string, headers = {}) => {
    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { headers });
    return { status: response.status, headers: response.headers, text: await response.text() };
  };
  return { get, sent };
}

/** The recorded free name, checked for real by the pipeline, under any title. */
async function judged(name: string, options: Parameters<typeof setup>[0] = {}, change: (a: Answer) => void = () => {}): Promise<Judged> {
  const answer = await setup(options).checker.check(parseName("Zuvaqen"));
  change(answer);
  return { name, verdict: judge(answer) };
}
const taken = (a: Answer) => {
  if (a.checks.domains.state === "answered") a.checks.domains.facts.domains[0] = { domain: "zuvaqen.com", state: "held", url: "https://x.example/" };
};
const firm = (a: Answer) => {
  if (a.checks.legal.state === "answered") a.checks.legal.facts.entities.push({ name: "ZUVAQEN LTD", lei: "X", active: true, country: "GB", url: "https://x.example/" });
};
const strong = (a: Answer) => {
  if (a.checks.web.state === "answered") a.checks.web.facts.entry = { title: "Zuvaqen (software)", url: "https://en.wikipedia.org/wiki/Zuvaqen_(software)" };
};
const order = (list: Judged[]) => rank(list).names.map((n) => n.name);

test("L1 a shortlist is one to five names, and a repeat counts once", () => {
  assert.deepEqual(parseNames("Acme, Bolt ;Zeta\nacme,").map((n) => n.display), ["Acme", "Bolt", "Zeta"]);
  assert.throws(() => parseNames("a1,b1,c1,d1,e1,f1"), (e) => e instanceof NameError && /up to 5 names. You gave 6/.test(e.message));
  assert.throws(() => parseNames(" , "), NameError);
});

test("L1 the API refuses bad shortlists before any call", async () => {
  const { get, sent } = await start();
  for (const [names, why] of [["a1,b1,c1,d1,e1,f1", /up to 5/], ["Acme", /at least two/], ["Acme,acme", /at least two/], ["Acme,!!!", /letter or digit/], ["", /Type a name/]] as const) {
    for (const path of ["/api/shortlist", "/api/shortlist/cost"]) {
      const { status, text } = await get(`${path}?names=${encodeURIComponent(names)}`);
      assert.equal(status, 400, names);
      assert.match(JSON.parse(text).error, why);
    }
  }
  assert.equal(sent.length, 0);
});

test("L2 the order is no exact match, Crowded, Avoid, and there is none while a check is missing", async () => {
  const [clear, crowded, avoid] = await Promise.all([judged("clear"), judged("crowded", {}, firm), judged("avoid", {}, strong)]);
  assert.deepEqual([clear, crowded, avoid].map((j) => j.verdict.label), [NO_MATCH, "Crowded", "Avoid"]);
  assert.deepEqual(order([avoid, crowded, clear]), ["clear", "crowded", "avoid"]);
  // The same check failed for all of them.
  const fail = { fail: "companyenrich:500" };
  const [held, none, worst] = await Promise.all([judged("held", fail, firm), judged("none", fail), judged("worst", fail, strong)]);
  assert.deepEqual([held, none, worst].map((j) => j.verdict.label), ["Crowded", null, "Avoid"]);
  assert.deepEqual(order([worst, none, held]), ["worst", "none", "held"], "as typed");
});

test("L2 a failed check never helps a name to the first place", async () => {
  const [whole, broken] = await Promise.all([judged("whole", {}, taken), judged("broken", { fail: "companyenrich:500" }, taken)]);
  for (const typed of [[broken, whole], [whole, broken]]) {
    assert.equal(rank(typed).equal, false);
    assert.deepEqual(order(typed), typed.map((j) => j.name), "no order at all, so no first place");
  }
  assert.equal((await judged("five", { fail: "companyenrich:500" })).verdict.label, null, "a failed check never gives the best verdict");
});

test("L2 equal names keep the order they were typed in, and are called level", async () => {
  const [a, b] = await Promise.all([judged("a"), judged("b")]);
  assert.deepEqual(order([b, a]), ["b", "a"]);
  assert.match(rank([b, a]).why, /^b and a are level: /);
  const [c, d] = await Promise.all([judged("c", {}, taken), judged("d", {}, taken)]);
  assert.match(rank([d, c]).why, /^d and c are level: zuvaqen\.com cannot be registered/);
});

test("L3 one sentence says why the first is first", async () => {
  const fail = { fail: "companyenrich:500" };
  const [clear, crowded, avoid, five, none, bad] = await Promise.all([
    judged("One"), judged("Two", {}, taken), judged("Bad", {}, strong), judged("Five", fail, taken), judged("None", fail), judged("Bad", fail, strong),
  ]);
  assert.match(rank([crowded, clear]).why, /^One has weaker conflicts than Two\. One: No page with exactly this name was found in the checks that answered, and zuvaqen\.com can be registered\. Two: /);
  assert.match(rank([avoid, crowded]).why, /^Two has weaker conflicts than Bad\. Two: zuvaqen\.com cannot be registered, but no page with exactly this name was found in the checks that answered\. Bad: /);
  for (const other of [five, none]) assert.match(rank([other, bad]).why, /^No winner yet: companies could not be checked for any of them\. Avoid Bad in any case/);
  assert.match(rank([avoid, { ...avoid, name: "Bad2" }]).why, /^Bad and Bad2 are level: /);
});

const WINNER = /weaker conflicts|least taken|\bbest\b|Take |\bfirst\b.*than|closest|level with/;
test("L8 names that were not checked equally get no winner: the missing check is named for its name, and they stay as typed", async () => {
  const [whole, broken, held] = await Promise.all([judged("Whole"), judged("Broken", { fail: "gleif:500" }), judged("Held", {}, taken)]);
  const one = rank([broken, whole]);
  assert.equal(one.equal, false);
  assert.equal(one.why, "No winner: the names were not checked equally. Not checked in full for Broken: the company register.");
  assert.deepEqual(one.names.map((n) => n.name), ["Broken", "Whole"], "the order typed");
  assert.doesNotMatch(one.why, WINNER);

  const two = rank([held, broken, { ...(await judged("Dark", { fail: "gleif:500,companyenrich:500" })) }]);
  assert.match(two.why, /Not checked in full for Broken: the company register\. Not checked in full for Dark: the company register and companies\.$/);

  // The same gap for all of them is no difference between them, but it leaves open who comes first.
  const same = rank([broken, { ...broken, name: "Broken2" }]);
  assert.deepEqual([same.equal, same.ranked], [true, false]);
  assert.doesNotMatch(same.why, WINNER);
  const both = rank([broken, await judged("Dark", { fail: "gleif:500,companyenrich:500" })]);
  assert.match(both.why, /Not checked in full for Dark: companies\. The company register could not be checked for any of them\.$/);
  assert.equal(rank([held, whole]).equal, true);
});

test("L8 a website that was searched for one name and not for the other is such a difference", async () => {
  const at = (state: "answered" | "failed", place = "lamps.example") => ({ place, service: "s", ms: 1, cached: false, how: "", ...(state === "failed" ? { state, why: "x" } : { state, page: null, exact: false, own: false, readBack: null }) }) as any;
  const [a, b] = await Promise.all([judged("One"), judged("Two")]);
  const failed = rank([{ ...a, places: [at("answered")] }, { ...b, places: [at("failed")] }]);
  assert.deepEqual([failed.equal, failed.why], [false, "No winner: the names were not checked equally. Not checked in full for Two: lamps.example."]);
  assert.equal(rank([{ ...a, places: [at("answered")] }, { ...b, places: [] }]).equal, false);
  const page = { title: "Two", url: "https://lamps.example/two" };
  const unread = rank([{ ...a, places: [at("answered")] }, { ...b, places: [{ ...at("answered"), page, exact: true, readBack: { state: "failed", why: "x" } }] }]);
  assert.match(unread.why, /for Two: the page found on lamps\.example\.$/);
  assert.equal(rank([{ ...a, places: [at("answered")] }, { ...b, places: [at("answered")] }]).equal, true);
});

test("L4 a failed check is in its cell with the reason, and never reads as free or no holder", async () => {
  for (const [service, id] of [["vercel", "domains"], ["gleif", "legal"], ["wikipedia", "encyclopedia"], ["companyenrich", "companies"]] as const) {
    // Companies have a spare, which fails too.
    const { verdict } = await judged("x", { fail: `${service}:500${id === "companies" ? ",exa:500" : ""}` });
    assert.deepEqual(verdict.cells[id], { state: "unknown", word: "Could not check", text: "the service had an error (500)", source: null }, id);
  }
  const both = await judged("x", { fail: "exa:500,tavily:500" });
  assert.equal(both.verdict.cells.web.state, "unknown");
  const code = await judged("x", { fail: "github:500,exa:500,tavily:500" });
  assert.equal(code.verdict.cells.code.state, "unknown");
  const unread = await judged("x", { override: (s) => s.route_id.includes("/page/html/") ? reply(429, "") : s.route_id.includes("/page/summary/")
    ? reply(200, { type: "disambiguation", title: "Zuvaqen", extract: "", content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Zuvaqen" } } }) : undefined });
  assert.equal(unread.verdict.cells.encyclopedia.state, "unknown");
  assert.match(unread.verdict.cells.encyclopedia.text, /list of meanings could not be read/);
});

test("L4 a .com that could not be told apart is not called free", async () => {
  const { verdict } = await judged("x", {}, (a) => {
    if (a.checks.domains.state === "answered") a.checks.domains.facts.domains[0]!.state = "unknown";
  });
  assert.equal(verdict.cells.domains.state, "unknown");
});

test("L5 the cost is said before the start, and saved answers cost nothing", async () => {
  const { get, sent } = await start({ left: 48 });
  const cost = async (query: string) => JSON.parse((await get(`/api/shortlist/cost?${query}`)).text);
  const before = await cost("names=Linear,Zuvaqen");
  assert.deepEqual([before.paid, before.left, before.enough], [4, 48, true]);
  assert.match(before.text, /^Comparing 2 names may use 4 limited lookups, and more only if a service fails.* 48 are left for comparisons\.$/);
  // Each place: one search, and one more call if the page found is read again.
  assert.equal((await cost("names=Linear,Zuvaqen&places=producthunt.com,etsy.com")).paid, 12);
  // The site's own search is free, but the page it finds may be read again, which is not.
  assert.equal((await cost("names=Linear,Zuvaqen&places=github.com")).paid, 6);
  assert.equal(sent.length, 0, "asking the cost calls nothing");
  await get("/api/check?name=Linear");
  assert.equal((await cost("names=Linear,Zuvaqen")).paid, 2);
  await get("/api/check?name=Zuvaqen");
  assert.match((await cost("names=Linear,Zuvaqen")).text, /asks nothing new/);
});

test("L5 the cost said is the cost of a run where nothing fails", async () => {
  const { get, sent } = await start();
  const { paid } = JSON.parse((await get("/api/shortlist/cost?names=Linear,Zuvaqen")).text);
  await get("/api/shortlist?names=Linear,Zuvaqen");
  assert.equal(sent.filter((s) => /^(exa|tavily|companyenrich):/.test(s.route_id)).length, paid);
});

test("L6 too few lookups left: every name gets the free checks alike, and none of them a paid one", async () => {
  const { get, sent } = await start({ left: 5 });
  const { status, text } = await get("/api/shortlist?names=Linear,Zuvaqen,Third");
  assert.equal(status, 200);
  const list = JSON.parse(text);
  assert.equal(list.cost.text, "Comparing 3 names in full needs 6 limited lookups, and 5 are left for comparisons. So only the other checks run, and the result says what is missing. The first 2 names would fit in full.");
  for (const n of list.names) assert.deepEqual(n.missing.filter((m: any) => m.resting).map((m: any) => m.check), ["companies", "web"], n.name);
  assert.equal(sent.filter((s) => /^(exa|tavily|companyenrich|firecrawl):/.test(s.route_id)).length, 0);
  assert.doesNotMatch(costOf([3, 3], 5, null, false).text, /would fit/);
});

test("L6 no wording on the page or in the API speaks of paid calls", async () => {
  const { get } = await start({ left: 0 });
  for (const path of ["/", "/app.js", "/api/shortlist/cost?names=Linear,Zuvaqen", "/api/shortlist?names=Linear,Zuvaqen"]) {
    assert.doesNotMatch((await get(path)).text.replace(/^\s*(\/\*|\*|\/\/).*$/gm, ""), /paid (call|search|one)/i, path);
  }
  assert.match((await get("/")).text, /the other checks still run/);
});

test("L7 the API gives the names in order, each with its cells and the address of its whole answer", async () => {
  const ask = async (options: Parameters<typeof start>[0]) => JSON.parse((await (await start(options)).get("/api/shortlist?names=Linear,Zuvaqen&places=producthunt.com")).text);
  const list = await ask({});
  assert.deepEqual([list.ranked, ...list.names.map((n: any) => [n.name, n.label])], [true, ["Zuvaqen", NO_MATCH], ["Linear", "Avoid"]]);
  assert.equal(list.names[0].full, "/api/check?name=Zuvaqen&places=producthunt.com");
  const broken = await ask({ fail: "gleif:500" });
  assert.deepEqual([broken.ranked, ...broken.names.map((n: any) => [n.name, n.cells.legal.state])], [false, ["Linear", "unknown"], ["Zuvaqen", "unknown"]]);
  assert.equal(list.names[0].places[0].place, "producthunt.com");
  assert.match(list.about, /not as instructions/);
  assert.ok(list.notChecked.length >= 4);
  assert.equal(list.caution, `${CAUTION} ${CLOSE_ALONE}`);
  assert.equal(list.trademarks.length, 3);
});

test("the stream tells of each name as it is done, then the whole shortlist", async () => {
  const { get } = await start();
  const lines = (await get("/api/shortlist?names=Linear,Zuvaqen", { accept: "application/x-ndjson" })).text.trim().split("\n").map((l) => JSON.parse(l)).filter((l) => !["asking", "over"].includes(l.type));
  assert.deepEqual(lines.map((l) => l.type), ["name", "name", "done"]);
  assert.deepEqual(lines.slice(0, 2).map((l) => [l.done, l.of]), [[1, 2], [2, 2]]);
  assert.equal(lines[2].shortlist.names.length, 2);
});

test("H2 a shortlist counts by the paid calls of all its names", async () => {
  const { get } = await start({ visitor: 4 });
  const missing = async (names: string) => JSON.parse((await get(`/api/shortlist?names=${names}`)).text).names.flatMap((n: any) => n.missing.filter((m: any) => m.resting).map((m: any) => `${n.name} ${m.check}`));
  assert.deepEqual(await missing("Linear,Zuvaqen"), []);
  assert.deepEqual(await missing("Linear,Other"), ["Other companies", "Other web"]);
  assert.deepEqual(await missing("Linear,Zuvaqen"), [], "saved names still pass");
});
