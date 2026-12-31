/** A page of a firm's own website is quoted by its title, and nobody is told that the firm makes software. Where the level differs from tag step-10 is listed here. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import type { Answer } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { createApp, runCheck, type StreamLine } from "../src/server.ts";
import { judge, type Verdict } from "../src/verdict.ts";
import { reply, type Sent, setup } from "./helpers.ts";

export interface Firm { domain: string; path: string; title: string; /** The encyclopedia's article. */ article?: string; /** An item of its list of meanings. */ listed?: string }
type Short = { advice: string | null; reason: string; missing: string[]; reasons: { level: string; check: string; word: string; text: string }[] };
/** Made by the code of tag step-10: every saved run, and invented firms with one page of their own website. */
const then = JSON.parse(readFileSync(new URL("./step-10-levels.json", import.meta.url), "utf8")) as { runs: Record<string, Short[]>; firms: { firm: Firm; shown: Short }[] };

const short = ({ advice, reason, missing, reasons }: Verdict): Short =>
  ({ advice, reason, missing: missing.map(String), reasons: reasons.map(({ level, check, word, text }) => ({ level, check, word, text })) });
/** One word for one state: what the registrar said, and beside it that a website is there. */
const inOneWord = (text: string) => text.replaceAll('"word":"Taken"', '"word":"Domain"').replace(/([\w.-]+) is taken: there is a website on it/g, "$1 has a website").replace(/(?<=\w) is taken\b/g, " cannot be registered and has a website").replace(/(?<=\w) are taken\b/g, " cannot be registered and have websites");
/** The texts that differ. A page without a title, for which our own words stand, is not quoted. */
const inNewWords = (old: Short): Short => JSON.parse(inOneWord(JSON.stringify(old)).replace(/; its own page \\"A page on [\w.-]+\\" points to software/g, "").replace(/its own page (\\".*?\\") points to software/g, "a page of its own website is titled $1"));

const world = ({ domain, path, title, article, listed }: Firm) => {
  const summary = (description: string, type = "standard") => reply(200, { type, title: "Velmora", description, extract: `Velmora is a ${description.toLowerCase()}.`, content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Velmora" } } });
  return setup({ override: (s: Sent) => {
    if (s.route_id.includes("/page/summary/")) return s.path_params.title === "Velmora" && (article || listed) ? summary(article ?? "", listed ? "disambiguation" : "standard") : reply(404, null);
    if (s.route_id.includes("/page/html/")) return listed ? reply(200, `<html><head><meta property="mw:PageProp/disambiguation"/></head><body><ul><li>${listed}</li></ul></body></html>`) : reply(404, null);
    if (s.route_id.startsWith("companyenrich")) return reply(200, { companies: [{ name: "Velmora", domain }] });
    if (/^(tavily|exa):/.test(s.route_id) && !s.body.includeDomains && !s.body.include_domains) return reply(200, { results: [{ title, url: `https://${domain}/${path}` }] });
    if (s.route_id.startsWith("vercel")) return reply(200, { results: s.body.domains.map((each: string) => ({ domain: each, available: false })) });
    return undefined;
  } }).checker;
};
/** Every answer that a saved file holds, wherever it stands in it. */
const answersIn = (part: unknown): Answer[] => (typeof part !== "object" || part === null ? [] : "checks" in part && "followUps" in part ? [part as Answer] : Object.values(part).flatMap(answersIn));
const answersOf = (run: string) => answersIn(JSON.parse(readFileSync(new URL(`../runs/${run}`, import.meta.url), "utf8")));
const FALSE = /points? to software|(?:makes?|offers?|sells?) software|software (?:firm|company)|about software/i;

/** Judged otherwise than by step-10, each at velmora.shop and velmora.com where both were recorded. */
const WEAKER = ["Velmora launches its online shop", "Velmora lança loja online integrada", "Velmora: digital platform and web store", "Velmora technology for sweets, download the catalogue", "Software engineer, Velmora careers", "Velmora brochure"];
const STRONGER = ["Velmora API", "Velmora SDK for Go", "Velmora developer documentation"];
const isWeaker = ({ title, path, article, listed }: Firm) => WEAKER.includes(title) || path === "download" && ["", "Velmora"].includes(title)
  || (title === "Our app | Velmora" && /furniture|automotive|bakery|pharmaceutical|food/i.test(article ?? listed ?? ""));

test("TW1 the saved runs are judged as by step-10, and so is every sort of firm but those listed: they were strong by a shop's words, or in another trade", async () => {
  assert.deepEqual(Object.entries(then.runs).map(([run, old]) => [run, old.length > 0]), readdirSync(new URL("../runs/", import.meta.url)).filter((f) => f.endsWith(".json")).sort().map((run) => [run, true]));
  for (const [run, old] of Object.entries(then.runs)) assert.deepEqual(answersOf(run).map((answer) => short(judge(answer))), old.map(inNewWords), run);
  const told = await Promise.all(then.firms.map(async ({ firm }) => short(judge(await world(firm).check(parseName("Velmora"))))));
  const levelOf = ({ reasons }: Short) => reasons.find((r) => r.check === "companies")!.level;
  then.firms.forEach(({ firm, shown }, i) => {
    const change = isWeaker(firm) ? ["strong", "clash"] : STRONGER.includes(firm.title) ? ["clash", "strong"] : null;
    if (change) assert.deepEqual([levelOf(shown), levelOf(told[i]!)], change, JSON.stringify(firm));
    else assert.deepEqual(told[i], inNewWords(shown), JSON.stringify(firm));
  });
});

test("TW2 no text that rests on such a page says what the firm makes: line, table row, details and what is said early", async () => {
  for (const title of ["Velmora – accounting software", "Velmora app for sweets", "Velmora launches its online shop", "Velmora lança loja online integrada"]) for (const domain of ["velmora.com", "velmora.shop"]) {
    const lines: StreamLine[] = [];
    const { verdict } = await runCheck(world({ domain, path: "news", title }), parseName("Velmora"), [], (line) => lines.push(line));
    const isQuoted = /software|app\b/.test(title);
    const text = `The company Velmora is on ${domain}${isQuoted ? `; a page of its own website is titled "${title}"` : ""}`;
    assert.equal(verdict.reasons.find((r) => r.check === "companies")!.text, text);
    assert.doesNotMatch(JSON.stringify([verdict, lines]).replaceAll(title, ""), FALSE, title);
    assert.deepEqual(lines.filter((l) => l.type === "early"), isQuoted ? [{ type: "early", reason: `${text}.`, line: `Avoid. ${text}. Still checking the rest.` }] : []);
  }
});

test("TW3 a page without a title is not quoted", async () => {
  const row = judge(await world({ domain: "velmora.com", path: "docs", title: "" }).check(parseName("Velmora"))).reasons.find((r) => r.check === "companies")!;
  assert.equal(row.text, "The company Velmora is on velmora.com");
});

test("TW4 every saved run is shown in the new words, also what was said early, and what was recorded stays as it is", async () => {
  assert.match(readFileSync(new URL("../runs/caused-failure.json", import.meta.url), "utf8"), /points to software/);
  const server = createApp({ checker: setup().checker, visitorCredits: 0 });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    for (const run of ["saved-run", "caused-failure", "saved-comparison", "saved-one-kind", "saved-other-kind"].map((name) => `${name}.json`)) {
      const response = await fetch(`${at}/${run}`);
      assert.equal(response.status, 200, run);
      assert.doesNotMatch(await response.text(), /points to software/, run);
    }
    const { lines } = await (await fetch(`${at}/caused-failure.json`)).json() as { lines: any[] };
    const said = `The company Tidepool is on tidepool.org, and 1 more company record has the name; a page of its own website is titled "Download our software | Tidepool"`;
    assert.deepEqual(lines.filter((l) => l.type === "early"), [{ type: "early", reason: `${said}.`, line: `Avoid. ${said}. Still checking the rest.` }]);
    const { verdict } = lines.at(-1).answer as { verdict: Verdict };
    assert.deepEqual([verdict.advice, verdict.reasons.find((r) => r.check === "companies")!.level], ["Avoid", "strong"]);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

test("TW5 neither the README, the details nor the page says that such a page tells the trade", () => {
  for (const file of ["README.md", "docs/DETAILS.md", "PLAN.md", "web/index.html", "web/app.ts", "src/verdict.ts", "src/server.ts"]) {
    assert.doesNotMatch(readFileSync(new URL(`../${file}`, import.meta.url), "utf8"), /points to software|page [^.\n]{0,40}offers software|(?:firms?|compan(?:y|ies)) (?:that|which) makes? software/i, file);
  }
});
