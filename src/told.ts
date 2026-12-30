/** A reason is told once on the page. Used by the page itself. */

export interface Untold { what: string; why: string; /** What was tried after it. */ then?: string | undefined }

/** One line per reason, with everything that is missing for it. `above` is what already stands higher on the page. */
export function gapLines(gaps: Untold[], above: string | null): string[] {
  const groups = new Map<string, Untold[]>();
  // What was tried after a failure belongs to that one failure.
  for (const gap of gaps) {
    const key = `${gap.why}\n${gap.then ?? ""}`;
    groups.set(key, [...(groups.get(key) ?? []), gap]);
  }
  return [...groups.values()].map((same) => {
    const [{ why, then }] = same as [Untold];
    const what = same.map((g) => g.what).join(", ").replace(/, ([^,]*)$/, " and $1");
    return `${what}${above?.includes(why) ? "" : `: ${why}`}.${then ? ` ${then}.` : ""}`;
  });
}

/** Leaves a reason out of a sentence when it stands above. */
export const withoutTold = (text: string, told: string[]): string => told.reduce((rest, why) => rest.replace(` The reason: ${why}.`, ""), text);
