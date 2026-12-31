/** A press on a button with a kind, in a real browser. Skipped where none is installed. All answers are made up. */
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { createApp } from "../src/server.ts";
import { browser, found, pause } from "./browser.ts";
import { creditsFor, type Sent, setup } from "./helpers.ts";

/**
 * What is painted. The page puts the buttons back in their place when its result has grown, in a ResizeObserver, before the frame is painted.
 * An observer made later is called after that one, so it reads what the visitor sees, and never the state before the correction.
 */
const PAINTED = `(look) => requestAnimationFrame(() => { const after = new ResizeObserver(() => { after.disconnect(); look(); }); after.observe(document.getElementById("outcome")); })`;
const LOOK = `new Promise((done) => (${PAINTED})(() => { const top = (n) => Math.round(n.getBoundingClientRect().top), kinds = document.getElementById("kinds"), one = kinds.querySelector("button");
  done({ button: top(one), gone: kinds.hidden, off: one.getAttribute("aria-disabled") === "true", focus: document.activeElement.id, heading: top(document.getElementById("verdict")), checking: /^Checking/.test(document.getElementById("verdict").innerText), wide: document.documentElement.scrollWidth > innerWidth, kind: new URLSearchParams(location.search).get("kind") }); }))`;
/** Notes every place that the button has in a painted frame, for as long as it is there. */
const WATCH = `(() => { window.places = []; const kinds = document.getElementById("kinds"), one = kinds.querySelector("button");
  const next = () => (${PAINTED})(() => { if (kinds.hidden) return; const at = Math.round(one.getBoundingClientRect().top); if (places.at(-1) !== at) places.push(at); next(); }); next(); })()`;

async function pressAt(width: number): Promise<void> {
  const page = await browser();
  try {
    // The second press falls into the wait, and then after the result.
    for (const { double, held } of [{ double: false, held: true }, { double: true, held: true }, { double: true, held: false }]) {
      let slow = false;
      // The services answer when the test has looked, however slow the machine is.
      const { promise: looked, resolve: letGo } = Promise.withResolvers<void>();
      const quick = setup();
      const { checker, sent } = setup({ override: (s: Sent) => (slow && held ? looked.then(() => quick.answerTo(s)) : undefined) });
      const server = createApp({ checker, credits: creditsFor(500), visitorCredits: 500 });
      await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
      const until = async (what: string) => { for (let i = 0; i < 200; i++) { if (await page.js(what)) return; await pause(25); } assert.fail(`never: ${what}`); };
      try {
        await page.open(`http://127.0.0.1:${(server.address() as AddressInfo).port}/?name=Zuvaqen`, width);
        await until(`document.getElementById("kinds")?.hidden === false`);
        await page.js(`document.getElementById("kinds").scrollIntoView({ block: "center", behavior: "instant" })`);
        // The page scrolls to a new result by itself. A visitor presses when it stands still.
        let before = await page.js(LOOK);
        for (let still = 0; still < 3; await pause(60)) {
          const now = await page.js(LOOK);
          still = now.button === before.button ? still + 1 : 0;
          before = now;
        }
        const x = await page.js(`(() => { const r = document.querySelector("#kinds button").getBoundingClientRect(); return r.x + r.width / 2; })()`);
        const asked = sent.length;
        slow = true;
        await page.js(WATCH);
        await page.press(x, before.button + 22, 1);
        const label = `${width} px, double: ${double}, held: ${held}`;
        if (held) {
          const during = await page.js(LOOK);
          assert.deepEqual([during.checking, during.gone, during.off], [true, false, true], label);
          assert.ok(Math.abs(during.button - before.button) <= 2, `${label}: the button went from ${before.button} to ${during.button}`);
        } else await pause(100);
        if (double) await page.press(x, before.button + 22, 2);
        await pause(150);
        const then = await page.js(LOOK);
        if (held) assert.deepEqual([then.checking, then.gone], [true, false], label);
        if (held) assert.ok(Math.abs(then.button - before.button) <= 2, `${label}: ${then.button}`);
        letGo();
        await until(`document.getElementById("kinds").hidden && !/^Checking/.test(document.getElementById("verdict").innerText)`);
        await pause(50);
        const places = await page.js("places") as number[];
        assert.ok(places.every((at) => Math.abs(at - before.button) <= 2) && (!held || places.length > 0), `${label}: the button stood at ${before.button} and was seen at ${places}`);
        const after = await page.js(LOOK);
        assert.deepEqual([after.focus, after.gone, after.wide], ["outcome", true, false], label);
        assert.ok(after.kind, label);
        assert.ok(Math.abs(after.heading - then.heading) <= 2, `${label}: the heading went from ${then.heading} to ${after.heading}`);
        assert.ok(sent.length > asked);
      } finally {
        letGo();
        server.closeAllConnections();
        server.close();
      }
    }
  } finally {
    await page.close();
  }
}

const skip = found ? false : "no Chromium is installed here";
test("KB5 at 320 px a press, single or double, moves nothing that is being read, and the focus ends on the result", { skip }, () => pressAt(320));
test("KB5 at 1280 px a press, single or double, moves nothing that is being read, and the focus ends on the result", { skip }, () => pressAt(1280));
