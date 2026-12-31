import assert from "node:assert/strict";
import { test } from "node:test";
import type { Answer, CheckId, FactsOf } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { CAUTION, FEW_USES, judge, NO_MATCH, NOT_CHECKED, NOT_CONFIRMED } from "../src/verdict.ts";
import { setup } from "./helpers.ts";

const URL_ = "https://source.example/";
const free: FactsOf = {
  domains: { domains: ["com", "dev", "io", "app", "ai", "in"].map((e) => ({ domain: `acme.${e}`, state: "free", price: 10, renewal: 10, years: 1, premium: false, url: URL_ })) },
  legal: { entities: [], total: 0, read: 0 },
  encyclopedia: { entry: null },
  companies: { companies: [], nearNames: 0 },
  code: { repos: [], account: null, nearNames: 4 },
  web: { site: null, entry: null, mentions: [], nearNames: 9 },
};

/** An answer where nothing holds the name, changed as asked. */
function answer(facts: Partial<FactsOf> = {}, failed: CheckId[] = [], followUps: Partial<Answer["followUps"]> = {}): Answer {
  const all = { ...free, ...facts };
  const checks = Object.fromEntries((Object.keys(free) as CheckId[]).map((id) => [id, {
    id, service: "s", ms: 1, cached: false, ...(failed.includes(id) ? { state: "failed", why: "no answer" } : { state: "answered", facts: all[id] }),
  }])) as Answer["checks"];
  return { name: "Acme", checks, followUps: { meanings: null, repo: null, variants: null, ...followUps }, ran: [] };
}
const held = (...endings: string[]): FactsOf["domains"] =>
  ({ domains: free.domains.domains.map((d) => (endings.includes(d.domain.slice(5)) ? { domain: d.domain, state: "held", url: URL_ } : d)) });
const entity = (active: boolean) => ({ entities: [{ name: "ACME LTD", lei: "X", active, country: "GB", url: URL_ }], total: 1, read: 1 });
const repos = { repos: [{ path: "acme/acme", url: URL_, sameRepoName: true }], account: null, nearNames: 0 };
const details = (over: object) => ({ repo: { state: "answered" as const, path: "acme/acme", url: URL_, stars: 5, pushedAt: "2026-12-01T00:00:00Z", archived: false, life: "alive" as const, ...over } });
const entry = (kind: "organisation" | "word" | "common", exact = true) => ({ entry: { title: "Acme", url: URL_, kind, description: "d", exact } });
const company = (domain: string) => ({ companies: [{ name: "Acme", domain, url: URL_ }], nearNames: 0 });
const levels = (a: Answer) => judge(a).reasons.filter((r) => r.level !== "note").map((r) => r.level);

const account = { repos: [], account: { title: "acme", url: URL_ }, nearNames: 0 };
const listed = (over: object): Partial<Answer["followUps"]> => ({ meanings: {
  state: "answered", page: { title: "Acme", url: URL_ }, more: 0,
  shown: [{ title: "Acme (software)", description: "a build tool", url: null, tech: true, exact: true, past: false, ...over }],
} });

test("V1 nothing found and everything answered is the best verdict, which never says that a name is clear", () => {
  assert.equal(NO_MATCH, "No exact match found");
  const verdict = judge(answer());
  assert.deepEqual([verdict.advice, verdict.reason, verdict.rest], ["Take it", "No page with exactly this name was found in the checks that answered, and acme.com can be registered.", "All 6 checks answered."]);
  assert.equal(verdict.label, NO_MATCH);
  assert.deepEqual([verdict.restsOn, verdict.of], [6, 6]);
});

test("V1 each strong clash alone gives Avoid", () => {
  const cases: Answer[] = [
    answer({ encyclopedia: entry("organisation") }),
    answer({ encyclopedia: entry("common") }, [], listed({})),
    answer({ web: { ...free.web, entry: { title: "Acme - Wikipedia", url: "https://en.wikipedia.org/wiki/Acme_(software)" } } }),
    answer({ code: repos }, [], details({ stars: 1000 })),
    answer({ companies: company("acme.com"), web: { ...free.web, mentions: [{ title: "Acme: the chat app for teams", url: "https://www.acme.com/about" }] } }),
    answer({ companies: company("acme.io"), web: { ...free.web, mentions: [{ title: "Acme: the chat app for teams", url: "https://acme.io/" }] } }),
  ];
  for (const a of cases) {
    assert.equal(judge(a).label, "Avoid");
    assert.deepEqual(levels(a), ["strong"]);
  }
});

test("V1 a holder in another trade, or whose trade nobody states, is a weak one", () => {
  const cases: Answer[] = [
    answer({ companies: company("acme.com") }),
    // Not on the name's own domain, so it trades under a longer name.
    answer({ companies: company("acmecloud.io"), web: { ...free.web, mentions: [{ title: "Acme cloud software", url: "https://acmecloud.io/" }] } }),
    // An account with the same name, or a page elsewhere, may belong to anybody.
    answer({ companies: company("acme.com"), code: account, web: { ...free.web, mentions: [{ title: "Acme app", url: "https://notacme.com/" }] } }),
    answer({ companies: company("acme.com"), web: { ...free.web, mentions: [{ title: "Acme: boats since 1950", url: "https://acme.com/" }] } }),
    answer({ web: { ...free.web, entry: { title: "Acme", url: "https://en.wikipedia.org/wiki/Acme_(company)" } } }),
    answer({ encyclopedia: entry("common") }, [], listed({ title: "Acme (company)", description: "a maker of boats", tech: false })),
    answer({ encyclopedia: entry("common") }, [], listed({ title: "Acme (video game)", description: "a 3D puzzle" })),
  ];
  for (const a of cases) {
    assert.equal(judge(a).label, "Crowded");
    assert.deepEqual(levels(a), ["clash"]);
  }
});

test("V1 the trade of a holder is said, or that the source does not say it", () => {
  const text = (a: Answer) => judge(a).reasons.find((r) => r.level !== "note")!.text;
  const aside = (a: Answer) => judge(a).reasons.find((r) => r.level !== "note")!.aside;
  assert.equal(aside(answer({ companies: company("acme.com") })), "The source does not say a company's trade.");
  assert.equal(aside(answer({ legal: entity(true) })), "The register does not say what a company does.");
  assert.equal(text(answer({ encyclopedia: entry("common") }, [], listed({ title: "Acme", description: "a maker of boats", tech: false }))), "Acme, a maker of boats");
  assert.equal(text(answer({ encyclopedia: entry("common") }, [], listed({ title: "Acme", description: "", tech: false }))), "Acme, trade not stated");
});

test("V1 each ordinary clash alone gives Crowded", () => {
  const cases: Answer[] = [
    answer({ legal: entity(true) }), // domains alone: see U2
    answer({ companies: company("acme.io") }),
    answer({ code: repos }, [], details({ stars: 999 })),
    answer({ code: repos }, [], { repo: { state: "failed", path: "acme/acme", why: "x" } }),
    answer({ web: { ...free.web, site: { title: "acme.net", url: URL_ } } }),
    answer({ encyclopedia: entry("organisation", false) }),
  ];
  for (const a of cases) {
    assert.equal(judge(a).label, "Crowded");
    assert.deepEqual(levels(a), ["clash"]);
  }
});

test("V1 a note about an exact use is said in the verdict, and other notes keep the best one", () => {
  const cases: [Answer, string][] = [
    [answer({ encyclopedia: entry("common") }), FEW_USES], [answer({ encyclopedia: entry("word") }), FEW_USES], [answer({ legal: entity(false) }), FEW_USES],
    [answer({ code: repos }, [], details({ stars: 9000, life: "abandoned" })), FEW_USES], [answer({ code: account }), FEW_USES],
    [answer({ domains: held("dev", "io") }), NO_MATCH], [answer({ encyclopedia: entry("word", false) }), NO_MATCH],
  ];
  for (const [a, label] of cases) {
    assert.equal(judge(a).label, label);
    assert.ok(judge(a).reasons.some((r) => r.level === "note"));
  }
});

test("V1 many weak holders make a name Crowded, and never Avoid", () => {
  const five = { domains: held("com", "dev", "io", "app"), legal: entity(true), companies: company("acme.io"), web: { ...free.web, site: { title: "acme.net", url: URL_ } } };
  assert.equal(levels(answer(five)).length, 5);
  assert.equal(judge(answer(five)).label, "Crowded");
});

test("V1 one holder counts once: a website on a domain already counted is a note", () => {
  const site = (title: string) => ({ web: { ...free.web, site: { title, url: URL_ } } });
  assert.deepEqual(levels(answer({ companies: company("acme.io"), ...site("acme.io") })), ["clash"]);
  assert.deepEqual(levels(answer({ domains: held("com"), ...site("acme.com") })), ["clash"]);
  assert.deepEqual(levels(answer({ companies: company("acme.io"), ...site("acme.net") })), ["clash", "clash"]);
});

test("V1 five websites with a page of exactly this name are a clash, or a note for a common word", () => {
  const pages = (n: number, host?: string, title = "ACME") => Array.from({ length: n }, (_, i) => ({ title: `${title}: ${i}`, url: `https://${host ?? `other${i}.example`}/${i}` }));
  const web = (mentions: FactsOf["web"]["mentions"], site: FactsOf["web"]["site"] = null) => ({ web: { ...free.web, mentions, site } });
  assert.deepEqual(levels(answer(web(pages(4)))), []);
  assert.deepEqual(levels(answer(web(pages(5)))), ["clash"]);
  assert.match(judge(answer(web(pages(5)))).reasons[0]!.text, /^5 websites have a page with exactly this name, .*ACME: 0/);
  // Several pages about one website, or of one website, are one use.
  const one = judge(answer(web([...pages(5, "www.shop.example"), ...pages(3, "blog.shop.example")])));
  assert.deepEqual([one.label, one.uses.length], [FEW_USES, 1]);
  // A longer title is not the name: it is looked at, and never five holders.
  const longer = judge(answer(web(pages(6, undefined, "ACME SOLUTIONS LTD"))));
  assert.deepEqual([longer.advice, longer.label, longer.uses.length], ["Look closer", FEW_USES, 1]);
  assert.match(longer.reason, /6 websites write about the name/);
  // When the holder is known, pages of others about it are no other holders.
  const known = judge(answer({ ...web(pages(9)), companies: company("acme.com") }));
  assert.deepEqual(known.reasons.map((r) => r.check), ["companies"]);
  for (const title of ["Acme.Cool", "Acme Help", "What is Acme?"]) assert.ok(!judge(answer({ ...web([{ title, url: "https://x.example/" }]), companies: company("acme.com") })).reasons.some((r) => r.check === "web"), title);
  for (const kind of ["word", "common"] as const) {
    assert.deepEqual(levels(answer({ ...web(pages(5)), encyclopedia: entry(kind) })), []);
  }
  // Pages of a website already counted are that same holder.
  assert.deepEqual(levels(answer(web(pages(9, "www.acme.net"), { title: "acme.net", url: "https://www.acme.net/" }))), ["clash"]);
});

test("V2 a failed check is named and never reads as clear", () => {
  const one = judge(answer({}, ["code"]));
  assert.equal(one.label, null);
  assert.deepEqual([one.restsOn, one.missing.map((m) => m.check)], [5, ["code"]]);
  assert.equal(one.advice, "Look closer");
  assert.match(one.rest, /5 of 6/);
  assert.equal(one.line, "No exact page found, but code projects could not be checked.");
  for (const failed of [["domains"], ["legal"], ["code", "web"]] as CheckId[][]) {
    const verdict = judge(answer({}, failed));
    assert.equal(verdict.label, null, failed.join());
    assert.equal(verdict.missing.length, failed.length);
  }
  assert.equal(judge(answer({}, ["domains", "legal", "encyclopedia", "companies", "code", "web"])).restsOn, null, "no count with a zero");
});

test("V2 with a check missing, the gap is named and it is said that the advice may change", () => {
  assert.match(judge(answer({ domains: held("com") }, ["code"])).rest, /Code projects could not be checked in full, so this may change\./);
  assert.equal(judge(answer({ domains: held("com") })).rest, "All 6 checks answered.");
});

test("V2 a .com that could not be told apart is not free and blocks Clear", () => {
  const unknown: FactsOf["domains"] = { domains: free.domains.domains.map((d) => (d.domain === "acme.com" ? { domain: d.domain, state: "unknown", url: URL_ } : d)) };
  assert.equal(judge(answer({ domains: unknown })).label, null);
});

test("V2 a legal register read only in part says so", () => {
  const a = answer({ legal: { entities: [], total: 400, read: 50 } });
  assert.match(judge(a).missing[0]!.why, /first 50 of 400/);
  assert.equal(judge(a).label, null, "no exact match in a part of the list is not clear");
});

test("V3 every reason has a source link", async () => {
  for (const name of ["Linear", "Zuvaqen"]) {
    const verdict = judge(await setup().checker.check(parseName(name)));
    assert.ok(verdict.reasons.every((r) => r.source.startsWith("https://")), JSON.stringify(verdict.reasons));
  }
});

test("V5 one word for one state: a domain with a website on it cannot be registered either, and then there is no doubt behind it", () => {
  const known = judge(answer({ domains: held("com", "io"), companies: company("acme.com") }));
  assert.deepEqual(known.taken, ["acme.com"]);
  const texts = known.reasons.filter((r) => r.check === "domains").map((r) => [r.word, r.text]);
  assert.deepEqual(texts, [["Domain", "acme.com cannot be registered and has a website"], ["Domain", "acme.io cannot be registered"]]);
  const all = judge(answer({ domains: held("com"), web: { ...free.web, mentions: [{ title: "Acme", url: "https://www.acme.com/about" }] } }));
  assert.deepEqual([all.taken, all.notChecked.includes(NOT_CONFIRMED)], [["acme.com"], false]);
  assert.deepEqual(judge(answer({ domains: held("com"), web: { ...free.web, mentions: [{ title: "Acme", url: "https://notacme.com/" }] } })).taken, []);
});

test("V6 with a gap at a website the name is not one to take", () => {
  const place = { place: "lamps.example", service: "s", ms: 1, cached: false, how: "" };
  const failed = judge({ ...answer(), places: [{ ...place, state: "failed", why: "x" }] });
  assert.deepEqual([failed.advice, failed.reason], ["Look closer", "No page with exactly this name was found, but lamps.example could not be checked."]);
  const sites = judge({ ...answer(), sites: { kind: "lamp", words: [], service: "", ms: 1, cached: false, state: "failed", why: "x" } });
  assert.deepEqual([sites.advice, sites.reason], ["Look closer", "No page with exactly this name was found, but websites for “lamp” could not be checked."]);
});

test("V4 what is not checked is always said", () => {
  const text = NOT_CHECKED.join(" ");
  for (const word of ["trademark", "similar names", "social", "app stores", "LEI"]) assert.match(text, new RegExp(word, "i"));
  assert.match(NOT_CONFIRMED, /could not confirm the domain/);
  for (const a of [answer(), answer({ domains: held("com") }), answer({}, ["domains"])]) {
    const verdict = judge(a);
    assert.deepEqual(verdict.notChecked, verdict.reasons.some((r) => /cannot be registered/.test(r.text)) ? [...NOT_CHECKED, NOT_CONFIRMED] : NOT_CHECKED, "the doubt is said where it stands");
    assert.equal(verdict.caution, CAUTION);
    assert.match(CAUTION, /similar names and trademark registers were not checked/i);
    assert.deepEqual(verdict.trademarks.map((t) => t.title), ["India", "United States", "European Union"]);
  }
});

test("recorded names: Linear is Avoid, the made-up one has no exact match", async () => {
  const linear = judge(await setup().checker.check(parseName("Linear")));
  assert.equal(linear.label, "Avoid");
  const madeUp = judge(await setup().checker.check(parseName("Zuvaqen")));
  assert.deepEqual([madeUp.label, madeUp.restsOn], [NO_MATCH, 6]);
});
