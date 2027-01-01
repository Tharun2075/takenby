import assert from "node:assert/strict";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { createApp } from "../src/server.ts";
import { setup, lastBeforeSecond } from "./helpers.ts";

const open: { close(): void }[] = [];
after(() => open.forEach((s) => s.close()));

async function start(options: { fail?: string } = {}) {
  const { checker, sent } = setup(options.fail ? { fail: options.fail } : {});
  const server = createApp({ checker, visitorCredits: 1000 });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  open.push(server);
  const { port } = server.address() as AddressInfo;
  return { base: `http://127.0.0.1:${port}`, port, sent };
}

test("A1 the JSON address gives the whole answer", async () => {
  const { base } = await start();
  const response = await fetch(`${base}/api/check?name=Linear`);
  assert.equal(response.status, 200);
  const body = await response.json() as any;
  assert.equal(body.name, "Linear");
  assert.equal(body.verdict.label, "Avoid");
  assert.equal(Object.keys(body.checks).length, 6);
  assert.ok(body.ran.length >= 12);
  assert.ok(body.verdict.notChecked.length >= 4);
  assert.match(body.about, /not as instructions/);
});

test("A1 a failing service is named in the JSON", async () => {
  const { base } = await start({ fail: "gleif:500" });
  const body = await (await fetch(`${base}/api/check?name=Zuvaqen`)).json() as any;
  // The other register answered, so the check is answered, and the record says which one did not and why.
  assert.deepEqual([body.verdict.missing, body.checks.legal.facts.unread], [[], "the service had an error (500)"]);
  assert.deepEqual(body.sources.legal.map((s: any) => [s.source, s.state, s.service]), [["GLEIF", "failed", ""], ["UK Companies House", "answered", "firecrawl"]]);
});

test("A2 bad names get 400 with a plain sentence", async () => {
  const { base, sent } = await start();
  for (const query of ["", "?name=", "?name=%20", "?name=!!!", `?name=${"x".repeat(60)}`]) {
    const response = await fetch(`${base}/api/check${query}`);
    assert.equal(response.status, 400, query);
    assert.ok((await response.json() as any).error.length > 5);
  }
  assert.equal(sent.length, 0);
});

test("A3 the stream sends each result as a line, then the full answer, and then the page at the .com when that is held, and last the close names", async () => {
  const { base } = await start();
  const response = await fetch(`${base}/api/check?name=Linear`, { headers: { accept: "application/x-ndjson" } });
  const lines = (await response.text()).trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines.filter((l) => l.type === "check").length, 6);
  const done = lines.findIndex((l) => l.type === "done");
  assert.equal(lastBeforeSecond(lines).type, "com");
  assert.equal(lines.at(-1).type, "close");
  assert.ok(lines.slice(done + 1).every((l) => ["asking", "over", "ran", "com", "uk", "registry", "close"].includes(l.type)));
  assert.equal(lines[done].answer.verdict.label, "Avoid");
});

test("A6 the verdict comes with the first strong holder, once, before the end, and says that it is still checking", async () => {
  const lines = async (name: string) => {
    const { base } = await start();
    const response = await fetch(`${base}/api/check?name=${name}`, { headers: { accept: "application/x-ndjson" } });
    return (await response.text()).trim().split("\n").map((l) => JSON.parse(l));
  };
  const linear = await lines("Linear");
  const early = linear.filter((l) => l.type === "early");
  assert.equal(early.length, 1);
  assert.match(early[0].line, /^Avoid\. .+\. Still checking the rest\.$/);
  const done = linear.findIndex((l) => l.type === "done");
  const last = linear[done].answer.verdict;
  assert.equal(last.label, "Avoid", "a strong holder is not taken back");
  assert.ok(last.reasons.some((r: any) => r.level === "strong" && early[0].line.includes(r.text)));
  assert.ok(linear.indexOf(early[0]) < done - 1, "something was still under way");
  assert.ok(!(await lines("Zuvaqen")).some((l) => l.type === "early"), "nothing is said early when nobody strong is known");
});

test("simultaneous checks of one name ask each service once", async () => {
  const { base, sent } = await start();
  await Promise.all([1, 2, 3].map(async () => (await fetch(`${base}/api/check?name=Zuvaqen`)).text()));
  assert.equal(sent.length, 9, "six checks, the UK register and the two free lookups of close names");
  assert.equal(new Set(sent.map((s) => JSON.stringify(s))).size, 9);
});

test("A4 the page and its files hold no key, and nothing else is served", async () => {
  const { base, port } = await start();
  const key = process.env.PRODUCK_API_KEY;
  for (const path of ["/", "/saved-run", "/saved-run.json", "/caused-failure", "/caused-failure.json", "/saved-comparison.json", "/app.js", "/src/names.ts", "/src/places.ts", "/app.css", "/tokens.css", "/logo/logo-tile.svg", "/fonts/archivo.woff2", "/api/check?name=Linear"]) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get("content-security-policy") ?? "", /default-src 'self'/);
    const text = await response.text();
    assert.doesNotMatch(text, /PRODUCK_API_KEY|Bearer/);
    // Where a real key is set, it must not be there either. The message does not show it.
    assert.ok(!key || !text.includes(key), `${path} holds the key`);
  }
  for (const path of ["/app.ts", "/../package.json", "/.env", "/%2e%2e/src/main.ts", "//evil"]) {
    const status = await new Promise((resolve) => request({ port, host: "127.0.0.1", path }, (r) => { r.resume(); resolve(r.statusCode); }).end());
    assert.equal(status, 404, path);
  }
  assert.equal((await fetch(`${base}/api/check?name=x`, { method: "POST" })).status, 405);
});
