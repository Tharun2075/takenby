# Written checks

Each has an id used in the test names. A step is done when its checks pass.

## 2 Router client and reliability
- R1 A call that takes too long ends with a timeout error, and is not retried.
- R2 429, 5xx and network faults are retried with growing, jittered waits.
- R3 400, 401, 403 and 404 are never retried.
- R4 Retry-After is respected; if it is longer than we may wait, we stop at once.
- R5 Outer errors and inner statuses are told apart; both are checked.
- R6 `body_truncated` and `validation_warnings` reach the caller.
- R7 Text typed by a visitor cannot break out of the script sent to `execute`.
- R8 The API key never appears in an error or a log line.
- R9 FAIL=<service>:<500|slow|429|empty|closed> works, and is off in production.
- R10 The daily credit ceiling stops paid calls, survives a restart, and counts retries.

## 3 Planner
- S1 Each need is searched, then the routes of the services found.
- S2 `managed` / `connect_required` routes are dropped.
- S3 Routes whose parameters do not fit are dropped, with the reason kept.
- S4 The plan is reused for 10 minutes, then searched again.
- S5 If search fails, the written-down route is used and marked `pinned`.
- S6 Simultaneous checks share one search.

## 4 Checks and follow-ups
- K1 Every reader turns its recorded answer into holders with an evidence link.
- K2 Inner 404 is "nothing found"; an unreadable or empty body is a failure.
- K3 Near names from the code and web searches are never counted.
- K4 One failing service leaves the other checks intact and says why.
- K5 Web mentions move to the second service when the first fails.
- K6 GitHub's 403 "rate limit exceeded" gives "details not available right now".
- K7 A taken .com gives at most 3 free variants, cheapest first.
- K8 Good answers are cached; failures are not.

## Discovery record
- D1 For each check: the services a live router search found, what was picked, and why.
- D2 A kept plan, a saved answer or a shared one is never shown as live.
- D3 Every try is recorded, with its result and the wait before it.
- D4 When search fails, its tries and the written-down route are shown.

## 5 Verdict
- V1 Each rule in PLAN.md has a test.
- V2 A failed check never gives Clear and is always named.
- V3 Every clash has a source link.
- V4 "Not checked" is always present.

## Places that matter to you
- P1 Recorded: Raycast + producthunt.com shows a producthunt.com page with its link.
- P2 Recorded: Zuvaqen + the same place shows "no page found", and nowhere the words
  free or available for that place.
- P3 A result from another host, or with the name only inside a longer word, is dropped.
- P4 Host lookalikes such as notetsy.com and etsy.com.evil.example are not etsy.com.
- P5 Bad places (a path, a port, a login, an IP number, localhost, a name with no dot)
  are refused with a readable message, by page and API, before any call is made. Six
  places are refused too.
- P6 With the search forced to fail (FAIL=exa and FAIL=tavily together), each place
  says "could not check" and the other checks still answer.
- P7 No places given: no extra call is made and the answer is the same as before.
- P8 One live run with three places, in a real browser at 375 px, light and dark:
  nothing overflows. Credits used are written in NOTES.md.

## Meanings: who the encyclopedia lists
- M1 A recorded Hudson page gives the software and the companies, not the people or places.
- M2 A "former" or dated meaning is a note. One that does not say is a clash, and we
  never call it active.
- M3 A page with no company or product meaning adds nothing.
- M4 404 on {name}_(disambiguation) is quiet.
- M5 429 twice, then the honest message, and the verdict does not pretend otherwise.
- M6 A hostile list item with a script tag and a javascript: link is plain text without a link.
- M7 Reasons order: named holders, then domains, then remarks.
- M8 No "taken or not confirmed" when the answer is clear.
- M9 A failed look at GitHub is shown in the tile, not in the verdict's reason.

## Shortlist
- L1 Two to five names. Six, or a bad name, are refused by page and API before any call.
  A name typed twice counts once.
- L2 Order: Clear, Crowded, no verdict, Avoid; then the least against it. A failed check
  counts as a possible clash, so a name never wins because a check failed.
- L3 One sentence says why the first is first. If every name is Avoid it says that none is
  a good choice.
- L4 A failed check is in its cell with the reason, and never reads as free or no holder.
- L5 The cost in paid calls is said before the start. Saved answers cost nothing.
- L6 If today's credits do not cover it, it is refused before any call, and says what would fit.
- L7 Each name leads to its full answer.
- L8 At 375 px, light and dark, the page does not scroll sideways, and each cell says
  which name it is about.

## Limits and hosting
- H1 The eleventh check from one visitor is refused with 429 and Retry-After, before any
  call. Another visitor is served.
- H2 A visitor's limit counts paid calls, second tries and second services included.
- H3 A name with saved answers always passes and makes no paid call.
- H4 Requests made by another website are refused. An agent and our own page pass.
- H5 A limit of 0 means none at all.
- H6 The credit count is written to a temporary file and renamed. A file that exists but
  cannot be read, or a count that cannot be written, stops paid calls.
- H7 A restart with an empty disk gives only the small start allowance.
- H8 At the daily stop the free checks still run and the answer says which ones rest.
- H9 A visitor is told apart by the header the host sets, never by one a visitor can set.
- H11 A cache that cannot be read or written only makes a check slower.
- H12 Only GET reaches a service. `/healthz` answers without asking any.

## Brand
- B1 The tokens are exactly those of `brand/BRAND.lock`, light and dark.
- B2 No colour is written outside the tokens file.
- B3 The highlight is only a fill, never text or a border.
- B4 Every text colour has a contrast of at least 4.5 on its grounds.

## 6 API and page
- A1 `/api/check?name=` gives the whole answer as JSON.
- A2 A bad name gets 400; too many checks get 429 with Retry-After.
- A3 The page fills tile by tile and shows fetched text only as text.
- A4 The key is in no response and no file sent to the browser.
- A5 No sideways scrolling at 375 px.
