/**
 * "Places that matter to you": the websites a visitor wants looked at. The page and
 * the server both run this file, so it uses nothing that only one of them has.
 */

export const MOST_PLACES = 5;

/** Single websites to add with one click. */
export const EXAMPLE_PLACES = ["github.com", "wikipedia.org", "producthunt.com"];
/** Starting points. Each is a plain list that the visitor can edit. */
export const READY_SETS: Record<string, string[]> = {
  Makers: ["etsy.com"],
  Apps: ["apps.apple.com", "play.google.com"],
  Developers: ["npmjs.com", "pypi.org"],
  Launches: ["producthunt.com"],
};

export class PlacesError extends Error {}

const EXAMPLE = "Write only the site, such as etsy.com.";
const HOST = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/;
/** Endings that only mean something inside a private network. */
const PRIVATE = /(^|\.)(localhost|local|internal|lan|home|arpa)$/;

function parsePlace(typed: string): string {
  const refuse = (why: string): never => {
    throw new PlacesError(`"${typed.slice(0, 60)}" ${why} ${EXAMPLE}`);
  };
  // A login may hold a password, so this message does not repeat what was typed.
  if (typed.includes("@")) throw new PlacesError(`One of the places has a login in it. ${EXAMPLE}`);
  if (typed.includes("://")) refuse("is a full address.");
  if (/[/\\?#]/.test(typed)) refuse("has a path after the site.");
  if (/^\[|:.*:/.test(typed)) refuse("is an IP number.");
  if (typed.includes(":")) refuse("has a port number.");
  if (PRIVATE.test(typed.toLowerCase())) refuse("is not a public website.");
  // The URL rules turn every way of writing an IP number into the plain one,
  // and letters such as ü into the form used in links.
  const host = URL.parse(`http://${typed}`)?.hostname ?? "";
  if (/^[\d.]+$/.test(host)) refuse("is an IP number.");
  if (!typed.includes(".")) refuse("has no dot.");
  if (host.length > 253 || !HOST.test(host)) refuse("is not a website name.");
  return host.replace(/^www\.(?=.*\.)/, "");
}

/** Reads "etsy.com, pypi.org". Throws a PlacesError that can be shown as it is. */
export function parsePlaces(input: string): string[] {
  const typed = input.split(/[\s,;]+/).filter(Boolean);
  const places = [...new Set(typed.map(parsePlace))];
  if (places.length > MOST_PLACES) throw new PlacesError(`Choose up to ${MOST_PLACES} places. You gave ${places.length}.`);
  return places;
}

/** The site itself or a part of it: shop.etsy.com is etsy.com, notetsy.com is not. */
export function isOnPlace(host: string, place: string): boolean {
  return host === place || host.endsWith(`.${place}`);
}
