/**
 * Saves the encyclopedia's answers for the 60 names in tests/fixtures/kinds-names.json, which
 * were written down before any answer was seen. Free routes only, slowly, because Wikipedia
 * limits requests. The text is from Wikipedia, licence CC BY-SA 4.0.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { type DefaultTreeAdapterMap, parse, serialize } from "parse5";
import { McpTools } from "../src/mcp.ts";
import { CallError } from "../src/reliability.ts";
import { RouterClient } from "../src/router.ts";

type Node = DefaultTreeAdapterMap["node"];
const file = (name: string) => new URL(`../tests/fixtures/${name}`, import.meta.url);
const { products, ordinary } = JSON.parse(readFileSync(file("kinds-names.json"), "utf8")) as { products: string[]; ordinary: string[] };
const key = process.env.PRODUCK_API_KEY;
if (!key) throw new Error("PRODUCK_API_KEY is not set");
const tools = new McpTools("https://agentic.tryproduck.com/mcp", key);
const router = new RouterClient({ tools, policy: { retries: 0 } });
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** The limit is shared with others, so after so many refusals we stop and go on another time. */
let refusalsLeft = 12;

/** Keeps the text, the headings and what a link leads to. */
function lighter(html: string): string {
  const page = parse(html);
  const walk = (node: Node): void => {
    if ("attrs" in node) node.attrs = node.attrs.filter((a) => ["href", "rel", "property"].includes(a.name));
    if ("childNodes" in node) {
      node.childNodes = node.childNodes.filter((c) => !["style", "script", "link", "img", "figure", "#comment"].includes(c.nodeName));
      node.childNodes.forEach(walk);
    }
  };
  walk(page);
  return serialize(page).replace(/\s+/g, " ");
}
async function ask(routeId: string, title: string): Promise<{ status: number; body: any }> {
  try {
    const { body } = await router.call({ service: "wikipedia", routeId, timeoutMs: 15_000, args: { path_params: { title: title.replaceAll(" ", "_") } } });
    return { status: 200, body };
  } catch (error) {
    if (error instanceof CallError && error.kind === "not_found") return { status: 404, body: null };
    if (!(error instanceof CallError && error.kind === "rate_limited") || refusalsLeft-- <= 0) throw error;
    await pause(30_000);
    return ask(routeId, title);
  }
}

const saved: Record<string, unknown> = existsSync(file("kinds.json")) ? JSON.parse(readFileSync(file("kinds.json"), "utf8")) : {};
for (const name of [...products, ...ordinary].filter((n) => !(n in saved))) {
  try {
    const page = await ask("wikipedia:get:/page/summary/{title}", name);
    await pause(1000);
    const listed = page.body?.type === "disambiguation";
    const list = page.status === 200 ? await ask("wikipedia:get:/page/html/{title}", listed ? page.body.title : `${name}_(disambiguation)`) : null;
    const { type, title, description, extract, content_urls } = page.body ?? {};
    saved[name] = {
      page: { status: page.status, body: page.body && { type, title, description, extract, content_urls: { desktop: { page: content_urls?.desktop?.page } } } },
      list: list && { status: list.status, body: list.body && lighter(String(list.body)) },
    };
    writeFileSync(file("kinds.json"), `${JSON.stringify(saved, null, 1)}\n`);
    await pause(1000);
  } catch (error) {
    console.log(name, "not saved:", (error as Error).message);
    if (refusalsLeft < 0) break;
  }
}
console.log(Object.keys(saved).length, "of", products.length + ordinary.length, "saved");
await tools.close();
