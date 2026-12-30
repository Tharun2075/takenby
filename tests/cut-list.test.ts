/** An encyclopedia page that arrives cut short: asked once more, then used only for what it does show. All names are invented. */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Answer, CallRow, MeaningsFollowUp } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { judge } from "../src/verdict.ts";
import { reply, type Sent, setup } from "./helpers.ts";

const TITLE = "Zuvaqen (disambiguation)";
const isWiki = (s: Sent) => s.route_id.startsWith("wikipedia:");
const isList = (s: Sent) => s.route_id.includes("/page/html/");
const head = (title = TITLE) => `<html><head><title>${title}</title><meta property="mw:pageId" content="1"/></head><body>`;
const ITEMS = ["Zuvaqen (stone), a soft mineral", "Zuvaqen (software), a former drawing program", "Zuvaqen Foods, a maker of soups", "Zuvaqen (company), a payments firm"];
const items = (count: number) => ITEMS.slice(0, count).map((i) => `<li>${i}</li>`).join("");
/** The mark that says "this is a list" stands at the end of a page, so a cut page has lost it. */
const WHOLE = `${head()}<ul>${items(4)}</ul><meta property="mw:PageProp/disambiguation"/></body></html>`;
const HALF = `${head()}<ul>${items(3)}<li>Zuvaqen (com`;
const cut = (body: string) => ({ result: { status: 200, headers: {}, body, body_truncated: true, validation_warnings: [] }, error: null });
const entry = (type: "standard" | "disambiguation", description = "Soft mineral") =>
  reply(200, { type, title: "Zuvaqen", description, extract: "Zuvaqen is a soft mineral.", content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Zuvaqen" } } });

/** The list is answered in turn; the last answer is repeated. */
function world(lists: unknown[], type: "standard" | "disambiguation" = "standard", more: (s: Sent) => unknown = () => undefined) {
  let at = 0;
  const { checker, sent } = setup({ override: (s) => more(s) ?? (isList(s) ? lists[Math.min(at++, lists.length - 1)] : s.route_id.includes("/page/summary/") ? (s.path_params.title === "Zuvaqen" ? entry(type) : reply(404, null)) : undefined) });
  return { checker, sent, lists: () => sent.filter(isList).length };
}
const NAME = parseName("Zuvaqen");
const listOf = (answer: Answer) => {
  const { meanings } = answer.followUps;
  assert.equal(meanings?.state, "answered", JSON.stringify(meanings));
  return meanings as Extract<MeaningsFollowUp, { state: "answered" }>;
};
const rows = (answer: Answer) => answer.ran.filter((r): r is CallRow => r.step === "call" && r.part === "meanings");

test("O10 a page cut short is asked once more, and a whole answer is used as if nothing had happened", async () => {
  const w = world([cut(HALF), reply(200, WHOLE)]);
  const answer = await w.checker.check(NAME);
  assert.equal(w.lists(), 2);
  assert.equal(listOf(answer).partly, undefined);
  assert.ok(listOf(answer).shown.some((m) => m.title === "Zuvaqen (company)"));
  assert.deepEqual(judge(answer).missing, []);
  assert.deepEqual(rows(answer).map((r) => [r.outcome, r.source, r.status, r.note]), [["unreadable", "live", 200, "the answer was cut short, so it was asked once more"], ["ok", "live", 200, ""]]);
});

test("O11 cut twice: what arrived is used, the half line at its end is not, and the incomplete list is named", async () => {
  const w = world([cut(HALF)]);
  const answer = await w.checker.check(NAME);
  assert.equal(w.lists(), 2, "once more and no oftener");
  const { shown, partly, cut: isCut, page } = listOf(answer);
  assert.deepEqual([shown.map((m) => m.title).sort(), partly, isCut, page?.title], [["Zuvaqen (software)", "Zuvaqen Foods"], true, true, TITLE]);
  const verdict = judge(answer);
  assert.deepEqual(verdict.missing, [{ check: "encyclopedia", why: `its list "${TITLE}" arrived only in part, so other entries with this name may be missing` }]);
  assert.equal(verdict.restsOn, 5);
  assert.equal(verdict.advice, "Look closer");
  assert.ok(verdict.reasons.some((r) => /Zuvaqen \(software\), a former drawing program/.test(r.text)) || verdict.uses.length > 0, "what it does show is there");
  assert.match(rows(answer).at(-1)!.note, /cut short again; only the part that arrived was used/);

  // It is not kept: the next check may get it whole.
  await w.checker.check(NAME);
  assert.ok(w.lists() > 2);
});

test("O12 a part that shows no holder is never read as nothing there", async () => {
  for (const type of ["standard", "disambiguation"] as const) {
    for (const body of [`${head()}<ul>${items(1)}<li>Zuv`, head(), `${head()}<p>Zuvaqen may refer to:</p>`]) {
      const answer = await world([cut(type === "standard" ? body : body.replace(TITLE, "Zuvaqen"))], type).checker.check(NAME);
      const verdict = judge(answer);
      assert.deepEqual([listOf(answer).shown, listOf(answer).cut, verdict.missing.map((m) => m.check), verdict.advice], [[], true, ["encyclopedia"], "Look closer"], `${type} ${body}`);
      assert.match(verdict.missing[0]!.why, type === "standard" ? /"Zuvaqen \(disambiguation\)" arrived only in part/ : /"Zuvaqen" arrived only in part/);
    }
  }
});

test("O13 a holder in the part that arrived counts, and no missing line can take it back", async () => {
  const answer = await world([cut(`${head()}<ul><li>Zuvaqen (app), a messaging app</li><li>Zuva`)]).checker.check(NAME);
  const verdict = judge(answer);
  assert.deepEqual([verdict.advice, verdict.settled], ["Avoid", true]);
  assert.equal(verdict.reason, "Zuvaqen (app), a messaging app.");
  assert.deepEqual(verdict.missing.map((m) => m.check), ["encyclopedia"], "the list is still named as incomplete");
});

test("O14 when the second try fails in another way, the part that arrived is still used", async () => {
  for (const second of [reply(429, null), reply(500, null)]) {
    const answer = await world([cut(HALF), second]).checker.check(NAME);
    assert.deepEqual([listOf(answer).cut, listOf(answer).shown.length], [true, 2]);
    assert.equal(judge(answer).missing.length, 1);
  }
});

test("O15 the part of another page, or of no encyclopedia page, is not taken for the list", async () => {
  for (const body of [`${head("Zuvaqen County")}<ul><li>Zuvaqen (company), a payments firm</li>`, "<html><head><title>Maintenance</title></head><body><ul><li>Zuvaqen (company), a payments firm</li>", "", "<ht"]) {
    const { followUps, ...answer } = await world([cut(body)]).checker.check(NAME);
    assert.equal(followUps.meanings?.state, "failed", body);
    assert.deepEqual(judge({ ...answer, followUps }).missing.map((m) => m.check), ["encyclopedia"]);
  }
});

test("O16 a page about one subject is never read whole: its short summary and the small answer that there is no list are enough", async () => {
  const w = world([reply(404, { title: "rest-nonexistent-title" })]);
  const answer = await w.checker.check(NAME);
  assert.deepEqual(w.sent.filter((s) => isWiki(s) && isList(s)).map((s) => s.path_params.title), ["Zuvaqen_(disambiguation)"]);
  assert.deepEqual(w.sent.filter((s) => isWiki(s) && !isList(s)).map((s) => s.path_params.title)[0], "Zuvaqen");
  assert.deepEqual([listOf(answer).partly, judge(answer).missing], [undefined, []]);
});

test("O16 a name typed in small letters asks for the list by its real title, because the other one only forwards", async () => {
  const { checker, sent } = setup({ override: (s) => (isList(s) ? reply(404, null) : s.path_params?.title === "zuvaqen" ? entry("standard") : undefined) });
  await checker.check(parseName("zuvaqen"));
  assert.deepEqual(sent.filter(isList).map((s) => s.path_params.title), ["Zuvaqen_(disambiguation)"]);
});

test("O17 a cut summary is asked once more too, and a cut paid answer is not", async () => {
  let first = true;
  const { checker, sent } = setup({ override: (s) => {
    if (!s.route_id.includes("/page/summary/") || s.path_params.title !== "Zuvaqen") return undefined;
    if (!first) return entry("standard");
    first = false;
    return cut('{"type":"stand');
  } });
  const { checks } = await checker.check(NAME);
  assert.equal(checks.encyclopedia.state, "answered");
  assert.equal(sent.filter((s) => s.path_params?.title === "Zuvaqen").length, 2);

  const paid = setup({ override: (s) => (isWiki(s) ? reply(500, null) : s.body?.includeDomains?.[0] === "en.wikipedia.org" ? cut("{") : undefined) });
  await paid.checker.check(NAME);
  assert.equal(paid.sent.filter((s) => s.body?.includeDomains?.[0] === "en.wikipedia.org").length, 1);
});
