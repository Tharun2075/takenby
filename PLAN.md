# TakenBy: plan

A founder or developer types a name and sees **who already holds it, how strong
they are, and the evidence link**. Other name checkers show holders and grade them
too, so we never say or suggest that only we do.

## How one check runs

```
name -> planner (search) -> 6 checks at once (execute) -> follow-ups (execute) -> rules -> answer
```

1. **Planner.** Each need is written in words. The server asks the router's
   `search` tool for services, then for each service's routes, keeps routes we
   may call (`public`, `instant`, `ready`), reads the full schema with `getRoute`
   and keeps those whose parameters fit. The plan is cached for 10 minutes. Only
   if this fails is a written-down route used, and it is shown as `pinned`.
2. **Checks.** Six run side by side through `execute`. Each can fail alone.
3. **Follow-ups.** They need an earlier answer: the top matching repository gives
   stars, last push and archived; a taken .com gives prices for variants.
4. **Rules.** Plain written rules give Clear, Crowded or Avoid. No AI model.

| Need | Expected route | Time limit |
| --- | --- | --- |
| domains | vercel `POST /v1/registrar/domains/search` | 10 s |
| legal | gleif `GET /lei-records` | 6 s |
| encyclopedia | wikipedia `GET /page/summary/{title}` | 5 s |
| companies | companyenrich `GET /v2/companies/autocomplete` | 6 s |
| code | exa `POST /search`, github.com only | 8 s |
| web | exa `POST /search`, on failure tavily `POST /search` | 8 s |
| places (optional) | exa `POST /search` per website, on failure tavily | 8 s |
| repo (follow-up) | github `GET /repos/{owner}/{repo}` | 4 s |

A discovered route is used only if we have a *reader* for it: code that fills its
parameters and understands its answer. Others are listed as skipped, with why.

Each tile shows how its answer was found: the services the search returned, the
route picked and why, and every try with its wait. It is drawn only from the
record of that run, so a kept plan or a saved answer is named as one.

## What we learned from the router

- An answer has an outer `error` and an inner `status`. Both are checked.
- Vercel's `available: false` also covers "could not be confirmed". We say
  "taken or not confirmed", never just "taken".
- CompanyEnrich autocomplete matches the start of a **domain**, not a company
  name, so results are kept only when the name or domain label is equal.
- An invented .in name also comes back as not available, so .in is always shown as
  "cannot tell" and never counted.
- .ai prices are for 2 years. The number of years is always shown.
- CompanyEnrich answers `{companies: […]}` although its schema says `items`.
- The router adds 1 to 2 seconds to each call. CompanyEnrich needs about 1.4 s
  itself, so its limit is 6 s: a limit of 2.5 s would often cut off a paid call.
- GLEIF's name filter finds names *containing* the word. Only equal names, after
  removing legal endings such as Inc or GmbH, count as holders.

## Places that matter to you

A visitor can choose up to 5 websites to look at. A user asked another name checker
for this on Hacker News (item 37315942).

- The search service is found with a live router search, like every other need, and is
  asked for the name on that one website. If it fails, the second one is asked.
- One search per place. We first tried one search for all places: in a recorded test
  two of five places were pushed out by busier ones (see NOTES.md).
- A page counts only if the name is a whole word in its title or address, and its
  host is the place or a part of it. The place's own name in the address is ignored.
- Results say "page found", "no page found" or "could not check". The words free and
  available are never used, because this is a search index and not the site's list.
- A found page is a note. It can only weigh as one more page in the rule for web pages
  below. "No page found" adds nothing, so it cannot improve the verdict.
- Only plain site names are accepted. The page and the server check them with the same
  code, `src/places.ts`. We never open these sites ourselves.
- Try again asks only for what failed, because good answers are saved.

## Verdict rules

Strong clash: an encyclopedia entry about an organisation or product with this
exact name (found directly, or as "Name (company)" by the web search); a living repository with this exact name and 1,000+ stars; a company
with this exact name on name.com.

Clash: .com taken; an active legal entity with this exact name; another company
with this name; a repository with this name that is not known to be abandoned; a
website whose domain is this name, unless that domain is already counted; 5 or
more web pages by others that use the name; 3 or more of .dev .io .app .ai taken.

Note only: common word, inactive legal entity, abandoned repository, web pages
about a name that is a common word.

- **Avoid**: any strong clash, or 4 or more clashes.
- **Crowded**: 1 to 3 clashes.
- **Clear**: no clash, domains and legal register both answered in full, and at
  least 5 of 6 checks answered.
- Otherwise **no verdict**: too little answered to say anything.

If a check is missing, Crowded reads "at least Crowded".

On the page a strong clash is called "Strong holder" and a clash "Weak holder". Every
state is a word first, and its colour only repeats the word: strong holder, weak
holder, free, could not check.

## Decisions

- Node 22 runs the TypeScript directly, and the server takes the types out of the
  page script when it starts. There is no build step.
- `node:http`, no web framework. Direct packages: the MCP SDK and zod (both MIT).
- A timeout is **not** retried: only 429, 5xx and network faults are, and a
  second try of a paid call that may have gone through costs a credit.
- The credit price of a route is not published. We count 1 per try of an
  `instant` route, 0 for `public`. This is an assumption.

## Steps

1. Plan and written checks
2. Router client with the reliability module
3. Run-time search planner
4. Six checks and follow-ups with recorded answers
5. Verdict rules
6. `/api/check` and a bare page

7. Product name, locked colours and fonts, and the discovery record in each tile
8. Places that matter to you

Later: shortlist view, limits per visitor, README film parts.
