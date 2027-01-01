# Notes

## Live calls

Limit for the first session: 40 calls to services. Router `search` calls reach
no service and are counted separately.

| # | What | Service calls | Paid (`instant`) | Router searches |
| --- | --- | --- | --- | --- |
| 1 | Finding services and routes by hand | 0 | 0 | 3 |
| 2 | Shape of an answer: wikipedia x2, vercel, gleif | 4 | 0 | 0 |
| 3 | Our own client against the live router: outer error shapes, one search | 0 | 0 | 1 |
| 4 | Recording the planner's searches, twice, and trying other wordings | 0 | 0 | 15 |
| 5 | Recording all six checks for "Linear" and "Zuvaqen" | 12 | 6 | 0 |
| 6 | Recording variants, GitHub details (403) and tavily | 3 | 1 | 0 |
| 7 | Real server, first full check, "Namesake" | 8 | 3 | 7 |
| 8 | Finding out why the domains search sometimes failed, and proving the fix | 0 | 0 | 98 |
| 9 | Real server in a real browser at 375 px, "Tavrona", then again from saved answers | 7 | 3 | 7 |
| 10 | Recording places: Raycast, Zuvaqen, and Duolingo on five places at once | 3 | 3 | 8 |
| 11 | P8: "Tavrona" with three places, 375 px, light and dark; the six checks came from saved answers | 3 | 3 | 8 |
| | **Total** | **40** | **19** | **147** |

The 40 calls are used up. At our assumed price of 1 credit per paid call that is 19
credits; the real price is not published, so compare it with the Produck account.

### Second session

Limit: 25 paid calls. Free calls are listed too.

| # | What | Free calls | Paid (`instant`) | Router searches |
| --- | --- | --- | --- | --- |
| 1 | Trying the Wikipedia HTML route by hand | 2 | 0 | 2 |
| 2 | 33 Wikipedia titles to write the rule on and to test it on unseen names | 35 | 0 | 0 |
| 3 | Recording four of those pages and all searches for the tests | 4 | 0 | 9 |
| 4 | Real server in a real browser, "Hudson" | 6 | 3 | 9 |
| 5 | Real shortlist in a real browser at 375 px: Hudson (saved), Kik, Firebird, Veltromi; the page said 9 paid calls, and 9 were used | about 14 | 9 | 9 |
| 6 | Real server again, "Kik" from saved answers after a fix | 0 | 0 | 9 |
| | **Total** | **about 61** | **12 of 25** | **38** |

### Third session

Limit: 25 paid calls. All on 2026-12-30.

| # | What | Paid (`instant`) |
| --- | --- | --- |
| 1 | Reading two pages again by hand: a real product page and a dead link | 2 |
| 2 | A first saved run, "Tidepool" with two places | 5 |
| 3 | Real server, "Spotify" | 3 |
| 4 | Real server, "Quorvanta", an invented word | 3 |
| 5 | The example button in a real browser at 375 px: "Marrow" with two places | 6 |
| 6 | The saved run again, under the final rules. This one is kept | 5 |
| | **Total** | **24 of 25** |

Free calls and router searches were not counted one by one in this session. Paid calls over the
three sessions: 55.

### Fourth session

Limit: 25 paid calls. All on 2026-12-30.

| # | What | Paid (`instant`) |
| --- | --- | --- |
| 1 | Recording plans, project searches and 60 encyclopedia answers | 0 |
| 2 | The saved comparison: Tidepool, Marrow, Veltromi | 6 |
| 3 | The saved run: Marrow with four places, nothing made to fail | 5 |
| 4 | Real server in a real browser at 375 px: Figma | 2 |
| 5 | The saved comparison again: Figma, Marrow, Veltromi. This one is kept | 6 |
| 6 | Real server, the live example: Marrow on github.com and producthunt.com | 4 |
| 7 | Real server, "Framer", a name the encyclopedia rule gets wrong | 2 |
| | **Total** | **25 of 25** |

Paid calls over the four sessions: 80. The local count for 2026-12-30 says 68, because some early
recordings ran outside it.

Framer came out as Crowded: the company, framer.com and an old code project are named, but nothing says
that it is a well known product. It also showed a customer's page on framer.app as "the website that has
this name", which is fixed.

Figma: "Avoid, still checking" after 0.8 s, finished after 2.4 s, with the routes already searched.

## What kind of thing a page is about: 60 names

40 product names and 20 ordinary words or places were written down and committed (`6ccb8b1`) before any
answer was seen. The answers are in `tests/fixtures/kinds.json`; `scripts/measure-kinds.ts` counts them.

| Rules | Products right | Ordinary words right | Wrong |
| --- | --- | --- | --- |
| before (`e55ea0c`) | 35 of 40 | 20 of 20 | Framer, Procreate, Inkscape, OneNote, Fitbit |
| first version of the new rule | 36 of 40 | 17 of 17 seen then | Framer, Procreate, Inkscape, OneNote |
| now | 38 of 40 | 20 of 20 | Framer, Procreate |

The last step was made after looking at the wrong ones, as three general rules: "released under" a licence is a
sign of something made, "brand of …" is a holder, and a name that leads to "Maker Name" is that product's
name. So 38 of 40 is no proof for other names; 36 of 40 is the fairer number.

The table counts the plain entry alone, where Framer and Procreate stay wrong: those pages are about the craft and
about reproduction. Since the seventh session the entry "Procreate (software)" is looked up as well and names the
product. Framer has no entry of that kind; five product and company directories show it instead.

The same name can get another verdict when another web search answers: Tidepool was Avoid when Exa found
the firm's own software page, and Crowded when Tavily answered and did not return that page.

## The verdict: names tried before and after

Judged on the same saved answers, with the rules before this session and the present ones.

| Name | Kind | Before | After |
| --- | --- | --- | --- |
| Spotify | famous | Avoid | Avoid |
| Tidepool | a word, used by a software firm | Avoid | Avoid |
| Marrow | a word, used by a few small projects | Avoid | Crowded |
| Quorvanta | invented | Crowded | Crowded |
| Hudson | saved earlier | Avoid | Avoid |
| Kik | saved earlier | Avoid | Avoid |
| Firebird | saved earlier | Avoid | Avoid |
| Namesake | saved earlier | Avoid | Crowded |
| Tavrona | saved earlier | Crowded | Crowded |
| Veltromi | saved earlier, invented | Clear | No exact match found |

The first four are the live ones. "Quorvanta" was meant to be unused, but an app, a firm and a
code project have it. The rules were changed while looking at these names, so they are no proof
for others. Two general faults showed: the first version called Spotify only Crowded, because
"audio streaming service" was not read as a product; and it called Marrow Avoid, because a code
account with the same name was taken as proof about the firm's trade. Now only a page on the
firm's own domain counts.

## Router: found in the third session

- No route, tool or header tells the balance of credits, so our own count is all we have.
- For web, code and place searches the router ranks Tavily above Exa. It also returns services we
  have no reader for, such as Perplexity. The page names them as passed over.
- `repo.routeWords` in `src/needs.ts` keeps the shape "GET /repos/{owner}/{repo}". No plain phrase
  found that route among GitHub's hundreds. It names no service.
- GitHub details came back live for the first time, in the checks of this session.
- What `ready` costs is not said anywhere we looked on 30 December 2026: the text of the two router
  tools, which gives it only as an access status, and the front, product and pricing pages of
  agentic.tryproduck.com. We count it as unpaid by assumption. No recorded route carries that label.

### Fifth session

No paid calls. Ten points of an outside reader, each with a failing test first, on recorded and stand-in
answers only. The changed search script (it now sends a route's host as written, and we read it) has
not run against the live router.

### Sixth session, first part

Limit: 10 paid calls. All on 2026-12-30. Wikipedia's failure was caused with the failure switch in each run.

| # | What | Paid (`instant`) |
| --- | --- | --- |
| 1 | Trello and Obsidian with `FAIL=wikipedia:429`. The ordinary page was loaded instead. Trello: Avoid. Obsidian: the entry came, its list of meanings did not | 7 |
| 2 | That list page alone: Wikipedia answers the loading service 403 "Wikimedia Error" | 1 |
| 3 | A search of en.wikipedia.org for Obsidian with the start of each page (`tests/fixtures/entry-search.json`) | 1 |
| 4 | Notion with `FAIL=wikipedia:429`, now with that search. Avoid, naming the software. To spend one call only, the company and web checks were made to fail too | 1 |

- The loading service seems to get only pages of which it holds a copy, so it comes last, and only for the entry.
  We do not ask it to get round the refusal.
- Five names in one comparison, free calls only, Wikipedia's calls 250 ms apart: 5.0 s, and no 429. That is one
  try, and other users of the router share the limit.
- For 60 names the ordinary page, fetched by us directly for this measurement, and Wikipedia's own service gave
  the same facts 60 times. The search was not measured this way: it costs.
- GitHub's search reads `_` as a space and also searches descriptions. With `"better_errors" in:name` it returned
  56 projects in place of 685, the exact name first.
- Plain words too, since 31 December 2026: one free call through the router, `Obsidian in:name` with `per_page` 10, came back
  with 200 in 1.8 s, 73,754 projects in all. Of the first ten, eight are named exactly "obsidian", the best known with 1759
  stars. The bare word had given none of them. The answer, without the names of persons, is in `tests/fixtures/code.json`.
- The company service takes no number. The recorded lists for common words end at exactly ten, so a full list of ten may go on.

### Sixth session, second part

Limit: 12 paid calls. All on 2026-12-30, with the final words and rules.

| # | What | Paid (`instant`) |
| --- | --- | --- |
| 1 | `runs/saved-comparison.json`: Spotify, Marrow, Veltromi, 7.7 s | 6 |
| 2 | `runs/saved-run.json`: Marrow with github.com, wikipedia.org, replicate.com. Replicate's 401 came by itself | 4 |
| 3 | `runs/caused-failure.json`: Tidepool with `FAIL=tavily:500` | 2 |

The local count for 2026-12-30 says 90.

### Seventh session

Limit: 6 paid calls. All on 2026-12-30.

| # | What | Paid (`instant`) |
| --- | --- | --- |
| 1 | Framer, the web check alone | 1 |
| 2 | Basecamp in full | 2 |
| 3 | Brindleford with github.com and `FAIL=firecrawl:500`: the second reading went to Exa, which had no such page | 3 |

The local count for 2026-12-30 says 96. The answers of 1 and 2, cut down, are in `tests/fixtures/known-holders.json`.

- `Basecamp_(software)` and `Basecamp_(company)` both lead to the entry 37signals. Framer has no such entry.
- Websites with a product or company page for the name: Framer 5, Basecamp 3, Spotify 2, Marrow 1. The limit of 3 was
  set while looking at these four, so it is no proof for others.
- The last commit and the present rules judged the same free answers for Procreate, Lantern, Marble, Harvest, Pebble,
  River and Meadow, without the company and web checks. Only Procreate changed, from Crowded to Avoid.
- Exa finding no page at an address does not prove that the link is dead, so the page says that we do not know.
- Afterwards two verdict rules were changed without any paid or live call, on invented names only: the three facts
  together also count for an entry in the list of meanings, and a name of which only domains are gone is "A few exact
  uses". Judged again, no saved record changed its verdict.
- No answer with used-up credits was ever recorded. Those in `tests/resting.test.ts` are written by hand, after
  the words we were told: 402, `out_of_credits`.

### Eighth session

Limit: 25 paid calls. All on 2026-12-30.

| # | What | Paid (`instant`) |
| --- | --- | --- |
| 1 | "Everdell" as "board game", in full. Kept as `runs/one-kind.json` | 11 |
| 2 | "Everdell" as "python package", with the goal of the web check. Not kept in the repository | 7 |
| 3 | The same again with a goal of its own for this step; the six checks came from the answers of 1. Kept as `runs/other-kind.json` | 6 |
| | **Total** | **24 of 25** |

The local count for 2026-12-30 says 120.

- Run 1: boardgameguys.com 3 of 3, board-game-rules.com and boardgame.tips 2 of 3, and boardgamegeek.com 2 of 3 but
  fourth, so not searched. 34.3 seconds. Firecrawl timed out once at 12 seconds and answered on the second try.
- Run 1 read "Everdell (2018) Board Game" as an unclear title. The rule was corrected and the saved record worked out
  again from the recorded answers, without a call. The verdict was Avoid before and after, for another website.
- Run 2: Tavily led to github.io and blog.csdn.net, 2 of 3 each, and to no package index. 10.0 seconds.
- Two changes after run 2: this step has its own goal, for which the router ranks Exa before Tavily; and where only
  parts of a host came up, all three words must lead to it. The second would have left out github.io, not the blog host.
- Run 3: pypi.org and piwheels.org 3 of 3, pypistats.org 2 of 3. 10.8 seconds.
- So runs 1 and 3 found their websites through different services. One try of each is no proof that Exa is better.
- Not measured: a full check with a new kind and nothing saved, after the change for speed. Not tried live: a kind
  with hardly any directories, and a comparison with a kind. The paid calls were used up.

**Which well-known sites have a service of their own that we can ask?** 21 more sites through the free search,
besides github.com and wikipedia.org, which have one:

- A service exists, but every route that finds a name there needs an account or takes no name: huggingface.co,
  spotify.com, youtube.com, coingecko.com, openalex.org.
- The search returned no service of the site: npmjs.com, pypi.org, gitlab.com, arxiv.org, reddit.com,
  stackoverflow.com, producthunt.com, etsy.com, apps.apple.com, hub.docker.com, themoviedb.org, linkedin.com,
  openlibrary.org, news.ycombinator.com, defillama.com, osv.dev. The router does know services for Hacker News,
  DefiLlama and OSV, but did not return them for our goal in words.

All of them get a web search limited to the site. No special case was written.

## Meanings: how the rule was made

The rule was written while looking at 10 list pages, then tried on 10 list pages not seen
before (the other 13 titles were plain articles, redirects or missing). Those showed faults that were fixed as general rules, not for one name: schools under
a heading for firms, firms inside a game, and "a type of …". Wikipedia answered 429 to our very
first pair of requests (Retry-After 12 s) and twice more at one page every two seconds
(20 s and 4 s). We wait 3 s at most, so such a check says that the list could not be read.
A saved list lasts 24 hours. `tests/fixtures/meanings.json` holds text from Wikipedia,
licence CC BY-SA 4.0.

## Places: why one search per place

One search for "Duolingo" limited to five places, with 25 results asked for, gave 16
pages from play.google.com, 7 from apps.apple.com, 2 from pypi.org, and none from
etsy.com or producthunt.com. Busy places fill the answer, so a place could wrongly
read "no page found". We therefore make one paid search per place. We did not spend a
further call to prove that a search of only etsy.com or producthunt.com finds
Duolingo. A check with five places costs up to 8 paid calls, still under the daily
ceiling (`DAILY_CREDITS`). The recording is in
`tests/fixtures/places.json`.

## Ninth session, 30 December 2026: 15 paid calls

We measured 0.5 credit per paid call on 30 December, so about 7.5 credits. That is no published price. Two live checks,
each with a new name and a kind never asked before, through the real page address. No paid call failed.

| Name and kind | Seconds | Paid calls | Websites found |
| --- | --- | --- | --- |
| Winterfern, knitting pattern | 12.2 | 7 | ravelry.com 3 of 3, lovecrafts.com 3 of 3 |
| Ostrelle, meeting room | 10.4 | 8 | cvent.com 3 of 3, headbox.com 2 of 3, hirespace.com 2 of 3 |

- Neither name had a page on these sites, so no page was read again. That can add one more call or more.
- The first line came at once, and the longest time without a running step was 0.4 s.
- The estimate, without calls: two names 4, two names with a kind asked before 12, with a new kind 15, five names with
  a new kind 33. Not run live.

## Tenth session, 30 December 2026: no paid call

Only free Wikipedia calls, one name every 10 seconds; every other service was refused on our own machine.

- **The cut list.** For "Hadestown" the app asked for the summary (1,873 characters), "Hadestown (disambiguation)" (404, 387
  characters) and three more titles (404, 38 characters each). It never asks for the long article. None of the pages in
  this session was cut, so what was cut at 20:08:56Z is not known, and the handling is tested with invented answers only.
- **"Name (kind)", 18 names.** Counted (7): Hamilton (musical), Cosmopolitan (cocktail), Carousel (musical), Pandemic (board
  game), Dune (novel), Serial (podcast), Cats (musical). No page (6): Mercury (band), Wicked (podcast), Echo (company), and the
  invented Drindlemoor, Brolvane and Tisquary Mill. Leads elsewhere, so not counted (5): Avatar (film), Frozen (movie) and
  Phoenix (band) to a list of meanings, Mars (chocolate bar) to "Mars bar", Uncharted (video game) to "Uncharted: Drake's
  Fortune". Not asked for Hadestown, whose own entry says already that it is a musical.
- **A miss:** Uncharted as a video game is not called one, because its entry says "Video game franchise".
- Wikipedia answered 429 three times, although only one name was asked in 10 seconds. The limit is shared with others.
- A name typed in small letters lost its list, because "carousel (disambiguation)" only forwards (301). It is now asked for
  by its real title.

## The count of paid calls, 30 December 2026

A review found that a restarted store began the event's total again, and that each start with the store away could make
3 paid calls. Since then there is no allowance without a count that a person has opened (`PLAN.md`, "Limits and
hosting"). Render's own pages say that a free store "might restart at any time" and then loses its data, and that a
free web service has no shell, so the opening command runs on one's own computer. Whether a free store takes
connections from outside once an address is allowed is not said there, and we have not tried it.

An outside reader then broke five things around it: a mark without its number, two people opening at once, the reason that
was told, a slow `/healthz`, and a connection that goes silent. Measured with the client `@redis/client` 6.4.0:

- `pingInterval` sends a PING when that time has passed. Alone it finds nothing, because nobody waits for the answer.
- `socketTimeout` is Node's `socket.setTimeout`: it closes a connection on which nothing was sent or received. With a ping
  every 4 s and a limit of 6 s, a silent connection was replaced after 10.0 s while nobody asked, and not within 20 s
  with one question a second, because each question starts the time again.
- With our own rule beside it (a late answer means a new connection) it counts again after 1.7 s while visitors ask.

The counting ran in a real store too, Valkey 7.2.14 on our own computer (`tests/real-store.ts`). Render says that new ones
run Valkey 8, and says nothing about forbidden commands. If its store refused scripts, no paid call would be made.

## Router error shapes seen

- `{"result":null,"error":"text"}`: the script failed.
- `{"result":{"error":"route_not_found"},"error":null}`: refused, with no status.
- `{"result":{"status":404,"body":…},"error":null}`: the service answered 404.

## Router search

- Wording matters. "search domain names…" finds web search services and never the
  registrar; "check if a domain name is available to register" finds it.
- The ranking is not stable: with the first wording, about half of the connections
  did not get the registrar among the five services. Each need is now asked in two
  wordings and the services are merged: 0 of 56 live plans fell back to a pinned route.
- One need takes 2 to 5 seconds to plan when all seven run at once, so the plan
  is made when the server starts and kept for 10 minutes.

### What the search can decide, 30 December 2026

Recorded in `tests/fixtures/plans.json`: eleven needs, and some websites. The goals for websites were changed in the
eighth session; what is said here about each website was seen with the earlier goals.

- github.com: GitHub's own repository search answers on our key. wikipedia.org: so does Wikipedia.
- replicate.com: Replicate's own search is labelled `public`, but answers 401 "You did not pass an
  authentication token". We did not cause that. The next service, a web search, answers instead.
- coingecko.com: its coin list needs a currency and gives no page link, so it does not fit.
  openalex.org: its search asks for a key we do not have.
- Hugging Face, GitLab, Spotify and YouTube services exist, but every route that finds a name there
  needs an account. For shops, package registries, app stores and launch sites the search returns no
  service of the site at all.
- Two or more usable services: code, web, every place, encyclopedia, meanings and readback. One: domains,
  legal, companies, repo.

## Titles the rule still gets wrong, 30 December 2026

For a few hours "Name Kind" and "Name Kinds - Free Download" counted as exactly this name. That was wrong: it made "Paris
Hotels - Book Online" a hotel called Paris. Exact is only the name alone again. The rules read words only, so they still miss:

- Not quoted, only told as a page that mentions the name, though they are the thing: "Name Font Free", "Name Font Family",
  "Name Typeface" (another word for the kind), "Download Name Font" and "The Name Font".
- Taken for several, because the word ends in "s": "Name Lens" for a lens, "Name Canvas" for a canvas.
- Quoted, though it is a plain word before the kind: "Green Tea". So the visitor is asked to look, and nothing is claimed.
- "Name - Free Download" is not exact either; it was not before.

## The page "Name (kind)" and paid calls, 30 December 2026

Counted without any service, with `step-7a` and with the present code, over 1,800 invented runs: five sorts of name, five
answers of the new page (429 with and without a time, 500, 404, found), and Wikipedia's limit reached after 1 to 26 requests or
not at all. "Before" is the code of commit 7febd33. Only the new page answers 429, and the bare name is a river:

| Asked | `step-7a` | Before | Now |
| --- | --- | --- | --- |
| one name | 5 | 9 | 5 |
| two names | 7 | 15 | 7 |
| five names | 13 | 36 | 13 |

- No single check and no comparison made more paid calls than `step-7a`, also when the lists of meanings arrive cut: since
  30 December 2026, 23:00, a cut list is asked for once more only after everything else.
- More paid calls remain in one case, and we accept it: the **next visitor**, when Wikipedia's limit is nearly used up and the
  last pages of the visitor before took the requests that were left. A reviewer counted up to 7 more for that visitor. In our
  own runs it was up to 3; an earlier version of this note gave that as the most, which was too low. It happens only in that
  state, and always inside the paid limits.
- In these runs the limit never fills up again, which is harder than the real one. No real 429 to this page was seen.

## How tall the page is, 31 December 2026

In px, with everything opened, before and after services passed over for one reason share a row. The two live names are
answered by the recorded test answers.

| Page | 1280 before | 1280 after | 375 before | 375 after |
| --- | --- | --- | --- | --- |
| Raycast, no kind | 16,666 | 5,015 | 18,333 | 9,034 |
| Zuvaqen, no kind | 16,767 | 5,120 | 18,387 | 9,088 |
| `/saved-run` | 34,554 | 9,051 | 36,918 | 16,963 |
| `/saved-one-kind` | 35,227 | 10,083 | 38,361 | 18,528 |
| `/saved-other-kind` | 13,231 | 5,377 | 16,714 | 11,443 |
| `/caused-failure` | 22,258 | 6,319 | 24,205 | 11,504 |

Most of it was the table "What ran", with one row for each route passed over: 1,995 rows in the 60 recorded searches, now 211.
The 417 services named there are the same.

## Where the page stands when the second result is drawn, 31 December 2026

Px from the top of the screen, before and after, in a browser with invented answers. Read were the domains, the services on
the chosen websites, and the web mentions. Before this change they moved by up to 460 at 1280 px and by up to 243 at 375 px.
Now none of them moves.

## One search during every check, 31 December 2026

Old (`ffe2da6`) and new code with the same invented delays, ten runs each, in ms: a search 1,300 to 5,500, a free call 420 to
1,420, a paid one 2,000 to 4,000. These are the ranges we recorded. "Last" is the largest delay of the end in one of the ten.

| Searched anew | Name | First line, old and new | End, old and new | Last | In time |
| --- | --- | --- | --- | --- | --- |
| domains | Zuvaqen | 279, 276 | 3,531, 3,545 | 789 | 0 of 10 |
| domains | Linear | 212, 219 | 3,678, 3,674 | 403 | 0 of 10 |
| legal | Linear | 146, 153 | 3,618, 3,859 | 952 | 3 of 10 |
| code | Linear | 82, 77 | 3,552, 3,662 | 610 | 3 of 10 |

All 40 pairs of runs start at once, so the first line is slower than for one visitor. A wait of a full 3 seconds, also for the
last open check, made the end up to 1,180 ms later. So a check stops waiting when at most one other is still open. The domains
wait 1.5 seconds, because a taken .com is followed by one more lookup. In a calculation with 40,000 invented checks, 3 seconds
for them made the end up to 2.5 s later.

## What the first check after a start waits for, 31 December 2026

Measured with the router's search alone, no call to any service. Opening the connection takes 1.0 to 1.3 s. One search takes
about 4.4 s (1.3 to 5.5). A check needs ten, at most five at once, so they take two rounds: 9.8 and 11.1 s. All ten at once
took 6.9 s, two at a time 20 s.

## A page is quoted by its title, 31 December 2026: words only, no paid call

A sweets maker whose own page is titled like "Velmora launches its online shop" was said to have a page that "points to
software". The rule takes words such as "online" too, so the sentence was false. Now the page is quoted, `a page of its own
website is titled "…"`, and nothing is said about the trade. A page without a title is not quoted: our own words "A page on
velmora.com" stand in its place, and they are no title. In that step (branch words-17) the rule itself, and so every verdict, level and order,
stayed that of tag step-10: such a shop was still a strong holder. The next section changes the rule. `tests/step-10-levels.json` was made by the code of step-10 for the saved runs and 69
invented cases. Besides, all 31,376 judgements that the tests make were made by both versions, and none differed in more than
that text. What was recorded in `runs/` is as it was; the page shows it in the new words.

Every sentence that prints a count was read with 0 and with 1. False or wrong before: "0 limited lookups failed in the last 24
hours, so we keep the rest" (now how many are kept and for what), the same when the balance leaves room for no call, "1 limited
lookups failed", "1 are left", "0 are left", "1 new names a day", "1 seconds", "1 warnings", "1 registered names contain it", "only the first 1
of 3 … were read", and "1 limited lookups at most, and they are used up".

## Which page of a firm's own website makes it a strong holder, 31 December 2026: no paid call

Any word of `TECH_WORDS` was enough, also "online", "web" and "digital", so a sweets maker became strong by its online shop. Now there
are two sorts of pages. **A plain title** names software: "software", "SDK", "open source", "operating system", "programming
language", "database", "web browser", "browser extension". **A page that only may be of software** speaks of an app, an API, a changelog or
developer documentation, or stands at /docs, /documentation, /api, /sdk or /changelog and is no file such as a PDF.
One rule for both: another trade cancels the second sort whoever of this name it is told of, and cancels a plain title only when it is told of
that very firm. That very firm is the one on the name's .com, by the encyclopedia's article or by the item of its list with the firm's own longer name.

"Another trade" is every word before "company", "group", "brand" and the like, unless it only says where, how large or whose:
"American", "multinational", "public", "technology". A few nouns are a trade by themselves: bakery, hospital, chain, watchmaker.

What this misses:
- A trade told by a noun that stands in no list ("law practice", "zoo") tells nothing, so a page of an app keeps the firm strong, as before.
- "A Berlin company" counts as a trade, as "Berlin" is no word we know. The encyclopedia writes "in Berlin", which is right.
- "Swiss company that makes watches" tells no trade: only what stands before the noun is read, and "maker of …".
- "A payment company" is another trade, so its app does not make it strong. A page titled with "software" does.
- A furniture maker that offers "planning software" on its site is strong when nothing tells its trade. So is a firm with a page "open source" about something else.
- "Our database of fabrics" counts; "product database" and a few more do not. "Your browser is not supported" does not.
- A plain word that is not in the list ("compiler", "spreadsheet") does not count by itself.

Every place that rests on such words, and what a wrong hit makes the page say:

| Place | A wrong hit | Done |
| --- | --- | --- |
| the page of a firm's own website in `src/verdict.ts` (was `TECH_WORDS`, `SOFTWARE_PATH`) | "its own page … points to software" about a shop, and "Avoid" because of it | repaired |
| `TECH_TITLE` in `src/verdict.ts`: an encyclopedia entry found by the web search, "Name (online magazine)" | The entry is strong, and "We picked out no trade from the title of the entry." is left out. The sentence only names the entry with its title, so it stays true | left |
| `kindOf` in `src/meanings.ts`: "an online furniture retailer" is read as technology | An item of the list with exactly this name is strong instead of a clash. The sentence quotes the encyclopedia's words | left |
| `readItem` in `src/meanings.ts`: a vague noun with such a word in its bracket, "Name (digital system)" | The item counts as a holder and is strong. Its title and words are quoted | left |
| `tech` of an item, in `byWeight` and for longer names | It stands earlier, or in the tile instead of in the number of further ones | left, it only sorts |

Old cases that changed. No advice changed for a recorded name.

| Case | Step-10 | Now |
| --- | --- | --- |
| Linear, `tests/fixtures/answers.json` | strong, by its page "Download Linear" | strong, by linear.app/docs; the title quoted is "Download Linear – Linear Docs" |
| Zuvaqen on zuvaqen.io with the page /download, invented, test O6 | strong, Avoid | in use, Crowded; the same with /docs is strong and was added |
| Velmora, invented: an online shop, a brochure under /download or /docs, a job for a software engineer | strong, Avoid | in use |
| Velmora, invented: "Our app" and a furniture, automotive, pharmaceutical or food company or a bakery of this name | strong | in use |
| Velmora, invented: "Velmora API", "Velmora SDK for Go", "Velmora developer documentation" | in use | strong, Avoid |

The first version of this rule (branch words-16) also made real software firms weaker: a namesake's trade was laid on them, and "open source
database", "web browser", "programming language" and "Software Developer Kit" were missing. OP5 to OP7 hold these.

## When a stand-in for the router answers 503, to every call or only to some, 31 December 2026: no paid call

The router answered 503 for about a minute. Failures of 24 hours used, and paid calls sent, with a stand-in at the public limits. Eight close the paid part for a day.

| The router is down | Before: failures (sent) | Now |
| --- | --- | --- |
| for everything, one name | 8 (0) | 0 (0) |
| for every call but not the searches | 8 (8) | 0 (0) |
| only for paid calls | 7 (7) | 1 (2) |
| after three calls of a check with a kind | 8 (0) | 0 (0) |
| only for paid calls, three names at once | 8 (8) | 1 (4) |
| only for paid calls, two visitors in the same second | 8 (8) | 1 (4) |
| for every call, one name with a kind | 8 (8) | 0 (0) |
| up after 30 seconds, asked again | 8 (8) | 1 (2) |
| up after 70 seconds, asked again | 7 (9) | 1 (4) |

A slow service and a router that hangs look the same from one call. At first three time-outs in a row were an outage, whatever they were sent to, so one web search service
that hung stopped the paid calls of everybody again and again. Now they must have gone to more than one service, or to a search of the router. With a stand-in, only Tavily
hanging, three names and then five more: before, a pause each time and no call to Exa; now no pause, Exa answers, and paid calls rest at 8 failures. For that a paid
time-out has no second try when it would leave no time for the next service: twice 8 seconds left none of the 18.5. If all hang first and only one goes on hanging, up to
three more pauses may pass before that is clear.

## The page in fewer words, 31 December 2026: words and layout, no paid call

The page was looked at before and after in ten states (one name, one with a kind, three names, failures, every saved run) at 1280, 375 and 320 px, light
and dark. Verdict, level and order are those of the commit before; `tests/step-10-levels.json` still holds them, and only the word for a domain differs.
Measured before services that never answer: three names 37.3 seconds; when only the paid ones hang 12.5.

## The sentences in the saved files, 31 December 2026: written again from what was recorded, no paid call

`scripts/rejudge-runs.ts` wrote every sentence in `runs/` that our code derives from a record in the words of today: the verdict, what was said early, how the service of a
website was chosen, and "needs an account we have not connected", now "this route of theirs needs an account; others of the same service may not". Compared before and after
without these fields, all five files are equal: no answer, time, date or number of calls changed. The verdicts hold the fields of today, too, such as `lines`.
What the router or a service wrote, and remarks of the moment ("saved from an earlier check"), stay as they were.

## Who is at the .com, 31 December 2026: no paid call

A single name whose .com is held now gets the title of the page there. Written and tested on recorded and invented answers only, so **no live page has been read by it yet**.
Counted with a stand-in: 3 paid calls for a name alone (2 before, and still 2 when the .com is free or a check knows it), 11 with the usual step (10 before). With every paid call of
the page failing, 2 for it. With every paid call failing, 12 for a name alone (10 before) and 24 with a step (22 before).
What it costs elsewhere: a visitor who checks names with a step and a held .com, each page opened, gets the step for 2 names a day in place of 3, and all visitors together for 6 in place of 7.
Old code against new, on every name that the stand-in knows, alone, with a kind and with a step, and on every saved file: only Linear differs, whose recorded .com is held, and only by this part.
The recorded answer for that page is that of a dead link at npmjs.com, so the test world reads "linear.com leads to npmjs.com".

## One more question about the kind, 31 December 2026: no paid call

When the kind of thing is known, one new search of the router with goals made of the kind, and one question to the service it ranks first. Written and tested on recorded and invented
answers only, so **no live answer has been read by it yet**. Before, by hand and free, the search was tried for 14 kinds: 3.4 to 6 seconds, and the same general services for each (Exa, Tavily, GitHub,
CompanyEnrich, OpenAlex and others). Only Exa, Tavily and GitHub's own repository search take such a question without an account.
Counted with a stand-in: 11 paid calls with the usual step (10 before) and 12 with the page at the .com (11 before). 14 is the most when nothing fails (12 before). With every paid call failing 26 (24 before).
What it costs elsewhere: a visitor gets the step for 2 names a day in place of 3, and all together 6 a day in place of 7 and 36 in the event in place of 40; with each page at the .com opened 2, 6 and 33.
Old code against new, on every name that the stand-in knows, in five ways, on comparisons and on every saved file: only checks with a kind and those with a step differ, and only by this part.

## Real pages at a .com, 31 December 2026: no paid call

40 real .com pages were opened by hand, outside the app and free, and read by the code for the page at the .com. Two readings were wrong. linear.com led to another host that answered 403 to our robot, and we
said that it "shows nobody who uses the name"; now we say that it refused us and that we did not see who is there. tidepool.com ("Tidepool - Premium domain broker service") and zephyr.com, which leads to
namebrokers.com, only offer the domain, and stood under "Who holds it"; then both were told as offers. Titles of real firms, such as "Azul | The Java Platform for the Modern Cloud Enterprise", stay as they were.
A stricter reading, the same for all places, then lost tidepool.com for one version. Now the first page of the name's own address is read more widely than other pages, both when a search found it and when we open it, so both are offers again.

## Time for the two late steps, 31 December 2026: no paid call

In a real check in which nothing failed, the page was done after 15.9 seconds, and neither the question about the kind nor the page at the .com was sent: the search for a place had taken 6.8 seconds, so less was left
of the 18.5 than the 5.5 that a paid call needs. Now both have at least 10 seconds from their start, together. Counted with a stand-in, old code against new, 1,000 checks with delays and failures drawn at random: the
advice came at the same moment in all of them, the most paid calls of one check stayed 26, and the longest check took 30.1 seconds in place of 27.5. A service that hangs in a late step gets the 10 seconds and no more.
A service that has been silent before in the same check takes the added time away, also when it is not the one that would be asked. That is on purpose, so that a bad day does not get longer.

## Recorded answers

`tests/fixtures/answers.json` holds real answers, cut down to the fields we read.
Personal GitHub accounts were replaced by invented near names. GitHub refused with
403 when we recorded, so the only hand-made answer is the repository body in
`tests/helpers.ts`, written from GitHub's published schema.
