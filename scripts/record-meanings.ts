/**
 * Records encyclopedia pages for the tests, one at a time because Wikipedia limits
 * requests. The route is free. The text is from Wikipedia, licence CC BY-SA 4.0.
 */
import { writeFileSync } from "node:fs";
import { McpTools } from "../src/mcp.ts";
import { needOf } from "../src/needs.ts";
import { RouterClient } from "../src/router.ts";

const key = process.env.PRODUCK_API_KEY;
if (!key) throw new Error("PRODUCK_API_KEY is not set");
const tools = new McpTools("https://agentic.tryproduck.com/mcp", key);
const router = new RouterClient({ tools, policy: { maxWaitMs: 30_000 } });
const recorded: Record<string, unknown> = {};
for (const title of ["Hudson", "Micropolis", "Kik", "Linear_(disambiguation)"]) {
  const { body } = await router.call({ service: "wikipedia", routeId: needOf("meanings").known[0]!.routeId, timeoutMs: 20_000, args: { path_params: { title } } });
  recorded[title] = body;
  console.log(title, String(body).length, "characters");
  await new Promise((resolve) => setTimeout(resolve, 2000));
}
writeFileSync(new URL("../tests/fixtures/meanings.json", import.meta.url), JSON.stringify(recorded, null, 1));
await tools.close();
