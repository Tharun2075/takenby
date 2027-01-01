/** A page that was found and that its site did not show us: it is said to be found and not confirmed, and never denied. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseName } from "../src/names.ts";
import { needOf } from "../src/needs.ts";
import { chosenLine, servicesSaid } from "../src/page-lines.ts";
import { judgeReadBack } from "../src/place-rule.ts";
import { codeProjects, kindPage } from "../src/readers.ts";
import { rank } from "../src/shortlist.ts";
import { judge } from "../src/verdict.ts";
import { invented, PAID } from "./holders.ts";
import { reply, type Sent, setup } from "./helpers.ts";

const NAME = parseName("Zuvaqen");
const SITE = "lampsitea.example";
const AT = `https://${SITE}/zuvaqen`;
const loaded = (metadata: object, markdown = "") => reply(200, { success: true, data: { markdown, metadata: { statusCode: 200, title: "", url: AT, ...metadata } } });
const NOT_READ: [what: string, page: unknown, why: string][] = [
  ...[401, 403, 429].map((statusCode): [string, unknown, string] => [`${statusCode}`, loaded({ statusCode, title: "Zuvaqen" }, "# Zuvaqen"), `the site refused to show us the page (${statusCode})`]),
  ...[302, 500, 502, 503, 504].map((statusCode): [string, unknown, string] => [`${statusCode}`, loaded({ statusCode }), `the site did not show us the page (${statusCode})`]),
  ["403 without its address", loaded({ statusCode: 403, url: null }), "the site refused to show us the page (403)"],
  ["robot check", loaded({ title: "Just a moment..." }, "Verify you are human"), "the site showed us a robot check"],
  ["robot check that names the site", loaded({ title: "Attention Required! | Cloudflare" }, "# zuvaqen.lampsitea.example"), "the site showed us a robot check"],
  ["robot check in the heading", loaded({ title: SITE }, "# Verify you are human by completing the action below."), "the site showed us a robot check"],
  ["access denied", loaded({ title: "Access Denied" }, "# Access Denied"), "the site refused to show us the page"],
  ["error with 200", loaded({ title: "503 Service Temporarily Unavailable" }), "the site showed us an error"],
  ["sign-in page", loaded({ title: "Log in | Lampsite" }, "# Log in"), "the site asked us to sign in"],
  ["led to a sign-in page", loaded({ title: "Lampsite", url: `https://${SITE}/login?next=/zuvaqen` }, "# Welcome to see Zuvaqen"), "the site asked us to sign in"],
  ["led to a sign-in page elsewhere", loaded({ title: "Lampsite", url: "https://accounts.example/v3/signin/identifier" }), "the site asked us to sign in"],
  ...["Please confirm that you are human", "Confirm you are a human", "Prove you're not a robot", "Let's confirm you are human", "Press & hold to confirm you are a human"].map((title): [string, unknown, string] => [title, loaded({ title }), "the site showed us a robot check"]),
  ...[SITE, `www.${SITE}`, "Lampsitea", "LampsiteA.example | Lampsitea"].map((title): [string, unknown, string] => [title, loaded({ title }, "# Welcome"), "the site showed us nothing but its own name"]),
  ["the site's name as the heading", loaded({}, `# ${SITE}`), "the site showed us nothing but its own name"],
  ...["We value your privacy", "Before you continue to Lampsite", "Cookie consent | Lampsitea", "This website uses cookies."].map((title): [string, unknown, string] => [title, loaded({ title }, "# Mirabel"), "the site showed us only a question about cookies"]),
  ["a question about cookies as the heading", loaded({ title: SITE }, "# We use cookies to improve your visit"), "the site showed us only a question about cookies"],
  ["empty page", loaded({}), "the page came back empty"],
];
/** Pages that we saw, and one that is gone. Nothing changes for them. */
const SEEN: [unknown, string][] = [
  [loaded({ statusCode: 404, title: "Not found" }), "the link answers 404"], [loaded({ statusCode: 410 }), "the link answers 410"],
  [loaded({ title: "Mirabel | Lampsite" }, "# Mirabel"), "we did not find exactly this name in the page's title or first heading"],
  [loaded({ title: "Mirabel | Lampsitea" }, "# We value your privacy"), "we did not find exactly this name in the page's title or first heading"],
  [loaded({ title: "Cookies for dogs | Lampsitea" }, "# Cookies for dogs"), "we did not find exactly this name in the page's title or first heading"],
  [loaded({ title: "Zuvaqen", url: "https://elsewhere.example/zuvaqen" }, "# Zuvaqen"), "the link now leads to another site"],
];
/** The page is on a site that the visitor chose, or on one that was found for the kind. */
const answersFor = (page: unknown) => (s: Sent): unknown => {
  const [site] = s.body?.include_domains ?? s.body?.includeDomains ?? [];
  if (/ called /.test(s.body?.query ?? "")) return reply(200, { results: ["a", "b", "c"].map((x) => ({ title: `Thing on lampsite${x}`, url: `https://lampsite${x}.example/thing` })) });
  if (site === SITE) return reply(200, { results: [{ title: "Zuvaqen", url: AT }] });
  return s.route_id.startsWith("firecrawl") && s.body.url === AT ? page : undefined;
};
const chosen = async (page: unknown) => {
  const { checker, sent } = setup({ override: answersFor(page) });
  const ask = () => checker.check(NAME, undefined, [SITE]);
  return { answer: await ask(), ask, sent, paid: sent.filter((s) => PAID.test(s.route_id)).length };
};

test("NR1 a page that its site did not show us is told as found and not confirmed, on a chosen site and on one found for the kind", async () => {
  const [gone] = SEEN[0]!;
  const usual = (await chosen(gone)).paid;
  const forKind = async (page: unknown) => {
    const world = await invented({ override: answersFor(page) });
    try {
      const { answer } = await world.check("name=Zuvaqen&kind=table%20lamp");
      return { answer, paid: world.paid().length };
    } finally {
      world.close();
    }
  };
  const usualForKind = (await forKind(gone)).paid;
  for (const [what, page, why] of NOT_READ) {
    const { answer, paid } = await chosen(page);
    const kind = await forKind(page);
    assert.deepEqual([paid, kind.paid], [usual, usualForKind], `${what}: no more paid calls than for a page that is gone`);
    for (const [on, of] of [["chosen", answer], ["for the kind", kind.answer]] as const) {
      const verdict = judge(of);
      const said = `${what}, ${on}`;
      assert.equal(verdict.line, `Look closer. A page with this name was found on ${SITE}, but it was not confirmed.`, said);
      assert.equal(verdict.advice, "Look closer", said);
      assert.doesNotMatch(JSON.stringify([verdict.line, verdict.reason, verdict.lines]), /no page with exactly this name|no exact page|nobody with exactly/i, said);
      assert.equal(verdict.reasons.find((r) => r.source === AT)?.text, `${SITE} was found to have a page "Zuvaqen", but it does not count, because it could not be read again (${why})`, said);
      assert.match(verdict.lines.lacks, /could not be read again/, said);
      assert.match(chosenLine(of), /1 page with this name, not confirmed; .*could not be checked in full: the page on lampsitea\.example/, said);
      assert.ok(servicesSaid(of.ran).some((line) => line.includes(`it answered for the page on ${SITE}, but ${why}`) || line.includes(`firecrawl answered for the page on ${SITE}, but ${why}`)), said);
      assert.match(of.places!.find((p) => p.place === SITE)!.how, /but the site .*|but the page came back empty/, said);
    }
  }
});

test("NR2 a page that is gone, or that we saw under another name, is told as before", async () => {
  for (const [page, why] of SEEN) {
    const { answer } = await chosen(page);
    const [place] = answer.places!;
    assert.deepEqual(place!.state === "answered" && place!.readBack, { state: "answered", works: false, why });
    assert.match(judge(answer).line, /^No exact page found\. No page with exactly this name was found/);
  }
});

test("NR3 a name that is itself such a word is no refusal, and a longer title with one in it neither", () => {
  const read = (name: string, title: string, over: object = {}) => judgeReadBack({ status: 200, url: AT, title, heading: "", ...over }, parseName(name), SITE, false, undefined, AT);
  for (const [name, title] of [["Forbidden", "Forbidden | Lampsite"], ["Captcha", "captcha · Lampsite"], ["Login", "Login"], ["Zuvaqen", "Zuvaqen - Log in"]] as const) assert.equal(read(name, title).works, true, title);
  assert.equal(read("Login", "Login", { url: `https://${SITE}/login` }).works, true);
  for (const title of ["Captcha Solver | Lampsite", "Forbidden Island - Lampsite", "Security Checklist", "The Sign In The Window", "Error 500 Miles"]) assert.deepEqual(read("Zuvaqen", title), { works: false, why: "we did not find exactly this name in the page's title or first heading" }, title);
  assert.equal(read("Just a Moment", "Just a moment...").works, false, "nobody can tell it from the robot check");
});

test("NR4 a comparison names it as missing and puts nobody first, and a second check asks nothing again and stays open", async () => {
  const { answer, ask, sent } = await chosen(loaded({ statusCode: 403 }));
  const { answer: other } = await chosen(SEEN[0]![0]);
  const list = rank([answer, other].map((a, i) => ({ name: `${a.name}${i}`, verdict: judge(a), ran: a.ran, places: a.places! })));
  assert.deepEqual([list.ranked, list.top], [false, []]);
  assert.match(list.why, /Not checked in full for Zuvaqen0: the page found on lampsitea\.example\./);
  const before = sent.length;
  const second = await ask();
  assert.equal(sent.filter((s) => PAID.test(s.route_id)).length, sent.slice(0, before).filter((s) => PAID.test(s.route_id)).length);
  assert.equal(judge(second).line, judge(answer).line);
  assert.match(chosenLine(second), /could not be checked in full: the page on/);
});

test("NR5 a robot check in place of an entry of the encyclopedia is not read as no such entry", async () => {
  const load = needOf("encyclopedia").ways[2]!;
  const page = (html: string) => ({ success: true, data: { html, metadata: { statusCode: 200, url: "https://en.wikipedia.org/wiki/Zuvaqen_(software)" } } });
  const read = (html: string) => kindPage.read(page(html), { name: NAME, kind: "software" }, load);
  assert.equal(read("<h1>Verify you are human</h1>").unread, "the answer is not a page of the encyclopedia");
  assert.equal(read(`<h1>Paper River</h1><div class="shortdescription">River in Asia</div><p>The Paper River is a river.</p>`).unread, undefined);

  // The encyclopedia's own service is down, and so is the search. The entry itself is another subject.
  const { checker } = setup({ override: (s) => {
    if (s.route_id.startsWith("wikipedia:") || s.body?.includeDomains?.[0] === "en.wikipedia.org") return reply(500, null);
    if (!s.route_id.startsWith("firecrawl")) return undefined;
    return s.body.url.endsWith("/Zuvaqen") ? reply(200, page(`<h1>Zuvaqen</h1><div class="shortdescription">Kind of moss</div><p>Zuvaqen is a kind of moss.</p>`)) : reply(200, page("<h1>Verify you are human</h1>"));
  } });
  const verdict = judge(await checker.check(NAME));
  assert.match(verdict.missing.find((m) => m.check === "encyclopedia")!.why, /could not be read, because the answer is not a page of the encyclopedia/);
});

test("NR6 a code search that ran out of time does not say that there is no such project", async () => {
  const body = { total_count: 0, incomplete_results: true, items: [] };
  const read = (over: object) => codeProjects.read({ ...body, ...over }, { name: NAME, now: 0 }, needOf("code").ways[0]!).timedOut;
  assert.equal(read({}), true);
  assert.equal(read({ incomplete_results: false }), undefined);
  assert.equal(read({ items: [{ full_name: "a/zuvaqen", html_url: "https://github.com/a/zuvaqen" }] }), undefined, "the project was found");
  const run = async (incomplete_results: boolean) => {
    const { checker, sent } = setup({ override: (s) => (s.route_id === "github:get:/search/repositories" ? reply(200, { ...body, incomplete_results }) : undefined) });
    return { verdict: judge(await checker.check(NAME)), paid: sent.filter((s) => PAID.test(s.route_id)).length };
  };
  const [whole, cut] = [await run(false), await run(true)];
  assert.equal(whole.verdict.advice, "Take it");
  assert.equal(cut.verdict.advice, "Look closer");
  assert.equal(cut.verdict.line, "No exact page found, but code projects could not be checked in full.");
  assert.equal(cut.paid, whole.paid);
});

test("NR7 a page on the name's own site, where the site's address is the name, is told as before, and so is one that carries the name below the site's", () => {
  const read = (name: string, place: string, title: string, heading = "") => judgeReadBack({ status: 200, url: `https://${place}/`, title, heading }, parseName(name), place, false);
  assert.equal(read("Etsy", "etsy.com", "Etsy").works, true);
  assert.equal(read("Etsy.com", "etsy.com", "etsy.com").works, true);
  assert.deepEqual(read("Etsy", "etsy.com", "etsy.com"), { works: false, why: "we did not find exactly this name in the page's title or first heading" });
  assert.equal(read("Zuvaqen", "etsy.com", "etsy.com", "Zuvaqen").works, true);
  assert.equal(read("Zuvaqen", "etsy.com", "etsy.com", "Zuvaqen: a lamp").works, true);
  assert.equal(read("Cookie Consent", "etsy.com", "Cookie consent").works, true);
});
