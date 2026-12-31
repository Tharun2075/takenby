/**
 * Runs the checks of this app again on failures, without a key and without the network:
 *
 *   npm run replay
 *
 * The checks and every sentence for the visitor are the ones the page uses. Only the answers of the services are put in
 * their place. "recorded" stands on a failure that a file in runs/ holds with its date; all others are "made up". In a
 * recorded one only the website with that failure is told, because the other answers of that run were not kept whole.
 */
import { readFileSync } from "node:fs";
import type { Answer, CallRow, CheckId, RanRow } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { basicLine, chosenLine, TITLES } from "../src/page-lines.ts";
import { chosenSaid } from "../src/place-said.ts";
import { CallError, type FailKind } from "../src/reliability.ts";
import type { SavedRun } from "../src/server.ts";
import { gapLines } from "../src/told.ts";
import { judge } from "../src/verdict.ts";
import { reply, type Sent, setup } from "../tests/helpers.ts";

interface Case { label: string; name: string; place?: string; kind?: string; part: CallRow["part"]; answer: (sent: Sent) => unknown }

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
/** One try as the record holds it. What a service said beside its status was not kept, so nothing is said of it. */
const failure = ({ outcome, status }: { outcome: string; status?: number | null | undefined }) => {
  if (status) return reply(status, null);
  throw new CallError(outcome as FailKind, outcome === "timeout" ? "no answer in time" : "the connection broke");
};

/** Every failure in a saved run that we did not cause ourselves. */
function recorded(file: string): Case[] {
  const run = JSON.parse(readFileSync(new URL(`../runs/${file}.json`, import.meta.url), "utf8")) as SavedRun;
  const done = run.lines.at(-1) as { answer: Answer };
  const failed = done.answer.ran.filter((r): r is CallRow => r.step === "call" && !r.caused && r.attempts.some((a) => a.outcome !== "ok" && a.outcome !== "not_found"));
  return failed.map((row): Case => {
    const looked = done.answer.places?.find((p) => p.place === row.place);
    const page = looked?.state === "answered" ? looked.page : null;
    let tries = 0;
    return {
      label: `recorded ${day(run.recordedAt)}`, name: run.name, part: row.part, ...(row.place && { place: row.place }), ...(run.kind && { kind: run.kind }),
      answer: (sent) => {
        if (sent.route_id === row.routeId && JSON.stringify(sent).includes(row.place ?? "")) {
          const now = row.attempts[tries++];
          if (now && now.outcome !== "ok") return failure(now);
          if (row.part === "readback" && page) return reply(200, { success: true, data: { metadata: { statusCode: 200, title: page.title, url: page.url } } });
        }
        const sites: string[] = sent.body?.include_domains ?? sent.body?.includeDomains ?? [];
        return page && row.place && sites.includes(row.place) ? reply(200, { results: [{ title: page.title, url: page.url }] }) : undefined;
      },
    };
  });
}

const madeUp = (part: CallRow["part"], service: string, answer: () => unknown, also?: (sent: Sent) => unknown): Case =>
  ({ label: "made up", name: "Zuvaqen", part, answer: (sent) => (sent.route_id.startsWith(`${service}:`) ? answer() : also?.(sent)) });
const CASES: Case[] = [
  ...["saved-run", "one-kind", "other-kind"].flatMap(recorded),
  madeUp("web", "tavily", () => reply(429, null)),
  madeUp("web", "tavily", () => reply(500, null)),
  madeUp("web", "tavily", () => failure({ outcome: "timeout" })),
  madeUp("legal", "gleif", () => reply(200, { page: "for maintenance" })),
  madeUp("domains", "vercel", () => reply(403, null)),
  madeUp("companies", "companyenrich", () => reply(401, null), (s) => (s.body?.category ? reply(200, { results: [{ url: "https://quoxel.example/", entities: [{ type: "company", properties: { name: "Quoxel" } }] }] }) : undefined)),
];

for (const { label, name, place, kind, part, answer } of CASES) {
  const { checker } = setup({ override: answer });
  const result = await checker.check(parseName(name), undefined, place ? [place] : [], kind ? { kind } : undefined);
  const mine = (r: RanRow) => r.part === part && r.place === place;
  const calls = result.ran.filter((r): r is CallRow => r.step === "call" && mine(r));
  const verdict = judge(result);
  const looked = result.places?.[0];
  const say = (what: string, text: string) => console.log(`[${label}] ${place ?? TITLES[part as CheckId]}, ${what}: ${text}`);
  say("what came back", calls.flatMap((c) => c.attempts.map((a) => `${c.service} ${a.outcome !== "ok" ? (a.status ?? a.outcome) : c.outcome === "unreadable" ? "gave something else" : "answered"}`)).join(", then "));
  say("what our code did", calls.map((c) => `${c.switchedFrom ? `went on to ${c.service}` : `asked ${c.service}`}, ${c.attempts.length === 1 ? "once" : `${c.attempts.length} times`}: ${c.outcome === "ok" ? "used its answer" : `took it as a failure, because ${c.note}`}`).join("; "));
  say("what the visitor reads", [...(looked ? [chosenLine(result)] : [verdict.line, basicLine({ ...result, verdict })]), looked?.how ?? chosenSaid(result.ran.filter(mine)), ...gapLines(verdict.missing.filter((m) => m.check === part).map((m) => ({ what: TITLES[m.check], why: m.why, then: m.then })))].map((text) => text.replace(/[^.]$/, "$&.")).join(" "));
}
