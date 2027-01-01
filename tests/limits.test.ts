import assert from "node:assert/strict";
import { chmodSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { after, test } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import { FileCounts, MemoryCounts } from "../src/counts.ts";
import { Credits } from "../src/credits.ts";
import { parseName } from "../src/names.ts";
import { CallError } from "../src/reliability.ts";
import { createApp } from "../src/server.ts";
import { VisitorLimit, visitorOf } from "../src/visitors.ts";
import { creditsFor, opened, reply, setup } from "./helpers.ts";
import { ownFolder } from "./temp.ts";

const open: { close(): void }[] = [];
after(() => open.forEach((s) => s.close()));

async function start(options: Parameters<typeof setup>[0] & { visitor?: number; visitorPlain?: number; visitorChecks?: number } = {}) {
  const { checker, sent } = setup(options);
  const server = createApp({
    checker, visitorCredits: options.visitor ?? 1000, visitorPlainCredits: options.visitorPlain, visitorChecks: options.visitorChecks, addressHeader: "cf-connecting-ip", ...(options.credits && { credits: options.credits }),
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  open.push(server);
  const { port } = server.address() as AddressInfo;
  const get = async (path: string, headers: Record<string, string> = {}) => {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { headers });
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: response.headers.get("content-type")?.includes("application/json") ? JSON.parse(text) : text };
  };
  return { get, sent, port };
}
const folder = () => ownFolder();
const isPaid = (s: { route_id: string }) => /^(exa|tavily|companyenrich|firecrawl):/.test(s.route_id);
const from = (address: string) => ({ "cf-connecting-ip": address });

/** The parts of an answer that rest because no limited lookup is left for them. */
const restingIn = (body: any): string[] => [...Object.entries<any>(body.checks), ...(body.places ?? []).map((p: any) => [p.place, p])].filter(([, r]) => r.resting).map(([id]) => id);

test("H1 the eleventh check from one visitor still gets its free checks, and another visitor gets all", async () => {
  const { get, sent } = await start({ visitor: 20, visitorPlain: 20 }); // companies and web are paid, the rest is free, and the second sources never use the part for plain names
  for (let i = 1; i <= 10; i++) assert.deepEqual(restingIn((await get(`/api/check?name=Made${i}`, from("203.0.113.7"))).body), [], `check ${i}`);
  const eleventh = await get("/api/check?name=Made11", from("203.0.113.7"));
  assert.equal(eleventh.status, 200);
  assert.deepEqual(restingIn(eleventh.body), ["companies", "web"]);
  for (const id of ["domains", "legal", "encyclopedia", "code"]) assert.equal(eleventh.body.checks[id].state, "answered", id);
  assert.match(eleventh.body.checks.web.why, /^you have used your share of today's limited lookups/);
  assert.equal(eleventh.body.verdict.advice, "Look closer", "what did not run never reads as free");
  assert.equal(sent.filter(isPaid).length, 20);
  assert.deepEqual(restingIn((await get("/api/check?name=Made12", from("203.0.113.8"))).body), []);
});

test("H1 the free checks are shared by all, so one visitor may have only so many new names checked", async () => {
  const { get, sent } = await start({ visitorChecks: 2 });
  for (const name of ["One", "Two", "One", "Two"]) assert.equal((await get(`/api/check?name=${name}`)).status, 200, "a saved name does not count");
  const before = sent.length;
  const third = await get("/api/check?name=Three");
  assert.equal(third.status, 429);
  assert.ok(Number(third.headers.get("retry-after")) > 0);
  assert.match(third.body.error, /2 new names a day/);
  assert.equal(sent.length, before, "nothing is asked for a refused check");
});

test("H2 each paid call is counted when it is made, so eight checks at once cannot pass a visitor's limit", async () => {
  const one = await start({ visitor: 14 });
  assert.equal((await one.get("/api/check?name=Made&places=a.com,b.com,c.com,d.com,e.com")).status, 200);
  assert.equal(one.sent.filter(isPaid).length, 8, "nothing was found, so no page was read again; the last one is the UK register");
  assert.deepEqual(restingIn((await one.get("/api/check?name=Four&places=a.com")).body), [], "8 of 14 are used, not 12");

  const { get, sent } = await start({ visitor: 30 });
  const places = "&places=a.com,b.com,c.com,d.com,e.com";
  const all = await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map((i) => get(`/api/check?name=Made${i}${places}`)));
  assert.ok(all.every((r) => r.status === 200) && all.some((r) => restingIn(r.body).length > 0));
  assert.equal(sent.filter(isPaid).length, 30);
});

test("H2 a paid call that is tried again, or moves to a second service, counts too", async () => {
  const { get, sent } = await start({ visitor: 9, visitorPlain: 9, override: (s) => (s.route_id.startsWith("tavily") ? reply(500, null) : undefined) });
  // companies 1, web 2 tries and 1 at the second service: 4, while 2 were expected.
  assert.deepEqual(restingIn((await get("/api/check?name=One")).body), []);
  assert.equal(sent.filter(isPaid).length, 4);
  assert.deepEqual(restingIn((await get("/api/check?name=Two")).body), []);
  assert.ok(restingIn((await get("/api/check?name=Three")).body).length > 0);
  assert.equal(sent.filter(isPaid).length, 9);
});

test("H12 one visitor's comparisons and website searches leave a part of their share for plain names", async () => {
  const { get, sent } = await start({ visitor: 6, visitorPlain: 4 });
  const larger = (await get("/api/check?name=Made&places=a.com,b.com,c.com")).body;
  assert.equal(restingIn(larger).length, 1, "3 places want 3 lookups, and 2 are for larger work");
  assert.match(larger.places.find((p: any) => p.resting).why, /your share .* for comparisons and website searches/);
  assert.equal(larger.checks.web.state, "answered");
  assert.deepEqual(restingIn((await get("/api/check?name=Plain")).body), [], "a plain name is still checked in full");
  assert.equal(sent.filter(isPaid).length, 6);
});

test("H12 the day keeps a part for plain names, whoever used up the rest", async () => {
  const day = new Credits(opened(new MemoryCounts()), { daily: 10, event: 100, plain: 4 });
  const { get, sent } = await start({ credits: day });
  for (const [i, address] of ["203.0.113.1", "203.0.113.2"].entries()) await get(`/api/shortlist?names=A${i},B${i},C${i}`, from(address));
  assert.equal(sent.filter(isPaid).length, 6, "the second comparison gets free checks only");
  assert.deepEqual([(await day.left(true)).left, (await day.left()).left], [0, 4]);
  for (const name of ["Plain One", "Plain Two"]) assert.deepEqual(restingIn((await get(`/api/check?name=${name}`, from("203.0.113.3"))).body), [], name);
  assert.equal(sent.filter(isPaid).length, 10);
});

test("H12 a visitor whose share is used up does not take the answer from another one who asks for the same name at that moment", async () => {
  const { get } = await start({ visitor: 2 });
  await get("/api/check?name=First", from("203.0.113.1"));
  const [poor, rich] = await Promise.all(["203.0.113.1", "203.0.113.2"].map((address) => get("/api/check?name=Same", from(address))));
  assert.deepEqual(restingIn(rich!.body), []);
  assert.equal(poor!.status, 200);
});

test("H3 a name with saved answers passes at the limit and makes no paid call", async () => {
  const { get, sent } = await start({ visitor: 3 });
  assert.deepEqual(restingIn((await get("/api/check?name=Zuvaqen")).body), []);
  assert.equal(restingIn((await get("/api/check?name=Other")).body).length, 1);
  const before = sent.length;
  const again = await get("/api/check?name=zuvaqen");
  assert.equal(again.status, 200);
  assert.equal(sent.slice(before).filter(isPaid).length, 0);
  assert.equal(sent.length, before);
});

test("H4 requests that another website makes are refused before any call; agents and our page pass", async () => {
  const { get, sent, port } = await start();
  const own = `http://127.0.0.1:${port}`;
  for (const headers of [{ "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "same-site" }, { origin: "https://evil.example" }, { origin: "null" }] as Record<string, string>[]) {
    for (const path of ["/api/check?name=Zuvaqen", "/api/shortlist?names=Linear,Zuvaqen", "/api/shortlist/cost?names=Linear,Zuvaqen"]) {
      const { status, body } = await get(path, headers);
      assert.equal(status, 403, `${path} ${JSON.stringify(headers)}`);
      assert.match(body.error, /another website/);
    }
  }
  assert.equal(sent.length, 0);
  for (const headers of [{}, { "sec-fetch-site": "same-origin" }, { "sec-fetch-site": "none" }, { origin: own }] as Record<string, string>[]) {
    assert.equal((await get("/api/check?name=Zuvaqen", headers)).status, 200, JSON.stringify(headers));
  }
  assert.equal((await get("/", { "sec-fetch-site": "cross-site" })).status, 200, "a link to our page still works");
});

test("H5 a limit of 0 means none at all, never unlimited", async () => {
  const nobody = await start({ visitor: 0 });
  assert.equal((await nobody.get("/api/check?name=Zuvaqen")).status, 200);
  assert.equal(nobody.sent.filter(isPaid).length, 0);
  const none = await start({ visitorChecks: 0 });
  assert.equal((await none.get("/api/check?name=Zuvaqen")).status, 429);
  assert.equal(none.sent.length, 0);
  const free = await start({ credits: creditsFor(0) });
  assert.equal((await free.get("/api/check?name=Zuvaqen")).status, 200);
  assert.equal(free.sent.filter(isPaid).length, 0);
});

test("H6 the count is written to a temporary file and renamed", async () => {
  const at = folder();
  await creditsFor(60, new FileCounts(join(at, "credits.json"))).spend();
  assert.deepEqual(readdirSync(at), ["credits.json"], "no temporary file is left");
  assert.equal(JSON.parse(readFileSync(join(at, "credits.json"), "utf8"))["takenby:event"].n, 1);
});

test("H6 a count that cannot be written stops paid calls", { skip: process.getuid?.() === 0 && "root may write anywhere" }, async () => {
  const at = folder();
  const credits = creditsFor(60, new FileCounts(join(at, "credits.json")));
  chmodSync(at, 0o500);
  await assert.rejects(credits.spend(), (e: CallError) => e.kind === "budget" && /cannot be read or written/.test(e.message));
  chmodSync(at, 0o700);
  await credits.spend();
});

test("H8 at the daily stop the free checks still run, and the answer says which ones rest", async () => {
  const { get, sent } = await start({ credits: creditsFor(1) });
  const { status, body } = await get("/api/check?name=Zuvaqen&places=producthunt.com");
  assert.equal(status, 200);
  assert.equal(sent.filter(isPaid).length, 1);
  for (const id of ["domains", "legal", "encyclopedia", "code"]) assert.equal(body.checks[id].state, "answered", id);
  const resting = [...Object.values(body.checks), ...body.places].filter((c: any) => c.resting) as any[];
  assert.equal(resting.length, 2, "of companies, web and the place, one took the last call");
  for (const c of resting) assert.match(c.why, /used up; they start again at midnight UTC/);
  assert.equal(body.verdict.label, null, "resting checks never read as nothing found");
});

test("H9 a visitor is told apart by the header the host sets, never by one a visitor can set", () => {
  const request = (headers: object, remoteAddress = "10.0.0.1") => ({ headers, socket: { remoteAddress } }) as any;
  assert.equal(visitorOf(request({ "cf-connecting-ip": "203.0.113.7" }), "cf-connecting-ip"), "203.0.113.7");
  assert.equal(visitorOf(request({ "x-forwarded-for": "1.1.1.1", "cf-connecting-ip": "2.2.2.2" }), undefined), "10.0.0.1");
  assert.equal(visitorOf(request({ "x-forwarded-for": "1.1.1.1" }), "cf-connecting-ip"), "10.0.0.1", "without the header all share one limit");
  assert.equal(visitorOf(request({ "cf-connecting-ip": "anything" }), "cf-connecting-ip"), "10.0.0.1");
  // One home or phone usually has a whole IPv6 /64.
  const six = (address: string) => visitorOf(request({ "cf-connecting-ip": address }), "cf-connecting-ip");
  assert.equal(six("2001:db8:1:2:aaaa::1"), six("2001:0DB8:1:2:bbbb:1:2:3"));
  assert.notEqual(six("2001:db8:1:2::1"), six("2001:db8:1:3::1"));
  assert.equal(six("::ffff:203.0.113.7"), "203.0.113.7");
});

test("H9 a visitor's count ends with the UTC day, and the wait is told", async () => {
  const HOUR = 3_600_000;
  let now = 0;
  const limit = new VisitorLimit(10, new MemoryCounts(() => now), "a secret", () => now);
  assert.equal(await limit.take("a", 6), 0);
  now = HOUR;
  assert.equal(await limit.take("a", 4), 0);
  now = 2 * HOUR;
  assert.equal(await limit.take("a", 1), 22 * 3600);
  assert.equal(await limit.take("a", 0), 0);
  assert.equal(await limit.take("b", 10), 0);
  now = 24 * HOUR + 1;
  assert.equal(await limit.take("a", 6), 0);
  assert.ok(await limit.take("a", 11) > 0, "more than the whole limit never fits");
});

test("H11 a cache that cannot be read or written only makes a check slower", async () => {
  const at = folder();
  const file = join(at, "answers.json");
  writeFileSync(file, "{ damaged");
  chmodSync(at, 0o500);
  const { checker } = setup({ cache: new AnswerCache(file) });
  const answer = await checker.check(parseName("Zuvaqen"));
  assert.ok(Object.values(answer.checks).every((c) => c.state === "answered"));
  chmodSync(at, 0o700);
  assert.ok(existsSync(file));
});

test("H11 when the disk is full or read-only, good answers stay in memory and the log says so once", () => {
  const at = folder();
  chmodSync(at, 0o500);
  const log: string[] = [];
  const cache = new AnswerCache(join(at, "answers.json"), (line) => log.push(line));
  cache.set("a", 1, 24);
  cache.set("b", 2, 24);
  assert.deepEqual([cache.get("a"), cache.get("b")], [1, 2]);
  assert.equal(log.length, 1, "one line, not one for each answer");
  assert.match(log[0]!, /answers\.json could not be written \(E\w+\).*kept in memory/);
  chmodSync(at, 0o700);
  cache.set("c", 3, 24);
  assert.equal(new AnswerCache(join(at, "answers.json")).get("a"), 1, "once there is room again all are written");
});

test("H12 only GET reaches the services", async () => {
  const { port, sent } = await start();
  for (const method of ["HEAD", "POST"]) {
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/check?name=Zuvaqen`, { method })).status, 405, method);
  }
  assert.equal(sent.length, 0);
  assert.equal((await fetch(`http://127.0.0.1:${port}/healthz`)).status, 200);
});
