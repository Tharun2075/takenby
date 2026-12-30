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

Paid calls over both sessions: 31.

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
ceiling (`DAILY_CREDITS`, 60 by default). The recording is in
`tests/fixtures/places.json`.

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

## Recorded answers

`tests/fixtures/answers.json` holds real answers, cut down to the fields we read.
Personal GitHub accounts were replaced by invented near names. GitHub refused with
403 when we recorded, so the only hand-made answer is the repository body in
`tests/helpers.ts`, written from GitHub's published schema.
