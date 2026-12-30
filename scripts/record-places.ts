/**
 * Records real place searches for the tests. Each line below is ONE PAID CALL.
 * Run it only when the answers must be renewed, and add the calls to NOTES.md.
 */
import { writeFileSync } from "node:fs";
import { McpTools } from "../src/mcp.ts";

const SEARCHES: Record<string, [string, string[]]> = {
  raycast: ["Raycast", ["producthunt.com"]],
  zuvaqen: ["Zuvaqen", ["producthunt.com"]],
  // Does one busy site push the others out when five share a search? It does.
  crowded: ["Duolingo", ["apps.apple.com", "etsy.com", "play.google.com", "producthunt.com", "pypi.org"]],
};

const key = process.env.PRODUCK_API_KEY;
if (!key) throw new Error("PRODUCK_API_KEY is not set");
const tools = new McpTools("https://agentic.tryproduck.com/mcp", key);
const recorded: Record<string, unknown> = {};
await Promise.all(Object.entries(SEARCHES).map(async ([id, [query, includeDomains]]) => {
  const call = { route_id: "exa:post:/search", body: { query, numResults: includeDomains.length * 5, includeDomains } };
  const answer = await tools.run("execute", `async () => produck.call(${JSON.stringify(call)})`, AbortSignal.timeout(30_000)) as any;
  // Only the fields we read are kept: other fields can hold people's names.
  if (answer.result?.body?.results) {
    answer.result.body = { results: answer.result.body.results.map((r: any) => ({ title: r.title, url: r.url })) };
  }
  recorded[id] = answer;
  console.log(id, answer.error, answer.result?.status, answer.result?.body?.results?.length, "results");
}));
writeFileSync(new URL("../tests/fixtures/places.json", import.meta.url), JSON.stringify(recorded, null, 1));
await tools.close();
