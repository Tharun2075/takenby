/** "What ran": one plain sentence for each service, and the full list in a fold. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { CallRow, RanRow, SearchRow } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { offeredSaid, passedSaid, servicesSaid } from "../src/page-lines.ts";
import { setup } from "./helpers.ts";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const RUNS = ["saved-run", "caused-failure", "one-kind", "other-kind"].map((file) => ({ file, ran: JSON.parse(read(`runs/${file}.json`)).lines.at(-1).answer.ran as RanRow[] }));
const service = (routeId: string) => routeId.split(":")[0]!;
const offeredIn = (ran: RanRow[]) => new Set(ran.flatMap((r) => (r.step === "search" ? [...r.servicesFound, ...r.passedOver.map((p) => service(p.routeId))] : [])));
const calledIn = (ran: RanRow[]) => new Set(ran.flatMap((r) => (r.step === "call" && r.service ? [r.service] : [])));
const more = (said: string[]) => said.flatMap((text) => /^(\d+) more (?:was|were) not tried: /.exec(text)?.[1] ?? []).map(Number);

test("RS1 RS2 every service of every saved run is said once: by name when it was asked, and in a number when it was not", async () => {
  const { checker } = setup();
  const live = await checker.check(parseName("Raycast"), undefined, ["github.com", "replicate.com"]);
  for (const { file, ran } of [...RUNS, { file: "live", ran: live.ran }]) {
    const said = servicesSaid(ran);
    const called = calledIn(ran);
    for (const name of called) assert.equal(said.filter((text) => text.startsWith(`${name} `)).length, 1, `${file} ${name}`);
    const offered = offeredIn(ran);
    assert.equal(more(said).reduce((a, b) => a + b, 0), [...offered].filter((s) => !called.has(s)).length, file);
    assert.match(said[0]!, new RegExp(`^Produck's search offered ${offered.size} services? for `), file);
    assert.equal(new Set(said).size, said.length, "nothing twice");
  }
});

test("RS1 who failed, why, and who answered instead", () => {
  const [natural, caused] = RUNS.map(({ ran }) => servicesSaid(ran));
  assert.ok(natural!.includes("replicate failed for replicate.com, because the service refused access (401); tavily answered instead."), natural!.join("\n"));
  assert.ok(caused!.includes("tavily failed for web mentions, because the service had an error (500), which we caused on purpose; exa answered instead."));
  assert.ok(servicesSaid(RUNS[3]!.ran).some((text) => /^vercel was not asked again for domains and longer \.com names, as its earlier answer is saved\.$/.test(text)), "a saved answer is no call");
});

test("RS2 RS4 the reasons, in the singular and in the plural", () => {
  const search = (over: Partial<SearchRow>): SearchRow =>
    ({ step: "search", part: "web", source: "live", searchedAt: "", asked: [], servicesFound: ["a"], picked: [], passedOver: [], pinnedBecause: null, ms: 1, attempts: [], ...over });
  const closed = (id: string) => ({ routeId: id, why: "none of its routes answers without an account" });
  const call = (over: Partial<CallRow>): CallRow => ({ step: "call", part: "web", source: "live", service: "a", routeId: "a:get:/x", outcome: "ok", status: 200, ms: 1, attempts: [], paid: 0, note: "", ...over });
  const all = (over: Partial<SearchRow>) => servicesSaid([search(over)]).slice(1);
  assert.deepEqual(all({ servicesFound: ["a"], passedOver: [closed("a")] }), ["1 more was not tried: it needs a login."]);
  assert.deepEqual(all({ servicesFound: ["a", "b", "c"], passedOver: [closed("a"), closed("b"), { routeId: "c:get:/x", why: "it does not take a name" }] }),
    ["2 more were not tried: they need a login.", "1 more was not tried: it does not fit our questions."]);
  assert.deepEqual(all({ servicesFound: ["a", "b"], picked: [{ service: "a", routeId: "a:get:/x", why: "", detail: "" }], passedOver: [] }),
    ["1 more was not tried: it stood further down the list, and its turn did not come.", "1 more was not tried: the record gives no reason."]);
  const twice = (outcome: "timeout" | "ok") => ({ outcome, ms: 1, waitedMs: 0 });
  assert.ok(servicesSaid([call({ attempts: [twice("timeout"), twice("ok")] })]).includes("a answered for web mentions (one call only at the second try)."));
  assert.ok(servicesSaid([call({ outcome: "busy", status: null, note: "too many checks were running at once" })]).includes("a was not asked for web mentions, because too many checks were running at once."), "a call that was never sent has not failed");
  assert.ok(servicesSaid([search({ pinnedBecause: "search found no route that fits" })]).some((text) => /^For web mentions it gave no route that we could use \(search found no route that fits\), so we took one that is written in our code\.$/.test(text)));
});

test("RS3 the full list with ranks and every reason stands in the fold", () => {
  assert.equal(offeredSaid({ servicesFound: ["a", "b"] }), "2 services offered, best first: a (1), b (2).");
  assert.equal(offeredSaid({ servicesFound: ["a"] }), "1 service offered, best first: a (1).");
  const page = read("web/index.html");
  assert.match(page, /<summary>What ran<\/summary>\s*<ul id="ran-said"[^>]*><\/ul>\s*<details id="offered">\s*<summary>All services offered<\/summary>[\s\S]*<tbody id="ran-rows"><\/tbody>/);
  const script = read("web/app.ts");
  assert.match(script, /\$\{offeredSaid\(row\)\}[^\n]*Passed over:/);
  assert.match(script, /servicesSaid\(ranNow\)/);
  for (const { file, ran } of RUNS) {
    const searches = ran.filter((r): r is SearchRow => r.step === "search");
    for (const row of searches) {
      const shown = `${offeredSaid(row)} ${passedSaid(row.passedOver).join(" ")} ${row.picked.map((p) => p.routeId).join(" ")}`;
      for (const name of offeredIn([row])) assert.ok(shown.includes(name), `${file} ${row.part} ${name}`);
    }
  }
});
