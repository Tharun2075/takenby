/**
 * What a result says first, and in plain words: what the six checks came to, who answered, who stepped in for whom, and what can be
 * done next. All of it is read from the record of the run. The page and the server both run this file.
 */
import type { CallRow, CheckId, Part, PlaceResult, RanRow, Sources, VariantsFollowUp } from "./facts.ts";
import { oneKind } from "./kind.ts";
import { BASIC, count, failuresIn, LEI_PAGE } from "./page-lines.ts";
import type { Cell } from "./verdict.ts";

const spoken = (all: string[]): string => all.join(", ").replace(/, ([^,]*)$/, " and $1");

/** Behind the line of the six checks: how many of them found somebody. That a domain cannot be registered names nobody. "No holder" only when every tile says so. */
export function outcomeSaid(line: string, cells: Record<CheckId, Pick<Cell, "state" | "word">>): string {
  const { domains, ...others } = cells;
  const all = Object.values(others);
  const n = all.filter(({ state }) => state === "strong" || state === "clash").length;
  if (n > 0) return `${line}, ${/none failed$/.test(line) ? n : count(n, "check")} found ${n === 1 ? "a holder" : "holders"}`;
  return domains.state === "free" && all.every(({ word }) => word === "No holder found") ? `${line}, no holder found` : line;
}

const isAnswer = (r: RanRow): r is CallRow => r.step === "call" && (r.outcome === "ok" || r.outcome === "not_found");
/** Every service that answered a call of this run, once. A saved answer, and one that another check had asked for, is none. */
export const answeredIn = (ran: RanRow[]): string[] => [...new Set(ran.filter(isAnswer).filter((r) => r.source === "live" && r.service !== "").map((r) => r.service))];
/** The one line above the tiles. */
export function answeredSaid(ran: RanRow[]): string {
  const names = answeredIn(ran);
  const hasSaved = ran.some((r) => isAnswer(r) && r.source === "saved");
  if (names.length === 0) return hasSaved ? "No service answered just now. What stands here was saved earlier." : "";
  const offered = new Set(ran.flatMap((r) => (r.step === "search" ? r.servicesFound : [])));
  const ours = names.filter((name) => !offered.has(name));
  const they = names.length === 1 ? "it" : "them";
  return [`${names.length} ${names.length === 1 ? "service" : "different services"} answered in this check: ${spoken(names)}.`,
    ours.length === names.length ? `Produck's search did not offer ${they}, so we took ${they} from our own code.`
      : `Produck's search offered and ranked ${they}${ours.length > 0 ? `, except for ${spoken(ours)}, which we took from our own code` : ""}.`,
    ...(hasSaved ? ["Other answers were saved earlier."] : [])].join(" ");
}

const READ_FOR = [["legal", "the company register", "the UK company register"], ["domains", "the domains", "the .com registry"]] as const;
/**
 * The services that read the second sources of the company register and of the domains in this run, picked by the router's search. One
 * that did not answer, was read in an earlier check, or was taken from our own code is not in it. Empty when none is left.
 */
export function secondSaid(sources: Sources | undefined): string {
  const read = READ_FOR.flatMap(([id, check, what]) => {
    const second = sources?.[id][1];
    return second?.state === "answered" && !second.saved && !second.ours ? [{ check, what, by: `${second.service}${second.insteadOf ? `, in place of ${second.insteadOf},` : ""}` }] : [];
  });
  if (read.length === 0) return "";
  return `In this run ${read.length === 2 ? `${spoken(read.map((r) => r.check))} each` : read[0]!.check} had a second source, read by a service that Produck's search picked: ${[...Map.groupBy(read, (r) => r.by)].map(([by, of]) => `${by} for ${spoken(of.map((r) => r.what))}`).join(read.some((r) => r.by.includes(",")) ? "; " : ", ")}.`;
}
/** While they are still to come. */
export const SECOND_NEXT = "Second sources are still being read.";

const ENDED = { "timed out": "did not answer in time", refused: "refused us", "not run": "could not be asked", "gave no usable answer": "gave no usable answer", failed: "did not answer" } as const;
/** The second sources of two of the six checks. */
const SECOND: Partial<Record<Part, string>> = { register: "UK Companies House", registry: "the .com registry", lei: LEI_PAGE };
/** "tavily did not answer, so exa stepped in." Only for the six checks and their second sources, and empty when nobody had to. */
export function steppedSaid(ran: RanRow[]): string {
  const ours = [...BASIC, ...Object.keys(SECOND) as Part[]];
  const of = (part: Part) => (SECOND[part] ? ` for ${SECOND[part]}` : "");
  const failed = failuresIn([ran], ours).filter((f) => f.then !== null && f.then !== "again" && !f.search)
    .map(({ service, how, caused, then, part }) => `${caused ? `We made ${service} fail on purpose` : `${service} ${ENDED[how]}`}, so ${then} stepped in${of(part)}.`);
  const waited = ran.flatMap((r) => (isAnswer(r) && r.leftAlone && ours.includes(r.part) ? [`${r.leftAlone.service} had asked us to wait, so ${r.service} stepped in${of(r.part)}.`] : []));
  return [...new Set([...failed, ...waited])].join(" ");
}

/** Above a page on a website that does not count: what we did with it. */
export function pageFoundWord({ readBack }: Pick<Extract<PlaceResult, { state: "answered" }>, "readBack">): string {
  if (!readBack || readBack.state === "spared" || (readBack.state === "failed" && readBack.notRun)) return "Page found, not opened";
  return readBack.state === "answered" && readBack.works ? "Page found, look yourself" : "Page found, not confirmed";
}

/** "Name is already a board game: 2021 board game" tells it twice. The description stands there only when it tells more than the kind and the year. `asItWas` is for a saved page. */
export function alreadySaid(title: string, says: string, description: string, asItWas = false): string {
  const [, year, rest = ""] = /^(?:((?:1[5-9]|20)\d\d) )?(.+)$/.exec(description) ?? [];
  if (asItWas || oneKind(rest).toLowerCase() !== says.toLowerCase()) return `${title} is already ${says}: ${description}`;
  return `${title} is already ${says}${year ? `, from ${year}` : ""}`;
}

const MOST_LONGER = 3;
/** The longer .com names that were looked up in this check and can be registered. Nobody has looked at who uses them. */
export function longerSaid(variants: VariantsFollowUp | null): string {
  const names = variants?.state === "answered" ? variants.free.filter((d) => d.state === "free").slice(0, MOST_LONGER).map((d) => d.domain) : [];
  return names.length === 0 ? "" : ` ${spoken(names)} can be registered, but we did not check whether somebody uses ${names.length === 1 ? "that name" : "those names"}.`;
}
