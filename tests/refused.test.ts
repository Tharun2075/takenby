/** The paid services, or the router itself, refuse us. A small server on this computer refuses over HTTP, and the real client asks it. Nothing is paid. */
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import { Checker } from "../src/checker.ts";
import { MemoryCounts } from "../src/counts.ts";
import { Credits } from "../src/credits.ts";
import { GATE } from "../src/gate.ts";
import { McpTools } from "../src/mcp.ts";
import { Planner } from "../src/planner.ts";
import { RouterClient } from "../src/router.ts";
import { createApp } from "../src/server.ts";
import { LIMITS } from "../src/settings.ts";
import { browser, found, pause } from "./browser.ts";
import { opened, reply, type Sent } from "./helpers.ts";
import { PAID } from "./holders.ts";
import { type Does, standInRouter } from "./stand-in-router.ts";

const closing: (() => void)[] = [];
after(() => closing.forEach((close) => close()));

const CASES: [string, Does, string][] = [
  ["a service answers 401", { service: reply(401, null) }, "the service refused access (401)"],
  ["a service answers 403", { service: reply(403, null) }, "the service refused access (403)"],
  ["the router answers 401", { router: 401 }, "the router refused access (401)"],
  ["the router answers 403", { router: 403 }, "the router refused access (403)"],
  ["the router answers 200 and tells of a 401", { service: { result: null, error: { status: 401 } } }, "the router refused access (401)"],
];
const TODAY = "8 failures of limited lookups were counted in the last 24 hours (an outage counts as one), so we send no more until some of them are a day old";
const REFUSED = "8 failures of limited lookups were counted in the last 24 hours, all of them because the paid services or the router refused us, so we send no more until some of them are a day old";
const FREE = ["domains", "legal", "encyclopedia", "code"];

/** The app as main.ts makes it, before a router that answers paid calls with `does`. */
async function app(does: (sent: Sent, n: number) => Does | undefined, store = opened(new MemoryCounts()), closed?: number) {
  const router = await standInRouter((sent) => (PAID.test(sent.route_id) ? does(sent, router.paid().length) : undefined), closed);
  const credits = new Credits(store, LIMITS, undefined, GATE);
  const client = new RouterClient({ tools: new McpTools(router.address, "no real key"), credits });
  const checker = new Checker({ router: client, planner: new Planner(client), cache: new AnswerCache(), spacingMs: 0 });
  const server = createApp({ checker, credits, counts: store, visitorCredits: 1000, addressHeader: "x-visitor" });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  closing.push(() => { server.closeAllConnections(); server.close(); router.close(); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const get = async (path: string) => (await (await fetch(`${base}${path}`)).json()) as any;
  return { base, get, router, store, check: (name: string) => get(`/api/check?name=${name}`) };
}
/** Nothing in the answer reads as if the name were free, or as if a limit were used up. */
function isHonest(body: any, what: string): void {
  assert.equal(body.verdict.label, null, what);
  assert.notEqual(body.verdict.advice, "Take it", what);
  assert.doesNotMatch(`${body.verdict.line} ${body.verdict.rest}`, /is free|No exact match|Take it|clear|All 6 checks/i, what);
  assert.doesNotMatch(JSON.stringify(body), /used up|used your share/, what);
}
const isWhole = (body: any, what: string) => { for (const id of FREE) assert.equal(body.checks[id].state, "answered", `${what}: ${id}`); };

test("RF1 a paid call is refused: the answer says by whom, the free checks are there, no name reads as free, and no call is sent twice", async () => {
  await Promise.all(CASES.map(async ([what, does, why]) => {
    const { check, router } = await app(() => does);
    const body = await check("Zuvaqen");
    isWhole(body, what);
    isHonest(body, what);
    for (const id of ["companies", "web"]) assert.equal(body.checks[id].why, why, `${what}: ${id}`);
    assert.match(body.verdict.line, /^No exact page found, but companies and web pages could not be checked\.$/);
    const sent = router.paid().map((s) => JSON.stringify(s));
    assert.ok(sent.length > 0);
    assert.equal(new Set(sent).size, sent.length, `${what}: the same call twice`);
    for (const row of body.ran) if (row.step === "call" && row.outcome === "auth") assert.equal(row.attempts.length, 1, what);
    assert.equal(body.mayFinish, undefined, "the page does not ask again by itself");
  }));
});

test("RF2 once 8 were refused no more is sent, and the page and /healthz say that they were refused", async () => {
  await Promise.all(CASES.map(async ([what, does, why]) => {
    const { check, get, router } = await app(() => does);
    for (const name of ["Zuvaqen", "Velmora", "Quillhaven"]) await check(name);
    assert.equal(router.paid().length, 8, what);
    const body = await check("Zuvaqen");
    assert.equal(router.paid().length, 8, what);
    isWhole(body, what);
    isHonest(body, what);
    for (const id of ["companies", "web"]) assert.equal(body.checks[id].why, REFUSED, `${what}: ${id}`);
    assert.equal(body.verdict.notRun, `Not checked: companies and web pages. The reason: ${REFUSED}. What they would have found is not known.`);
    const { ok, paidLookups } = await get("/healthz");
    assert.equal(ok, true);
    assert.match(paidLookups, new RegExp(`^resting: ${REFUSED}; refused: ${why.replace(/[()]/g, "\\$&")}, since 2\\d{3}-\\d\\d-\\d\\dT[\\d:.]+Z$`));
    // A holder that a free check finds is still named, and a comparison names no winner.
    assert.equal((await check("Velmora")).verdict.advice, "Avoid");
    const list = await get("/api/shortlist?names=Zuvaqen,Marl");
    assert.doesNotMatch(JSON.stringify(list), /used up|used your share|Take it/);
    assert.ok(JSON.stringify(list).includes("refused us"));
  }));
});

test("RF3 when one failure was another one, or this server does not know what they were, the sentence only says how many failed", async () => {
  const mixed = await app((_, n) => (n === 3 ? { service: reply(400, null) } : { service: reply(401, null) }));
  for (const name of ["Zuvaqen", "Velmora", "Quillhaven"]) await mixed.check(name);
  assert.equal(mixed.router.paid().length, 8);
  assert.ok((await mixed.get("/healthz")).paidLookups.startsWith(`resting: ${TODAY}`));

  // A restart after all 8, and one after 5 of them.
  const before = await app(() => ({ router: 401 }));
  for (const name of ["Zuvaqen", "Velmora", "Quillhaven"]) await before.check(name);
  assert.ok((await before.get("/healthz")).paidLookups.startsWith(`resting: ${REFUSED}`));
  const restarted = await app(() => ({ router: 401 }), before.store);
  assert.ok((await restarted.get("/healthz")).paidLookups.startsWith(`resting: ${TODAY}`));
  assert.equal((await restarted.check("Zuvaqen")).checks.web.why, TODAY);
  const half = await app(() => ({ router: 401 }));
  await half.check("Zuvaqen");
  const failed = half.router.paid().length;
  assert.ok(failed > 0 && failed < 8);
  const rest = await app(() => ({ router: 401 }), half.store);
  for (const name of ["Velmora", "Quillhaven", "Marl"]) await rest.check(name);
  assert.equal(failed + rest.router.paid().length, 8);
  assert.ok((await rest.get("/healthz")).paidLookups.startsWith(`resting: ${TODAY}`));
});

test("RF4 the router refuses everything, also its search and the connection: every check says so, and nothing reads as free", async () => {
  const { check, get } = await app(() => undefined, undefined, 401);
  const body = await check("Zuvaqen");
  isHonest(body, "closed");
  assert.equal(body.verdict.line, "Zuvaqen could not be checked now. This says nothing about the name.");
  for (const [id, result] of Object.entries<any>(body.checks)) assert.deepEqual([result.state, result.why], ["failed", "the router refused access (401)"], id);
  await check("Velmora");
  await check("Quillhaven");
  assert.ok((await get("/healthz")).paidLookups.startsWith(`resting: ${REFUSED}`));
});

test("RF5 on the page: first who refused, then that all 8 were refused, with the free checks beside it", { skip: found ? false : "no Chromium is installed here" }, async () => {
  const { base } = await app(() => ({ router: 401 }));
  const page = await browser();
  try {
    const read = async (name: string) => {
      await page.open(`${base}/`, 1280);
      const until = async (what: string) => { for (let i = 0; i < 400; i++) { if (await page.js(what)) return; await pause(25); } assert.fail(`never: ${what}`); };
      await until(`document.readyState === "complete" && !document.getElementById("hero").hidden`);
      await page.js(`(() => { document.getElementById("name").value = ${JSON.stringify(name)}; document.getElementById("kind").value = ""; document.getElementById("form").requestSubmit(); })()`);
      await until(`document.getElementById("lines").getClientRects().length > 0 && !document.getElementById("verdict").innerText.startsWith("Checking")`);
      await pause(200);
      const shown = (await page.js(`document.querySelector("main").innerText`)) as string;
      // This one stands there always, and says what a limit is.
      const always = "Checking is free for you. We can ask some services only so many times a day. After that the other checks still run";
      assert.ok(shown.includes(always));
      return shown.replace(always, "");
    };
    const first = await read("Zuvaqen");
    assert.match(first, /the router refused access \(401\)/);
    assert.doesNotMatch(first, /used up|Take it/);
    await read("Velmora");
    await read("Quillhaven");
    const last = await read("Marl");
    assert.ok(last.includes(REFUSED), last.slice(0, 1500));
    assert.match(last, /The other checks (?:still ran|keep working)/);
    assert.doesNotMatch(last, /used up|Take it/);
  } finally {
    await page.close();
  }
});
