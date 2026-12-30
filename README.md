# Namesake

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
