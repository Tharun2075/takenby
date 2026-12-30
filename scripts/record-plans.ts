/**
 * Records the router's search answers for the tests. Reaches no service and costs no credits.
 *
 *   node scripts/record-plans.ts                          all questions
 *   node scripts/record-plans.ts encyclopedia meanings    only these, the others stay
 */
import { readFileSync, writeFileSync } from "node:fs";
import { McpTools } from "../src/mcp.ts";
import { CHECK_IDS } from "../src/facts.ts";
import { ANY_PLACE, CODE_PLACE, missingFact, NEED_IDS, needOf, searchKey } from "../src/needs.ts";
import { searchScript } from "../src/planner.ts";
import { PLACE_EXAMPLES } from "../tests/example-places.ts";

const key = process.env.PRODUCK_API_KEY;
if (!key) throw new Error("PRODUCK_API_KEY is not set");
const tools = new McpTools("https://agentic.tryproduck.com/mcp", key);
const file = new URL("../tests/fixtures/plans.json", import.meta.url);
const only = process.argv.slice(2);
const recorded: Record<string, unknown> = only.length > 0 ? JSON.parse(readFileSync(file, "utf8")) : {};
const all = [
  ...NEED_IDS.filter((id) => id !== "places").map((id) => ({ key: id as string, need: needOf(id, id === "code" ? CODE_PLACE : undefined) })),
  { key: "places", need: ANY_PLACE },
  ...CHECK_IDS.map((id) => ({ key: `missing ${id}`, need: missingFact(id) })),
  ...PLACE_EXAMPLES.map((place) => ({ key: searchKey("places", place), need: needOf("places", place) })),
];
// A question that is no longer asked is not kept.
const asked = new Set(all.map(({ key }) => key));
for (const old of Object.keys(recorded)) if (!asked.has(old)) delete recorded[old];
const jobs = all.filter(({ key }) => only.length === 0 || only.includes(key));
const waiting = jobs.values();
await Promise.all(Array.from({ length: 5 }, async () => {
  for (const { key, need } of waiting) {
    const started = performance.now();
    const answer = await tools.run("search", searchScript(need), AbortSignal.timeout(30_000)) as { result: unknown };
    if (!answer.result) throw new Error(`${key}: ${JSON.stringify(answer).slice(0, 200)}`);
    recorded[key] = answer;
    console.log(key, Math.round(performance.now() - started), "ms");
  }
}));
const sorted = Object.fromEntries(Object.entries(recorded).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(file,JSON.stringify(sorted, null, 1));
await tools.close();
