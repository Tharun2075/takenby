/** A connection to the store that goes silent without closing. It is replaced by itself, whether anybody asks or not. Real times. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { openCount } from "../scripts/open-count.ts";
import { Credits } from "../src/credits.ts";
import { standIn } from "./stand-in.ts";

const LIMITS = { daily: 60, event: 300 };
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("Q22 a connection that goes silent is replaced", { concurrency: true }, async (t) => {
  await Promise.all([
    t.test("while visitors ask: within about 3 seconds, and not one call goes uncounted", async () => {
      const store = await standIn();
      await openCount(await store.connect(), 0);
      const credits = new Credits(await store.connect(), LIMITS);
      await credits.spend();
      const before = store.connections();
      store.hush();
      const silentSince = performance.now();
      let refused = 0;
      let again = false;
      while (!again && performance.now() - silentSince < 15_000) {
        again = await credits.spend().then(() => true, () => { refused++; return false; });
        if (!again) await pause(200);
      }
      const took = performance.now() - silentSince;
      assert.ok(again && took < 4000, `open again after ${took} ms`);
      assert.ok(refused > 0 && store.connections() > before);
      assert.equal(store.kept.get("takenby:event")!.value, "2");
      t.diagnostic(`while visitors ask: counted again after ${(took / 1000).toFixed(1)} s`);
    }),
    t.test("while nobody asks: within 15 seconds, so the next visitor finds it open", async () => {
      const store = await standIn();
      const quiet = await store.connect();
      await openCount(quiet, 0);
      const before = store.connections();
      store.hush();
      const silentSince = performance.now();
      while (store.connections() === before && performance.now() - silentSince < 20_000) await pause(50);
      const took = performance.now() - silentSince;
      assert.ok(took < 15_000, `a new connection after ${took} ms`);
      await pause(200);
      await new Credits(quiet, LIMITS).spend();
      t.diagnostic(`while nobody asks: a new connection after ${(took / 1000).toFixed(1)} s`);
    }),
    t.test("a quiet connection that still answers is kept", async () => {
      const store = await standIn();
      const quiet = await store.connect();
      const before = store.connections();
      await pause(14_000);
      assert.equal(store.connections(), before);
      assert.ok(store.commands.some(([name]) => name === "PING"));
      await quiet.read("x");
    }),
  ]);
});
