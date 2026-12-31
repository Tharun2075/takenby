/** Buttons with plain kinds under the advice for a name that was typed alone. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseKind } from "../src/kind.ts";
import { parseName } from "../src/names.ts";
import { KINDS_TO_PRESS } from "../src/page-lines.ts";
import { type Sent, setup } from "./helpers.ts";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const page = read("web/index.html");
const script = read("web/app.ts");

test("KB1 each kind on a button is one for which a real check found websites", () => {
  const found = new Map<string, number>();
  for (const run of ["one-kind", "other-kind"]) {
    const { sites } = JSON.parse(read(`runs/${run}.json`)).lines.at(-1).answer;
    found.set(sites.kind, sites.sites.length);
  }
  found.set("font", JSON.parse(read("tests/fixtures/font-visit.json")).sites.sites.length);
  for (const [, kind, sites] of read("NOTES.md").matchAll(/^\| \w+, ([\w ]+) \| [\d.]+ \| \d+ \| (.+) \|$/gm)) found.set(kind!, sites!.split(",").length);
  assert.ok(KINDS_TO_PRESS.length >= 3);
  for (const kind of KINDS_TO_PRESS) assert.ok((found.get(kind.toLowerCase()) ?? 0) >= 2, kind);
});

test("KB2 a press asks only for the websites of that kind, and nothing of the six checks again", async () => {
  const { checker, sent } = setup();
  const name = parseName("Zuvaqen");
  const first = await checker.check(name);
  const before = sent.length;
  const second = await checker.check(name, undefined, [], { kind: parseKind(KINDS_TO_PRESS[0]!.toLowerCase()) });
  const calls = second.ran.filter((r) => r.step === "call");
  for (const id of Object.keys(first.checks)) assert.deepEqual(calls.filter((r) => r.part === id).map((r) => [r.source, r.paid]), [["saved", 0]], id);
  const asked = sent.slice(before);
  assert.ok(asked.length >= 3, "the websites are looked for");
  // The page titled "Name (kind)" is new too, and free.
  const isSiteSearch = (s: Sent) => (s.body?.include_domains ?? s.body?.includeDomains) !== undefined;
  assert.ok(asked.every((s) => /board.game/i.test(JSON.stringify(s)) || isSiteSearch(s)), JSON.stringify(asked));
});

test("KB3 the buttons come and go with the line, and take the name that was checked", () => {
  assert.match(script, /get\("kinds"\)\.hidden = get\("say-kind"\)\.hidden;/);
  assert.match(script, /"say-kind", "kinds", "list-say-kind"[^\n]*get\(id\)\.hidden = true/);
  assert.match(script, /input\.value = nameNow;\s+kindInput\.value = kind\.toLowerCase\(\);\s+placesInput\.value = "";\s+hold\(\);\s+form\.requestSubmit\(\);/);
  assert.match(page, /<input id="kind" name="kind"/, "the field for one's own words stays");
});

test("KB4 they can be pressed with a finger and heard, and no sentence says that every kind works", () => {
  assert.match(page, /<p id="say-kind"[^>]*><\/p>\n\s*<div id="kinds" class="kinds" role="group" aria-labelledby="say-kind" hidden>/);
  assert.match(page, /For some kinds we find no websites\./);
  assert.match(read("web/app.css"), /button\.small \{ height: 44px;/);
  assert.match(script, /el\("button", \{ type: "button", class: "small" \}, kind\)/);
});
