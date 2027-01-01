/** When paid calls are used up, the page still shows something whole, and says when it goes on, if that is known. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import { MemoryCounts } from "../src/counts.ts";
import { Credits } from "../src/credits.ts";
import type { CallRow, Failed } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { createApp } from "../src/server.ts";
import { creditsFor, opened, reply, type Sent, setup } from "./helpers.ts";

const open: { close(): void }[] = [];
after(() => open.forEach((s) => s.close()));
async function start(parts: ReturnType<typeof setup>, credits: Credits, visitorCredits = 1000) {
  const server = createApp({ checker: parts.checker, visitorCredits, credits });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  open.push(server);
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
const json = async (address: string) => {
  const response = await fetch(address);
  return { status: response.status, body: await response.json() as any };
};
const midnight = () => new Date((Math.floor(Date.now() / 86_400_000) + 1) * 86_400_000).toISOString();
const PAID = /^(exa|tavily|firecrawl|companyenrich):/;

test("N1 at the daily stop one name still gets its free checks, and the time at which paid ones go on", async () => {
  const credits = creditsFor(0);
  const { body } = await json(`${await start(setup({ credits }), credits)}/api/check?name=Zuvaqen&places=etsy.com`);
  const resting = [body.checks.companies, body.checks.web, body.places[0]] as Failed[];
  for (const r of resting) assert.deepEqual([r.state, r.resting, r.startsAgain], ["failed", true, midnight()]);
  for (const id of ["domains", "legal", "encyclopedia", "code"]) assert.equal(body.checks[id].state, "answered", id);
  assert.equal(body.verdict.line, "No exact page found, but companies, web pages and etsy.com were not checked.");
});

test("N1 a comparison that does not fit runs its free checks, says what is missing and when it would fit; so does a visitor's own limit", async () => {
  const none = creditsFor(0);
  const base = await start(setup({ credits: none }), none);
  const cost = await json(`${base}/api/shortlist/cost?names=Zuvaqen,Zuvaqen%20Two`);
  assert.deepEqual([cost.body.enough, cost.body.startsAgain], [false, midnight()]);
  const list = await json(`${base}/api/shortlist?names=Zuvaqen,Zuvaqen%20Two`);
  assert.equal(list.status, 200);
  for (const n of list.body.names) {
    assert.deepEqual(n.missing.filter((m: any) => m.resting).map((m: any) => [m.check, m.startsAgain]), [["companies", midnight()], ["web", midnight()]]);
    assert.equal(n.cells.legal.state, "none", "a free check still answers");
  }
  assert.doesNotMatch(list.body.why, /Take /);

  const enough = creditsFor(50);
  const visitor = await json(`${await start(setup({ credits: enough }), enough, 1)}/api/shortlist/cost?names=Zuvaqen,Zuvaqen%20Two`);
  assert.deepEqual([visitor.body.enough, visitor.body.left, visitor.body.startsAgain], [false, 1, midnight()]);
});

test("N1 no time is promised when the limit of the event is reached or the count cannot be used", async () => {
  const event = new Credits(opened(new MemoryCounts()), { daily: 60, event: 0 });
  assert.equal(await event.startsAgain(), null);
  const no = async () => { throw new Error(); };
  const away = new Credits({ add: no, read: no, claim: no, release: no, replace: no, text: no }, { daily: 60, event: 300 });
  assert.equal(await away.startsAgain(), null);
  const { body } = await json(`${await start(setup({ credits: event }), event)}/api/check?name=Zuvaqen`);
  assert.deepEqual([body.checks.web.resting, body.checks.web.startsAgain], [true, null]);
});

/** Made by hand: the router has never told us this. The words are those the organisers gave. */
const REFUSALS: [string, unknown][] = [
  ["the router's own status", { result: null, error: { status: 402, code: "out_of_credits", message: "secret detail" } }],
  ["the router's own words", { result: null, error: "out_of_credits: secret detail" }],
  ["in the result", { result: { error: "out_of_credits", message: "secret detail" }, error: null }],
  ["as the inner answer", reply(402, { error: "out_of_credits", detail: "secret detail" })],
];
test("N2 when the router's credits are used up, it is tried once, never blamed on a service, and no time is promised", async () => {
  for (const [where, answer] of REFUSALS) {
    const credits = creditsFor(50);
    const { checker, sent } = setup({ credits, override: (s: Sent) => (PAID.test(s.route_id) ? answer : undefined) });
    const result = await checker.check(parseName("Zuvaqen"), undefined, ["etsy.com"]);
    for (const r of [result.checks.web, result.checks.companies, result.places![0]!]) {
      assert.ok(r.state === "failed", where);
      assert.deepEqual([r.why, r.resting, r.startsAgain], ["our credits at the router are used up", true, null], where);
    }
    assert.equal(result.checks.domains.state, "answered", "a free service still answers");
    const web = result.ran.filter((r): r is CallRow => r.step === "call" && r.part === "web");
    assert.deepEqual(web.map((r) => [r.outcome, r.attempts.length, r.paid]), [["out_of_credits", 1, 0]], `${where}: no second try, and no other paid service`);
    assert.equal(sent.filter((s) => PAID.test(s.route_id)).length, 3, where);
    assert.equal((await credits.left()).left, 50, "a refused call is given back, or we would later promise midnight");
    assert.doesNotMatch(JSON.stringify(result), /secret detail/);
  }
});

test("N2 a service that wants money for itself is another matter", async () => {
  const { checker } = setup({ override: (s) => (s.route_id.startsWith("companyenrich") ? reply(402, { message: "upgrade" }) : undefined) });
  const { companies } = (await checker.check(parseName("Zuvaqen"))).checks;
  assert.ok(companies.state === "failed" && !companies.resting);
});

test("N3 at the stop a name checked before gets its saved answer, with the time it was made and without a paid call", async () => {
  const cache = new AnswerCache();
  await setup({ cache }).checker.check(parseName("Linear"));
  const credits = creditsFor(0);
  const again = setup({ cache, credits });
  const { status, body } = await json(`${await start(again, credits)}/api/check?name=Linear`);
  assert.equal(status, 200);
  assert.ok(again.sent.every((s) => /^(?:vercel|github):/.test(s.route_id)) && again.sent.length <= 2, "only the free lookups of close names");
  assert.equal(body.verdict.restsOn, 6);
  for (const check of Object.values(body.checks) as any[]) assert.ok(check.cached && Math.abs(Date.now() - Date.parse(check.savedAt)) < 60_000, check.id);
});

test("N4 the page offers both saved records with their dates beside every such message", async () => {
  const credits = creditsFor(0);
  const base = await start(setup({ credits }), credits);
  const saved = (await json(`${base}/saved.json`)).body;
  const recorded = (file: string) => JSON.parse(readFileSync(new URL(`../runs/${file}`, import.meta.url), "utf8")).recordedAt;
  assert.deepEqual([saved.comparison.recordedAt, saved.run.recordedAt], [recorded("saved-comparison.json"), recorded("saved-run.json")]);
  const script = readFileSync(new URL("../web/app.ts", import.meta.url), "utf8");
  for (const said of ["Saved comparison, not live", "Saved full run, not live", "We do not know when full live checks start again.", "your time"]) assert.ok(script.includes(said), said);
});
