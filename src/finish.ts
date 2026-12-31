/**
 * A check that had to wait may be asked once more by the page, without a press. The server decides with `onlyWaited`
 * whether anything else than waiting stands behind a gap. The page runs `finishOnce`. It is loaded by both.
 */
import type { Answer, CheckResult, PlaceResult, RanRow, SitesResult } from "./facts.ts";
import { howFound, withAges } from "./place-said.ts";
import type { FullShortlist, StreamLine } from "./server.ts";

export const FINISHING = "Finishing the checks that had to wait.";
/** Only there when it is true: the same question may be asked once more, with `finish=1`. */
export interface MayFinish { mayFinish?: true }

/** A call or a search that was made and went wrong, its first try included. A 404 for a page asked by its title is an answer. */
const wentWrong = (row: RanRow): boolean => {
  const fine = (outcome: string) => outcome === "ok" || outcome === "busy" || (row.step === "call" && row.outcome === "ok" && outcome === "not_found");
  return (row.step === "call" && !fine(row.outcome)) || row.attempts.some((a) => !fine(a.outcome));
};

/** Something is missing, all that is missing was never sent because it had to wait, and no call was refused or failed. */
export function onlyWaited(answers: Answer[], before: RanRow[] = []): boolean {
  if ([before, ...answers.map((a) => a.ran)].some((ran) => ran.some(wentWrong))) return false;
  const parts = answers.flatMap(({ checks, places = [], sites, followUps: { meanings, repo, variants, sameKind } }) =>
    [...Object.values(checks), ...places, ...places.map((p) => (p.state === "answered" ? p.readBack : null)), sites, meanings, repo, variants, sameKind]);
  const missing = parts.flatMap((part) => (part?.state === "failed" ? [part] : []));
  // A list that arrived in part is a gap too, and no waiting made it.
  return missing.length > 0 && missing.every((part) => part.waited) && !answers.some(({ followUps: { meanings } }) => meanings?.state === "answered" && meanings.cut);
}

export interface Finishing<Done> {
  /** False as soon as the visitor has left or started another check. */
  current: () => boolean;
  /** Asks the server the ordinary way. */
  ask: () => Promise<Done>;
  /** Puts the sentence on the page, and takes it away with "". */
  say: (text: string) => void;
  show: (done: Done) => void;
}
/** Asks once more when the server allows it, and never a third time. When it does not work out, the first result stays. */
export async function finishOnce<Done>(first: MayFinish, { current, ask, say, show }: Finishing<Done>): Promise<void> {
  if (first.mayFinish !== true || !current()) return;
  say(FINISHING);
  let done: Done;
  try {
    done = await ask();
  } catch {
    if (current()) say("");
    return;
  }
  if (!current()) return;
  say("");
  show(done);
}

/** An answer of the first time that was used again is shown as what it is: an answer of this check, and not one from an earlier one. */
function asFirst<T extends { state: string; cached: boolean; ms: number; savedAt?: string }>(now: T, then: T | undefined): T {
  if (!now.cached || then?.state !== "answered") return now;
  const { savedAt: _, ...rest } = now;
  return { ...rest, cached: then.cached, ms: then.ms, ...(then.savedAt && { savedAt: then.savedAt }) } as T;
}
const sitesOfBoth = (now: SitesResult, then: SitesResult | undefined): SitesResult => (now.cached && then?.state === "failed" ? { ...now, afterWaiting: true } : asFirst(now, then));
const samePlace = (now: PlaceResult, then: PlaceResult | undefined): PlaceResult => {
  const place = asFirst(now, then);
  const read = (p: PlaceResult | undefined) => JSON.stringify(p?.state === "answered" ? p.readBack : null);
  return then?.state === "answered" && now.cached && read(now) === read(then) ? { ...place, how: then.how } : place;
};

/** The lines of both times as those of one check: the second result, and the record of every call that was made for it. */
export function joined(first: StreamLine[], second: StreamLine[]): StreamLine[] {
  const answerIn = (lines: StreamLine[]) => lines.flatMap((line) => (line.type === "done" ? [line.answer] : [])).at(-1);
  const [then, now] = [answerIn(first), answerIn(second)];
  if (!then || !now) return second;
  // For the visitor both times are one check, so what the first time searched or was answered belongs to it.
  const calls = first.filter((line) => line.type === "ran");
  const searches = calls.flatMap(({ row }) => (row.step === "search" ? [row, ...(row.beside ? [row.beside] : [])] : []));
  /** When the first time began: a kept search tells it by its age. Without one it is the first search that was made in it. */
  const began = Math.min(...searches.flatMap((s) => (s.ageMs !== undefined ? [Date.parse(s.searchedAt) + s.ageMs] : s.underWay ? [] : [Date.parse(s.searchedAt)])));
  const had = (row: RanRow, step: RanRow["step"]) => calls.some(({ row: r }) => r.step === step && r.part === row.part && r.place === row.place && (r.step === "search" || row.step === "search" || row.part !== "sites" || r.about === row.about) && (r.step === "search" || r.outcome === "ok" || r.outcome === "not_found"));
  const told = (row: RanRow) => (row.source === "saved" && had(row, "call")) || (row.source === "kept" && had(row, "search"));
  const ran = [...calls, ...second.flatMap((line) => (line.type === "ran" && !told(line.row) ? [Number.isFinite(began) ? { ...line, row: withAges(line.row, began) } : line] : []))];
  const rows = ran.map((line) => line.row);
  const place = (p: PlaceResult) => samePlace({ ...p, how: howFound(p.place, rows) || p.how }, then.places?.find((other) => other.place === p.place));
  const check = (result: CheckResult) => asFirst(result, then.checks[result.id]);
  const sites = (result: SitesResult) => sitesOfBoth(result, then.sites);
  const checks = Object.fromEntries(Object.entries(now.checks).map(([id, result]) => [id, check(result)])) as unknown as Answer["checks"];
  return [
    ...second.flatMap((line): StreamLine[] => (line.type === "ran" || line.type === "done" ? [] : line.type === "check" ? [{ ...line, result: check(line.result) }]
      : line.type === "place" ? [{ ...line, result: place(line.result) }] : line.type === "sites" ? [{ ...line, result: sites(line.result) }] : [line])),
    ...ran,
    { type: "done", answer: { ...now, checks, ...(now.places && { places: now.places.map(place) }), ...(now.sites && { sites: sites(now.sites) }) } },
  ];
}

/** The same for a comparison: websites that were found the first time were found in this check. */
export const joinedList = <L extends Pick<FullShortlist, "sites">>(first: L, second: L): L => (second.sites ? { ...second, sites: sitesOfBoth(second.sites, first.sites) } : second);
