/**
 * Records the code host's own search, and the model site's refusal, for the tests. Free routes
 * only. Only the fields we read are kept, and accounts of persons get invented names.
 */
import { writeFileSync } from "node:fs";
import { McpTools } from "../src/mcp.ts";

const key = process.env.PRODUCK_API_KEY;
if (!key) throw new Error("PRODUCK_API_KEY is not set");
const tools = new McpTools("https://agentic.tryproduck.com/mcp", key);
const ask = (call: object) => tools.run("execute", `async () => produck.call(${JSON.stringify(call)})`, AbortSignal.timeout(30_000)) as Promise<any>;

const recorded: Record<string, any> = {};
for (const name of ["Linear", "Zuvaqen", "Raycast", "Obsidian"]) {
  const answer = await ask({ route_id: "github:get:/search/repositories", query: { q: `${name} in:name`, per_page: 10 } });
  if (answer.result?.body?.items) {
    let persons = 0;
    answer.result.body = {
      total_count: answer.result.body.total_count,
      items: answer.result.body.items.map((r: any) => {
        const owner = r.owner.type === "User" && r.owner.login.toLowerCase() !== name.toLowerCase() ? `someone-${++persons}` : r.owner.login;
        return {
          name: r.name, full_name: `${owner}/${r.name}`, html_url: `https://github.com/${owner}/${r.name}`, url: `https://api.github.com/repos/${owner}/${r.name}`,
          stargazers_count: r.stargazers_count, pushed_at: r.pushed_at, archived: r.archived,
        };
      }),
    };
  }
  answer.result.headers = {};
  recorded[name.toLowerCase()] = answer;
  console.log(name, answer.result?.status, answer.result?.body?.items?.map((r: any) => `${r.full_name} ${r.stargazers_count}`).join(", "));
}
recorded.refused = await ask({ route_id: "replicate:get:/search", query: { query: "Linear", limit: 10 } });
recorded.refused.result.headers = {};
console.log("model site", recorded.refused.result.status);
writeFileSync(new URL("../tests/fixtures/code.json", import.meta.url), `${JSON.stringify(recorded, null, 1)}\n`);
await tools.close();
