import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { CallError, errorFromStatus } from "./reliability.ts";
import type { Tools } from "./router.ts";

/**
 * Turns failed HTTP answers into our own error before the SDK sees them, because
 * the SDK's error does not keep Retry-After. Other methods are left alone: the
 * SDK expects a 405 on its optional GET stream.
 */
const checkedFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  if (init?.method === "POST" && response.status >= 400) {
    await response.body?.cancel();
    throw errorFromStatus(response.status, "outer", { retryAfter: response.headers.get("retry-after") });
  }
  return response;
};

/** The router over the official MCP SDK. One connection is shared by all calls. */
export class McpTools implements Tools {
  readonly #url: URL;
  readonly #key: string;
  #connection: Promise<Client> | undefined;
  #connected = false;

  constructor(url: string, key: string) {
    this.#url = new URL(url);
    this.#key = key;
  }

  async run(tool: "search" | "execute", code: string, signal: AbortSignal): Promise<unknown> {
    const connection = (this.#connection ??= this.#connect());
    try {
      const client = await connection;
      const answer = await client.callTool({ name: tool, arguments: { code } }, undefined, { signal });
      const first = Array.isArray(answer.content) ? (answer.content[0] as { type?: string; text?: string } | undefined) : undefined;
      if (first?.type !== "text" || !first.text) throw new CallError("unreadable", "the router's answer could not be read");
      try {
        return JSON.parse(first.text);
      } catch {
        throw new CallError(answer.isError ? "bad_request" : "unreadable", "the router's answer could not be read");
      }
    } catch (error) {
      // Start a fresh connection next time, unless we ended the call ourselves on
      // a connection that works. One that never opened must not block later calls.
      if (this.#connection === connection && !(signal.aborted && this.#connected)) {
        this.#connection = undefined;
        this.#connected = false;
      }
      throw error;
    }
  }

  async close(): Promise<void> {
    await (await this.#connection)?.close();
  }

  async #connect(): Promise<Client> {
    const client = new Client({ name: "namesake", version: "0.1.0" });
    await client.connect(new StreamableHTTPClientTransport(this.#url, {
      fetch: checkedFetch,
      requestInit: { headers: { Authorization: `Bearer ${this.#key}` } },
    }));
    this.#connected = true;
    return client;
  }
}
