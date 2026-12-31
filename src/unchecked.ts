/** When nothing at all was looked at for a name, nothing is said about the name, not even that no page was found. */
import { type Answer, CHECK_IDS } from "./facts.ts";
import { SPOKEN } from "./page-lines.ts";
import { ROUTER_DOWN } from "./reliability.ts";

export interface Unchecked { /** That it could not be checked, and that this says nothing about the name. */ line: string; /** Why, each reason once. */ reason: string }
interface Why { what: string; why: string }

/** Why this copy checks nothing, for a visitor. What we have to do about it is in NO_KEY (server.ts), for the log and /healthz. */
export const NO_ACCESS = "this server has no key for the router";
const ALL = "Every check goes through Produck’s router.";

const spoken = (all: string[]) => (all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`);

/** What was asked for a name and why it got no answer. Null as soon as one thing about the name was answered. */
export function unansweredWhys({ checks, places = [], sites, followUps }: Answer): Why[] | null {
  const { again = {}, meanings, repo, variants, sameKind } = followUps;
  const asked = [...Object.values(checks), ...places, meanings, repo, variants, sameKind, ...Object.values(again)];
  if (asked.some((r) => r?.state === "answered")) return null;
  return [
    ...CHECK_IDS.map((id) => ({ what: SPOKEN[id], result: checks[id] })),
    ...places.map((result) => ({ what: result.place, result })),
    ...(sites ? [{ what: `websites for “${sites.kind}”`, result: sites }] : []),
  ].flatMap(({ what, result }) => (result.state === "failed" ? [{ what, why: result.why }] : []));
}

/** The router itself is the reason. Then nothing behind it matters: another check may have stopped at a limit of ours that these same refusals had filled. */
const OF_ROUTER = /^(?:the router refused access|our credits at the router are used up|this server has no key for the router)/;
const LATE = /^(?:no answer within|no connection to the router in time|there was no time left for it)/;
const OWN_LIMIT = /limited lookup/;
function routerWhys(whys: string[]): string[] {
  const refused = whys.filter((why) => OF_ROUTER.test(why));
  if (refused.length > 0) return [...new Set(refused)];
  // Nothing came in time, so it is the router that did not answer, and not one service.
  return whys.some((why) => why === ROUTER_DOWN || LATE.test(why)) && whys.every((why) => why === ROUTER_DOWN || LATE.test(why) || OWN_LIMIT.test(why)) ? [ROUTER_DOWN] : [];
}

/** Each reason once, with what it stands behind when it is not the same for all. */
function reasonOf(whys: Why[]): string {
  const ofRouter = routerWhys(whys.map(({ why }) => why));
  // It says itself who did not answer.
  if (ofRouter[0] === ROUTER_DOWN) return `The reason: ${ROUTER_DOWN}.`;
  if (ofRouter.length > 0) return `The reason: ${ofRouter.join("; ")}. ${ALL}`;
  const groups = [...Map.groupBy(whys, ({ why }) => why)];
  if (groups.length === 1) return `The reason: ${groups[0]![0]}.`;
  return groups.map(([why, of]) => `For ${spoken([...new Set(of.map(({ what }) => what))])}: ${why}.`).join(" ");
}

export const uncheckedSaid = (names: string[], whys: Why[]): Unchecked =>
  ({ line: `${spoken(names)} could not be checked now. This says nothing about the ${names.length > 1 ? "names" : "name"}.`, reason: reasonOf(whys) });
/** Whether the router itself did not answer, for any of it. */
export const isSilent = ({ reason }: Unchecked): boolean => reason.includes(ROUTER_DOWN);
export const withoutKey = (names: string[]): Unchecked => uncheckedSaid(names, [{ what: "", why: NO_ACCESS }]);
