/** Puts two to five judged names in order by plain rules, and says in one sentence why the first is first. */
import { CHECK_IDS, type CheckId, type PlaceResult, type RanRow } from "./facts.ts";
import { inWords } from "./place-said.ts";
import { type Failure, failuresIn, type Gap, resultOf, SPOKEN, unansweredIn } from "./page-lines.ts";
import { type Unchecked, uncheckedSaid } from "./unchecked.ts";
import { type Cell, FEW_USES, gapsSaid, NO_MATCH, type Verdict } from "./verdict.ts";

export interface Judged { name: string; verdict: Verdict; /** What ran for it. */ ran?: RanRow[]; places?: PlaceResult[]; /** What is being named. */ kind?: string; /** The websites for it could not be looked for. */ unsought?: { kind: string; why: string; notRun?: true } }
export interface Ranked {
  name: string;
  label: Verdict["label"];
  advice: Verdict["advice"];
  /** What a person reads in its place: the first words of `line`. */
  shown: Verdict["shown"];
  /** The one reason for it. */
  reason: string;
  line: string;
  notRun: string | null;
  unchecked?: Unchecked;
  rest: string;
  missing: Verdict["missing"];
  cells: Record<CheckId, Cell>;
  places?: PlaceResult[];
  /** The address of the whole answer. */
  full: string;
}
export interface Shortlist { names: Ranked[]; /** Only when nothing at all answered for any of the names. */ unchecked?: Unchecked; /** False when a check answered for one name and not for another. */ equal: boolean; /** True only when every check answered for every name. Otherwise the names stand as typed, and none is put first. */ ranked: boolean; /** The name with the weakest conflicts, or those that are level. Empty without an order. */ top: string[]; /** Calls that failed, also when the next one answered. */ failures: Failure[]; /** Questions that nobody answered, for any of the names. */ unanswered: Gap[]; why: string; caution: string; trademarks: Verdict["trademarks"]; notChecked: string[] }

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

interface Gaps { /** Missing for every name alike. */ shared: Gap[]; /** Missing for a name, while another one has it. */ unequal: { name: string; missing: string[] }[] }
/** What did not run, or did not finish. */
function gaps(all: Judged[]): Gaps {
  const sites = [...new Set(all.flatMap((j) => (j.places ?? []).map((p) => p.place)))];
  const missing = all.map(({ name, verdict, places = [], unsought }) => ({ name, missing: [
    ...CHECK_IDS.flatMap((id) => verdict.missing.filter((m) => m.check === id)).map((m): Gap => ({ what: SPOKEN[m.check], how: m.notRun ? "unasked" : verdict.cells[m.check].service === undefined ? "failed" : "partly" })),
    ...sites.flatMap((site): Gap[] => {
      const place = places.find((p) => p.place === site);
      if (!place || place.state === "failed") return [{ what: site, how: place?.notRun ? "unasked" : "failed" }];
      return place.readBack?.state === "failed" ? [{ what: `the page found on ${site}`, how: "partly" }] : [];
    }),
    ...(unsought ? [{ what: `websites for “${unsought.kind}”`, how: unsought.notRun ? "unasked" as const : "failed" as const }] : []),
  ] }));
  const isShared = (gap: Gap) => missing.every((m) => m.missing.some((g) => g.what === gap.what));
  return {
    // Of several states the one that got furthest is said: asked for one name at least is not "not checked".
    shared: missing[0]!.missing.filter(isShared).map(({ what }) => ({ what, how: (["partly", "failed", "unasked"] as const).find((how) => missing.some((m) => m.missing.some((g) => g.what === what && g.how === how)))! })),
    unequal: missing.map((m) => ({ name: m.name, missing: m.missing.filter((g) => !isShared(g)).map((g) => g.what) })).filter((m) => m.missing.length > 0),
  };
}
/** A missing check may still change who comes first, so nobody is put first. What no check can take back is said all the same. */
function noWinnerYet(all: Judged[], { shared, unequal }: Gaps): string {
  const forAll = gapsSaid(shared, " for any of them");
  const none = unequal.length === 0 ? `No winner yet: ${forAll}.`
    : ["No winner: the names were not checked equally.", ...unequal.map((u) => `Not checked in full for ${u.name}: ${inWords(u.missing)}.`),
      ...(shared.length > 0 ? [`${/^(?:the|companies|domains|code|web|websites) /.test(forAll) ? forAll[0]!.toUpperCase() + forAll.slice(1) : forAll}.`] : [])].join(" ");
  const settled = all.filter((j) => j.verdict.settled).map((j) => j.name);
  if (settled.length === 0) return none;
  const avoid = (who: string) => `Avoid ${who} in any case: a missing check can only add to what was found.`;
  return settled.length === all.length ? `${avoid("all of these")} ${none}` : `${none} ${avoid(inWords(settled))}`;
}

const topOf = (sorted: Judged[]): Judged[] => sorted.filter((j) => compare(sorted[0]!, j) === 0);
/** Which name has the weaker conflicts, or which are level, and why. Said only when every check answered for every name. */
function why(sorted: Judged[]): string {
  const [first] = sorted as [Judged];
  const top = topOf(sorted);
  const each = (some: Judged[]) => some.map((j) => `${j.name}: ${j.verdict.reason}`).join(" ");
  const result = resultOf(sorted.map((j) => j.name), top.map((j) => j.name));
  if (top.length === 1) return `${result}. ${sorted.length === 2 ? each(sorted) : first.verdict.reason}`;
  return top.every((j) => j.verdict.reason === first.verdict.reason) ? `${result}: ${first.verdict.reason}` : `${result}. ${each(top)}`;
}

/** The same said once for all names. */
function uncheckedAll(all: Judged[]): Unchecked | null {
  if (!all.every((j) => j.verdict.unchecked)) return null;
  return uncheckedSaid(all.map((j) => j.name), all.flatMap(({ verdict, places = [], unsought }) => [
    ...verdict.missing.map((m) => ({ what: SPOKEN[m.check], why: m.why })),
    ...places.flatMap((p) => (p.state === "failed" ? [{ what: p.place, why: p.why }] : [])),
    ...(unsought ? [{ what: `websites for “${unsought.kind}”`, why: unsought.why }] : []),
  ]));
}

/** `before` is what ran once for all names: the search for websites. */
export function rank(all: Judged[], before: RanRow[] = []): Shortlist {
  const rans = [before, ...all.map((j) => j.ran ?? [])];
  const { shared, unequal } = gaps(all);
  const unchecked = uncheckedAll(all);
  const ranked = shared.length === 0 && unequal.length === 0;
  // An order would say that one is better, which nobody knows while a check is missing.
  const sorted = ranked ? [...all].sort(compare) : all; // equal names keep the order they were typed in
  return {
    equal: unequal.length === 0,
    ranked,
    top: ranked ? topOf(sorted).map((j) => j.name) : [],
    failures: failuresIn(rans),
    unanswered: unansweredIn(rans),
    names: sorted.map(({ name, verdict, places, kind }) => ({
      name, label: verdict.label, advice: verdict.advice, shown: verdict.shown, reason: verdict.reason, line: verdict.line, notRun: verdict.notRun, ...(verdict.unchecked && { unchecked: verdict.unchecked }), rest: verdict.rest, missing: verdict.missing, cells: verdict.cells, ...(places && { places }),
      full: `/api/check?name=${encodeURIComponent(name)}${kind ? `&kind=${encodeURIComponent(kind)}` : ""}${places?.some((p) => p.kind === undefined) ? `&places=${places.map((p) => p.place).join(",")}` : ""}`,
    })),
    ...(unchecked && { unchecked }),
    why: unchecked ? `${unchecked.line} ${unchecked.reason}` : ranked ? why(sorted) : noWinnerYet(all, { shared, unequal }),
    caution: sorted[0]!.verdict.caution,
    trademarks: sorted[0]!.verdict.trademarks,
    notChecked: sorted[0]!.verdict.notChecked,
  };
}

export interface Cost {
  /** Paid calls when every service answers at the first try and none has to wait. A check that waits asks another question meanwhile, and is then asked again. */
  paid: number;
  left: number;
  enough: boolean;
  text: string;
  /** Only when it is not enough: the time at which there is more, or null when nobody knows. */
  startsAgain?: string | null;
  /** The same: why there is not more. */
  why?: string;
}

const capital = (text: string) => `${text[0]!.toUpperCase()}${text.slice(1)}`;
const areLeft = (n: number) => (n === 0 ? "none is left" : `${n} ${n === 1 ? "is" : "are"} left`);
export const lookups = (n: number) => `${n} limited ${n === 1 ? "lookup" : "lookups"}`;

/** `each` is the paid calls per name, in the order typed. `saved` says that every answer is saved. */
export function costOf(each: number[], left: number, why: string | null, saved: boolean): Cost {
  const paid = each.reduce((a, b) => a + b, 0);
  const enough = paid <= left;
  if (paid === 0) {
    return { paid, left, enough, text: saved
      ? `Comparing ${each.length} names asks nothing new: their answers are saved from earlier checks.`
      : `Comparing ${each.length} names needs none of the lookups that we limit, unless a service fails or a check has to wait, and another service is asked instead.` };
  }
  if (enough) {
    return { paid, left, enough, text: `Comparing ${each.length} names may use ${lookups(paid)}, and more only if a service fails or a check has to wait, and is asked again. ${capital(areLeft(left))} for comparisons.` };
  }
  let fit = 0;
  for (let sum = 0; fit < each.length && sum + each[fit]! <= left; fit++) sum += each[fit]!;
  const instead = fit >= 2 ? ` The first ${fit} names would fit in full.` : "";
  return { paid, left, enough, why: why ?? `comparing these names in full needs ${lookups(paid)}, and ${areLeft(left)}`,
    text: `Comparing ${each.length} names in full needs ${lookups(paid)}, and ${areLeft(left)} for comparisons. So only the other checks run, and the result says what is missing.${instead}${why ? ` The reason: ${why}.` : ""}` };
}
