/** Puts two to five judged names in order by plain rules, and says in one sentence why the first is first. */
import { CHECK_IDS, type CheckId, type PlaceResult } from "./facts.ts";
import { inWords } from "./place-said.ts";
import { type Cell, FEW_USES, NO_MATCH, SPOKEN, type Verdict } from "./verdict.ts";

export interface Judged { name: string; verdict: Verdict; places?: PlaceResult[]; /** What is being named. */ kind?: string; /** The websites for it could not be looked for. */ unsought?: { kind: string; notRun?: true } }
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
export interface Shortlist { names: Ranked[]; /** False when a check answered for one name and not for another. */ equal: boolean; /** True only when every check answered for every name. Otherwise the names stand as typed, and none is put first. */ ranked: boolean; why: string; caution: string; trademarks: Verdict["trademarks"]; notChecked: string[] }

const LABELS: Verdict["label"][] = [NO_MATCH, FEW_USES, "Crowded", "Avoid"];
const count = (v: Verdict, level: "strong" | "clash") => v.reasons.filter((r) => r.level === level).length;

/** Smaller is better, compared from left to right. Used only when every check answered for every name. */
function score({ verdict }: Judged): number[] {
  return [
    LABELS.indexOf(verdict.label), verdict.advice === "Take it" ? 0 : 1, count(verdict, "strong"), count(verdict, "clash"), verdict.uses.length,
    verdict.cells.domains.state === "free" ? 0 : 1,
  ];
}
function compare(a: Judged, b: Judged): number {
  const [left, right] = [score(a), score(b)];
  const at = left.findIndex((n, i) => n !== right[i]);
  return at < 0 ? 0 : left[at]! - right[at]!;
}

/** `asked` is false when no service was asked at all. */
interface Gap { what: string; asked: boolean }
interface Gaps { /** Missing for every name alike. */ shared: Gap[]; /** Missing for a name, while another one has it. */ unequal: { name: string; missing: string[] }[] }
/** What did not run, or did not finish. */
function gaps(all: Judged[]): Gaps {
  const sites = [...new Set(all.flatMap((j) => (j.places ?? []).map((p) => p.place)))];
  const missing = all.map(({ name, verdict, places = [], unsought }) => ({ name, missing: [
    ...CHECK_IDS.flatMap((id) => verdict.missing.filter((m) => m.check === id)).map((m): Gap => ({ what: SPOKEN[m.check], asked: !m.notRun })),
    ...sites.flatMap((site): Gap[] => {
      const place = places.find((p) => p.place === site);
      if (!place || place.state === "failed") return [{ what: site, asked: !place?.notRun }];
      return place.readBack?.state === "failed" ? [{ what: `the page found on ${site}`, asked: true }] : [];
    }),
    ...(unsought ? [{ what: `websites for “${unsought.kind}”`, asked: !unsought.notRun }] : []),
  ] }));
  const isShared = (gap: Gap) => missing.every((m) => m.missing.some((g) => g.what === gap.what));
  return {
    // Asked for one name at least: then it is unfinished, and not left out.
    shared: missing[0]!.missing.filter(isShared).map(({ what }) => ({ what, asked: missing.some((m) => m.missing.some((g) => g.what === what && g.asked)) })),
    unequal: missing.map((m) => ({ name: m.name, missing: m.missing.filter((g) => !isShared(g)).map((g) => g.what) })).filter((m) => m.missing.length > 0),
  };
}
/** "companies and web pages were not checked, and domains could not be checked in full" */
function gapsSaid(all: Gap[]): string {
  const [left, open] = [all.filter((g) => !g.asked), all.filter((g) => g.asked)].map((some) => some.map((g) => g.what)) as [string[], string[]];
  const one = left.length === 1 && left[0]!.startsWith("the ");
  return [...(left.length > 0 ? [`${inWords(left)} ${one ? "was" : "were"} not checked`] : []), ...(open.length > 0 ? [`${inWords(open)} could not be checked in full`] : [])].join(", and ");
}

/** A missing check may still change who comes first, so nobody is put first. What no check can take back is said all the same. */
function noWinnerYet(all: Judged[], { shared, unequal }: Gaps): string {
  const none = unequal.length === 0 ? `No name is put first yet: ${gapsSaid(shared)}.`
    : ["No name is put first, because they were not checked equally.", ...unequal.map((u) => `Not checked in full for ${u.name}: ${inWords(u.missing)}.`),
      ...(shared.length > 0 ? [`For all of them: ${gapsSaid(shared)}.`] : [])].join(" ");
  const settled = all.filter((j) => j.verdict.settled).map((j) => j.name);
  if (settled.length === 0) return none;
  const avoid = (who: string) => `Avoid ${who} in any case: a missing check can only add to what was found.`;
  return settled.length === all.length ? `${avoid("all of these")} ${none}` : `${none} ${avoid(inWords(settled))}`;
}

/** The advice first: which one to take, or that none is safe and which is the least taken. Then the one reason. */
function why(sorted: Judged[]): string {
  const [first, second] = sorted as [Judged, Judged];
  const { name, verdict } = first;
  const good = sorted.filter((j) => j.verdict.advice === "Take it").map((j) => j.name);
  if (good.length > 0) return `Take ${inWords(good, "or")}. ${good.length > 1 ? `About ${name}: ` : ""}${good.length > 1 ? verdict.reason[0]!.toLowerCase() + verdict.reason.slice(1) : verdict.reason}`;
  const level = compare(first, second) === 0 ? `, level with ${second.name}` : "";
  return `${verdict.advice === "Avoid" ? "Avoid all of these" : "Look closer: none of these is clear"}. ${name} is the least taken${level}. ${verdict.reason}`;
}

export function rank(all: Judged[]): Shortlist {
  const { shared, unequal } = gaps(all);
  const ranked = shared.length === 0 && unequal.length === 0;
  // An order would say that one is better, which nobody knows while a check is missing.
  const sorted = ranked ? [...all].sort(compare) : all; // equal names keep the order they were typed in
  return {
    equal: unequal.length === 0,
    ranked,
    names: sorted.map(({ name, verdict, places, kind }) => ({
      name, label: verdict.label, advice: verdict.advice, reason: verdict.reason, line: verdict.line, notRun: verdict.notRun, rest: verdict.rest, missing: verdict.missing, cells: verdict.cells, ...(places && { places }),
      full: `/api/check?name=${encodeURIComponent(name)}${kind ? `&kind=${encodeURIComponent(kind)}` : ""}${places?.some((p) => p.kind === undefined) ? `&places=${places.map((p) => p.place).join(",")}` : ""}`,
    })),
    why: ranked ? why(sorted) : noWinnerYet(all, { shared, unequal }),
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
