import { AnswerCache } from "./cache.ts";
import { Checker } from "./checker.ts";
import { countStore } from "./counts.ts";
import { Credits } from "./credits.ts";
import { parseFaults } from "./faults.ts";
import { GATE } from "./gate.ts";
import { McpTools } from "./mcp.ts";
import { Planner } from "./planner.ts";
import { RouterClient } from "./router.ts";
import { createApp, NO_KEY } from "./server.ts";
import { LIMITS } from "./settings.ts";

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
const counts = countStore(process.env);
/** Why nothing can be paid or asked, and what to do about it. The page says only what is missing. */
const log = (text: string) => console.error(text);
const credits = new Credits(counts, { daily: whole("DAILY_CREDITS", LIMITS.daily), event: whole("EVENT_CREDITS", LIMITS.event), plain: whole("PLAIN_CREDITS", LIMITS.plain) }, undefined, { atOnce: whole("PAID_AT_ONCE", GATE.atOnce), balance: whole("HELD_BALANCE", GATE.balance) }, log);

const key = setting("PRODUCK_API_KEY");
let checker: Checker | undefined;
if (key) {
  const router = new RouterClient({ tools: new McpTools("https://agentic.tryproduck.com/mcp", key), credits, faults, log });
  checker = new Checker({
    router, planner: new Planner(router), cache: new AnswerCache(`${cacheFolder}answers.json`), placesCount: process.env.PLACES_COUNT !== "off",
  });
}

const port = whole("PORT", 3000);
const server = createApp({
  checker, credits, counts, visitorSecret: setting("VISITOR_SECRET"), visitorCredits: whole("VISITOR_CREDITS", LIMITS.visitor), visitorPlainCredits: whole("VISITOR_PLAIN_CREDITS", LIMITS.visitorPlain), visitorChecks: whole("VISITOR_CHECKS", LIMITS.visitorChecks),
addressHeader: setting("ADDRESS_HEADER"),
});
server.listen(port, async () => {
  console.log(`TakenBy is on http://localhost:${port}`);
  if (!key) return log(NO_KEY);
  const { left, why, order } = await credits.left(); // with an order, the reason stands in the log already
  console.log(`Paid calls left for today: ${left}${why && !order ? `, because ${why}` : ""}`);
  for (const [service, mode] of faults) console.log(`Failure switch: ${service} answers with "${mode}"`);
});
// Find the routes now, so the first visitor does not wait for it.
void checker?.warm();

// A host stops the server with SIGTERM. Checks under way are paid for, so they may end first.
process.once("SIGTERM", () => {
  server.close(async () => {
    // Who has left the page may still have calls on their way. How they end is written down first.
    while (credits.underWay > 0) await new Promise((done) => setTimeout(done, 20));
    process.exit(0);
  });
  server.closeIdleConnections();
  setTimeout(() => process.exit(0), 20_000).unref();
});
