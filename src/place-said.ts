/** One sentence for each website the visitor chose: what the router's search offered, and what was taken. */
import type { CallRow, RanRow } from "./facts.ts";

export const inWords = (all: string[], last = "and"): string => all.join(", ").replace(/, ([^,]*)$/, ` ${last} $1`);

/** Read from the record of this run, so it says only what happened in it. */
export function howFound(place: string, ran: RanRow[]): string {
  const rows = ran.filter((r) => r.part === "places" && r.place === place);
  const search = rows.find((r) => r.step === "search");
  const calls = rows.filter((r): r is CallRow => r.step === "call");
  const [first] = calls;
  if (first?.source === "saved") return `A saved answer from ${first.service}, at most a day old. Nothing was searched or called now.`;
  if (search?.step !== "search") return "The same question was already being asked, so its answer is used here.";
  const said: string[] = [];
  const open = search.picked.filter((p) => !p.pinned);
  const own = open.find((p) => p.own)?.service;
  if (search.pinnedBecause) said.push(`Produck's search gave no usable service for this site, so the one written in our code was called: ${search.picked[0]?.service ?? "none"}.`);
  else {
    const none = open.length === 1 ? "It is not" : open.length === 2 ? "Neither is" : "None is";
    said.push(`Produck's search offered ${search.servicesFound.length} services for this site, and ${open.length} ${open.length === 1 ? "is" : "are"} open to us: ${inWords(open.map((p) => p.service))}.`);
    const alone = calls.length < 2 && first?.outcome === "ok";
    if (first?.leftAlone) said.push(`${first.leftAlone.service} had asked us to wait, so ${first.service} was called in its place.`);
    else if (first) said.push(first.service === own ? `${own} is the site's own, so it was called.`
      : `${none} the site's own, so ${alone ? `${first.service} searched the web for this site only` : `${first.service} was called`}.`);
  }
  const failed = calls.filter((c) => c.outcome !== "ok");
  const answered = calls.find((c) => c.outcome === "ok");
  const [one, ...more] = failed;
  if (one) {
    const next = answered && (answered.service === own ? `${own}, the site's own, was asked` : `${answered.service} searched the web for this site only`);
    said.push(`It failed (${one.note})${more.map((f) => `, and so did ${f.service} (${f.note})`).join("")}${next ? `, so ${next}` : ""}.`);
  }
  return said.join(" ");
}
