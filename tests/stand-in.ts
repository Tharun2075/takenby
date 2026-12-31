/**
 * A small stand-in for a Redis compatible store: the real client speaks to it over a real socket. The two scripts of
 * src/counts.ts are done here in plain words; tests/real-store.ts runs the scripts themselves in a real store.
 */
import { type AddressInfo, createServer, type Socket } from "node:net";
import { after } from "node:test";
import { ADD_SCRIPT, RedisCounts, REPLACE_SCRIPT } from "../src/counts.ts";

const closing: (() => void)[] = [];
after(() => closing.forEach((close) => close()));

/** `silent` takes connections and never answers. */
export async function standIn(silent = false) {
  const kept = new Map<string, { value: string; until: number }>();
  const commands: string[][] = [];
  const sockets = new Set<Socket>();
  /** Connections that stay open and get no answer any more. */
  const hushed = new Set<Socket>();
  const faults = {
    /** How long every answer takes. */ delayMs: 0, /** The same for one command only, by a word in it. */ late: "",
    /** What every script is refused with, as "NOPERM this user has no permissions to run the 'eval' command". */ refuse: "",
    /** A key that holds a list and no number. */ list: "",
  };
  const WRONG = "-WRONGTYPE Operation against a key holding the wrong kind of value\r\n";
  const add = (key: string, n: number, until: number) => {
    const old = kept.get(key);
    const value = Number(old?.value ?? 0) + n;
    kept.set(key, { value: String(value), until: old?.until ?? until });
    return value;
  };
  const script = (text: string, words: string[]): string => {
    const [keys, given] = [words.slice(1, 1 + Number(words[0])), words.slice(1 + Number(words[0]))];
    if (faults.refuse) return `-${faults.refuse}\r\n`;
    if (keys.includes(faults.list)) return WRONG;
    if (text === ADD_SCRIPT) {
      const [n = "", until = "", onlyIfThere, guard] = given;
      if (onlyIfThere === "1" && !kept.has(keys[0]!)) return "$-1\r\n";
      if (keys[1] && kept.get(keys[1])?.value !== guard) return "$-1\r\n";
      // The real store takes only the plain form of a number.
      const old = kept.get(keys[0]!)?.value;
      if (old !== undefined && !/^(?:0|-?[1-9]\d*)$/.test(old)) return "-ERR value is not an integer or out of range\r\n";
      const now = add(keys[0]!, Number(n), until ? Number(until) : Infinity);
      return `:${Number(n) < 0 && now < 0 ? add(keys[0]!, -now, Infinity) : now}\r\n`;
    }
    if (text !== REPLACE_SCRIPT) return "-ERR unknown script\r\n";
    if (keys.some((key, i) => (kept.get(key)?.value ?? "") !== given[3 * i])) return ":0\r\n";
    keys.forEach((key, i) => kept.set(key, { value: given[3 * i + 1]!, until: given[3 * i + 2] ? Number(given[3 * i + 2]) : Infinity }));
    return ":1\r\n";
  };
  const answer = ([name = "", key = "", ...rest]: string[]): string => {
    const now = Date.now();
    for (const [k, { until }] of kept) if (until <= now) kept.delete(k);
    switch (name.toUpperCase()) {
      case "SET": {
        const at = rest.findIndex((r) => r.toUpperCase() === "PXAT");
        if (rest.some((r) => r.toUpperCase() === "NX") && kept.has(key)) return "$-1\r\n";
        kept.set(key, { value: rest[0]!, until: at < 0 ? Infinity : Number(rest[at + 1]) });
        return "+OK\r\n";
      }
      case "EVAL": return script(key, rest);
      case "GET": {
        const found = kept.get(key);
        if (key === faults.list) return WRONG;
        return found ? `$${found.value.length}\r\n${found.value}\r\n` : "$-1\r\n";
      }
      case "DEL": return kept.delete(key) ? ":1\r\n" : ":0\r\n";
      case "PING": return "+PONG\r\n";
      default: return "+OK\r\n";
    }
  };
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => {});
    let text = "";
    let last = Promise.resolve();
    socket.on("data", (chunk) => {
      text += chunk.toString("latin1");
      while (!silent && !hushed.has(socket)) {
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
        // Read and written byte by byte, so every letter comes back as it was.
        // What was asked is done at once, and only the answer is late.
        const said = answer(words);
        const wait = faults.late && words.some((w) => w.includes(faults.late)) ? 2500 : faults.delayMs;
        if (wait === 0) socket.write(said, "latin1");
        else last = last.then(() => new Promise((resolve) => setTimeout(resolve, wait))).then(() => { if (!socket.destroyed) socket.write(said, "latin1"); });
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
  /** Every connection that stands now goes silent without closing, as when a network in between forgets it. */
  const hush = () => sockets.forEach((s) => hushed.add(s));
  return { connect, stop, wipe, hush, kept, commands, address, faults, connections: () => sockets.size };
}
