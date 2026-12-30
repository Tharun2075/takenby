/** Puts two to five judged names in order by plain rules, and says in one sentence why the first is first. */
import { CHECK_IDS, type CheckId, type PlaceResult } from "./facts.ts";
import { inWords } from "./place-said.ts";
import { type Cell, FEW_USES, NO_MATCH, SPOKEN, unconfirmed, type Verdict } from "./verdict.ts";

export interface Judged { name: string; verdict: Verdict; places?: PlaceResult[]; /** What is being named, when the places were found for it. */ kind?: string }
export interface Ranked {
  name: string;
  label: Verdict["label"];
  advice: Verdict["advice"];
  /** The one reason for it. */
  reason: string;
  line: string;
  notRun: string | null;
  rest: string;
  missing: Verdict["missing"];
  cells: Record<CheckId, Cell>;
  places?: PlaceResult[];
  /** The address of the whole answer. */
  full: string;
}
export interface Shortlist { names: Ranked[]; /** False when a check answered for one name and not for another: then there is no order and no winner. */ equal: boolean; why: string; caution: string; trademarks: Verdict["trademarks"]; notChecked: string[] }

const LABELS: Verdict["label"][] = [NO_MATCH, FEW_USES, "Crowded", null, "Avoid"];
const count = (v: Verdict, level: "strong" | "clash") => v.reasons.filter((r) => r.level === level).length;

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

/** What was not checked for a name, while it was for another one. A gap that all of them share is no difference between them. */
function gaps(all: Judged[]): { name: string; missing: string[] }[] {
  const sites = [...new Set(all.flatMap((j) => (j.places ?? []).map((p) => p.place)))];
  const missing = all.map(({ name, verdict, places = [] }) => ({ name, missing: [
    ...CHECK_IDS.filter((id) => verdict.missing.some((m) => m.check === id)).map((id) => SPOKEN[id]),
    ...sites.flatMap((site) => {
      const place = places.find((p) => p.place === site);
      if (!place || place.state === "failed") return [site];
      return place.readBack?.state === "failed" ? [`the page found on ${site}`] : [];
    }),
  ] }));
  const shared = (what: string) => missing.every((m) => m.missing.includes(what));
  return missing.map((m) => ({ ...m, missing: m.missing.filter((what) => !shared(what)) })).filter((m) => m.missing.length > 0);
}

/** The advice first: which one to take, or that none is safe and which is the least taken. Then the one reason. */
function why(sorted: Judged[]): string {
  const [first, second] = sorted as [Judged, Judged];
  const { name, verdict } = first;
  const good = sorted.filter((j) => j.verdict.advice === "Take it").map((j) => j.name);
  if (good.length > 0) return `Take ${inWords(good, "or")}. ${good.length > 1 ? `About ${name}: ` : ""}${good.length > 1 ? verdict.reason[0]!.toLowerCase() + verdict.reason.slice(1) : verdict.reason}`;
  const level = compare(first, second) === 0 ? `, level with ${second.name}` : "";
  const open = verdict.missing.length > 0 && verdict.label !== null ? ` But ${unconfirmed(verdict.missing)} could not be checked in full for it, so this may change.` : "";
  return `${verdict.advice === "Avoid" ? "Avoid all of these" : "Look closer: none of these is clear"}. ${name} is the least taken${level}. ${verdict.reason}${open}`;
}

export function rank(all: Judged[]): Shortlist {
  const unequal = gaps(all);
  // An order would say that one is better, which nobody knows when they were not checked alike.
  const sorted = unequal.length > 0 ? all : [...all].sort(compare); // equal names keep the order they were typed in
  return {
    equal: unequal.length === 0,
    names: sorted.map(({ name, verdict, places, kind }) => ({
      name, label: verdict.label, advice: verdict.advice, reason: verdict.reason, line: verdict.line, notRun: verdict.notRun, rest: verdict.rest, missing: verdict.missing, cells: verdict.cells, ...(places && { places }),
      full: `/api/check?name=${encodeURIComponent(name)}${kind ? `&kind=${encodeURIComponent(kind)}` : places ? `&places=${places.map((p) => p.place).join(",")}` : ""}`,
    })),
    why: unequal.length === 0 ? why(sorted)
      : ["No name is put first, because they were not checked equally.", ...unequal.map((u) => `Not checked in full for ${u.name}: ${inWords(u.missing)}.`)].join(" "),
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
  /** Only when it is not enough: the time at which there is more, or null when nobody knows. */
  startsAgain?: string | null;
  /** The same: why there is not more. */
  why?: string;
}

const lookups = (n: number) => `${n} limited ${n === 1 ? "lookup" : "lookups"}`;

/** `each` is the paid calls per name, in the order typed. `saved` says that every answer is saved. */
export function costOf(each: number[], left: number, why: string | null, saved: boolean): Cost {
  const paid = each.reduce((a, b) => a + b, 0);
  const enough = paid <= left;
  if (paid === 0) {
    return { paid, left, enough, text: saved
      ? `Comparing ${each.length} names asks nothing new: their answers are saved from earlier checks.`
      : `Comparing ${each.length} names needs free checks only, unless a service fails and another one is asked instead.` };
  }
  if (enough) {
    return { paid, left, enough, text: `Comparing ${each.length} names may use ${lookups(paid)}, and more only if a service fails and is asked again. ${left} are left for comparisons.` };
  }
  let fit = 0;
  for (let sum = 0; fit < each.length && sum + each[fit]! <= left; fit++) sum += each[fit]!;
  const instead = fit >= 2 ? ` The first ${fit} names would fit in full.` : "";
  return { paid, left, enough, why: why ?? `comparing these names in full needs ${lookups(paid)}, and ${left} are left`,
    text: `Comparing ${each.length} names in full needs ${lookups(paid)}, and ${left} are left for comparisons. So only the free checks run, and the result says what is missing.${instead}${why ? ` The reason: ${why}.` : ""}` };
}
