# TakenBy

For people about to name a product, app or shop: compare up to 5 names and see who already holds
each one, which one is least taken, and the evidence, on the open web and on the websites that matter to you.

**Live:** _to be filled_ · **Video:** _to be filled_ · **Produck proof:** _to be filled_, and
[one saved real run](runs/saved-run.json) in this repository

"Give your agents the best services for any task": for places, web mentions and code projects, the
Produck router's search chooses the service, and the next one takes over when the first fails. The
encyclopedia and the second reading of a found page have a second way too. The other questions have one
usable service each, listed below. A search answer is kept for 10 minutes.

![The first screen: a saved comparison of Veltromi, Marrow and Spotify, with its date and the service that answered each check](docs/screenshot.png)

**No Produck key?** `npm ci`, then `npm start`: the page opens with this saved comparison and two saved runs,
labelled with their date and "not live". It checks no new name until you add a key: `PRODUCK_API_KEY=your-key npm start`.

Three numbers from the saved test output, [docs/test-output.txt](docs/test-output.txt):

- **302** automatic tests, and none fails
- **1 of 1** failed searches in the saved run was answered by another service (a refusal that we did
  not cause)
- **4** paid calls for that whole check, three chosen websites included

An agent can call TakenBy too. Copy this, with the live address in place of localhost:

```
curl "http://localhost:3000/api/check?name=Marrow&places=producthunt.com,npmjs.com"
```

The answer is JSON: `verdict.line`, `verdict.reasons` with a source for each, `places`, and
`ran`, the record of every search and call.

**Not checked:** trademark registers and similar names. The page says so beside each verdict
and links the official searches of India, the United States and the European Union. Other
tools show who holds a name too.

## How we used Produck

The server speaks to `https://agentic.tryproduck.com/mcp` with the official MCP SDK and uses
both tools, `search` and `execute`. Everything below is in the code at the line named, and a test
(`tests/readme.test.ts`) fails when a line moves.

### Search: which service, which route

There are ten needs, each written as a goal in words and never with the name of a service
([src/needs.ts:149](src/needs.ts#L149)). A website that you choose gets the goal of its kind: "find a public code
repository by name" for a code host, "encyclopedia page by title" for an encyclopedia. For each goal one
`search` call does three things:

1. It asks `produck.search` for services, with the goal in two wordings ([src/planner.ts:74](src/planner.ts#L74)).
2. It asks for the routes of each returned service that is open to us ([src/planner.ts:122](src/planner.ts#L122)).
3. It reads the full description of each route we may call with `produck.getRoute` ([src/planner.ts:81](src/planner.ts#L81)).

A route is chosen by its description, never by the name of its service ([src/planner.ts:148](src/planner.ts#L148)): we may
call it, it only reads, it takes what we can say ([src/needs.ts:36](src/needs.ts#L36)), and its answer has the fields
we look for. Lists are read by their shape, a name and a link ([src/items.ts:43](src/items.ts#L43)), so a service that
is nowhere in our code can be used. `tests/discovery.test.ts` shows it: another search answer gives another
call, with no change in the code.

For a website, a service that belongs to it by its address comes first. Otherwise the router's ranking decides
([src/planner.ts:192](src/planner.ts#L192)). Routes written in the code are tried last, when the found ones fail, and are
shown as such ([src/planner.ts:234](src/planner.ts#L234)). The searches run when the server starts
([src/checker.ts:182](src/checker.ts#L182)) and are kept for 10 minutes.

**What the router allows today** (recorded in `tests/fixtures/plans.json`): for github.com and wikipedia.org the
search returns the site's own service, and it answers us. For replicate.com it does too, but that service
refuses us with a 401. The page says for each website, in one sentence, what the search offered and what was
taken ([src/place-said.ts:19](src/place-said.ts#L19)). For shops, package registries, app stores, launch sites, music and video nothing of the
site itself is open to us, so these places get a web search limited to the site. For the encyclopedia the search
ranks Wikipedia's own service first and also returns two others. When Wikipedia's service fails or asks for a
pause, a web search limited to wikipedia.org gives the entry with the start of its text. If that finds nothing, the
third loads the entry's ordinary page, because a search cannot prove that there is no entry. A page found on a
website is read again by Firecrawl; if that fails, Exa is asked for a fresh copy of exactly that address. When Exa has
none, the page says that we do not know whether the link works. Domains, registered firms, companies and repository
details have one usable service each: there the search confirms the route and finds no other.

### Execute: which answer starts which next call

Six checks and the chosen websites start at the same time ([src/checker.ts:115](src/checker.ts#L115)):
domains, registered firms, encyclopedia, companies, code projects, web mentions. Then:

| This answer | starts this call |
| --- | --- |
| .com cannot be registered | prices for four variants, such as get- and -hq ([src/checker.ts:119](src/checker.ts#L119)) |
| the encyclopedia has an entry | the page that lists all meanings of the word ([src/checker.ts:131](src/checker.ts#L131)) |
| the encyclopedia's entry of that name is about something else, and there is no such list | entries titled with the name and its kind, "Name (software)", "(company)", "(app)", until one is found ([src/checker.ts:257](src/checker.ts#L257)) |
| a code project has exactly the name | its stars, last change and archived state ([src/checker.ts:147](src/checker.ts#L147)) |
| a page for exactly the name on a chosen website | that page is read again, to see that the link works ([src/checker.ts:220](src/checker.ts#L220)) |

Only a page that passes the last step may move the verdict ([src/place-rule.ts:16](src/place-rule.ts#L16)).

### Errors, sign-in and retries

- **Sign-in.** The key stays on the server and is sent only to the router ([src/mcp.ts:89](src/mcp.ts#L89)).
  401, 402 and 403 mean "refused access" and are never tried again ([src/reliability.ts:94](src/reliability.ts#L94)).
  GitHub's 403 "rate limit exceeded" is named as a rate limit ([src/router.ts:113](src/router.ts#L113)).
- **Two layers.** The router can fail ([src/router.ts:46](src/router.ts#L46)), and so can the service behind
  it, inside a good router answer ([src/router.ts:111](src/router.ts#L111)). Both are read.
- **One retry**, only for 429, 5xx, a timeout or a broken connection
  ([src/reliability.ts:64](src/reliability.ts#L64), [src/reliability.ts:111](src/reliability.ts#L111)). Retry-After is
  respected; if it asks for more than 3 seconds we stop ([src/reliability.ts:161](src/reliability.ts#L161)).
- **Next service.** When a service still fails, the next one the search returned is used
  ([src/checker.ts:349](src/checker.ts#L349)). Web, code and website searches have two or three, the
  encyclopedia has three, its list of meanings and the second reading of a page have two, and the other needs have one.
- **A pause when we are asked for one.** After a 429 a service is left alone for as long as it says, or for one
  minute, and the names that follow go to the next service at once ([src/checker.ts:403](src/checker.ts#L403)). The page
  says so. Calls to the encyclopedia start a quarter of a second apart, and no question is sent twice in one check.
- **Paid calls.** Each try is counted before it is sent, a second try too ([src/router.ts:80](src/router.ts#L80)).
  Routes labelled `instant`, and all of a service we know to cost money, count as paid. We found nothing from
  Produck on what a `ready` route costs, so we count `public` and `ready` routes as unpaid by assumption.
- **No credits left at the router.** An answer with `out_of_credits` is not tried again, and every paid service rests
  ([src/reliability.ts:79](src/reliability.ts#L79)). We never met one, so its test answers are written by hand.
- **Nothing hidden.** A failed check is named with its reason and never reads as "nothing found".

### One saved real run

[runs/saved-run.json](runs/saved-run.json) is the full record, and `/saved-run` shows it without any call. Name:
Marrow, with github.com, wikipedia.org and replicate.com, on 2026-12-30 at 17:56 UTC.
Verdict: Crowded. All 6 checks answered. Cost: 4 paid calls. Nothing in it was made to fail.
A question that two parts share, such as the code search, was sent once.

| Part | Route | Answer | Paid |
| --- | --- | --- | --- |
| encyclopedia | `wikipedia:get:/page/summary/{title}` | 200 | 0 |
| domains | `vercel:post:/v1/registrar/domains/search` | 200 | 0 |
| variants | `vercel:post:/v1/registrar/domains/search` | 200 | 0 |
| legal | `gleif:get:/lei-records` | 200 | 0 |
| code | `github:get:/search/repositories` | 200 | 0 |
| meanings | `wikipedia:get:/page/html/{title}` | 200 | 0 |
| companies | `companyenrich:get:/v2/companies/autocomplete` | 200 | 1 |
| web | `tavily:post:/search` | 200 | 1 |
| github.com | `github:get:/search/repositories` | 200 | 0 |
| github.com, page read again | `firecrawl:post:/scrape` | 200 | 1 |
| wikipedia.org | `wikipedia:get:/page/summary/{title}` | 200 | 0 |
| replicate.com | `replicate:get:/search` | 401, by itself | 0 |
| replicate.com | `tavily:post:/search` | 200, in place of Replicate's own service | 1 |

**Different places, different services:** github.com and wikipedia.org answered through their own service,
because the router's search returned one. Replicate's own service refused our sign-in, so the next service
answered. In the file, one other person's account name is replaced by "(account left out)".

**Other failures.** One more switch that we did not cause was seen once, on 30 December 2026, checking
Figma: Tavily did not answer in time, twice, and Exa answered. That run was not saved.
[runs/caused-failure.json](runs/caused-failure.json), at `/caused-failure`, is a run where **we made Tavily fail
on purpose** (`FAIL=tavily:500`), and it is labelled so.

**A saved comparison** of three names, [runs/saved-comparison.json](runs/saved-comparison.json), is what the
first screen shows before a visitor checks a name. It is labelled "Saved comparison, not live" with its date.

## Run it

Needs Node 22.18 or newer. New checks need a Produck API key.

```
npm ci
PRODUCK_API_KEY=... npm start
```

Open http://localhost:3000. All settings are explained in `.env.example`.

- **Places that matter to you:** up to 5 websites, on the page or as `&places=etsy.com,pypi.org`.
  Most of them are looked up in a web search index, not in the site's own list, so "no page found" does
  not mean that nobody uses the name there. `PLACES_COUNT=off` keeps them out of the verdict.
- **Shortlist:** 2 to 5 names separated by commas, compared side by side. The page says how many
  paid calls that may use before it starts. For agents: `/api/shortlist?names=Linear,Zuvaqen`, and
  `/api/shortlist/cost?names=…` for the cost alone.
- **Line by line:** with `Accept: application/x-ndjson` each result is sent as soon as it lands.

## Limits

- **Per visitor:** 30 paid calls in a UTC day (`VISITOR_CREDITS`), second tries included. A check makes 2, and
  up to 2 more for each website. At the limit the answer is a 429 with Retry-After. The address is never
  kept, only a keyed hash that is forgotten at midnight.
- **Per day and for the event:** 60 and 300 paid calls (`DAILY_CREDITS`, `EVENT_CREDITS`), each counted before
  it is made ([src/router.ts:80](src/router.ts#L80)). At the stop the free checks still run, and the page says
  which ones rest and why.
- **At any of these stops** the page links the saved comparison and the saved full run, each with its date and "not
  live", and says when live checks start again, in the visitor's own time. When the router's credits are used up,
  or the limit for the event, nobody knows when, and the page says that.
- **Saved answers:** good answers are kept for 24 hours, cost nothing and always pass. Each shows the time it was made.
- Pages of other websites may not call the API. Programs and agents may.

## Host it

`render.yaml` holds the settings for a free Node service and a free Key Value store on Render. Nothing
deploys by itself, and we have not deployed it.

1. Create a Blueprint from this repository. When asked, type in `PRODUCK_API_KEY`, and as `FIRST_DAY` the UTC
   date of that day: a new store is empty, which otherwise looks like a lost count and allows 3 paid calls.
2. Open `/healthz`; it answers `{"ok":true}` without asking any service.
3. Check the visitor's address. `ADDRESS_HEADER` is `cf-connecting-ip`, which Cloudflare sets in
   front of Render. Render does not document it and **we have not tried it there**. Do one new check
   from a computer and one from a phone on mobile data with `VISITOR_CREDITS=3`: both must pass. If
   the second is refused, the header is missing and all visitors share one limit.

**The first visit after a rest is slow.** A free service sleeps after 15 minutes without visitors.
Render says waking takes about one minute and shows its own loading page meanwhile. A check in the
first seconds after that also waits for the route searches.

**A restart loses the disk**, and with it the saved answers. They only make a check slower and cost calls
again. The counts are kept outside, in the store at `COUNT_STORE_URL`, so ten restarts in a day stay inside the
daily limit. The router does not tell the real balance (we looked for a route, a tool and a header). So when
the store is empty or does not answer, only `START_CREDITS` paid calls are made, 3 at most, and the page says
why. If the store never answers, each start gives those 3 again. If the store itself is restarted, the total for
the event starts again too. We tested this with the real client against a small stand-in, not against a real
store.

If the log says that `.cache/credits.json` cannot be read, no paid call is made. Look at the file, then
delete it.

## Test it

`npm run check` runs the type checks and the tests. They use recorded answers, so they need no key
and cost no credits. To see a failure: `FAIL=gleif:500 npm start`. Services: vercel, gleif,
wikipedia, companyenrich, exa, tavily, firecrawl, github, and `search` for the router's own search.
Ways to fail: 500, slow, 429, empty, closed. It is off when `NODE_ENV=production`.

## Read more

`PLAN.md` has the design and the verdict rules, `CHECKS.md` what is tested, and `NOTES.md` the live
calls made and what the router taught us.

MIT licence, see `LICENSE`. Other people's work and its licences: `THIRD-PARTY.md`.
