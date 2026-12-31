/** A reason is told once on the page. Used by the page itself. */

/** What a visitor reads when the router is down, or when several services behind it hang: from here the two look the same. The status stands in the record and in our log. */
export const ROUTER_DOWN = "Produck, the service we search through, or some of the services behind it did not answer just now";

export interface Untold { what: string; why: string; /** What was tried after it. */ then?: string | undefined }

/** "of the code projects, only the first 10 were read" says itself what is missing. */
export const NAMES_ITSELF = /^of the /i;
/** One line per reason, with everything that is missing for it. */
export function gapLines(gaps: Untold[]): string[] {
  const groups = new Map<string, Untold[]>();
  // What was tried after a failure belongs to that one failure.
  for (const gap of gaps) {
    const key = `${gap.why}\n${gap.then ?? ""}`;
    groups.set(key, [...(groups.get(key) ?? []), gap]);
  }
  return [...groups.values()].map((same) => {
    const [{ why, then }] = same as [Untold];
    if (NAMES_ITSELF.test(why)) return `${why[0]!.toUpperCase()}${why.slice(1)}.${then ? ` ${then}.` : ""}`;
    const what = same.map((g) => g.what).join(", ").replace(/, ([^,]*)$/, " and $1");
    return `${what}: ${why}.${then ? ` ${then}.` : ""}`;
  });
}

/** The reason without what follows from it: "today's lookups are used up, so nothing was asked" up to the comma. */
const shortly = (why: string) => why.split(/, so |; /)[0]!;
/** Where each reason stands in a text, in order. One that is only a part of a longer one there is not meant. */
function reasonsIn(text: string, whys: string[]): { why: string; at: number }[] {
  const all = whys.flatMap((why) => {
    const at = text.indexOf(why);
    return at < 0 ? [] : [{ why, at }];
  });
  const within = (a: { why: string; at: number }, b: { why: string; at: number }) => a.why !== b.why && b.at <= a.at && a.at + a.why.length <= b.at + b.why.length;
  return all.filter((a) => !all.some((b) => within(a, b))).sort((a, b) => a.at - b.at);
}

/**
 * The texts of the page from top to bottom: the first that gives a reason keeps it. Later ones point there while no other
 * reason stands between. When one does, "above" would mean the wrong one, so the reason is written again, and shortly.
 * `folded` is what a visitor sees only after opening it, so it is never the first place.
 */
export function onceEach(texts: { text: string; folded: boolean }[], whys: string[]): string[] {
  const told = new Set<string>();
  const all = [...new Set(whys)].filter((why) => why !== "");
  let last = "";
  return texts.map(({ text, folded }) => {
    let now = text;
    for (const { why } of reasonsIn(text, all)) {
      if (!told.has(why)) {
        if (!folded) told.add(why);
      } else if (last !== why) now = now.replaceAll(why, shortly(why));
      else if (now.trim() === why) now = "The same reason as above.";
      else {
        now = now.replaceAll(`The reason: ${why}.`, "The same reason as above.").replaceAll(`Reason: ${why}.`, "The same reason as above.")
          .replaceAll(`because ${why}`, "for the reason above").replaceAll(`(${why})`, "(for the reason above)").replaceAll(`: ${why}.`, ", for the reason above.");
      }
      last = why;
    }
    return now;
  });
}
