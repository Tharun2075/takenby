/** A page that only offers a domain of the name shows nobody who uses it, and the address is taken all the same. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { offerOf } from "../src/domain-offer.ts";
import { parseName, spellingsOf } from "../src/names.ts";
import { needOf } from "../src/needs.ts";
import { missingPage, webMentions } from "../src/readers.ts";
import { UNSURE } from "../src/page-lines.ts";
import { rank } from "../src/shortlist.ts";
import { judge, NOT_CONFIRMED } from "../src/verdict.ts";
import { browser, found as chromium, pause } from "./browser.ts";
import { invented, PAID } from "./holders.ts";
import { reply, type Sent, setup } from "./helpers.ts";

const NAME = parseName("Zuvaqen");
const COM = "https://zuvaqen.com/";
interface Page { title: string; url: string; content?: string }
const isWeb = (s: Sent) => /company, product or app/.test(s.body?.query ?? "");
/** `held`: the endings that the registrar will not register. `unknown`: those of which its answer says nothing. */
async function look(results: Page[], held: string[] = [], more: (s: Sent) => unknown = () => undefined, unknown: string[] = []) {
  const { checker, sent } = setup({ override: (s) => more(s) ?? (isWeb(s) ? reply(200, { results })
    : s.route_id.startsWith("vercel") ? reply(200, { results: s.body.domains.filter((domain: string) => !unknown.some((end) => domain === `zuvaqen.${end}`)).map((domain: string) => (held.some((end) => domain === `zuvaqen.${end}`) ? { domain, available: false } : { domain, available: true, price: 10, renewalPrice: 10, years: 1, premium: false })) }) : undefined) });
  const answer = await checker.check(NAME);
  return { answer, verdict: judge(answer), paid: sent.filter((s) => PAID.test(s.route_id)).length };
}
const says = (title: string, url = COM) => offerOf({ title, url: new URL(url) }, NAME.display, spellingsOf(NAME.display));

/** [title, address, what is said] */
const OFFERS: [string, string, string][] = [
  ["zuvaqen.com - This domain is for sale", COM, "zuvaqen.com opens a page that offers the domain for sale"],
  ["Zuvaqen.io domain name is for sale", "https://zuvaqen.io/", "zuvaqen.io opens a page that offers the domain for sale"],
  ["The domain name zuvaqen.com may be for sale. Inquire now!", "https://www.zuvaqen.com/lander", "zuvaqen.com opens a page that offers the domain for sale"],
  ["Buy zuvaqen.com | This domain is for sale", "https://ww1.zuvaqen.com/", "zuvaqen.com opens a page that offers the domain for sale"],
  ["Zuvaqen.com is for sale", "https://zuvaqen.io/", "zuvaqen.io opens a page that offers the domain zuvaqen.com for sale"],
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
    // Where the page itself stands, that it was seen there says more (tests/seen-there.test.ts).
    const own = /^https:\/\/(?:ww\w\.)?zuvaqen\.com\//.test(url);
    assert.deepEqual(Object.keys(verdict.offered!), ofCom && !own ? ["zuvaqen.com"] : [], title);
  }
});

test("DO2 what the registrar says of a domain that it will not register stays, and the page is a remark beside it", async () => {
  const { verdict } = await look([{ title: "Zuvaqen.com is for sale | HugeDomains", url: "https://www.hugedomains.com/domain_profile.cfm?d=zuvaqen.com" }], ["com"]);
  assert.equal(verdict.line, "Look closer. zuvaqen.com cannot be registered, and a page on hugedomains.com says that the domain zuvaqen.com is for sale.");
  assert.deepEqual(verdict.reasons.map((r) => [r.level, r.check]), [["clash", "domains"], ["note", "web"]]);
  assert.deepEqual([verdict.cells.domains.state, verdict.cells.domains.text], ["clash", "zuvaqen.com cannot be registered"]);
  assert.ok(!verdict.notChecked.includes(NOT_CONFIRMED), "nobody doubts it");
});

test("DO3 the text of a page is not read: a site that is used can speak of a sale too", async () => {
  for (const content of ["Every lamp on zuvaqen.com is for sale", "We hear of mails saying that zuvaqen.com is for sale. They are fraud.", "zuvaqen.com is for sale. That is what the mails say. They are fraud.", "zuvaqen.com is for sale! Get a price in 24 hours."]) {
    for (const [held, unknown, line] of [[[], [], "The website zuvaqen.com has this name"], [["com"], [], "zuvaqen.com cannot be registered and has a website"], [[], ["com"], "The website zuvaqen.com has this name"]] as const) {
      for (const title of ["Zuvaqen", "zuvaqen.com"]) {
        const { verdict } = await look([{ title, url: COM, content }], [...held], () => undefined, [...unknown]);
        assert.equal(verdict.reason, `${line}.`, `${title}: ${content}`);
        assert.equal(verdict.offered, undefined);
      }
    }
    const elsewhere = await look([{ title: "Zuvaqen", url: "https://shop.example/domains/zuvaqen.com", content }]);
    assert.equal(elsewhere.verdict.offered, undefined, content);
    assert.equal(elsewhere.verdict.reasons[0]!.text, "The page \"Zuvaqen\" has this name");
  }
});

/** Firms that may be real, on the name's own address. */
const FIRMS = [
  "Zuvaqen | Premium Domain Broker Service", "Zuvaqen - Premium domain name for sale", "Zuvaqen | NameBrokers", "Zuvaqen - Domain Brokers", "Zuvaqen: domain broker services for buyers", "Zuvaqen Insurance Brokers", "Zuvaqen - Broker service for freight", "Zuvaqen Domain Registration and Hosting",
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
  assert.deepEqual([of("Zuvaqen0").cells.domains.text, of("Zuvaqen0").advice], [`zuvaqen.com is ${UNSURE}`, "Look closer"]);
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
    assert.equal(rows.find((r) => r.startsWith("zuvaqen.com")), `zuvaqen.com: ${UNSURE}`);
    assert.match(rows.find((r) => r.startsWith("zuvaqen.io"))!, /^zuvaqen\.io: can be registered, \$/);
    assert.match(await page.js(`document.querySelector('[data-check="web"] .body').textContent`), /zuvaqen\.com, a page titled “Zuvaqen\.com is for sale”/);
    assert.doesNotMatch(await page.js(`document.querySelector("main").innerText`), /zuvaqen\.com can be registered|No exact page|has this name/);
  } finally {
    await page.close();
    w.close();
  }
});

const SEDO = { title: "Zuvaqen - Domain name for sale | Sedo", url: "https://sedo.com/offer/4711" };
const WHICH = "not certain: a page offers a domain of this name for sale";
test("DO9 when the page does not say which domain it offers, the .com is told neither as offered nor as free", async () => {
  const said = "A page on sedo.com says that a domain of this name is for sale";
  const [free, held, unknown] = [await look([SEDO]), await look([SEDO], ["com"]), await look([SEDO], [], undefined, ["com"])];
  assert.deepEqual([free, held, unknown].map((r) => r.verdict.line), [`Look closer. ${said}.`, `Look closer. zuvaqen.com cannot be registered, and a${said.slice(1)}.`, `Look closer. ${said}.`]);
  assert.deepEqual([free, held, unknown].map((r) => r.verdict.offered), [{ "zuvaqen.com": WHICH }, {}, { "zuvaqen.com": WHICH }]);
  assert.deepEqual([free, held, unknown].map((r) => r.verdict.cells.domains.text), [WHICH, "zuvaqen.com cannot be registered", "the registrar's answer about zuvaqen.com says nothing"]);
  for (const { verdict, answer } of [free, held, unknown]) {
    assert.deepEqual([verdict.advice, verdict.uses], ["Look closer", []]);
    assert.doesNotMatch(JSON.stringify([verdict, rank([{ name: "Zuvaqen", verdict, ran: answer.ran }])]), /zuvaqen\.com is (?:offered|parked)|offered for sale|zuvaqen\.com can be registered/);
  }
  assert.ok(held.verdict.notChecked.includes(NOT_CONFIRMED), "the registrar's word stays in doubt, because the page may mean another domain");
  // A second page that names the domain says which.
  const both = await look([SEDO, { title: "The domain name zuvaqen.com is for sale", url: "https://names.example/1" }]);
  assert.deepEqual(both.verdict.offered, { "zuvaqen.com": "offered for sale" });
});

/** Titles of a site that is used, of news, and of what is not certain. */
const USED = [
  "Every lamp on zuvaqen.com is for sale", "Every lamp of Zuvaqen for sale", "Is zuvaqen.com for sale? No", "Is zuvaqen.com for sale?", "zuvaqen.com is for sale?", "zuvaqen.com is for sale? Beware of fraud", "zuvaqen.com is for sale. Beware of fraud",
  "zuvaqen.com is for sale! Not true", "zuvaqen.com for sale? | HugeDomains", "Zuvaqen lamps | for sale", "zuvaqen.com is for sale...", "zuvaqen.com is not for sale", "The domain zuvaqen.com is not for sale", "zuvaqen.com is no longer for sale", "“zuvaqen.com is for sale”",
  "Zuvaqen.com is for sale after ten years", "Zuvaqen.com is for sale, says its founder", "Zuvaqen.com is for sale for $2 million after a bad year", "News: zuvaqen.com is for sale", "Domain for sale", "Zuvaqen - Domain for sale", "Domain for sale | Zuvaqen", "Zuvaqen: Domain for Sale (a novel)", "Domain name for sale | Zuvaqen",
  "Buy zuvaqen.com", "Zuvaqen - Domain parking", "zuvaqen.com is parked outside", "Zuvaqen - Parked domain",
];
test("DO10 a title of a site that is used, of news or with an open question is no offer, on the name's own address and elsewhere, whatever the registrar says", async () => {
  for (const title of USED) {
    for (const url of [COM, `${COM}blog/1`, "https://news.example/domains/zuvaqen.com"]) assert.equal(says(title, url), null, `${title} ${url}`);
    for (const [held, unknown] of [[[], []], [["com"], []], [[], ["com"]]]) {
      const [own, other] = [await look([{ title, url: COM }], held, undefined, unknown), await look([{ title, url: "https://news.example/domains/zuvaqen.com" }], held, undefined, unknown)];
      assert.equal(own.verdict.reason, held!.length > 0 ? "zuvaqen.com cannot be registered and has a website." : "The website zuvaqen.com has this name.", title);
      for (const { verdict } of [own, other]) assert.ok(!verdict.offered && !/offers the domain|is for sale\.?$|is parked$/.test(verdict.reasons.filter((r) => !r.text.includes('"')).map((r) => r.text).join("\n")), title);
    }
  }
  // An offer in so many words, but as an article or a product of the site, or on a part of it that may be a customer's.
  for (const url of [`${COM}blog/domain-name-for-sale`, `${COM}products/7`, "https://shop.zuvaqen.com/"]) for (const title of ["Zuvaqen - Domain name for sale", "This domain is for sale", "zuvaqen.com is for sale"]) assert.equal(says(title, url), null, `${title} ${url}`);
  // Elsewhere "this domain" may be that of the page, and a parked page there says nothing of the name's address.
  assert.equal(says("Zuvaqen - This domain is for sale", "https://names.example/"), null);
  assert.equal(says("zuvaqen.com - parked", "https://zuvaqen.io/"), null);
});

test("DO11 on the page the card of the .com says that it is not certain, with no price, when it is not said which domain is offered", { skip: chromium ? false : "no Chromium is installed here" }, async () => {
  const page = await browser();
  const w = await invented({ limits: { daily: 1000, event: 1000, visitor: 1000 }, override: (s) => (isWeb(s) ? reply(200, { results: [SEDO] }) : undefined) });
  try {
    await page.open(`${w.base}/?name=Zuvaqen`, 375);
    for (let i = 0; i < 400 && !(await page.js(`document.getElementById("lines")?.getClientRects().length > 0 && location.origin === "${w.base}"`)); i++) await pause(25);
    const rows = await page.js(`[...document.querySelectorAll('[data-check="domains"] .domain-list li')].map((n) => n.textContent)`) as string[];
    assert.equal(rows.find((r) => r.startsWith("zuvaqen.com")), `zuvaqen.com: ${WHICH}`);
    assert.doesNotMatch(await page.js(`document.querySelector("main").innerText`), /zuvaqen\.com:? (?:can be registered|offered)|No exact page/);
  } finally {
    await page.close();
    w.close();
  }
});

test("DO12 only the domain that is named is told as offered, and never the address of the page that offers another", async () => {
  for (const [held, unknown] of [[[], []], [["com"], []], [[], ["com"]]]) {
    const { verdict } = await look([{ title: "Zuvaqen.com is for sale", url: "https://zuvaqen.io/" }], held, undefined, unknown);
    assert.deepEqual(verdict.offered, { "zuvaqen.com": "offered for sale" });
  }
  assert.deepEqual((await look([{ title: "This domain is for sale", url: "https://zuvaqen.io/" }], [], undefined, ["io"])).verdict.offered, { "zuvaqen.io": "offered for sale" });
});

test("DO13 a website that was seen stands: an offer of the same domain on another page marks nothing and is a remark of what that page says", async () => {
  const site = { title: "Zuvaqen: lamps by hand", url: COM };
  const listing = { title: "Zuvaqen.com is for sale | HugeDomains", url: "https://www.hugedomains.com/domain_profile.cfm?d=zuvaqen.com" };
  for (const [held, unknown, line] of [[[], [], "The website zuvaqen.com has this name"], [["com"], [], "zuvaqen.com cannot be registered and has a website"], [[], ["com"], "The website zuvaqen.com has this name"]] as const) {
    for (const results of [[site, listing], [listing, site]]) {
      const { verdict } = await look(results, [...held], undefined, [...unknown]);
      assert.equal(verdict.line, `Look closer. ${line}.`);
      assert.deepEqual(verdict.offered, {});
      assert.deepEqual(verdict.reasons.filter((r) => /for sale/.test(r.text)).map((r) => [r.level, r.text]), [["note", "A page on hugedomains.com says that the domain zuvaqen.com is for sale"]]);
      assert.doesNotMatch(verdict.cells.domains.text, /offered/);
    }
  }
});

test("DO14 on the domain's own first page one whole sentence about it is enough, whatever stands behind a separator; elsewhere every part must be understood", () => {
  const own = { own: "zuvaqen.com" };
  for (const title of ["Zuvaqen.com is for sale | HugeDomains", "zuvaqen.com is for sale - Dan.com", "This domain is for sale | Anything", "Zuvaqen - This domain is for sale | HugeDomains", "Buy zuvaqen.com | This domain name is for sale · Sedo", "The domain name zuvaqen.com may be for sale. Inquire now! | A Market", "zuvaqen.com is for sale | More at zuvaqen.io?", "Buy this domain | Sedo"]) {
    for (const url of [COM, "https://www.zuvaqen.com/lander"]) assert.deepEqual(says(title, url), own, title);
    assert.equal(says(title, `${COM}blog/1`), null, title);
    if (!/Buy zuvaqen/.test(title)) assert.equal(says(title, "https://market.example/1"), null, title);
  }
  for (const title of [
    "zuvaqen.com is for sale? | HugeDomains", "zuvaqen.com is for sale... | HugeDomains", "zuvaqen.com is for sale… | HugeDomains", "Is zuvaqen.com for sale? | HugeDomains", "Every lamp on zuvaqen.com is for sale | Lamps", "Zuvaqen lamps | for sale",
    "Zuvaqen.io is for sale | HugeDomains", "zuvaqen.com is not for sale | Lamps", "Zuvaqen Lamps | zuvaqen.com is for sale", "News | This domain is for sale | X", "Zuvaqen.io | This domain is for sale | X", "Zuvaqen - Domain name for sale", "Zuvaqen - Domain name for sale | Sedo", "Domain for sale | Sedo", "zuvaqen.com is for sale, says its founder", "zuvaqen.com is for sale. Beware of fraud | Lamps",
  ]) assert.equal(says(title), null, title);
  assert.equal(says("Zuvaqen.com is for sale | HugeDomains", "https://shop.zuvaqen.com/"), null);
  // A page that says of another domain that it is for sale is told as before.
  assert.deepEqual(says("Zuvaqen.com is for sale", "https://zuvaqen.io/"), { own: "zuvaqen.io", named: "zuvaqen.com" });
});
