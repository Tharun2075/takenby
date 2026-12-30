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
| | **Total** | **4** | **0** | **19** |

## Router error shapes seen

- `{"result":null,"error":"text"}`: the script failed.
- `{"result":{"error":"route_not_found"},"error":null}`: refused, with no status.
- `{"result":{"status":404,"body":…},"error":null}`: the service answered 404.

## Router search

- Wording matters. "search domain names…" finds web search services and never the
  registrar; "check if a domain name is available to register" finds it.
- One need takes 2 to 5 seconds to plan when all seven run at once, so the plan
  is made when the server starts and kept for 10 minutes.
