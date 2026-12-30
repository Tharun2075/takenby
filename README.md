# TakenBy

For people about to name a product, app or shop: compare up to 5 names and see who already holds
each one, with the evidence. Say in your own words what you are naming, and TakenBy looks for websites about it
while it runs, shows which ones it found, and searches them for the name. When it finds none, it says so.

**Live:** _to be filled_ · **Video:** _to be filled_ · **Produck proof:** _to be filled_, and
[one saved real run](runs/saved-run.json) in this repository

"Give your agents the best services for any task": for places, web mentions and code projects, the
Produck router's search chooses the service, and the next one takes over when the first fails. The
encyclopedia and the second reading of a found page have a second way too. The other questions have one
usable service each, listed below. A search answer is kept for 10 minutes.

![The first screen: a saved result with its date, what it found about the name Everdell on a website nobody had named, and the form beside it](docs/screenshot.png)

**The same name as two kinds of thing:** [Everdell as "board game"](runs/one-kind.json) led to three board game
sites and "Avoid"; [as "python package"](runs/other-kind.json) it led to three package sites and "Look closer". Both
are saved runs, at `/saved-one-kind` and `/saved-other-kind`.

**No Produck key?** `npm ci`, then `npm start`: the page opens with this saved comparison and four saved runs,
all labelled with their date and "not live". It checks no new name until you add a key: `PRODUCK_API_KEY=your-key npm start`.

Three numbers from the saved test output, [docs/test-output.txt](docs/test-output.txt):

- **521** automatic tests, and none fails
- **1 of 1** failed searches in the saved run was answered by another service (a refusal that we did
  not cause)
- **4** paid calls for that whole check, three chosen websites included

An agent can call TakenBy too. Copy this, with the live address in place of localhost:

```
curl "http://localhost:3000/api/check?name=Everdell&kind=board%20game"
```

The answer is JSON: `verdict.advice` ("Take it", "Look closer" or "Avoid"), `verdict.reason`, the one reason for it,
`verdict.reasons`, all of them with a source for each, `sites` (how the websites were
found), `places` (the name on each of them), and `ran`, the record of every search and call.

**Not checked:** trademark registers and similar names. The page says so beside each verdict
and links the official searches of India, the United States and the European Union. Other
tools show who holds a name too.

## How we used Produck

The server speaks to `https://agentic.tryproduck.com/mcp` with the official MCP SDK and uses
both tools, `search` and `execute`. Everything below is in the code at the line named, and a test
(`tests/readme.test.ts`) fails when a line moves.

### Search: which service, which route

There are eleven needs, each written as a goal in words and never with the name of a service
([src/needs.ts:132](src/needs.ts#L132)). A website gets a goal made of its own address, "… : search by name", which
brings up a service of the site itself if there is one ([src/needs.ts:126](src/needs.ts#L126)). A second goal, a web
search limited to chosen websites, is shared by all websites ([src/needs.ts:123](src/needs.ts#L123)). For each goal
one `search` call does three things:

1. It asks `produck.search` for services, with the goal in two wordings ([src/planner.ts:77](src/planner.ts#L77)).
2. It asks for the routes of each returned service that is open to us ([src/planner.ts:125](src/planner.ts#L125)).
3. It reads the full description of each route we may call with `produck.getRoute` ([src/planner.ts:84](src/planner.ts#L84)).

A route is chosen by its description, never by the name of its service ([src/planner.ts:151](src/planner.ts#L151)): we may
call it, it only reads, it takes what we can say ([src/needs.ts:37](src/needs.ts#L37)), and its answer has the fields
we look for. Lists are read by their shape, a name and a link ([src/items.ts:43](src/items.ts#L43)), so a service that
is nowhere in our code can be used. `tests/discovery.test.ts` shows it: another search answer gives another
call, with no change in the code.

For a website, a service that belongs to it by its address comes first. Otherwise the router's ranking decides
([src/planner.ts:195](src/planner.ts#L195)). Routes written in the code are tried last, when the found ones fail, and are
shown as such ([src/planner.ts:264](src/planner.ts#L264)). The searches run when the server starts
([src/checker.ts:343](src/checker.ts#L343)) and are kept for 10 minutes.

**What the router allows today** (recorded in `tests/fixtures/plans.json`): for github.com and wikipedia.org the
search returns the site's own service, and it answers us. For replicate.com it does too, but that service
refuses us with a 401. The page says for each website, in one sentence, what the search offered and what was
taken ([src/place-said.ts:19](src/place-said.ts#L19)). For shops, package registries, app stores, launch sites, music and video nothing of the
site itself is open to us, so these places get a web search limited to the site. For the encyclopedia the search
ranks Wikipedia's own service first and also returns two others. When Wikipedia's service fails or asks for a
pause, a web search limited to wikipedia.org gives the entry with the start of its text. If that finds nothing, the
third loads the entry's ordinary page, because a search cannot prove that there is no entry. A page found on a
website is read again by Firecrawl; if that fails, Exa is asked for a fresh copy of exactly that address. When Exa has
none, the page says that we do not know whether the link works. Domains, the company register, companies and repository
details have one usable service each: there the search confirms the route and finds no other.

### Your words decide where we look

There is no list of kinds or websites in the code; a test (`tests/naming.test.ts`, I3) looks for one. That does not
mean that it works for everything one can name: it finds websites when a web search shows the same ones again and
again, and it may find none, or miss the one you would have chosen. When you say
what you are naming, this happens ([src/checker.ts:253](src/checker.ts#L253)):

1. The router's search finds a web search for the goal "find websites that list things of one kind".
2. That service is asked three times, side by side: "board game called feather", "… willow", "… harbour". The words
   come from a pool of ordinary words ([src/sites.ts:10](src/sites.ts#L10)), never from your name.
3. A website that comes up for at least two of the three words probably lists such things
   ([src/sites.ts:43](src/sites.ts#L43)). At most three are kept, two in a comparison. The encyclopedia, the code host
   and the services' own websites are left out, because other checks read them.
4. Each website goes back to the router's search for a service of its own, and your name is searched there.

A page there counts as a clear holder only when its title is exactly the name and its link works
([src/kind.ts:168](src/kind.ts#L168)). The websites found for a kind are kept for a day. Websites that you type yourself
win over found ones.

**What we saw live.** The websites are only as good as the web search's answers. In the board game run a fourth
website, boardgamegeek.com, came up for two words and was not searched, as only three are. "python package" was first
tried with the goal of the web check, which chose Tavily: that led to github.io and a blog host, and to no package
index. We then gave this step a goal of its own, for which the router ranks Exa first, and pypi.org came up for all
three words. So the two saved runs found their websites through two different services. We did not try a kind that
hardly has any directories live; tests with invented answers cover it, and the page then says that no site was added.

### Execute: which answer starts which next call

Six checks and the websites start at the same time ([src/checker.ts:179](src/checker.ts#L179)):
domains, company register, encyclopedia, companies, code projects, web mentions. Then:

| This answer | starts this call |
| --- | --- |
| a website comes up for two of the three example words | the router's search for a service of that website, then your name there ([src/checker.ts:298](src/checker.ts#L298)) |
| .com cannot be registered | prices for four variants, such as get- and -hq ([src/checker.ts:183](src/checker.ts#L183)) |
| the encyclopedia has an entry | the page that lists all meanings of the word ([src/checker.ts:203](src/checker.ts#L203)) |
| the encyclopedia's entry of that name is about something else, and there is no such list | entries titled with the name and its kind, "Name (software)", "(company)", "(app)", until one is found ([src/checker.ts:447](src/checker.ts#L447)) |
| the encyclopedia answered, and you said what you are naming | the page titled with the name and your own words, "Name (your words)"; it counts only if its own text says that it is one ([src/checker.ts:461](src/checker.ts#L461)) |
| a code project has exactly the name | its stars, last change and archived state ([src/checker.ts:217](src/checker.ts#L217)) |
| a page for exactly the name on a chosen website | that page is read again, to see that the link works ([src/checker.ts:387](src/checker.ts#L387)) |

Only a page that passes the last step may move the verdict ([src/place-rule.ts:16](src/place-rule.ts#L16)).

### Errors, sign-in and retries

**A real refusal, in the saved run.** For replicate.com the router's search returned Replicate's own search, labelled
open. It answered 401. Nobody caused that. The app did not knock again, asked the next service the search had
returned, and that one answered. [runs/saved-run.json](runs/saved-run.json) holds both calls, and `/saved-run` shows
them. A failure that **we caused ourselves** is in a second run, labelled so; see below. The rules behind both:

- **Sign-in.** The key stays on the server and is sent only to the router ([src/mcp.ts:89](src/mcp.ts#L89)).
  401, 402 and 403 mean "refused access" and are never tried again ([src/reliability.ts:96](src/reliability.ts#L96)).
  GitHub's 403 "rate limit exceeded" is named as a rate limit ([src/router.ts:130](src/router.ts#L130)).
- **Two layers.** The router can fail ([src/router.ts:55](src/router.ts#L55)), and so can the service behind
  it, inside a good router answer ([src/router.ts:128](src/router.ts#L128)). Both are read.
- **One retry**, only for 429, 5xx, a timeout or a broken connection
  ([src/reliability.ts:66](src/reliability.ts#L66), [src/reliability.ts:123](src/reliability.ts#L123)). Retry-After is
  respected; if it asks for more than 3 seconds we stop ([src/reliability.ts:185](src/reliability.ts#L185)).
- **Next service.** When a service still fails, the next one the search returned is used
  ([src/checker.ts:603](src/checker.ts#L603)). Web, code and website searches have two or three, the
  encyclopedia has three, its list of meanings and the second reading of a page have two, and the other needs have one.
- **A new question.** When a check still has no answer, the app asks the router's search for the missing fact in new
  words, and puts a new question to a service that has not just failed
  ([src/checker.ts:490](src/checker.ts#L490)). Today that is a web search. What it finds narrows the gap and never
  closes it: the check still counts as missing, and the advice names it.
- **A time limit for the whole check:** 18.5 seconds. What has no answer by then is named as not checked.
- **A pause when we are asked for one.** After a 429 a service is left alone for as long as it says, or for one
  minute, and the names that follow go to the next service at once ([src/checker.ts:691](src/checker.ts#L691)). The page
  says so. Calls to the encyclopedia start a quarter of a second apart, and no question is sent twice in one check,
  unless its answer arrived cut short.
- **An answer cut short.** The encyclopedia is asked once more. If the page of meanings is cut again, only the part that
  arrived is used, and the page says which list is incomplete.
- **No winner while something is missing.** A comparison puts no name first while a check has no full answer, also when
  it is missing for every name.
- **Paid calls.** Each try is counted before it is sent, a second try too ([src/router.ts:89](src/router.ts#L89)).
  Routes labelled `instant`, and all of a service we know to cost money, count as paid. We found nothing from
  Produck on what a `ready` route costs, so we count `public` and `ready` routes as unpaid by assumption.
- **No credits left at the router.** An answer with `out_of_credits` is not tried again, and every paid service rests
  ([src/reliability.ts:81](src/reliability.ts#L81)). We never met one, so its test answers are written by hand.
- **Nothing hidden.** A failed check is named with its reason and never reads as "nothing found".

### One saved real run

[runs/saved-run.json](runs/saved-run.json) is the full record, and `/saved-run` shows it without any call. Name:
Marrow, with github.com, wikipedia.org and replicate.com, on 2026-12-30 at 17:56 UTC.
Verdict: Look closer. github.com, which you added, has a page for exactly this name, "marrow". All 6 checks answered. Cost: 4 paid calls. Nothing in it was made to fail.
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

**One name as two kinds.** [runs/one-kind.json](runs/one-kind.json) made 11 paid calls and took 34 seconds, before
we made this step faster; 12 of them were one timeout of Firecrawl, which answered on the second try. We did not cause
it. One page title, "Everdell (2018) Board Game", was read again by a rule corrected after that run.
[runs/other-kind.json](runs/other-kind.json) made 6 paid calls and took 11 seconds; its six checks came from the
answers of the first run, so only the websites were looked for and searched live.
A result opened from these records is judged by today's rules. So the board game run now begins with the encyclopedia,
whose entry says that Everdell is a board game, and the page on the website it found comes second.

**Two later checks, not saved as runs,** each with a new name and a kind never asked before, took 12.2 and 10.4 seconds
and made 7 and 8 paid calls ([NOTES.md](NOTES.md), ninth session).

**A saved comparison** of three names, [runs/saved-comparison.json](runs/saved-comparison.json), stands on the
first screen under the finding of the board game run, before a visitor checks a name. It is labelled "Saved comparison, not live" with its date.

## Run it

Needs Node 22.18 or newer. New checks need a Produck API key.

```
npm ci
npm run open-count -- --used 0
PRODUCK_API_KEY=... npm start
```

The second line opens the count of paid calls, once. Without it only the free checks run.
Open http://localhost:3000. All settings are explained in `.env.example`.

- **What you are naming:** a few plain words, on the page or as `&kind=garden%20lamp`. See above.
- **Or choose the websites yourself:** up to 5, on the page or as `&places=etsy.com,pypi.org`.
  Most of them are looked up in a web search index, not in the site's own list, so "no page found" does
  not mean that nobody uses the name there. `PLACES_COUNT=off` keeps them out of the verdict.
- **Shortlist:** 2 to 5 names separated by commas, compared side by side. The page says how many
  paid calls that may use before it starts. For agents: `/api/shortlist?names=Linear,Zuvaqen`, and
  `/api/shortlist/cost?names=…` for the cost alone.
- **Line by line:** with `Accept: application/x-ndjson` each result is sent as soon as it lands.

## Limits

- **Per visitor:** 30 paid calls in a UTC day (`VISITOR_CREDITS`), second tries included. A plain name makes 2, finding
  the websites for a new kind 3, and each website 1, or 2 when its page is opened. At the limit the free checks
  still run. The address is never kept, only a keyed hash that is forgotten at midnight.
- **Per day and for the event:** 60 and 300 paid calls (`DAILY_CREDITS`, `EVENT_CREDITS`), each counted before
  it is made ([src/router.ts:89](src/router.ts#L89)). At the stop the free checks still run, and the page says
  which ones rest and why.
- **A part is kept for plain names:** comparisons and website searches stop 20 calls before the end of the day and 10
  before the end of a visitor's share (`PLAIN_CREDITS`, `VISITOR_PLAIN_CREDITS`). A plain name may use all of it.
- **A comparison that does not fit** runs its free checks for every name alike, and says what is missing.
- **At the same moment:** 5 paid calls for the whole app (`PAID_AT_ONCE`). More wait their turn within the time of
  their check. One that gets no turn is named as not checked, and does not count.
- **After failures:** paid calls rest when 25 credits for each one that failed in the last 24 hours, is on its way or
  comes next would be more than 200 (`HELD_BALANCE`). We were told on 30 December 2026, about another team's account,
  that a paid call holds 25 credits until it is settled and a failed one for a day. We have not seen this ourselves,
  so this is only a precaution ([src/gate.ts:89](src/gate.ts#L89)).
- **What did not run is said first:** the result names those checks and the reason above everything else, and no
  name reads as free or without a match because of them.
- **Cost:** the limits count calls, not credits. We measured 0.5 credit per paid call on 30 December 2026. That is no
  published price.
- **New names:** the free services are shared by all, so one visitor may have 100 new names checked a day
  (`VISITOR_CHECKS`). After that the answer is a 429 with Retry-After; saved names still open.
- **At any of these stops** the page links the saved comparison and the saved full run, each with its date and "not
  live", and says when live checks start again, in the visitor's own time. When the router's credits are used up,
  or the limit for the event, or the store of counts is empty or away, nobody knows when, and the page says that.
- **Saved answers:** good answers are kept for 24 hours, cost nothing and always pass. Each shows the time it was made.
- Pages of other websites may not call the API. Programs and agents may.

## Host it

`render.yaml` holds the settings for a free Node service and a free Key Value store on Render. Nothing
deploys by itself, and we have not deployed it.

1. Create a Blueprint from this repository. When asked, type in `PRODUCK_API_KEY`.
2. Open the count of paid calls. A new store is empty, and an empty store is closed: the app cannot tell a new one
   from one that lost its count. In the store's settings let your own address in, copy its external URL, and run on
   your computer `npm run open-count -- --used 0 --store`, with the number of paid calls made so far in place of 0.
   Paste the URL when it asks: it holds a password, so it is not shown and does not stay in the shell's history. If you
   know how many of the calls were made today, add `--today` and that number; otherwise all count for today. Then take
   your address out again. It refuses when a count is open, unless the number is higher.
   **Render may restart a free store at any time, and then everything in it is lost.** Paid calls then rest until a
   person does this step again.
3. Open `/healthz`; it answers `{"ok":true,"paidLookups":"open"}`. It asks only the store of counts, for one second at
   most. While paid lookups rest, or the store is slow, it stays a 200, and the field says `resting:` and why. When it
   says that the store refuses to count, waiting does not help: the server's log has the store's own word for it.
4. Check the visitor's address. `ADDRESS_HEADER` is `cf-connecting-ip`, which Cloudflare sets in
   front of Render. Render does not document it and **we have not tried it there**. Do one new check
   from a computer and one from a phone on mobile data with `VISITOR_CREDITS=2`: both must be complete. If
   checks rest in the second, the header is missing and all visitors share one limit.

**The first visit after a rest is slow.** A free service sleeps after 15 minutes without visitors.
Render says waking takes about one minute and shows its own loading page meanwhile. A check in the
first seconds after that also waits for the route searches.

**A restart loses the disk**, and with it the saved answers. They only make a check slower and cost calls
again. The counts are kept outside, in the store at `COUNT_STORE_URL`, so ten restarts in a day stay inside the
daily limit. The router does not tell the real balance (we looked for a route, a tool and a header). So when
the store is empty or does not answer, no paid call is made, not one, and the page says why. The free checks and
the saved runs go on. We tested this with the real client against a small stand-in, and the counting against a real
Valkey store on our own computer, not on Render.

On your own computer the count is the file `.cache/credits.json`, for one server at a time. When it is lost or cannot be
read, no paid call is made. Look at it, move it away, and open the count again with the number already made. When a
program stopped while it was writing, `.cache/credits.json.lock` stays behind and no paid call is made either: the page
names that file. Delete it if no other TakenBy is running; the count itself is whole. When the process that made the
file still runs, the page says that instead, with the number of the process. We never delete the file ourselves. With `NODE_ENV=production` a file
is not used at all.

## Test it

`npm run check` runs the type checks and the tests. They use recorded answers, so they need no key
and cost no credits. To see a failure: `FAIL=gleif:500 npm start`. Services: vercel, gleif,
wikipedia, companyenrich, exa, tavily, firecrawl, github, and `search` for the router's own search.
Ways to fail: 500, slow, 429, empty, closed. It is off when `NODE_ENV=production`.

## Read more

`PLAN.md` has the design and the verdict rules, `CHECKS.md` what is tested, and `NOTES.md` the live
calls made and what the router taught us.

MIT licence, see `LICENSE`. Other people's work and its licences: `THIRD-PARTY.md`.
