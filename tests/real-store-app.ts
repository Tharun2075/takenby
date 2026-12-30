/**
 * The whole app against a real Redis compatible store: web processes of their own, asked over HTTP. Only the router is
 * replaced, by recorded answers, so nothing leaves this computer and no paid call is made. Not a part of `npm test`,
 * because it needs the program of such a store:
 *
 *   node tests/real-store-app.ts <path of valkey-server or redis-server> [folder of the code to test] [port]
 *
 * It starts a store of its own on 127.0.0.1, in memory only, and stops that one at the end. A "paid call" here is one that
 * reached the stand-in for the router. A finding does not end the run: all cases are told, and the exit code is 1.
 */
import { type ChildProcess, execFile, fork, spawn } from "node:child_process";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createClient } from "@redis/client";

const PAID = /^(exa|tavily|firecrawl|companyenrich):/;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

// ---- One web process, as main.ts makes it --------------------------------------

async function app(folder: string): Promise<void> {
  const from = <T>(file: string) => import(pathToFileURL(join(folder, file)).href) as Promise<T>;
  const { setup } = await from<typeof import("./helpers.ts")>("tests/helpers.ts");
  const { countStore } = await from<typeof import("../src/counts.ts")>("src/counts.ts");
  const { Credits } = await from<typeof import("../src/credits.ts")>("src/credits.ts");
  const { GATE } = await from<typeof import("../src/gate.ts")>("src/gate.ts");
  const { createApp } = await from<typeof import("../src/server.ts")>("src/server.ts");
  const number = (name: string) => Number(process.env[name]);
  const counts = countStore(process.env);
  const credits = new Credits(counts, { daily: number("DAILY_CREDITS"), event: number("EVENT_CREDITS"), plain: 0 }, undefined, GATE);
  const { checker, sent, answerTo } = setup({
    credits,
    // A paid service takes a moment, so that calls of several visitors are under way together.
    override: (s) => (PAID.test(s.route_id) ? pause(20).then(() => answerTo(s)) : undefined),
  });
  const server = createApp({ checker, credits, counts, visitorSecret: "the same in every process", visitorCredits: number("VISITOR_CREDITS"), visitorPlainCredits: 0, visitorChecks: 100_000, addressHeader: "x-visitor" });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  process.on("message", () => process.send!({ paid: sent.filter((s) => PAID.test(s.route_id)).length }));
  process.once("disconnect", () => process.exit(0));
  process.send!({ port: (server.address() as AddressInfo).port });
}

interface Limits { day: number; event: number; visitor: number }
const WIDE: Limits = { day: 100_000, event: 100_000, visitor: 100_000 };
interface Web { child: ChildProcess; paid(): Promise<number>; get(path: string, visitor?: string): Promise<{ status: number; ms: number; body: any }>; free(name: string): Promise<{ ms: number; notRun: string | null }>; stop(): Promise<void> }

// ---- The cases -----------------------------------------------------------------

async function main(program: string, folder: string, port: number): Promise<void> {
  const url = `redis://127.0.0.1:${port}`;
  let failed = 0;
  const tell = (ok: boolean, text: string) => {
    if (!ok) failed++;
    console.log(`${ok ? "ok   " : "FAULT"} ${text}`);
  };
  const part = (title: string) => console.log(`\n${title}`);

  let store: ChildProcess | undefined;
  const startStore = async () => {
    store = spawn(program, ["--port", String(port), "--bind", "127.0.0.1", "--save", "", "--appendonly", "no"], { stdio: "ignore" });
    for (let i = 0; i < 100; i++) {
      const raw = createClient({ url, socket: { reconnectStrategy: false } }).on("error", () => {});
      try {
        await raw.connect();
        raw.destroy();
        return;
      } catch { await pause(50); }
      if (store.exitCode !== null) break;
    }
    throw new Error(`the store did not start; is port ${port} taken?`);
  };
  /** It goes at once and saves nothing, as when a host takes it away. */
  const killStore = async () => {
    const gone = once(store!, "exit");
    store!.kill("SIGKILL");
    await gone;
  };
  const ask = async (...command: string[]): Promise<unknown> => {
    const raw = createClient({ url }).on("error", () => {});
    await raw.connect();
    try { return await raw.sendCommand(command); } finally { raw.destroy(); }
  };
  /** Paid calls of the event, as the store has them. */
  const used = async () => { const value = await ask("GET", "takenby:event"); return value === null ? null : Number(value); };
  const openCount = (...words: string[]) => new Promise<string>((done) => {
    execFile(process.execPath, ["--disable-warning=ExperimentalWarning", join(folder, "scripts/open-count.ts"), ...words], { env: { ...process.env, COUNT_STORE_URL: url } }, (_, out, err) => done(`${out}${err}`.trim()));
  });
  const fresh = async (...words: string[]) => { await ask("FLUSHALL"); return openCount(...words); };

  const webs: Web[] = [];
  const startWeb = async (limits: Limits = WIDE): Promise<Web> => {
    const child = fork(fileURLToPath(import.meta.url), ["--app", folder], {
      execArgv: ["--disable-warning=ExperimentalWarning"], stdio: ["ignore", "ignore", "pipe", "ipc"],
      env: { PATH: process.env.PATH, NODE_ENV: "production", COUNT_STORE_URL: url, DAILY_CREDITS: String(limits.day), EVENT_CREDITS: String(limits.event), VISITOR_CREDITS: String(limits.visitor) },
    });
    let log = "";
    child.stderr!.on("data", (text) => { log += text; });
    const [first] = await Promise.race([once(child, "message"), once(child, "exit").then(() => { throw new Error(`the app did not start: ${log}`); })]) as [{ port: number }];
    const at = `http://127.0.0.1:${first.port}`;
    const web: Web = {
      child,
      paid: async () => { child.send("paid"); return ((await once(child, "message"))[0] as { paid: number }).paid; },
      get: async (path, visitor = "one") => {
        const started = performance.now();
        const response = await fetch(at + path, { headers: { "x-visitor": visitor }, signal: AbortSignal.timeout(30_000) });
        const body = await response.json();
        return { status: response.status, ms: Math.round(performance.now() - started), body };
      },
      // When the last of the four free checks lands, line by line as on the page.
      free: async (name) => {
        const started = performance.now();
        const response = await fetch(`${at}/api/check?name=${name}`, { headers: { accept: "application/x-ndjson", "x-visitor": "one" }, signal: AbortSignal.timeout(30_000) });
        const waiting = new Set(["domains", "legal", "encyclopedia", "code"]);
        let [ms, rest, notRun] = [Infinity, "", null as string | null];
        for await (const chunk of response.body!.pipeThrough(new TextDecoderStream())) {
          const lines = (rest + chunk).split("\n");
          rest = lines.pop()!;
          for (const line of lines.filter(Boolean).map((l) => JSON.parse(l))) {
            if (line.type === "check" && line.result.state === "answered" && waiting.delete(line.result.id ?? line.id) && waiting.size === 0) ms = Math.round(performance.now() - started);
            if (line.answer) notRun = line.answer.verdict?.notRun ?? line.verdict?.notRun ?? null;
          }
        }
        return { ms, notRun };
      },
      stop: async () => { if (child.exitCode === null && child.signalCode === null) { const gone = once(child, "exit"); child.kill("SIGKILL"); await gone; } },
    };
    webs.push(web);
    return web;
  };
  let names = 0;
  /** A name nobody asked for yet, so that no saved answer helps. */
  const name = () => `Zuva${[...String(100_000 + names++)].map((digit) => "bcdfghjklm"[Number(digit)]).join("a")}`;
  const check = (web: Web, visitor?: string) => web.get(`/api/check?name=${name()}`, visitor);
  const whyOf = (answer: { body: any }): string => answer.body.verdict?.notRun ?? "";
  /** A new connection takes a moment. Until it stands the page rightly says that the store does not answer. */
  const connected = async (web: Web): Promise<number> => {
    const started = performance.now();
    while ((await web.get("/healthz")).body.paidLookups.includes("does not answer") && performance.now() - started < 20_000) await pause(50);
    return Math.round(performance.now() - started);
  };

  // Stopped from outside, it leaves no store behind. The web processes end when this one does.
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => { store?.kill("SIGKILL"); process.exit(1); });
  try {
    await startStore();
    console.log(`Store: ${String(await ask("INFO", "server")).match(/(?:valkey|redis)_version:\S+/g)?.join(", ")}`);

    part("1 An empty store");
    const web = await startWeb();
    await connected(web);
    let answer = await check(web);
    let health = await web.get("/healthz");
    tell(await web.paid() === 0, `paid calls made: ${await web.paid()}`);
    tell(/is empty/.test(whyOf(answer)), `the page: ${whyOf(answer)}`);
    tell(health.status === 200 && /^resting: .*is empty/.test(health.body.paidLookups), `/healthz: ${health.status} ${health.body.paidLookups}`);

    part("2 The store loses its data while the app runs");
    tell(true, `a person opens it: ${await openCount("--used", "0")}`);
    answer = await check(web);
    const before = await web.paid();
    tell(before > 0 && whyOf(answer) === "" && await used() === before, `open: ${before} paid calls made, and the store has counted ${await used()}`);
    await killStore();
    await startStore();
    for (let i = 0; i < 5; i++) answer = await check(web);
    const back = await connected(web);
    for (let i = 0; i < 5; i++) answer = await check(web);
    tell(await web.paid() === before, `restarted empty, 5 checks at once and 5 when it was connected again after ${back} ms: ${await web.paid() - before} more paid calls`);
    tell(/is empty/.test(whyOf(answer)), `the page: ${whyOf(answer)}`);
    const again = await startWeb();
    await connected(again);
    for (let i = 0; i < 5; i++) answer = await check(again);
    tell(await again.paid() === 0 && /is empty/.test(whyOf(answer)), `the app restarted too, 5 checks: ${await again.paid()} paid calls`);
    tell(await used() === null, "nothing has written a new count by itself");
    tell(true, `a person opens it: ${await openCount("--used", String(before))}`);
    await check(web);
    tell(await web.paid() > before, `open again: ${await web.paid() - before} more paid calls, and the store has ${await used()}`);

    part("3 A silent store, and one that is gone");
    const normal = Math.max(...[await web.free(name()), await web.free(name()), await web.free(name())].map((f) => f.ms));
    console.log(`      with a working store the four free checks land within ${normal} ms, /healthz answers in ${(await web.get("/healthz")).ms} ms`);
    for (const [what, stop, back] of [
      ["silent (SIGSTOP)", async () => { store!.kill("SIGSTOP"); }, async () => { store!.kill("SIGCONT"); }],
      ["gone", killStore, startStore],
    ] as const) {
      const paid = await web.paid();
      await stop();
      const free = [await web.free(name())];
      // Half a minute would show no more: the app looks for a new connection every few seconds.
      for (let i = 0; i < 8; i++) {
        await pause(1000);
        free.push(await web.free(name()));
      }
      health = await web.get("/healthz");
      answer = await check(web);
      tell(await web.paid() === paid, `${what}: ${await web.paid() - paid} paid calls`);
      tell(free.every((f) => f.ms <= normal + 200), `${what}: in 9 checks, one a second, the four free checks landed after ${free.map((f) => f.ms).join(", ")} ms`);
      tell(health.status === 200 && health.ms < 1400 && /^resting:/.test(health.body.paidLookups), `${what}: /healthz ${health.status} after ${health.ms} ms: ${health.body.paidLookups}`);
      tell(/does not answer/.test(whyOf(answer)), `${what}: the page: ${whyOf(answer)}`);
      await back();
      const after = await connected(web);
      const { paidLookups } = (await web.get("/healthz")).body;
      tell(what === "gone" ? /is empty/.test(paidLookups) : paidLookups === "open", `${what}, and back: after ${after} ms /healthz says "${paidLookups.slice(0, 60)}"`);
    }

    part("4 A limit is raised while the count is open");
    for (const which of ["day", "event"] as const) {
      await fresh("--used", "0");
      const low = await startWeb({ ...WIDE, [which]: 4 });
      for (let i = 0; i < 4; i++) answer = await check(low);
      const at = await used();
      const said = (await low.get("/healthz")).body.paidLookups;
      await low.stop();
      const high = await startWeb({ ...WIDE, [which]: 10 });
      await connected(high);
      const open = (await high.get("/healthz")).body.paidLookups;
      const same = await used();
      for (let i = 0; i < 6; i++) await check(high);
      tell(at === 4 && same === 4 && open === "open", `${which}: at ${at} of 4 it said "${said.slice(0, 70)}…"; started with 10 it is "${open}", with ${same} used`);
      tell(await used() === 10 && await high.paid() === 6, `${which}: then ${await high.paid()} more, up to ${await used()}`);
      await high.stop();
    }

    // The same opening as above without a program of its own for each round, which takes a second.
    const { openCount: openHere } = await import(pathToFileURL(join(folder, "scripts/open-count.ts")).href) as typeof import("../scripts/open-count.ts");
    const { RedisCounts } = await import(pathToFileURL(join(folder, "src/counts.ts")).href) as typeof import("../src/counts.ts");
    const counts = new RedisCounts(url);
    await counts.ready();
    const rounds = 10;
    for (const [title, processes] of [["5 At the same moment, one process", 1], ["6 At the same moment, two processes on one store", 2]] as const) {
      part(title);
      for (const which of ["day", "event", "visitor"] as const) for (const [visitors, left] of [[2, 1], [2, 3], [40, 5]] as const) {
        const limit = 30;
        const pair = await Promise.all(Array.from({ length: processes }, () => startWeb({ ...WIDE, [which]: limit })));
        await Promise.all(pair.map(connected));
        const made: number[] = [];
        const counted: (number | null)[] = [];
        for (let round = 0; round < rounds; round++) {
          const start = limit - left;
          await ask("FLUSHALL");
          await openHere(counts, which === "visitor" ? 0 : start, which === "day" ? start : 0);
          const visitor = `visitor ${which} ${visitors} ${round}`;
          // A visitor's own share is used up by real checks first, two calls each.
          if (which === "visitor") for (let i = 0; i < Math.floor(start / 2); i++) await check(pair[i % processes]!, visitor);
          const spent = which === "visitor" ? Math.floor(start / 2) * 2 : 0;
          const paid = async () => (await Promise.all(pair.map((w) => w.paid()))).reduce((a, b) => a + b, 0);
          const earlier = await paid();
          const all = await Promise.all(Array.from({ length: visitors }, (_, i) => check(pair[i % processes]!, which === "visitor" ? visitor : `${visitor} ${i}`)));
          if (all.some((a) => a.status !== 200)) throw new Error(`a check answered ${all.find((a) => a.status !== 200)!.status}`);
          made.push(await paid() - earlier);
          counted.push((await used())! - (which === "visitor" ? spent : start));
        }
        const room = which === "visitor" ? limit - Math.floor((limit - left) / 2) * 2 : left;
        tell(made.every((n) => n <= room), `${which}, ${visitors} checks at once with ${room} calls left, ${rounds} rounds: ${made.join(" ")} made`);
        tell(made.every((n, i) => n === counted[i]), `${which}: the store counted ${counted.join(" ")}`);
        if (made.some((n) => n < Math.min(room, visitors * 2))) console.log("      fewer than there was room for in some rounds");
        await Promise.all(pair.map((w) => w.stop()));
      }
    }
    counts.close();
    console.log(failed === 0 ? "\nall ok" : `\n${failed} FAULTS`);
  } finally {
    await Promise.all(webs.map((w) => w.stop()));
    store?.kill("SIGKILL");
  }
  process.exit(failed === 0 ? 0 : 1);
}

const [first, second, third = "6401"] = process.argv.slice(2);
if (first === "--app") await app(second!);
else if (first) await main(first, resolve(second ?? fileURLToPath(new URL("..", import.meta.url))), Number(third));
else throw new Error("Give the path of valkey-server or redis-server.");
