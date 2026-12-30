# TakenBy

Type a product name and see who already holds it, how strong they are, and the
evidence for each claim. Six checks run side by side through the Produck MCP
router; routes are found with `search` at run time and called with `execute`.

## Run it

Needs Node 22.18 or newer and a Produck API key.

```
npm install
PRODUCK_API_KEY=... npm start
```

Open http://localhost:3000. Other settings are in `.env.example`.

For agents: `GET /api/check?name=Linear` gives the whole answer as JSON. With
`Accept: application/x-ndjson` each result is sent as a line as soon as it lands.

Reasons name the holders first, for example "Hudson (software), a continuous integration
tool", each with its source. If a check fails, the page says which one and why.

### Compare a shortlist

Type 2 to 5 names separated by commas. The page first says how many paid calls that may
use; nothing runs until you agree. Then it shows the names side by side, the best first
with one sentence why, and each name links to its full answer. For agents:
`GET /api/shortlist?names=Linear,Zuvaqen`, and `/api/shortlist/cost?names=…` for the
cost alone. If today's limit (`DAILY_CREDITS`) does not cover it, the answer is a 429 that
says how many names would fit.

### Places that matter to you

Add up to 5 websites to look at, for example `etsy.com, pypi.org`, on the page or as
`&places=etsy.com,pypi.org`. For each one you get the page that uses the name, or "no
page found". This looks in a web search index, not in the site's own list, so "no
page found" does not mean that nobody uses the name there, and it never improves the
verdict. We never open these sites ourselves. Each place is one paid search.

## Test it

`npm run check` runs the type checks and the tests. They use recorded answers, so
they need no key and cost no credits.

To see a failure: `FAIL=gleif:500 npm start`. Services: vercel, gleif, wikipedia,
companyenrich, exa, tavily, github, and `search` for the router's own search. Ways
to fail: 500, slow, 429, empty, closed. Off when `NODE_ENV=production`.

## Read more

`PLAN.md` has the design and the verdict rules, `CHECKS.md` what is tested, and
`NOTES.md` the live calls made and what the router taught us.

MIT licence.
