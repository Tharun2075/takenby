/** Records the router's search answers for the tests. Reaches no service and costs no credits. */
import { writeFileSync } from "node:fs";
import { McpTools } from "../src/mcp.ts";
import { CODE_PLACE, NEED_IDS, needOf, PLACE_EXAMPLES, searchKey } from "../src/needs.ts";
import { searchScript } from "../src/planner.ts";

const key = process.env.PRODUCK_API_KEY;
if (!key) throw new Error("PRODUCK_API_KEY is not set");
const tools = new McpTools("https://agentic.tryproduck.com/mcp", key);
const recorded: Record<string, unknown> = {};
const jobs = [
  ...NEED_IDS.filter((id) => id !== "places").map((id) => ({ id, place: id === "code" ? CODE_PLACE : undefined })),
  ...PLACE_EXAMPLES.map((place) => ({ id: "places" as const, place })),
];
const waiting = jobs.values();
await Promise.all(Array.from({ length: 5 }, async () => {
  for (const { id, place } of waiting) {
    const started = performance.now();
    const answer = await tools.run("search", searchScript(needOf(id, place)), AbortSignal.timeout(30_000)) as { result: unknown };
    if (!answer.result) throw new Error(`${searchKey(id, place)}: ${JSON.stringify(answer).slice(0, 200)}`);
    recorded[searchKey(id, place)] = answer;
    console.log(searchKey(id, place), Math.round(performance.now() - started), "ms");
  }
}));
const sorted = Object.fromEntries(Object.entries(recorded).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(new URL("../tests/fixtures/plans.json", import.meta.url), JSON.stringify(sorted, null, 1));
await tools.close();
