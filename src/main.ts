import { AnswerCache } from "./cache.ts";
import { Checker } from "./checker.ts";
import { DailyCredits } from "./credits.ts";
import { parseFaults } from "./faults.ts";
import { McpTools } from "./mcp.ts";
import { Planner } from "./planner.ts";
import { RouterClient } from "./router.ts";
import { createApp } from "./server.ts";

const { PRODUCK_API_KEY, NODE_ENV, FAIL } = process.env;

/** A whole number from the settings. 0 is a real 0: for a limit it means none at all. */
function whole(name: string, fallback: number): number {
  const text = process.env[name]?.trim();
  if (!text) return fallback;
  if (!/^\d+$/.test(text)) throw new Error(`${name} must be a whole number`);
  return Number(text);
}

if (!PRODUCK_API_KEY) {
  console.error("PRODUCK_API_KEY is not set. See .env.example.");
  process.exit(1);
}

const cacheFolder = new URL("../.cache/", import.meta.url).pathname;
const faults = parseFaults(FAIL, NODE_ENV);
const credits = new DailyCredits(`${cacheFolder}credits.json`, { daily: whole("DAILY_CREDITS", 60), perStart: whole("START_CREDITS", 15) });
if (credits.problem) console.error(credits.problem);
const router = new RouterClient({ tools: new McpTools("https://agentic.tryproduck.com/mcp", PRODUCK_API_KEY), credits, faults });
const checker = new Checker({
  router, planner: new Planner(router), cache: new AnswerCache(`${cacheFolder}answers.json`), placesCount: process.env.PLACES_COUNT !== "off",
});
const port = whole("PORT", 3000);

const server = createApp({ checker, credits, visitorCredits: whole("VISITOR_CREDITS", 30), addressHeader: process.env.ADDRESS_HEADER?.trim() || undefined });
server.listen(port, () => {
  console.log(`TakenBy is on http://localhost:${port}, with ${credits.left()} paid calls left for today`);
  for (const [service, mode] of faults) console.log(`Failure switch: ${service} answers with "${mode}"`);
});
// Find the routes now, so the first visitor does not wait for it.
void checker.warm();

// A host stops the server with SIGTERM. Checks under way are paid for, so they may end first.
process.once("SIGTERM", () => {
  server.close(() => process.exit(0));
  server.closeIdleConnections();
  setTimeout(() => process.exit(0), 20_000).unref();
});
