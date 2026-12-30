/**
 * Records one real run for the page "saved run" and for README.md. It asks real services
 * and COSTS PAID CALLS. Nothing is taken from saved answers.
 *
 *   FAIL=tavily:500 node scripts/save-run.ts Name place.com,other.com
 *   node scripts/save-run.ts Name "" "what is being named" one-kind
 *
 * The second form writes runs/one-kind.json or runs/other-kind.json.
 * FAIL is optional. When it is set, the file and the page say that we caused that failure.
 */
import { writeFileSync } from "node:fs";
import { AnswerCache } from "../src/cache.ts";
import { Checker } from "../src/checker.ts";
import { FileCounts } from "../src/counts.ts";
import { Credits } from "../src/credits.ts";
import { GATE } from "../src/gate.ts";
import { parseFaults } from "../src/faults.ts";
import { parseKind } from "../src/kind.ts";
import { McpTools } from "../src/mcp.ts";
import { parseName } from "../src/names.ts";
import { parsePlaces } from "../src/places.ts";
import { Planner } from "../src/planner.ts";
import { RouterClient } from "../src/router.ts";
import { runCheck, type SavedRun, type StreamLine } from "../src/server.ts";
import { linesWithoutAccounts } from "./without-accounts.ts";

const { PRODUCK_API_KEY: key, FAIL: failureSwitch } = process.env;
if (!key) throw new Error("PRODUCK_API_KEY is not set");
const [typed = "", sites = "", words = "", file = ""] = process.argv.slice(2);
const kind = parseKind(words);
if (kind && (failureSwitch || !["one-kind", "other-kind"].includes(file))) throw new Error("say one-kind or other-kind, and set no FAIL");
const name = parseName(typed);
const places = parsePlaces(sites);
const tools = new McpTools("https://agentic.tryproduck.com/mcp", key);
// The same count as the server's, so these calls are part of the day's limit.
const credits = new Credits(new FileCounts(new URL("../.cache/credits.json", import.meta.url).pathname), { daily: Number(process.env.DAILY_CREDITS ?? 60), event: Number(process.env.EVENT_CREDITS ?? 300), atStart: 3 }, undefined, GATE);
const router = new RouterClient({ tools, credits, faults: parseFaults(failureSwitch, "script") });
const checker = new Checker({ router, planner: new Planner(router), cache: new AnswerCache() });

// As on the server, where the routes of the checks are known before a visitor comes.
if (kind) await checker.warm();
const lines: StreamLine[] = [];
const recordedAt = new Date().toISOString();
const started = performance.now();
const answer = await runCheck(checker, name, places, (line) => { if (line.type !== "asking" && line.type !== "over") lines.push(line); }, kind);
const seconds = Math.round((performance.now() - started) / 100) / 10;
lines.push({ type: "done", answer });
const paidCalls = answer.ran.reduce((sum, row) => sum + (row.step === "call" ? row.paid : 0), 0);
const run: SavedRun = { recordedAt, name: name.display, places, ...(kind && { kind }), failureSwitch: failureSwitch || null, paidCalls, lines: linesWithoutAccounts(lines) };
// A run with a caused failure and one without are different files, so neither passes for the other.
writeFileSync(new URL(kind ? `../runs/${file}.json` : failureSwitch ? "../runs/caused-failure.json" : "../runs/saved-run.json", import.meta.url),`${JSON.stringify(run, null, 1)}\n`);
await tools.close();

console.log(`${name.display} at ${recordedAt}: ${answer.verdict.line} ${paidCalls} paid calls, ${seconds} s.`);
for (const row of answer.ran) {
  const what = `${row.part}${row.place ? ` (${row.place})` : ""}`;
  if (row.step === "search") console.log(`search  ${what}: ${row.servicesFound.join(", ")} -> ${row.picked.map((p) => p.service).join(", ")}`);
  else console.log(`execute ${what}: ${row.routeId} ${row.outcome} ${row.status ?? ""} ${row.ms} ms, ${row.attempts.length} tries, ${row.paid} paid${row.switchedFrom ? `, switched from ${row.switchedFrom}` : ""}${row.caused ? ", failure caused by us" : ""}`);
}
