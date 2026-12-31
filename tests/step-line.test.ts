/** The line of the step and the advice never disagree, in whatever order things come. On the page itself, in a real browser. All names and answers are invented. */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FullAnswer, StreamLine } from "../src/server.ts";
import { browser, found, pause } from "./browser.ts";
import { reply, type Sent } from "./helpers.ts";
import { invented } from "./holders.ts";

const skip = found ? false : "no Chromium is installed here";
const NAME = "Quillhaven";
const STAYS = " The advice stays as it is.";
const NONE = `We searched boardbarn.example and gameshelf.example for ${NAME} and found no page with exactly this name. That does not mean that nobody uses it there.`;
const FAILED = "We could not look for the websites: the service had an error (500).";
const STOPPED = "The search for the websites stopped before it was done.";
const CHANGED = "This changed the advice from “Look closer” to “Avoid”.";

const isKind = (s: Sent) => s.body?.query === `"${NAME}" board game`;
const siteOf = (s: Sent): string => (s.body?.include_domains ?? s.body?.includeDomains ?? [])[0] ?? "";
const isCom = (s: Sent) => s.body?.url === "https://quillhaven.com/";
const loaded = (title: string, url: string) => reply(200, { success: true, data: { markdown: "", metadata: { statusCode: 200, title, url } } });
interface Case { /** The website on which the question about the kind finds a page. None by default. */ on?: string; /** The search for websites fails. */ fails?: boolean; /** The .com is held, and its page comes so many ms after the question. */ com?: number }
/** The step finds no page of this name, and ends well before what comes late. */
const answers = ({ on, fails, com }: Case) => async (s: Sent): Promise<unknown> => {
  if (isKind(s)) return (await pause(400), reply(200, { results: on ? [{ title: NAME, url: `https://${on}/quillhaven`, content: `${NAME} is a board game.` }] : [] }));
  if (isCom(s)) return (await pause(400 + (com ?? 0)), loaded("Garden tools", "https://quillhaven.com/"));
  if (fails && / called /.test(s.body?.query ?? "")) return reply(500, null);
  if (siteOf(s).endsWith(".example")) return reply(200, { results: [] });
  if (on && s.body?.url === `https://${on}/quillhaven`) return loaded(NAME, s.body.url);
  if (com !== undefined && s.route_id.startsWith("vercel")) return reply(200, { results: s.body.domains.map((domain: string) => ({ domain, available: false })) });
  return undefined;
};
const world = (of: Case) => invented({ limits: { daily: 1000, event: 1000, visitor: 1000 }, gate: { atOnce: 5, balance: 100_000 }, override: answers(of) });

/** Notes what a screen reader is told: each new text of a part that is read aloud, at the moment at which it is. */
const WATCH = `(() => { window.aloud = []; window.lines = []; window.disagreed = [];
  const step = document.getElementById("step-said"), verdict = document.getElementById("verdict");
  for (const part of document.querySelectorAll("#outcome [role=status]")) new MutationObserver(() => { const text = part.innerText.trim(); if (text && part.getAttribute("aria-live") !== "off") aloud.push([part.id, text]); }).observe(part, { childList: true, subtree: true, characterData: true });
  new MutationObserver(() => { if (step.textContent) lines.push(step.textContent); }).observe(step, { childList: true });
  let first = ""; new MutationObserver(() => { const now = /^(Avoid|Look closer)\\./.exec(verdict.innerText)?.[1]; if (now) first ||= now; if (now && now !== first && /stays as it is/.test(document.querySelector("main").innerText)) disagreed.push(verdict.innerText); }).observe(document.querySelector("main"), { childList: true, subtree: true }); })()`;
interface Seen { step: string; verdict: string; more: string; com: string; aloud: [string, string][]; lines: string[]; disagreed: string[]; live: string | null; main: string }

/** What the page shows at the end of one check. With `lines` it reads those in place of the server's, each `gap` ms after the one before. */
async function seen(of: Case, lines?: StreamLine[], gap = 120): Promise<Seen> {
  const w = await world(of);
  const page = await browser();
  try {
    const until = async (what: string) => { for (let i = 0; i < 400; i++) { if (await page.js(what)) return; await pause(25); } assert.fail(`never: ${what}; the page says: ${await page.js("document.querySelector('main').innerText.slice(0, 900)")}`); };
    await page.open(w.base, 375);
    await until(`document.readyState === "complete" && !document.getElementById("hero").hidden`);
    await page.js(WATCH);
    // The stream says when it has ended, so that nothing is looked at too early.
    await page.js(`(() => { const real = window.fetch; const given = ${JSON.stringify(lines ?? null)};
      window.fetch = async (...asked) => {
        if (!String(asked[0]).startsWith("/api/check?")) return real(...asked);
        const answer = given ? null : await real(...asked);
        const body = given ? new ReadableStream({ async start(to) { let late = false; for (const line of given) { if (late) await new Promise((go) => setTimeout(go, ${gap})); to.enqueue(new TextEncoder().encode(JSON.stringify(line) + "\\n")); late ||= line.type === "done"; } to.close(); } }) : answer.body;
        return new Response(body.pipeThrough(new TransformStream({ flush() { setTimeout(() => { window.ended = true; }, 200); } })), { status: 200 });
      }; })()`);
    await page.js(`(() => { document.getElementById("name").value = "${NAME}"; document.getElementById("kind").value = ""; document.getElementById("form").requestSubmit(); })()`);
    await until("window.ended === true");
    return await page.js(`(() => { const text = (id) => document.getElementById(id).innerText; return { step: text("step-said"), verdict: text("verdict"), more: text("one-more-said"), com: text("com"), aloud, lines, disagreed, live: document.getElementById("step-said").getAttribute("aria-live"), main: document.querySelector("main").innerText }; })()`) as Seen;
  } finally {
    await page.close();
    w.close();
  }
}
/** The lines that the server sends for this check. */
async function streamed(of: Case): Promise<StreamLine[]> {
  const w = await world(of);
  try {
    return (await w.check(`name=${NAME}&step=1`)).lines;
  } finally {
    w.close();
  }
}
/** The advice is a new one, the step's line has kept all but the sentence about it, and the change is read aloud once and the line of the step not again. */
function isRight(page: Seen, step: string, what: string): void {
  assert.match(page.verdict, /^Avoid\./, what);
  assert.equal(page.step, step, what);
  assert.doesNotMatch(page.main, /advice stays/, what);
  assert.deepEqual(page.disagreed, [], `${what}: at no moment`);
  assert.ok(page.aloud.filter(([part]) => part === "step-said").length <= 1, `${what}: ${JSON.stringify(page.aloud)}`);
}
const toldOf = (page: Seen, what: RegExp) => page.aloud.filter(([, text]) => what.test(text)).map(([part]) => part);

test("SL1 the step ends without a change, then the question about the kind changes the advice: the line of the step no longer says that it stays, and the new advice is read aloud once", { skip }, async () => {
  const page = await seen({ on: "ludobase.example" });
  isRight(page, NONE, "the kind");
  assert.deepEqual(page.lines, [NONE + STAYS, NONE], "until then it said so, and that was true");
  assert.ok(page.more.endsWith(CHANGED), page.more);
  assert.deepEqual(toldOf(page, /“Avoid”|^Avoid/), ["one-more-said"]);
  assert.deepEqual(toldOf(page, /We searched/), ["step-said"]);
});

test("SL2 the same when the websites could not be looked for", { skip }, async () => {
  isRight(await seen({ on: "ludobase.example", fails: true }), FAILED, "it failed");
});

/** The lines of a check in which the question changes the advice, to be sent in another order. */
async function parts() {
  const lines = await streamed({ on: "ludobase.example", com: 0 });
  const of = <T extends StreamLine["type"]>(type: T) => lines.find((l) => l.type === type) as Extract<StreamLine, { type: T }>;
  const { changed, ...after } = of("kind");
  assert.ok(changed);
  // Our server lets no page at the .com change the advice today. The page of this app must be right when one does.
  return { before: lines.slice(0, lines.findIndex((l) => l.type === "done") + 1), step: of("step"), kind: of("kind"), byCom: { ...of("com"), verdict: after.verdict }, /** The question, when the advice is another one already. */ after };
}

test("SL3 the same when the step was stopped after the change", { skip }, async () => {
  const { before, kind } = await parts();
  isRight(await seen({}, [...before, kind]), STOPPED, "the connection ended");
});

test("SL4 when the step was stopped first, nothing that comes later is shown, so the old advice stands and the sentence is true", { skip }, async () => {
  const { before, kind } = await parts();
  const page = await seen({}, [...before, { type: "error", error: "x" } as unknown as StreamLine, kind]);
  assert.deepEqual([page.step, page.verdict.startsWith("Look closer.")], [STOPPED + STAYS, true]);
});

test("SL5 the same when the page at the .com changes the advice", { skip }, async () => {
  const { before, step, byCom, after } = await parts();
  isRight(await seen({}, [...before, step, byCom, after]), NONE, "the .com");
});

test("SL6 the same when the change comes before the step has ended", { skip }, async () => {
  const { before, step, kind, byCom, after } = await parts();
  for (const lines of [[kind, step], [byCom, step, after]]) isRight(await seen({}, [...before, ...lines]), NONE, lines.map((l) => l.type).join());
});

test("SL7 a follow-up that comes in after the change does not bring the sentence back", { skip }, async () => {
  // The late page is on a website where the step found none, so its line is drawn anew, and once more when the .com comes.
  const page = await seen({ on: "boardbarn.example", com: 300 });
  isRight(page, NONE, "a follow-up");
  assert.match(page.com, /quillhaven\.com opens a page titled “Garden tools”/);
  assert.equal(page.live, "off");
});

test("SL8 when nothing late changes the advice, every word stays as it was, and the line is written once", { skip }, async () => {
  for (const [of, step] of [[{}, NONE], [{ com: 100 }, NONE], [{ fails: true }, FAILED]] as const) {
    const page = await seen(of);
    assert.match(page.verdict, /^Look closer\./);
    assert.deepEqual([page.step, page.lines, page.live], [step + STAYS, [step + STAYS], null]);
    assert.deepEqual(toldOf(page, /advice stays/), ["step-said"]);
  }
});

test("SL9 the JSON answer has the advice that the page ends with, and neither it nor the stream says that the advice stays", async () => {
  const w = await world({ on: "ludobase.example" });
  try {
    const query = `name=${NAME}&kind=board%20game`;
    const { lines } = await w.check(query);
    const kind = lines.find((l) => l.type === "kind") as Extract<StreamLine, { type: "kind" }>;
    const json = (await (await fetch(`${w.base}/api/check?${query}`, { headers: { "x-visitor": "203.0.113.2" } })).json()) as FullAnswer;
    assert.deepEqual([json.verdict.shown, json.verdict.line], [kind.verdict.shown, kind.verdict.line]);
    assert.equal(json.verdict.advice, "Avoid");
    const step = await streamed({ on: "ludobase.example" });
    assert.doesNotMatch(JSON.stringify([json, lines, step]), /advice stays|stays as it is/);
  } finally {
    w.close();
  }
});
