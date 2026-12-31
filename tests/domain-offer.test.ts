/** A page that only offers a domain of the name shows nobody who uses it, and the address is taken all the same. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { offerOf } from "../src/domain-offer.ts";
import { parseName, spellingsOf } from "../src/names.ts";
import { needOf } from "../src/needs.ts";
import { missingPage, webMentions } from "../src/readers.ts";
import { rank } from "../src/shortlist.ts";
import { judge, NOT_CONFIRMED } from "../src/verdict.ts";
import { browser, found as chromium, pause } from "./browser.ts";
import { invented, PAID } from "./holders.ts";
import { reply, type Sent, setup } from "./helpers.ts";

const NAME = parseName("Zuvaqen");
const COM = "https://zuvaqen.com/";
interface Page { title: string; url: string; content?: string }
const isWeb = (s: Sent) => /company, product or app/.test(s.body?.query ?? "");
/** `held`: the endings that the registrar will not register. */
async function look(results: Page[], held: string[] = [], more: (s: Sent) => unknown = () => undefined) {
  const { checker, sent } = setup({ override: (s) => more(s) ?? (isWeb(s) ? reply(200, { results })
    : s.route_id.startsWith("vercel") ? reply(200, { results: s.body.domains.map((domain: string) => (held.some((end) => domain === `zuvaqen.${end}`) ? { domain, available: false } : { domain, available: true, price: 10, renewalPrice: 10, years: 1, premium: false })) }) : undefined) });
  const answer = await checker.check(NAME);
  return { answer, verdict: judge(answer), paid: sent.filter((s) => PAID.test(s.route_id)).length };
}
const says = (title: string, url = COM, text = "", name = NAME.display) => offerOf({ title, url: new URL(url), text }, name, spellingsOf(name));

/** [title, address, what is said] */
const OFFERS: [string, string, string][] = [
  ["Zuvaqen - Premium domain broker service", COM, "zuvaqen.com opens a page that offers the domain for sale"],
  ["Zuvaqen.io domain name is for sale", "https://zuvaqen.io/", "zuvaqen.io opens a page that offers the domain for sale"],
  ["The domain name zuvaqen.com may be for sale. Inquire now!", "https://www.zuvaqen.com/lander", "zuvaqen.com opens a page that offers the domain for sale"],
  ["Buy zuvaqen.com | This domain is for sale", "https://ww1.zuvaqen.com/", "zuvaqen.com opens a page that offers the domain for sale"],
  ["Zuvaqen.com is for sale", "https://zuvaqen.io/", "zuvaqen.io opens a page that offers the domain zuvaqen.com for sale"],
  ["Zuvaqen | Domain broker", COM, "zuvaqen.com opens a page that offers the domain for sale"],
  ["zuvaqen.com - parked", COM, "zuvaqen.com opens a page that says that the domain is parked"],
  ["Zuvaqen.com is for sale | HugeDomains", "https://www.hugedomains.com/domain_profile.cfm?d=zuvaqen.com", "A page on hugedomains.com says that the domain zuvaqen.com is for sale"],
  ["Zuvaqen - Premium domain name for sale", "https://names.example/zuvaqen", "A page on names.example says that a domain of this name is for sale"],
];
const FREE = /can be registered|no exact page|no page with|nobody with exactly|take it|small use|has this name|has a website/i;

test("DO1 a page that offers the domain is told as that, counts as no use, and nothing says that the name or the address is free", async () => {
  for (const [title, url, said] of OFFERS) {
    const { verdict } = await look([{ title, url }]);
    assert.equal(verdict.line, `Look closer. ${said}.`, title);
    assert.deepEqual([verdict.advice, verdict.uses, verdict.taken], ["Look closer", [], []], title);
    assert.deepEqual(verdict.reasons.map((r) => [r.level, r.text]), [["note", said]], title);
    assert.doesNotMatch(JSON.stringify([verdict.line, verdict.reason, verdict.rest, verdict.lines, verdict.reasons, verdict.cells.web]), FREE, title);
    assert.deepEqual(verdict.lines.who, ["We name no holder."], title);
    // The registrar said that it can be registered. Of the address that is offered nobody hears that.
    const ofCom = said.includes("zuvaqen.com") || said.includes("this name");
    assert.equal(verdict.cells.domains.state, ofCom ? "note" : "free", title);
    if (ofCom) assert.doesNotMatch(verdict.cells.domains.text, FREE, title);
    assert.ok(Object.keys(verdict.offered!).includes(ofCom ? "zuvaqen.com" : "zuvaqen.io"), title);
  }
});

test("DO2 what the registrar says of a domain that it will not register stays, and the page is a remark beside it", async () => {
  const { verdict } = await look([{ title: "Zuvaqen.com is for sale | HugeDomains", url: "https://www.hugedomains.com/domain_profile.cfm?d=zuvaqen.com" }], ["com"]);
  assert.equal(verdict.line, "Look closer. zuvaqen.com cannot be registered, and a page on hugedomains.com says that the domain zuvaqen.com is for sale.");
  assert.deepEqual(verdict.reasons.map((r) => [r.level, r.check]), [["clash", "domains"], ["note", "web"]]);
  assert.deepEqual([verdict.cells.domains.state, verdict.cells.domains.text], ["clash", "zuvaqen.com cannot be registered"]);
  assert.ok(!verdict.notChecked.includes(NOT_CONFIRMED), "nobody doubts it");
});

test("DO3 many such pages have no title but the address, and say it in their first words", () => {
  const own = { own: "zuvaqen.com" };
  assert.deepEqual(says("zuvaqen.com", COM, "zuvaqen.com is for sale! Get a price in 24 hours."), own);
  assert.deepEqual(says("zuvaqen.com", COM, "This domain may be for sale. Buy this domain"), own);
  assert.deepEqual(says("", COM, "The domain zuvaqen.com is parked."), { ...own, parked: true });
  for (const [title, text] of [["Zuvaqen", "Buy this domain and thousands more in our shop."], ["Zuvaqen - Lamps", "zuvaqen.com is for sale"], ["zuvaqen.com", "Is this domain for sale? Ask our brokers."], ["zuvaqen.com", "zuvaqen.com is for sale by owner homes"], ["zuvaqen.com", "Handmade lamps."]] as const) assert.equal(says(title, COM, text), null, `${title}: ${text}`);
});

/** Firms that may be real, on the name's own address. */
const FIRMS = [
  "Zuvaqen | NameBrokers", "Zuvaqen - Domain Brokers", "Zuvaqen: domain broker services for buyers", "Zuvaqen Insurance Brokers", "Zuvaqen - Broker service for freight", "Zuvaqen Domain Registration and Hosting",
  "Zuvaqen - Domain names for sale", "Zuvaqen: Buy and sell domain names", "Zuvaqen - Domain monitoring", "Zuvaqen | Public Domain Books", "Zuvaqen - Homes for sale", "Zuvaqen.com - For sale by owner", "Zuvaqen.com for sale by owner",
  "Zuvaqen | Estate Sales", "Zuvaqen - Point of Sale software", "Zuvaqen Summer Sale", "Zuvaqen - Used cars for sale", "Zuvaqen - Parked", "Zuvaqen - Parked car finder", "Zuvaqen: domain-driven design tools", "Zuvaqen - The domain expert", "Zuvaqen - Premium domains",
];
test("DO4 a firm with broker, domain, sale or parked in its title is no offer, and keeps the words it had", async () => {
  for (const title of FIRMS) {
    assert.equal(says(title), null, title);
    const { verdict } = await look([{ title, url: COM }]);
    assert.equal(verdict.line, "Look closer. The website zuvaqen.com has this name.", title);
  }
  // News of a firm, a register's page about one, and a longer name.
  for (const [title, url] of [["Zuvaqen.com is for sale", "https://news.example/zuvaqen"], ["Zuvaqen - Premium domain broker service", "https://firms.example/domains/zuvaqen"], ["Zuvaqenlabs.com is for sale", "https://domains.example/zuvaqenlabs.com"], ["Buy Zuvaqen lamps", "https://domains.example/x"]] as const) assert.equal(says(title, url), null, title);
});

test("DO5 a real website beside an offer is told as before, whichever came first", async () => {
  const [offer, site] = [{ title: "Zuvaqen.io domain name is for sale", url: "https://zuvaqen.io/" }, { title: "Zuvaqen: lamps by hand", url: COM }];
  for (const results of [[offer, site], [site, offer]]) {
    const { verdict } = await look(results, ["com"]);
    assert.equal(verdict.line, "Look closer. zuvaqen.com cannot be registered and has a website.");
    assert.deepEqual(verdict.taken, ["zuvaqen.com"]);
    assert.ok(verdict.reasons.some((r) => r.level === "note" && r.text === "zuvaqen.io opens a page that offers the domain for sale"));
  }
  const facts = webMentions.read({ results: [offer, site] }, NAME, needOf("web").ways[0]!);
  assert.deepEqual([facts.site?.title, facts.mentions.length], ["zuvaqen.com", 2]);
});

test("DO6 the new question for a check without an answer tells such a page the same way", async () => {
  const input = { id: "domains", name: NAME } as const;
  const offer = { title: "zuvaqen.com is for sale", url: COM };
  const read = (results: object[]) => missingPage.read({ results }, input, needOf("web").ways[0]!).page;
  assert.deepEqual(read([offer])?.offer, { own: "zuvaqen.com" });
  assert.equal(read([offer, { title: "Zuvaqen lamps", url: `${COM}lamps` }])?.offer, undefined);
  const down = (page: object) => look([], [], (s) => (s.route_id.startsWith("vercel") ? reply(500, null) : /tavily|exa/.test(s.route_id) && !isWeb(s) && JSON.stringify(s.body).includes("zuvaqen.com") ? reply(200, { results: [page] }) : undefined));
  const [found, real] = [await down(offer), await down({ title: "Zuvaqen lamps", url: COM })];
  assert.ok(real.verdict.reasons.some((r) => r.text === "zuvaqen.com has a website"), "a real page, as before");
  assert.ok(found.verdict.reasons.some((r) => r.level === "note" && r.text === "zuvaqen.com opens a page that offers the domain for sale"));
  assert.doesNotMatch(JSON.stringify([found.verdict.line, found.verdict.reasons]), /has a website/);
  assert.equal(found.paid, real.paid);
});

test("DO7 in a comparison the address is not said to be one that can be registered, and no call is added", async () => {
  const [offered, plain] = [await look([{ title: "Zuvaqen.com is for sale", url: COM }]), await look([])];
  assert.equal(offered.paid, plain.paid);
  const list = rank([offered, plain].map(({ answer, verdict }, i) => ({ name: `Zuvaqen${i}`, verdict, ran: answer.ran })));
  const of = (name: string) => list.names.find((n) => n.name === name)!;
  assert.deepEqual([of("Zuvaqen0").cells.domains.text, of("Zuvaqen0").advice], ["zuvaqen.com is offered for sale", "Look closer"]);
  assert.deepEqual([of("Zuvaqen1").cells.domains.text, of("Zuvaqen1").advice], ["zuvaqen.com can be registered", "Take it"]);
  assert.deepEqual(list.top, ["Zuvaqen1"]);
});

test("DO8 on the page the card of the domains does not say that the offered address can be registered", { skip: chromium ? false : "no Chromium is installed here" }, async () => {
  const page = await browser();
  const w = await invented({ limits: { daily: 1000, event: 1000, visitor: 1000 }, override: (s) => (isWeb(s) ? reply(200, { results: [{ title: "Zuvaqen.com is for sale", url: COM }] }) : undefined) });
  try {
    await page.open(`${w.base}/?name=Zuvaqen`, 375);
    for (let i = 0; i < 400 && !(await page.js(`document.getElementById("lines")?.getClientRects().length > 0 && location.origin === "${w.base}"`)); i++) await pause(25);
    const rows = await page.js(`[...document.querySelectorAll('[data-check="domains"] .domain-list li')].map((n) => n.textContent)`) as string[];
    assert.equal(rows.find((r) => r.startsWith("zuvaqen.com")), "zuvaqen.com: offered for sale");
    assert.match(rows.find((r) => r.startsWith("zuvaqen.io"))!, /^zuvaqen\.io: can be registered, \$/);
    assert.match(await page.js(`document.querySelector('[data-check="web"] .body').textContent`), /zuvaqen\.com, a page titled “Zuvaqen\.com is for sale”/);
    assert.doesNotMatch(await page.js(`document.querySelector("main").innerText`), /zuvaqen\.com can be registered|No exact page|has this name/);
  } finally {
    await page.close();
    w.close();
  }
});
