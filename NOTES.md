# Notes

## Live calls

Limit for the first session: 40 calls to services. Router `search` calls reach
no service and are counted separately.

| # | What | Service calls | Paid (`instant`) | Router searches |
| --- | --- | --- | --- | --- |
| 1 | Finding services and routes by hand | 0 | 0 | 3 |
| 2 | Shape of an answer: wikipedia x2, vercel, gleif | 4 | 0 | 0 |
| 3 | Our own client against the live router: outer error shapes, one search | 0 | 0 | 1 |
| | **Total** | **4** | **0** | **4** |

## Router error shapes seen

- `{"result":null,"error":"text"}`: the script failed.
- `{"result":{"error":"route_not_found"},"error":null}`: refused, with no status.
- `{"result":{"status":404,"body":…},"error":null}`: the service answered 404.
