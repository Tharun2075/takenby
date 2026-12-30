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

/**
 * The texts of the page from top to bottom: the first that gives a reason keeps it, and later ones point there.
 * `folded` is what a visitor sees only after opening it, so it is never the first place.
 */
export function onceEach(texts: { text: string; folded: boolean }[], whys: string[]): string[] {
  const told = new Set<string>();
  return texts.map(({ text, folded }) => {
    let now = text;
    for (const why of [...new Set(whys)].filter((w) => w !== "" && text.includes(w))) {
      if (told.has(why)) {
        now = now.trim() === why ? "The reason stands above."
          : now.replaceAll(`The reason: ${why}.`, "The reason stands above.").replaceAll(`Reason: ${why}.`, "The reason stands above.")
            .replaceAll(`because ${why}`, "for the reason above").replaceAll(`(${why})`, "(for the reason above)");
      } else if (!folded) told.add(why);
    }
    return now;
  });
}
