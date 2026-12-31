/** A check that the page finished by a second request leaves one record. All services are made up. The rules are read from the rows of both requests, and not from fixed texts. */
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import { type Answer, type CallRow, CHECK_IDS, type RanRow } from "../src/facts.ts";
import { joined, joinedList } from "../src/finish.ts";
import { parseName } from "../src/names.ts";
import { servicesSaid } from "../src/page-lines.ts";
import { chosenSaid } from "../src/place-said.ts";
import { CallError } from "../src/reliability.ts";
import { createApp, type FullShortlist, runCheck, type StreamLine } from "../src/server.ts";
import { reply, type Sent, setup } from "./helpers.ts";

const { answerTo } = setup();
const PLACE = "a.example";
const WEB = { fine: undefined, "500": () => reply(500, null), "402": () => reply(402, null), empty: () => reply(200, {}), unreadable: () => reply(200, { odd: true }) };
type Web = keyof typeof WEB;
const siteOf = (s: Sent): string | undefined => (s.body?.include_domains ?? s.body?.includeDomains)?.[0];
const isWeb = (s: Sent) => /company, product or app$/.test(s.body?.query ?? "");

/** One app whose paid calls get no turn after the first `cut`. `again` starts the count anew, for the second request. `web` is how tavily answers: the web question only, or all. */
function world(cut: number, web: Web, all: boolean) {
  let [n, most] = [0, cut];
  const begin = async () => {
    if (n++ >= most) throw new CallError("busy", "too many checks were running at once");
    return { end: async () => {} };
  };
  const credits = { begin, mayTryAgain: async () => true, broke: async () => {}, left: async () => ({ left: 500, why: null }) };
  const { checker, sent } = setup({ cache: new AnswerCache(), credits: credits as never, override: (s: Sent) => {
    const answer = WEB[web];
    if (answer && s.route_id.startsWith("tavily:") && (all || isWeb(s))) return answer();
    if (siteOf(s) === PLACE) return reply(200, { results: [{ title: s.body.query.replaceAll('"', ""), url: `https://${PLACE}/${s.body.query.replaceAll('"', "").toLowerCase()}` }] });
    if (s.route_id.startsWith("firecrawl:")) return reply(200, { success: true, data: { markdown: "# Zorblat", metadata: { statusCode: 200, title: "Zorblat", url: s.body.url } } });
    // The recorded answer about domains is given for the name that is asked.
    if (s.route_id.startsWith("vercel")) return JSON.parse(JSON.stringify(answerTo(s)).replaceAll("zuvaqen", s.body.domains[0].split(".")[0]));
    return undefined;
  } });
  return { checker, sent, credits, again: (turns = Infinity) => { n = 0; most = turns; } };
}
const ranIn = (lines: StreamLine[]) => lines.flatMap((l) => (l.type === "ran" ? [l.row] : []));
const callsOf = (rows: RanRow[]) => rows.filter((r): r is CallRow => r.step === "call");
const never = (r: CallRow) => r.outcome === "busy" || r.outcome === "budget";
const good = (r: CallRow) => r.outcome === "ok" || r.outcome === "not_found";
const isNew = (r: CallRow) => r.about !== undefined && CHECK_IDS.some((id) => id === r.part);
const SPOKEN: Record<string, string> = { companies: "companies", web: "web mentions", domains: "domains", legal: "the company register", encyclopedia: "the encyclopedia", code: "code projects", repo: "project details", meanings: "other meanings of the name", variants: "longer .com names", sites: "finding websites" };
const spoken = (r: CallRow) => (r.part === "places" ? r.place! : r.part === "readback" ? `the page on ${r.place}` : SPOKEN[r.part]!);
const listed = (text: string) => text.split(/, | and /);
const live = (rows: RanRow[]) => callsOf(rows).filter((r) => !never(r) && r.source !== "saved").map((r) => JSON.stringify([r.part, r.place, r.about, r.service, r.outcome, r.paid, r.source])).sort();

/** Every rule for one check of two requests. */
function follows(what: string, first: StreamLine[], second: StreamLine[]) {
  const [then, now] = [ranIn(first), ranIn(second)];
  const lines = joined(first, second);
  const rows = ranIn(lines);
  const calls = callsOf(rows);
  const { answer } = lines.at(-1) as { answer: Answer };
  const texts = servicesSaid(rows);
  const say = (rule: string) => `${what}: ${rule}\n${texts.join("\n")}`;
  const wentTo = callsOf([...then, ...now]).filter((r) => !never(r));

  // 1 in the record: a question that was sent to a service, or that it answered, has no row that says it was not asked.
  for (const r of calls.filter(never)) assert.ok(!wentTo.some((o) => o.service === r.service && o.part === r.part && o.place === r.place && o.about === r.about), say(`1, ${r.service} ${spoken(r)}`));
  // 1 and 2 in "What ran".
  for (const text of texts) {
    const [, service] = /^(\S+) (?:answered|failed|was)/.exec(text) ?? [];
    if (!service || !calls.some((r) => r.service === service)) continue;
    for (const part of text.slice(0, -1).split(/; it /)) {
      const [, for_] = /was not asked for (.+?), because/.exec(part) ?? [];
      for (const q of for_ ? listed(for_) : []) {
        const those = calls.filter((r) => r.service === service && spoken(r) === q);
        assert.ok(those.some(never) && !those.some((r) => !never(r) && good(r)), say(`1, said of ${service} and ${q}`));
      }
      const [, about = "", rest = ""] = /(?:for|failed for|asked for) (.+?), (?:because|but) .+?; (.+)$/.exec(part) ?? [];
      for (const [, other, only] of rest.matchAll(/(\S+) answered instead(?: for ([^;]+?)(?=, \S+ answered| and \S+ answered|$))?/g)) {
        for (const q of listed(only ?? about)) assert.ok(calls.some((r) => r.service === other && good(r) && spoken(r) === q && r.switchedFrom === service), say(`2, ${other} and ${q}`));
      }
    }
  }
  // 3 and 4 in the tiles, the website's included.
  const tiles = [...CHECK_IDS.map((id) => ({ id: id as string, text: chosenSaid(rows.filter((r) => r.part === id)), result: answer.checks[id] })),
    ...(answer.places ?? []).map((p) => ({ id: p.place, text: p.how, result: p }))];
  for (const { id, text, result } of tiles) {
    const mine = calls.filter((r) => (r.part === "places" ? r.place : r.part) === id && !isNew(r));
    const from = mine.find(good);
    const hint = say(`tile ${id}: ${text}`);
    assert.equal(result.state === "answered", from !== undefined, hint);
    const [, other] = /Asked anew, the search gave (\S+)\. Its answer does not replace/.exec(text) ?? [];
    if (other) assert.ok(calls.some((r) => r.part === id && isNew(r) && good(r) && r.service === other) && !(from && from.about), `3 ${hint}`);
    else assert.ok(!calls.some((r) => r.part === id && isNew(r) && good(r)), `3 ${hint}`);
    if (from?.source !== "live") continue;
    assert.doesNotMatch(text, /saved/i, `4 ${hint}`);
    assert.ok(text.includes(from.service), `4 ${hint}`);
    const took = /we took (\w+)/.exec(text)?.[1];
    assert.doesNotMatch(text, new RegExp(`${from.service} was not asked`), `4 ${hint}`);
    if (took === from.service) assert.doesNotMatch(text, /It was not asked/, `4 ${hint}`);
  }
  // 5: every call that was sent is shown, once, and nothing else was added.
  assert.deepEqual(live(rows), [...live(then), ...live(now)].sort(), say("5"));
  assert.ok(callsOf(rows).every((r) => callsOf([...then, ...now]).some((o) => o.service === r.service && o.part === r.part && o.about === r.about)), say("5"));
  // What got no turn both times is still told, with its reason.
  const sentBefore = (r: CallRow) => callsOf(then).some((o) => !never(o) && o.service === r.service && o.part === r.part && o.place === r.place && o.about === r.about);
  for (const r of callsOf(now).filter((r) => never(r) && !sentBefore(r))) assert.ok(texts.some((t) => t.includes(`${r.service} `) && t.includes(r.note)), say(`the reason of ${r.service}`));
  return rows;
}
const request = async (w: ReturnType<typeof world>, name: string, places: string[], finishing: boolean) => {
  const lines: StreamLine[] = [];
  const answer = await runCheck(w.checker, parseName(name), places, (l) => lines.push(l), "", undefined, finishing);
  return [...lines.filter((l) => l.type !== "done"), { type: "done", answer } as StreamLine];
};
const CUTS = Array.from({ length: 13 }, (_, i) => i);

for (const names of [["Zorblat"], ["Zorblat", "Zuvaqen"]]) test(`OR1 ${names.length === 1 ? "one name" : "two names at once"}: whatever got no turn at first, the joined record says nothing that the two requests do not show`, async () => {
  const waited = new Set<number>();
  for (const cut of CUTS) for (const places of [[], [PLACE]]) for (const web of Object.keys(WEB) as Web[]) for (const all of web === "fine" ? [false] : [false, true]) {
    const w = world(cut, web, all);
    const first = await Promise.all(names.map((name) => request(w, name, places, false)));
    w.again();
    const second = await Promise.all(names.map((name) => request(w, name, places, true)));
    names.forEach((name, i) => {
      if (callsOf(ranIn(first[i]!)).some(never)) waited.add(cut);
      follows(`${name}, cut after ${cut}, ${places.length} website, tavily ${web}${all ? " for all" : ""}`, first[i]!, second[i]!);
    });
  }
  assert.ok(waited.size >= 3, "some calls had to wait");
});

test("OR2 the same when some calls get no turn in the second request either, and when another visitor's check answers between the two", async () => {
  let twice = 0;
  for (const cut of [0, 1, 2, 3, 4]) for (const later of [0, 1, 2, 3, 4]) for (const web of ["fine", "500", "empty"] as Web[]) {
    const w = world(cut, web, false);
    const first = await request(w, "Zorblat", [PLACE], false);
    w.again(later);
    const second = await request(w, "Zorblat", [PLACE], true);
    const rows = follows(`cut after ${cut} and ${later}, tavily ${web}`, first, second);
    const kept = callsOf(rows).filter(never).map((r) => JSON.stringify([r.service, r.part, r.place, r.about]));
    assert.equal(new Set(kept).size, kept.length, "what got no turn twice is told once");
    twice += kept.length;
  }
  assert.ok(twice > 0);

  for (const cut of [0, 1, 2, 3, 4]) for (const web of ["fine", "500"] as Web[]) {
    const w = world(cut, web, false);
    const first = await request(w, "Zorblat", [PLACE], false);
    w.again();
    await request(w, "Zorblat", [PLACE], false); // another visitor
    const rows = follows(`cut after ${cut}, answered for another visitor, tavily ${web}`, first, await request(w, "Zorblat", [PLACE], true));
    if (cut === 0 && web === "fine") assert.match(chosenSaid(rows.filter((r) => r.part === "web")), /^A saved answer from tavily, at most a day old, so tavily was not called for it now\.$/);
  }
});

const open: { close(): void }[] = [];
after(() => open.forEach((s) => s.close()));

test("OR3 a comparison of two names that is finished by a second request says of nothing that it was not asked, or that an earlier check answered it", async () => {
  for (const cut of CUTS) {
    const w = world(cut, "fine", false);
    const server = createApp({ checker: w.checker, credits: w.credits as never, visitorCredits: 1000 });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    open.push(server);
    const compare = async (end: string) => (await (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/shortlist?names=Zorblat,Zuvaqen&places=${PLACE}${end}`)).json()) as FullShortlist;
    const first = await compare("");
    w.again();
    const shown = joinedList(first, await compare("&finish=1"));
    assert.deepEqual([shown.ranked, shown.names.map((n) => n.missing)], [true, [[], []]], `cut after ${cut}`);
    if (cut < 4) assert.equal(first.mayFinish, true);
    assert.doesNotMatch(JSON.stringify(shown), /not asked|too many checks|saved from an earlier check|does not replace/, `cut after ${cut}`);
    if (cut < 4) assert.ok(first.names.some((n) => n.missing.some((m) => /too many checks/.test(m.why))), `cut after ${cut}: at first some had to wait`);
  }
});
