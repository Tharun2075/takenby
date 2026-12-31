import assert from "node:assert/strict";
import { test } from "node:test";
import type { Answer, CallRow, MeaningsFollowUp } from "../src/facts.ts";
import { type Meaning, readItem, readMeanings } from "../src/meanings.ts";
import { parseName } from "../src/names.ts";
import { FEW_USES, judge } from "../src/verdict.ts";
import { noCodeSearch, pages, reply, type Sent, setup } from "./helpers.ts";

const summary = (title: string, type: "disambiguation" | "standard", description = "") => reply(200, {
  type, title, description, extract: "", content_urls: { desktop: { page: `https://en.wikipedia.org/wiki/${title}` } },
});
const isList = (s: Sent) => s.route_id.includes("/page/html/");
const isSummary = (s: Sent) => s.route_id.includes("/page/summary/");

/** A check of a name nobody else holds, whose plain page is as given. */
function check(name: string, options: { type?: "disambiguation" | "standard"; description?: string; list?: (s: Sent) => unknown } = {}) {
  const { checker, sent } = setup({ override: (s) =>
    isSummary(s) ? summary(name, options.type ?? "disambiguation", options.description) : isList(s) ? options.list?.(s) : undefined });
  return checker.check(parseName(name)).then((answer) => ({ answer, sent, verdict: judge(answer) }));
}
const meanings = (answer: Answer) => {
  const result = answer.followUps.meanings;
  assert.equal(result?.state, "answered", JSON.stringify(result));
  return result as Extract<MeaningsFollowUp, { state: "answered" }>;
};
const list = (...items: string[]) => `<html><body><meta property="mw:PageProp/disambiguation"/><ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul></body></html>`;
const titles = (all: Meaning[]) => all.map((m) => m.title);

test("M1 the recorded Hudson page gives the software and the companies, not people or places", async () => {
  const all = readMeanings(pages.Hudson!, "Hudson")!;
  assert.deepEqual(titles(all).slice(0, 5), ["Hudson (software)", "Hudson Soft", "Hudson Boatworks", "Hudson Foods Company", "Hudson Group"]);
  assert.equal(all[0]!.description, "a continuous integration tool");
  assert.equal(all[0]!.url, "https://en.wikipedia.org/wiki/Hudson_(software)");
  assert.doesNotMatch(titles(all).join(), /surname|given name|New York|Bay|River|Institute|McMillian|Renegades|station/);

  const { answer, verdict, sent } = await check("Hudson");
  assert.equal(meanings(answer).shown.length, 5);
  assert.equal(meanings(answer).more, all.length - 5);
  assert.equal(verdict.reasons.find((r) => r.level === "strong")!.text, "Hudson (software), a continuous integration tool");
  assert.equal(sent.filter((s) => s.route_id.startsWith("wikipedia")).length, 2, "one check asks the encyclopedia twice at most");
});

test("M1 other recorded pages name the company and the product", () => {
  assert.deepEqual(titles(readMeanings(pages.Micropolis!, "Micropolis")!), ["Micropolis Corporation", "Micropolis (video game)"]);
  assert.deepEqual(titles(readMeanings(pages.Kik!, "Kik")!), ["Kik (app)", "KiK"]);
});

test("M1 the list is found by a live router search and is in the record", async () => {
  const { answer } = await check("Hudson");
  const rows = answer.ran.filter((r) => r.part === "meanings");
  assert.deepEqual(rows.map((r) => [r.step, r.source]), [["search", "live"], ["call", "live"]]);
  assert.equal((rows[1] as CallRow).routeId, "wikipedia:get:/page/html/{title}");
});

test("M2 a former or dated meaning is a note, and one that does not say is a clash", async () => {
  const item = (text: string) => readItem(text, "", "Acme")!;
  for (const text of [
    "Acme Software, a former software company", "Acme (browser), a defunct web browser", "Acme Motor Company, 1909, (merged in 1954 with another)",
    "Acme (2005 video game), a puzzle", "Acme (car), a car brand manufactured 1906–1925", "Acme, a web browser, now known as Other", "Acme, a 1960s computer",
  ]) assert.equal(item(text).past, true, text);
  for (const text of [
    "Acme Software, a software company", "Acme, a software company founded in 2009", "Acme, a web browser first released in 2004", "Acme, a boat manufacturer (1981 to present)",
    "Acme, a software company founded by former bank employees", "Acme, a closed-source messaging app", "Acme, an app now owned by a bank",
  ]) assert.equal(item(text).past, false, text);

  const { verdict } = await check("Hudson");
  assert.ok(!verdict.reasons.some((r) => r.text.includes("Hudson Soft")), "beside a strong holder it stays in the tile");
  const old = (await check("Zuvaqen", { list: () => reply(200, list("Zuvaqen (browser), a defunct web browser")) })).verdict.reasons.find((r) => r.text.includes("defunct"))!;
  assert.equal(old.level, "note");
  assert.match(old.text, /^Listed as former or dated/);
  assert.ok(verdict.reasons.every((r) => !/\b(active|alive|living)\b/.test(r.text)), "we never say that a meaning is active");
});

test("M2 what clashes: technology, or any holder with exactly this name", async () => {
  const { verdict } = await check("Acme", { list: () => reply(200, list("Acme Cloud, a cloud hosting company", "Acme (company), a maker of boats", "Acme Drug, a pharmacy chain")) });
  const level = (title: string) => verdict.reasons.find((r) => r.text.startsWith(title))?.level;
  assert.deepEqual([level("Acme Cloud"), level("Acme (company)"), level("Acme Drug")], [undefined, "clash", undefined], "a longer name is not the name");
});

test("M3 a page with no company or product meaning adds nothing", async () => {
  const items = [
    "Acme (surname)", "Acme, Ohio, a town in the US", "Acme (song), by a band", "Acme (film), a film about a software company", "Acme logic, a software paradigm",
    "Acme, a character in a video game", "Acme Corporation, a fictional company in cartoons", "Acme Corp, an arms maker in the video game series Other",
    "Acme, LLC v. Smith, a court case", "Acme (cheese), a type of dairy product", "Acmeville, a software company", "Acme-bolt, a tool company", "The Acme, a software company",
  ];
  assert.deepEqual(readMeanings(list(...items), "Acme"), []);
  // The recorded answers for a free name belong to "Zuvaqen".
  const { answer, verdict } = await check("Zuvaqen", { list: () => reply(200, list(...items.map((i) => i.replaceAll("Acme", "Zuvaqen")))) });
  assert.deepEqual([meanings(answer).shown, meanings(answer).more], [[], 0]);
  assert.deepEqual(verdict.reasons.map((r) => r.text), ["A common word with several meanings, so it is hard to own"]);
  assert.equal(verdict.label, FEW_USES, "the word itself is the only exact use");
});

test("a holder without a page of its own is still named, with the list as its source", async () => {
  const { verdict } = await check("Acme", { list: () => reply(200, list("Acme, a mobile app")) });
  const reason = verdict.reasons.find((r) => r.text === "Acme, a mobile app")!;
  assert.deepEqual([reason.level, reason.source], ["strong", "https://en.wikipedia.org/wiki/Acme"]);
});

test("one holder counts once when its page is also the plain page", async () => {
  const { verdict } = await check("Acme", { type: "standard", description: "a software company", list: () =>
    reply(200, list(`<a rel="mw:WikiLink" href="./Acme">Acme</a>, a software company`, `<a rel="mw:WikiLink" href="./Acme_(game)">Acme (game)</a>, a video game`)) });
  assert.deepEqual(verdict.reasons.filter((r) => r.check === "encyclopedia").map((r) => r.level), ["strong", "clash"]);
});

test("page titles that differ only in capitals are different holders", async () => {
  const { verdict } = await check("Kik");
  assert.ok(verdict.reasons.some((r) => r.level === "clash" && r.text === "KiK, a textile discounter based in Bönen, Germany"));
});

test("an entry that the web search found too is one strong holder, and says what it is", async () => {
  const { checker } = setup({ override: (s) =>
    isSummary(s) ? summary("Kik", "disambiguation")
    : s.route_id.startsWith("exa") && !s.body.includeDomains ? reply(200, { results: [{ title: "Kik (app) - Wikipedia", url: "https://en.wikipedia.org/wiki/Kik_(app)" }] })
    : undefined });
  const { reasons, cells } = judge(await checker.check(parseName("Kik")));
  assert.deepEqual(reasons.filter((r) => r.text.includes("Kik (app)")).map((r) => [r.level, r.check, r.text]),
    [["strong", "encyclopedia", "Kik (app), instant messenger application for smartphones"]]);
  assert.equal(cells.encyclopedia.state, "strong");
});

test("M4 no second page is normal: nothing missing, nothing said", async () => {
  const { answer, verdict, sent } = await check("Zuvaqen", { type: "standard", description: "a kind of moss" });
  assert.equal(sent.find(isList)!.path_params.title, "Zuvaqen_(disambiguation)");
  assert.deepEqual(answer.followUps.meanings, { state: "answered", page: null, shown: [], more: 0 });
  assert.deepEqual([verdict.missing, verdict.restsOn, verdict.label], [[], 6, FEW_USES]);
});

test("M4 a page that only leads back is no list, and one that leads elsewhere was not read", async () => {
  const moved = (title: string) => () => {
    const url = `/w/rest.php/v1/page/${title}/html?redirect=no`;
    return reply(307, `<!doctype html><title>Redirect</title><a href="${url}">${url}</a>`);
  };
  const back = await check("Acme", { type: "standard", description: "a word", list: moved("Acme") });
  assert.equal(meanings(back.answer).page, null);
  const away = await check("Acme", { type: "standard", description: "a word", list: moved("Other") });
  assert.equal(away.answer.followUps.meanings?.state, "failed");
});

test("M5 429 twice, then the honest message, and the verdict does not say Clear", async () => {
  const { answer, sent, verdict } = await check("Zuvaqen", { list: () => reply(429, "too many requests") });
  assert.equal(sent.filter(isList).length, 2);
  const row = answer.ran.find((r) => r.step === "call" && r.part === "meanings")!;
  assert.deepEqual(row.attempts.map((a) => a.status), [429, 429]);
  assert.ok(row.attempts[1]!.waitedMs > 0);
  assert.equal(answer.checks.encyclopedia.state, "answered");
  assert.equal(answer.followUps.meanings?.state, "failed");
  // The second way, a search by another service, was asked next and found nothing, which proves nothing.
  assert.ok(answer.ran.some((r) => r.step === "call" && r.part === "meanings" && r.switchedFrom === "wikipedia" && r.outcome === "unreadable"));
  assert.match(verdict.missing[0]!.why, /list of meanings could not be read/);
  assert.deepEqual([verdict.label, verdict.restsOn], [null, 5]);
});

test("M5 one 429 is waited out", async () => {
  let asked = 0;
  const { answer } = await check("Hudson", { list: () => (++asked === 1 ? reply(429, "too many requests") : undefined) });
  assert.equal(meanings(answer).shown[0]!.title, "Hudson (software)");
});

test("M6 a hostile item is plain text without a link", () => {
  const hostile = [
    `<a rel="mw:WikiLink" href="javascript:alert(1)">Acme</a>, a software company<script>alert(2)</script>`,
    `<a rel="mw:WikiLink" href="https://evil.example/">Acme Cloud</a>, a cloud <img src=x onerror=alert(3)>company, &lt;script&gt;alert(4)&lt;/script&gt;`,
    `<a rel="mw:WikiLink" href="./..//evil.example/x">Acme Web</a>, a web browser`,
    `<a rel="mw:WikiLink" href="./Acme_App?action=edit&amp;redlink=1">Acme App</a>, a mobile app`,
  ];
  const all = readMeanings(list(...hostile), "Acme")!;
  assert.equal(all.length, 4);
  assert.deepEqual(all.map((m) => m.url), [null, null, null, null]);
  assert.equal(all.find((m) => m.title === "Acme")!.description, "a software company");
  assert.doesNotMatch(JSON.stringify(all), /alert\([123]\)|onerror|javascript:/);
  assert.match(all.find((m) => m.title === "Acme Cloud")!.description, /<script>alert\(4\)/, "text that looks like markup stays text");
});

test("M7 who holds the name comes first, domains after, remarks last", async () => {
  const { checker } = setup();
  const { reasons } = judge(await checker.check(parseName("Linear")));
  const order = reasons.map((r) => r.check);
  const firstDomain = order.indexOf("domains");
  assert.ok(firstDomain > 0);
  for (const id of ["companies", "legal", "code"] as const) assert.ok(order.lastIndexOf(id) >= 0 && order.indexOf(id) < firstDomain, id);
  assert.ok(!reasons.some((r) => r.level === "note"), "remarks stay in their tiles beside a strong holder");
});

test("M8 a clear answer is said clearly, and an unclear one is not", async () => {
  const answer = await setup().checker.check(parseName("Linear"));
  const { reasons } = judge(answer);
  assert.ok(reasons.some((r) => r.text === "linear.com cannot be registered"));
  assert.doesNotMatch(JSON.stringify(reasons), /not confirmed|linear\.com cannot be registered and has/);
  assert.ok(reasons.some((r) => r.text.startsWith("linear.app cannot be registered and has a website; ")), "a website answers there");
  assert.ok(!reasons.some((r) => r.text.includes("linear.in")), ".in is never clear, so it is not asked");
});

test("M9 a failed look at GitHub is not in the verdict's reason", async () => {
  const answer = await setup({ override: noCodeSearch }).checker.check(parseName("Linear")); // the recorded answer is a 403
  assert.equal(answer.followUps.repo?.state, "failed");
  const { reasons, cells } = judge(answer);
  assert.ok(!reasons.some((r) => r.check === "code"), "a project without known stars says nothing beside a strong holder");
  assert.match(cells.code.text, /^linear\/linear is a code project with this name; .*not available right now/);
  assert.equal(cells.code.source, "https://github.com/linear/linear");
});
