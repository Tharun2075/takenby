/** The line of the page at the name's own .com, the card of the domains and the headline never deny one another. One rule: src/seen-there.ts. */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import type { DomainFact } from "../src/facts.ts";
import { UNSURE } from "../src/page-lines.ts";
import type { FullAnswer, StreamLine } from "../src/server.ts";
import { judge } from "../src/verdict.ts";
import { browser, found as chromium, pause } from "./browser.ts";
import { reply, type Sent } from "./helpers.ts";
import { invented, type WorldOptions } from "./holders.ts";

const open: { close(): void }[] = [];
after(() => open.forEach((w) => w.close()));
const ROOMY = { limits: { daily: 1000, event: 1000, visitor: 1000 }, gate: { atOnce: 5, balance: 100_000 } };
const COM = "https://zuvaqen.com/";
/** Under this key the page at the .com is kept for a day. */
const KEPT = "readback:the page at zuvaqen.com";
/** What the registrar says of the .com. "nothing": it does not answer at all. Every other domain is free. */
const STATES = ["free", "held", "unknown", "nothing"] as const;
type State = (typeof STATES)[number];
const isCom = (s: Sent) => /^https:\/\/[\w-]+\.com\/$/.test(s.body?.url ?? "");
const isWeb = (s: Sent) => /company, product or app$/.test(s.body?.query ?? "");
const isKind = (s: Sent) => /^"[^"]+" (?!company, product or app$)./.test(s.body?.query ?? "") && !s.body?.includeDomains && !s.body?.include_domains;
const loaded = (title: string, { status = 200, url = COM } = {}) => reply(200, { success: true, data: { markdown: "", metadata: { statusCode: status, title, url } } });
const free = (domain: string) => ({ domain, available: true, price: 10, renewalPrice: 12, years: 1, premium: false });
const registrar = (s: Sent, state: State) => (state === "nothing" ? reply(500, null)
  : reply(200, { results: (s.body.domains as string[]).flatMap((domain) => (domain !== "zuvaqen.com" || state === "free" ? [free(domain)] : state === "held" ? [{ domain, available: false }] : [])) }));

/** [what is there, the answer for the page, whether a page was seen, whether it names a holder, the title that a search has of it] */
const PAGES: [what: string, page: unknown, isSeen: boolean, isHolder: boolean, title?: string][] = [
  ["a page of the name", loaded("Zuvaqen: garden tools"), true, true, "Zuvaqen: garden tools"],
  ["a page without the name", loaded("Garden tools"), true, false, "Garden tools"],
  ["an offer", loaded("zuvaqen.com is for sale | HugeDomains"), true, false, "zuvaqen.com is for sale | HugeDomains"],
  ["a parked page", loaded("zuvaqen.com - parked"), true, false, "zuvaqen.com - parked"],
  ["a refusal", loaded("", { status: 403 }), true, false, "Access denied"],
  ["an error", loaded("", { status: 503 }), true, false, "503 Service Unavailable"],
  ["no page", loaded("Not found", { status: 404 }), false, false],
  ["no answer", reply(500, null), false, false],
];

async function world(state: State, com: unknown, { override, ...options }: { override?: (s: Sent) => unknown } & Omit<WorldOptions, "override"> = {}) {
  const w = await invented({ ...ROOMY, ...options, override: async (s) => (await override?.(s)) ?? (isCom(s) ? com : s.route_id.startsWith("vercel") ? registrar(s, state) : undefined) });
  open.push(w);
  const json = async (query: string) => (await (await fetch(`${w.base}/api/check?${query}`, { headers: { "x-visitor": "203.0.113.9" } })).json()) as FullAnswer;
  return { ...w, json };
}
const domainsIn = (answer: FullAnswer): DomainFact[] => (answer.checks.domains.state === "answered" ? answer.checks.domains.facts.domains : []);
/** What stands on the page when the stream has ended. */
function atEnd(lines: StreamLine[]): FullAnswer {
  let answer = lines.flatMap((l) => (l.type === "done" ? [l.answer] : []))[0] as FullAnswer;
  for (const line of lines.slice(lines.findIndex((l) => l.type === "done"))) {
    if (line.type === "domains" && answer.checks.domains.state === "answered") answer = { ...answer, checks: { ...answer.checks, domains: { ...answer.checks.domains, facts: { ...answer.checks.domains.facts, domains: line.domains } } }, ...(line.verdict && { verdict: line.verdict }) };
    if (line.type === "com") answer = { ...answer, verdict: line.verdict, followUps: { ...answer.followUps, com: line.result } };
  }
  return answer;
}
const DENIES = /no page with exactly this name (?:was )?found(?! on |, apart from| by this search)|nobody with exactly this name|no exact page found(?!, apart from)/i;
/** `says` is the state that the registrar gave. */
function fits(answer: FullAnswer, state: State, isSeen: boolean, said: string): void {
  const { verdict, followUps: { com } } = answer;
  const it = domainsIn(answer).find((d) => d.domain === "zuvaqen.com");
  const expected = state === "nothing" ? undefined : state === "free" && isSeen ? "unsure" : state;
  assert.equal(it?.state, expected, said);
  assert.equal(it?.price !== undefined, it?.state === "free", `${said}: a price only for one that is free`);
  const words = JSON.stringify([verdict, com]);
  if (isSeen) assert.doesNotMatch(words, /(?<!\w)zuvaqen\.com(?: and [\w.]+)? can be registered/, said);
  if (isSeen) assert.notEqual(verdict.advice, "Take it", said);
  if (it?.state === "unsure") assert.equal(verdict.cells.domains.text, `zuvaqen.com is ${UNSURE}`, said);
  if (com?.state === "answered" && "says" in com) {
    if (com.holder) assert.doesNotMatch([verdict.line, verdict.reason, verdict.rest].join("\n"), DENIES, said);
    if (["for sale", "parked", "no page", "refused", "not working"].includes(com.says)) assert.doesNotMatch(words, /zuvaqen\.com (?:cannot be registered and )?has a website|The website zuvaqen\.com has/, said);
    if (com.says === "title" || com.says === "for sale" || com.says === "parked") assert.doesNotMatch(words, /found on zuvaqen\.com, but it was not confirmed/, said);
  }
  assert.equal(judge(answer).line, verdict.line, `${said}: judged again it is the same`);
}

test("CS1 whatever the registrar says and whatever the .com shows, the line, the card and the headline agree: streamed, not streamed and saved", async () => {
  for (const [what, page, isSeen, isHolder] of PAGES) {
    // Only a .com that is held is opened. The page is then known for a day.
    const cache = new AnswerCache();
    const first = await world("held", page, { cache });
    const { lines, answer } = await first.check("name=Zuvaqen");
    fits(answer, "held", false, `held, ${what}, before its line`);
    const [end, whole, saved] = [atEnd(lines), await (await world("held", page)).json("name=Zuvaqen"), atEnd((await first.check("name=Zuvaqen")).lines)];
    const { com } = end.followUps;
    assert.equal(com?.state === "answered" && "holder" in com && com.holder === true, isHolder, what);
    for (const [how, one] of [["streamed", end], ["not streamed", whole], ["saved", saved]] as const) {
      fits(one, "held", isSeen, `held, ${what}, ${how}`);
      assert.deepEqual([one.verdict.line, one.followUps.com!.said], [end.verdict.line, com!.said], `held, ${what}, ${how}`);
    }
    const kept = cache.get<object>(KEPT);
    assert.equal(kept !== undefined, what !== "no answer", what);
    // The registrar gives another answer while the page is still known. Nobody is asked for it again.
    for (const state of ["free", "unknown", "nothing"] as const) {
      const fresh = () => {
        const own = new AnswerCache();
        if (kept) own.set(KEPT, kept, 24);
        return own;
      };
      const w = await world(state, page, { cache: fresh() });
      const told = await w.check("name=Zuvaqen");
      const plain = await world(state, page);
      const none = await plain.check("name=Zuvaqen");
      assert.equal(plain.sent.filter(isCom).length + w.sent.filter(isCom).length, 0, `${state}, ${what}: not opened`);
      assert.equal(w.paid().length, plain.paid().length, `${state}, ${what}: no paid call more`);
      fits(none.answer, state, false, `${state}, ${what}, not known`);
      for (const [how, one] of [["streamed", atEnd(told.lines)], ["not streamed", await (await world(state, page, { cache: fresh() })).json("name=Zuvaqen")], ["saved", (await w.check("name=Zuvaqen")).answer]] as const) {
        const said = `${state}, ${what}, ${how}`;
        fits(one, state, isSeen, said);
        assert.equal(one.followUps.com?.said, what === "no answer" ? undefined : com!.said, said);
      }
    }
  }
});

test("CS2 the same when the web search has met the page at the .com too", async () => {
  for (const [what, page, , , title] of PAGES) {
    if (title === undefined) continue;
    const override = (s: Sent) => (isWeb(s) ? reply(200, { results: [{ title, url: COM, content: "" }] }) : undefined);
    for (const state of STATES) {
      const w = await world(state, page, { override });
      const { lines } = await w.check("name=Zuvaqen");
      for (const [how, one] of [["streamed", atEnd(lines)], ["not streamed", await (await world(state, page, { override })).json("name=Zuvaqen")], ["saved", (await w.check("name=Zuvaqen")).answer]] as const) fits(one, state, true, `${state}, ${what}, ${how}`);
    }
  }
  // A page below an address whose first page is gone: only the first page is denied.
  const w = await world("held", loaded("Not found", { status: 404 }), { override: (s) => (isWeb(s) ? reply(200, { results: [{ title: "Log in", url: `${COM}login`, content: "" }] }) : undefined) });
  const end = atEnd((await w.check("name=Zuvaqen")).lines);
  assert.match(end.followUps.com!.said, /^The first page of zuvaqen\.com answers that there is no page \(404\)/);
});

test("CS3 a .com that leads to another address of the name: that one was seen too, and the domains are told once more before the line", async () => {
  for (const [url, isFree] of [["https://zuvaqen.io/", false], ["https://zuvaqen.dev/shop", false], ["https://elsewhere.example/", true]] as const) {
    const host = new URL(url).hostname;
    const w = await world("held", loaded("Zuvaqen: garden tools", { url }));
    const { lines, answer } = await w.check("name=Zuvaqen");
    const types = lines.slice(lines.findIndex((l) => l.type === "done")).map((l) => l.type).filter((t) => t === "domains" || t === "com");
    assert.deepEqual(types, isFree ? ["com"] : ["domains", "com"], host);
    const end = atEnd(lines);
    const stateOf = (one: FullAnswer, domain: string) => domainsIn(one).find((d) => d.domain === domain)?.state;
    if (!isFree) {
      assert.equal(stateOf(answer, host), "free", `${host}: nobody has seen it yet`);
      for (const one of [end, await w.json("name=Zuvaqen")]) {
        assert.equal(stateOf(one, host), "unsure", host);
        assert.doesNotMatch(JSON.stringify(one.verdict), new RegExp(`${host.replace(".", "\\.")}[^"]*can be registered`), host);
      }
    }
    assert.equal(end.verdict.advice, answer.verdict.advice);
  }
  // Also a longer name that was offered.
  const w = await world("held", loaded("Zuvaqen", { url: "https://getzuvaqen.com/" }));
  const { lines, answer } = await w.check("name=Zuvaqen");
  const offered = (one: FullAnswer) => (one.followUps.variants?.state === "answered" ? one.followUps.variants.free.map((d) => d.domain) : []);
  assert.ok(offered(answer).includes("getzuvaqen.com"));
  const told = lines.findLast((l) => l.type === "domains");
  assert.ok(told?.type === "domains" && told.longer.length > 0 && !told.longer.some((d) => d.domain === "getzuvaqen.com"));
  assert.ok(!offered(await w.json("name=Zuvaqen")).includes("getzuvaqen.com"));
});

test("CS4 a page that the question about the kind has met at a domain was seen as well", async () => {
  const override = (s: Sent) => (isKind(s) ? reply(200, { results: [{ title: "Zuvaqen", url: "https://zuvaqen.io/", content: "Zuvaqen is a board game." }] }) : undefined);
  const w = await world("held", loaded("Garden tools"), { override });
  const { lines, answer } = await w.check("name=Zuvaqen&kind=board%20game");
  const io = (one: DomainFact[]) => one.find((d) => d.domain === "zuvaqen.io")?.state;
  assert.equal(io(domainsIn(answer)), "free");
  assert.equal(io(domainsIn(atEnd(lines))), "unsure");
  assert.equal(io(domainsIn((await w.check("name=Zuvaqen&kind=board%20game")).answer)), "unsure");
  // With nothing else found it would have been a name to take.
  const alone = await world("free", null, { override });
  const all = await alone.check("name=Zuvaqen&kind=board%20game");
  const last = all.lines.findLast((l) => l.type === "kind")!;
  assert.ok(last.type === "kind");
  assert.notEqual(last.verdict.advice, "Take it");
  assert.doesNotMatch(JSON.stringify(last.verdict), /zuvaqen\.io[^"]*can be registered/);
});

test("CS6 what a search has of the .com is opened as often as before: a refusal is, a question about cookies is not", async () => {
  for (const [title, opened, line] of [["Access denied", 1, /^zuvaqen\.com opens a page titled “Zuvaqen: garden tools”\.$/], ["Just a moment...", 1, /^zuvaqen\.com opens/], ["Log in", 1, /^zuvaqen\.com opens/],
    ["We value your privacy", 0, /^The web search lists zuvaqen\.com with the title “We value your privacy”\. That is only a question about cookies, so we did not see who is there\.$/], ["Garden tools", 0, /^The web search lists/], ["zuvaqen.com is for sale", 0, /an offer to sell the domain/]] as const) {
    const w = await world("held", loaded("Zuvaqen: garden tools"), { override: (s) => (isWeb(s) ? reply(200, { results: [{ title, url: COM, content: "" }] }) : undefined) });
    const answer = await w.json("name=Zuvaqen");
    assert.match(answer.followUps.com!.said, line, title);
    assert.equal(w.sent.filter(isCom).length, opened, title);
    assert.equal(w.paid().length, 2 + opened + 2, `${title}: with the two second sources`);
    fits(answer, "held", true, title);
  }
});

test("CS5 the page says the same in every part of it", { skip: chromium ? false : "no Chromium is installed here" }, async () => {
  const page = await browser();
  try {
    for (const [what, com, isSeen, isHolder] of PAGES) {
      const cache = new AnswerCache();
      for (const state of ["held", "free"] as const) {
        const own = new AnswerCache();
        if (cache.get(KEPT)) own.set(KEPT, cache.get(KEPT), 24);
        const w = await world(state, com, { cache: state === "held" ? cache : own });
        await page.open(`${w.base}/?name=Zuvaqen`, 375);
        const isOver = `document.getElementById("lines")?.getClientRects().length > 0 && location.origin === "${w.base}" && ${what === "no answer" && state === "free" ? "true" : `!document.getElementById("com").hidden && !/still to be read|being read/.test(document.getElementById("com").innerText)`}`;
        for (let i = 0; i < 400 && !(await page.js(isOver)); i++) await pause(25);
        assert.ok(await page.js(isOver), `${state}, ${what}: ${await page.js(`document.getElementById("com").innerText`)}`);
        const [row, all] = await page.js(`[[...document.querySelectorAll('[data-check="domains"] .domain-list li')].map((n) => n.textContent).find((t) => t.startsWith("zuvaqen.com")), document.querySelector("main").innerText]`) as [string, string];
        const said = `${state}, ${what}: ${row}`;
        assert.match(row, state === "held" ? /cannot be registered/ : isSeen ? new RegExp(UNSURE) : /can be registered, \$/, said);
        if (isSeen) assert.doesNotMatch(all, /(?<!\w)zuvaqen\.com:? can be registered/, said);
        if (isHolder) assert.doesNotMatch(all, DENIES, said);
      }
    }
  } finally {
    await page.close();
  }
});
