/** Puts two to five judged names in order by plain rules, and says in one sentence why the first is first. */
import type { CheckId, PlaceResult } from "./facts.ts";
import { type Cell, FEW_USES, NO_MATCH, unconfirmed, type Verdict } from "./verdict.ts";

export interface Judged { name: string; verdict: Verdict; places?: PlaceResult[] }
export interface Ranked {
  name: string;
  label: Verdict["label"];
  line: string;
  /** What weighs most against it, or null. */
  main: string | null;
  missing: Verdict["missing"];
  cells: Record<CheckId, Cell>;
  places?: PlaceResult[];
  /** The address of the whole answer. */
  full: string;
}
export interface Shortlist { names: Ranked[]; why: string; caution: string; trademarks: Verdict["trademarks"]; notChecked: string[] }

const LABELS: Verdict["label"][] = [NO_MATCH, FEW_USES, "Crowded", null, "Avoid"];
const count = (v: Verdict, level: "strong" | "clash") => v.reasons.filter((r) => r.level === level).length;

const mainPoint = (v: Verdict) => (v.reasons.find((r) => r.level !== "note") ?? v.reasons.find((r) => r.source === v.uses[0]?.url))?.text;

/** Smaller is better, compared from left to right. A failed check counts as a possible clash. */
function score({ verdict }: Judged): number[] {
  return [
    LABELS.indexOf(verdict.label), count(verdict, "strong"), count(verdict, "clash") + verdict.missing.length, verdict.missing.length, verdict.uses.length,
    verdict.cells.domains.state === "free" ? 0 : 1,
  ];
}
function compare(a: Judged, b: Judged): number {
  const [left, right] = [score(a), score(b)];
  const at = left.findIndex((n, i) => n !== right[i]);
  return at < 0 ? 0 : left[at]! - right[at]!;
}

function why(first: Judged, second: Judged): string {
  const { name, verdict } = first;
  const against = mainPoint(verdict);
  const weak = verdict.reasons.filter((r) => r.level === "clash" && r.check !== "domains").length;
  const domainsGone = verdict.reasons.some((r) => r.level === "clash" && r.check === "domains");
  const with_ = [weak > 0 && `${weak} weak ${weak === 1 ? "holder" : "holders"}`, domainsGone && "domains that are not available"].filter(Boolean).join(" and ");
  const level = compare(first, second) === 0 ? `, level with ${second.name}` : "";
  const failed = verdict.missing.length;
  const open = failed > 0 ? `, but ${failed} of its checks could not be done, so this may change` : "";
  switch (verdict.label) {
    case NO_MATCH: {
      const domain = verdict.cells.domains;
      return `${name} comes first${level}: no exact match was found${domain.state === "free" ? ` and ${domain.text}` : ""}${open}.`;
    }
    case FEW_USES: {
      const n = verdict.uses.length;
      return `${name} comes first${level} with only ${n} exact ${n === 1 ? "use" : "uses"} found, too few to call it crowded. The first: ${against}.`;
    }
    case "Crowded":
      return `${name} comes first${level} with ${with_}. The main point: ${against}${open}.`;
    case "Avoid":
      return `None of these is a good choice, and ${name} comes first${level} only because it has the least against it, the main point being "${against}"${open}.`;
    default:
      return `${name} comes first${level} because no holder was found, but ${unconfirmed(verdict.missing)} could not be confirmed.`;
  }
}

export function rank(all: Judged[]): Shortlist {
  const sorted = [...all].sort(compare); // equal names keep the order they were typed in
  return {
    names: sorted.map(({ name, verdict, places }) => ({
      name, label: verdict.label, line: verdict.line, main: mainPoint(verdict) ?? null, missing: verdict.missing, cells: verdict.cells, ...(places && { places }),
      full: `/api/check?name=${encodeURIComponent(name)}${places ? `&places=${places.map((p) => p.place).join(",")}` : ""}`,
    })),
    why: why(sorted[0]!, sorted[1]!),
    caution: sorted[0]!.verdict.caution,
    trademarks: sorted[0]!.verdict.trademarks,
    notChecked: sorted[0]!.verdict.notChecked,
  };
}

export interface Cost {
  /** Paid calls when every service answers at the first try. */
  paid: number;
  left: number;
  enough: boolean;
  text: string;
}

const calls = (n: number) => `${n} paid ${n === 1 ? "call" : "calls"}`;

/** `each` is the paid calls per name, in the order typed. `saved` says that every answer is saved. */
export function costOf(each: number[], left: number, why: string | null, saved: boolean): Cost {
  const paid = each.reduce((a, b) => a + b, 0);
  const enough = paid <= left;
  if (paid === 0) {
    return { paid, left, enough, text: saved
      ? `Comparing ${each.length} names uses no paid calls: their answers are saved from earlier checks.`
      : `Comparing ${each.length} names needs no paid calls, unless a service fails and a paid one is asked instead.` };
  }
  if (enough) {
    return { paid, left, enough, text: `Comparing ${each.length} names may use ${calls(paid)}, and more only if a service fails and is asked again. ${left} are left for today.` };
  }
  let fit = 0;
  for (let sum = 0; fit < each.length && sum + each[fit]! <= left; fit++) sum += each[fit]!;
  const instead = fit >= 2 ? `The first ${fit} names would fit` : fit === 1 ? "The first name on its own would fit" : "No new name fits today";
  return { paid, left, enough, text: `Sorry, comparing ${each.length} names may use ${calls(paid)}, and only ${left} are left for today. ${instead}. ${why ? `The reason: ${why}.` : "The count starts again at midnight UTC."}` };
}
