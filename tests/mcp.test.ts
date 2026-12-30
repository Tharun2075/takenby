import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { inspect } from "node:util";
import { test } from "node:test";
import { McpTools } from "../src/mcp.ts";
import { CallError } from "../src/reliability.ts";
import { RouterClient } from "../src/router.ts";

const KEY = "test-key-never-shown";

/** A tiny MCP server. `onCall` may answer a tool call itself, for example with a 429. */
async function stub(onCall: (n: number) => { status: number; headers?: Record<string, string> } | undefined) {
  let calls = 0;
  const seenKeys = new Set<string | undefined>();
  const server = createServer(async (request, response) => {
    if (request.method !== "POST") return void response.writeHead(405).end();
    seenKeys.add(request.headers.authorization);
    let text = "";
    for await (const chunk of request) text += chunk;
    const message = JSON.parse(text) as { id?: number; method: string; params: { protocolVersion?: string } };
    if (message.id === undefined) return void response.writeHead(202).end();
    let result: object = {
      protocolVersion: message.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "stub", version: "1" },
    };
    if (message.method === "tools/call") {
      const refusal = onCall(++calls);
      if (refusal) return void response.writeHead(refusal.status, refusal.headers).end(`echo ${KEY}`);
      const payload = { result: { status: 200, headers: {}, body: { fine: true }, body_truncated: false, validation_warnings: [] }, error: null };
      result = { content: [{ type: "text", text: JSON.stringify(payload) }] };
    }
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const tools = new McpTools(`http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`, KEY);
  return { tools, seenKeys, calls: () => calls, close: async () => { await tools.close().catch(() => {}); server.close(); server.closeAllConnections(); } };
}
const call = { service: "wikipedia", routeId: "r", timeoutMs: 2000 };

test("R2 R4 an outer 429 with Retry-After is waited for and tried again", async () => {
  const waits: number[] = [];
  const s = await stub((n) => (n === 1 ? { status: 429, headers: { "retry-after": "2" } } : undefined));
  const router = new RouterClient({ tools: s.tools, policy: { sleep: async (ms) => { waits.push(ms); } } });
  const got = await router.call(call);
  assert.deepEqual(got.body, { fine: true });
  assert.deepEqual(waits, [2000]);
  assert.deepEqual([...s.seenKeys], [`Bearer ${KEY}`]);
  await s.close();
});

test("R3 R8 an outer 401 is not retried and the key is not in the error", async () => {
  const s = await stub(() => ({ status: 401 }));
  const router = new RouterClient({ tools: s.tools });
  await assert.rejects(router.call(call), (e: CallError) => {
    assert.equal(e.kind, "auth");
    assert.equal(e.layer, "outer");
    assert.ok(!inspect(e, { depth: 9, showHidden: true }).includes(KEY));
    return true;
  });
  assert.equal(s.calls(), 1);
  await s.close();
});

test("a server that is not there is a network fault", async () => {
  const router = new RouterClient({ tools: new McpTools("http://127.0.0.1:1/mcp", KEY), policy: { sleep: async () => {} } });
  await assert.rejects(router.call(call), (e: CallError) => e.kind === "network" && e.attempts.length === 3);
});
