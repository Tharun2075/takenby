/** A small stand-in for a Redis compatible store: the real client speaks to it over a real socket. */
import { type AddressInfo, createServer, type Socket } from "node:net";
import { after } from "node:test";
import { RedisCounts } from "../src/counts.ts";

const closing: (() => void)[] = [];
after(() => closing.forEach((close) => close()));

/** `silent` takes connections and never answers. */
export async function standIn(silent = false) {
  const kept = new Map<string, { value: string; until: number }>();
  const commands: string[][] = [];
  const sockets = new Set<Socket>();
  const answer = ([name = "", key = "", ...rest]: string[]): string => {
    const now = Date.now();
    if ((kept.get(key)?.until ?? Infinity) <= now) kept.delete(key);
    switch (name.toUpperCase()) {
      case "SET": {
        const at = rest.findIndex((r) => r.toUpperCase() === "PXAT");
        if (rest.some((r) => r.toUpperCase() === "NX") && kept.has(key)) return "$-1\r\n";
        kept.set(key, { value: rest[0]!, until: at < 0 ? Infinity : Number(rest[at + 1]) });
        return "+OK\r\n";
      }
      case "INCRBY": {
        const old = kept.get(key);
        const value = Number(old?.value ?? 0) + Number(rest[0]);
        kept.set(key, { value: String(value), until: old?.until ?? Infinity });
        return `:${value}\r\n`;
      }
      case "GET": {
        const found = kept.get(key);
        return found ? `$${found.value.length}\r\n${found.value}\r\n` : "$-1\r\n";
      }
      case "DEL": return kept.delete(key) ? ":1\r\n" : ":0\r\n";
      default: return "+OK\r\n";
    }
  };
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => {});
    let text = "";
    socket.on("data", (chunk) => {
      text += chunk.toString("latin1");
      while (!silent) {
        const count = /^\*(\d+)\r\n/.exec(text);
        if (!count) return;
        let rest = text.slice(count[0].length);
        const words: string[] = [];
        for (let i = 0; i < Number(count[1]); i++) {
          const size = /^\$(\d+)\r\n/.exec(rest);
          if (!size || rest.length < size[0].length + Number(size[1]) + 2) return;
          words.push(rest.slice(size[0].length, size[0].length + Number(size[1])));
          rest = rest.slice(size[0].length + Number(size[1]) + 2);
        }
        text = rest;
        commands.push(words);
        socket.write(answer(words));
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const stop = () => {
    server.close();
    sockets.forEach((s) => s.destroy());
  };
  closing.push(stop);
  const address = `redis://127.0.0.1:${port}`;
  /** One web process with its own connection. */
  const connect = async () => {
    const store = new RedisCounts(address);
    closing.push(() => store.close());
    for (let i = 0; i < 100 && !silent; i++) {
      try {
        await store.read("ready?");
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    }
    return store;
  };
  /** What a restart of a store that lives in memory only does: every key is gone. */
  const wipe = () => kept.clear();
  return { connect, stop, wipe, kept, commands, address };
}
