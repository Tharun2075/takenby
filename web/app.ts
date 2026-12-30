import type { CheckId, CheckResult, DomainFact, FactsOf, Link, RanRow, RepoFollowUp, VariantsFollowUp } from "../src/facts.ts";
import type { FullAnswer, StreamLine } from "../src/server.ts";

const TITLES: Record<CheckId, string> = {
  domains: "Domains", legal: "Registered firms", encyclopedia: "Encyclopedia", companies: "Companies", code: "Code projects", web: "Web mentions",
};
const LEVELS = { strong: "Strong clash", clash: "Clash", note: "Note" };
const MOST_SHOWN = 5;

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const form = get<HTMLFormElement>("form");
const input = get<HTMLInputElement>("name");
const button = get<HTMLButtonElement>("go");
const tiles = get("tiles");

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
  return `free, $${d.price?.toFixed(2)} ${years}${renewal}${d.premium ? ", premium" : ""}`;
}
const nearNames = (n: number) => (n > 0 ? [quiet(n === 1 ? "1 result with another name was left out." : `${n} results with other names were left out.`)] : []);
const linkRow = (l: Link) => item(link(l.title, l.url));

/** What each tile shows when its check was answered. */
const BODIES: { [Id in CheckId]: (facts: FactsOf[Id]) => Node[] } = {
  domains: ({ domains }) => [el("ul", {}, ...domains.map((d) =>
    item(link(d.domain, d.url), `: ${d.state === "free" ? price(d) : d.state === "held" ? "taken or not confirmed" : "cannot tell"}`)))],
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

function showCheck(result: CheckResult): void {
  const node = tile(result.id);
  const answered = result.state === "answered";
  node.dataset.state = result.state;
  const time = result.cached ? "saved answer" : seconds(result.ms);
  const body = answered
    ? (BODIES[result.id] as (facts: unknown) => Node[])(result.facts)
    : [el("p", {}, `Not checked: ${result.why}.`)];
  node.replaceChildren(
    el("header", {}, el("h3", {}, TITLES[result.id]), el("span", { class: "quiet" }, time)),
    ...body, quiet(`Source: ${result.service}`),
  );
  const waiting = tiles.querySelectorAll('[data-state="waiting"]').length;
  if (waiting > 0) get("verdict").textContent = `Checking, ${6 - waiting} of 6 done`;
}

function showRepo(repo: RepoFollowUp): void {
  const text = repo.state === "answered"
    ? `${repo.path}: ${repo.stars.toLocaleString("en")} stars, last changed ${repo.pushedAt.slice(0, 10)}, ${repo.archived ? "archived" : repo.life}`
    : `${repo.path}: ${repo.why}`;
  tile("code").lastElementChild?.before(quiet(text));
}

const free = new Map<string, DomainFact>();
function showFree(domains: DomainFact[], none = ""): void {
  for (const d of domains) if (d.state === "free") free.set(d.domain, d);
  const rows = [...free.values()].map((d) => item(link(d.domain, d.url), `: ${price(d)}`));
  if (none) rows.push(item(none));
  get("free").hidden = rows.length === 0;
  get("free-list").replaceChildren(...rows);
}
function showVariants(result: VariantsFollowUp): void {
  if (result.state === "failed") showFree([], `Other names were not checked: ${result.why}.`);
  else showFree(result.free, result.free.length ? "" : `None of these is confirmed free: ${result.tried.join(", ")}.`);
}

function showRan(row: RanRow): void {
  const cells: [string, string][] = [
    ["Need", row.need], ["Step", row.step === "search" ? "find a route" : "call it"],
    ["Service and route", row.routeId], ["Chosen by", row.origin === "cache" ? "kept from earlier" : row.origin],
    ["Result", [row.outcome === "ok" ? "ok" : row.outcome.replaceAll("_", " "), row.status ?? "", row.note && `(${row.note})`].filter(Boolean).join(" ")],
    ["Time", seconds(row.ms)], ["Tries", String(row.tries)],
  ];
  get("ran").hidden = false;
  get("ran-rows").append(el("tr", {}, ...cells.map(([head, text]) => el("td", { "data-head": head }, text))));
}

function showAnswer({ verdict }: FullAnswer): void {
  const line = get("verdict");
  line.textContent = verdict.line;
  line.dataset.label = verdict.label ?? "none";
  get("reasons").replaceChildren(...verdict.reasons.map((r) =>
    item(el("span", { class: `level level-${r.level}` }, LEVELS[r.level]), `: ${r.text}. `, link("Source", r.source))));
  const missing = get("missing");
  missing.hidden = verdict.missing.length === 0;
  missing.replaceChildren(
    el("p", {}, "This part is missing, so the verdict may change:"),
    el("ul", {}, ...verdict.missing.map((m) => item(`${TITLES[m.check]}: ${m.why}`))),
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
    case "repo": return showRepo(line.result);
    case "variants": return showVariants(line.result);
    case "ran": return showRan(line.row);
    case "done": return showAnswer(line.answer);
    case "error": throw new Error(line.error);
  }
}

function reset(): void {
  free.clear();
  for (const id of ["free", "missing", "not-checked", "ran"]) get(id).hidden = true;
  for (const id of ["reasons", "ran-rows", "free-list"]) get(id).replaceChildren();
  get("outcome").hidden = false;
  get("verdict").textContent = "Checking, 0 of 6 done";
  delete get("verdict").dataset.label;
  tiles.replaceChildren(...(Object.keys(TITLES) as CheckId[]).map((id) =>
    el("article", { class: "tile", "data-check": id, "data-state": "waiting" }, el("header", {}, el("h3", {}, TITLES[id])), quiet("Waiting for an answer"))));
}

async function check(name: string): Promise<void> {
  button.disabled = true;
  reset();
  let finished = false;
  try {
    const response = await fetch(`/api/check?name=${encodeURIComponent(name)}`, { headers: { accept: "application/x-ndjson" } });
    if (!response.ok || !response.body) throw new Error(((await response.json()) as { error: string }).error);
    let rest = "";
    for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
      const lines = (rest + chunk).split("\n");
      rest = lines.pop()!;
      for (const line of lines) {
        const parsed = JSON.parse(line) as StreamLine;
        showLine(parsed);
        finished ||= parsed.type === "done";
      }
    }
    if (!finished) throw new Error("The connection closed before the check was done. Check the name again.");
  } catch (error) {
    const known = error instanceof Error && !(error instanceof TypeError) && !(error instanceof SyntaxError);
    get("verdict").textContent = known ? error.message : "The server could not be reached. Check your connection and try again.";
    for (const node of tiles.querySelectorAll('[data-state="waiting"]')) node.remove();
  } finally {
    button.disabled = false;
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = input.value.trim();
  history.replaceState(null, "", `?name=${encodeURIComponent(name)}`);
  void check(name);
});

const asked = new URLSearchParams(location.search).get("name");
if (asked) {
  input.value = asked;
  void check(asked);
}
