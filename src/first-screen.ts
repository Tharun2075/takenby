/**
 * The first screen, written into the page before it is sent: the form filled with the name and the kind of a saved result,
 * and that result beside it. So all of it stands there from the first moment, and nothing moves when the script starts.
 * Every word about a result is read from its record.
 */
import type { SitesResult } from "./facts.ts";
import { oneKind } from "./kind.ts";
import { addressParts, comparedLine, failedSaid, leftSaid, notCheckedLine, routerSaid, siteSaid, triedSaid } from "./page-lines.ts";
import type { SavedRecords, ShownComparison } from "./server.ts";

/** "start" is the first screen, "asked" a link with a name in it, whose check starts at once, and "run" the page of a saved run. */
export type Screen = "start" | "asked" | "run";

const safe = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const link = (text: string, url: string) => (/^(?:https?:\/\/|\/)/.test(url) ? `<a href="${safe(url)}"${url.startsWith("/") ? "" : ' target="_blank" rel="noopener noreferrer"'}>${safe(text)}</a>` : safe(text));
/** An address in a large heading stays whole, or breaks only between its parts. */
const heading = (text: string) => addressParts(text).map((piece) => (typeof piece === "string" ? safe(piece) : `<span class="address">${piece.map((part) => `<span class="part">${safe(part)}</span>`).join("<wbr>")}</span>`)).join("");
export const dated = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const sample = (path: string, text: string, iso: string) => `<li><a class="sample" href="${safe(path)}"><span>${safe(text)}</span> <span class="quiet">Saved, ${dated(iso)}</span></a></li>`;

/** Fills the places of `html` that are marked with a comment or an id. A place that is not there is a fault of ours, so it is told at the start. */
export function firstScreen(html: string, screen: Screen, { kinds, router, run, caused, comparison }: SavedRecords, shown: ShownComparison): string {
  const first = kinds.find((k) => k.by);
  const parts: [string, string][] = [];
  const put = (from: string, to: string) => parts.push([from, to]);
  const hide = (...ids: string[]) => ids.forEach((id) => put(`id="${id}"`, `id="${id}" hidden`));
  if (first?.by) {
    const [lead, rest] = first.failed ? failedSaid(first.failed) : [];
    put("<!-- hero -->", [
      `<p id="hero-label" class="hero-label"><strong>Saved result, not live</strong>, ${dated(first.recordedAt)}</p>`,
      `<p id="hero-asked">“${safe(first.name)}” for ${safe(oneKind(first.kind))}: <span class="word is-strong">${safe(first.shown)}.</span></p>`,
      `<p id="hero-found" class="verdict">${heading(first.by.text)}</p>`,
      `<p id="hero-how">${safe(triedSaid(first.kind, first.by.words))}</p>`,
      `<ul id="hero-sites">${first.found.map((s) => `<li>${s.url ? link(s.site, s.url) : safe(s.site)}: ${safe(siteSaid(s))}</li>`).join("")}</ul>`,
      ...(first.notSearched > 0 ? [`<p id="hero-left" class="quiet">${safe(leftSaid(first.notSearched))}</p>`] : []),
      ...(lead ? [`<p id="hero-failed"><strong>${safe(lead)}</strong> ${safe(rest!)}</p>`] : []),
      `<p id="hero-other">${link("See this run in full", first.path)}</p>`,
    ].join("\n    "));
    if (screen === "start") {
      put('id="name"', `id="name" value="${safe(first.name)}"`);
      put('id="kind"', `id="kind" value="${safe(first.kind)}"`);
      put('id="form"', `id="form" data-saved="${safe(first.path)}"`);
    }
  }
  put("<!-- samples -->", [
    ...kinds.filter((k) => k !== first).map((k) => sample(k.path, `${k.name} as ${oneKind(k.kind)}: other websites come up`, k.recordedAt)),
    sample("/saved-run", `${run.name}${router?.first ? `: a service ${router.first.how === "refused" ? "refused us" : router.first.how}, another one answered` : ""}`, run.recordedAt),
    sample("/caused-failure", `${caused.name}: we made a service fail on purpose`, caused.recordedAt),
    sample("/#compared", `${comparison.names.length} names compared side by side`, comparison.recordedAt),
  ].join("\n      "));
  put("<!-- router -->", router ? `<p id="router-line" class="quiet">${safe(routerSaid(router))}</p>` : "");
  put("<!-- compared -->", safe(comparedLine(shown.shortlist, true, undefined as SitesResult | undefined)));
  put("<!-- not checked -->", safe(notCheckedLine(shown.shortlist.notChecked)));
  if (screen === "asked") hide("hero", "samples", "compared", "not-fold");
  if (screen === "run") hide("hero", "below", "form", "compared", "not-fold");
  return parts.reduce((page, [from, to]) => {
    if (page.split(from).length !== 2) throw new Error(`the page has no single place for ${from}`);
    return page.replace(from, () => to);
  }, html);
}
