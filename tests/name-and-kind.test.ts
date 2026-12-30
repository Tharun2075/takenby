/** The encyclopedia's page titled "Name (kind)", with the kind the visitor typed. All names and pages are invented. */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { CallRow, CheckEvent } from "../src/facts.ts";
import { titleKinds } from "../src/kind.ts";
import { parseName } from "../src/names.ts";
import { rank } from "../src/shortlist.ts";
import { judge } from "../src/verdict.ts";
import { reply, type Sent, setup } from "./helpers.ts";

const at = (title: string) => `https://en.wikipedia.org/wiki/${title.replaceAll(" ", "_")}`;
interface Page { title: string; description?: string; extract?: string; type?: string }
const page = ({ title, description = "", extract = "", type = "standard" }: Page) => reply(200, { type, title, description, extract, content_urls: { desktop: { page: at(title) } } });
const isSummary = (s: Sent) => s.route_id.includes("/page/summary/");
const PLAIN: Page = { title: "Zuvaqen", description: "River in Norway", extract: "The Zuvaqen is a river in Norway." };

/** Pages by the title asked for. A title that is not there is a 404. */
async function look(pages: Record<string, Page | object>, kind = "musical", { name = "Zuvaqen", places = [] as string[], fail = "" } = {}) {
  const events: CheckEvent[] = [];
  const { checker, sent } = setup({ ...(fail && { fail }), override: (s) => {
    if (isSummary(s)) {
      const found = pages[s.path_params.title.replaceAll("_", " ")];
      return !found ? reply(404, { title: "not found" }) : "title" in found ? page(found as Page) : found;
    }
    // No website and no other page is found, so the encyclopedia is all there is.
    if (/^(tavily|exa):/.test(s.route_id)) return reply(200, { results: [] });
    return undefined;
  } });
  const answer = await checker.check(parseName(name), (e) => events.push(e), places, kind ? { kind } : undefined);
  return { answer, verdict: judge(answer), events, checker, sent, titles: sent.filter(isSummary).map((s) => s.path_params.title) };
}
const strong = ({ verdict }: Awaited<ReturnType<typeof look>>) => verdict.reasons.filter((r) => r.level === "strong");

test("O20 a page under the name and the kind, which says itself that it is one, is a holder of the same kind", async () => {
  const cases: [string, Page, string][] = [
    ["musical", { title: "Zuvaqen (musical)", description: "2016 stage musical" }, "a musical"],
    ["Musicals", { title: "Zuvaqen (musical)", description: "", extract: "Zuvaqen is a musical with songs by Ada Quill." }, "a musical"],
    ["garden lamp", { title: "Zuvaqen (garden lamp)", description: "Garden lamp made by Quill" }, "a garden lamp"],
    ["TV series", { title: "Zuvaqen (TV series)", description: "Norwegian TV series" }, "a TV series"],
  ];
  for (const [kind, found, said] of cases) {
    const got = await look({ Zuvaqen: PLAIN, [found.title]: found }, kind);
    assert.deepEqual(strong(got).map((r) => [r.check, r.source]), [["encyclopedia", at(found.title)]], kind);
    assert.ok(got.verdict.line.startsWith(`Avoid. Zuvaqen is already ${said}: `), got.verdict.line);
    assert.equal(got.verdict.settled, true);
    const { sameKind } = got.answer.followUps;
    assert.deepEqual([sameKind?.title, sameKind?.state === "answered" && sameKind.page?.url], [found.title, at(found.title)]);
    assert.ok(got.events.some((e) => e.type === "sameKind"));
  }
});

test("O21 no page under that title adds nothing, takes nothing away, and never reads as free", async () => {
  const got = await look({});
  assert.deepEqual(got.titles, ["Zuvaqen", "Zuvaqen_(musical)"]);
  assert.deepEqual(got.answer.followUps.sameKind, { state: "answered", title: "Zuvaqen (musical)", page: null });
  const without = await look({}, "");
  assert.equal(without.answer.followUps.sameKind, undefined);
  assert.deepEqual(got.verdict.reasons, without.verdict.reasons);
  assert.deepEqual(got.verdict.missing, []);
  const row = got.answer.ran.filter((r): r is CallRow => r.step === "call" && r.part === "meanings").at(-1)!;
  assert.deepEqual([row.outcome, row.status, row.paid, row.note], ["ok", 404, 0, "no page under that title"]);
});

test("O22 the title alone proves nothing: a page whose own words say something else, or nothing, does not count", async () => {
  for (const found of [
    { title: "Zuvaqen (musical)", description: "Song from a musical" }, { title: "Zuvaqen (musical)", description: "Former musical" }, { title: "Zuvaqen (musical)" },
    { title: "Zuvaqen (musical)", description: "Norwegian theatre company", extract: "Zuvaqen is a theatre company." },
    { title: "Zuvaqen (musical)", description: "2010 musical", extract: "Zuvaqen was a musical that never opened." },
  ]) {
    const got = await look({ Zuvaqen: PLAIN, "Zuvaqen (musical)": found });
    assert.deepEqual(strong(got), [], JSON.stringify(found));
    assert.notEqual(got.verdict.advice, "Avoid");
    const { sameKind } = got.answer.followUps;
    assert.ok(sameKind?.state === "answered" && sameKind.page && (sameKind.page.says === null || sameKind.page.past || sameKind.page.unclear), "it is shown with its link");
    assert.ok(got.verdict.uses.some((u) => u.url === at("Zuvaqen (musical)")), "and is a use of the name");
  }
});

test("O23 a redirect counts only if the page it leads to is still about this name and this kind", async () => {
  const fits = [{ title: "Zuvaqen (2016 musical)", description: "Musical by Ada Quill" }, { title: "Zuvaqen: The Musical", description: "Musical by Ada Quill" }];
  for (const found of fits) {
    const got = await look({ Zuvaqen: PLAIN, "Zuvaqen (musical)": found });
    assert.deepEqual(strong(got).map((r) => r.source), [at(found.title)], found.title);
  }
  const not: Page[] = [
    { title: "Ada Quill", description: "Norwegian composer" }, { title: "Zuvaqen Nights", description: "2016 musical" }, { title: "The Tolvarin", description: "Musical by Ada Quill" },
    { title: "List of musicals", description: "None" }, { title: "Zuvaqen (disambiguation)", description: "Topics referred to by the same term", type: "disambiguation" },
  ];
  for (const found of not) {
    const got = await look({ Zuvaqen: PLAIN, "Zuvaqen (musical)": found });
    assert.deepEqual(strong(got), [], found.title);
    const { sameKind } = got.answer.followUps;
    assert.deepEqual(sameKind?.state === "answered" && [sameKind.page, sameKind.ledTo?.title], [null, found.title]);
    assert.equal(got.verdict.reasons.some((r) => /leads to a list of meanings, so look there/.test(r.text)), found.type === "disambiguation");
  }
});

test("O23 a title that leads back to the page already read is no second finding", async () => {
  const got = await look({ Zuvaqen: PLAIN, "Zuvaqen (musical)": PLAIN });
  assert.equal(got.verdict.reasons.filter((r) => r.source === at("Zuvaqen")).length, 1);
  // But its first sentence may say what its short description does not.
  const said = { ...PLAIN, description: "", extract: "Zuvaqen is a musical by Ada Quill." };
  assert.equal(strong(await look({ Zuvaqen: said, "Zuvaqen (musical)": said })).length, 1);
});

test("O24 a page that could not be read leaves the check open and says which page", async () => {
  const got = await look({ Zuvaqen: PLAIN, "Zuvaqen (musical)": reply(401, null) });
  assert.equal(got.answer.followUps.sameKind?.state, "failed");
  assert.deepEqual(got.verdict.missing.map((m) => m.check), ["encyclopedia"]);
  assert.match(got.verdict.missing[0]!.why, /^the page "Zuvaqen \(musical\)" could not be read: /);
  assert.equal(got.verdict.advice, "Look closer");
  assert.match(rank([{ name: "One", verdict: got.verdict }, { name: "Two", verdict: got.verdict }]).why, /^No winner yet: the encyclopedia/);
  // Beside a strong holder it can only add, so the advice stays. It is missing all the same: it may change the order.
  const known = await look({ Zuvaqen: { title: "Zuvaqen", description: "Norwegian software company" }, "Zuvaqen (musical)": reply(401, null) });
  assert.deepEqual([known.verdict.advice, known.verdict.settled, known.verdict.missing.map((m) => m.check)], ["Avoid", true, ["encyclopedia"]]);
});

test("O25 it is asked for only where it is free, and not when the answer is known already or the encyclopedia did not answer", async () => {
  // The bare name is the musical itself.
  assert.deepEqual((await look({ Zuvaqen: { title: "Zuvaqen", description: "2016 musical" } })).titles.filter((t) => t.endsWith("(musical)")), []);
  assert.deepEqual((await look({}, "")).titles, ["Zuvaqen"]);
  const away = await look({}, "musical", { fail: "wikipedia:500" });
  assert.equal(away.answer.followUps.sameKind, undefined);
  assert.ok(away.answer.ran.every((r) => r.step !== "call" || !/musical/.test(r.about ?? "") || r.part !== "meanings" || r.paid === 0));
  // The encyclopedia asked us to wait: it is not asked again, and no paid service takes its place.
  const limited = await look({ Zuvaqen: PLAIN, "Zuvaqen (musical)": reply(429, null) });
  assert.equal(limited.answer.followUps.sameKind?.state, "failed");
  const asked = limited.answer.ran.filter((r): r is CallRow => r.step === "call" && r.about === "Zuvaqen (musical)");
  assert.deepEqual(asked.map((r) => [r.service, r.paid]), [["wikipedia", 0]]);
});

test("O26 it works with websites chosen by hand, and the encyclopedia's own spelling of the name is used", async () => {
  assert.equal(strong(await look({ Zuvaqen: PLAIN, "Zuvaqen (musical)": { title: "Zuvaqen (musical)", description: "Musical" } }, "musical", { places: ["etsy.com"] })).length, 1);
  const { titles } = await look({ "Quill River": { title: "Quill River", description: "River in Norway" }, "Quill River (musical)": { title: "Quill River (musical)", description: "Musical" } }, "musical", { name: "quill river" });
  assert.ok(titles.includes("Quill_River_(musical)") && !titles.includes("quill_river_(musical)"), titles.join());
});

test("O27 how the visitor's words stand in a title", () => {
  const cases: [string, string[]][] = [
    ["Musical", ["musical"]], ["musicals", ["musical", "musicals"]], ["Garden Lamps", ["garden lamp", "garden lamps"]], ["TV series", ["TV series"]], ["glasses", ["glass"]], ["boxes", ["box"]],
    ["glass", ["glass"]], ["bus", ["bus"]], ["stories", ["story", "storie"]], ["movies", ["movy", "movie"]], ["app", ["app"]], ["café", ["café"]],
  ];
  for (const [kind, said] of cases) assert.deepEqual(titleKinds(kind), said, kind);
});

test("O28 the same page is one holder, also when the list of meanings or the web search names it too", async () => {
  const kind = { title: "Zuvaqen (app)", description: "Messaging app" };
  const { checker } = setup({ override: (s) => {
    if (isSummary(s)) return s.path_params.title === "Zuvaqen" ? page(PLAIN) : s.path_params.title === "Zuvaqen_(app)" ? page(kind) : reply(404, null);
    if (s.route_id.includes("/page/html/")) return reply(200, `<html><head><meta property="mw:PageProp/disambiguation"/></head><body><ul><li><a rel="mw:WikiLink" href="./Zuvaqen_(app)">Zuvaqen (app)</a>, a messaging app</li></ul></body></html>`);
    if (/^(tavily|exa):/.test(s.route_id)) return reply(200, { results: s.body?.includeDomains || s.body?.include_domains ? [] : [{ title: "Zuvaqen (app) - Wikipedia", url: at("Zuvaqen (app)") }] });
    return undefined;
  } });
  const verdict = judge(await checker.check(parseName("Zuvaqen"), undefined, [], { kind: "app" }));
  assert.deepEqual(verdict.reasons.filter((r) => r.level === "strong").map((r) => r.text), ["Zuvaqen is already an app: Messaging app"]);
  assert.ok(!verdict.reasons.some((r) => r.level === "clash" && r.source === at("Zuvaqen (app)")));
});
