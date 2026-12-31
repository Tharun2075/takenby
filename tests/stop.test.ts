/** The app itself, started by the command in render.yaml, gets the stop signal of a host while paid calls are on their way. The router and the store are stand-ins, and nothing is paid. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { openCount } from "../scripts/open-count.ts";
import { reply } from "./helpers.ts";
import { PAID, pause } from "./holders.ts";
import { standIn } from "./stand-in.ts";
import { standInRouter } from "./stand-in-router.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const COMMAND = /^ +startCommand: (.+)$/m.exec(readFileSync(join(root, "render.yaml"), "utf8"))![1]!;
/** The system gives ports from 32768 on to the other tests, which run at the same time. So this one is taken from below. */
const freePort = async (): Promise<number> => {
  for (;;) {
    const port = 12_000 + Math.floor(Math.random() * 18_000);
    const server = createServer();
    const free = await new Promise<boolean>((done) => { server.once("error", () => done(false)).listen(port, () => done(true)); });
    if (free) await new Promise((done) => server.close(done));
    if (free) return port;
  }
};

/** Three visitors ask, and the app is stopped once 5 paid calls are on their way. Each takes 1.5 s and ends with `status`. */
async function stopped(status: number, leave = false) {
  const router = await standInRouter(async (sent) => {
    if (!PAID.test(sent.route_id)) return undefined;
    await pause(1500);
    return status === 200 ? undefined : { service: reply(status, null) };
  });
  const store = await standIn();
  await openCount(await store.connect(), 0);
  // A copy, because the app keeps its answers beside its code.
  const folder = mkdtempSync(join(tmpdir(), "takenby-stop-"));
  for (const part of ["src", "web", "runs", "package.json"]) cpSync(join(root, part), join(folder, part), { recursive: true });
  symlinkSync(join(root, "node_modules"), join(folder, "node_modules"));
  const port = await freePort();
  const [file, ...words] = COMMAND.split(" ");
  const app = spawn(file!, words, { cwd: folder, stdio: ["ignore", "pipe", "pipe"], env: {
    PATH: process.env.PATH, NODE_ENV: "production", PORT: String(port), PRODUCK_API_KEY: "no real key", COUNT_STORE_URL: store.address, ADDRESS_HEADER: "x-visitor",
    LOCAL_ROUTER: router.address, NODE_OPTIONS: `--import=${new URL("only-local.ts", import.meta.url)}`,
  } });
  const ended = new Promise<{ code: number | null; signal: string | null }>((done) => app.once("exit", (code, signal) => done({ code, signal })));
  try {
    let log = "";
    for (const out of [app.stdout, app.stderr]) out.on("data", (part) => { log += part; });
    for (let i = 0; !/Paid calls left/.test(log); i++) {
      assert.ok(app.exitCode === null && i < 1000, log);
      await pause(20);
    }
    const own = new AbortController();
    const answers = ["Zuvaqena", "Zuvaqenb", "Zuvaqenc"].map((name, i) =>
      fetch(`http://127.0.0.1:${port}/api/check?name=${name}`, { headers: { accept: "application/x-ndjson", "x-visitor": `203.0.113.${i}` }, signal: own.signal }).then((r) => r.text()).then((text) => /"type":"done"/.test(text), () => false));
    for (let i = 0; router.paid().length < 5; i++) {
      assert.ok(i < 500, `only ${router.paid().length} calls: ${log}`);
      await pause(10);
    }
    if (leave) {
      own.abort();
      await pause(50);
    }
    const from = performance.now();
    app.kill("SIGTERM");
    const how = await ended;
    const ms = performance.now() - from;
    const kept = (key: string) => [...store.kept].filter(([k]) => k.startsWith(key)).reduce((sum, [, { value }]) => sum + Number(value), 0);
    return { ...how, ms, sent: router.paid().length, counted: kept("takenby:event"), failed: kept("takenby:failed:"), held: kept("takenby:slot:"), whole: await Promise.all(answers) };
  } finally {
    app.kill("SIGKILL");
    await ended;
    router.close();
    store.stop();
    rmSync(folder, { recursive: true, force: true });
  }
}

test("SG1 stopped while 5 paid calls are on their way, the app ends with 0, and every call is answered or written down as failed", async () => {
  await Promise.all([200, 401].map(async (status) => {
    const { code, signal, ms, sent, counted, failed, held, whole } = await stopped(status);
    assert.deepEqual([code, signal, whole], [0, null, [true, true, true]], String(status));
    assert.ok(ms > 1000 && ms < 20_000, `${status}: ${ms} ms`);
    assert.ok(sent >= 5);
    assert.deepEqual([counted, failed, held], [sent, status === 200 ? 0 : sent, 0], `${status}: counted, failed, and places not given back`);
  }));
});

test("SG2 the same when the visitors have left the page before: nobody waits for the answers, and the calls are written down all the same", async () => {
  const { code, sent, counted, failed, held, whole } = await stopped(401, true);
  assert.deepEqual([code, whole], [0, [false, false, false]]);
  assert.ok(sent >= 5);
  assert.deepEqual([counted, failed, held], [sent, sent, 0]);
});
