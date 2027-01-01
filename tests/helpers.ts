import type { TestContext } from "node:test";
import { readFileSync } from "node:fs";
import { AnswerCache } from "../src/cache.ts";
import { Checker } from "../src/checker.ts";
import { type CountStore, MemoryCounts } from "../src/counts.ts";
import { Credits, EVENT, OPEN } from "../src/credits.ts";
import { type Faults, parseFaults } from "../src/faults.ts";
import { CHECK_IDS } from "../src/facts.ts";
import { ANY_PLACE, CODE_PLACE, missingFact, NEED_IDS, needOf, searchKey } from "../src/needs.ts";
import { PLACE_EXAMPLES } from "./example-places.ts";
import { Planner, searchScript } from "../src/planner.ts";
import { RouterClient } from "../src/router.ts";

const load = (file: string) => JSON.parse(readFileSync(new URL(`fixtures/${file}`, import.meta.url), "utf8"));
export const plans = load("plans.json");
/** The app's own search for a service that loads a page of a register, as the router answered it on 1 January 2027 at 03:40 UTC. */
export const registerSearch = load("register-search.json");
export const answers = load("answers.json");
export const places = load("places.json");
/** The code host's own search, and a real refusal by a model site (401). */
export const code = load("code.json");

/** Every recorded search, by the script that asked for it. */
const searches = new Map([
  ...NEED_IDS.filter((id) => id !== "places").map((id) => [searchScript(needOf(id)), id === "register" ? registerSearch : plans[searchKey(id)]] as const),
  [searchScript(ANY_PLACE), plans.places] as const,
  ...CHECK_IDS.map((id) => [searchScript(missingFact(id)), plans[`missing ${id}`]] as const),
  ...PLACE_EXAMPLES.map((place) => [searchScript(needOf("places", place)), plans[searchKey("places", place)]] as const),
]);
/** The search for the question about a kind. Which kind it is makes no difference: the same general services come back, in the order recorded for code projects. */
export const KIND_SEARCH = /"find [^"\n]* by (?:its )?name","[^"\n]* database"/;
export const kindFound = plans.code;
export function recordedSearch(script: string): unknown {
  // A website with no recording of its own is one for which the router has no service.
  const found = searches.get(script) ?? (/"[\w-]+: search by name"/.test(script) ? plans[searchKey("places", "example.com")] : KIND_SEARCH.test(script) ? kindFound : undefined);
  if (!found) throw new Error("no recording for this search; run scripts/record-plans.ts");
  return found;
}
/** A real product page read back, and a real dead link. */
export const readBacks = load("readback.json");
/** Encyclopedia pages by title, as HTML. */
export const pages: Record<string, string> = load("meanings.json");

export interface Sent { route_id: string; path_params?: any; query?: any; body?: any }
export const reply = (status: number, body: unknown) =>
  ({ result: { status, headers: {}, body, body_truncated: false, validation_warnings: [] }, error: null });

/** The code host's own search is down, so a web search finds the project and its details are asked for. */
export const noCodeSearch = (sent: Sent) => (sent.route_id === "github:get:/search/repositories" ? reply(500, null) : undefined);

/** Made by hand from GitHub's published schema: GitHub answered 403 when we recorded. */
export const repoBody = (over: object = {}) => ({
  full_name: "linear/linear", html_url: "https://github.com/linear/linear", stargazers_count: 1500,
  pushed_at: "2026-12-01T00:00:00Z", archived: false, ...over,
});

const register = load("register.json");
/** The recorded pages of UK Companies House, where no company has the name, and of the .com registry, for whatever name is asked. */
function secondSource(url: string): unknown {
  const as = (page: unknown, markdown: string) => { const { result } = structuredClone(page) as { result: { body: { data: { markdown: string; metadata: { url: string } } } } }; Object.assign(result.body.data, { markdown }); result.body.data.metadata.url = url; return { result, error: null }; };
  if (url.includes("company-information.service.gov.uk/search/")) return as(register["ch-firecrawl"], register["ch-tavily"].result.body.results[0].raw_content);
  if (!url.startsWith("https://rdap.verisign.com/")) return undefined;
  return as(register["rdap-firecrawl"], register["rdap-firecrawl"].result.body.data.markdown.replaceAll("GHOSTTY.COM", url.split("/").pop()!.toUpperCase()));
}

/** A call for one of the two second sources, which come after all else. */
export const isSecond = (sent: Sent): boolean => /company-information\.service\.gov\.uk|rdap\.verisign\.com/.test(JSON.stringify(sent.body ?? {}));
/** The last line of a stream that tells a result, without those of the second sources. */
export const lastBeforeSecond = <L extends { type: string }>(lines: L[]): L => lines.findLast((l) => !["asking", "over", "ran", "uk", "registry", "close"].includes(l.type))!;

/** The lines of a check in two parts: what belongs to its last step, the close names, and all before it. */
export function withoutClose<Line extends { type: string }>(lines: Line[]): { lines: Line[]; close: Line[] } {
  const ids = new Set(lines.flatMap((l) => { const a = l as unknown as { id: number; part: string }; return l.type === "asking" && a.part === "close" ? [a.id] : []; }));
  const isClose = (l: Line) => { const a = l as unknown as { id: number; part: string; row: { part: string } }; return l.type === "close" || (l.type === "ran" && a.row.part === "close") || ((l.type === "asking" || l.type === "over") && ids.has(a.id)); };
  return { lines: lines.filter((l) => !isClose(l)), close: lines.filter(isClose) };
}

/** Which recorded answer belongs to a call. */
function recordedFor(sent: Sent): unknown {
  const name = JSON.stringify(sent).toLowerCase().includes("linear") ? "linear" : "zuvaqen";
  const from = answers[name];
  const sites: string[] | undefined = sent.body?.includeDomains ?? sent.body?.include_domains;
  // Both search services answer {results: [{title, url}]}, so one recording serves both here.
  if (sites && sites[0] !== CODE_PLACE && sites[0] !== "producthunt.com") return reply(200, { results: [] });
  if (sites && sites[0] !== CODE_PLACE) return places[JSON.stringify(sent).toLowerCase().includes("raycast") ? "raycast" : "zuvaqen"];
  if (sites) return from.code;
  // The encyclopedia's second way is down too, unless a test gives it an answer.
  if (sent.route_id.startsWith("firecrawl") && sent.body.url.startsWith("https://en.wikipedia.org/")) return reply(500, null);
  const second = secondSource(sent.body?.url ?? "");
  if (second) return second;
  if (sent.route_id.startsWith("firecrawl")) return sent.body.url.includes("raycast") ? readBacks.works : readBacks.dead;
  // The lookups of close spellings: nobody has any of them.
  if (sent.route_id.startsWith("vercel") && !answers.linear.domains.result.body.results.concat(answers.zuvaqen.domains.result.body.results, answers.linear.variants.result.body.results, answers.zuvaqen.variants?.result.body.results ?? []).some((r: { domain: string }) => sent.body.domains.includes(r.domain)) && sent.body.domains.every((d: string) => d.endsWith(".com")))
    return reply(200, { results: sent.body.domains.map((domain: string) => ({ domain, available: true, price: 12, renewalPrice: 12, years: 1, premium: false })) });
  if (/ OR .* in:name$/.test(String(sent.query?.q))) return reply(200, { total_count: 0, items: [] });
  if (sent.route_id.startsWith("vercel")) return sent.body.domains[0].startsWith("get") ? from.variants : from.domains;
  if (sent.route_id.startsWith("gleif")) return from.legal;
  if (sent.route_id.includes("/page/html/")) {
    const page = pages[sent.path_params.title];
    return page ? reply(200, page) : reply(404, { title: "rest-nonexistent-title" });
  }
  if (sent.route_id.startsWith("wikipedia")) return from.encyclopedia;
  if (sent.route_id.startsWith("companyenrich")) return from.companies;
  if (sent.route_id === "github:get:/search/repositories") return code[String(sent.query.q).toLowerCase().replace(/ in:name$/, "")] ?? code.zuvaqen;
  if (sent.route_id.startsWith("replicate")) return code.refused;
  if (sent.route_id.startsWith("github")) return from.repo;
  return from.web;
}

/** A count that somebody has opened, as scripts/open-count.ts does it. Memory and files do so at once. */
export function opened<Store extends CountStore>(store: Store): Store {
  void store.replace([{ key: EVENT, from: undefined, to: 0, until: null }, { key: OPEN, from: undefined, to: 1, until: null }]).catch(() => {});
  return store;
}
/** Credits whose count is open, so that only the limit of the day matters. */
export const creditsFor = (daily: number, store: CountStore = new MemoryCounts()) => new Credits(opened(store), { daily, event: 1000 });

/** The whole pipeline over recorded answers. `override` may replace any single answer. */
export function setup(options: { override?: (sent: Sent) => unknown; /** Another answer of the router's search than the recorded one. */ search?: (script: string) => unknown; fail?: string; cache?: AnswerCache; credits?: Credits; placesCount?: boolean; now?: () => number; spacingMs?: number; checkMs?: number } = {}) {
  const sent: Sent[] = [];
  const faults: Faults = parseFaults(options.fail, "test");
  const router = new RouterClient({
    faults,
    ...(options.credits && { credits: options.credits }),
    policy: { sleep: async () => {} },
    tools: {
      run: async (tool, code) => {
        if (tool === "search") return (await options.search?.(code)) ?? recordedSearch(code);
        const call = JSON.parse(code.slice(code.indexOf("(", 12) + 1, -1)) as Sent;
        sent.push(call);
        return options.override?.(call) ?? recordedFor(call);
      },
    },
  });
  const checker = new Checker({ router, planner: new Planner(router), cache: options.cache ?? new AnswerCache(), placesCount: options.placesCount ?? true, now: options.now ?? (() => Date.parse("2026-12-30T00:00:00Z")), spacingMs: options.spacingMs ?? 0, ...(options.checkMs && { checkMs: options.checkMs }) });
  return { checker, sent, answerTo: recordedFor };
}

/** Runs the timers one after the other, each at its own moment, and gives the time at which the work ended. */
export async function onClock<T>(t: TestContext, work: () => Promise<T>): Promise<{ done: T; ms: number }> {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  // A whole number: with a fraction a rest of time can come out a hair too long, and its timer then runs one step late.
  const from = Math.ceil(performance.now());
  let now = from;
  const watch = t.mock.method(performance, "now", () => now);
  try {
    let over = false;
    const running = work().finally(() => { over = true; });
    running.catch(() => {});
    while (!over && now < from + 60_000) {
      for (let i = 0; i < 40 && !over; i++) await new Promise((done) => setImmediate(done));
      if (over) break;
      now += 50;
      t.mock.timers.tick(50);
    }
    return { done: await running, ms: Math.round(now - from) };
  } finally {
    watch.mock.restore();
    t.mock.timers.reset();
  }
}
