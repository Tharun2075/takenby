/**
 * A small stand-in for the router: the real McpTools speaks to it over HTTP. Its searches are the recorded ones, and the
 * answers of the services are recorded or invented. Nothing leaves this computer and nothing is paid.
 */
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { recordedSearch, type Sent, setup } from "./helpers.ts";
import { answerOf, PAID } from "./holders.ts";

/** What the stand-in does with one call: an answer of a service, or an HTTP status of the router itself. */
export type Does = { service: unknown } | { router: number };

type Closed = number | "never" | { answer: unknown };

export async function standInRouter(does: (sent: Sent) => Does | undefined | Promise<Does | undefined> = () => undefined, /** For everything, also to connect: the router refuses with this HTTP status, or takes the request and never answers. Or it connects, and answers each search and each call with this. As a function it is asked each time. */ given?: Closed | (() => Closed | undefined)) {
  const { answerTo } = setup();
  const sent: Sent[] = [];
  const say = (response: ServerResponse, id: number, result: object) =>
    response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id, result }));
  const server = createServer(async (request, response) => {
    const closed = typeof given === "function" ? given() : given;
    if (request.method !== "POST") return void response.writeHead(405).end();
    if (closed === "never") return;
    if (typeof closed === "number") return void response.writeHead(closed).end();
    let text = "";
    for await (const chunk of request) text += chunk;
    const { id, method, params } = JSON.parse(text) as { id?: number; method: string; params: { protocolVersion?: string; name?: string; arguments?: { code: string } } };
    if (id === undefined) return void response.writeHead(202).end();
    if (method !== "tools/call") return say(response, id, { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "stand-in", version: "1" } });
    const { code } = params.arguments!;
    const payload = (value: unknown) => say(response, id, { content: [{ type: "text", text: JSON.stringify(value) }] });
    if (closed) return payload(closed.answer);
    if (params.name === "search") return payload(recordedSearch(code));
    const call = JSON.parse(code.slice(code.indexOf("(", 12) + 1, -1)) as Sent;
    sent.push(call);
    const done = await does(call);
    if (done && "router" in done) return void response.writeHead(done.router).end();
    payload(done?.service ?? answerOf(call) ?? answerTo(call));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`, sent, paid: () => sent.filter((s) => PAID.test(s.route_id)),
    close: () => { server.closeAllConnections(); server.close(); },
  };
}
