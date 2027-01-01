/** A check that ends without an answer asks the router's search something new, for the fact that is missing. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type CallRow, CHECK_IDS, type SearchRow } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { missingFact, needOf } from "../src/needs.ts";
import { judge } from "../src/verdict.ts";
import { creditsFor, reply, type Sent, setup } from "./helpers.ts";

const NAME = parseName("Zuvaqen");
const isAgain = (s: Sent) => /registered company|official website/.test(s.body?.query ?? "") || s.body?.includeDomains?.[0] === "zuvaqen.com" || s.body?.include_domains?.[0] === "zuvaqen.com";
/** One service is down, and the new question gets this answer. */
const without = (down: string, results: object[]) => setup({ override: (s) => (s.route_id.startsWith(down) ? reply(500, null) : isAgain(s) ? reply(200, { results }) : undefined) });

test("J30 the new question is another goal for each check, names no service, and is sent only after the check failed", async () => {
  for (const id of CHECK_IDS) {
    const { words, known } = missingFact(id);
    assert.ok(words.some((w) => !needOf(id).words.includes(w)), id);
    assert.deepEqual(known, [], "nothing is written down for it");
    assert.doesNotMatch(words.join(" "), /exa|tavily|gleif|vercel|wikipedia|github|companyenrich/i);
  }
  const whole = await setup().checker.check(NAME);
  assert.equal(whole.followUps.again, undefined);
  assert.ok(!whole.ran.some((r) => r.step === "search" && r.again));

  const { ran, followUps } = await without("gleif", []).checker.check(NAME);
  const search = ran.find((r): r is SearchRow => r.step === "search" && r.again === true)!;
  assert.deepEqual([search.part, search.asked], ["legal", missingFact("legal").words]);
  const call = ran.find((r): r is CallRow => r.step === "call" && r.about === `"Zuvaqen" registered company`)!;
  assert.equal(call.outcome, "ok");
  assert.ok(search.picked.some((p) => p.service === call.service && !p.pinned), "found by that search");
  assert.deepEqual(Object.keys(followUps.again!), ["legal"]);
});

test("J31 what it finds narrows the gap and never closes it: the advice stays careful and names the gap", async () => {
  const nothing = judge(await without("gleif", []).checker.check(NAME));
  assert.equal(nothing.advice, "Look closer");
  assert.equal(nothing.line, "No exact page found, but the company register could not be checked.");
  const [gap] = nothing.missing;
  assert.equal(gap!.check, "legal");
  assert.match(gap!.then!, /^So we asked a new question, "Zuvaqen" registered company: we picked out no such page from the answer of \w+, which does not prove that there is none$/);
  assert.equal(nothing.restsOn, 5);

  const found = judge(await without("gleif", [{ title: "Zuvaqen Labs", url: "https://a.example/labs" }, { title: "Zuvaqen | Firms", url: "https://firms.example/zuvaqen" }]).checker.check(NAME));
  assert.equal(found.missing[0]!.check, "legal");
  assert.ok(found.reasons.some((r) => r.source === "https://firms.example/zuvaqen"), "a longer name is not taken for it");
  assert.equal(found.advice, "Look closer");
});

test("J32 when the registrar does not answer, a website on the .com still shows that it is in use", async () => {
  const taken = judge(await without("vercel", [{ title: "Welcome", url: "https://www.zuvaqen.com/" }]).checker.check(NAME));
  assert.ok(taken.reasons.some((r) => r.text === "zuvaqen.com has a website"));
  const none = judge(await without("vercel", [{ title: "Zuvaqen", url: "https://other.example/zuvaqen" }]).checker.check(NAME));
  assert.equal(none.advice, "Look closer");
  assert.ok(!none.reasons.some((r) => /has a website|is free/.test(r.text)), "no page there never reads as free");
});

test("J33 a service that just failed is not asked the new question, and at the limit no new question is asked", async () => {
  const { checker, sent } = setup({ fail: "tavily:500,exa:500" });
  const { followUps } = await checker.check(NAME);
  assert.ok(followUps.again!.web!.state === "failed" && /^the search found only .+, which we had asked already$/.test(followUps.again!.web!.why));
  assert.ok(!sent.some((s) => /pages about/.test(s.body?.query ?? "")));
  const credits = creditsFor(0);
  assert.equal((await setup({ credits }).checker.check(NAME)).followUps.again, undefined);
});
