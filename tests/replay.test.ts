/** scripts/replay.ts: our checks run again on failures, without a key and without the network. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Answer } from "../src/facts.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
/** Whoever reaches for the network fails at once. */
const NO_NETWORK = `data:text/javascript,${encodeURIComponent(`
  import net from "node:net"; import dns from "node:dns";
  const no = () => { console.error("NETWORK"); process.exit(9); };
  net.Socket.prototype.connect = no; dns.lookup = no; globalThis.fetch = no;`)}`;
const { PRODUCK_API_KEY: _key, ...env } = process.env;
const command = JSON.parse(read("package.json")).scripts.replay as string;
const [, ...args] = command.split(" ");
const run = spawnSync(process.execPath, ["--import", NO_NETWORK, ...args], { cwd: root, env, encoding: "utf8", timeout: 60_000 });
const lines = run.stdout.trimEnd().split("\n");
const LABEL = /^\[(?:recorded (\d{1,2} \w+ \d{4})|made up)\] ([^,]+), (what came back|what our code did|what the visitor reads): (.+)$/;

test("RP1 it runs without key and network, and every line has a label", () => {
  assert.deepEqual([run.status, run.stderr], [0, ""]);
  assert.ok(lines.length >= 9 && lines.length % 3 === 0);
  lines.forEach((line, i) => assert.equal(LABEL.exec(line)?.[3], ["what came back", "what our code did", "what the visitor reads"][i % 3], line));
  assert.ok(lines.some((l) => l.startsWith("[recorded ")) && lines.some((l) => l.startsWith("[made up]")));
});

test("RP2 a failure is called recorded only when a saved run holds it with that date and we did not cause it", () => {
  const held = readdirSync(new URL("../runs", import.meta.url)).flatMap((file) => {
    const { recordedAt, lines: all } = JSON.parse(read(`runs/${file}`)) as { recordedAt: string; lines?: { answer?: Answer }[] };
    const day = new Date(recordedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    return (all?.at(-1)?.answer?.ran ?? []).flatMap((r) => (r.step === "call" && !r.caused && r.attempts.some((a) => a.outcome !== "ok") ? [`${day} ${r.place}: ${r.service} ${r.attempts[0]!.status ?? r.attempts[0]!.outcome}`] : []));
  });
  const said = lines.flatMap((line) => {
    const [, day, where, what, text] = LABEL.exec(line)!;
    return day && what === "what came back" ? [`${day} ${where}: ${text!.split(",")[0]}`] : [];
  });
  assert.ok(said.length >= 2);
  for (const one of said) assert.ok(held.includes(one), `${one} is not among ${held.join("; ")}`);
  assert.doesNotMatch(run.stdout, /@|prk_|api[_-]?key|bearer/i);
});

test("RP3 no sentence for the visitor is written in the script itself", () => {
  const script = read("scripts/replay.ts");
  for (const own of ["chosenLine", "basicLine", "chosenSaid", "gapLines", "judge"]) assert.match(script, new RegExp(`import .*\\b${own}\\b`), own);
  assert.doesNotMatch(script, /No exact page|could not be checked|Look closer/);
  assert.doesNotMatch(script, /PRODUCK_API_KEY|McpTools/);
  assert.equal(read("README.md").split("\n").filter((l) => /npm run replay|Each line says "recorded"/.test(l)).length, 2);
});
