import type {
  AskedAgain, Asking, CallRow, CheckId, CheckResult, CloseName, ComPage, DomainFact, FactsOf, Link, KindAsked, MeaningsFollowUp, Outage, Part, PlaceResult, RanRow, RegistryAsked, RepoFollowUp, SameKindFollowUp, SearchRow, SitesResult, UkAsked, VariantsFollowUp, Sources,
} from "../src/facts.ts";
import { finishOnce, joined, joinedList, type MayFinish } from "../src/finish.ts";
import { articleSaid, comparedSaid, isTitledWithKind, KindError, oneKind, parseKind, sitesSaid } from "../src/kind.ts";
import { NameError, parseNames, projectName } from "../src/names.ts";
import { AGAIN_NOW, againFrom, besideChecks, foundLater, type Late, hostOf, starsSaid, MEANING, type Piece, onePerSite, searchedOn, SILENT_MS, silentSaid, SITES_FOR_IT, containSaid, ASKING_AGAIN, outageOfNames, outageParts, outageSaid, tooEarly, KINDS_TO_PRESS, knownSaid, LAST_RESORT, STEP_STOPPED, stepSaid, withoutStays, comNext, comStopped, changedSaid, foundTooSaid, kindHow, kindNext, kindStopped, LEI_AGAIN, LEI_PAGE, leiChangedSaid, leiNext, leiUnread, NO_FIRM, leiSaid, leiStopped, answeredLate, registryChangedSaid, registryNext, registryStopped, sourcesSaid, ukChangedSaid, ukNext, ukSameReason, ukStopped, TITLES, addressParts, anewSaid, basicLine, byWeight, chosenLine, comparedLine, newQuestion, savedFrom, savedSaid, whySwitched, INDEX_ONLY, noCompany, noPage, noProject, notCheckedLine, offeredSaid, passedBefore, passedSaid, sayKind, searchedSaid, servicesSaid, sideLine, UNSURE, webRead, type Weights, seekingSaid, quoted, CLOSE_NEXT, CLOSE_STOPPED } from "../src/page-lines.ts";
import { answeredSaid, outcomeSaid, pageFoundWord, SECOND_NEXT, secondSaid, steppedSaid } from "../src/page-first.ts";
import { parsePlaces, PlacesError } from "../src/places.ts";
import { chosenSaid, noRouteSaid } from "../src/place-said.ts";
import type { Attempt } from "../src/reliability.ts";
import type { CostLine, FullAnswer, FullShortlist, SavedRecords, SavedRun, ShortlistLine, ShownComparison, StepResult, StreamLine } from "../src/server.ts";
import type { Cost } from "../src/shortlist.ts";
import { onceEach, ROUTER_DOWN } from "../src/told.ts";
import { isApp } from "../src/app-stores.ts";
import { untitled } from "../src/sites.ts";
import type { Unchecked } from "../src/unchecked.ts";
import type { Cell, Reason, Verdict } from "../src/verdict.ts";

/** A state is always a word; its colour only repeats the word. */
type State = "strong" | "weak" | "free" | "unknown" | "plain";
const COLOURS: Record<Cell["state"], State> = { strong: "strong", clash: "weak", note: "plain", free: "free", none: "plain", unknown: "unknown" };
/** The words come with the verdict, so the page and the JSON answer say the same. */
const cellWord = (c: Cell): [string, State] => [c.word, COLOURS[c.state]];
const UNKNOWN: [string, State] = ["Could not check", "unknown"];
const RESTING: [string, State] = ["Resting, not checked", "unknown"];
/** "No exact match found" stays without a colour: it does not say that a name is free to use. */
const VERDICTS: Record<string, State> = { Avoid: "strong", Crowded: "weak", "A few exact uses": "plain", "No exact match found": "plain" };
const MOST_SHOWN = 5;

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const form = get<HTMLFormElement>("form");
const input = get<HTMLInputElement>("name");
const kindInput = get<HTMLInputElement>("kind");
const placesInput = get<HTMLTextAreaElement>("places");
// It wraps, so that no website is cut off at the edge. Enter still starts the check, as in the other fields.
placesInput.onkeydown = (event) => {
  if (event.key !== "Enter" || event.isComposing) return;
  event.preventDefault();
  get<HTMLFormElement>("form").requestSubmit();
};
/** What the visitor asks for beside the names. Sites chosen by hand win over the words. */
interface Wish { places: string[]; kind: string }
const button = get<HTMLButtonElement>("go");
const tiles = get("tiles");
const placeTiles = get("place-tiles");

/** Builds an element. Text from services only ever goes in as text. */
function el(tag: string, attributes: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElement {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}
function link(text: string, url: string): Node {
  if (!/^https?:\/\//.test(url)) return document.createTextNode(text);
  return el("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, text);
}
/** An address in a large heading: whole when it can be, and otherwise broken only between its parts. */
const withAddresses = (text: string): Node[] => addressParts(text).map((piece) => (typeof piece === "string" ? document.createTextNode(piece)
  : el("span", { class: "address" }, ...piece.flatMap((part, i) => [...(i > 0 ? [el("wbr")] : []), el("span", { class: "part" }, part)]))));
const LEAST_PX = 14;
/** So much smaller a heading may get to keep an address in one piece. */
const LITTLE = 0.8;
/**
 * Makes a heading smaller when an address does not fit into the column. When a little is not enough, the address may break
 * between its parts, and the heading gets as small as its longest part asks for. Below the least size it may break anywhere.
 */
function fit(heading: HTMLElement): void {
  heading.style.fontSize = "";
  heading.classList.remove("too-long");
  const addresses = [...heading.querySelectorAll(".address")];
  addresses.forEach((address) => address.classList.remove("open"));
  const room = heading.clientWidth;
  const widthOf = (node: Element) => node.getBoundingClientRect().width;
  const widest = Math.max(0, ...addresses.map(widthOf));
  if (room === 0 || widest <= room) return;
  const usual = parseFloat(getComputedStyle(heading).fontSize);
  // A little less, for the full stop behind it.
  const sizeFor = (width: number) => (width <= room ? usual : usual * (room / width) * 0.96);
  let size = sizeFor(widest);
  if (size < usual * LITTLE) {
    size = sizeFor(Math.max(...[...heading.querySelectorAll(".part")].map(widthOf)));
    addresses.forEach((address) => address.classList.toggle("open", widthOf(address) > room));
  }
  heading.style.fontSize = `${Math.max(LEAST_PX, size)}px`;
  heading.classList.toggle("too-long", size < LEAST_PX);
}
function setHeading(id: string, ...nodes: Node[]): void {
  get(id).replaceChildren(...nodes);
  fit(get(id));
}
const widths = new Map<Element, number>();
const onWidth = new ResizeObserver((all) => all.forEach(({ target, contentRect: { width } }) => {
  // Only a new width counts: fitting changes the height itself.
  if (widths.get(target) === width) return;
  widths.set(target, width);
  fit(target as HTMLElement);
}));
document.querySelectorAll(".verdict").forEach((heading) => onWidth.observe(heading));
void document.fonts.ready.then(() => document.querySelectorAll<HTMLElement>(".verdict").forEach(fit));
const item = (...children: (Node | string)[]) => el("li", {}, ...children);
const word = (text: string, state: State) => el("span", { class: `word is-${state}` }, text);
const quiet = (text: string) => el("p", { class: "quiet" }, text);
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const moment = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });
const timeOf = ({ cached, savedAt, ms }: { cached: boolean; savedAt?: string; ms: number }) => (!cached ? seconds(ms) : savedAt ? `saved ${moment(savedAt)}` : "saved answer");

function list<T>(all: T[], row: (one: T) => Node): Node[] {
  if (all.length === 0) return [];
  const nodes: Node[] = [el("ul", {}, ...all.slice(0, MOST_SHOWN).map(row))];
  if (all.length > MOST_SHOWN) nodes.push(quiet(`and ${all.length - MOST_SHOWN} more`));
  return nodes;
}

function price(d: DomainFact): string {
  const years = d.years === 1 ? "a year" : `for ${d.years} years`;
  const renewal = d.renewal !== d.price ? `, then $${d.renewal?.toFixed(2)}` : "";
  return `, $${d.price?.toFixed(2)} ${years}${renewal}${d.premium ? ", premium" : ""}`;
}
/** `offered`: a page offers the domain, or may mean it, or says that it is parked. Then it is not told as free, whatever the registrar says. */
type DomainShown = DomainFact & { offered?: string | undefined };
const domainRow = (d: DomainShown, taken: string[] = []) => item(link(d.domain, d.url), ": ", ...(
  d.offered && d.state !== "held" ? [word(d.offered, "weak"), taken.includes(d.domain) ? ", has a website" : ""]
  : d.state === "unsure" ? [word(UNSURE, "weak")]
  : d.state === "free" ? [word("can be registered", "free"), price(d)]
  : d.state === "held" ? [word("cannot be registered", "weak"), taken.includes(d.domain) ? ", has a website" : ""]
  : [word("could not check", "unknown"), taken.includes(d.domain) ? ", has a website" : ""]));
/** `taken`: a website is known there. That is known only when the other checks have answered. */
const domainNodes = (domains: DomainShown[], taken: string[] = [], heldFirst = false): Node[] => [
  el("ul", {}, ...domains.filter((d) => !d.domain.endsWith(".in")).sort((a, b) => (heldFirst ? Number(b.state === "held") - Number(a.state === "held") : 0)).map((d) => domainRow(d, taken)), item(".in: ", word("not checked", "unknown"))),
  ...(domains.some((d) => d.state === "held" && !d.offered && !taken.includes(d.domain)) ? [quiet("\"Cannot be registered\" is the registrar's answer. It can also mean that the registrar could not confirm the domain just then.")] : []),
];
const countries = new Intl.DisplayNames("en", { type: "region", fallback: "code" });
const country = (code: string) => (/^[A-Z]{2}$/.test(code) ? (countries.of(code) ?? code) : code);
const nearNames = (n: number) => (n > 0 ? [quiet(n === 1 ? "1 result without exactly this name was left out." : `${n} results without exactly this name were left out.`)] : []);
/** The website, and the title of its page as a title: it is what the page calls itself, and no finding of ours. */
const titled = (l: Link): (Node | string)[] => [link(hostOf(l.url), l.url), [untitled(new URL(l.url)), hostOf(l.url)].includes(l.title) ? "" : `, a page titled “${l.title}”`];

/** What is being named in the check on the page, and the name when it is only one. */
let kindNow = "";
let nameNow = "";
/** The kind by which websites are looked for: what the visitor names, or what a source calls a holder. */
let kindOfSites = "";
const UNWEIGHED: Weights = { first: [], last: [] };
/** What each tile shows when its check was answered. The weights are there when all is judged. */
const BODIES: { [Id in CheckId]: (facts: FactsOf[Id], weights: Weights) => Node[] } = {
  domains: ({ domains, spelled }) => [...(spelled ? [quiet(spelled)] : []), el("div", { class: "domain-list" }, ...domainNodes(domains))],
  legal: ({ entities, total, read, unread }, weights) => (unread !== undefined ? [el("p", {}, leiUnread(unread))] : [
    ...(entities.length ? list(byWeight(entities, (e) => e.url, weights), (e) => item(link(e.name, e.url), e.country && `, ${country(e.country)}`, e.active ? "" : ", no longer active")) : [el("p", {}, NO_FIRM)]),
    ...(total > entities.length ? [quiet(containSaid(total, read))] : []),
  ]),
  encyclopedia: ({ entry, meanings }) => meanings && !entry ? [el("p", {}, "A search of the encyclopedia found no entry under the bare name, and these with an addition.")]
    : entry
    ? [el("p", { class: "article", "data-url": entry.url }, entry.near ? "Similar spelling, not this name: " : entry.kind === "word" || entry.kind === "common" ? "As a word: " : "", link(entry.title, entry.url), entry.kind === "common" ? entry.description && `: ${entry.description}` : articleSaid(entry.description, kindNow)), ...(entry.kind === "common" ? [quiet("A common word with several meanings.")] : [])]
    : [el("p", {}, "No entry with this title.")],
  companies: (facts, weights) => [
    ...(facts.companies.length ? list(byWeight(facts.companies, (c) => c.url, weights), (c) => (c.url ? item(`${c.name}, `, link(c.domain, c.url)) : item(`${c.name}, we picked out no website of its own`))) : [el("p", {}, noCompany(facts))]), ...nearNames(facts.nearNames),
    ...(facts.similar?.length ? [quiet(`Similar spelling, not this name: ${facts.similar.join(", ")}`)] : []),
  ],
  code: (facts, weights) => [
    ...(facts.repos.length ? list(byWeight(facts.repos, (r) => r.url, weights), (r) => item(link(projectName(r.path), r.url), r.details?.about ? `: ${r.details.about}` : "")) : facts.account ? [el("p", {}, "Account ", link(facts.account.title, facts.account.url))] : [el("p", {}, noProject(facts))]),
    ...nearNames(facts.nearNames),
  ],
  web: (facts, weights) => [
    ...(facts.site ? [el("p", {}, "Website: ", ...titled(facts.site))] : []),
    ...(facts.mentions.length ? list(onePerSite([...(facts.site ? [facts.site] : []), ...byWeight(facts.mentions, (m) => m.url, weights)]).filter(({ page }) => page !== facts.site), ({ page, more }) => item(...titled(page), more > 0 ? `, and ${more} more ${more === 1 ? "page" : "pages"} there` : "")) : [el("p", { class: "no-page" }, noPage(facts))]), ...(webRead(facts) ? [quiet(webRead(facts))] : []), ...nearNames(facts.nearNames),
  ],
};

const linesOf = (id: CheckId, facts: unknown, weights = UNWEIGHED) => (BODIES[id] as (facts: unknown, weights: Weights) => Node[])(facts, weights);

function tile(id: CheckId): HTMLElement {
  return tiles.querySelector<HTMLElement>(`[data-check="${id}"]`)!;
}
const findPlace = (place: string) => placeTiles.querySelector<HTMLElement>(`[data-place="${CSS.escape(place)}"]`);
const placeTile = (place: string): HTMLElement => findPlace(place)!;
function newTile(title: string, attributes: Record<string, string>): HTMLElement {
  return el("article", { class: "tile", "data-state": "waiting", ...attributes },
    el("header", {}, el("h3", {}, title), el("span", { class: "time quiet" })),
    el("p", { class: "state" }, word("Waiting", "plain")),
    el("div", { class: "body" }),
    el("div", { class: "found" }, el("details", {}, el("summary", {}, "How it was found"), el("p", { class: "quiet chosen", hidden: "" }), el("ol", { class: "trail" }))));
}

type Looked = Extract<PlaceResult, { state: "answered" }>;
const counts = (p: Looked) => p.readBack?.state === "answered" && p.readBack.works;
const placeState = (p: Looked, name: string): [string, State] => (isTitledWithKind(p, name, kindOfSites) ? ["Look yourself", "plain"] : p.page && p.kind && p.titled ? (counts(p) && p.titled.exact ? ["Exact name found", "strong"] : [pageFoundWord(p), "plain"]) : !p.page ? ["No page found", "plain"] : counts(p) ? ["Exact name found", "weak"] : ["Page found", "plain"]);
/** Whether the page moves the verdict, and why. */
function placeWeight(place: Looked, name: string): string {
  const { exact, readBack, kind, titled } = place;
  if (isTitledWithKind(place, name, kindOfSites)) return `The title is ${name} with “${kindOfSites}” behind it. That may be the name of one, or plain words. Look at it yourself.`;
  if (kind && titled && readBack?.state === "answered" && readBack.works) {
    return titled.exact ? "The link works and the page's title is exactly this name, so it counts as a clear holder." : "The page's title is longer or unclear, so it does not move the verdict. Look yourself.";
  }
  if (!exact) return "This page mentions the name. We are not sure that it is about exactly this name, so it does not move the verdict. Look yourself.";
  if (!readBack) return "Pages on your places do not move the verdict on this server.";
  if (readBack.state === "spared") return `This page was not opened, because the one on ${readBack.by} is enough.`;
  if (readBack.state === "failed") return "This page was not confirmed, so it does not move the verdict.";
  return readBack.works ? "The link works and the page has exactly this name, so it counts in the verdict." : `It does not move the verdict, because ${readBack.why}.`;
}

function showPlace(result: PlaceResult, name: string): void {
  const node = placeTile(result.place);
  node.dataset.state = result.state;
  node.querySelector(".time")!.textContent = timeOf(result);
  const state = node.querySelector(".state")!;
  const body = node.querySelector(".body")!;
  if (result.state === "failed") {
    const again = el("button", { type: "button", class: "small" }, "Try again");
    // Good answers are saved, so this only asks again for what failed.
    again.addEventListener("click", () => form.requestSubmit());
    state.replaceChildren(word(...(result.resting ? RESTING : UNKNOWN)));
    body.replaceChildren(el("p", {}, `Reason: ${result.why}.`), quiet(result.how), ...(result.resting || result.down ? [] : [again]));
  } else {
    state.replaceChildren(word(...placeState(result, name)));
    body.replaceChildren(
      ...(result.page ? [el("p", {}, link("A page", result.page.url), ` titled “${result.page.title}”`), el("p", {}, placeWeight(result, name))] : []),
      quiet(result.how),
    );
  }
}

/** The answer that stands on the page, with what came after it. */
let answerNow: FullAnswer | null = null;
/** The list of the domains, and with the advice what a page says of them and the word above them. */
let domainsNow: DomainFact[] = [];
function showDomains(domains: DomainFact[], verdict?: Verdict): void {
  domainsNow = domains;
  tile("domains").querySelector(".domain-list")?.replaceChildren(...domainNodes(domains.map((d) => ({ ...d, offered: verdict?.offered?.[d.domain] ?? d.offered })), verdict?.taken, verdict?.cells.domains.state === "clash"));
  if (verdict) tile("domains").querySelector(".state")!.replaceChildren(word(...cellWord(verdict.cells.domains)));
}
/** The registrar gave no answer at all, but a website was seen at the .com. */
function showSiteSeen({ checks: { domains }, verdict }: FullAnswer): void {
  const said = verdict.cells.domains.text.split("; ")[0]!;
  tile("domains").querySelector(".site-seen")?.remove();
  if (domains.state === "failed" && / a website$/.test(said)) tile("domains").querySelector(".body")!.prepend(el("p", { class: "site-seen" }, `${said}.`));
}
/** After the page at the .com or the question about the kind: what the other parts say of "none found" must be true beside it. */
function showBeside(late: Late, verdict: Verdict): void {
  if (!answerNow) return;
  answerNow = { ...answerNow, followUps: { ...answerNow.followUps, ...late }, verdict };
  const { checks: { web, domains }, followUps, places = [], name } = answerNow;
  if (domains.state === "answered") showDomains(domainsNow, verdict);
  showSiteSeen(answerNow);
  if (web.state === "answered") {
    tile("web").querySelector(".state")!.replaceChildren(word(...cellWord(verdict.cells.web)));
    const none = tile("web").querySelector(".no-page");
    if (none) none.textContent = noPage(web.facts, besideChecks(followUps).apart !== "" || besideChecks(followUps).inDoubt !== undefined);
  }
  showOutcome(answerNow);
  const later = foundLater(placesNow, followUps);
  if (later.length === 0) return;
  if (places.length > 0) get("chosen-line").textContent = chosenLine(answerNow);
  if (sitesNow) get("sites-said").replaceChildren(...sitesSaid(sitesNow, name, placesNow, later, isToldByStep()).map((text) => el("p", {}, text)));
}

/** The closed line of the six checks, who answered, and who stepped in for whom. */
function showOutcome(answer: FullAnswer): void {
  get("basic-line").textContent = outcomeSaid(basicLine({ ...answer, ran: ranNow }), answer.verdict.cells);
  for (const [id, said] of [["answered", answeredSaid(ranNow)], ["stepped", steppedSaid(ranNow)]] as const) {
    get(id).textContent = said;
    get(id).hidden = said === "";
  }
}
const isTileAsked = () => document.getElementById(location.hash.slice(1))?.matches("#tiles > .tile") === true;
/** When all six have answered, the advice stands and the tiles are one press away. They stay open for somebody who is reading them already. */
function foldTiles({ verdict }: FullAnswer): void {
  const isRead = tiles.getBoundingClientRect().top < innerHeight / 5 || tiles.contains(document.activeElement) || tiles.querySelector("details[open]") !== null;
  if (verdict.missing.length === 0 && !verdict.unchecked && !isRead && !isTileAsked()) setFolds(false, "basic-fold");
}

/** What is known so far of the sites that were found, and of the name on them. */
let sitesNow: SitesResult | null = null;
let placesNow: PlaceResult[] = [];
interface KindSeen { kind: string; sites: string[] }

/** Other kinds this name was checked as in this browser tab. Kept in the tab only. */
function seenBefore(name: string, now: KindSeen | null): KindSeen[] {
  try {
    const all = JSON.parse(sessionStorage.getItem("kinds") ?? "{}") as Record<string, KindSeen[]>;
    const key = `name ${name.toLowerCase()}`;
    const others = (all[key] ?? []).filter((k) => k.kind.toLowerCase() !== now?.kind.toLowerCase());
    if (now) sessionStorage.setItem("kinds", JSON.stringify({ ...all, [key]: [...others, now] }));
    return others;
  } catch {
    return []; // a browser that keeps nothing
  }
}
/** The same name as several kinds, one list of sites under the other. */
function showKinds(all: KindSeen[]): void {
  const node = get("sites-before");
  node.hidden = all.length < 2;
  node.replaceChildren(el("p", {}, "The same name as another kind, and the sites that each led to:"),
    el("ul", {}, ...all.map((k) => item(el("strong", {}, k.kind), `: ${k.sites.join(", ") || "none"}`))));
}

const showLines = (title: string, lines: string[]): void => {
  get("sites").hidden = false;
  get("sites-title").textContent = title;
  get("sites-said").replaceChildren(...lines.map((text) => el("p", {}, text)));
};
const sitesTitle = (kind: string) => `Sites found for “${kind}”`;
/** `others` are the lists for the same name as another kind. */
function showSites(result: SitesResult, name: string, others: KindSeen[]): void {
  sitesNow = result;
  if (result.state === "failed") {
    if (result.resting) hintResting();
    return showLines(sitesTitle(result.kind), sitesSaid(result, name, []));
  }
  const sites = result.sites.map((s) => s.site);
  showKinds([...others, { kind: result.kind, sites }]);
  get("chosen-title").textContent = `The name on ${sites.length === 1 ? "that site" : "those sites"}`;
  newPlaces(sites);
  showRanSaid();
  // Nothing to show under a heading. What was asked stands in "What ran".
  if (sites.length === 0) get("sites").hidden = true;
  else showLines(sitesTitle(result.kind), sitesSaid(result, name, placesNow, [], isToldByStep()));
}

/** The step that the app began by itself has a line of its own, which names the talk sites. */
const isToldByStep = (): boolean => !get("step").hidden;

/** An empty tile for each website. The line of their fold says more when all have answered. */
function newPlaces(sites: string[]): void {
  get("chosen-fold").hidden = sites.length === 0;
  get("chosen-line").textContent = `The name on ${sites.length} ${sites.length === 1 ? "site" : "sites"}`;
  placeTiles.replaceChildren(...sites.map((site) => newTile(site, { "data-place": site })));
}
/** What is never checked, and in the closed line the same in short. */
function showNotChecked(texts: string[]): void {
  get("not-fold").hidden = false;
  get("not-line").textContent = notCheckedLine(texts);
  get("not-checked-list").replaceChildren(...texts.map((text) => item(text)));
}

const LIMITS = get("limits").textContent;
const hintResting = () => { get("limits").textContent = "Looking for new websites rests for now. Websites found for the same words in the last day are still used, and the other checks keep working."; };

/** The verdict was said before the last answer. */
let early = false;
function showEarly(reason: string): void {
  early = true;
  showVerdict("Avoid", `Avoid. ${reason}`, VERDICTS.Avoid!, "Still checking the rest.");
}
/** The line of a verdict, with its first words standing out. A missing check follows them in the same sentence. */
function lineNodes(shown: string, line: string, state: State): Node[] {
  const lead = line.startsWith(`${shown}.`) ? `${shown}.` : shown;
  return [word(lead, state), ...withAddresses(line.slice(lead.length))];
}
/** The result and its one reason stand large, and all else under them in normal size. */
function showVerdict(shown: string, line: string, state: State, ...rest: (Node | string)[]): void {
  get("verdict").className = "verdict";
  setHeading("verdict", ...lineNodes(shown, line, state));
  get("verdict-rest").replaceChildren(...rest);
}

function showCheck(result: CheckResult): void {
  const node = tile(result.id);
  const answered = result.state === "answered";
  if (result.id === "encyclopedia") everyday = answered && ["word", "common"].includes((result.facts as FactsOf["encyclopedia"]).entry?.kind ?? "");
  node.dataset.state = result.state;
  node.querySelector(".time")!.textContent = timeOf(result);
  node.querySelector(".body")!.replaceChildren(...(answered
    ? [el("div", { class: "lines" }, ...linesOf(result.id, result.facts))]
    : [el("p", {}, `Reason: ${result.why}.`)]));
  node.querySelector(".state")!.replaceChildren(word(...(answered ? ["Answered", "plain"] as [string, State] : result.resting ? RESTING : UNKNOWN)));
  const waiting = tiles.querySelectorAll('[data-state="waiting"]').length;
  // A verdict that is already known stays in place.
  if (waiting > 0 && !early) setHeading("verdict", document.createTextNode(`Checking, ${6 - waiting} of 6 done`));
}

/** Its text says only that it was one. */
const STILL_THERE = ". Its text says what it was, and not whether it still exists.";
/** The entry just shown is an ordinary word, not something that a firm may have made. */
let everyday = false;
function showMeanings(result: MeaningsFollowUp): void {
  const body = tile("encyclopedia").querySelector(".body")!;
  if (result.state === "failed") return void body.append(el("p", {}, word("Could not check", "unknown"), `: the list of meanings could not be read. Reason: ${result.why}.`));
  if (result.cut) body.append(el("p", { class: "listed-cut" }, word("Incomplete", "unknown"), ": the list ", link(result.page!.title, result.page!.url), ` arrived only in part. ${result.shown.length > 0 ? "It may name more than this:" : "We picked out no company or product from the part that arrived, which does not prove that there is none."}`));
  if (result.shown.length === 0 && (result.cut || !result.page)) return;
  if (result.shown.length === 0) return everyday ? body.append(el("p", { class: "quiet" }, "We picked out no company or product from ", link(result.page!.title, result.page!.url), ". That does not prove that there is none.")) : undefined;
  body.append(
    el("h4", {}, "Who is listed with this name"),
    el("ul", { class: "listed" }, ...result.shown.map((m) => el("li", { "data-url": m.url ?? "" },
      m.url ? link(m.title, m.url) : m.title,
      m.description && `${m.description.startsWith("(") ? " " : ", "}${m.description}`,
      m.past ? el("span", { class: "quiet" }, " (former or dated)") : m.unclear ? el("span", { class: "quiet" }, STILL_THERE) : "",
    ))),
  );
  if (result.more > 0) body.append(el("p", { class: "quiet listed-more" }, `and ${result.more} more${result.page ? " on " : ""}`, ...(result.page ? [link(result.page.title, result.page.url)] : [])));
}

/** The page titled "Name (kind)", with the visitor's own words for what is being named. */
function showSameKind(result: SameKindFollowUp): void {
  const { title } = result;
  // A page of its own for the kind proves that the main article is about something else.
  const article = tile("encyclopedia").querySelector(".article");
  if (article && result.state === "answered" && result.page?.says && !result.page.past && !result.page.unclear) {
    article.replaceChildren(...[...article.childNodes].map((n) => (n instanceof Text ? n.data.replace(", an article about this: ", `, an article about something else than ${oneKind(kindNow)}: `) : n)));
  }
  tile("encyclopedia").querySelector(".body")!.append(result.state === "failed" ? el("p", {}, word("Could not check", "unknown"), `: the page titled “${title}” could not be read. Reason: ${result.why}.`)
    : result.page ? el("p", { class: "own-kind", "data-url": result.page.url }, "Looked for the kind you named: ", link(result.page.title, result.page.url), result.page.description && `: ${result.page.description}`,
      result.page.past ? " (former or dated)" : result.page.says ? (result.page.unclear ? STILL_THERE : "") : ". Its own words do not say plainly that it is that kind, so it does not count as one.")
    : result.ledTo ? el("p", {}, `The title “${title}” leads to `, link(result.ledTo.title, result.ledTo.url), result.ledTo.isList ? ", a list of meanings. It may name several of that kind, so look there." : ". That is another title, so it does not count as one of that kind with this name.")
    : quiet(`The encyclopedia has no page titled “${title}”. That does not mean that nobody uses the name.`));
}

/** The check had no answer, and a new question was asked for what is missing. */
function showAgain(id: CheckId, result: AskedAgain): void {
  const { question } = result;
  tile(id).querySelector(".body")!.append(el("p", {}, `${newQuestion(result)}${result.notAsked ? ":" : ","} ${question}${result.notAsked ? "" : ". "}`, ...(result.state === "failed" ? result.notAsked ? [`, because ${result.why}.`] : [`It has no answer: ${result.why}.`]
    : result.page ? [`${result.service} found `, link(result.page.title, result.page.url), ". It does not replace this check."]
    : [`We picked out no such page from the answer of ${result.service}. That does not prove that there is none.`])));
}

function showRepo(repo: RepoFollowUp): void {
  const text = repo.state === "answered"
    ? `${projectName(repo.path)}: ${starsSaid(repo.stars)}, last changed ${repo.pushedAt.slice(0, 10)}, ${repo.archived ? "archived" : repo.life}`
    : `${projectName(repo.path)}: ${repo.why}`;
  tile("code").querySelector(".body")!.append(quiet(text));
}

/** Free domains are offered only at the end. Beside a strong holder only the next step names them. */
const free = new Map<string, DomainFact>();
function keepFree(domains: DomainFact[]): void {
  for (const d of domains) if (d.state === "free") free.set(d.domain, d);
}
function showVariants(result: VariantsFollowUp): void {
  const body = tile("domains").querySelector(".body")!;
  if (result.state === "failed") body.append(quiet(`Longer names were not checked: ${result.why}.`));
  else if (result.free.length === 0) body.append(quiet(`Of these longer names none is confirmed as one that can be registered: ${result.tried.join(", ")}.`));
  else keepFree(result.free);
}

/** The page at the name's own .com, under the three lines and before what was found. What a page says of itself goes in as text only. */
function showCom(...said: (Node | string)[]): void {
  get("com").hidden = said.length === 0;
  get("com").replaceChildren(el("strong", {}, "At the .com:"), " ", ...said);
}
const comSaid = (com: ComPage): (Node | string)[] => [com.said, ...(com.state === "answered" ? [" ", link("Source", com.url)] : [])];
/** The question about the kind of thing, apart from the search for websites. What a page says of itself goes in as text only. */
function showOneMore(said: Piece[][], how = ""): void {
  get("one-more").hidden = said.length === 0;
  get("one-more-said").replaceChildren(...said.map((pieces) => el("p", {}, ...piecesOf(pieces))));
  get("one-more-how").textContent = how;
  get("one-more-fold").hidden = how === "";
}
/** What the question about the kind says on the page, and what the UK register said, so that one reason for both is told once. */
let kindSaidNow = "";
let ukNow: UkAsked | null = null;
function showKindAsked(asked: KindAsked): void {
  kindSaidNow = asked.said.flat().map((piece) => (typeof piece === "string" ? piece : piece.text)).join(" ");
  if (ukNow?.state === "failed") showUk(ukNow);
  showOneMore(asked.said, kindHow(ranNow, asked.question, clock));
  for (const node of document.querySelectorAll(".found-too")) node.remove();
  for (const page of asked.state === "answered" ? asked.pages : []) {
    if (page.state !== "known") continue;
    const said = el("p", { class: "found-too" }, ...piecesOf(foundTooSaid(page)));
    if ("com" in page.by) get("com").append(said);
    else ("place" in page.by ? findPlace(page.by.place) : tile(page.by.check))?.querySelector(".body")!.append(said);
  }
}
/** Names nearly like this one, each with where it was seen. What a source calls itself goes in as text only. */
function showClose(said: string[], names: CloseName[] = []): void {
  get("close").hidden = said.length === 0;
  get("close-list").hidden = names.length === 0;
  get("close-list").replaceChildren(...names.map((n) => item(link(n.name, n.link), n.taken ? ": this address cannot be registered. We did not look at who uses it." : `, seen ${/\./.test(n.source) ? "on" : "in"} ${n.source}`)));
  get("close-said").replaceChildren(...said.map((text) => el("p", {}, text)));
}
/** The second source of a check, in a part of its own in the tile. */
function showSecond(id: "legal" | "domains", ...nodes: (Node | string)[]): void {
  const body = tile(id).querySelector(".body")!;
  body.querySelector(".second-source")?.remove();
  if (nodes.length > 0) body.append(el("div", { class: "second-source" }, ...nodes));
}
const inUk = (...said: (Node | string)[][]): void => showSecond("legal", el("h4", {}, "UK companies"), ...said.map((nodes) => el("p", {}, ...nodes)));
function showUk(asked: UkAsked): void {
  const how = chosenSaid(ranNow.filter((r) => r.part === "register"));
  ukNow = asked;
  const isSame = asked.state === "failed" && kindSaidNow.includes(asked.why);
  inUk(...(isSame ? [[ukSameReason]] : asked.said.map(piecesOf)), ...(how ? [[quiet(how)]] : []));
}
/** The first register once more, after its own service failed. Its answer is that of the check, so only what came of a failure is said here. */
function showLei(text: string): void {
  const body = tile("legal").querySelector(".body")!;
  body.querySelector(".once-more")?.remove();
  const above = body.querySelector("p:not(.sources)");
  const said = el("p", { class: "once-more" }, text);
  if (text && above) above.after(said);
  else if (text) body.append(said);
}
/** The tile of the company register once more, when a second source has answered the check. What else stood in it stays. */
function showRegisterAnew(check: CheckResult<"legal">, isLeiOpen: boolean, isUkOpen: boolean): void {
  const uk = ukNow;
  showCheck(check);
  if (answerNow) answerNow = { ...answerNow, checks: { ...answerNow.checks, legal: check } };
  const again = answerNow?.followUps.again?.legal;
  if (again) showAgain("legal", again);
  if (uk) showUk(uk);
  else if (isUkOpen) inUk([ukNext]);
  const lei = answerNow?.followUps.lei;
  showLei(isLeiOpen ? leiNext : lei ? leiSaid(lei) : "");
}
/** In the tile itself: which sources answered, and through which service each was read. Above the tiles, in view, which service the search picked for the second ones. */
function showSources(sources: Sources | undefined, isOpen: boolean): void {
  const line = get("second");
  line.textContent = secondSaid(sources) || (isOpen ? SECOND_NEXT : "");
  line.hidden = line.textContent === "";
  for (const id of ["legal", "domains"] as const) {
    tile(id).querySelector(".sources")?.remove();
    const text = sources ? sourcesSaid(sources[id]) : "";
    if (text) tile(id).querySelector(".body")!.prepend(el("p", { class: "sources" }, text));
  }
}
function showRegistry(asked: RegistryAsked): void {
  showSecond("domains", el("p", {}, asked.said, ...(asked.state === "answered" ? [" ", link("Source", asked.url)] : [])));
}
/** The tile that tells the story of a part. Places have tiles of their own. */
const TILE_OF: Record<Exclude<Part, "places" | "readback" | "sites" | "kind" | "close">, CheckId> = {
  domains: "domains", variants: "domains", com: "domains", registry: "domains", register: "legal", lei: "legal", legal: "legal", encyclopedia: "encyclopedia", meanings: "encyclopedia", companies: "companies", code: "code", repo: "code", web: "web",
};
const FOLLOW_UPS: Partial<Record<Part, string>> = {
  variants: "Follow-up, because .com cannot be registered",
  com: "Follow-up, because .com cannot be registered: what does the page there call itself?",
  register: "Second source: the page of UK Companies House for this name. Which service can load it?",
  registry: "Second source: what does the .com registry say about the .com? Which service can load its answer?",
  lei: LEI_AGAIN,
  meanings: "Follow-up, the page that lists what the name means",
  repo: "Follow-up, details of the top project",
  readback: "Follow-up, because the page has exactly this name: is the link alive?",
};

const plain = (outcome: string) => (outcome === "budget" ? "stopped by our own limit" : outcome === "busy" ? "no turn in time" : outcome.replaceAll("_", " "));
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZoneName: "short" });

/** A long name may break after "/" or ":", and not inside a word. */
const route = (routeId: string) => el("code", { class: "route" }, ...routeId.split(/(?<=[/:])(?=[^/:])/).map((part) => el("span", {}, part)));

/** One line per try, with the wait before it. Only tries that happened are in the record. */
function tryLines(attempts: Attempt[]): Node[] {
  return attempts.map((a, i) => {
    const wait = a.waitedMs > 0 ? `Waited ${seconds(a.waitedMs)}. ` : "";
    const result = a.outcome === "ok" ? "answered" : `${plain(a.outcome)}${a.status ? ` (${a.status})` : ""}`;
    return item(`${wait}Try ${i + 1}: ${result} after ${seconds(a.ms)}`);
  });
}

/** What was asked, what came back in which order, and why one of them was chosen. */
function searchLines(row: SearchRow): Node[] {
  const anew = anewSaid(row, clock, moment);
  const lines: Node[] = [...(anew ? [anew] : []), ...searchedSaid(row, clock, moment)].map((text) => item(text));
  if (row.attempts.some((a) => a.outcome !== "ok")) lines.push(...tryLines(row.attempts));
  if (row.pinnedBecause) lines.push(item(`The route did not come from the search: it ${noRouteSaid(row.pinnedBecause)}`));
  else lines.push(item(`It returned, best first: ${row.servicesFound.join(", ")}`));
  const [chosen] = row.picked;
  if (chosen) lines.push(item(`Chose ${chosen.service}: ${chosen.why}`, route(chosen.routeId)));
  const next = row.picked.slice(1).map((p) => `${p.service}${p.spare ? ` (our spare, ${p.pinned ? "written down in our code" : "which the search offered too"})` : ""}`);
  if (next.length > 0) lines.push(item(`Next in line if it fails: ${next.join(", ")}`));
  const before = passedBefore(row);
  if (before.length > 0) lines.push(item("Passed over before it, for this question:", el("ul", {}, ...before.map((text) => item(text)))));
  return lines;
}

function callLines(row: CallRow): Node[] {
  if (row.source === "saved") return [item(savedSaid(row, ranNow))];
  if (row.source === "shared") return [item(`The same question was already on its way to${row.service ? "" : " a service"}${row.service && ` ${row.service}`}; ${row.outcome === "ok" || row.outcome === "not_found" ? "its answer is used here" : "it got no answer"}`)];
  const what = row.part === "places" ? ` to look for the name on ${row.place}` : row.part === "readback" ? (row.routeId.endsWith("/search") ? " to search for the page's address and read a fresh copy" : " to read the page again")
    : row.part === "com" ? (row.routeId.endsWith("/search") ? ` to search for ${row.place} and read a fresh copy` : ` to open ${row.place}`)
    : row.part === "register" ? " to load the page of UK Companies House" : row.part === "registry" ? ` to load the registry's answer about ${row.place}` : row.part === "lei" ? ` to load ${LEI_PAGE}`
    : row.part === "meanings" && row.routeId.includes("/summary/") ? ` to look for an entry titled ${row.about ? `“${row.about}”` : "with the name and its kind, such as “Name (company)”"}`
    : (row.part !== "encyclopedia" && row.part !== "meanings") || row.routeId.includes("{title}") ? ""
    : row.routeId.endsWith("/search") ? " to search the encyclopedia's website for the name" : " to load the encyclopedia's ordinary page";
  if (row.outcome === "out_of_credits") return [item(`The router refused the call to ${row.service}, because ${row.note}`)];
  if (row.paid === 0 && (row.outcome === "budget" || row.outcome === "busy")) return [item(`Nothing was called, because ${row.note}`)];
  const [only, ...more] = row.attempts;
  const smooth = only?.outcome === "ok" && more.length === 0;
  const last = row.note && row.attempts.at(-1)?.outcome === "ok" ? [item(row.note)] : [];
  return [
    ...(row.switchedFrom ? [item(word(`Switched from ${row.switchedFrom} to ${row.service}`, "plain"), `, because ${whySwitched(row.switchedFrom, ranNow, row)}`, route(row.routeId))] : []),
    ...(row.leftAlone ? [item(word(`Used ${row.service} in place of ${row.leftAlone.service}`, "plain"),
      `: ${row.leftAlone.service} said “too many requests” (429), so we leave it alone until ${clock(row.leftAlone.until)}`, route(row.routeId))] : []),
    ...(row.pinned ? [item(LAST_RESORT)] : []),
    item(`Called ${row.service}${what}${smooth ? `: answered after ${seconds(only.ms)}` : ""}`),
    ...(row.caused ? [item(word("We caused this failure ourselves", "unknown"), " with our failure switch, to show what happens")] : []),
    ...(smooth ? [] : tryLines(row.attempts)), ...last,
  ];
}

/** In the tile of its check or website. How the sites were found is told above their tiles, and the question about the kind at its own place. */
function showTrail(row: RanRow): void {
  if (row.part === "sites" || row.part === "kind" || row.part === "close") return;
  const trail = (row.part === "places" || row.part === "readback" ? placeTile(row.place!) : tile(TILE_OF[row.part])).querySelector(".trail")!;
  const followUp = FOLLOW_UPS[row.part];
  if (followUp && !trail.querySelector(`[data-part="${row.part}"]`)) trail.append(el("li", { "data-part": row.part, class: "follow-up" }, followUp));
  if (row.step === "search" && row.again) trail.append(el("li", { class: "follow-up", "data-new": row.part }, "New question, because the check had no whole answer"));
  const lines = row.step === "search" ? searchLines(row) : callLines(row);
  // The spare may answer while the new question runs. Its lines belong to the check above that question.
  const later = row.step === "call" && row.about === undefined && trail.querySelector(`[data-new="${row.part}"]`);
  if (later) later.before(...lines);
  else trail.append(...lines);
}
/** One plain line in the tile of a check: which service was taken and why. A website's tile has it from the server. */
function showChosen(part: RanRow["part"]): void {
  if (!(part in TITLES)) return;
  const text = chosenSaid(ranNow.filter((r) => r.part === part));
  const line = tile(part as CheckId).querySelector<HTMLElement>(".chosen")!;
  line.textContent = text;
  line.hidden = text === "";
}
function whatFor(row: RanRow): string {
  if (row.part === "close") return row.step === "call" ? row.about! : "close spellings";
  if (row.part === "sites") return `looking for sites${row.step === "call" && row.about ? `: “${row.about}”` : ""}`;
  if (row.part === "kind") return row.place ? `reading the page on ${row.place} again` : `the question about the kind of thing${row.step === "call" && row.about ? `: ${row.about}` : ""}`;
  return row.part === "readback" ? `reading the page on ${row.place} again` : row.part === "com" ? `reading the page at ${row.place}` : row.part === "register" ? "reading UK Companies House" : row.part === "lei" ? `reading ${LEI_PAGE}` : row.part === "registry" ? `asking the .com registry about ${row.place}` : row.place ?? row.part;
}

function showRanSaid(): void {
  get("ran-said").replaceChildren(...[...servicesSaid(ranNow), seekingSaid(sitesNow)].filter(Boolean).map((text) => item(text)));
}
/** All that ran so far in the check on the page. */
let ranNow: RanRow[] = [];
function showRan(row: RanRow): void {
  showTrail(row);
  ranNow.push(row);
  if (answerNow) showOutcome(answerNow);
  showRanSaid();
  showChosen(row.part);

  const result: (Node | string)[] = row.step === "call"
    ? [[row.outcome === "ok" ? "ok" : plain(row.outcome), row.status, row.note && `(${row.note})`, row.caused && "caused by our failure switch"].filter(Boolean).join(" ")]
    : [`${offeredSaid(row)} ${row.pinnedBecause ?? ""} Passed over:`,
      el("ul", {}, ...passedSaid(row.passedOver).map((text) => item(text)))];
  const cells: [string, (Node | string)[]][] = [
    ["For", [whatFor(row)]],
    ["Step", [row.step === "search" ? "find a route" : "call it"]],
    ["Route", row.step === "search" ? row.picked.map((p) => el("div", {}, route(p.routeId))) : [route(row.routeId)]],
    ["Source", [row.step === "search" && row.pinnedBecause ? "pinned" : row.step === "call" && row.pinned ? `${row.source}, pinned` : row.source]],
    ["Result", result],
    ["Time", [seconds(row.ms)]],
    ["Tries", [String(row.attempts.length)]],
    ["Limited lookups", [String(row.step === "call" ? row.paid : 0)]],
  ];
  get("ran").hidden = false;
  get("ran-rows").append(el("tr", {}, ...cells.map(([head, content]) => el("td", { "data-head": head }, ...content))));
}

/** The server did not check, and says when it will: an ISO time, or null when nobody knows. */
class Refusal extends Error {
  readonly startsAgain: string | null;
  constructor(message: string, startsAgain: string | null) {
    super(message);
    this.startsAgain = startsAgain;
  }
}
/** Nothing can be checked at all, and why. */
class CannotCheck extends Error {
  readonly unchecked: Unchecked;
  constructor(unchecked: Unchecked) {
    super(unchecked.line);
    this.unchecked = unchecked;
  }
}
const refusalOf = ({ error, startsAgain, unchecked }: { error?: string; startsAgain?: string | null; unchecked?: Unchecked }) =>
  (unchecked ? new CannotCheck(unchecked) : startsAgain === undefined ? new Error(error) : new Refusal(error ?? "", startsAgain));

/** When it goes on, in the visitor's own time, and what can be opened until then. */
async function restNodes(startsAgain: string | null): Promise<Node[]> {
  const time = startsAgain && new Date(startsAgain).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });
  const nodes = [el("p", {}, `The other checks keep working. ${time ? `Full live checks start again on ${time}, your time.` : "We do not know when full live checks start again."}`)];
  const response = await fetch("/saved.json").catch(() => null);
  if (!response?.ok) return nodes;
  const { comparison, run } = (await response.json()) as SavedRecords;
  return [...nodes, el("p", {}, "Until then you can open:"), el("ul", {},
    item(el("a", { href: "/" }, "Saved comparison, not live"), `: ${comparison.names.join(", ")}, ${dated(comparison.recordedAt)}`),
    item(el("a", { href: "/saved-run" }, "Saved full run, not live"), `: ${run.name}, ${dated(run.recordedAt)}`))];
}
async function showRest(startsAgain: string | null): Promise<void> {
  const nodes = await restNodes(startsAgain);
  get("rest").replaceChildren(...nodes);
  get("rest").hidden = false;
}

const piecesOf = (pieces: Piece[]): (Node | string)[] => pieces.map((piece) => (typeof piece === "string" ? piece : link(piece.text, piece.url)));
/** The three lines first under the advice: who holds the name, what could not be checked, and what to do now. A list of meanings has its own line, as it holds nothing. */
function showThree({ lines, trademarks }: Verdict): void {
  get("lines").hidden = false;
  const line = (id: string, title: string, ...rest: (Node | string)[]) => get(id).replaceChildren(el("strong", {}, `${title}:`), " ", ...rest);
  line("who", "Who holds it", ...piecesOf(lines.who));
  get("listed").hidden = !lines.listed;
  line("listed", "Listed with several meanings", ...piecesOf(lines.listed ?? []));
  line("lacks", "What we could not check", lines.lacks);
  line("next", ...nextSaid({ lines, trademarks }));
}
const nextSaid = ({ lines, trademarks }: Pick<Verdict, "lines" | "trademarks">): [string, ...(Node | string)[]] => ["What to do next", `${lines.next} `, ...trademarkLinks(trademarks)];
const trademarkLinks = (trademarks: Verdict["trademarks"]): (Node | string)[] =>
  [...trademarks.flatMap((t, i) => [i === 0 ? "" : i === trademarks.length - 1 ? " and " : ", ", link(t.title, t.url)]), ".", ...trademarks.flatMap((t) => (t.note ? [` ${t.note}`] : []))];
/** Stands beside every comparison. */
function showCaution(id: string, { caution, trademarks }: Pick<FullAnswer["verdict"], "caution" | "trademarks">): void {
  get(id).replaceChildren(`${caution} Search trademarks yourself: `, ...trademarkLinks(trademarks));
}

/** Drawn together with the result, so nothing moves later. */
function showSayKind(id: string, given: Parameters<typeof sayKind>[0]): void {
  const text = sayKind(given);
  get(id).textContent = text;
  get(id).hidden = text === "";
}

const DOUBLE_PRESS_MS = 600;
/** The same name again, now as one of these kinds. What was answered is saved, so only the search for websites is new. */
get("kinds").prepend(...KINDS_TO_PRESS.map((kind) => {
  const press = el("button", { type: "button", class: "small" }, kind);
  press.addEventListener("click", () => {
    if (button.disabled) return;
    input.value = nameNow;
    kindInput.value = kind.toLowerCase();
    placesInput.value = "";
    hold();
    form.requestSubmit();
  });
  return press;
}));

/**
 * After a press the buttons keep their place on the screen, switched off, until the result stands. `below` is how far
 * under the top of the result they are, `top` where they are on the page.
 */
let held: { below: number; top: number } | null = null;
let pressedAt = -Infinity;
const topOf = (id: string) => get(id).getBoundingClientRect().top;
const main = document.querySelector<HTMLElement>("main")!;
function hold(): void {
  main.style.minHeight = `${main.getBoundingClientRect().height}px`; // else a shorter page moves by itself
  document.documentElement.style.overflowAnchor = "none";
  pressedAt = performance.now();
  held = { below: topOf("kinds") - topOf("outcome"), top: topOf("kinds") + scrollY };
}
function holdKinds(): void {
  if (!held) return;
  for (const id of ["say-kind", "kinds"]) get(id).hidden = false;
  for (const press of get("kinds").querySelectorAll("button")) press.setAttribute("aria-disabled", "true");
  const above = get("verdict-rest");
  above.style.minHeight = "";
  above.style.minHeight = `${above.getBoundingClientRect().height + Math.max(0, held.below - (topOf("kinds") - topOf("outcome")))}px`;
  // Lines that need more than the room there was are followed. Where the visitor scrolls to is left alone.
  const top = topOf("kinds") + scrollY;
  if (Math.abs(top - held.top) >= 1) scrollBy({ top: top - held.top, behavior: "instant" });
  held.top = top;
}
new ResizeObserver(holdKinds).observe(get("outcome"));
/** The result stands: the buttons go, and what is being read stays where it is. */
function letGo(draw: () => void): void {
  if (!held) return draw();
  held = null;
  stayingPut(() => {
    for (const node of [main, get("verdict-rest")]) node.style.minHeight = "";
    for (const press of get("kinds").querySelectorAll("button")) press.removeAttribute("aria-disabled");
    for (const id of ["say-kind", "kinds"]) get(id).hidden = true;
    draw();
  }, "outcome");
  document.documentElement.style.overflowAnchor = "";
  get("outcome").focus({ preventScroll: true });
}
/** The second press of a double press, when the result came between the two, is not meant for what stands there now. */
for (const kind of ["mousedown", "click"]) addEventListener(kind, (event) => {
  if (event.isTrusted && performance.now() - pressedAt < DOUBLE_PRESS_MS) {
    event.preventDefault();
    event.stopPropagation();
  }
}, true);

/** Once all is judged, each tile says the strongest thing found in it. */
function showStates({ verdict, checks }: FullAnswer): void {
  for (const id of Object.keys(TITLES) as CheckId[]) {
    const result = checks[id];
    const resting = result.state === "failed" && result.resting;
    tile(id).querySelector(".state")!.replaceChildren(word(...(resting ? RESTING : cellWord(verdict.cells[id]))));
  }
}

/**
 * The lines of a tile, the strongest first. While the answers came in, they stood in the order in which they came.
 * The encyclopedia's tile holds the main entry, a list and the page for the visitor's kind, so its lines are moved.
 */
function arrange({ verdict: { tiles: weights, cells }, checks, followUps }: FullAnswer): void {
  for (const id of ["legal", "companies", "code", "web"] as const) {
    const result = checks[id];
    if (result.state !== "answered") continue;
    // The tile was drawn without an answer, and the saved one of its second source has answered the check since.
    if (!tile(id).querySelector(".lines")) {
      showCheck(result);
      const again = followUps.again?.[id];
      if (again) showAgain(id, again);
    }
    tile(id).querySelector(".lines")?.replaceChildren(...linesOf(id, result.facts, weights[id]));
  }
  const { text, source } = cells.code;
  if (source && /, found by the web check/.test(text)) tile("code").querySelector(".body")!.prepend(el("p", {}, "Found by the web check, not by the code search: ", link(source.replace("https://", ""), source)));

  const body = tile("encyclopedia").querySelector(".body")!;
  const rows = [...body.querySelectorAll<HTMLElement>(".listed > li")];
  const article = body.querySelector<HTMLElement>(".article");
  const own = body.querySelector<HTMLElement>(".own-kind");
  if (rows.length === 0 && !own) return;
  const lines = byWeight([...(article ? [article] : []), ...rows, ...(own ? [own] : [])], (line) => line.dataset.url, weights.encyclopedia);
  const above = [body.querySelector(".listed-cut"), body.querySelector(".listed")?.previousElementSibling].filter((n) => n != null);
  const more = body.querySelector(".listed-more");
  const block = body.querySelector(".lines");
  if (!block) return; // the entry itself was not read, so the lines stay in the order in which they came
  const kept = [...block.children].filter((n) => n !== article);
  body.querySelector(".listed")?.remove();
  const nodes: Element[] = [];
  let group: HTMLElement | null = null;
  for (const line of lines) {
    if (!rows.includes(line)) {
      group = null;
      nodes.push(line, ...(line === article ? kept : []));
      continue;
    }
    if (!group) nodes.push(...(line === lines.find((l) => rows.includes(l)) ? above : []), (group = el("ul", { class: "listed" })));
    group.append(line);
    if (line === lines.findLast((l) => rows.includes(l)) && more) nodes.push(more);
  }
  block.replaceChildren(...(article ? [] : kept), ...nodes);
}

/** The strongest five in sight. The rest, and what the sources leave open, are in the fold. */
function showReasons(all: Reason[], line: string): void {
  // The headline is one of them already, and who holds the name stands under it with the source.
  const isAbove = (r: Reason) => line.toLowerCase().includes(r.text.toLowerCase());
  const reasons = all.filter((r) => !r.meaning && !isAbove(r));
  const meaning = all.find((r) => r.meaning);
  get("meaning").hidden = !meaning;
  if (meaning) get("meaning").replaceChildren(el("strong", {}, `${MEANING}:`), isAbove(meaning) ? " it is said above, and it is no holder of the name. " : ` ${meaning.text}. That is no holder of the name. `, link("Source", meaning.source));
  const row = (r: Reason) => item(word(r.word, COLOURS[r.level]), `: ${r.text}. `, r.source && link("Source", r.source));
  const more = reasons.slice(MOST_SHOWN);
  const asides = [...new Set(reasons.flatMap((r) => (r.aside ? [r.aside] : [])))];
  get("reasons").replaceChildren(...reasons.slice(0, MOST_SHOWN).map(row), ...(more.length + asides.length > 0 ? [item(el("details", { class: "more" },
    el("summary", {}, more.length > 0 ? `${more.length} more` : "What the sources leave open"),
    el("ul", {}, ...more.map(row), ...asides.map((text) => el("li", { class: "quiet" }, text)))))] : []));
}

/** What else was found, and the pages that only a person can judge. */
const foundSaid = ({ lines, look }: Verdict): (Node | string)[] => [lines.found, ...(look.length > 0 ? [look.length === 1 ? " Open it: " : " Open them: ", ...look.flatMap((l, i) => [i > 0 ? "; " : "", ...titled(l)]), "."] : [])];
/** Short: the reason stands in full in the card of each check. */
const withoutWhy = (text: string, whys: string[]): string => whys.reduce((rest, why) => rest.replace(` The reason: ${why}.`, ""), text);

function showAnswer(answer: FullAnswer): void {
  const { verdict } = answer;
  if (verdict.unchecked) return showUnchecked(verdict.unchecked, answer.outage);
  showVerdict(verdict.shown, verdict.line, verdict.label ? VERDICTS[verdict.label]! : "unknown", ...foundSaid(verdict));
  showThree(verdict);
  if (answer.checks.domains.state === "answered") showDomains(answer.checks.domains.facts.domains, verdict);
  arrange(answer);
  showStates(answer);
  // The box below says it, with the button.
  get("not-run").hidden = !verdict.notRun || verdict.notRun.includes(ROUTER_DOWN);
  if (answer.outage) showOutage(answer.outage, "verdict-rest", outageSaid(), outageParts(answer, answer.next?.why === ROUTER_DOWN ? [SITES_FOR_IT] : []));
  get("not-run").textContent = withoutWhy(verdict.notRun ?? "", verdict.missing.map((m) => m.why).concat(whysAt(answer.places), answer.sites?.state === "failed" ? [answer.sites.why] : []));
  showReasons(verdict.reasons, verdict.line);
  const missing = get("missing");
  const resting = [
    ...Object.values(answer.checks).filter((c) => c.state === "failed" && c.resting).map((c) => TITLES[c.id]),
    ...(answer.places ?? []).filter((p) => p.state === "failed" && p.resting).map((p) => p.place),
    ...(answer.sites?.state === "failed" && answer.sites.resting ? [`Sites for “${answer.sites.kind}”`] : []),
  ];
  const asked = [...Object.values(answer.checks), ...(answer.places ?? []), ...(answer.sites ? [answer.sites] : [])];
  missing.hidden = resting.length === 0;
  missing.replaceChildren(...(resting.length && !verdict.notRun ? [el("p", {}, word("Resting", "unknown"), `: ${resting.join(", ")}. The other checks still ran, and the advice may change.`)] : []));
  const { next } = answer;
  // It is read aloud when it comes, so the same text is not put there a second time.
  const pieces = next ? knownSaid(answer.name, next) : [];
  get("known").hidden = !next;
  if (get("known").textContent !== pieces.map((piece) => (typeof piece === "string" ? piece : piece.text)).join("")) get("known").replaceChildren(...pieces.map((piece) => (typeof piece === "string" ? piece : link(piece.text, piece.url))));
  const { com } = answer.followUps;
  showCom(...(com ? comSaid(com) : answer.reading ? [comNext(answer.reading)] : []));
  const { kindAsked } = answer.followUps;
  [kindSaidNow, ukNow] = ["", null];
  if (kindAsked) showKindAsked(kindAsked);
  else showOneMore(answer.asking ? [[kindNext(answer.name, answer.asking)]] : []);
  get("uk-changed").hidden = true;
  const { uk, registry } = answer.followUps;
  if (uk) showUk(uk);
  else if (answer.looking?.uk) inUk([ukNext]);
  if (registry) showRegistry(registry);
  else if (answer.looking?.registry) showSecond("domains", el("p", {}, registryNext(answer.looking.registry)));
  const { lei } = answer.followUps;
  showLei(lei ? leiSaid(lei) : answer.looking?.lei ? leiNext : "");
  showSources(answer.sources, answer.looking?.uk === true || answer.looking?.registry !== undefined);
  get("services").classList.toggle("open", Boolean(next?.starts || answer.reading || answer.asking || answer.looking)); // room for what is still to come, so that nothing below moves
  const { close } = answer.followUps;
  showClose(close?.said ?? (answer.closing ? [CLOSE_NEXT] : []), close?.state === "answered" ? close.names : []);
  get("step").hidden = !next?.starts; // so its place is there before it begins
  showSayKind("say-kind", { kind: kindNow, places: answer.places?.length ?? 0, saved: form.hidden !== false, resting: resting.length > 0, known: next !== undefined && !next.level });
  get("kinds").hidden = get("say-kind").hidden;
  if (resting.length > 0) {
    const [rests] = asked.filter((r) => r.state === "failed" && r.resting);
    void restNodes((rests?.state === "failed" && rests.startsAgain) || null).then((nodes) => missing.append(...nodes));
  }
  if (answer.places?.length) get("chosen-line").textContent = chosenLine(answer);
  answerNow = answer;
  showBeside(answer.followUps, verdict);
  showNotChecked(verdict.notChecked);
  const { variants } = answer.followUps;
  if (variants?.state === "answered") {
    free.clear();
    keepFree(variants.free);
  }
  showLonger(verdict.reasons.some((r) => r.level === "strong"));
  const all = Object.values(answer.checks);
  get("checked").textContent = all.every((c) => c.cached) ? savedFrom(all.flatMap((c) => c.savedAt ?? []), moment) : "";
  tellOnce([
    ...[...asked, ...Object.values(answer.followUps), ...Object.values(answer.followUps.again ?? {})].flatMap((r) => (r && "why" in r ? [r.why] : [])), ...whysAt(answer.places),
    ...answer.ran.flatMap((r) => (r.step === "call" && r.note && r.outcome !== "ok" ? [r.note] : [])),
  ]);
}

/** The longer names that can be registered, in the card of the domains and nowhere else. Never beside a strong holder. */
function showLonger(isHeld: boolean): void {
  document.getElementById("free")?.remove();
  if (free.size === 0 || isHeld) return;
  const list = tile("domains").querySelector(".domain-list") ?? tile("domains").querySelector(".body")!.lastElementChild;
  list?.after(el("div", { id: "free" }, el("h4", {}, "Longer names that can be registered"), el("ul", { id: "free-list" }, ...[...free.values()].map((d) => domainRow(d)))));
}
const whysAt = (places: PlaceResult[] = []) => places.flatMap((p) => (p.state === "failed" ? [p.why] : p.readBack?.state === "failed" ? [p.readBack.why] : []));
/** Goes over the page from top to bottom. The first place that gives a reason keeps it. */
function tellOnce(whys: string[]): void {
  const walk = document.createTreeWalker(document.querySelector("main")!, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walk.nextNode()) if (!walk.currentNode.parentElement!.closest("[hidden]")) nodes.push(walk.currentNode as Text);
  const texts = onceEach(nodes.map((n) => ({ text: n.data, folded: n.parentElement!.closest("details:not([open])") !== null })), whys);
  nodes.forEach((n, i) => { if (n.data !== texts[i]) n.data = texts[i]!; });
}

/** What is being waited for at this moment, by its number, and since when. */
const waits = new Map<number, { text: string; since: number }>();
let ticking: ReturnType<typeof setInterval> | undefined;
const STEPS: Partial<Record<Part, string>> = { variants: "similar .com names", meanings: "other meanings of the name", repo: "details of the code project", sites: "finding websites", com: "what the page at the .com calls itself", close: "close spellings", kind: "the question about the kind of thing", register: "the page of UK Companies House", registry: "the answer of the .com registry", lei: LEI_PAGE };
function stepText({ part, place, about, service, name }: Asking & { name?: string }): string {
  if (part === "plans") return "Asking Produck's search which services can do this";
  const of = name ? ` for ${name}` : "";
  const what = part === "places" ? `searching ${place}${of}` : part === "readback" || (part === "kind" && place) ? `opening the page found on ${place}${of}` : `${STEPS[part] ?? TITLES[TILE_OF[part as keyof typeof TILE_OF]].toLowerCase()}${of}`;
  return service === null ? `Asking Produck's search for a service: ${what}` : `Asking ${service}: ${about ? quoted(about) : what}`;
}
/** Starts the clock under the first line of the result. */
function startClock(under: string): void {
  const started = performance.now();
  const secs = (since: number) => `${Math.floor((performance.now() - since) / 1000)} s`;
  waits.clear();
  clearInterval(ticking);
  get(under).after(get("now"));
  get("now").hidden = false;
  const most = under === "step-said" ? 1 : 4;
  const draw = () => {
    get("now-time").textContent = `${secs(started)} so far. Now:`;
    // The longest waits first; more lines would push the result away.
    const all = [...waits.values()];
    get("now-steps").replaceChildren(...all.slice(0, most).map((w) => item(`${w.text}, ${secs(w.since)}`)), ...(all.length > most ? [item(`and ${all.length - most} more`)] : []));
  };
  draw();
  ticking = setInterval(draw, 250);
}
function stopClock(): void {
  clearInterval(ticking);
  waits.clear();
  get("now").hidden = true;
}
/** True when the line was only about what is being waited for. */
function showStep(line: { type: string } | ({ type: "asking"; name?: string } & Asking) | { type: "over"; id: number }): boolean {
  if (line.type === "asking") waits.set((line as Asking).id, { text: stepText(line as Asking), since: performance.now() });
  else if (line.type === "over") waits.delete((line as { id: number }).id);
  else return false;
  return true;
}

function showLine(line: StreamLine, name: string, others?: KindSeen[]): void {
  switch (line.type) {
    case "asking":
    case "over": return void showStep(line);
    case "sites": {
      const { result } = line;
      const now = result.state === "answered" ? { kind: result.kind, sites: result.sites.map((s) => s.site) } : null;
      return showSites(result, name, others ?? seenBefore(name, now));
    }
    case "check":
      showCheck(line.result);
      break;
    case "meanings": return showMeanings(line.result);
    case "sameKind": return showSameKind(line.result);
    case "repo": return showRepo(line.result);
    case "again": return showAgain(line.check, line.result);
    case "variants": return showVariants(line.result);
    case "domains":
      showDomains(line.domains, line.verdict ?? answerNow?.verdict);
      free.clear();
      keepFree(line.longer);
      if (document.getElementById("free")) showLonger(false);
      return;
    case "place":
      placesNow.push(line.result);
      if (sitesNow) get("sites-said").replaceChildren(...sitesSaid(sitesNow, name, placesNow, [], isToldByStep()).map((text) => el("p", {}, text)));
      return showPlace(line.result, name);
    case "ran": return showRan(line.row);
    case "early": return showEarly(line.reason);
    case "done": return showAnswer(line.answer);
    case "step": return; // `followStep` shows it
    case "com": return showCom(...comSaid(line.result)); // `followStep` shows the sentences that change with it
    case "kind": return showKindAsked(line.result);
    case "uk": return showUk(line.result); // the same
    case "lei": return showLei(leiSaid(line.result));
    case "registry": return showRegistry(line.result);
    case "close": return showClose(line.result.said, line.result.state === "answered" ? line.result.names : []);
    case "error": throw new Error(line.error);
  }
}

/** Asks only for what is still missing. */
const FINISH = "&finish=1";
/** Asks again for what is missing on the page. Set by the check or the comparison that stands there. */
let askAgain: () => Promise<void> = async () => {};
let againAt = 0;
let againTimer: ReturnType<typeof setTimeout> | undefined;
/** The router did not answer for some of it. What is missing, and a button that asks for only that. */
function showOutage({ seconds }: Outage, under: string, said: string, parts: string): void {
  get(under).after(get("outage"));
  get("outage").hidden = false;
  get("outage-said").textContent = said;
  get("outage-said").hidden = said === "";
  get("outage-parts").textContent = parts;
  get("again").removeAttribute("aria-disabled");
  againAt = performance.now() + seconds * 1000;
  clearTimeout(againTimer);
  get("again-when").textContent = seconds > 0 ? againFrom(new Date(Date.now() + seconds * 1000).toLocaleTimeString("en-GB")) : AGAIN_NOW;
  if (seconds > 0) againTimer = setTimeout(() => { get("again-when").textContent = AGAIN_NOW; }, seconds * 1000);
}
get("again").addEventListener("click", async () => {
  const pressed = get("again");
  if (pressed.getAttribute("aria-disabled") === "true") return;
  const early = Math.ceil((againAt - performance.now()) / 1000);
  if (early > 0) return void (get("again-when").textContent = tooEarly(early));
  pressed.setAttribute("aria-disabled", "true");
  get("again-when").textContent = ASKING_AGAIN;
  const mine = turn;
  const had = document.activeElement === pressed;
  try {
    await askAgain();
    // The button is gone, so the result takes its place.
    if (turn === mine && had && get("outage").hidden) (get("outcome").hidden ? get("why") : get("outcome")).focus({ preventScroll: true });
  } catch (error) {
    if (turn !== mine) return;
    pressed.removeAttribute("aria-disabled");
    get("again-when").textContent = problemText(error);
  }
});

/** Takes away whatever an earlier check or shortlist has left on the page. */
function clear(): void {
  free.clear();
  clearTimeout(againTimer);
  get("notice").textContent = "";
  get("checked").textContent = "";
  sitesNow = null;
  answerNow = null;
  placesNow = [];
  ranNow = [];
  get("limits").textContent = LIMITS;
  for (const id of ["samples", "rest", "outage", "saved", "hero", "saved-about", "cost", "compared", "shortlist", "side-fold", "outcome", "lines", "meaning", "known", "step", "one-more", "close", "say-kind", "kinds", "list-say-kind", "sites", "sites-before", "chosen-fold", "answered", "second", "stepped", "basic-fold", "missing", "not-fold", "ran"]) get(id).hidden = true;
  for (const node of [tiles, placeTiles, ...["known", "order", "side-head", "side-rows", "reasons", "list-caution", "ran-said", "ran-rows"].map((id) => get(id))]) node.replaceChildren();
}

function reset({ places, kind }: Wish): void {
  clear();
  kindNow = kind;
  kindOfSites = kind;
  early = false;
  get("step-said").textContent = "";
  for (const id of ["verdict", "step-said"]) get(id).removeAttribute("aria-live");
  get("outcome").hidden = false;
  get("not-run").hidden = true;
  setHeading("verdict", document.createTextNode("Checking, 0 of 6 done"));
  get("verdict").className = "verdict";
  get("verdict-rest").textContent = "";
  get("verdict").style.minHeight = "";
  tiles.replaceChildren(...(Object.keys(TITLES) as CheckId[]).map((id) => newTile(TITLES[id], { "data-check": id, id: `check-${id}` })));
  get("outcome").after(get("sites"), get("chosen-fold"));
  if (kind) showLines(sitesTitle(kind), [places.length > 0 ? "You chose the sites yourself, so none were looked for." : isApp(kind) ? "We look in the App Store and on Google Play. We know no other sites for it beforehand, so we are looking for them now." : "We know no such sites beforehand. We are looking for them now."]);
  get("chosen-title").textContent = "Places that matter to you";
  newPlaces(places);
  get("basic-fold").hidden = false;
  get("basic-line").textContent = "Six basic checks";
  setFolds(true, "chosen-fold", "basic-fold");
}
/** A visitor's own result stands open. What is only saved is folded. */
function setFolds(open: boolean, ...ids: string[]): void {
  for (const id of ids) get<HTMLDetailsElement>(id).open = open;
}

/** Hands over each line of a streamed answer as it arrives. */
async function readStream<Line extends { type: string }>(address: string, show: (line: Line) => void, signal: AbortSignal | null = null): Promise<void> {
  const silent = new AbortController();
  let any = false;
  let quiet: ReturnType<typeof setTimeout> | undefined;
  const wait = () => {
    clearTimeout(quiet);
    quiet = setTimeout(() => silent.abort(new Silent(silentSaid(any))), SILENT_MS);
  };
  wait();
  try {
    await readLines(address, (line: Line) => { any = true; wait(); show(line); }, AbortSignal.any([silent.signal, ...(signal ? [signal] : [])]));
  } catch (error) {
    // A browser may tell of the broken connection first.
    throw silent.signal.aborted ? silent.signal.reason : error;
  } finally {
    clearTimeout(quiet);
  }
}
/** The connection stands, and nothing comes through it. */
class Silent extends Error {}
async function readLines<Line extends { type: string }>(address: string, show: (line: Line) => void, signal: AbortSignal): Promise<void> {
  const response = await fetch(address, { headers: { accept: "application/x-ndjson" }, signal });
  if (!response.ok || !response.body) throw refusalOf((await response.json()) as Parameters<typeof refusalOf>[0]);
  let finished = false;
  let rest = "";
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    const lines = (rest + chunk).split("\n");
    rest = lines.pop()!;
    for (const line of lines) {
      const parsed = JSON.parse(line) as Line;
      show(parsed);
      finished ||= parsed.type === "done";
    }
  }
  if (!finished) throw new Closed("The connection closed before the check was done. Check again.");
}
/** The server ended its answer too early. */
class Closed extends Error {}
const isKnown = (error: unknown): error is Error => error instanceof Error && !(error instanceof TypeError) && !(error instanceof SyntaxError);
/** The server is not there, or went away. So it refused nothing, and nothing more can be asked of it. */
const isAway = (error: unknown): boolean => !isKnown(error) || error instanceof Closed;
function problemText(error: unknown): string {
  return isKnown(error) ? error.message : "The server could not be reached. Check your connection and try again.";
}

function cell(name: string, [text, state]: [string, State], detail: string, source: string | null): HTMLElement {
  return el("td", { "data-head": name }, word(text, state), detail, ...(source ? [detail ? ". " : "", link("Source", source)] : []));
}

function showShortlist(shortlist: Omit<FullShortlist, "cost" | "about">, wish: Wish, saved = false): void {
  const { names, why, notChecked, sites, outage } = shortlist;
  if (outage) showOutage(outage, "why", outageSaid(names.length), outageOfNames(names, sites));
  kindNow = wish.kind;
  kindOfSites = wish.kind;
  const places = sites?.state === "answered" ? sites.sites.map((s) => s.site) : sites ? [] : wish.places;
  get("compared").hidden = false;
  get("compared-line").textContent = comparedLine(shortlist, saved, sites);
  get("side-line").textContent = sideLine(shortlist, places.length, sites);
  setFolds(!saved, "compared", "side-fold");
  get("shortlist").hidden = false;
  const isNone = sites?.state === "answered" && sites.sites.length === 0;
  get("side-sites").hidden = !isNone;
  get("side-sites").textContent = isNone ? seekingSaid(sites) : "";
  if (sites && !isNone) {
    get("shortlist").after(get("sites"));
    const [how, which, ...rest] = sitesSaid(sites, "", []);
    showLines(sitesTitle(sites.kind), [how!, ...(which ? [which] : []), ...(rest.length > 0 ? [comparedSaid(names)] : [])]);
    if (sites.state === "failed" && sites.resting) hintResting();
  }
  const whole = (name: string) => el("a", { href: `/?${query(name, wish)}` }, name);
  // It is read aloud, so the same sentence is not written a second time.
  const heading = get("why");
  if (heading.textContent !== why) setHeading("why", ...withAddresses(why));
  // Names that miss the same checks share one sentence.
  const idle = Map.groupBy(names.filter((n) => n.notRun && !(outage && n.notRun.includes(ROUTER_DOWN))), (n) => withoutWhy(n.notRun!, n.missing.map((m) => m.why).concat(whysAt(n.places), sites?.state === "failed" ? [sites.why] : [])));
  get("list-not-run").hidden = idle.size === 0;
  get("list-not-run").replaceChildren(...[...idle].map(([text, of]) => el("p", {}, of.length === names.length ? `For all names: ${text}` : `For ${of.map((n) => n.name).join(", ")}: ${text}`)));
  showSayKind("list-say-kind", { kind: wish.kind, places: wish.places.length, saved, resting: names.some((n) => n.missing.some((m) => m.resting)) });
  showCaution("list-caution", shortlist);
  // Numbers would put one name before another.
  get("order").classList.toggle("unranked", !shortlist.ranked);
  get("order").replaceChildren(...names.map((n) => item(
    whole(n.name), ...(n.unchecked ? [n.line.slice(n.name.length)] : [": ", ...lineNodes(n.shown, n.line, n.label ? VERDICTS[n.label]! : "unknown")]),
    el("p", { class: "quiet" }, n.rest),
  )));
  get("side-head").replaceChildren(el("tr", {}, el("th", { scope: "col" }, "Check"), ...names.map((n) => el("th", { scope: "col" }, whole(n.name)))));
  const row = (title: string, cells: HTMLElement[], by = "") => el("tr", {}, el("th", { scope: "row" }, title, ...(by ? [el("span", { class: "by" }, by)] : [])), ...cells);
  /** Which service answered, from the record of the run. Names are said only when they differ. */
  const answeredBy = (id: CheckId): string => {
    const who = names.flatMap(({ name, cells: { [id]: c } }) => (c.service ? [{ name, text: `${c.service}${c.insteadOf ? `, in place of ${c.insteadOf}` : ""}` }] : []));
    const texts = [...new Set(who.map((w) => w.text))];
    return texts.length === 0 ? "" : `Answered by ${texts.length === 1 ? texts[0] : texts.map((t) => `${t} (${who.filter((w) => w.text === t).map((w) => w.name).join(", ")})`).join("; ")}`;
  };
  get("side-rows").replaceChildren(
    ...places.map((place) => row(place, names.map((n) => {
      const found = n.places?.find((p) => p.place === place);
      if (!found || found.state === "failed") return cell(n.name, UNKNOWN, found?.why ?? "", null);
      return cell(n.name, placeState(found, n.name), found.page ? `a page titled “${found.page.title}”` : "", found.page?.url ?? null);
    }))),
    ...(Object.keys(TITLES) as CheckId[]).map((id) => row(TITLES[id], names.map((n) => cell(n.name, cellWord(n.cells[id]), [n.cells[id].text, n.missing.find((m) => m.check === id)?.then].filter(Boolean).join(". "), n.cells[id].source)), answeredBy(id))),
  );
  get("side-fold").hidden = false;
  showNotChecked([...notChecked, ...(places.length ? [INDEX_ONLY] : [])]);
  tellOnce([...(sites?.state === "failed" ? [sites.why] : []), ...names.flatMap((n) => [...n.missing.map((m) => m.why), ...whysAt(n.places)])]);
}

/** Counts the checks a visitor starts. Leaving the page counts too, so that nothing goes on by itself after it. */
let turn = 0;
let finishing: AbortController | null = null;
/** Ends the step that goes on after the advice. The server then sends no more paid calls for it. */
let stepping: AbortController | null = null;
/** Says on the page what has not run, when it ends before its time. */
let endStep: (() => void) | null = null;
function newTurn(): void {
  turn++;
  finishing?.abort();
  finishing = null;
  const going = stepping;
  if (going) {
    stopClock();
    endStep?.(); // for a page that the browser brings back
  }
  going?.abort();
  [stepping, endStep] = [null, null];
  for (const id of ["finishing", "list-finishing"]) get(id).textContent = "";
}
addEventListener("pagehide", newTurn);
/** Asks once more for what had to wait, when the server allows it. The first result stands until the second is whole. */
function finish<Line extends { type: string }>(first: MayFinish, mine: number, id: string, address: string, show: (lines: Line[]) => void, read: (address: string, show: (line: Line) => void, own: AbortController) => Promise<void> = (at, line, { signal }) => readStream(at, line, signal)): void {
  const own = new AbortController();
  void finishOnce<Line[]>(first, {
    current: () => turn === mine,
    say: (text) => { get(id).textContent = text; },
    ask: async () => {
      finishing = own;
      const lines: Line[] = [];
      await read(`${address}${FINISH}`, (line) => { lines.push(line); }, own);
      return lines;
    },
    show: (lines) => stayingPut(() => show(lines)),
  });
}
/** Every part of the result that is still the same one after it is drawn anew, from top to bottom. */
const partsShown = () => [...document.querySelectorAll<HTMLElement>("main [id], .tile")].filter((part) => part.checkVisibility() && part.getClientRects().length > 0)
  .map((part) => ({ name: part.id || (part.dataset.check ?? part.dataset.place)!, top: part.getBoundingClientRect().top }));
/** Draws a result anew while somebody reads it: what they opened stays open, and what they read stays where it is on the screen. The part `asOne` stays with its top. */
function stayingPut(draw: () => void, asOne?: string): void {
  const at = scrollY;
  // What begins last above the upper fifth of the screen is being read. If it is gone afterwards, the part before it counts.
  const read = partsShown().filter(({ name, top }) => top <= innerHeight / 5 && !(asOne && name !== asOne && get(asOne).querySelector(`[id="${name}"]`))).sort((a, b) => b.top - a.top);
  const folds = [...document.querySelectorAll<HTMLDetailsElement>("details[id]")].map((fold) => ({ fold, open: fold.open }));
  const more = document.querySelector<HTMLDetailsElement>("details.more")?.open;
  const focused = document.activeElement;
  // Then the comparison under it is the saved one, and a live one that takes its place is not folded away.
  const wasSaved = !get("outcome").hidden && !get("compared").hidden;
  draw();
  // A button that was hidden for a moment has lost it.
  if (focused instanceof HTMLElement && focused.isConnected && document.activeElement !== focused) focused.focus({ preventScroll: true });
  if (!wasSaved || !get("outcome").hidden) for (const { fold, open } of folds) fold.open = open;
  const now = document.querySelector<HTMLDetailsElement>("details.more");
  if (now && more) now.open = true;
  scrollTo({ top: at, behavior: "instant" });
  if (at === 0) return; // nothing above moves it
  const tops = new Map(partsShown().map(({ name, top }) => [name, top]));
  const same = read.find(({ name }) => tops.has(name));
  if (same) scrollBy({ top: tops.get(same.name)! - same.top, behavior: "instant" });
}

/** On a phone the form fills the screen, so the answer is brought up. */
function bringUp(id: string): void {
  const top = get(id).getBoundingClientRect().top;
  if (top < 0 || top > innerHeight / 2) get(id).scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
/** Nothing was looked at, so nothing is said about the name. Under it stands what the first screen shows: a saved result, with its label and date. */
function showUnchecked({ line, reason }: Unchecked, outage?: Outage): void {
  clear();
  get("outcome").hidden = false;
  get("not-run").hidden = true;
  get("verdict").className = "verdict";
  get("verdict").style.minHeight = "";
  setHeading("verdict", ...withAddresses(line));
  get("verdict-rest").textContent = reason;
  get("outcome").after(get("hero"), get("compared"));
  if (outage) showOutage(outage, "verdict-rest", "", "Nothing was checked.");
  get("hero").hidden = false;
  fit(get("hero-found"));
  void showSavedComparison().catch(() => {});
}
/** Says why nothing was checked. The saved comparison stands under it, labelled. */
async function refuse(error: unknown): Promise<void> {
  if (error instanceof CannotCheck) return showUnchecked(error.unchecked);
  clear();
  get("notice").textContent = problemText(error);
  if (isAway(error)) return showFirstAgain();
  if (error instanceof Refusal) {
    hintResting();
    await showRest(error.startsAgain);
  }
  await showSavedComparison();
}
const dated = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The saved comparison, once the page has it. */
let heldComparison: ShownComparison | null = null;
/** What the first screen showed, each with its own label and date, from what the page holds: the server is away. */
function showFirstAgain(): void {
  get("notice").after(get("hero"), get("samples"));
  for (const id of ["hero", "samples"]) get(id).hidden = false;
  fit(get("hero-found"));
  if (heldComparison) drawSavedComparison(heldComparison);
  setFolds(false, "compared", "side-fold");
}
/** What the first screen shows before anybody has checked a name. */
async function showSavedComparison(): Promise<void> {
  const mine = turn;
  const response = await fetch("/saved-comparison.json");
  if (!response.ok) return;
  const run = (await response.json()) as ShownComparison;
  heldComparison = run;
  if (turn !== mine) return; // a check was started meanwhile
  drawSavedComparison(run);
}
function drawSavedComparison(run: ShownComparison): void {
  showShortlist(run.shortlist, { places: [], kind: "" }, true);
  get("saved").hidden = false;
  get("saved").replaceChildren(el("strong", {}, "Saved comparison, not live."), ` ${dated(run.recordedAt)}: ${run.shortlist.names.length} names, ${run.services.length} services answered in ${run.seconds} s. `,
    el("a", { href: "/saved-run" }, "See a run in full"));
}

let heldRecords: Promise<SavedRecords> | null = null;
/** Asked for once. A failed answer is not kept. */
const savedRecords = (): Promise<SavedRecords> => (heldRecords ??= fetch("/saved.json").then(async (r) => (await r.json()) as SavedRecords).catch((error: unknown) => { heldRecords = null; throw error; }));
/** The services behind the checks, as they answered in the saved records. */
async function showWho(): Promise<void> {
  const { who } = await savedRecords();
  for (const node of document.querySelectorAll<HTMLElement>("[data-who]")) {
    const service = who[node.dataset.who as "domains" | "legal" | "companies"];
    node.textContent = service ? ` (${service})` : "";
  }
  const { sites } = who;
  if (sites && sites.count * 2 > sites.of) get("who-sites").textContent = `In the saved runs, ${sites.service} answered for most websites.`;
}

async function compare(names: string[], wish: Wish, notice = ""): Promise<void> {
  button.disabled = true;
  clear();
  get("notice").textContent = notice;
  const open = () => {
    get("compared").hidden = false;
    setFolds(true, "compared", "side-fold");
    get("shortlist").hidden = false;
    get("list-not-run").hidden = true;
  };
  open();
  const progress = (done: number) => { for (const id of ["compared-line", "why"]) get(id).textContent = `Checking ${names.length} names, ${done} done`; };
  progress(0);
  bringUp("compared");
  startClock("why");
  const mine = turn;
  let first: FullShortlist | null = null;
  const showDone = (shortlist: FullShortlist) => {
    if (shortlist.unchecked) return showUnchecked(shortlist.unchecked, shortlist.outage);
    // The first time nothing had answered, and a saved result stood here.
    if (!get("outcome").hidden) {
      clear();
      open();
    }
    get("outage").hidden = true;
    const { names: done, sites } = shortlist;
    const rests = [...done.flatMap((n) => [...n.missing, ...(n.places ?? []).flatMap((p) => (p.state === "failed" ? [p] : []))]), ...(sites?.state === "failed" ? [sites] : [])].find((m) => m.resting);
    if (rests) void showRest(rests.startsAgain ?? null);
    showShortlist(shortlist, wish);
  };
  try {
    await readStream<ShortlistLine>(`/api/shortlist?${listQuery(names, wish)}`, (line) => {
      if (line.type === "asking" || line.type === "over") return void showStep(line);
      if (line.type === "error") throw new Error(line.error);
      if (line.type === "done") {
        first = line.shortlist;
        return showDone(line.shortlist);
      }
      progress(line.done);
      get("order").append(item(line.line?.startsWith(`${line.name} could not`) ? line.line : `${line.name}: ${line.line}`));
    });
  } catch (error) {
    button.disabled = false;
    if (error instanceof Silent && get("order").childElementCount > 0) setHeading("why", document.createTextNode(problemText(error)));
    else await refuse(error);
  } finally {
    stopClock();
    button.disabled = false;
  }
  const before = first as FullShortlist | null; // set while the lines came in
  let stands = before;
  askAgain = async () => {
    const own = (finishing = new AbortController());
    let now: FullShortlist | null = null;
    await readStream<ShortlistLine>(`/api/shortlist?${listQuery(names, wish)}${FINISH}`, (line) => {
      if (line.type === "error") throw new Error(line.error);
      if (line.type === "done") now = line.shortlist;
    }, own.signal);
    if (turn !== mine || !now) return;
    stands = joinedList(stands!, now);
    stayingPut(() => showDone(stands!));
  };
  finish<ShortlistLine>(before ?? {}, mine, before?.unchecked ? "finishing" : "list-finishing", `/api/shortlist?${listQuery(names, wish)}`, (lines) => {
    for (const line of lines) if (line.type === "done") showDone(joinedList(before!, line.shortlist));
  });
}

/** Says what a shortlist may cost. It starts at once only when it costs nothing. */
async function offer(names: string[], wish: Wish): Promise<void> {
  button.disabled = true;
  clear();
  const start = get<HTMLButtonElement>("start");
  start.hidden = true;
  try {
    let told: Cost | null = null;
    await readStream<CostLine>(`/api/shortlist/cost?${listQuery(names, wish)}`, (line) => {
      if (line.type === "error") throw new Error(line.error);
      if (line.type === "done") told = line.cost;
      else {
        // Only when the price has to wait for the router's search.
        if (get("cost").hidden) {
          get("cost-text").textContent = "";
          get("cost").hidden = false;
          startClock("cost-text");
          bringUp("cost");
        }
        showStep(line);
      }
    });
    const cost = told! as Cost; // the stream ends with it, or throws
    // What is free still runs, and the result names what is missing.
    if (cost.paid === 0 || !cost.enough) return await compare(names, wish, cost.enough ? "" : cost.text);
    get("cost-text").textContent = cost.text;
    start.hidden = false;
    start.onclick = () => void compare(names, wish);
  } catch (error) {
    button.disabled = false;
    stopClock();
    return refuse(error);
  } finally {
    button.disabled = false;
  }
  stopClock();
  get("cost").hidden = false;
  bringUp("cost");
}

type Step = (show: (line: StreamLine) => void, ended: () => void) => void;
/**
 * Reads a check up to its advice. What the server sends after that belongs to a step it began by itself: it waits in
 * `step` until the advice stands on the page, and then each line is shown as it arrives.
 */
async function readAdvice(address: string, show: (line: StreamLine) => void, own: AbortController): Promise<Step> {
  const early: StreamLine[] = [];
  let take: ((line: StreamLine) => void) | null = null;
  let whole: Promise<void>;
  await new Promise<void>((advised, failed) => {
    let done = false;
    whole = readStream<StreamLine>(address, (line) => {
      if (done) return void (take ? take(line) : early.push(line));
      show(line);
      done = line.type === "done";
      if (done) advised();
    }, own.signal);
    whole.catch(failed);
  });
  return (next, ended) => {
    take = next;
    early.splice(0).forEach(next);
    whole.then(ended, ended);
  };
}
/**
 * Shows the step at its own place under the advice, and its websites under the six checks, so that nothing moves that is
 * being read. Behind it come one more question about the kind and the page at the name's own .com, which have their places already.
 */
function followStep(answer: FullAnswer, step: Step, mine: number, own: AbortController): void {
  const { next, name, reading, asking, looking, closing } = answer;
  if (!next?.starts && !reading && !asking && !looking && !closing) return;
  stepping = own;
  let over = !next?.starts;
  let read = !reading;
  let asked = !asking;
  /** The second sources that are still to come. */
  const open = new Set((["uk", "lei", "registry"] as const).filter((id) => looking?.[id]));
  const lateSaid: string[] = [];
  let closed = !closing;
  let shown = answer.verdict;
  let stepped: StepResult | undefined;
  /** What the line of the step says, and whether something else has changed the advice since the check. */
  let said = "";
  let isMoved = false;
  const stand = (verdict: Verdict) => {
    isMoved ||= verdict.shown !== shown.shown;
    shown = verdict;
  };
  const stepLine = () => (isMoved ? withoutStays(said) : said);
  const isWhole = () => over && read && asked && open.size === 0 && closed;
  const isDone = () => { if (isWhole()) [stepping, endStep] = [null, null]; };
  const end = (text: string) => {
    over = true;
    stopClock();
    said = text;
    get("step-said").textContent = stepLine();
    isDone();
  };
  /** Only when a page came late on a website where the step found none, or when the advice is another one now. It was read aloud already, so this is not. */
  const sayStepAgain = () => {
    if (stepped && foundLater(stepped.places, answerNow?.followUps ?? {}).length > 0) said = stepSaid(name, stepped, ranNow, answerNow?.followUps);
    if (get("step-said").textContent === stepLine()) return;
    get("step-said").setAttribute("aria-live", "off");
    stayingPut(() => { get("step-said").textContent = stepLine(); });
  };
  const cut = endStep = () => {
    if (!over) end(STEP_STOPPED);
    if (!read) showCom(comStopped(reading!));
    if (!asked) showOneMore([[kindStopped]]);
    if (open.has("uk")) inUk([ukStopped]);
    if (open.has("lei")) showLei(leiStopped);
    if (open.has("registry")) showSecond("domains", el("p", {}, registryStopped));
    open.clear();
    showSources(answerNow?.sources, false);
    if (!closed) showClose([CLOSE_STOPPED]);
    [read, asked, closed] = [true, true, true];
    isDone();
  };
  if (!over) startClock("step-said");
  step((line) => {
    // Another check is on the page now, and this line is nothing of it.
    if (turn !== mine || isWhole()) return;
    if (line.type === "com") {
      read = true;
      stayingPut(() => showLine(line, name));
      stand(showInWords(shown, line.verdict, { com: line.result }));
      sayStepAgain();
      return isDone();
    }
    if (line.type === "uk" || line.type === "lei" || line.type === "registry") {
      open.delete(line.type);
      const { check, changed, verdict } = line;
      stayingPut(() => {
        if (check) showRegisterAnew(check, open.has("lei"), open.has("uk"));
        showLine(line, name);
        showSources(line.sources, open.has("uk") || open.has("registry"));
      });
      if (answerNow) answerNow = { ...answerNow, sources: line.sources };
      const late: Late = { [line.type]: line.result };
      if (changed && verdict) {
        showNewAdvice(shown, verdict);
        stand(verdict);
        showBeside(late, verdict);
        lateSaid.push((line.type === "uk" ? ukChangedSaid : line.type === "lei" ? leiChangedSaid : registryChangedSaid)(changed));
      } else if (verdict) stand(showInWords(shown, verdict, late));
      if (check && !changed) lateSaid.push(answeredLate(line.type === "uk" ? "UK Companies House" : LEI_PAGE));
      get("uk-changed").textContent = lateSaid.join(" ");
      get("uk-changed").hidden = lateSaid.length === 0;
      if (!verdict) return isDone();
      if (check || line.type === "registry") stayingPut(() => showThree(verdict));
      for (const id of ["legal", "domains"] as const) if (id === "legal" || line.type === "registry") tile(id).querySelector(".state")!.replaceChildren(word(...cellWord(verdict.cells[id])));
      showNotChecked(verdict.notChecked);
      if (answerNow) showOutcome(answerNow);
      sayStepAgain();
      return isDone();
    }
    if (line.type === "kind") {
      asked = true;
      stayingPut(() => showLine(line, name));
      if (line.changed) {
        showNewAdvice(shown, line.verdict);
        stand(line.verdict);
        showBeside({ kindAsked: line.result }, line.verdict);
        get("one-more-said").append(el("p", {}, changedSaid(line.changed)));
      } else stand(showInWords(shown, line.verdict, { kindAsked: line.result }));
      sayStepAgain();
      return isDone();
    }
    if (line.type === "close") {
      closed = true;
      stayingPut(() => {
        showLine(line, name);
        showThree(line.verdict);
        showNotChecked(line.verdict.notChecked);
      });
      stand(line.verdict);
      return isDone();
    }
    if (line.type === "step") {
      showStepResult(shown, line.result);
      if (line.result.changed) shown = line.result.verdict;
      if (line.result.outage) showOutage(line.result.outage, "step", outageSaid(1, true), outageParts(line.result));
      stepped = line.result;
      return end(stepSaid(name, line.result, ranNow));
    }
    if (line.type === "domains" && line.verdict) stand(showInWords(shown, line.verdict, {}));
    if (line.type === "error") return cut();
    if (line.type === "sites") {
      kindOfSites = line.result.kind;
      get("basic-fold").after(get("sites"), get("chosen-fold"));
    }
    showLine(line, name, []);
  }, () => { if (turn === mine && !isWhole()) cut(); });
}
/** Only when the advice is another one now, the top is drawn anew. The step says so itself, and once, so the heading is not read aloud a second time. */
function showStepResult(shown: Verdict, { verdict, places, changed }: StepResult): void {
  if (places.length > 0) get("chosen-line").textContent = searchedOn(places.map((p) => p.place));
  if (changed) showNewAdvice(shown, verdict);
}
/** The same advice in words that do not deny what has come late. Gives the verdict that stands then. */
function showInWords(shown: Verdict, verdict: Verdict, late: Late): Verdict {
  stayingPut(() => {
    if (verdict.line !== shown.line) get("verdict").style.minHeight = `${get("verdict").offsetHeight}px`; // what is under it stays where it is
    if (verdict.line !== shown.line || verdict.lines.found !== shown.lines.found) showVerdict(verdict.shown, verdict.line, VERDICTS[verdict.label ?? ""] ?? "unknown", ...foundSaid(verdict));
    get("who").replaceChildren(el("strong", {}, "Who holds it:"), " ", ...piecesOf(verdict.lines.who));
    const [title, ...next] = nextSaid(verdict);
    get("next").replaceChildren(el("strong", {}, `${title}:`), " ", ...next);
    showBeside(late, verdict);
  });
  return verdict;
}
function showNewAdvice(shown: Verdict, verdict: Verdict): void {
  get("verdict").setAttribute("aria-live", "off");
  // What is read under the advice moves by one line at most: the findings while they are in view, and else the text below them. A new
  // finding stands between the two, so the text goes down by no more than that. The room of a longer advice is kept, what the
  // websites said stands in their own line, and a new finding comes under those that are there.
  const [advice, below, findings] = [get("verdict"), get("known"), get("reasons")];
  const [was, had] = [below, findings].map((part) => part.getBoundingClientRect().top) as [number, number];
  const isRead = findings.getBoundingClientRect().bottom > 0 && had < innerHeight;
  advice.style.minHeight = `${advice.offsetHeight}px`;
  const before = shown.reasons.filter((old) => verdict.reasons.some((r) => r.text === old.text));
  const fresh = verdict.reasons.filter((r) => !before.some((old) => old.text === r.text));
  const kept = Math.max(0, MOST_SHOWN - fresh.length);
  stayingPut(() => {
    showVerdict(verdict.shown, verdict.line, VERDICTS[verdict.label ?? ""] ?? "unknown", ...foundSaid(verdict));
    showThree(verdict);
    showReasons([...before.slice(0, kept), ...fresh, ...before.slice(kept)], verdict.line);
    if (verdict.reasons.some((r) => r.level === "strong")) showLonger(true);
  });
  const { top, bottom } = below.getBoundingClientRect();
  const line = parseFloat(getComputedStyle(below).lineHeight);
  const beyond = (by: number) => Math.sign(by) * Math.max(0, Math.abs(by) - line);
  const moved = findings.getBoundingClientRect().top - had;
  const by = bottom > 0 && top < innerHeight ? beyond(top - was) : 0;
  const most = isRead ? Math.trunc(Math.min(Math.max(by, moved - line), moved + line)) : by; // a part of a pixel would be rounded up
  if (most !== 0) scrollBy({ top: most, behavior: "instant" });
}

async function check(name: string, wish: Wish): Promise<void> {
  button.disabled = true;
  nameNow = name;
  reset(wish);
  if (held) holdKinds();
  else bringUp("outcome");
  const mine = turn;
  const lines: StreamLine[] = [];
  // For one name and nothing else the server may go on by itself, when the answers say what kind of thing has the name.
  const address = `/api/check?${query(name, wish)}${wish.kind || wish.places.length > 0 ? "" : "&step=1"}`;
  const own = new AbortController();
  let step: Step = () => {};
  startClock("verdict-rest");
  try {
    step = await readAdvice(address, (line) => {
      lines.push(line);
      if (line.type === "done") {
        letGo(() => showLine(line, name));
        return foldTiles(line.answer);
      }
      showLine(line, name);
      if (held) holdKinds();
    }, own);
  } catch (error) {
    // What was asked and what ran is no finding. Without any, it is the same as a server that was never there.
    if (lines.length === 0 || (isAway(error) && lines.every((l) => ["asking", "over", "ran"].includes(l.type)))) {
      button.disabled = false;
      const pressed = held !== null;
      if (error instanceof CannotCheck) return letGo(() => showUnchecked(error.unchecked));
      letGo(() => {});
      const told = refuse(error);
      if (pressed) {
        get("notice").focus({ preventScroll: true });
        bringUp("notice");
      }
      return await told;
    }
    letGo(() => {
      const waiting = [...document.querySelectorAll('.tile[data-state="waiting"] h3')].map((title) => title.textContent);
      const said = `${problemText(error)}${waiting.length > 0 ? ` Not checked: ${waiting.join(", ")}.` : ""}`;
      // An advice that was already sure stays.
      if (early) get("verdict-rest").textContent = said;
      else setHeading("verdict", ...withAddresses(said));
      for (const node of document.querySelectorAll('.tile[data-state="waiting"]')) node.remove();
      if (placeTiles.childElementCount === 0) get("chosen-fold").hidden = true;
    });
  } finally {
    stopClock();
    button.disabled = false;
  }
  const last = lines.at(-1);
  if (last?.type !== "done") return;
  askAgain = async () => {
    const own = (finishing = new AbortController());
    const more: StreamLine[] = [];
    const step = await readAdvice(`${address}${FINISH}`, (line) => { more.push(line); }, own);
    if (turn !== mine) return;
    const all = joined(lines, more);
    stayingPut(() => {
      reset(wish);
      for (const line of all) showLine(line, name);
    });
    lines.splice(0, lines.length, ...all);
    const end = all.at(-1);
    if (end?.type === "done") followStep(end.answer, step, mine, own);
  };
  followStep(last.answer, step, mine, own);
  // What had to wait is asked for first. The step, if there is one, comes behind that second answer.
  let after: { step: Step; own: AbortController } | null = null;
  finish<StreamLine>(last.answer, mine, "finishing", address, (more) => {
    reset(wish);
    const all = joined(lines, more);
    for (const line of all) showLine(line, name);
    const end = all.at(-1);
    if (end?.type === "done" && after) followStep(end.answer, after.step, mine, after.own);
  }, async (at, show, own) => { after = { step: await readAdvice(at, show, own), own }; });
}

const withWish = ({ places, kind }: Wish) => `${kind ? `&kind=${encodeURIComponent(kind)}` : ""}${places.length ? `&places=${places.map(encodeURIComponent).join(",")}` : ""}`;
const query = (name: string, wish: Wish) => `name=${encodeURIComponent(name)}${withWish(wish)}`;
const listQuery = (names: string[], wish: Wish) => `names=${names.map(encodeURIComponent).join(",")}${withWish(wish)}`;

/** What a field holds, or null after saying what is wrong with it. Nothing is sent then. */
function read<T>(field: HTMLInputElement | HTMLTextAreaElement, parse: (text: string) => T): T | null {
  const problem = get(`${field.id}-error`);
  problem.textContent = "";
  field.removeAttribute("aria-invalid");
  try {
    return parse(field.value);
  } catch (error) {
    if (!(error instanceof PlacesError) && !(error instanceof NameError) && !(error instanceof KindError)) throw error;
    field.closest("details")?.setAttribute("open", "");
    problem.textContent = error.message;
    field.setAttribute("aria-invalid", "true");
    field.focus();
    return null;
  }
}

/** Whether the visitor has changed the form since the page came. */
let touched = false;
for (const field of [input, kindInput, placesInput]) field.addEventListener("input", () => { touched = true; });
form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (button.disabled) return;
  const places = read(placesInput, parsePlaces);
  const kind = read(kindInput, parseKind);
  const names = read(input, parseNames)?.map((name) => name.display);
  if (!places || kind === null || !names) return;
  const wish = { places, kind };
  // Nothing in the form was touched, so the result that stands beside it is opened. That asks nobody.
  if (form.dataset.saved && !touched && input.value === input.defaultValue && kindInput.value === kindInput.defaultValue && places.length === 0) return void openSaved(form.dataset.saved);
  touched = true;
  newTurn();
  const [only] = names;
  if (names.length === 1) {
    history.replaceState(null, "", `?${query(only!, wish)}`);
    void check(only!, wish);
  } else {
    history.replaceState(null, "", `?${listQuery(names, wish)}`);
    void offer(names, wish);
  }
});

/** The example that the form is filled with, checked live. Another one when the visitor has written something else. */
get("example").addEventListener("click", async () => {
  if (button.disabled) return;
  const [example] = (await savedRecords()).kinds;
  if (!example || button.disabled) return;
  touched = true;
  input.value = example.name;
  kindInput.value = example.kind;
  placesInput.value = "";
  form.requestSubmit();
});
// Until here the browser alone would have sent the form, which starts a live check. Nothing that is loaded later is needed for a press.
button.disabled = false;
get<HTMLButtonElement>("example").disabled = false;
get("not-loaded").remove();
get("empty").addEventListener("click", () => {
  touched = true;
  for (const field of [input, kindInput, placesInput]) {
    field.value = "";
    field.removeAttribute("aria-invalid");
    get(`${field.id}-error`).textContent = "";
  }
  input.focus();
});
/** The saved comparison stands folded on the first screen. */
const openCompared = () => { if (location.hash === "#compared" && !get("compared").hidden) setFolds(true, "compared", "side-fold"); };
addEventListener("hashchange", openCompared);
/** A link to one of the six tiles opens the part that they are folded in. */
addEventListener("hashchange", () => {
  if (!isTileAsked()) return;
  setFolds(true, "basic-fold");
  get(location.hash.slice(1)).scrollIntoView();
});

// ---- Saved runs -----------------------------------------------------------

const SAVED_RUNS = ["/saved-run", "/caused-failure", "/saved-one-kind", "/saved-other-kind"];
/** The saved runs that the page has already, so that they open also when the server is away. */
const heldRuns = new Map<string, SavedRun>();
async function savedRun(path: string): Promise<SavedRun> {
  const run = heldRuns.get(path) ?? (await (await fetch(`${path}.json`, { priority: "low" })).json()) as SavedRun;
  heldRuns.set(path, run);
  return run;
}
/** In the quiet time after the start. One that fails is asked for again at a press. */
const holdRuns = (): void => SAVED_RUNS.forEach((path) => void savedRun(path).catch(() => {}));

const [title, hero, savedLine] = [document.title, get("hero"), get("saved")];
/** Where these stood at the start. */
const [heroPlace, samplesPlace, savedPlace] = [hero, get("samples"), savedLine].map((node) => { const mark = document.createComment(""); node.before(mark); return mark; });
/** Opens a saved run in this page, from what it holds. Only a run that it has not loaded yet needs the server, and then the page says so. */
async function openSaved(path: string, isBack = false): Promise<void> {
  newTurn();
  const mine = turn;
  const run = await savedRun(path).catch(() => null);
  if (turn !== mine) return;
  if (!run) {
    get("notice").textContent = "This saved result needs the server, as this page had not loaded it yet, and it could not be loaded now. Nothing was checked.";
    return get("notice").focus();
  }
  if (!isBack) history.pushState(null, "", path);
  for (const id of ["below", "not-fold"]) get(id).hidden = true;
  await showSavedRun(path);
  scrollTo(0, 0);
  savedLine.focus({ preventScroll: true });
}
/** The first screen once more, from what the page holds. */
function openFirst(): void {
  newTurn();
  clear();
  document.title = title;
  savedPlace!.after(savedLine);
  heroPlace!.after(hero);
  samplesPlace!.after(get("samples"));
  get("saved-link").hidden = false;
  for (const node of [form, get("below"), hero, get("samples")]) node.hidden = false;
  button.disabled = false;
  fit(get("hero-found"));
  if (heldComparison) drawSavedComparison(heldComparison);
  setFolds(false, "compared", "side-fold");
  openCompared();
  scrollTo(0, 0);
}
/** The first screen is in this page only when it began there, and not with a saved run. */
const beganAtRun = SAVED_RUNS.includes(location.pathname);
document.addEventListener("click", (event) => {
  const to = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("main a[href]") : null;
  if (!to || to.target || to.origin !== location.origin || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
  const isRun = SAVED_RUNS.includes(to.pathname);
  const isFirst = to.pathname === "/" && to.search === "" && !beganAtRun && SAVED_RUNS.includes(location.pathname);
  const isCompared = to.pathname === "/" && to.hash === "#compared" && !beganAtRun && heldComparison !== null;
  if (!isRun && !isFirst && !isCompared) return;
  event.preventDefault();
  if (isRun) return void openSaved(to.pathname);
  if (location.pathname + location.search + location.hash !== to.pathname + to.search + to.hash) history.pushState(null, "", to.href);
  if (isFirst) return openFirst();
  openCompared();
  get("compared").scrollIntoView();
});
/** Back and forward between the first screen and a saved run that was opened in it. */
addEventListener("popstate", () => {
  if (SAVED_RUNS.includes(location.pathname)) return void openSaved(location.pathname, true);
  if (get("saved-about").hidden) return openCompared(); // no saved run stands here
  if (beganAtRun) return location.reload();
  openFirst();
  if (location.search !== "" && input.value) form.requestSubmit(); // the same check once more, as after a reload
});

/** Shows a run from a file, through the same code as a live one, and always says so. */
async function showSavedRun(path: string): Promise<void> {
  form.hidden = true;
  document.title = "Saved run, not live: TakenBy";
  const saved = savedLine;
  get("compared").before(saved); // always in view, so not in the folded part
  saved.hidden = false;
  saved.textContent = "Saved run, not live.";
  try {
    const run = await savedRun(path);
    const others = run.kind ? (await savedRecords()).kinds.filter((k) => k.kind !== run.kind) : [];
    reset({ places: run.places, kind: run.kind ?? "" });
    setFolds(false, "chosen-fold", "basic-fold");
    get("saved-link").hidden = true;
    saved.hidden = false;
    saved.replaceChildren(el("strong", {}, "Saved run, not live."), ` ${dated(run.recordedAt)}. `, el("a", { href: "/" }, "Check another name"));
    get("saved-about").hidden = false;
    get("saved-about").replaceChildren(el("a", { class: "live", id: "live", href: `/?${query(run.name, { places: run.places, kind: run.kind ?? "" })}` }, "Check it live now"), `A real check of the name ${run.name}${run.kind ? ` as “${run.kind}”` : ""}, with ${run.paidCalls} limited lookups. `, ...(run.kind
      ? ["Nothing in it was made to fail. ", ...(run.lines.every((l) => l.type !== "check" || l.result.cached) ? ["Its six checks were saved from an earlier check of the name; the sites were looked for and searched in this run. "] : []), ...others.map((k) => el("a", { href: k.path }, `See the same name as “${k.kind}”`))]
      : run.failureSwitch ? [`We made ${run.failureSwitch.split(":")[0]} fail on purpose, to show the switch to another service. Everything else is what the services answered.`]
      : ["Nothing in it was made to fail: a service that refused did so by itself, and the next one took over. ", el("a", { href: "/caused-failure" }, "See a run where we made a service fail on purpose")]));
    for (const line of run.lines) showLine(line, run.name, others);
  } catch {
    saved.replaceChildren("The saved run could not be loaded. ", el("a", { href: "/" }, "Check a name live"));
  }
}

// The address is the one at which this page runs.
get("agents-call").textContent = `curl "${location.origin}/api/check?name=Marrow&places=github.com"`;

void showWho().catch(() => {}); // without them the sentences stand without names
if (beganAtRun) void showSavedRun(location.pathname);
else {
  const asked = new URLSearchParams(location.search);
  if (["name", "names", "kind", "places"].some((key) => asked.has(key))) {
    touched = true;
    input.value = asked.get("names")?.replaceAll(",", ", ") ?? asked.get("name") ?? "";
    kindInput.value = asked.get("kind") ?? "";
    placesInput.value = asked.get("places") ?? "";
    if (placesInput.value) get<HTMLDetailsElement>("by-hand").open = true;
  }
  if (touched && input.value) form.requestSubmit();
  // Without it the form still works.
  else void showSavedComparison().then(openCompared).catch(() => { get("compared").hidden = true; });
}
if (document.readyState === "complete") setTimeout(holdRuns, 500);
else addEventListener("load", () => setTimeout(holdRuns, 500));
