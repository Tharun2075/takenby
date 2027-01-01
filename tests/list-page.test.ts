/** The encyclopedia's list of meanings holds no name: it never stands after "Who holds it", whatever its title, and keeps its link. All names are invented. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { savedFiles } from "../scripts/rejudge-runs.ts";
import type { Answer } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import type { Piece } from "../src/page-lines.ts";
import { judge, type Lines, type Verdict } from "../src/verdict.ts";
import { browser, found, pause } from "./browser.ts";
import { reply, type Sent, setup } from "./helpers.ts";
import { invented } from "./holders.ts";
import { ALONE, AMONG, answering, BIRD, checkerOf, type ListWorld, NAME, UNCHANGED, wiki } from "./list-worlds.ts";

const skip = found ? false : "no Chromium is installed here";
/** Made by the code of tag step-11a: the whole verdict of each world that must stay as it was, for one name and in a comparison. One sentence has other words since. */
const before = JSON.parse(readFileSync(new URL("./step-11a-verdicts.json", import.meta.url), "utf8").replaceAll("The source does not say who runs these pages.", "We did not look for who runs these pages.")) as Record<string, { alone: Verdict; compared: Verdict }>;

const said = (pieces: Piece[] = []) => pieces.map((p) => (typeof p === "string" ? p : p.text)).join("");
const links = (pieces: Piece[] = []) => pieces.flatMap((p) => (typeof p === "string" ? [] : [decodeURIComponent(p.url)]));
const answerOf = (world: ListWorld) => checkerOf(world).check(parseName(NAME));
const linesOf = async (world: ListWorld) => judge(await answerOf(world)).lines;
const OTHERS = "zuvaqen.shop (company), ZUVAQEN LTD (registered company).";
const LISTED = "The encyclopedia lists this name with several meanings.";
const NOBODY = `We name no holder. ${LISTED}`;
const listedAs = (title: string) => `${title}, a list in the encyclopedia.`;
/** Nothing after "Who holds it" leads to the list, unless the line says what it is. `alone` is that line, when the list is all there is. */
function isRight({ who, listed }: Lines, title: string, alone = ""): void {
  assert.equal(said(who), alone || OTHERS);
  assert.equal(said(listed), alone ? "" : listedAs(title));
  assert.deepEqual(links(alone ? who : listed), [wiki(title)], "the link stays");
  if (!alone) assert.ok(!links(who).includes(wiki(title)));
}

for (const [what, { world, title }] of Object.entries({ ...ALONE, ...AMONG })) test(`LM1 a list of meanings is no holder: ${what}`, async () => {
  const answer = await answerOf(world);
  for (const compared of [false, true]) isRight(judge(answer, { compared }).lines, title, what in AMONG ? "" : /an item/.test(what) ? LISTED : NOBODY);
});

test("LM2 a word with a page of its own, whose list has an item without a link: the list is named apart, and alone no holder is named", async () => {
  isRight(await linesOf(BIRD), BIRD.list!.title);
  isRight(await linesOf({ article: BIRD.article!, list: BIRD.list! }), BIRD.list!.title, LISTED);
});

test("LM3 a real page stays a holder when a list beside it is the source of another line", async () => {
  const { who, listed } = await linesOf({ ...UNCHANGED["a firm's page, and others"]!, list: { title: `${NAME} (disambiguation)`, items: [`${NAME}, a messaging app`] } });
  assert.equal(said(who), `${NAME} (encyclopedia), ${OTHERS}`);
  assert.deepEqual([said(listed), links(listed)], [listedAs(`${NAME} (disambiguation)`), [wiki(`${NAME} (disambiguation)`)]]);
});

test("LM4 the title decides nothing: a page about one holder stays one with the word in its title", async () => {
  const title = `${NAME} (disambiguation)`;
  const page = reply(200, { type: "standard", title, description: "Danish furniture company", extract: `${NAME} is a furniture company based in Aarhus.`, content_urls: { desktop: { page: wiki(title) } } });
  const { checker } = setup({ override: (s: Sent) => (s.route_id.includes("/page/summary/") && s.path_params.title === NAME ? page : answering({})(s)) });
  const { who, listed } = judge(await checker.check(parseName(NAME))).lines;
  assert.deepEqual([said(who), listed], [`${title} (encyclopedia).`, undefined]);
});

test("LM5 the list is no holder either when the web search brings it", async () => {
  const web = [{ title: NAME, url: wiki(NAME) }];
  assert.equal(said((await linesOf({ list: { title: NAME, atName: true, items: [`${NAME}, a river`] }, web })).who), NOBODY);
  const answer = await answerOf({ web });
  answer.followUps.sameKind = { title: `${NAME} (font)`, state: "answered", page: null, ledTo: { title: NAME, url: wiki(NAME), isList: true } };
  assert.equal(said(judge(answer).lines.who), NOBODY);
});

test("LM6 the worlds that must stay as they were are those of the file", () => assert.deepEqual(Object.keys(before), Object.keys(UNCHANGED)));
for (const [what, world] of Object.entries(UNCHANGED)) test(`LM6 the whole verdict is the one of before, to the letter: ${what}`, async () => {
  const answer = await answerOf(world);
  assert.equal(JSON.stringify(judge(answer)), JSON.stringify(before[what]!.alone));
  assert.equal(JSON.stringify(judge(answer, { compared: true })), JSON.stringify(before[what]!.compared));
});

test("LM7 no saved run names the list: in none it stood among the holders, also not in that of Marrow, whose page is a list", () => {
  const answersIn = (part: unknown): Answer[] => (typeof part !== "object" || part === null ? [] : "checks" in part && "followUps" in part ? [part as Answer] : Object.values(part).flatMap(answersIn));
  const all = savedFiles().flatMap((file) => answersIn(JSON.parse(readFileSync(new URL(`../runs/${file}`, import.meta.url), "utf8"))));
  assert.ok(all.some((a) => a.name === "Marrow" && a.checks.encyclopedia.state === "answered" && a.checks.encyclopedia.facts.entry?.kind === "common"));
  for (const answer of all) {
    const { who, listed } = judge(answer).lines;
    assert.deepEqual([listed, /list/.test(said(who))], [undefined, false], answer.name);
  }
});

test("LM9 below a headline that names a thing of the list, and only there, the line does not say that we name no holder", async () => {
  const list = (item: string) => ({ list: { title: NAME, atName: true as const, items: [item] } });
  for (const [world, headline, who] of [
    [list(`${NAME}, a messaging app`), `Avoid. ${NAME}, a messaging app.`, LISTED],
    [list(`${NAME}, a furniture company`), `Look closer. ${NAME}, a furniture company.`, LISTED],
    [list(`${NAME}, a river`), "Look closer. A common word with several meanings, so it is hard to own.", NOBODY],
    [list(`${NAME}, a defunct software company`), "Look closer. A common word with several meanings, so it is hard to own.", NOBODY],
  ] as const) {
    const { line, lines } = judge(await answerOf(world));
    assert.deepEqual([line, said(lines.who), links(lines.who)], [headline, who, [wiki(NAME)]]);
  }
});

test("LM8 on the page the list has a line of its own below the holders with its link, and no line where there is none", { skip }, async () => {
  const page = await browser();
  try {
    for (const [world, who, listed] of [
      [BIRD, `Who holds it: ${OTHERS}`, `Listed with several meanings: ${listedAs(`${NAME} (disambiguation)`)}`],
      [ALONE[`${NAME}, an item without a link, alone`]!.world, `Who holds it: ${LISTED}`, ""],
      [ALONE[`${NAME}, only a river, alone`]!.world, `Who holds it: ${NOBODY}`, ""],
      [UNCHANGED[`${NAME}, only a river, with others`]!, `Who holds it: ${OTHERS}`, null],
      [UNCHANGED["a firm's page"]!, `Who holds it: ${NAME} (encyclopedia).`, ""],
      [UNCHANGED.nothing!, "Who holds it: Nobody with exactly this name was found.", ""],
    ] as [ListWorld, string, string | null][]) {
      const w = await invented({ limits: { daily: 1000, event: 1000, visitor: 1000 }, override: answering(world) });
      try {
        for (const width of [1280, 375]) {
          await page.open(`${w.base}/?name=${NAME}`, width);
          for (let i = 0; i < 400 && !(await page.js(`document.getElementById("lines")?.getClientRects().length > 0 && location.origin === "${w.base}"`)); i++) await pause(25);
          const seen = await page.js(`[...document.querySelectorAll("#lines li")].filter((n) => n.checkVisibility()).map((n) => ({ id: n.id, text: n.innerText, links: [...n.querySelectorAll("a")].map((a) => decodeURIComponent(a.href)) }))`) as { id: string; text: string; links: string[] }[];
          assert.deepEqual(seen.map((l) => l.id), listed ? ["who", "listed", "next", "lacks"] : ["who", "next", "lacks"]);
          assert.equal(seen[0]!.text, who);
          if (listed) assert.deepEqual([seen[1]!.text, seen[1]!.links], [listed, [wiki(world.list!.title)]]);
          else if (listed === "" && world.list) assert.deepEqual(seen[0]!.links, [wiki(world.list.title)]);
          assert.ok(await page.js("document.documentElement.scrollWidth <= innerWidth"), `${width} px`);
        }
      } finally {
        w.close();
      }
    }
  } finally {
    await page.close();
  }
});
