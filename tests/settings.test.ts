/** One set of limits: the host's settings, the example for one's own computer, the details and the code may not differ. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { GATE } from "../src/gate.ts";
import { LIMITS } from "../src/settings.ts";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const SETTINGS: Record<string, number> = {
  DAILY_CREDITS: LIMITS.daily, EVENT_CREDITS: LIMITS.event, PLAIN_CREDITS: LIMITS.plain, VISITOR_CREDITS: LIMITS.visitor,
  VISITOR_PLAIN_CREDITS: LIMITS.visitorPlain, VISITOR_CHECKS: LIMITS.visitorChecks, PAID_AT_ONCE: GATE.atOnce, HELD_BALANCE: GATE.balance,
};
const render = read("render.yaml");
const details = read("docs/DETAILS.md").replace(/\s+/g, " ");

test("LS1 render.yaml and .env.example name the limits of the code, each once", () => {
  assert.deepEqual(LIMITS, { daily: 110, event: 440, plain: 30, visitor: 45, visitorPlain: 10, visitorChecks: 100 });
  for (const [name, value] of Object.entries(SETTINGS)) {
    assert.deepEqual([...render.matchAll(new RegExp(`- key: ${name}\\n\\s+value: "(\\d+)"`, "g"))].map(([, n]) => Number(n)), [value], `render.yaml: ${name}`);
    assert.deepEqual([...read(".env.example").matchAll(new RegExp(`^${name}=(.*)$`, "gm"))].map(([, n]) => Number(n)), [value], `.env.example: ${name}`);
    assert.match(read("src/main.ts"), new RegExp(`whole\\("${name}", (?:LIMITS|GATE)\\.\\w+\\)`), `src/main.ts: ${name}`);
  }
});

test("LS2 every number that the details tell about a limit is the one in the code, and the README and the page tell none", () => {
  const { daily, event, plain, visitor, visitorPlain, visitorChecks } = LIMITS;
  for (const said of [
    `**Per visitor:** ${visitor} paid calls in a UTC day (\`VISITOR_CREDITS\`)`, `count as one visitor and share the ${visitor}.`,
    `**Per day and for the event:** ${daily} and ${event} paid calls (\`DAILY_CREDITS\`, \`EVENT_CREDITS\`)`, `${event} is the most: a lower credit balance at the router lowers it`,
    `stop ${plain} calls before the end of the day and of the event, and ${visitorPlain} before the end of a visitor's share (\`PLAIN_CREDITS\`, \`VISITOR_PLAIN_CREDITS\`)`,
    `**At the same moment:** ${GATE.atOnce} paid calls for the whole app (\`PAID_AT_ONCE\`)`, `would be more than ${GATE.balance} (\`HELD_BALANCE\`)`, `may have ${visitorChecks} new names checked a day (\`VISITOR_CHECKS\`)`,
  ]) assert.ok(details.includes(said), said);
  // A name with a number beside it is a setting of which somebody tells the value.
  const texts = ["README.md", "PLAN.md", "NOTES.md", ...["web", "src", "scripts"].flatMap((folder) => readdirSync(new URL(`../${folder}`, import.meta.url)).filter((f) => /\.(?:ts|html)$/.test(f)).map((f) => `${folder}/${f}`))];
  for (const file of texts) for (const name of Object.keys(SETTINGS)) {
    assert.doesNotMatch(read(file), new RegExp(`\\b${name}\\b["\`]?(?:, | \\?\\? |=|: )\\d|\\d+ (?:paid calls )?\\(\`?${name}\\b`), `${file} tells a number for ${name}`);
  }
});

test("LS3 the host starts node itself with the words of npm start, so that a stop signal reaches the app", () => {
  const command = /^ +startCommand: (.+)$/m.exec(render)![1]!;
  assert.equal(command, (JSON.parse(read("package.json")) as { scripts: { start: string } }).scripts.start);
  assert.match(command, /^node /);
});
