import { AnswerCache } from "./cache.ts";
import { Checker } from "./checker.ts";
import { FileCounts, RedisCounts } from "./counts.ts";
import { Credits } from "./credits.ts";
import { parseFaults } from "./faults.ts";
import { GATE } from "./gate.ts";
import { McpTools } from "./mcp.ts";
import { Planner } from "./planner.ts";
import { RouterClient } from "./router.ts";
import { createApp, NO_KEY } from "./server.ts";

const { NODE_ENV, FAIL } = process.env;
const setting = (name: string) => process.env[name]?.trim() || undefined;

/** A whole number from the settings. 0 is a real 0: for a limit it means none at all. */
function whole(name: string, fallback: number): number {
  const text = setting(name);
  if (!text) return fallback;
  if (!/^\d+$/.test(text)) throw new Error(`${name} must be a whole number`);
  return Number(text);
}

const cacheFolder = new URL("../.cache/", import.meta.url).pathname;
const faults = parseFaults(FAIL, NODE_ENV);
const storeAddress = setting("COUNT_STORE_URL");
const counts = storeAddress ? new RedisCounts(storeAddress) : new FileCounts(`${cacheFolder}credits.json`);
if (counts instanceof FileCounts && counts.problem) console.error(counts.problem);
const credits = new Credits(counts, {
  daily: whole("DAILY_CREDITS", 60), event: whole("EVENT_CREDITS", 300), plain: whole("PLAIN_CREDITS", 20), atStart: whole("START_CREDITS", 3),firstDay: setting("FIRST_DAY"),
}, undefined, { atOnce: whole("PAID_AT_ONCE", GATE.atOnce), balance: whole("HELD_BALANCE", GATE.balance) });

const key = setting("PRODUCK_API_KEY");
let checker: Checker | undefined;
if (key) {
  const router = new RouterClient({ tools: new McpTools("https://agentic.tryproduck.com/mcp", key), credits, faults });
  checker = new Checker({
    router, planner: new Planner(router), cache: new AnswerCache(`${cacheFolder}answers.json`), placesCount: process.env.PLACES_COUNT !== "off",
  });
}

const port = whole("PORT", 3000);
const server = createApp({
  checker, credits, counts, visitorSecret: setting("VISITOR_SECRET"), visitorCredits: whole("VISITOR_CREDITS", 30), visitorPlainCredits: whole("VISITOR_PLAIN_CREDITS", 10), visitorChecks: whole("VISITOR_CHECKS", 100),
addressHeader: setting("ADDRESS_HEADER"),
});
server.listen(port, async () => {
  console.log(`TakenBy is on http://localhost:${port}`);
  if (!key) return console.log(NO_KEY);
  const { left, why } = await credits.left();
  console.log(`Paid calls left for today: ${left}${why ? `, because ${why}` : ""}`);
  for (const [service, mode] of faults) console.log(`Failure switch: ${service} answers with "${mode}"`);
});
// Find the routes now, so the first visitor does not wait for it.
void checker?.warm();

// A host stops the server with SIGTERM. Checks under way are paid for, so they may end first.
process.once("SIGTERM", () => {
  server.close(() => process.exit(0));
  server.closeIdleConnections();
  setTimeout(() => process.exit(0), 20_000).unref();
});
