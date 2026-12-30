import { readFileSync } from "node:fs";
import { AnswerCache } from "../src/cache.ts";
import { Checker } from "../src/checker.ts";
import type { DailyCredits } from "../src/credits.ts";
import { type Faults, parseFaults } from "../src/faults.ts";
import { NEED_IDS, NEEDS } from "../src/needs.ts";
import { Planner, searchScript } from "../src/planner.ts";
import { RouterClient } from "../src/router.ts";

const load = (file: string) => JSON.parse(readFileSync(new URL(`fixtures/${file}`, import.meta.url), "utf8"));
export const plans = load("plans.json");
export const answers = load("answers.json");
export const places = load("places.json");
/** A real product page read back, and a real dead link. */
export const readBacks = load("readback.json");
/** Encyclopedia pages by title, as HTML. */
export const pages: Record<string, string> = load("meanings.json");

export interface Sent { route_id: string; path_params?: any; query?: any; body?: any }
export const reply = (status: number, body: unknown) =>
  ({ result: { status, headers: {}, body, body_truncated: false, validation_warnings: [] }, error: null });

/** Made by hand from GitHub's published schema: GitHub answered 403 when we recorded. */
export const repoBody = (over: object = {}) => ({
  full_name: "linear/linear", html_url: "https://github.com/linear/linear", stargazers_count: 1500,
  pushed_at: "2026-12-01T00:00:00Z", archived: false, ...over,
});

/** Which recorded answer belongs to a call. */
function recordedFor(sent: Sent): unknown {
  const name = JSON.stringify(sent).toLowerCase().includes("linear") ? "linear" : "zuvaqen";
  const from = answers[name];
  const sites: string[] | undefined = sent.body?.includeDomains ?? sent.body?.include_domains;
  // Both search services answer {results: [{title, url}]}, so one recording serves both here.
  if (sites && sites[0] !== "github.com") return places[JSON.stringify(sent).toLowerCase().includes("raycast") ? "raycast" : "zuvaqen"];
  if (sites) return from.code;
  if (sent.route_id.startsWith("firecrawl")) return sent.body.url.includes("raycast") ? readBacks.works : readBacks.dead;
  if (sent.route_id.startsWith("vercel")) return sent.body.domains[0].startsWith("get") ? from.variants : from.domains;
  if (sent.route_id.startsWith("gleif")) return from.legal;
  if (sent.route_id.includes("/page/html/")) {
    const page = pages[sent.path_params.title];
    return page ? reply(200, page) : reply(404, { title: "rest-nonexistent-title" });
  }
  if (sent.route_id.startsWith("wikipedia")) return from.encyclopedia;
  if (sent.route_id.startsWith("companyenrich")) return from.companies;
  if (sent.route_id.startsWith("github")) return from.repo;
  return from.web;
}

/** The whole pipeline over recorded answers. `override` may replace any single answer. */
export function setup(options: { override?: (sent: Sent) => unknown; fail?: string; cache?: AnswerCache; credits?: DailyCredits; placesCount?: boolean } = {}) {
  const sent: Sent[] = [];
  const faults: Faults = parseFaults(options.fail, "test");
  const router = new RouterClient({
    faults,
    ...(options.credits && { credits: options.credits }),
    policy: { sleep: async () => {} },
    tools: {
      run: async (tool, code) => {
        if (tool === "search") return plans[NEED_IDS.find((id) => code === searchScript(NEEDS[id]))!];
        const call = JSON.parse(code.slice(code.indexOf("(", 12) + 1, -1)) as Sent;
        sent.push(call);
        return options.override?.(call) ?? recordedFor(call);
      },
    },
  });
  const checker = new Checker({ router, planner: new Planner(router), cache: options.cache ?? new AnswerCache(), placesCount: options.placesCount ?? true, now: () => Date.parse("2026-12-30T00:00:00Z") });
  return { checker, sent };
}
