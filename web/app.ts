import type {
  CallRow, CheckId, CheckResult, DomainFact, FactsOf, Link, MeaningsFollowUp, Part, PlaceResult, RanRow, RepoFollowUp, SearchRow, VariantsFollowUp,
} from "../src/facts.ts";
import { NameError, parseNames } from "../src/names.ts";
import { parsePlaces, PlacesError, READY_SETS } from "../src/places.ts";
import type { Attempt } from "../src/reliability.ts";
import type { FullAnswer, FullShortlist, ShortlistLine, StreamLine } from "../src/server.ts";
import type { Cost } from "../src/shortlist.ts";
import type { Cell } from "../src/verdict.ts";

const TITLES: Record<CheckId, string> = {
  domains: "Domains", legal: "Registered firms", encyclopedia: "Encyclopedia", companies: "Companies", code: "Code projects", web: "Web mentions",
};
/** A state is always a word; its colour only repeats the word. */
type State = "strong" | "weak" | "free" | "unknown" | "plain";
const LEVELS: Record<"strong" | "clash" | "note", [string, State]> = {
  strong: ["Strong holder", "strong"], clash: ["Weak holder", "weak"], note: ["Note", "plain"],
};
const CELLS: Record<Cell["state"], [string, State]> = {
  ...LEVELS, free: ["Free", "free"], none: ["No holder found", "free"], unknown: ["Could not check", "unknown"],
};
const RESTING: [string, State] = ["Resting, not checked", "unknown"];
const VERDICTS: Record<string, State> = { Avoid: "strong", Crowded: "weak", Clear: "free" };
const MOST_SHOWN = 5;

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const form = get<HTMLFormElement>("form");
const input = get<HTMLInputElement>("name");
const placesInput = get<HTMLInputElement>("places");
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
const item = (...children: (Node | string)[]) => el("li", {}, ...children);
const word = (text: string, state: State) => el("span", { class: `word is-${state}` }, text);
const quiet = (text: string) => el("p", { class: "quiet" }, text);
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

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
const domainRow = (d: DomainFact) => item(link(d.domain, d.url), ": ", ...(
  d.state === "free" ? [word("free", "free"), price(d)]
  : d.state === "held" ? [word("cannot be registered", "weak")]
  : [word("could not check", "unknown")]));
const nearNames = (n: number) => (n > 0 ? [quiet(n === 1 ? "1 result with another name was left out." : `${n} results with other names were left out.`)] : []);
const linkRow = (l: Link) => item(link(l.title, l.url));

/** What each tile shows when its check was answered. */
const BODIES: { [Id in CheckId]: (facts: FactsOf[Id]) => Node[] } = {
  domains: ({ domains }) => [el("ul", {}, ...domains.map(domainRow))],
  legal: ({ entities, total, read }) => [
    ...(entities.length ? list(entities, (e) => item(link(e.name, e.url), ` ${e.country}, ${e.active ? "active" : "inactive"}`)) : [el("p", {}, "No firm with exactly this name.")]),
    ...(total > entities.length ? [quiet(`${total} registered names contain it${read < total ? `; the first ${read} were read` : ""}.`)] : []),
  ],
  encyclopedia: ({ entry }) => entry
    ? [el("p", {}, link(entry.title, entry.url), entry.description ? `: ${entry.description}` : ""), ...(entry.kind === "common" ? [quiet("A common word with several meanings.")] : [])]
    : [el("p", {}, "No entry with this title.")],
  companies: ({ companies, nearNames: near }) => [
    ...(companies.length ? list(companies, (c) => item(`${c.name}, `, link(c.domain, c.url))) : [el("p", {}, "No company with this name.")]), ...nearNames(near),
  ],
  code: ({ repos, account, nearNames: near }) => [
    ...(repos.length ? list(repos, (r) => item(link(r.path, r.url))) : account ? [el("p", {}, "Account ", link(account.title, account.url))] : [el("p", {}, "No project with this name.")]),
    ...nearNames(near),
  ],
  web: ({ site, mentions, nearNames: near }) => [
    ...(site ? [el("p", {}, "Website: ", link(site.title, site.url))] : []),
    ...(mentions.length ? list(mentions, linkRow) : [el("p", {}, "No page that names it.")]), ...nearNames(near),
  ],
};

function tile(id: CheckId): HTMLElement {
  return tiles.querySelector<HTMLElement>(`[data-check="${id}"]`)!;
}
function placeTile(place: string): HTMLElement {
  return placeTiles.querySelector<HTMLElement>(`[data-place="${CSS.escape(place)}"]`)!;
}
function newTile(title: string, attributes: Record<string, string>): HTMLElement {
  return el("article", { class: "tile", "data-state": "waiting", ...attributes },
    el("header", {}, el("h3", {}, title), el("span", { class: "time quiet" })),
    el("p", { class: "state" }, word("Waiting", "plain")),
    el("div", { class: "body" }),
    el("div", { class: "found" }, el("h4", {}, "How it was found"), el("ol", { class: "trail" })));
}

function showPlace(result: PlaceResult): void {
  const node = placeTile(result.place);
  node.dataset.state = result.state;
  node.querySelector(".time")!.textContent = result.cached ? "saved answer" : seconds(result.ms);
  const state = node.querySelector(".state")!;
  const body = node.querySelector(".body")!;
  if (result.state === "failed") {
    const again = el("button", { type: "button", class: "small" }, "Try again");
    // Good answers are saved, so this only asks again for what failed.
    again.addEventListener("click", () => form.requestSubmit());
    state.replaceChildren(word(...(result.resting ? RESTING : CELLS.unknown)));
    body.replaceChildren(el("p", {}, `Reason: ${result.why}.`), ...(result.resting ? [] : [again]));
  } else {
    state.replaceChildren(word(result.page ? "Page found" : "No page found", "plain"));
    body.replaceChildren(...(result.page ? [el("p", {}, link(result.page.title, result.page.url))] : []));
  }
}

function showCheck(result: CheckResult): void {
  const node = tile(result.id);
  const answered = result.state === "answered";
  node.dataset.state = result.state;
  node.querySelector(".time")!.textContent = result.cached ? "saved answer" : seconds(result.ms);
  node.querySelector(".body")!.replaceChildren(...(answered
    ? (BODIES[result.id] as (facts: unknown) => Node[])(result.facts)
    : [el("p", {}, `Reason: ${result.why}.`)]));
  node.querySelector(".state")!.replaceChildren(word(...(answered ? ["Answered", "plain"] as [string, State] : result.resting ? RESTING : CELLS.unknown)));
  const waiting = tiles.querySelectorAll('[data-state="waiting"]').length;
  if (waiting > 0) get("verdict").textContent = `Checking, ${6 - waiting} of 6 done`;
}

function showMeanings(result: MeaningsFollowUp): void {
  const body = tile("encyclopedia").querySelector(".body")!;
  if (result.state === "failed") return void body.append(el("p", {}, word("Could not check", "unknown"), `: the list of meanings could not be read. Reason: ${result.why}.`));
  if (!result.page) return;
  if (result.shown.length === 0) return void body.append(quiet("No company or product is listed there."));
  body.append(
    el("h4", {}, "Who is listed with this name"),
    el("ul", {}, ...result.shown.map((m) => item(
      m.url ? link(m.title, m.url) : m.title,
      m.description && `${m.description.startsWith("(") ? " " : ", "}${m.description}`,
      m.past ? el("span", { class: "quiet" }, " (former or dated)") : "",
    ))),
  );
  if (result.more > 0) body.append(el("p", { class: "quiet" }, `and ${result.more} more on `, link(result.page.title, result.page.url)));
}

function showRepo(repo: RepoFollowUp): void {
  const text = repo.state === "answered"
    ? `${repo.path}: ${repo.stars.toLocaleString("en")} stars, last changed ${repo.pushedAt.slice(0, 10)}, ${repo.archived ? "archived" : repo.life}`
    : `${repo.path}: ${repo.why}`;
  tile("code").querySelector(".body")!.append(quiet(text));
}

const free = new Map<string, DomainFact>();
function showFree(domains: DomainFact[], none = ""): void {
  for (const d of domains) if (d.state === "free") free.set(d.domain, d);
  const rows = [...free.values()].map(domainRow);
  if (none) rows.push(item(none));
  get("free").hidden = rows.length === 0;
  get("free-list").replaceChildren(...rows);
}
function showVariants(result: VariantsFollowUp): void {
  if (result.state === "failed") showFree([], `Other names were not checked: ${result.why}.`);
  else showFree(result.free, result.free.length ? "" : `None of these is confirmed free: ${result.tried.join(", ")}.`);
}

/** The tile that tells the story of a part. Places have tiles of their own. */
const TILE_OF: Record<Exclude<Part, "places" | "readback">, CheckId> = {
  domains: "domains", variants: "domains", legal: "legal", encyclopedia: "encyclopedia", meanings: "encyclopedia", companies: "companies", code: "code", repo: "code", web: "web",
};
const FOLLOW_UPS: Partial<Record<Part, string>> = {
  variants: "Follow-up, because .com cannot be registered",
  meanings: "Follow-up, the page that lists what the name means",
  repo: "Follow-up, details of the top project",
};

const plain = (outcome: string) => outcome.replaceAll("_", " ");
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB");
const route = (routeId: string) => el("code", {}, routeId);

/** One line per try, with the wait before it. Only tries that happened are in the record. */
function tryLines(attempts: Attempt[]): Node[] {
  return attempts.map((a, i) => {
    const wait = a.waitedMs > 0 ? `Waited ${seconds(a.waitedMs)}. ` : "";
    const result = a.outcome === "ok" ? "answered" : `${plain(a.outcome)}${a.status ? ` (${a.status})` : ""}`;
    return item(`${wait}Try ${i + 1}: ${result} after ${seconds(a.ms)}`);
  });
}

function searchLines(row: SearchRow): Node[] {
  const lines: Node[] = [];
  if (row.source === "kept") lines.push(item(`Route kept from the router search at ${clock(row.searchedAt)}; plans last 10 minutes`));
  if (row.servicesFound.length > 0) {
    lines.push(item(`${row.source === "live" ? "Live router search" : "That search"} found ${row.servicesFound.length} services: ${row.servicesFound.join(", ")}`));
  }
  if (row.attempts.some((a) => a.outcome !== "ok")) lines.push(...tryLines(row.attempts));
  if (row.pinnedBecause) lines.push(item(`Not found by search (${row.pinnedBecause}), so our written-down route is used`));
  row.picked.forEach((p, i) => lines.push(item(`${i === 0 ? "Picked" : "Second choice"} `, route(p.routeId), `: ${p.why}`)));
  return lines;
}

function callLines(row: CallRow): Node[] {
  if (row.source === "saved") return [item(`Saved answer from ${row.service}. Nothing was searched or called in this run`)];
  if (row.source === "shared") return [item(`Another check of this name was already asking${row.service && ` ${row.service}`}; its answer is used here`)];
  const last = row.note && row.attempts.at(-1)?.outcome === "ok" ? [item(row.note)] : [];
  const found = row.outcome === "ok" && row.status === 404 ? [item("404 here is a real nothing found")] : [];
  return [item(`Asked ${row.service}`), ...tryLines(row.attempts), ...last, ...found];
}

function showRan(row: RanRow): void {
  const trail = (row.part === "places" ? placeTile(row.place!) : tile(TILE_OF[row.part])).querySelector(".trail")!;
  const followUp = FOLLOW_UPS[row.part];
  if (followUp && !trail.querySelector(`[data-part="${row.part}"]`)) trail.append(el("li", { "data-part": row.part, class: "follow-up" }, followUp));
  trail.append(...(row.step === "search" ? searchLines(row) : callLines(row)));

  const result: (Node | string)[] = row.step === "call"
    ? [[row.outcome === "ok" ? "ok" : plain(row.outcome), row.status, row.note && `(${row.note})`].filter(Boolean).join(" ")]
    : [`${row.servicesFound.length} services found. ${row.pinnedBecause ?? ""} Passed over:`,
      el("ul", {}, ...row.passedOver.map((p) => item(route(p.routeId), ` ${p.why}`)))];
  const cells: [string, (Node | string)[]][] = [
    ["For", [row.place ?? row.part]],
    ["Step", [row.step === "search" ? "find a route" : "call it"]],
    ["Route", row.step === "search" ? row.picked.map((p) => el("div", {}, route(p.routeId))) : [route(row.routeId)]],
    ["Source", [row.step === "search" && row.pinnedBecause ? "pinned" : row.source]],
    ["Result", result],
    ["Time", [seconds(row.ms)]],
    ["Tries", [String(row.attempts.length)]],
  ];
  get("ran").hidden = false;
  get("ran-rows").append(el("tr", {}, ...cells.map(([head, content]) => el("td", { "data-head": head }, ...content))));
}

/** Once all is judged, each tile says the strongest thing found in it. */
function showStates({ verdict, checks }: FullAnswer): void {
  for (const id of Object.keys(TITLES) as CheckId[]) {
    const result = checks[id];
    const resting = result.state === "failed" && result.resting;
    tile(id).querySelector(".state")!.replaceChildren(word(...(resting ? RESTING : CELLS[verdict.cells[id].state])));
  }
}

function showAnswer(answer: FullAnswer): void {
  const { verdict } = answer;
  showStates(answer);
  get("verdict").textContent = verdict.line;
  get("verdict").className = `verdict is-${verdict.label ? VERDICTS[verdict.label] : "unknown"}`;
  get("reasons").replaceChildren(...verdict.reasons.map((r) =>
    item(word(...LEVELS[r.level]), `: ${r.text}. `, link("Source", r.source))));
  const missing = get("missing");
  const resting = [
    ...Object.values(answer.checks).filter((c) => c.state === "failed" && c.resting).map((c) => TITLES[c.id]),
    ...(answer.places ?? []).filter((p) => p.state === "failed" && p.resting).map((p) => p.place),
  ];
  const broken = verdict.missing.filter((m) => !resting.includes(TITLES[m.check]));
  missing.hidden = broken.length + resting.length === 0;
  missing.replaceChildren(
    ...(broken.length ? [
      el("p", {}, word("Could not check", "unknown"), ", so the verdict may change:"),
      el("ul", {}, ...broken.map((m) => item(`${TITLES[m.check]}: ${m.why}`))),
    ] : []),
    ...(resting.length ? [el("p", {}, word("Resting", "unknown"), ` until midnight UTC: ${resting.join(", ")}. Our own limit for paid searches is reached. The free checks still ran, and the verdict may change.`)] : []),
  );
  get("not-checked").hidden = false;
  get("not-checked-list").replaceChildren(...verdict.notChecked.map((text) => item(text)));
}

function showLine(line: StreamLine): void {
  switch (line.type) {
    case "check":
      showCheck(line.result);
      if (line.result.id === "domains" && line.result.state === "answered") showFree((line.result.facts as FactsOf["domains"]).domains);
      break;
    case "meanings": return showMeanings(line.result);
    case "repo": return showRepo(line.result);
    case "variants": return showVariants(line.result);
    case "place": return showPlace(line.result);
    case "ran": return showRan(line.row);
    case "done": return showAnswer(line.answer);
    case "error": throw new Error(line.error);
  }
}

/** Takes away whatever an earlier check or shortlist has left on the page. */
function clear(): void {
  free.clear();
  for (const id of ["cost", "shortlist", "side", "outcome", "chosen", "free", "missing", "not-checked", "ran"]) get(id).hidden = true;
  for (const node of [tiles, placeTiles, ...["order", "side-head", "side-rows", "reasons", "ran-rows", "free-list"].map((id) => get(id))]) node.replaceChildren();
}

function reset(places: string[]): void {
  clear();
  get("outcome").hidden = false;
  get("verdict").textContent = "Checking, 0 of 6 done";
  get("verdict").className = "verdict";
  tiles.replaceChildren(...(Object.keys(TITLES) as CheckId[]).map((id) => newTile(TITLES[id], { "data-check": id })));
  get("chosen").hidden = places.length === 0;
  placeTiles.replaceChildren(...places.map((place) => newTile(place, { "data-place": place })));
}

/** Hands over each line of a streamed answer as it arrives. */
async function readStream<Line extends { type: string }>(address: string, show: (line: Line) => void): Promise<void> {
  const response = await fetch(address, { headers: { accept: "application/x-ndjson" } });
  if (!response.ok || !response.body) throw new Error(((await response.json()) as { error: string }).error);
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
  if (!finished) throw new Error("The connection closed before the check was done. Check again.");
}
function problemText(error: unknown): string {
  const known = error instanceof Error && !(error instanceof TypeError) && !(error instanceof SyntaxError);
  return known ? error.message : "The server could not be reached. Check your connection and try again.";
}

function cell(name: string, [text, state]: [string, State], detail: string, source: string | null): HTMLElement {
  return el("td", { "data-head": name }, word(text, state), detail, ...(source ? [detail ? ". " : "", link("Source", source)] : []));
}

function showShortlist({ names, why, notChecked }: FullShortlist, places: string[]): void {
  const whole = (name: string) => el("a", { href: `/?${query(name, places)}` }, name);
  get("why").textContent = why;
  get("order").replaceChildren(...names.map((n) => item(
    whole(n.name), ": ", word(n.line, n.label ? VERDICTS[n.label]! : "unknown"),
    ...n.missing.map((m) => el("p", { class: "quiet" }, `Could not check ${TITLES[m.check].toLowerCase()}: ${m.why}`)),
  )));
  get("side-head").replaceChildren(el("tr", {}, el("th", { scope: "col" }, "Check"), ...names.map((n) => el("th", { scope: "col" }, whole(n.name)))));
  const row = (title: string, cells: HTMLElement[]) => el("tr", {}, el("th", { scope: "row" }, title), ...cells);
  get("side-rows").replaceChildren(
    ...(Object.keys(TITLES) as CheckId[]).map((id) => row(TITLES[id], names.map((n) => cell(n.name, CELLS[n.cells[id].state], n.cells[id].text, n.cells[id].source)))),
    ...places.map((place) => row(place, names.map((n) => {
      const found = n.places!.find((p) => p.place === place)!;
      if (found.state === "failed") return cell(n.name, CELLS.unknown, found.why, null);
      return cell(n.name, [found.page ? "Page found" : "No page found", "plain"], found.page?.title ?? "", found.page?.url ?? null);
    }))),
  );
  get("side").hidden = false;
  get("not-checked").hidden = false;
  get("not-checked-list").replaceChildren(...notChecked.map((text) => item(text)),
    ...(places.length ? [item("Places come from a web search index, not from each site's own list. \"No page found\" does not mean that nobody uses the name there.")] : []));
}

async function compare(names: string[], places: string[]): Promise<void> {
  button.disabled = true;
  clear();
  get("shortlist").hidden = false;
  get("why").textContent = `Checking ${names.length} names, 0 done`;
  try {
    await readStream<ShortlistLine>(`/api/shortlist?${listQuery(names, places)}`, (line) => {
      if (line.type === "error") throw new Error(line.error);
      if (line.type === "done") return showShortlist(line.shortlist, places);
      get("why").textContent = `Checking ${line.of} names, ${line.done} done`;
      get("order").append(item(`${line.name}: ${line.line}`));
    });
  } catch (error) {
    get("why").textContent = problemText(error);
  } finally {
    button.disabled = false;
  }
}

/** Says what a shortlist may cost. It starts at once only when it costs nothing. */
async function offer(names: string[], places: string[]): Promise<void> {
  button.disabled = true;
  clear();
  const start = get<HTMLButtonElement>("start");
  start.hidden = true;
  try {
    const response = await fetch(`/api/shortlist/cost?${listQuery(names, places)}`);
    const cost = (await response.json()) as Cost & { error?: string };
    if (!response.ok) throw new Error(cost.error);
    if (cost.paid === 0) return await compare(names, places);
    get("cost-text").textContent = cost.text;
    start.hidden = !cost.enough;
    start.onclick = () => void compare(names, places);
  } catch (error) {
    get("cost-text").textContent = problemText(error);
  } finally {
    button.disabled = false;
  }
  get("cost").hidden = false;
}

async function check(name: string, places: string[]): Promise<void> {
  button.disabled = true;
  reset(places);
  try {
    await readStream<StreamLine>(`/api/check?${query(name, places)}`, showLine);
  } catch (error) {
    get("verdict").textContent = problemText(error);
    for (const node of document.querySelectorAll('.tile[data-state="waiting"]')) node.remove();
    if (placeTiles.childElementCount === 0) get("chosen").hidden = true;
  } finally {
    button.disabled = false;
  }
}

const withPlaces = (places: string[]) => (places.length ? `&places=${places.map(encodeURIComponent).join(",")}` : "");
const query = (name: string, places: string[]) => `name=${encodeURIComponent(name)}${withPlaces(places)}`;
const listQuery = (names: string[], places: string[]) => `names=${names.map(encodeURIComponent).join(",")}${withPlaces(places)}`;

/** What a field holds, or null after saying what is wrong with it. Nothing is sent then. */
function read<T>(field: HTMLInputElement, parse: (text: string) => T): T | null {
  const problem = get(`${field.id}-error`);
  problem.textContent = "";
  field.removeAttribute("aria-invalid");
  try {
    return parse(field.value);
  } catch (error) {
    if (!(error instanceof PlacesError) && !(error instanceof NameError)) throw error;
    problem.textContent = error.message;
    field.setAttribute("aria-invalid", "true");
    field.focus();
    return null;
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (button.disabled) return;
  const places = read(placesInput, parsePlaces);
  const names = read(input, parseNames)?.map((name) => name.display);
  if (!places || !names) return;
  const [only] = names;
  if (names.length === 1) {
    history.replaceState(null, "", `?${query(only!, places)}`);
    void check(only!, places);
  } else {
    history.replaceState(null, "", `?${listQuery(names, places)}`);
    void offer(names, places);
  }
});

for (const [title, sites] of Object.entries(READY_SETS)) {
  const add = el("button", { type: "button", class: "small", title: sites.join(", ") }, title);
  add.addEventListener("click", () => {
    const typed = placesInput.value.split(/[\s,;]+/).filter(Boolean);
    placesInput.value = [...new Set([...typed, ...sites])].join(", ");
    read(placesInput, parsePlaces);
  });
  get("sets").append(add);
}

const asked = new URLSearchParams(location.search);
input.value = asked.get("names")?.replaceAll(",", ", ") ?? asked.get("name") ?? "";
placesInput.value = asked.get("places") ?? "";
if (input.value) form.requestSubmit();
