/**
 * The page "Name (kind)" after somebody else's review: it always counts as missing when it could not be read, it never
 * causes a paid call, and only a sentence about the thing itself makes it a former one. All names are invented.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import type { Answer, MeaningsFollowUp } from "../src/facts.ts";
import { titleKinds } from "../src/kind.ts";
import { parseName } from "../src/names.ts";
import { createApp } from "../src/server.ts";
import { rank } from "../src/shortlist.ts";
import { judge } from "../src/verdict.ts";
import { reply, type Sent, setup } from "./helpers.ts";

const PAID = /^(exa|tavily|firecrawl|companyenrich):/;
const at = (title: string) => `https://en.wikipedia.org/wiki/${title.replaceAll(" ", "_")}`;
const page = (title: string, description = "", extract = "", type = "standard") => reply(200, { type, title, description, extract, content_urls: { desktop: { page: at(title) } } });
const list = (title: string, ...items: string[]) => `<html><head><title>${title}</title><meta property="mw:pageId" content="1"/></head><body><ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul><meta property="mw:PageProp/disambiguation"/></body></html>`;
const isWiki = (s: Sent) => s.route_id.startsWith("wikipedia:");
const isSummary = (s: Sent) => s.route_id.includes("/page/summary/");
const titleOf = (s: Sent) => String(s.path_params?.title ?? "").replaceAll("_", " ");
const cut = (body: string) => ({ result: { status: 200, headers: {}, body, body_truncated: true, validation_warnings: [] }, error: null });

/** The real server over invented answers. */
async function served<T>(override: (s: Sent) => unknown, use: (get: (path: string) => Promise<any>, sent: Sent[]) => Promise<T>): Promise<T> {
  const { checker, sent } = setup({ override });
  const server = createApp({ checker, visitorCredits: 1000 });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    return await use(async (path) => (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`)).json(), sent);
  } finally {
    server.close();
  }
}

// ---- 1 No winner while a page that may turn it round is missing -------------

/** Both names have a software holder in their list. What their page for the kind says is given. */
const twoLists = (kindPages: Record<string, unknown>) => (s: Sent): unknown => {
  if (s.route_id.includes("/page/html/")) return reply(200, list(titleOf(s), `${titleOf(s).replace(" (disambiguation)", "")} (software), a project management app`));
  if (isSummary(s)) return kindPages[titleOf(s)] ?? (/\(/.test(titleOf(s)) ? reply(404, null) : page(titleOf(s), "Topics referred to by the same term", "", "disambiguation"));
  if (s.route_id.startsWith("vercel")) return reply(200, { results: s.body.domains.map((domain: string) => ({ domain, available: false })) });
  if (PAID.test(s.route_id) && !s.route_id.startsWith("companyenrich")) return reply(200, { results: [] });
  return undefined;
};

test("O70 a page that could not be read counts as missing for the order, also beside a strong holder, and the check is named", async () => {
  const compare = (zuvaqen: unknown) => served(twoLists({ "Zuvaqen (musical)": zuvaqen }), (get) => get("/api/shortlist?names=Zuvaqen,Tavoriq&kind=musical"));
  const open = await compare(reply(429, null));
  assert.deepEqual([open.ranked, open.equal], [false, false]);
  assert.equal(open.why, "Avoid all of these in any case: a missing check can only add to what was found. No winner: the names were not checked equally. Not checked in full for Zuvaqen: the encyclopedia.");
  const [first] = open.names;
  assert.deepEqual([first.name, first.advice, first.missing.map((m: any) => m.check)], ["Zuvaqen", "Avoid", ["encyclopedia"]]);
  assert.match(first.missing[0].why, /^the page "Zuvaqen \(musical\)" could not be read: /);
  // This is why: had the page come, the other one would be first.
  const whole = await compare(page("Zuvaqen (musical)", "2016 stage musical"));
  assert.deepEqual([whole.ranked, whole.names[0].name], [true, "Tavoriq"]);
});

test("O71 a list of meanings that was only searched, or could not be read, is missing too, whatever else is known", async () => {
  const strong = { title: "Zuvaqen (software) - Wikipedia", url: at("Zuvaqen (software)"), text: "Zuvaqen is a project management app made by Quill." };
  const { checker } = setup({ override: (s) => (isWiki(s) ? reply(500, null) : s.body?.includeDomains?.[0] === "en.wikipedia.org" ? reply(200, { results: [strong] }) : undefined) });
  const verdict = judge(await checker.check(parseName("Zuvaqen")));
  assert.ok(verdict.reasons.some((r) => r.level === "strong" && r.check === "encyclopedia"), "a strong holder is known");
  assert.deepEqual(verdict.missing.map((m) => [m.check, m.why]), [["encyclopedia", "it was searched, not looked up, so other entries with this name may be missing"]]);
  assert.deepEqual([verdict.advice, verdict.settled], ["Avoid", true], "and it is still one to avoid in any case");
});

test("O72 when names were not checked equally, those to avoid in any case are named", async () => {
  const judged = async (name: string, fail = "", description = "") => {
    const { checker } = setup({ ...(fail && { fail }), override: (s) => (isSummary(s) && description && titleOf(s) === "Zuvaqen" ? page("Zuvaqen", description) : undefined) });
    return { name, verdict: judge(await checker.check(parseName("Zuvaqen"))) };
  };
  const [taken, open, half] = [await judged("Taken", "", "Norwegian software company"), await judged("Open"), await judged("Half", "gleif:500")];
  assert.equal(rank([taken, open, half]).why, "No winner: the names were not checked equally. Not checked in full for Half: the company register. Avoid Taken in any case: a missing check can only add to what was found.");
  assert.doesNotMatch(rank([open, half]).why, /in any case/);
});

// ---- 2 Never a paid call because of the new page ------------------------------

/** How Wikipedia limits requests: so many are answered, and after that all are refused. The page for the kind may be left out of the count, as if it were never asked for. */
function limited(most: number, { free = false, kind = "musical" } = {}) {
  let left = most;
  const titles: string[] = [];
  const override = (s: Sent): unknown => {
    if (isWiki(s)) {
      titles.push(titleOf(s));
      const own = titleOf(s).endsWith(`(${kind})`);
      if (own && free) return reply(404, null);
      if (left-- <= 0) return reply(429, null);
      if (isSummary(s) && !/\(/.test(titleOf(s))) return page(titleOf(s), "River in Norway", `The ${titleOf(s)} is a river in Norway.`);
      return reply(404, null);
    }
    if (PAID.test(s.route_id)) return reply(200, s.route_id.startsWith("companyenrich") ? { companies: [] } : { results: [] });
    return undefined;
  };
  return { override, titles };
}
const NAMES = ["Zuvaqen", "Tolvarin", "Brindlemoor", "Quorvane", "Skelvaro"];

test("O73 in no case more paid calls than without the page: one, two and five names, wherever the limit is reached", async () => {
  let refused = 0;
  for (const count of [1, 2, 5]) {
    const path = count === 1 ? "/api/check?name=Zuvaqen&kind=musical" : `/api/shortlist?names=${NAMES.slice(0, count).join(",")}&kind=musical`;
    for (let most = 0; most <= count * 6 + 1; most++) {
      const paid = async (free: boolean) => {
        const world = limited(most, { free });
        return served(world.override, async (get, sent) => {
          const answer = await get(path);
          const all = answer.names ? answer.names.flatMap((n: any) => n.missing) : answer.verdict.missing;
          if (all.some((m: any) => /\(musical\)" could not be read/.test(m.why))) refused++;
          return sent.filter((s) => PAID.test(s.route_id)).length;
        });
      };
      const [without, withPage] = [await paid(true), await paid(false)];
      assert.ok(withPage <= without, `${count} names, ${most} answers: ${withPage} paid calls instead of ${without}`);
    }
  }
  assert.ok(refused > 5, `the page was refused in ${refused} cases, or this test proves nothing`);
});

test("O74 it is asked for after every other lookup, in a comparison after those of every name", async () => {
  const world = limited(1000);
  await served(world.override, (get) => get(`/api/shortlist?names=${NAMES.join(",")}&kind=musical`));
  const first = world.titles.findIndex((t) => t.endsWith("(musical)"));
  assert.ok(first > 0 && world.titles.slice(first).every((t) => t.endsWith("(musical)")), world.titles.join(", "));
  assert.equal(world.titles.length - first, 5);
  // Also when the visitor chose the encyclopedia itself as a website.
  const { checker, sent } = setup({ override: limited(1000).override });
  await checker.check(parseName("Zuvaqen"), undefined, ["wikipedia.org"], { kind: "musical" });
  assert.equal(titleOf(sent.filter(isWiki).at(-1)!), "Zuvaqen (musical)");
});

test("O75 a pause that came from this page sends no lookup of the next visitor to a paid service, but this page is not asked for again", async () => {
  const { checker, sent } = setup({ override: (s) => {
    if (isWiki(s) && titleOf(s).endsWith("(musical)")) return reply(429, null);
    return limited(1000).override(s);
  } });
  await checker.check(parseName("Zuvaqen"), undefined, [], { kind: "musical" });
  const before = sent.length;
  const answer = await checker.check(parseName("Tolvarin"), undefined, [], { kind: "musical" });
  const later = sent.slice(before);
  assert.ok(later.some((s) => isWiki(s) && titleOf(s) === "Tolvarin"));
  assert.ok(!later.some((s) => s.body?.includeDomains?.[0] === "en.wikipedia.org"), "no paid second way");
  assert.ok(!later.some((s) => titleOf(s).endsWith("(musical)")));
  assert.match((answer.followUps.sameKind as any).why, /asked us to wait/);
});

test("O75 nor does a pause that came from asking once more for a list that was cut", async () => {
  let lists = 0;
  const { checker, sent } = setup({ override: (s) => {
    if (s.route_id.includes("/page/html/") && lists++ < 3) return lists === 1 ? cut(list(titleOf(s), "Zuvaqen (software), an app").slice(0, -40)) : reply(429, null); // and its retry
    return limited(1000).override(s);
  } });
  await checker.check(parseName("Zuvaqen"));
  const before = sent.length;
  await checker.check(parseName("Tolvarin"));
  assert.ok(sent.slice(before).some((s) => isWiki(s) && titleOf(s) === "Tolvarin"));
  assert.ok(!sent.slice(before).some((s) => s.body?.includeDomains?.[0] === "en.wikipedia.org"), "no paid second way");
});

/** As `limited`, but each list arrives cut. Asking for one again may be left out of the count, as if it were never done. */
function cutLists(most: number, free: boolean) {
  let left = most;
  const titles: string[] = [];
  const again = new Set<string>();
  const override = (s: Sent): unknown => {
    if (!isWiki(s)) return PAID.test(s.route_id) ? reply(200, s.route_id.startsWith("companyenrich") ? { companies: [] } : { results: [] }) : undefined;
    const title = titleOf(s);
    titles.push(title);
    const cutList = cut(list(title, "Zuvaqen (stone), a soft mineral").slice(0, -60));
    // Asked for again only after a part of it had come. A second try after a 429 is another thing.
    if (free && again.has(title)) return cutList;
    if (left-- <= 0) return reply(429, null);
    if (s.route_id.includes("/page/html/")) {
      again.add(title);
      return cutList;
    }
    return /\(/.test(title) ? reply(404, null) : page(title, "River in Norway", `The ${title} is a river in Norway.`);
  };
  return { override, titles };
}

test("O81 a cut list is asked for once more after everything else, and never costs a paid call", async () => {
  let refused = 0;
  for (const count of [1, 2, 5]) {
    for (const kind of ["", "&kind=musical"]) {
      const path = count === 1 ? `/api/check?name=Zuvaqen${kind}` : `/api/shortlist?names=${NAMES.slice(0, count).join(",")}${kind}`;
      for (let most = 0; most <= count * 4 + 2; most++) {
        const paid = async (free: boolean) => {
          const world = cutLists(most, free);
          return served(world.override, async (get, sent) => {
            await get(path);
            if (!free && most < world.titles.length) refused++;
            return sent.filter((s) => PAID.test(s.route_id)).length;
          });
        };
        const [without, once] = [await paid(true), await paid(false)];
        assert.ok(once <= without, `${count} names${kind}, ${most} answers: ${once} paid calls instead of ${without}`);
      }
    }
  }
  assert.ok(refused > 20, String(refused));

  for (const kind of ["", "&kind=musical"]) {
    const world = cutLists(1000, false);
    await served(world.override, (get) => get(`/api/shortlist?names=${NAMES.join(",")}${kind}`));
    const lists = world.titles.map((t, i) => [t, i] as const).filter(([t]) => t.endsWith("(disambiguation)"));
    const seconds = lists.filter(([t], i) => lists.findIndex(([o]) => o === t) !== i).map(([, i]) => i);
    assert.equal(seconds.length, 5, world.titles.join(", "));
    const firstOfLast = Math.min(...seconds, ...world.titles.flatMap((t, i) => (t.endsWith("(musical)") ? [i] : [])));
    assert.ok(world.titles.slice(firstOfLast).every((t, i) => t.endsWith("(musical)") || seconds.includes(i + firstOfLast)), world.titles.join(", "));
  }
  // The same in one check: also after the website that the visitor chose.
  const world = cutLists(1000, false);
  const { checker, sent } = setup({ override: world.override });
  await checker.check(parseName("Zuvaqen"), undefined, ["wikipedia.org"]);
  assert.equal(titleOf(sent.filter(isWiki).at(-1)!), "Zuvaqen (disambiguation)");
});

// ---- 3 What makes a thing a former one ---------------------------------------

const asked = async (extract: string, { description = "2010 musical", kind = "musical", title = "Zuvaqen (musical)" } = {}): Promise<Answer> => {
  const { checker } = setup({ override: (s) => {
    if (isSummary(s)) return titleOf(s) === title ? page(title, description, extract) : titleOf(s) === "Zuvaqen" ? page("Zuvaqen", "River in Norway", "The Zuvaqen is a river in Norway.") : reply(404, null);
    if (PAID.test(s.route_id)) return reply(200, s.route_id.startsWith("companyenrich") ? { companies: [] } : { results: [] });
    return undefined;
  } });
  return checker.check(parseName("Zuvaqen"), undefined, [], kind ? { kind } : undefined);
};
const STILL = [
  "Zuvaqen is a musical that was a hit.", "Zuvaqen is a musical by Ada Quill, who was a teacher.", "Zuvaqen, which was a hit in Norway, is a musical.",
  "Zuvaqen is a musical. It was a success.", "Zuvaqen tells of a man who was a thief.", "Zuvaqen is a 2010 musical based on what was a novel.", "Zuvaqen (it was a working title) is a musical.",
  "Zuvaqen premiered in 2001 and was a Broadway hit.", "Zuvaqen opened in 2003, was a hit and still runs.", "Zuvaqen won three prizes and was the hit of the year.", "Zuvaqen has run since 2003; it was a surprise.",
  "Written by Ada Quill, Zuvaqen was a hit in Norway.", "In Norway Zuvaqen was a hit.", "Zuvaqen, also known as Zuva, opened in 2003 and was a hit.", "Zuvaqen tells of Oslo when it was a village.",
  "Zuvaqen Live. It was a hit.", "Zuvaqen by Quill, who was a teacher, is a musical.",
];
/** "Was a …" and no word on an end: nobody can tell whether it is still there. */
const WAS = [
  "Zuvaqen was a musical that never opened.", "Zuvaqen was an American musical by Ada Quill.", "Zuvaqen, also known as Zuva, was a musical.",
  "Zuvaqen (Norwegian for “river”) was a musical that is a favourite of many.", "The Zuvaqen was the musical of the year.",
  "Zuvaqen Inc. was an American company.", "Zuvaqen Corporation, Ltd., was an American company.", "Zuvaqen & Co. KG was a company.", "Zuvaqen plc was a British company.", "Zuvaqen S.A. (formerly Zuva) was a company.",
  "Zuvaqen, originally called Zuva until it was renamed, was a musical.", "“Zuvaqen” was a musical.", "Zuvaqen Inc., commonly known as Zuva, was a company.",
];
const FORMER = [
  "Zuvaqen was a musical until 2012.", "Zuvaqen, also known as Zuva, was a musical that was renamed Quill in 1999.", "Zuvaqen Inc. was an American company. It was dissolved in 2012.", "The Zuvaqen was a musical; it closed in 2015.",
];

test("O76 only a sentence that says of the thing itself that it was one makes it a former one", async () => {
  for (const [extracts, past, unclear] of [[STILL, false, false], [WAS, false, true], [FORMER, true, false]] as const) {
    for (const extract of extracts) {
      const answer = await asked(extract);
      const { sameKind } = answer.followUps;
      assert.ok(sameKind?.state === "answered" && sameKind.page, extract);
      assert.deepEqual([sameKind.page.past ?? false, sameKind.page.unclear ?? false], [past, unclear], extract);
      assert.equal(judge(answer).advice, past || unclear ? "Look closer" : "Avoid", extract);
    }
  }
});

test("O76 the same for the entries that are looked up when no kind was typed", async () => {
  const time = async (extract: string) => {
    const { meanings } = (await asked(extract, { title: "Zuvaqen (software)", description: "Drawing program", kind: "" })).followUps;
    assert.ok(meanings?.state === "answered" && meanings.shown.length === 1, extract);
    return meanings.shown[0]!.past ? "former" : meanings.shown[0]!.unclear ? "unclear" : "";
  };
  assert.equal(await time("Zuvaqen is a drawing program that was a hit."), "");
  assert.equal(await time("Zuvaqen is a drawing program by Ada Quill, who was a painter."), "");
  assert.equal(await time("Zuvaqen was a drawing program for the first home computers."), "unclear");
  assert.equal(await time("Zuvaqen was a drawing program until 2012."), "former");
});

// ---- 4 Small ones --------------------------------------------------------------

test("O77 the visitor's words in capitals, and words whose last letter may belong to them", async () => {
  const cases: [string, string[]][] = [
    ["MUSICAL", ["musical"]], ["GARDEN LAMP", ["garden lamp"]], ["TV SERIES", ["TV series"]], ["APP", ["app", "APP"]], ["TV", ["tv", "TV"]], ["TV series", ["TV series"]], ["JSON library", ["JSON library"]],
    ["news", ["new", "news"]], ["lens", ["len", "lens"]], ["canvas", ["canva", "canvas"]], ["lamps", ["lamp", "lamps"]], ["glass", ["glass"]],
  ];
  for (const [kind, titles] of cases) assert.deepEqual(titleKinds(kind), titles, kind);
  for (const [kind, title] of [["MUSICAL", "Zuvaqen (musical)"], ["lens", "Zuvaqen (lens)"]] as const) {
    const { sameKind } = (await asked(`Zuvaqen is a ${title.slice(9, -1)} made by Quill.`, { kind, title, description: "" })).followUps;
    assert.ok(sameKind?.state === "answered" && sameKind.page?.says, kind);
  }
});

test("O78 a name that was typed with its kind asks for the title once, not twice in brackets", async () => {
  const { checker, sent } = setup({ override: (s) => {
    if (isSummary(s)) return titleOf(s) === "Zuvaqen (musical)" ? page("Zuvaqen (musical)", "2016 stage musical") : reply(404, null);
    return PAID.test(s.route_id) ? reply(200, s.route_id.startsWith("companyenrich") ? { companies: [] } : { results: [] }) : undefined;
  } });
  for (const typed of ["Zuvaqen (musical)", "Zuvaqen (Musicals)"]) {
    const verdict = judge(await checker.check(parseName(typed), undefined, [], { kind: "musical" }));
    assert.match(verdict.line, /^Avoid\. Zuvaqen .*is already a musical: 2016 stage musical\.$/, typed);
  }
  assert.ok(sent.filter(isWiki).every((s) => !/\) \((?:musical)/.test(titleOf(s))), sent.filter(isWiki).map(titleOf).join(", "));
});

test("O79 a list cut twice uses what both parts show, and neither the page nor the record says twice when the second try was refused", async () => {
  const TITLE = "Zuvaqen (disambiguation)";
  const part = (...items: string[]) => cut(`<html><head><title>${TITLE}</title><meta property="mw:pageId" content="1"/></head><body><ul>${items.map((i) => `<li>${i}</li>`).join("")}<li>Zuv`);
  const look = async (...lists: unknown[]) => {
    let n = 0;
    const { checker } = setup({ override: (s) => (s.route_id.includes("/page/html/") ? lists[Math.min(n++, lists.length - 1)] : limited(1000).override(s)) });
    const answer = await checker.check(parseName("Zuvaqen"));
    const { meanings } = answer.followUps as { meanings: Extract<MeaningsFollowUp, { state: "answered" }> };
    return { titles: meanings.shown.map((m) => m.title).sort(), verdict: judge(answer), notes: answer.ran.flatMap((r) => (r.step === "call" && r.part === "meanings" ? [r.note] : [])) };
  };
  const [long, short] = [part("Zuvaqen (stone), a soft mineral", "Zuvaqen (app), a messaging app"), part("Zuvaqen (stone), a soft mineral")];
  for (const order of [[long, short], [short, long]]) {
    const { titles, verdict, notes } = await look(...order);
    assert.deepEqual([titles, verdict.advice], [["Zuvaqen (app)"], "Avoid"]);
    assert.match(notes.at(-1)!, /cut short again; only the part that arrived was used/);
  }
  assert.deepEqual((await look(part("Zuvaqen (app), a messaging app"), part("Zuvaqen (software), a drawing program"))).titles, ["Zuvaqen (app)", "Zuvaqen (software)"]);
  // One part is of no use, and the other still is.
  assert.deepEqual((await look(long, cut("<ht"))).titles, ["Zuvaqen (app)"]);
  const { notes } = await look(long, reply(429, null));
  assert.ok(notes.every((n) => !/again/.test(n)), notes.join(" | "));
  assert.doesNotMatch(readFileSync(new URL("../web/app.ts", import.meta.url), "utf8"), /only in part, twice/);
});
