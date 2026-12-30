import { AnswerCache } from "./cache.ts";
import { Checker } from "./checker.ts";
import { DailyCredits } from "./credits.ts";
import { parseFaults } from "./faults.ts";
import { McpTools } from "./mcp.ts";
import { Planner } from "./planner.ts";
import { RouterClient } from "./router.ts";
import { createApp } from "./server.ts";

const { PRODUCK_API_KEY, NODE_ENV, FAIL } = process.env;

function positive(name: string, fallback: number): number {
  const value = Number(process.env[name] || fallback);
  if (!Number.isInteger(value) || value < 0) throw new Error(`${name} must be a whole number`);
  return value;
}

if (!PRODUCK_API_KEY) {
  console.error("PRODUCK_API_KEY is not set. See .env.example.");
  process.exit(1);
}

const cacheFolder = new URL("../.cache/", import.meta.url).pathname;
const faults = parseFaults(FAIL, NODE_ENV);
const credits = new DailyCredits(`${cacheFolder}credits.json`, positive("DAILY_CREDITS", 60));
const router = new RouterClient({ tools: new McpTools("https://agentic.tryproduck.com/mcp", PRODUCK_API_KEY), credits, faults });
const checker = new Checker({ router, planner: new Planner(router), cache: new AnswerCache(`${cacheFolder}answers.json`) });
const port = positive("PORT", 3000);

createApp({ checker, credits, checksPerMinute: positive("CHECKS_PER_MINUTE", 20) }).listen(port, () => {
  console.log(`TakenBy is on http://localhost:${port}`);
  for (const [service, mode] of faults) console.log(`Failure switch: ${service} answers with "${mode}"`);
});
// Find the routes now, so the first visitor does not wait for it.
void checker.warm();
