import assert from "node:assert/strict";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { createApp } from "../src/server.ts";
import { setup } from "./helpers.ts";

const open: { close(): void }[] = [];
after(() => open.forEach((s) => s.close()));

async function start(options: { perMinute?: number; fail?: string } = {}) {
  const { checker, sent } = setup(options.fail ? { fail: options.fail } : {});
  const server = createApp({ checker, checksPerMinute: options.perMinute ?? 100 });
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
  assert.equal(body.verdict.label, null);
  assert.deepEqual(body.verdict.missing, [{ check: "legal", why: "the service had an error (500)" }]);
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

test("A2 too many checks get 429 with Retry-After", async () => {
  const { base } = await start({ perMinute: 1 });
  await (await fetch(`${base}/api/check?name=Linear`)).text();
  const second = await fetch(`${base}/api/check?name=Linear`);
  assert.equal(second.status, 429);
  const wait = Number(second.headers.get("retry-after"));
  assert.ok(wait >= 1 && wait <= 60);
});

test("A3 the stream sends each result as a line, and the full answer last", async () => {
  const { base } = await start();
  const response = await fetch(`${base}/api/check?name=Linear`, { headers: { accept: "application/x-ndjson" } });
  const lines = (await response.text()).trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines.filter((l) => l.type === "check").length, 6);
  assert.equal(lines.at(-1).type, "done");
  assert.equal(lines.at(-1).answer.verdict.label, "Avoid");
});

test("simultaneous checks of one name ask each service once", async () => {
  const { base, sent } = await start();
  await Promise.all([1, 2, 3].map(async () => (await fetch(`${base}/api/check?name=Zuvaqen`)).text()));
  assert.equal(sent.length, 6);
});

test("A4 the page and its files hold no key, and nothing else is served", async () => {
  const { base, port } = await start();
  for (const path of ["/", "/app.js", "/app.css", "/tokens.css", "/logo/logo-tile.svg", "/fonts/archivo.woff2"]) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get("content-security-policy") ?? "", /default-src 'self'/);
    assert.doesNotMatch(await response.text(), /PRODUCK_API_KEY|Bearer/);
  }
  for (const path of ["/app.ts", "/../package.json", "/.env", "/%2e%2e/src/main.ts", "//evil"]) {
    const status = await new Promise((resolve) => request({ port, host: "127.0.0.1", path }, (r) => { r.resume(); resolve(r.statusCode); }).end());
    assert.equal(status, 404, path);
  }
  assert.equal((await fetch(`${base}/api/check?name=x`, { method: "POST" })).status, 405);
});
