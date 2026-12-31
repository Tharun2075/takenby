/** A domain at whose own address a page was seen is never told as one that can be registered, whatever the registrar says. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseName } from "../src/names.ts";
import { UNSURE } from "../src/page-lines.ts";
import { refusedWhy } from "../src/place-rule.ts";
import { presentRules, runCheck, runStep, type StreamLine } from "../src/server.ts";
import { rank } from "../src/shortlist.ts";
import { judge } from "../src/verdict.ts";
import { browser, found as chromium, pause } from "./browser.ts";
import { invented, PAID } from "./holders.ts";
import { reply, type Sent, setup } from "./helpers.ts";

const NAME = parseName("Zuvaqen");
type State = "free" | "held" | "unknown";
const isWeb = (s: Sent) => /company, product or app/.test(s.body?.query ?? "");
const isRegistrar = (s: Sent) => s.route_id.startsWith("vercel");
const free = (domain: string) => ({ domain, available: true, price: 10, renewalPrice: 12, years: 1, premium: false });
/** The registrar says `states` of the domains named there, and of all others that they are free. */
const registrar = (s: Sent, states: Record<string, State>) => reply(200, { results: (s.body.domains as string[]).flatMap((domain) => (states[domain] === "unknown" ? [] : states[domain] === "held" ? [{ domain, available: false }] : [free(domain)])) });

interface World { results?: object[]; states?: Record<string, State>; places?: string[]; more?: (s: Sent) => unknown }
async function run({ results = [], states = {}, places = [], more = () => undefined }: World) {
  const { checker, sent } = setup({ override: (s) => more(s) ?? (isWeb(s) ? reply(200, { results }) : isRegistrar(s) ? registrar(s, states) : undefined) });
  const lines: StreamLine[] = [];
  const answer = await runCheck(checker, NAME, places, (line) => lines.push(line));
  return { answer, lines, checker, paid: sent.filter((s) => PAID.test(s.route_id)).length };
}
const stateOf = (answer: Awaited<ReturnType<typeof run>>["answer"], domain: string) => answer.checks.domains.state === "answered" ? answer.checks.domains.facts.domains.find((d) => d.domain === domain) : undefined;

/** The page is on the site that the visitor chose, which refuses to show it when it is opened. */
const refusing = (domain: string): World => ({ places: [domain], more: (s) => {
  if ((s.body?.include_domains ?? s.body?.includeDomains)?.[0] === domain && !isWeb(s)) return reply(200, { results: [{ title: "Zuvaqen", url: `https://${domain}/zuvaqen` }] });
  return s.route_id.startsWith("firecrawl") ? reply(200, { success: true, data: { markdown: "", metadata: { statusCode: 403, title: "", url: s.body.url } } }) : undefined;
} });
const at = (title: string) => (domain: string): World => ({ results: [{ title: title.replaceAll("OWN", domain).replaceAll("OTHER", domain === "zuvaqen.com" ? "zuvaqen.app" : "zuvaqen.com"), url: `https://${domain}/` }] });
const PAGES: Record<string, (domain: string) => World> = {
  "an ordinary website": at("Zuvaqen: lamps by hand"), "a website that does not name itself so": at("Welcome"), "an offer": at("OWN is for sale | HugeDomains"), "an offer of another domain": at("OTHER is for sale"),
  "a parked page": at("OWN - parked"), "a refusal": at("Access denied"), "a page that its site did not show us": refusing,
  "a part of it": (domain) => ({ results: [{ title: "Mirabel", url: `https://shop.${domain}/` }] }),
};

test("ST1 whatever page was seen at a domain, a registrar who says that it is free is not repeated; one who says that it is held, or nothing, is", async () => {
  for (const [what, world] of Object.entries(PAGES)) for (const own of ["zuvaqen.com", "zuvaqen.io"]) for (const state of ["free", "held", "unknown"] as State[]) {
    const said = `${what}, ${own}, ${state}`;
    const { answer, lines } = await run({ ...world(own), states: { [own]: state } });
    const { verdict } = answer;
    const now = stateOf(answer, own)!;
    assert.equal(now.state, state === "free" ? "unsure" : state, said);
    if (state !== "free") continue;
    assert.deepEqual(Object.keys(now), ["domain", "state", "url"], `${said}: no price`);
    assert.equal(verdict.advice, "Look closer", said);
    // Everything that is sent, and so everything that is drawn or saved.
    assert.doesNotMatch(JSON.stringify(answer), new RegExp(`"domain":"${own}","state":"free"|${own}(?: and [\\w.]+)? can be registered|"${own}":`), said);
    if (own === "zuvaqen.com") assert.deepEqual([verdict.cells.domains.state, verdict.cells.domains.text], ["note", `${own} is ${UNSURE}`], said);
    // The other endings were not seen, so of them the registrar's answer stays, with the price.
    assert.deepEqual([stateOf(answer, "zuvaqen.dev")!.state, stateOf(answer, "zuvaqen.dev")!.price], ["free", 10], said);
    const last = lines.findLast((l) => l.type === "domains" || (l.type === "check" && l.result.id === "domains"))!;
    assert.doesNotMatch(JSON.stringify(last), new RegExp(`"domain":"${own}","state":"free"`), `${said}: also while it runs`);
    assert.deepEqual(judge(answer), verdict, `${said}: a saved answer is judged the same`);
  }
});

test("ST2 an offer elsewhere of a domain at which no page was seen is not told as free either, and every other domain keeps the registrar's answer", async () => {
  const { answer } = await run({ results: [{ title: "Zuvaqen.com is for sale", url: "https://zuvaqen.io/" }] });
  assert.deepEqual([stateOf(answer, "zuvaqen.io")!.state, stateOf(answer, "zuvaqen.com")!.state], ["unsure", "unsure"]);
  assert.deepEqual(stateOf(answer, "zuvaqen.com"), { domain: "zuvaqen.com", state: "unsure", offered: "offered for sale", url: stateOf(answer, "zuvaqen.com")!.url }, "no price");
  assert.deepEqual([stateOf(answer, "zuvaqen.dev")!.state, stateOf(answer, "zuvaqen.dev")!.price], ["free", 10]);
  assert.deepEqual(answer.verdict.offered, { "zuvaqen.com": "offered for sale" });
});

test("ST3 the domains are told once more when a page was seen after them, and not when nothing changed", async () => {
  const wait = <T>(value: T, ms: number) => new Promise<T>((done) => setTimeout(() => done(value), ms));
  const results = [{ title: "Zuvaqen: lamps", url: "https://zuvaqen.com/" }];
  const late = (slow: (s: Sent) => boolean) => run({ more: (s) => (isWeb(s) ? wait(reply(200, { results }), slow(s) ? 80 : 0) : isRegistrar(s) ? wait(registrar(s, {}), slow(s) ? 80 : 0) : undefined) });
  const told = (lines: StreamLine[]) => lines.flatMap((l) => (l.type === "domains" ? [["again", l.domains[0]!.state]] : l.type === "check" && l.result.id === "domains" && l.result.state === "answered" ? [["first", (l.result.facts as { domains: { state: string }[] }).domains[0]!.state]] : []));
  assert.deepEqual(told((await late(isWeb)).lines), [["first", "free"], ["again", "unsure"]]);
  assert.deepEqual(told((await late(isRegistrar)).lines), [["first", "unsure"]]);
  assert.deepEqual(told((await run({})).lines), [["first", "free"]]);
});

test("ST4 a longer name at which a page was seen is not offered, and the others are", async () => {
  const states: Record<string, State> = { "zuvaqen.com": "held" };
  const longer = async (results: object[]) => {
    const { variants } = (await run({ states, results })).answer.followUps;
    return variants?.state === "answered" ? variants.free.map((d) => d.domain) : null;
  };
  const all = await longer([]);
  assert.ok(all?.includes("getzuvaqen.com"));
  for (const title of ["Get Zuvaqen", "Mirabel"]) assert.deepEqual(await longer([{ title, url: "https://getzuvaqen.com/" }]), all!.filter((d) => d !== "getzuvaqen.com"), title);
});

test("ST5 websites that are looked for afterwards change what is told of the domains, and so does a saved run", async () => {
  const { answer, checker } = await run({});
  const lines: StreamLine[] = [];
  const onSites = async () => ({ sites: { kind: "lamp", words: [], service: "exa", ms: 1, cached: false, state: "answered" as const, of: 3, sites: [{ site: "zuvaqen.io", times: 2 }], more: 0 }, places: [], ran: [] });
  await runStep(Object.assign(Object.create(checker), { onSites }), NAME, answer, answer.verdict, { known: { kind: "lamp" } } as never, {} as never, {} as never, (l) => lines.push(l));
  assert.deepEqual(lines.flatMap((l) => (l.type === "domains" ? l.domains.filter((d) => d.state === "unsure").map((d) => d.domain) : [])), ["zuvaqen.io"]);

  // As a run was recorded before this rule.
  const seen = await run({ results: [{ title: "Zuvaqen: lamps", url: "https://zuvaqen.com/" }] });
  const { domains } = answer.checks;
  const old = { recordedAt: "2026-12-30T00:00:00Z", name: "Zuvaqen", lines: [{ type: "check", result: domains }, { type: "done", answer: { ...seen.answer, checks: { ...seen.answer.checks, domains } } }] };
  assert.doesNotMatch(JSON.stringify(presentRules(old as never)), /"domain":"zuvaqen.com","state":"free"|zuvaqen\.com can be registered/);
});

test("ST6 in a comparison such a name is not put first for its domain, and no call is added", async () => {
  const [seen, plain] = [await run(PAGES["an offer"]!("zuvaqen.com")), await run({})];
  assert.equal(seen.paid, plain.paid);
  const list = rank([seen, plain].map(({ answer }, i) => ({ name: `Zuvaqen${i}`, verdict: answer.verdict, ran: answer.ran })));
  assert.deepEqual(list.top, ["Zuvaqen1"]);
  assert.equal(list.names.find((n) => n.name === "Zuvaqen0")!.cells.domains.text, `zuvaqen.com is ${UNSURE}`);
});

const REFUSED: [string, string][] = [
  ["Access denied", "the site refused to show us the page"], ["403 Forbidden", "the site refused to show us the page"], ["Error 403 (Forbidden)", "the site refused to show us the page"], ["Access denied | OWN used Cloudflare to restrict access", "the site refused to show us the page"],
  ["Just a moment...", "the site showed us a robot check"], ["Attention Required! | Cloudflare", "the site showed us a robot check"], ["Please confirm that you are human", "the site showed us a robot check"],
  ["503 Service Temporarily Unavailable", "the site showed us an error"], ["Log in", "the site asked us to sign in"], ["Sign in | Zuvaqen", "the site asked us to sign in"], ["We value your privacy", "the site showed us only a question about cookies"],
];
test("ST7 a search result at the name's own address whose title shows a refusal is no holder and no use: it was found and not confirmed", async () => {
  const usual = (await run({})).paid;
  for (const own of ["zuvaqen.com", "zuvaqen.io"]) for (const [title, why] of REFUSED) {
    const results = [{ title: title.replace("OWN", own), url: `https://${own}/` }];
    const { answer: { verdict, ...answer }, paid } = await run({ results });
    const said = `${title}, ${own}`;
    assert.equal(paid, usual, said);
    assert.equal(verdict.line, `Look closer. A page was found on ${own}, but it was not confirmed.`, said);
    assert.deepEqual([verdict.advice, verdict.uses, verdict.taken], ["Look closer", [], []], said);
    assert.deepEqual(verdict.reasons.map((r) => [r.level, r.text]), [["note", `A page was found on ${own}, but it was not confirmed, because ${why}`]], said);
    assert.equal(answer.checks.web.state === "answered" && answer.checks.web.facts.site, null, said);
    const held = (await run({ results, states: { "zuvaqen.com": "held" } })).answer.verdict;
    assert.equal(held.line, `Look closer. zuvaqen.com cannot be registered, and a page was found on ${own}, but it was not confirmed.`, said);
  }
  // Another page of the same address was seen, so the site is known.
  const both = await run({ results: [{ title: "Log in", url: "https://zuvaqen.com/login" }, { title: "Zuvaqen: lamps", url: "https://zuvaqen.com/" }] });
  assert.deepEqual(both.answer.verdict.reasons.map((r) => r.text), ["The website zuvaqen.com has this name"]);
});

test("ST8 a page whose title only contains such words stays what it is, and so does a refusal on another site", async () => {
  for (const title of ["Access Denied: the film", "Moment - a watch", "Captcha - a board game", "Forbidden (musical)", "Security checklist", "Cookie settings: how to"]) {
    assert.equal(refusedWhy(title, "Zuvaqen", "zuvaqen.com"), null, title);
    for (const own of ["zuvaqen.com", "zuvaqen.io"]) assert.equal((await run({ results: [{ title, url: `https://${own}/` }] })).answer.verdict.line, `Look closer. The website ${own} has this name.`, title);
  }
  assert.equal(refusedWhy("Forbidden", "Forbidden", "forbidden.com"), null, "the name itself");
  const elsewhere = await run({ results: [{ title: "Access denied", url: "https://shop.example/zuvaqen" }] });
  assert.deepEqual([elsewhere.answer.verdict.reasons, elsewhere.answer.verdict.uses], [[], []]);
});

test("ST9 the new question for a check without an answer tells a refusal the same way", async () => {
  const down = (title: string) => run({ more: (s) => (isRegistrar(s) ? reply(500, null) : /tavily|exa/.test(s.route_id) && !isWeb(s) && JSON.stringify(s.body).includes("zuvaqen.com") ? reply(200, { results: [{ title, url: "https://zuvaqen.com/" }] }) : undefined) });
  const [refused, real] = [await down("Just a moment..."), await down("Lamps")];
  assert.ok(real.answer.verdict.reasons.some((r) => r.text === "zuvaqen.com has a website"), "as before");
  assert.deepEqual(refused.answer.verdict.reasons.map((r) => r.text), ["A page was found on zuvaqen.com, but it was not confirmed, because the site showed us a robot check"]);
  assert.equal(refused.paid, real.paid);
});

test("ST10 on the page no card, price or list says that such a domain can be registered", { skip: chromium ? false : "no Chromium is installed here" }, async () => {
  const page = await browser();
  const w = await invented({ limits: { daily: 1000, event: 1000, visitor: 1000 }, override: (s) => (isWeb(s) ? reply(200, { results: [{ title: "Zuvaqen.com is for sale | HugeDomains", url: "https://zuvaqen.com/" }, { title: "Just a moment...", url: "https://zuvaqen.io/" }] }) : isRegistrar(s) ? registrar(s, {}) : undefined) });
  try {
    await page.open(`${w.base}/?name=Zuvaqen`, 375);
    for (let i = 0; i < 400 && !(await page.js(`document.getElementById("lines")?.getClientRects().length > 0 && location.origin === "${w.base}"`)); i++) await pause(25);
    const rows = await page.js(`[...document.querySelectorAll('[data-check="domains"] .domain-list li')].map((n) => n.textContent)`) as string[];
    for (const own of ["zuvaqen.com", "zuvaqen.io"]) assert.equal(rows.find((r) => r.startsWith(own)), `${own}: ${UNSURE}`);
    assert.match(rows.find((r) => r.startsWith("zuvaqen.dev"))!, /can be registered, \$10/);
    assert.doesNotMatch(await page.js(`document.querySelector("main").innerText`), /zuvaqen\.(?:com|io)(?: and [\w.]+)?:? can be registered/);
  } finally {
    await page.close();
    w.close();
  }
});
