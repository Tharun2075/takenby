/** Records the router's search answers for the tests. Reaches no service and costs no credits. */
import { writeFileSync } from "node:fs";
import { McpTools } from "../src/mcp.ts";
import { NEED_IDS, NEEDS } from "../src/needs.ts";
import { searchScript } from "../src/planner.ts";

const key = process.env.PRODUCK_API_KEY;
if (!key) throw new Error("PRODUCK_API_KEY is not set");
const tools = new McpTools("https://agentic.tryproduck.com/mcp", key);
const recorded: Record<string, unknown> = {};
await Promise.all(NEED_IDS.map(async (id) => {
  const started = performance.now();
  recorded[id] = await tools.run("search", searchScript(NEEDS[id]), AbortSignal.timeout(30_000));
  console.log(id, Math.round(performance.now() - started), "ms", JSON.stringify(recorded[id]).length, "bytes");
}));
writeFileSync(new URL("../tests/fixtures/plans.json", import.meta.url), JSON.stringify(recorded, null, 1));
await tools.close();
