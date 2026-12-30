import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import { DailyCredits } from "../src/credits.ts";
import { parseName } from "../src/names.ts";
import { CallError } from "../src/reliability.ts";
import { createApp } from "../src/server.ts";
import { VisitorLimit, visitorOf } from "../src/visitors.ts";
import { setup } from "./helpers.ts";

const open: { close(): void }[] = [];
after(() => open.forEach((s) => s.close()));

async function start(options: Parameters<typeof setup>[0] & { visitor?: number } = {}) {
  const { checker, sent } = setup(options);
  const server = createApp({
    checker, visitorCredits: options.visitor ?? 1000, addressHeader: "cf-connecting-ip", ...(options.credits && { credits: options.credits }),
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
const folder = () => mkdtempSync(join(tmpdir(), "takenby-"));
const isPaid = (s: { route_id: string }) => /^(exa|tavily|companyenrich|firecrawl):/.test(s.route_id);
const from = (address: string) => ({ "cf-connecting-ip": address });

test("H1 the eleventh check from one visitor is refused, and another visitor is served", async () => {
  const { get, sent } = await start({ visitor: 20 }); // companies and web are paid, the rest is free
  for (let i = 1; i <= 10; i++) assert.equal((await get(`/api/check?name=Made${i}`, from("203.0.113.7"))).status, 200, `check ${i}`);
  const before = sent.length;
  const eleventh = await get("/api/check?name=Made11", from("203.0.113.7"));
  assert.equal(eleventh.status, 429);
  assert.ok(Number(eleventh.headers.get("retry-after")) > 0);
  assert.match(eleventh.body.error, /20 paid calls/);
  assert.equal(sent.length, before, "nothing is asked for a refused check");
  assert.equal((await get("/api/check?name=Made11", from("203.0.113.8"))).status, 200);
});

test("H2 a check counts by its paid calls: up to 12 with five places, and what was not used is given back", async () => {
  const one = await start({ visitor: 14 });
  assert.equal((await one.get("/api/check?name=Made&places=a.com,b.com,c.com,d.com,e.com")).status, 200);
  assert.equal(one.sent.filter(isPaid).length, 7, "nothing was found, so no page was read again");
  assert.equal((await one.get("/api/check?name=Four&places=a.com")).status, 200, "7 of 14 are used, not 12");

  const { get, sent } = await start({ visitor: 30 });
  const places = "&places=a.com,b.com,c.com,d.com,e.com";
  const all = await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map((i) => get(`/api/check?name=Made${i}${places}`)));
  assert.ok(all.some((r) => r.status === 429), "eight at once do not slip through together");
  assert.ok(sent.filter(isPaid).length <= 30);
});

test("H2 a paid call that is tried again, or moves to a second service, counts too", async () => {
  const { get, sent } = await start({ visitor: 9, override: (s) => (s.route_id.startsWith("tavily") ? { result: null, error: { status: 500 } } : undefined) });
  // companies 1, web 2 tries and 1 at the second service: 4, while 2 were expected.
  assert.equal((await get("/api/check?name=One")).status, 200);
  assert.equal(sent.filter(isPaid).length, 4);
  assert.equal((await get("/api/check?name=Two")).status, 200);
  assert.equal((await get("/api/check?name=Three")).status, 429);
});

test("H3 a name with saved answers passes at the limit and makes no paid call", async () => {
  const { get, sent } = await start({ visitor: 3 });
  assert.equal((await get("/api/check?name=Zuvaqen")).status, 200);
  assert.equal((await get("/api/check?name=Other")).status, 429);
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
  assert.equal((await nobody.get("/api/check?name=Zuvaqen")).status, 429);
  assert.equal(nobody.sent.length, 0);
  const free = await start({ credits: new DailyCredits(join(folder(), "credits.json"), { daily: 0, perStart: 5 }) });
  assert.equal((await free.get("/api/check?name=Zuvaqen")).status, 200);
  assert.equal(free.sent.filter(isPaid).length, 0);
  const noStart = new DailyCredits(join(folder(), "credits.json"), { daily: 60, perStart: 0 });
  assert.equal(noStart.left(), 0);
});

test("H6 the count is written to a temporary file and renamed, and a file that cannot be read counts as reached", () => {
  const at = folder();
  const file = join(at, "credits.json");
  const credits = new DailyCredits(file, { daily: 60, perStart: 5 });
  credits.spend();
  assert.deepEqual(readdirSync(at), ["credits.json"], "no temporary file is left");
  assert.equal(JSON.parse(readFileSync(file, "utf8")).used, 1);
  for (const damaged of ["", "{", "[]", "null", '{"day":"2026-12-30"}', '{"day":5,"used":1}', '{"day":"2026-12-30","used":-4}', '{"day":"2026-12-30","used":"0"}']) {
    writeFileSync(file, damaged);
    const broken = new DailyCredits(file, { daily: 60, perStart: 5 });
    assert.equal(broken.left(), 0, damaged);
    assert.throws(() => broken.spend(), (e: CallError) => e.kind === "budget", damaged);
    assert.equal(readFileSync(file, "utf8"), damaged, "the file is left for a person to look at");
  }
});

test("H6 a count that cannot be written stops paid calls", { skip: process.getuid?.() === 0 && "root may write anywhere" }, () => {
  const at = folder();
  chmodSync(at, 0o500);
  const credits = new DailyCredits(join(at, "credits.json"), { daily: 60, perStart: 5 });
  assert.throws(() => credits.spend(), (e: CallError) => e.kind === "budget");
  chmodSync(at, 0o700);
});

test("H7 a restart with an empty disk gives only the small start allowance", () => {
  const spendAll = (credits: DailyCredits) => {
    let n = 0;
    while (credits.left() > 0) { credits.spend(); n++; }
    assert.throws(() => credits.spend(), (e: CallError) => e.kind === "budget");
    return n;
  };
  assert.equal(spendAll(new DailyCredits(join(folder(), "credits.json"), { daily: 60, perStart: 5 })), 5);
  assert.equal(spendAll(new DailyCredits(join(folder(), "credits.json"), { daily: 60, perStart: 5 })), 5, "an empty disk again");
  assert.equal(spendAll(new DailyCredits(join(folder(), "credits.json"), { daily: 3, perStart: 5 })), 3, "never more than the day");
  // With the disk kept, the day's own count goes on.
  const file = join(folder(), "credits.json");
  writeFileSync(file, JSON.stringify({ day: new Date().toISOString().slice(0, 10), used: 50 }));
  assert.equal(spendAll(new DailyCredits(file, { daily: 60, perStart: 5 })), 10);
  // From midnight on a running server knows the whole count.
  let day = "2026-12-30T23:00:00Z";
  const late = new DailyCredits(join(folder(), "credits.json"), { daily: 60, perStart: 5 }, () => Date.parse(day));
  assert.equal(spendAll(late), 5);
  day = "2026-12-31T00:00:01Z";
  assert.equal(late.left(), 60);
});

test("H8 at the daily stop the free checks still run, and the answer says which ones rest", async () => {
  const credits = new DailyCredits(join(folder(), "credits.json"), { daily: 1, perStart: 1 });
  const { get, sent } = await start({ credits });
  const { status, body } = await get("/api/check?name=Zuvaqen&places=producthunt.com");
  assert.equal(status, 200);
  assert.equal(sent.filter(isPaid).length, 1);
  for (const id of ["domains", "legal", "encyclopedia", "code"]) assert.equal(body.checks[id].state, "answered", id);
  const resting = [...Object.values(body.checks), ...body.places].filter((c: any) => c.resting) as any[];
  assert.equal(resting.length, 2, "of companies, web and the place, one took the last call");
  for (const c of resting) assert.match(c.why, /rest until midnight UTC/);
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

test("H9 a visitor's count ends after a day, and the wait is told", () => {
  const limit = new VisitorLimit(10);
  const HOUR = 3_600_000;
  assert.equal(limit.take("a", 6, 0), 0);
  assert.equal(limit.take("a", 4, HOUR), 0);
  assert.equal(limit.take("a", 1, 2 * HOUR), 22 * 3600);
  assert.equal(limit.take("a", 0, 2 * HOUR), 0);
  assert.equal(limit.take("b", 10, 2 * HOUR), 0);
  assert.equal(limit.take("a", 6, 24 * HOUR + 1), 0);
  assert.equal(limit.take("a", 11, 72 * HOUR), 24 * 3600, "more than the whole limit never fits");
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
