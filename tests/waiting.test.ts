/** How long a check of three names takes when a service hangs. A real server before a stand-in that never answers, on a clock that runs faster. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CHECK_MS } from "../src/checker.ts";
import { invented, PAID } from "./holders.ts";

const FASTER = 10;
/** The longest wait that DETAILS.md names, in seconds. */
const SAID = Number(/A check of three names can take up to about (\d+) seconds/.exec(readFileSync(new URL("../docs/DETAILS.md", import.meta.url), "utf8"))?.[1]);

test("WT1 three names when a service hangs: two are checked at a time, so the longest wait is twice that of one, as DETAILS.md says", async () => {
  const { setTimeout: timer } = globalThis;
  const now = performance.now.bind(performance);
  const waits: Record<string, number> = {};
  for (const [what, never] of [["every service", /./], ["the paid services", PAID]] as const) {
    const w = await invented({ override: (s) => (never.test(s.route_id) ? new Promise(() => {}) : undefined) });
    const start = now();
    globalThis.setTimeout = Object.assign((run: (...args: unknown[]) => void, ms = 0, ...args: unknown[]) => timer(run, ms / FASTER, ...args), timer) as unknown as typeof setTimeout;
    performance.now = () => start + (now() - start) * FASTER;
    try {
      assert.equal((await fetch(`${w.base}/api/shortlist?names=Velmora,Zuvaqen,Marlowe`)).status, 200);
      waits[what] = ((now() - start) * FASTER) / 1000;
    } finally {
      globalThis.setTimeout = timer;
      performance.now = now;
      w.close();
    }
  }
  const longest = Math.max(...Object.values(waits));
  console.log(JSON.stringify(waits));
  assert.equal(SAID, (2 * CHECK_MS) / 1000);
  assert.ok(longest > SAID - 1 && longest < SAID + 4, `${JSON.stringify(waits)}, said: ${SAID}`);
});
