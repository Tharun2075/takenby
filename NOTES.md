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
| | **Total** | **34** | **13** | **131** |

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
