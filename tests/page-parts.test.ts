/** The order and the parts of the page. What a browser does with them is looked at by hand (A5 in CHECKS.md). */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CHECK_IDS } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { createApp } from "../src/server.ts";
import { setup } from "./helpers.ts";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const pageFile = read("web/index.html");
const page = pageFile;
const script = read("web/app.ts");
const styles = read("web/app.css");
/** As the server sends it: with the saved result in it. */
const served = async (path: string) => {
  const server = createApp({ visitorCredits: 0 });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const body = await (await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}${path}`)).text();
  server.close();
  server.closeAllConnections();
  return body;
};
const start = await served("/");
const text = page.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
const at = (what: string) => { const i = page.indexOf(what); assert.ok(i > 0, `${what} is on the page`); return i; };
/** What stands between the tags of the element with this id. */
function inside(id: string, page = pageFile): string {
  const start = page.indexOf(`id="${id}"`);
  assert.ok(start > 0, id);
  const tag = /<(\w+)[^<]*$/.exec(page.slice(0, start))![1]!;
  let depth = 1;
  const each = new RegExp(`<${tag}\\b|</${tag}>`, "g");
  each.lastIndex = start;
  for (let m = each.exec(page); m; m = each.exec(page)) if ((depth += m[0].startsWith("</") ? -1 : 1) === 0) return page.slice(start, m.index);
  throw new Error(`${id} is not closed`);
}

test("PG1 the headline says what a visitor gets, under the line that says who it is for, and claims no more", () => {
  assert.match(page, /<h2 id="headline" class="verdict">See who already uses your name\.<\/h2>/);
  assert.ok(at("About to name a product, app or shop?") < at('id="headline"') && at('id="headline"') < at('id="form"'));
  assert.match(page, /<h1>TakenBy<\/h1>/);
  assert.doesNotMatch(page + script, /any kind|\banything\b|every kind/i);
});

test("PG2 what happens stands under the form, and the old hint is gone with what pointed at it", () => {
  assert.ok(text.includes("Say what you are naming, and we look for the websites to check. Then we search those sites for your name and run six basic checks. Sometimes we find no site, and then we say so."));
  assert.equal(text.split("About to name a product, app or shop?").length, 2);
  assert.doesNotMatch(page + script, /kind-hint|For people about to name|with the evidence/);
  for (const [, ids] of page.matchAll(/aria-(?:describedby|labelledby)="([^"]+)"/g)) for (const id of ids!.split(" ")) assert.ok(start.includes(`id="${id}"`), id);
});

test("PG2 with nothing resting, one name gets exactly six basic checks, and the search for websites is none of them", async () => {
  const { checker, sent } = setup();
  const answer = await checker.check(parseName("Zuvaqen"), undefined, [], { kind: "zindle" });
  assert.deepEqual(Object.values(answer.checks).map((c) => c.state), Array(6).fill("answered"));
  const live = new Set(answer.ran.flatMap((r) => (r.step === "call" && r.source === "live" ? [r.part] : [])));
  for (const id of CHECK_IDS) assert.ok(live.has(id), `${id} was asked`);
  assert.ok(live.has("sites") && !(CHECK_IDS as readonly string[]).includes("sites") && !(CHECK_IDS as readonly string[]).includes("places"));
  assert.equal(sent.filter((s) => / called /.test(s.body?.query ?? "")).length, 3, "the search for websites asks for itself");
  // Each of the others belongs to one of the six, as a second question of it.
  assert.deepEqual([...live].filter((p) => !(CHECK_IDS as readonly string[]).includes(p) && !["sites", "places", "readback", "meanings", "repo", "variants"].includes(p)), []);
});

test("PG3 the line about the search stands under the saved results, and the page itself holds no typed name or number", () => {
  assert.match(start, /<\/ul>\s*<p id="router-line" class="quiet">Produck’s search finds services[^<]* it offered \d+ services; we could use \d+\.[^<]*<\/p>/);
  assert.ok(start.indexOf('id="hero"') < start.indexOf('id="router-line"'));
  assert.doesNotMatch(page, /router-line|it offered/);
});

test("PG4 the form comes before the example; under both, outside the fold, nobody can think that a visitor pays", () => {
  assert.ok(at('id="name"') < at('id="hero"') && at('id="hero"') < at('id="limits"'));
  assert.match(page, /<p id="limits" class="quiet limits">Checking is free for you\. We can ask some services only so many times a day\. After that the other checks still run, and the result says what is missing\.<\/p>/);
  assert.doesNotMatch(inside("by-hand"), /limits/);
  assert.doesNotMatch(page + script, /cost us money|Paid lookups|free checks/);
});

test("PG5 the example has its parts, and its older sentences are gone", () => {
  const hero = inside("hero", start);
  const order = ["hero-label", "hero-asked", "hero-found", "hero-how", "hero-sites", "hero-left", "hero-failed", "hero-other"].map((id) => hero.indexOf(`id="${id}"`));
  assert.ok(order.every((i, n) => i > 0 && (n === 0 || i > order[n - 1]!)), order.join());
  assert.match(hero, /<ul id="hero-sites">/);
  assert.doesNotMatch(script + start, /Nobody told TakenBy|That site came up|See the page it found|See that saved run|this one in full/);
});

test("PG7 the comparison is one folded part, with its table folded inside it", () => {
  const compared = inside("compared");
  for (const id of ["saved", "shortlist", "side-fold"]) assert.ok(compared.includes(`id="${id}"`), id);
  assert.match(inside("side-fold"), /id="side"/);
  assert.match(page, /<details id="compared">\s*<summary id="compared-line"><!-- compared -->/);
  assert.match(start, /<summary id="compared-line">Saved comparison of \d+ names: /);
  assert.doesNotMatch(page, /<h2>Side by side/);
  assert.match(script, /`Checking \$\{\w+(?:\.\w+)?\} names, \$\{\w+(?:\.\w+)?\} done`/);
});

test("PG8 PG9 PG10 the folded parts stand in their order, each with a line of its own", () => {
  assert.match(inside("chosen-fold"), /<summary id="chosen-line">[\s\S]*id="chosen"/);
  const basic = inside("basic-fold");
  assert.ok(basic.includes('id="tiles"') && basic.includes('<summary id="basic-line">'));
  assert.match(inside("not-fold"), /<summary id="not-line">[\s\S]*id="not-checked-list"/);
  const order = ["outcome", "sites", "chosen-fold", "basic-fold", "ran", "not-fold", "ways"].map((id) => at(`id="${id}"`));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(!basic.includes('id="missing"') && inside("outcome").includes('id="missing"'), "what is missing is never folded");
  assert.doesNotMatch(page, /<h2>(?:Not checked|How services are found)/);
});

test("PG11 the last part says which services answer, with the names from the record", () => {
  const ways = inside("ways").replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
  assert.match(ways, /Which services answer: two basic checks have a second source, read by the first service of the search that can do it/);
  assert.match(ways, /Domains and the company register ask one sure source first, always through the same service\. For a single name each has a second source: the \.com registry, when the \.com is not free, and UK Companies House\. Both are read by the first page service in the order of Produck’s search that can do it\. For UK Companies House there are two calls at most, within 10 seconds\. After a server error or too many requests, that service is asked once more, unless the wait it asks for is longer than 3 seconds or leaves too little time\. Then, and after any other failure of that service, the next one is asked at once\. A second call is made only while 5\.5 seconds are left for it, so nobody else is asked when the first service gives no answer in time\. If no call brings an answer we can read, the page says that this register was not read\. Each of these two checks names its sources\. Companies have a spare that is asked only when the usual service fails\. It may miss companies, and then the result says so\./);
  assert.match(ways, /For code projects and web mentions, Produck’s search offers the services, and the next one takes over when the first fails\. The encyclopedia starts with wikipedia; others read it when wikipedia fails\./);
  assert.match(script, /answered for most websites\./);
  for (const service of ["vercel", "gleif", "companyenrich", "tavily"]) assert.ok(!(page + script).includes(service), service);
});

test("PG14 the styles are in the one file, and the page gets the file with its lines", async () => {
  assert.doesNotMatch(page, / style=/);
  for (const rule of ["#headline", "#router-line", ".below > * + *", "#hero-sites", "#compared, #not-fold, #ways, #chosen-fold, #basic-fold"]) assert.ok(styles.includes(`${rule} {`), rule);
  const server = createApp({ visitorCredits: 0 });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  for (const [, file] of script.matchAll(/^import (?!type).* from "\.\.(\/src\/[\w-]+\.ts)";$/gm)) assert.equal((await fetch(`http://127.0.0.1:${port}${file}`)).status, 200, file);
  server.close();
  server.closeAllConnections();
});
