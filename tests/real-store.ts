/**
 * The count in a real Redis compatible store, not in the stand-in. Not a part of `npm test`, because it needs the
 * program of such a store:
 *
 *   node tests/real-store.ts <path of valkey-server or redis-server> [port]
 *
 * It starts a store of its own, empty and in memory, and stops that one at the end. It asks no service.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createClient } from "@redis/client";
import { NotOpened, openCount } from "../scripts/open-count.ts";
import { RedisCounts } from "../src/counts.ts";
import { Credits, dayCount, EVENT, OPEN } from "../src/credits.ts";
import { GATE } from "../src/gate.ts";

const [program, port = "6399"] = process.argv.slice(2);
if (!program) throw new Error("Give the path of valkey-server or redis-server.");
const url = `redis://127.0.0.1:${port}`;
const child = spawn(program, ["--port", port, "--bind", "127.0.0.1", "--save", "", "--appendonly", "no"], { stdio: "ignore" });
let ended = false;
child.once("exit", () => { ended = true; });
const stores: RedisCounts[] = [];
const connect = async () => {
  const store = new RedisCounts(url);
  stores.push(store);
  await store.ready();
  return store;
};
const limits = { daily: 60, event: 300, plain: 20 };
const spendAtOnce = async (credits: Credits[], n: number) => (await Promise.allSettled(Array.from({ length: n }, (_, i) => credits[i % credits.length]!.spend()))).filter((r) => r.status === "fulfilled").length;

try {
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert.ok(!ended, "the store did not start; is the port taken?");
  const [one, two] = [await connect(), await connect()];
  assert.equal(await one.read(EVENT), undefined, "it is empty");

  // The scripts themselves.
  assert.equal(await one.add("a", -1, null, true), undefined);
  assert.equal(await one.add("a", 1, Date.now() + 1500), 1);
  assert.equal(await two.add("a", 2, null, true), 3);
  assert.equal(await one.add("a", -5, null, true), 0);
  assert.equal(await one.replace([{ key: "a", from: 1, to: 9, until: null }, { key: "b", from: undefined, to: 9, until: null }]), false);
  assert.deepEqual([await one.read("a"), await one.read("b")], [0, undefined]);
  await new Promise((resolve) => setTimeout(resolve, 1700));
  assert.equal(await one.read("a"), undefined, "its end was set with it, and later adding did not take the end away");
  console.log("scripts: ok");

  let lower = 0;
  for (let round = 0; round < 60; round++) {
    await Promise.all([EVENT, OPEN, dayCount(Date.now()).key].map((key) => one.release(key)));
    const [a, b] = round % 2 ? [300, 100] : [100, 300];
    const told = await Promise.allSettled([openCount(one, a!, undefined, undefined, 100), openCount(two, b!, undefined, undefined, 100)]);
    if ((await one.read(EVENT)) !== 300) lower++;
    for (const t of told) assert.ok(t.status === "fulfilled" ? t.value.used === 300 : /300 paid calls/.test(String(t.reason)));
  }
  assert.equal(lower, 0);
  console.log("two people open at the same moment, 60 rounds: 300 stands in all of them, and both are told so");

  await Promise.all([EVENT, OPEN, dayCount(Date.now()).key].map((key) => one.release(key)));
  await openCount(one, 55);
  const credits = [new Credits(one, limits), new Credits(two, limits)];
  assert.equal(await spendAtOnce(credits, 50), 5);
  assert.equal(await one.read(EVENT), 60);
  console.log("50 at once from two connections with 5 left: 5");

  const gated = new Credits(two, { daily: 300, event: 300 }, undefined, GATE);
  await (await gated.begin()).end("ok");
  await (await gated.begin()).end("not_run");
  assert.equal(await one.read(EVENT), 61);
  await one.release(EVENT);
  await assert.rejects(gated.begin(), /is empty/);
  assert.equal(await one.read(EVENT), undefined);
  await one.add(EVENT, 1, null);
  await assert.rejects(openCount(one, 0), NotOpened);
  console.log("the number lost and the mark not: closed");

  // A person raises the number while a call is under way that is then not made.
  await Promise.all([EVENT, OPEN, dayCount(Date.now()).key].map((key) => one.release(key)));
  await openCount(one, 41, 0);
  const back = await gated.begin();
  const under = await gated.begin();
  await back.end("not_run");
  assert.equal(await one.read(EVENT), 42);
  await openCount(one, 170);
  await under.end("not_run");
  assert.equal(await one.read(EVENT), 170);
  console.log("a call given back after the number was raised: 170 stays");

  // What the store itself says when it refuses to count.
  const raw = createClient({ url });
  await raw.connect();
  const errors = console.error;
  const said: string[] = [];
  console.error = (line: string) => { said.push(line); };
  const refused = async (what: string, word: string, spoil: string[], repair: string[]) => {
    await raw.sendCommand(spoil);
    said.length = 0;
    const { left, why } = await gated.left();
    assert.equal(left, 0, what);
    assert.match(why!, /refuses to count, so none is made\. Waiting does not help/, `${what}: ${why}`);
    await assert.rejects(gated.begin(), /refuses to count/, what);
    assert.deepEqual([said.length, /\((\w+)\)/.exec(said[0] ?? "")?.[1]], [1, word], `${what}: ${said.join(" | ")}`);
    await raw.sendCommand(repair);
    assert.equal(await one.read(EVENT), 170, what);
    assert.ok((await gated.left()).left > 0, `${what}: open again`);
  };
  const roomy = { daily: 1000, event: 1000 };
  assert.equal((await new Credits(two, roomy).left()).why, null);
  await refused("scripts forbidden", "NOPERM", ["ACL", "SETUSER", "default", "-eval"], ["ACL", "SETUSER", "default", "+eval"]);
  await refused("no memory left", "OOM", ["CONFIG", "SET", "maxmemory", "1"], ["CONFIG", "SET", "maxmemory", "0"]);
  await refused("007", "ERR", ["SET", EVENT, "007"], ["SET", EVENT, "170"]);
  await raw.del(EVENT);
  await refused("a list", "WRONGTYPE", ["RPUSH", EVENT, "a"], ["EVAL", `redis.call('DEL', KEYS[1]) redis.call('SET', KEYS[1], '170')`, "1", EVENT]);
  console.error = errors;
  raw.destroy();
  console.log("scripts forbidden, no memory, 007, a list: each is told as a refusal with the store's own word, once, and opens again when repaired");
  console.log("all ok");
} finally {
  stores.forEach((store) => store.close());
  child.kill();
}
