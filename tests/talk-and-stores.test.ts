/** Talk sites that come up are not searched, and an app is also looked for in the two app stores. The names, kinds and other sites are invented. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { isApp, storesFor, withoutStore } from "../src/app-stores.ts";
import { AnswerCache } from "../src/cache.ts";
import type { Answer, SitesResult } from "../src/facts.ts";
import { isNameWithKind, sitesSaid, whatPageSays } from "../src/kind.ts";
import { parseName } from "../src/names.ts";
import { LEFT_OUT, seekingSaid, stepSaid } from "../src/page-lines.ts";
import { isExactPage, judgeReadBack } from "../src/place-rule.ts";
import { MOST_COMPARED, MOST_FOUND, pickSites } from "../src/sites.ts";
import { judge } from "../src/verdict.ts";
import { browser, found, pause } from "./browser.ts";
import { isSecond, reply, type Sent } from "./helpers.ts";
import { invented, type WorldOptions } from "./holders.ts";

const skip = found ? false : "no Chromium is installed here";
const LIMITS = { daily: 1000, event: 1000, visitor: 1000 };
const [A, B, C, D] = ["a-lamps.example", "b-lamps.example", "c-lamps.example", "d-lamps.example"] as const;
const [APPLE, GOOGLE] = ["apps.apple.com", "play.google.com"] as const;
const TALK = "reddit.com came up, but people write about everything there, so we did not search it.";
const STORES = "You are naming an app, so we also looked in the App Store and on Google Play, by a web search limited to them. That is not the stores' own list.";
const PAGES: Record<string, { title: string; url: string }> = {
  [APPLE]: { title: "‎Zuvaqen - App Store", url: `https://${APPLE}/us/app/zuvaqen/id1234567890` },
  [GOOGLE]: { title: "Zuvaqen - Apps on Google Play", url: `https://${GOOGLE}/store/apps/details?id=com.zuvaqen.app` },
};
const pageOn = (site: string) => PAGES[site] ?? { title: "Zuvaqen", url: `https://${site}/zuvaqen` };
const siteOf = (s: Sent): string => (s.body?.include_domains ?? s.body?.includeDomains ?? [])[0] ?? "";
/** Every example search brings `hosts`. The name has a page on the sites in `pages`. */
function brings(hosts: readonly string[], pages: readonly string[] = []): WorldOptions {
  return { limits: LIMITS, override: (s: Sent) => {
    if (/ called /.test(s.body?.query ?? "")) return reply(200, { results: hosts.map((host) => ({ title: `Thing on ${host}`, url: `https://${host}/thing` })) });
    const site = siteOf(s);
    if (pages.includes(site)) return reply(200, { results: [pageOn(site)] });
    if (hosts.includes(site) || site in PAGES) return reply(200, { results: [] });
    const read = pages.map(pageOn).find((p) => p.url === s.body?.url);
    return read && reply(200, { success: true, data: { markdown: "# Zuvaqen", metadata: { statusCode: 200, title: read.title, url: read.url } } });
  } };
}
type World = Awaited<ReturnType<typeof invented>>;
async function world<T>(options: WorldOptions, work: (w: World) => Promise<T>): Promise<T> {
  const w = await invented(options);
  try { return await work(w); } finally { w.close(); }
}
const query = (kind: string, name = "Zuvaqen") => `name=${name}&kind=${encodeURIComponent(kind)}`;
const compare = async (w: World, kind: string) => await (await fetch(`${w.base}/api/shortlist?names=Zuvaqen,Tavoriq&kind=${encodeURIComponent(kind)}`)).json() as any;
const places = (answer: Pick<Answer, "places">) => (answer.places ?? []).map((p) => p.place);
const sitesIn = (sites: SitesResult | undefined) => { assert.ok(sites?.state === "answered"); return [sites.sites.map((s) => s.site), sites.more, sites.talk]; };
const searched = (w: World, site: string) => w.sent.filter((s) => siteOf(s) === site).length;
const often = (...sites: string[]) => sites.map((site) => ({ site, times: 3 }));

test("B1 the first ones are taken as before, then the talk sites among them are dropped, and none moves up", async () => {
  for (const [hosts, sites, more, talk] of [
    [["reddit.com", A, B, C], [A, B], 1, ["reddit.com"]],
    [[A, "quora.com", "x.com", B], [A], 1, ["quora.com", "x.com"]],
    [[A, B, C, "reddit.com"], [A, B, C], 1, undefined],
    [[A, B], [A, B], 0, undefined],
  ] as const) await world(brings(hosts), async (w) => {
    const { answer } = await w.check(query("table lamp"));
    assert.deepEqual([sitesIn(answer.sites), places(answer)], [[[...sites], more, talk && [...talk]], [...sites]], hosts.join());
    for (const site of ["reddit.com", "quora.com", "x.com"]) assert.equal(searched(w, site), 0, site);
    assert.equal(sitesSaid(answer.sites!, "Zuvaqen", answer.places!)[1]!.includes(TALK), hosts[0] === "reddit.com");
    assert.equal(seekingSaid(answer.sites), hosts[0] === "reddit.com" ? TALK : talk ? "quora.com and x.com came up, but people write about everything there, so we did not search them." : "");
  });
});

test("B2 parts of a talk site are dropped with it, and a site with such an ending is none", () => {
  for (const talk of ["reddit.com", "old.reddit.com", "fr.quora.com", "m.facebook.com", "x.com", "mobile.twitter.com"]) assert.deepEqual(pickSites(often(talk, A), 3).sites, often(A), talk);
  for (const other of ["notreddit.com", "reddit.example", "netflix.com", "max.com"]) assert.deepEqual(pickSites(often(other), 3).sites, often(other), other);
  assert.deepEqual(pickSites(often("old.reddit.com", "new.reddit.com", A, B), 3), { sites: often(A), more: 1, talk: ["reddit.com"] });
});

test("B3 a talk site that the visitor types is searched as before, also beside a kind", () => world(brings(["reddit.com"], ["reddit.com"]), async (w) => {
  for (const text of ["name=Zuvaqen&places=reddit.com", `${query("table lamp")}&places=reddit.com`]) {
    const { answer } = await w.check(text);
    const [place] = answer.places!;
    assert.deepEqual([place!.place, place!.state === "answered" && place!.exact, answer.sites], ["reddit.com", true, undefined], text);
  }
}));

test("B4 a search saved before follows the same rules, asks nothing anew, and its price is told right", async () => {
  for (const [kind, saved, sites] of [["table lamp", ["reddit.com"], []], ["table lamp", ["old.reddit.com", A, B, C], [A, B]], ["lamp app", ["reddit.com", A], [APPLE, GOOGLE]], ["lamp app", [A, B], [APPLE, GOOGLE, A]]] as const) {
    const cache = new AnswerCache();
    cache.set(`sites:${kind}`, { words: ["lantern", "harbour", "meadow"], service: "tavily", routeId: "tavily:post:/search", sites: often(...saved) }, 24);
    await world({ ...brings([A, B, C]), cache }, async (w) => {
      const told = await w.checker.cost(parseName("Zuvaqen"), [], { kind, most: MOST_FOUND });
      const { answer } = await w.check(query(kind));
      assert.deepEqual([places(answer), answer.sites!.cached], [[...sites], true], saved.join());
      assert.ok(!w.sent.some((s) => / called /.test(s.body?.query ?? "")));
      // The question about the kind comes after the check and has a price of its own.
      const made = answer.ran.reduce((n, r) => n + (r.step === "call" && r.part !== "kind" ? r.paid : 0), 0);
      assert.ok(told.paid >= made, `${told.paid} told, ${made} made`);
      assert.deepEqual(cache.get<any>(`sites:${kind}`).sites, often(...saved), "what is kept stays");
    });
  }
});

test("B5 a comparison takes two and drops the talk sites for all names, and for an app the two are the stores", async () => {
  await world(brings(["reddit.com", A, B, C]), async (w) => {
    const list = await compare(w, "table lamp");
    assert.deepEqual(sitesIn(list.sites), [[A], 2, ["reddit.com"]]);
    for (const name of list.names) assert.deepEqual(places(name), [A]);
  });
  await world(brings([A, B], [APPLE]), async (w) => {
    const list = await compare(w, "lamp app");
    assert.deepEqual(sitesIn(list.sites), [[APPLE, GOOGLE], 2, undefined]);
    for (const name of list.names) assert.deepEqual(places(name), [APPLE, GOOGLE]);
  });
});

test("B6 only talk sites: no place, one sentence, and no more calls than before", () => world(brings(["reddit.com", "quora.com"], ["reddit.com"]), async (w) => {
  const { answer } = await w.check(query("table lamp"));
  assert.deepEqual([sitesIn(answer.sites), places(answer)], [[[], 0, ["reddit.com", "quora.com"]], []]);
  assert.match(seekingSaid(answer.sites), /^We searched the web for “table lamp called \w+”, .+ and picked out no website that lists such things\. reddit\.com and quora\.com came up, but people write about everything there, so we did not search them\. That does not mean that nobody uses the name\.$/);
  assert.doesNotMatch(`${judge(answer).line} ${judge(answer).rest} ${judge(answer).lines.found}`, /reddit|quora/);
  assert.match(stepSaid("Zuvaqen", { sites: answer.sites!, places: [] }, []), /reddit\.com and quora\.com came up, .+ That does not mean that nobody uses Zuvaqen\. The advice stays as it is\.$/);
  const empty = (await world(brings([]), (e) => e.check(query("table lamp")))).answer;
  assert.match(seekingSaid(empty.sites), /picked out no website that lists such things\. That does not mean that nobody uses the name\.$/);
}));

const APPS = ["app", "iPhone app", "mobile game", "android widget", "to-do app", "app for runners", "iOS/Android app", "puzzle game for iPhone", "Mac software", "mobile application", "apps", "desktop app"];
const NO_APPS = ["python package", "board game", "running shoe", "terminal emulator", "font", "restaurant", "iPhone case", "mobile home", "web app", "job application", "app store", "app developer", "phone", "video game", "software", "apparel", ""];
test("B7 plain words tell what is an app", () => {
  for (const kind of APPS) assert.ok(isApp(kind), kind);
  for (const kind of NO_APPS) assert.ok(!isApp(kind), kind);
});

/** Paid calls of one check, and of two names compared, as the code before this change made them in the same world. The most of them is that of a kind with sites enough. */
const CALLS: [kind: string, hosts: string[], pages: string[], before: [number, number]][] = [
  ["table lamp", ["reddit.com"], [], [7, 9]], ["table lamp", ["reddit.com"], ["reddit.com"], [8, 10]], ["table lamp", ["reddit.com", A, B, C], [C], [9, 11]], ["table lamp", [A, B, C], [A], [10, 12]],
  ["lamp app", [A, B, C], [A], [10, 12]], ["lamp app", [A, B, C], [APPLE, GOOGLE], [9, 11]], ["lamp app", ["reddit.com", A], [], [8, 11]], ["lamp app", [], [], [6, 7]],
];
const MOST = [10, 12];
test("B8 the stores come first, and the number of places and the most paid calls stay", async (t) => {
  for (const kind of [...APPS, ...NO_APPS]) for (const most of [MOST_FOUND, MOST_COMPARED]) {
    const { sites, more } = pickSites(often(A, B, C, D), most, storesFor(kind));
    assert.deepEqual([sites.length, sites.slice(0, 2).map((s) => s.site)], [most, isApp(kind) ? [APPLE, GOOGLE] : [A, B]], kind);
    assert.equal(more, isApp(kind) ? 4 - (most - 2) : 4 - most);
  }
  assert.deepEqual(pickSites(often(APPLE, "google.com", A, B), 3, storesFor("app")), { sites: [{ site: APPLE, times: 3 }, { site: GOOGLE, times: 0 }, { site: A, times: 3 }], more: 1, stores: [APPLE, GOOGLE] });
  for (const [kind, hosts, pages, before] of CALLS) {
    const now = [await world(brings(hosts, pages), async (w) => { await w.check(query(kind)); return w.paid().filter((s) => !isSecond(s)).length; }), await world(brings(hosts, pages), async (w) => { await compare(w, kind); return w.paid().length; })];
    t.diagnostic(`${kind}, ${hosts.join(" ") || "no site"}: before ${before.join(" and ")}, now ${now.join(" and ")}`);
    assert.ok(now.every((n, i) => n <= MOST[i]!), `${kind}: ${now}`);
    if (!isApp(kind)) assert.ok(now.every((n, i) => n <= before[i]!), `${kind}: ${now}`);
  }
  const of = (kind: string) => world(brings([A, B, C]), (w) => w.checker.cost(parseName("Zuvaqen"), [], { kind, most: MOST_FOUND }));
  assert.deepEqual(await of("lamp app"), await of("table lamp"), "the price that is asked for first");
});

test("B9 a store's own words behind the name leave exactly this name, and any other word does not", () => {
  const says = (title: string, place: string, kind = "app") => whatPageSays([title], new URL(pageOn(place).url), { name: "Zuvaqen", kind, place }).exact;
  for (const kind of ["app", "mobile game"]) {
    for (const title of ["Zuvaqen - App Store", "Zuvaqen on the App Store", "‎Zuvaqen on the App Store", "Zuvaqen on the Mac App Store"]) assert.ok(says(title, APPLE, kind), title);
    for (const title of ["Zuvaqen - Apps on Google Play", "Zuvaqen – Android Apps on Google Play", "Zuvaqen on Google Play"]) assert.ok(says(title, GOOGLE, kind), title);
    for (const title of ["Zuvaqen: Lamp Notes - App Store", "Zuvaqen Pro on the App Store", "My Zuvaqen - App Store"]) assert.ok(!says(title, APPLE, kind), title);
    for (const title of ["Zuvaqen Lite - Apps on Google Play", "Android Apps by Zuvaqen on Google Play"]) assert.ok(!says(title, GOOGLE, kind), title);
  }
  assert.ok(!isNameWithKind("Zuvaqen - Apps on Google Play", "Zuvaqen", "app", GOOGLE), "no category of a shop");
  assert.equal(withoutStore("Zuvaqen - App Store", A), "Zuvaqen - App Store", "only on the store itself");
  const url = new URL(pageOn(APPLE).url);
  assert.ok(isExactPage("Zuvaqen on the App Store", url, parseName("Zuvaqen"), APPLE));
  assert.ok(judgeReadBack({ status: 200, url: url.href, title: "Zuvaqen on the App Store", heading: "" }, parseName("Zuvaqen"), APPLE, false).works);
});

test("B10 an app found in a store counts, one page is read again, and no address with a search of Apple or Google is asked", async () => {
  await world(brings([A, B], [APPLE, GOOGLE]), async (w) => {
    const { answer } = await w.check(query("lamp app"));
    assert.deepEqual(places(answer), [APPLE, GOOGLE, A]);
    assert.ok(answer.verdict.reasons.some((r) => r.source === pageOn(APPLE).url && r.level === "strong"), JSON.stringify(answer.verdict.reasons));
    const [, second, third] = sitesSaid(answer.sites!, "Zuvaqen", answer.places!);
    assert.equal(second, `${STORES} Sites that came up again and again: ${A} (3 of 3). 1 more came up too, but is not searched.`);
    assert.match(third!, new RegExp(`A page with exactly this name was found on ${APPLE}\\.`));
    assert.ok(LEFT_OUT.some(([, text]) => text === "App stores' own lists are not checked."));
    await compare(w, "iPhone app");
    await w.check(`name=Zuvaqen&places=${APPLE},${GOOGLE},apple.com`);
    for (const s of w.sent.filter((s) => /apple\.com|google\.com/.test(JSON.stringify(s)))) {
      assert.match(s.route_id, /^(?:exa|tavily|firecrawl):/, "only a web search limited to it, or one page read again");
      if (s.body.url) assert.ok(Object.values(PAGES).some((p) => p.url === s.body.url), s.body.url);
      assert.doesNotMatch(JSON.stringify(s), /\/search[/?]|[?&](?:q|term)=/);
    }
    const rows = answer.ran.flatMap((r) => (r.step === "search" && r.part === "places" && r.place === APPLE ? r.picked : []));
    assert.ok(rows.length > 0 && rows.every((r) => !("own" in r)), "no service of the store itself");
  });
});

test("B10 a kind that only a source told brings no store, as the visitor did not say it", () => world(brings([A]), async (w) => {
  const { sites } = await w.checker.onSites(parseName("Zuvaqen"), "mobile game", undefined as never, w.checker.plans());
  assert.deepEqual(sitesIn(sites), [[A], 0, undefined]);
}));

test("B11 beside a finding no site without a page is named, and when nothing was found it still is", () => world(brings([A, B]), async (w) => {
  const none = (await w.check(query("running shoe"))).answer;
  assert.equal(none.verdict.shown, "No exact page found");
  assert.match(none.verdict.lines.found, new RegExp(`Not found on ${A} and ${B}\\.`));
  const held = (await w.check(query("running shoe", "Velmora"))).answer;
  assert.notEqual(held.verdict.shown, "No exact page found");
  assert.doesNotMatch(`${held.verdict.line} ${held.verdict.rest} ${held.verdict.lines.found}`, /lamps\.example/);
  assert.match(sitesSaid(held.sites!, "Velmora", held.places!)[2]!, new RegExp(`No page with exactly this name was found on ${A} and ${B}\\.`));
  for (const shown of ["Look closer", "No exact page found"] as const) assert.equal(stepSaid("Velmora", { sites: held.sites!, places: held.places!, verdict: { shown } }, []).includes(A), shown !== "Look closer");
}));

test("B12 on the page: a talk site has no tile and no heading, and an app shows both stores", { skip }, async () => {
  const on = (options: WorldOptions, path: string, ready: string, look: (js: (text: string) => Promise<any>) => Promise<void>) => world(options, async (w) => {
    const page = await browser();
    try {
      await page.open(`${w.base}${path}`, 1280);
      for (let i = 0; !(await page.js(ready)); i++) { assert.ok(i < 800, `never: ${ready}; ${await page.js("document.querySelector('main').innerText.slice(0, 900)")}`); await pause(25); }
      await look(page.js);
    } finally { await page.close(); }
  });
  const DONE = `document.getElementById("lines").getClientRects().length > 0 && !document.getElementById("not-fold").hidden`;
  const record = `[...document.querySelectorAll("#ran-said li")].map((li) => li.textContent).join(" ")`;
  const seen = `document.querySelector("main").innerText`;
  const tiles = `[...document.querySelectorAll("#place-tiles .tile")].map((t) => t.dataset.place)`;
  await Promise.all([
    on(brings(["reddit.com"]), `/?${query("table lamp")}`, DONE, async (js) => {
      assert.deepEqual(await js(`["sites", "chosen-fold"].map((id) => document.getElementById(id).hidden)`), [true, true]);
      assert.ok((await js(record)).includes(TALK));
      assert.doesNotMatch(await js(seen), /Sites found for|reddit/);
    }),
    on(brings(["reddit.com", A]), `/?${query("table lamp")}`, DONE, async (js) => {
      assert.deepEqual(await js(tiles), [A]);
      assert.equal((await js(seen)).split(TALK).length, 2, "once in sight");
      assert.match(await js(`document.getElementById("chosen-line").textContent`), /^The name on 1 site:/);
    }),
    on(brings(["reddit.com"]), "/?name=Velmora", `document.getElementById("step-said").textContent !== ""`, async (js) => {
      assert.ok((await js(`document.getElementById("step-said").textContent`)).includes(TALK));
      assert.equal((await js(seen)).split(TALK).length, 2, "once in sight");
      assert.deepEqual([await js(tiles), await js(`document.getElementById("sites").hidden`)], [[], true]);
    }),
    on(brings([A, B], [GOOGLE]), `/?${query("iPhone app")}`, DONE, async (js) => {
      assert.deepEqual(await js(tiles), [APPLE, GOOGLE, A]);
      assert.ok((await js(`document.getElementById("sites-said").innerText`)).includes(STORES));
      assert.ok((await js(`document.getElementById("not-checked-list").textContent`)).includes("App stores' own lists are not checked."));
      assert.match(await js(`document.getElementById("chosen-line").textContent`), /^The name on 3 sites:/);
      assert.match(await js(`document.querySelector('[data-place="${GOOGLE}"]').innerText`), /Exact name found/);
    }),
    on(brings(["reddit.com"]), "/?names=Zuvaqen,Tavoriq&kind=table%20lamp", `document.getElementById("start").checkVisibility() || document.querySelectorAll("#order li").length === 2`, async (js) => {
      await js(`document.getElementById("start").checkVisibility() && document.getElementById("start").click()`);
      for (let i = 0; i < 400 && (await js(`document.querySelectorAll("#order li").length`)) < 2; i++) await pause(25);
      assert.deepEqual(await js(`["sites", "side-sites"].map((id) => document.getElementById(id).hidden)`), [true, false]);
      assert.ok((await js(`document.getElementById("side-sites").textContent`)).includes(TALK));
    }),
  ]);
});
