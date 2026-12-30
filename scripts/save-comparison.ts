/**
 * Records one real comparison for the first screen. It asks real services and COSTS PAID CALLS,
 * about 2 for each name. Nothing is taken from saved answers and no failure is switched on.
 *
 *   node scripts/save-comparison.ts One,Two,Three
 */
import { writeFileSync } from "node:fs";
import { AnswerCache } from "../src/cache.ts";
import { Checker } from "../src/checker.ts";
import { FileCounts } from "../src/counts.ts";
import { Credits } from "../src/credits.ts";
import { GATE } from "../src/gate.ts";
import { McpTools } from "../src/mcp.ts";
import { parseNames } from "../src/names.ts";
import { Planner } from "../src/planner.ts";
import { RouterClient } from "../src/router.ts";
import { paidIn, type SavedComparison } from "../src/server.ts";
import { judge } from "../src/verdict.ts";
import { withoutAccounts } from "./without-accounts.ts";

const { PRODUCK_API_KEY: key } = process.env;
if (!key) throw new Error("PRODUCK_API_KEY is not set");
const names = parseNames(process.argv[2] ?? "");
const tools = new McpTools("https://agentic.tryproduck.com/mcp", key);
// The same count as the server's, so these calls are part of the day's limit.
const credits = new Credits(new FileCounts(new URL("../.cache/credits.json", import.meta.url).pathname), { daily: Number(process.env.DAILY_CREDITS ?? 60), event: Number(process.env.EVENT_CREDITS ?? 300), atStart: 3 }, undefined, GATE);
const router = new RouterClient({ tools, credits });
const checker = new Checker({ router, planner: new Planner(router), cache: new AnswerCache() });
await checker.warm();

const recordedAt = new Date().toISOString();
const started = performance.now();
const answers = [];
for (const name of names) answers.push(await checker.check(name));
const run: SavedComparison = { recordedAt, seconds: Math.round((performance.now() - started) / 100) / 10, paidCalls: answers.reduce((sum, a) => sum + paidIn(a), 0), answers: answers.map((a) => withoutAccounts(a, a)) };
writeFileSync(new URL("../runs/saved-comparison.json", import.meta.url), `${JSON.stringify(run, null, 1)}\n`);
await tools.close();

console.log(`${recordedAt}, ${run.seconds} s, ${run.paidCalls} paid calls`);
for (const answer of answers) {
  console.log(`${answer.name}: ${judge(answer).line}`);
  for (const row of answer.ran) if (row.step === "call") console.log(`  ${row.part}: ${row.routeId} ${row.outcome} ${row.status ?? ""} ${row.ms} ms, ${row.paid} paid${row.switchedFrom ? `, switched from ${row.switchedFrom}` : ""}`);
}
