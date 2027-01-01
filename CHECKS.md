# Written checks

Each has an id used in the test names. A step is done when its checks pass.

## 2 Router client and reliability
- R1 A call that takes too long ends with a timeout error, and is tried once more.
- R2 429, 5xx and network faults are tried once more, after a jittered wait.
- R3 400, 401, 403 and 404 are never retried.
- R4 Retry-After is respected; if it is longer than we may wait, we stop at once.
- R5 Outer errors and inner statuses are told apart; both are checked.
- R6 `body_truncated` and `validation_warnings` reach the caller.
- R7 Text typed by a visitor cannot break out of the script sent to `execute`.
- R8 The API key never appears in an error or a log line.
- R9 FAIL=<service>:<500|slow|429|empty|closed> works, and is off in production.
- R10 The daily credit ceiling stops paid calls, survives a restart, and counts retries.
- R11 A second try, or a next service, that never began does not hide the 429, the 500 or the time-out before it. That one
  goes on counting as a failed paid call, and another visitor with the same question still gets a try (`tests/finish.test.ts`).

## 3 Planner
- S1 Each need is searched, then the routes of the services found.
- S2 `managed` / `connect_required` routes are dropped.
- S3 Routes whose parameters do not fit are dropped, with the reason kept.
- S4 The plan is reused for 10 minutes, then searched again. How an older one is used: S15 to S20.
- S5 If search fails, the written-down route is used and marked `pinned`.
- S6 Simultaneous checks share one search.
- S7 Every need is asked as a goal and names no service. The router's ranking decides the order.
- S8 Another search answer gives another call, with no change in our code. A service that the code
  has never named is called and its answer read. Two places of different kinds use two services.
- S9 A service belongs to a place by the address its route calls. If it refuses us, the next is asked.
- S10 A route with the same input but another meaning does not win.
- S11 Only reading routes are called.
- S12 The written-down route is tried after the found ones fail, and says what it is.
- S13 A call is paid when the router's label or our own list says so.
- S14 A list is read by its shape.
- S15 After 11 quiet minutes nobody waits for a search, and the plan names its own time. After 7 hours it is searched again first.
- S16 Two visitors at once cause one search in the background, and no more than two run side by side, beside the one that a check waits for.
- S17 One that fails there leaves the old plan in use and is not repeated for 10 minutes.
- S18 A failed search, and a route that failed or was refused, keep the rule of 10 minutes, also when a newer search was
  under way at that moment.
- S19 A request uses the plans it was priced with. "Searched in this run" is true of every search behind a plan.
  When a plan rests on two searches made at different times, each is said with its own time.
- S20 While a check waits for its plans, one line with the seconds says so, within half a second. Its free calls begin when their own plan is
  there, its paid ones when everything is priced, in the order in which they came up. A comparison is priced first and
  shows the same line (all `tests/old-plans.test.ts`).

## 4 Checks and follow-ups
- K1 Every reader turns its recorded answer into holders with an evidence link.
- K2 Inner 404 is "nothing found"; an unreadable or empty body is a failure.
- K3 Near names from the code and web searches are never counted.
- K4 One failing service leaves the other checks intact and says why.
- K5 A web search moves to the next service the router returned when the first fails, and says so.
- K6 GitHub's 403 "rate limit exceeded" gives "details not available right now, because github is limiting
  us". A short reset time is waited for; else another found service searches for the project. Stars and
  last change are taken from GitHub's search answer when it holds them.
- K7 A taken .com gives at most 3 free variants, cheapest first.
- K8 Good answers are cached; failures are not.

## Discovery record
- D1 For each check: the services a live router search found, what was picked, and why.
- D2 A kept plan, a saved answer or a shared one is never shown as live.
- D3 Every try is recorded, with its result and the wait before it.
- D4 When search fails, its tries and the written-down route are shown.

## 5 Verdict
- V1 Each rule in PLAN.md has a test.
- V2 A failed check never gives the best verdict and is always named.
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
- P9 An exact page whose link was read again moves the verdict, and the reason names the site. A
  similar name, a dead link, or a page that only mentions the word never does. With the rule
  turned off nothing moves and no page is read again.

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

## What kind of thing the encyclopedia's page is about
- E1 The noun in the description decides, then the noun in the first sentence, then signs that the
  thing is made or run by somebody. An ordinary word shows itself by an article or lower case.
- E2 An active firm, the .com not available and an entry about a made thing are one strong holder
  together. Each alone is weak. A firm called after an ordinary word is not strong for that.
- E3 A thing of unknown kind reads "listed in the encyclopedia: …", never "no company or product".
- E4 "software design pattern" and "software development method" are no holders.
- E5 60 names written down before any answer was seen are counted, and the wrong ones listed.

## Answers that looked right and were not
- N1 ø ł ß æ œ đ þ and similar are spelled out in a domain (Søren is soren), never dropped.
- N2 When a letter or sign is lost (C++, AT&T, Кофе) no domain and no company is checked, and it is said.
- N3 C++ is not C.
- N4 "acme overflow" is asked for once more as "Acme Overflow". Saved encyclopedia answers keep the capitals typed.
- N5 No failed check, whichever it is, ever gives the best verdict.
- N6 A site's own search page is no page about the name, and the query part of an address does not count.
- N7 When the encyclopedia did not answer, web pages that use the name are only a note.
- N8 A badly written web address costs at most its own answer.
- N9 .in is not asked, and is said to be not checked.
- N10 Beside the link it is said that India's trademark search asks for a one-time code.

## Found by an outside reader (`tests/review.test.ts`)
- X1 When a project's details fail, the check does not count as done, the reason is named, and it is said
  that the advice may change.
- X2 A maintenance page with status 200 is a failed check, not an empty list of meanings.
- X3 The cost says "saved from earlier checks" only when every answer is saved.
- X4 The host of a route is the one that is called. An address with a login is refused.
- X5 A path with delete, remove, create, update or send as a whole word is refused, also with GET.
- X6 A page read again without its final address could not be confirmed, so it does not count.
- X7 Signs that nobody can see are taken out of a name and out of what is found.
- X8 A route whose address does not speak of companies is not asked for companies.
- X9 "No verdict" names what could not be confirmed, and such a check does not count as done.
- X10 `docs/DETAILS.md` says that `ready` routes are counted as unpaid by assumption.

## The encyclopedia's second and third way (`tests/second-way.test.ts`)
- Y1 The loaded page gives the same facts as the encyclopedia's own answer. A list of meanings is never one
  holder, only the encyclopedia's own 404 means "no entry", and an unclear page is a failure.
- Y2 A search of the encyclopedia gives the entry and the others with this name, from a real answer. Finding
  nothing is a failure, other sites and other names are not taken, and what it may have missed is said.
- Y3 A failure leads to the search that the router found, once, counted as paid, and the switch is in the
  record. The ordinary page is loaded only when the search finds nothing.
- Y4 After a 429 the next names go to the second way at once, as long as the service says or a minute.
- Y5 No title is sent twice in a check by the same route, unless its answer was cut short, and calls start a little apart.

## A page that arrives cut short (`tests/cut-list.test.ts`)
- O10 It is asked for once more, and a whole answer is used as usual.
- O11 Cut twice: the part that arrived is used without its half line, the incomplete list is named, and nothing is saved.
- O12 A part that shows no holder is never read as nothing there.
- O13 A holder in the part counts, and the list is still named as incomplete.
- O14 A second try that fails in another way does not lose the first part.
- O15 A part of another page, or of no page of the encyclopedia, is not taken for the list.
- O16 A page about one subject is never asked for whole.
- O16 A name typed in small letters asks for its list by the real title.
- O17 A cut summary is asked for once more too. A cut paid answer is not paid for twice.

## What we did not recognise (`tests/picked-out.test.ts`)
- PO1 A list of meanings of an ordinary word, of whose items we recognise none: the page says that we picked out no company or product,
  with a link to the list, and never that none is listed.
- PO2 The same for a list that arrived only in part. PO3 A company that we recognise is shown, without that sentence. PO4 It stands nowhere else.
- PO5 and PO6 The other sentences about an answer that we read say what we did, wherever our reading can miss something.
- PO7 to PO9 What we never look for is told as that, and not as something that the source does not say: who runs a page, whether an entry, a company
  and a domain have one owner, and the trade of a company from the spare service. The usual service gives no trade, so there the old sentence stays.

## The page "Name (kind)" (`tests/name-and-kind.test.ts`)
- O20 A page under the name and the visitor's kind, whose own words say that it is one, is a strong holder with its link.
- O21 No such page adds nothing, takes nothing away, and never reads as free.
- O22 The title alone proves nothing. A page that says something else, nothing, or "was" is shown and does not count.
- O23 A redirect counts only when it still fits the name and the kind. A list of meanings is named as such, and the page
  already read is no second finding.
- O24 A page that could not be read leaves the check open and is named, also beside a strong holder.
- O25 It is asked for only where it is free, once, and not when the answer is known already.
- O26 It works with websites chosen by hand, in the encyclopedia's own spelling.
- O27 The visitor's words stand in the title in small letters, one of the kind.
- O28 The same page is one holder, also when the list or the web search names it too.

## The same page after a second review (`tests/last-page.test.ts`)
- O70 It counts as missing for the order, also beside a strong holder. No winner is named, and the check is.
- O71 The same for a list of meanings that was only searched. A strong holder stays one to avoid in any case.
- O72 When names were not checked equally, those to avoid in any case are named all the same.
- O73 With it no more paid calls than without it: one, two and five names, wherever the encyclopedia's limit is reached.
- O74 It is asked for after every other lookup, in a comparison after those of every name.
- O75 A 429 to it, or to asking once more for a cut page, sends no later lookup to a paid service.
- O76 "Was a" says something only as the first verb after the name, with no more between them than the rest of the name, a
  bracket or another name for it. "Name Inc. was a" does, "Name opened in 2003 and was a hit" does not.
- O83 (`tests/small-faults.test.ts`) Former is only what the text or the description says has ended. Of what only "was a …"
  nobody can tell: look closer, the description quoted, and neither "former" nor "is already". With a sign that it is still
  there it stays one to avoid.
- O77 Words typed in capitals stand in small letters. "lens" and "news" are asked for as typed too.
- O78 A name typed with its kind in brackets does not get the brackets twice.
- O81 A cut list is asked for once more after everything else, in a comparison after every name, and costs no paid call.
- O79 A list cut twice uses what both parts show. "Again" is said only when the second answer was cut too.

## Exact uses (`tests/exact-uses.test.ts`)
- Z1 "No exact match found" only without any exact use. A few are said with their number and links.
- Z2 A project address on a code host is a code project, also when only the web check found it.
- Z3 The code search is asked for names only, never descriptions. A name with a sign, or with AND, OR or NOT
  in capitals, stands in quotes.
- Z4 In a comparison "a few exact uses" stands between "no exact match" and Crowded.
- Z5 A chosen github.com is asked with the same question. Other sites are asked with the name alone.
- Z6 For a plain common word the projects with exactly that name are found, the best known first.
- Z7 A full list without the name says how many were read ("None of the first 10 …"). A project that stands in it
  twice counts twice. A shorter one says what it said before.
- Z9 A full list of code projects or companies without the name is read only in part, so the check is missing in part and is
  named. The web is never counted so, but its tile says how many results were read.
- Z8 When nobody said what is being named, one line under the advice says what that would add. Not on saved runs, not with a
  kind or chosen sites, and not while paid lookups rest.

## Words a stranger reads (`tests/labels.test.ts`)
- J20 Each search and each call is told when it starts and when it is over, so the page always shows what it waits for.
- J21 The six checks, the websites and the places end within 18.5 s. What has no answer by then is named as not checked. What comes after the advice has time of its own: LT1 to LT7.
- J22 A paid call is not started when it would probably be cut off, which is with less than 5.5 s left. J23 Nor is a second try without time for it.
- J1 A code project made for the name, by its own description, is "Not a holder", makes no verdict stronger and
  points at the holder. Without such words it is "a code project with this name".
- J2 The company on the name's .com is never below a code project. The leading holder comes first, then the
  strongest; five are shown. A holder with a longer name, and remarks beside a strong holder, stay in their tiles.
- J3 A firm, an ordinary word and an invented name each get words that fit.
- J4 A comparison says first whether any name is clear, and does not praise and warn in one breath.
- J5 No "and 1 more" without saying of what, one label for each finding, no line that nobody can act on, and
  no old words in the saved runs.
- J6 Each chosen website says what the search offered and what was taken. A saved answer claims no search.
- J7 The page offers no website of its own. They come from the visitor's words or hand.

## Known holders and small projects (`tests/known-holders.test.ts`)
- K1 When the plain entry is another subject, an entry titled with the name and its kind is a clear holder. A failed
  lookup leaves the check incomplete.
- K2 The same kind of title in the web results, also on a copy of the encyclopedia, is the same evidence.
- K3 A company on the name's .com with product or company pages on 3 websites is a clear holder. A company on the .com
  of an ordinary word is not strong by that alone.
- K4 A project with fewer than 5 stars is a Note, says why, and never makes a name Crowded.
- K5 A project for the name's API in some language is made for the name, so it is not a holder.
- K6 Another record in the company list is called a record, because it may be the same company.
- R1 to R3 A failed second reading of a page goes to the next service of the same search. Only the same address with
  the name on it counts. If all fail, the place's own line and the verdict line say so.
- R4 A website that could not be checked is named beside the six checks.
- R5 A route that needs an account is not said of the whole service.

## Names shared with a word, and names of which only the domain is gone (`tests/shared-names.test.ts`)
- U1 A current holder in the list of meanings, in any trade, with the exact active firm and the held .com is one strong
  holder, and the text names the three facts. Two of them are not enough. A word, a place, a person, a game, a former
  holder and a longer name stay as they were. It is found behind five software firms too.
- U2 When only domains are gone, the verdict is "A few exact uses" and says that no exact page was found. Any holder in
  another check, or a website of this name, keeps it Crowded. A failed check keeps it Crowded, and nobody is denied.
- U3 In a comparison it stands between "No exact match found" and Crowded, and the summary fits.

## What are you naming (`tests/naming.test.ts`, I10 in `tests/saved-run.test.ts`)
- I1 Free words are tidied. Markup, addresses and more than 40 characters are refused with a sentence.
- I2 A website counts when it comes up for two of the three example words, best first. Two people's pages on one
  host are no list.
- I3 Two unknown kinds lead to two different websites that stand nowhere in `src/` or `web/`, and the source holds no
  list of kinds or websites.
- I4 Three ordinary words, side by side, never the visitor's name. The next service takes over. Found websites are
  kept for a day, an empty or failed result is not. At most three, and websites chosen by hand win.
- I5 A website's own service is asked where the router offers an open one.
- I6 Only a title of exactly the name, with a working link, is a strong holder, and it comes first. A longer or unclear
  title, a list, a search page and a dead link do not count. Nothing found is never said as free.
- O30 Exact is only the name alone in the title. No word for the kind changes that.
- O31 The name with one of the kind behind it is a class of its own; with several of them it is a list. Seven kinds.
- O32 A list page ("Paris Hotels - Book Online") is never "taken", never "avoid" and never "no page": it mentions the name.
- O33 One of the kind ("Green Tea - Buy Online"), or the visitor's own word whatever it ends in ("Name Lens"): the title is
  quoted, and the advice is to look closer.
- O80 "Lisbon | Hotels" may name a shop's category: quoted too, and never "already lists a hotel called Lisbon".
- O82 (`tests/small-faults.test.ts`) So are "Lisbon | Series" and "Lisbon | Music", where one and several look the same. It stays
  "Avoid" when the title or the page's own text says that Lisbon is a series. "Lisbon | Glass" says it is one.
- O84 (`tests/small-faults.test.ts`) No sentence says "a music" or "a furniture".
- O34 Such a name does not come before one that was found nowhere.
- O35 Neither starts the second paid reading, and a chosen website is not asked again because of other words for the kind.
- O36 The saved visit of 30 December 2026 (Quicksand, a font): its page is quoted, and no paid call is made for it.
- O37 A page that only mentions the name is told as such, with its link, and never as "no page".
- O38 Among pages that are not exact, "Name Kind" is the one shown. A page read again must carry the name alone.
- O40 to O44 What is said about the search on the found websites is what really ran: which name was searched where, and
  the reason once when nothing ran. The same for one name and for a comparison.
- O50 to O53 A name with "&": the company by its name, the domain in both spellings, which are named; either .com that is
  gone counts, and a website on either is the name's own.
- O54 With the budget closed such a name makes no paid call either.
- O55 to O57 Each reason is told in full once on the page.
- O58 When another reason stands between, the reason is written again, shortly, and never only "above".
- O59 The reason for companies stands on its own. A page that could not be read again is told twice, not more.
- O60 to O65 Beside a kind, the encyclopedia's line says what its article is about. "Something else than a <kind>" stands
  there only when the kind has a page of its own there. "From" and "about" in a description prove nothing.
- I7 Two or three short lines tell how the websites were found, which words were asked and how often each came up.
- I8 The cost holds these calls, in a comparison only once. The limits hold, and with none left the field says so.
- I9 The field stands right after the names, and the websites chosen by hand are in a fold.
- I10 Two saved runs of one name as two kinds: other websites, another verdict, nothing caused, linked in one line.

## When paid calls are used up (`tests/resting.test.ts`)
- N1 Each stop says when it ends, or that nobody knows.
- N2 `out_of_credits` (answers written by hand) is not tried again and not counted, and free checks still answer.
- N3 A name checked before gets its saved answer with the time it was made, without a paid call.
- N4 The page links both saved records with their dates.

## Advice first
- F1 The first screen holds the form and, beside it (below it on a phone), a finished saved result: labelled with its
  date, its finding first and big, and how its websites were found. Name, words and websites are read from the record, never typed in.
  There is one effect on the page, and none for people who asked for less movement.
- F2 The large line holds the advice and its one reason. The rest stands under it. Times carry their zone.
- V1 A website counts once. A longer title, "Name.Cool" or "Name Help" is not the name. Pages about a known holder are
  no other holders.
- V5 One word for one state: a domain with a known website "cannot be registered and has a website", and no doubt is said behind it.
- V6 With a gap at a chosen or found website the advice is not "Take it".

## Words of the result (`tests/result-words.test.ts`)
- PG12 "No exact page found." stands alone only when all six checks and every website answered. Otherwise what is missing
  is named in the same sentence. No name is called free, and a page that was found is never denied.
- PG16 (`tests/small-faults.test.ts`) A lost search for websites is named there too, and the advice is not "Take it".
- PG17 (`tests/page-lines.test.ts`) A web address in a large heading breaks only behind a dot or a hyphen. How it looks: A5.
- PG13 "Weaker conflicts" is said only when every check answered for every name. Names of the same strength are level.
  Without equal checks there is no winner and the order is the typed one.

## Order and folds of the page (`tests/page-parts.test.ts`, `tests/page-lines.test.ts`)
- PG1 PG2 The line above the headline says who the page is for, the headline what a visitor gets, and the text
  under the form what then happens: six basic checks, counted in a run with nothing resting, beside the search for websites.
- PG15 (`tests/none-failed.test.ts`) "No call failed", "none failed" and "no check failed" stand only when every call behind
  the line was answered at the first try, the searches that found the websites included. Every call is made to fail in turn.
- PG3 The line about the search is worked out from the saved run: a refusal is told only when the record holds one. It stands under the saved results.
- PG4 The form comes before the example. The word on limits is outside every fold and lets nobody think that a visitor pays.
- PG5 The example shows each website, what was left out and what failed, all from the record.
- PG7 The saved comparison is folded. A visitor's own comparison opens by itself, and its line names what failed.
- PG8 PG9 Websites and basic checks are folded on saved runs and open on a live check. The closed line names each failure,
  and what is missing from the verdict is never in a fold.
- PG10 The closed line names every item that is never checked.
- PG11 Which services answer is said with the names from the saved runs.
- PG14 All styles are in `web/app.css`. By hand, in a browser: nothing scrolls sideways at 375 and 1280 px, `/` is under
  3,000 px high at 375 px, and each fold opens by keyboard, mouse and touch.
- PG20 In "How it was found" and "What ran" the services passed over for one reason share one row: the reason once, then
  their names. As many services are named as before. The one called and each one tried keep a row of their own.

## First screen and sentences
- T1 Pages that use a name are not said to be "by others", and a site named after the product is left out.
- T2 A project under the account's name is not said to have the name itself.
- T3 A web address is never shown as the title of a page.
- T4 The comparison and the single view use the same words. A domain "cannot be registered", and is not a holder.
- T5 The page says who it is for and invites several names. It claims that the search chooses the service
  only for places, web mentions and code projects.
- T6 Markup in a name is refused with a plain sentence, and so is an empty field.
- T7 The first screen shows the saved comparison with its date, and asks no service for it.
- T8 The verdict comes before the places, and is brought into view after Check.
- T9 The comparison says which service answered each check and which one it took over from, read from the
  record of the run. No service is typed into the page.
- T10 A project whose account is left out reads "A code project named …".
- T11 The saved comparison shows all three verdicts, and says under each name what weighs most.
- T13 The name of a route is cut only after "/" or ":", never inside a word.
- T12 Without a key the first screen is the same as with one, a new check gets a 503 that says the name could not be checked, and only we read how to add a key.

## Shortlist
- L1 Two to five names. Six, or a bad name, are refused by page and API before any call.
  A name typed twice counts once.
- L2 Order: No exact match found, a few exact uses, Crowded, Avoid; then the least against it. While a check is missing
  there is no order, so a name never wins because a check failed.
- O1 One name is taken and one looks clear, and the same checks are missing for both: no winner, the missing checks are
  named, and the taken one is still "Avoid in any case".
- O2 Both taken, or both looking clear: no winner either.
- O3 A check that was asked and gave no answer in full is called unfinished, not left out. A chosen website counts too.
- O4 With every check answered there is a winner as before. A check missing for one name only is told as before.
- O5 The same holds in `/api/shortlist` (`ranked` is false), and for websites that could not be looked for.
- O6 Twelve invented names, with every combination of services away: whatever is called "Avoid in any case" is
  "Avoid" too when all services answer.
- L8 Names that were not checked equally, by a check or on a website, get no winner and no order. What was not checked
  is named for each name.
- L3 The headline says which name has the weaker conflicts, or which are level, and why.
- L4 A failed check is in its cell with the reason, and never reads as free or no holder.
- L5 The cost in paid calls is said before the start. Saved answers cost nothing.
- L6 If the calls left do not cover it, every name gets the free checks alike, and it says what is missing and what
  would fit. Nothing on the page or in the API speaks of paid calls.
- L7 Each name leads to its full answer.
- L8 At 375 px, light and dark, the page does not scroll sideways, and each cell says
  which name it is about.

## Failures, one test each
- F1 401: tried once, and the answer says that access was refused.
- F2 429 with Retry-After: waits as long as told, tries once more, and answers.
- F3 Timeout: given up after its time, tried once more, and the answer says so.
- F4 An empty answer is a failure, not "nothing found", and is not tried again.
- F5 Every service failed: an answer still comes, every part says why, and there is no verdict.
- F6 The second try of a paid call counts against the credit stop.
- F7 A first connection that hangs is given up in time, and the next call opens a new one.
- F8 An expired router session (404) is opened again, once. That is no second try of the service.

## An entry that is what the visitor is naming (`tests/same-kind.test.ts`)
- K20 The entry's title is exactly the name and its description says it is what the visitor typed: a strong holder that
  leads the advice, with its link. Plural, capital letters and a kind of two words count.
- K21 The same when the websites were chosen by hand.
- K22 A description that only mentions the kind ("Song from a musical") changes nothing.
- K23 Another title, a list of meanings, no kind typed, and an entry that did not answer change nothing.

## Held credits (`tests/gate.test.ts`)
- C1 Ten visitors at once have at most five paid calls on their way. A call without a turn is not checked, says why and
  is not counted. A slot is given back however a call ends, and when the process dies.
- C2 Each paid call that was sent and ended badly counts for 24 hours. `out_of_credits` does not.
- C3 Failures up to the limit stop paid calls, and the free checks still answer. A day later it opens again. Calls on
  their way count too, and a restart does not lose the count.
- C4 With fewer than 3 more failures left there is no second try.
- C5 After `out_of_credits` paid calls rest, and then a single one finds out.
- C6 What did not run is said first, by name. No name reads as free or without a match because of it.
- C7 With a slow store and 14 callers there are never more than 8 failures, also when a service answers 200 with something
  unreadable. The failure is written down before the place is given back.
- C8 The reason comes from the number of that moment. With 8 failures a call says that paid calls rest and until when, also
  when the 8th is written between two looks or at the end of the waiting. "We keep the rest" is said only while something
  is left. The waiting always ends, also when the store fails, is late or tells another number each time.
- C9 A lookup that failed is not told a second time as one that is running, while its place is being given back: the sentence
  has no number for what is running.
- Q8 Two processes share the slots and the failures.
- RF1 to RF5 (`tests/refused.test.ts`) The paid services answer 401 or 403, or the router itself does, over HTTP through the real
  client: the page says who refused, the free checks are shown, no name reads as free, nothing is called used up, and no
  call is sent twice. After 8 the page and `/healthz` say that they were refused, but not when one failure was another
  one, nor after a restart.
- CR1 (`tests/companies-room.test.ts`) A companies call starts only while more than 2 failures are left, those on their
  way counted. One that is held back is not counted. All other calls use the whole room.
- CR2 Five names while the companies service refuses every call, with a spare that answers, fails, is unreadable or is
  silent, for one visitor and two at once: each name gets its web answer, and the companies check says why it was not asked.
- CR3 When everything fails, two visitors at once make 8 failures and no more.
- CR4 With no failure, and for one name, the same calls are sent in the same order as without the kept room.

## Finishing what had to wait (`tests/finish.test.ts`)
- W10 Asked again, a partly answered check makes only the paid calls that were missing, whichever of its calls had to
  wait. What was there stays the same, and no question is paid for twice.
- W11 It is allowed only when all that is missing had to wait: never after a refused or failed call, at a limit, or with
  paid checks closed.
- W12 At most once, also when the second time ends the same way. Never for a visitor who left or started another check.
  When it does not work out, the first result stays.
- W13 Both times are shown as one check, with each call once.
- W14 A check that had to wait for nothing is answered and shown as before.
- W15 Two visitors with two names each at 5 at once: all four names complete without a press.
- W16 The price of a comparison is true for whichever paid call has to wait: more than its number are made only when a service
  fails or a check has to wait, and it says both.
- W17 When the second result is drawn, what is being read stays at its place on the screen, and the first line is not written
  a second time when it says the same.

## One press for a kind (`tests/kind-buttons.test.ts`)
- KB1 Under the line about what is being named stand buttons with plain kinds, only such for which a real check found websites.
- KB2 One press asks for the websites of that kind. Of the six checks nothing is asked or paid again.
- KB3 They stand there only with that line: not on saved runs, not with a kind or sites, not while paid lookups rest.
- KB5 After a press the buttons stay in their place, switched off, until the result stands. What is being read does not move, a second quick press does nothing, and the focus ends on the result. Pressed once and twice in a real browser at 320 and 1280 px (`tests/press.test.ts`, skipped where no Chromium is installed).
  Why it failed now and then: when a result comes, the page grows and puts the buttons back 46 px before that frame is painted. The test read the place before that correction and called it the painted one. Read frame by frame, commits 201c4bb and
  3d44265 do the same: before the correction the place is wrong for a moment in each run, and painted it never changed, in 4 runs of 4 of each commit. The failure itself was seen in one full run while 201c4bb was made, in 2 full runs of 5 of 3d44265, and under
  the same made-up load on 23 cores in 1 run of 2 of 3d44265 with 92 busy processes and in none of 3 with 46 (201c4bb: in none of these 5). So it was the test and not the page. It now reads after the correction, holds the answers back until it has looked in place of waiting 500 ms, and checks the place in every painted frame until the result stands, which it did not before.
- KB4 They are 44 px high, named for a screen reader, and the page says that it finds no websites for some kinds.

## The first answers decide what is searched next
- KN1 to KN11 (`tests/known.test.ts`) The kind is the noun that ends a holder's description, with the words before it. Two joined nouns, a phrase cut inside, a last word that says little, past tense, another language, a mere mention, quotation marks, HTML, an instruction, an empty or a very long text give no kind. More than 60 typical descriptions with made-up names give the kind a person would name, or none. The page quotes the start of the description as it stands there. No list leads to a kind.
- KN12, KN13 (`tests/known.test.ts`) Nothing is read when words that belong together would be cut ("client side"), when the last word says how it stands to other things ("rival", "game changer"), when a word tells its state ("deprecated", "fake"), of a "helper tool", and when the years are closed ("1950-1987"). What stands near these is still read.
- LH1 to LH9 (`tests/leading.test.ts`) Who is named first: the order in docs/DETAILS.md. No holder is lost by it, the advice stays, and comparisons, saved runs and checks with a kind or websites keep their order. Everdell from the saved run is led by the board game.
- ST1 to ST6 (`tests/step.test.ts`) Over HTTP: a program, a game, a company and a code project start the step, 13 unclear names do not and get the same answer as before, two level holders are both told, and other callers get no step.
- ST7 to ST13 The money: 13 calls at most for the websites, also when all fail; the step starts with 15 left, 2 of them for the question about the kind; each limit just before and during the step; the part for plain names is never touched; 3 of 5 places; the last 4 failures are left; what is saved costs nothing; the count is that of the calls made.
- ST14 to ST19 A visitor who goes on stops the step; services that fail, are slow or never answer; what had to wait comes first, and nothing is paid twice; two visitors at once; a restart.
- SP1 to SP10 (`tests/step-page.test.ts`, skipped where no Chromium is installed) In a real browser at 1280, 375 and 320 px: the advice first, nothing moves, the result is said once, a changed advice names what changed it, and another kind chosen meanwhile gets no word of the step. A screen reader is told once which words are searched with, and a changed advice moves the text below by one line at most on a phone.
- SL1 to SL9 (`tests/step-line.test.ts`, SL1 to SL8 skipped where no Chromium is installed) The line of the step and the advice never disagree: once something late has changed the advice, no line says that it stays, in whatever order things come,
  also when the step failed or was stopped, and when the line is drawn anew. The rest of the line stays and is not read aloud again. When nothing late changes the advice, every word is as before.

## A similar spelling is not the name (`tests/near-spelling.test.ts`)
- NS1 "Calibre" leads to Caliber: it is said as a similar spelling, below the entries with exactly the name, and is no holder. Recorded.
- NS2 The same for a well known firm: "Addidas" leads to Adidas, and that alone is no use of the name. Recorded.
- NS3 The same thing under another title goes on counting: Postgres, Photoshop, Golang, VSCode, WordPress. Recorded.
- NS4 Capital letters and accents make no other spelling, and a longer word is another title, not a spelling.
- NS5 A holder with exactly the name counts, even where its link leads to the page with the similar spelling.
- NS6 Another way to write the same name is no similar spelling, in both directions: "and" and "&", digits and Roman numerals, accents and their written-out forms (ue for ü), capital letters, hyphens, spaces and apostrophes. It counts as in step-7d. One function decides it (`isSameWriting` in `src/names.ts`), for the encyclopedia and for the spare for companies.
- NS8 "Similar spelling" is said only when letters stand against letters. With a number on one side of the difference (Super Bowl 40 and Super Bowl XL) the words are those of step-7d: "The name leads to".
- NS7 All 80 names with a recorded answer of the encyclopedia, judged by step-7d (`67c36dc`) and by the present code. The advice is the same for all. The text of the encyclopedia differs for three:

| Name | Step-7d | Now | Reason |
| --- | --- | --- | --- |
| Calibre | the name leads to Caliber | a similar spelling | two letters are swapped |
| Addidas | leads to Adidas, "In use" | a similar spelling, "Note" | one letter more |
| Colour | leads to the subject Color | a similar spelling | one letter more |

## How a service was chosen, in one line (`tests/chosen.test.ts`)
- CH1 Each tile says how many services the search offered, which one was taken, why, and how old the search was. All of it comes from the record.
- CH2 Where only one fits, it says so. A written-down route, a service left alone, a call that was not made and a failure are said too.
- CH3 Two searches made at two times keep a time each. A saved or a shared answer claims no search.
- TS1 Each sentence on when something was searched, saved or answered is true for a search that serves several websites or names, for one that another visitor's check had just begun, for a check that the page finishes by itself, and for a saved run that is opened later.
- TS2 Each sentence on why two names are the same, similar or lead to another is true for digits, Roman numerals, sizes, "and" and "&", accents and hyphens. The usual company service, its spare and the register use one rule. Where only the exact writing is looked at, the sentence says "exactly".
- TS3 "Failed", "refused", "was not asked" and "answered, but" are said only where the record of the run shows exactly that.
- TS4 Where a list of services is empty because some were taken out of it, the sentence names the one that was there and why it was not asked, and does not say that none was found.
- OR1 to OR3 (`tests/one-record.test.ts`) A check finished by a second request leaves one record. Whatever got no turn at first,
  for one name and two, no service is "not asked" for a question that was sent to it or that it answered, "answered
  instead" names only what that service answered, and every call that was sent is shown once.
- TS5 A check that the page finishes by a second request is one check. An answer of the first request is not called a saved one, and an answer that another check gave between the two is. All five are tables in `tests/true-sentences.test.ts`.
- CH7 "Before this check" is said only of a search made before the check began. One that another website or name of the same check had made is "during this check", and when both times read the same it is said once.
- CH4 In saved runs the age counts up to the day of the run, and old records are said in today's words.
- CH6 When our own route was taken, the line says why: the search failed, it did not answer in time, or it answered and nothing fitted.
- CH5 The page shows the line without a click, and each step stays in a fold below it.

## What ran, in sentences (`tests/ran-said.test.ts`)
- RS1 One plain sentence for each service that was asked: it answered, it failed and why and who answered instead, or its saved answer was used.
- RS2 Services that were not tried share one sentence for each reason, with their number. The numbers add up to all that were offered.
- RS3 No service and no fact is lost: the full list, now with the rank of each, is in the fold "All services offered".
- RS4 One service reads in the singular. A failure that we caused, a second try and a written-down route are said.
- ER1 (`tests/every-reason.test.ts`) In every recorded search each offered service is picked or has a reason in the record. A service in which the search found no route has that as its reason.
- ER2 The same for 3,000 made-up search answers, also for two searches put together, when one of them fails, and when only written-down routes are left.
- ER3 The page says that reason in a clause of its own, for one service and for several, and never as "it does not fit our questions".
- ER5 A service of which we could only not read the description is said to be that, alone and beside other reasons, and never "it does not fit our questions".
- ER4 A record saved before this keeps its sentence, "the record gives no reason".

## The spare for companies (`tests/company-spare.test.ts`)
Recorded on 31 December 2026: `tests/fixtures/company-search.json`.
- CS1 It is never asked when the usual service answered, also with none, and it stands last whatever place the router gives it.
- CS2 The usual service fails and the spare answers: Alphabet, Tidepool, Spotify and Marrow, each with the companies of exactly this name.
- CS3 Without the exact name (Everdell, an invented name) nobody holds it, the tile says that this service may miss companies, and the check counts as read in part. Such an answer is not kept.
- CS4 A page of the search itself, a profile, a deeper page or a part of a site is never a company's website. A near spelling is no holder.
- CS5 A refusal or an answer of another shape is a failure, never "none".
- CS6 The second call is counted before it is made. It is not made when the usual service only had to wait, or without enough time.
- CS7 The line in the tile claims no choice between the two.
- CS8 When the spare found nothing exact, the web is asked too, as after a failure: once, within the same count and limits, and rather by another service. With the exact name it is not asked.
- CS11 A usual service that had asked us to wait was not asked, and the tile and the reason say so. It is not called a failure.
- CS12 When the spare names no company at all, the reason still says that the usual service failed.
- CS10 When the usual service fails so late that one full wait for the spare (8 s) and one more paid call (5.5 s) do not surely fit, the web is asked at the same time as the spare, once. With time for both, it waits for the spare. Tested on a made-up clock in `tests/spare-time.test.ts`.
- CS9 Beside the code of step-7d (`67c36dc`) the visitor never sees less for Everdell, Basecamp, Tidepool, Alphabet, Marrow and Spotify.

## What the texts say of the search (`tests/last-resort-text.test.ts`)
- LR1 docs/DETAILS.md names every route that is written down in the code, for each need, and no other.
- LR2 No text says that the search picks a service: it offers them, and the first one that fits is called, a website's own service before all others.

## The replay of failures (`tests/replay.test.ts`)
- RP1 `npm run replay` runs without a key and without the network, and every line it writes says "recorded" with a date, or "made up".
- RP2 "recorded" stands only on a failure that a saved run holds with that date and that we did not cause. No key and no account is in it.
- RP3 What the visitor reads comes from the functions the page uses.

## The order of the lines in a tile (`tests/tile-order.test.ts`)
- TO1 The entry that decides the advice stands first, and a plain word or subject that is no holder stands last.
- TO2 In every tile the first line is the one that its label speaks of. TO3 What was not weighed keeps its order, and no line is lost.
- TO4 A project that is only made for the name comes after the one that has it. TO5 The page draws the tiles in this order.

## One search during every check (`tests/anew.test.ts`)
- AN1 A check makes one new search, for the free check whose plan is the oldest, never for the encyclopedia. Its answer chooses the call.
- AN2 When it is late, fails or is empty, the plan that was there is used, and the page says so. A late one serves the next visitor.
- AN3 Another service that is chosen is named, with the one before. One that needs a login is passed over.
- AN4 No paid call waits for it, and no price or count changes because of it.
- AN5 Two visitors at once make one search. AN6 Five names make one together, and the second time the page asks by itself makes none.
- AN7 It also runs with the limit used up and with the store closed.
- AN8 It is waited for at most 3 s, for the domains 1.5 s. None is made when the check searches anyway or has all answers saved.
- AN9 The page shows it in the tile of its check.
- AN10 After a quiet time the oldest plan is waited for in the same way, the others are used at once, and none is searched twice.
  AN11 The same in a comparison.

## A missing answer (`tests/missing.test.ts`)
- J30 A check that ends without an answer sends the router's search a new goal, for the missing fact. It names no service.
- J31 What it finds narrows the gap and never closes it. The advice stays careful and names the gap.
- J32 A website on the .com is told when the registrar is silent, and no website there never reads as free.
- J33 A service that just failed is not asked again, and at the limit no new question is asked.

## Saved run and README
- G1 Both saved runs are live runs with their date, name, calls and cost, and hold a failure and the
  switch to another service. In one nothing was made to fail and two sites answered through their own
  service. The other names exactly the service that we made fail.
- G2 They open without any call, and "Saved run, not live" stays in view.
- G3 A saved answer is never shown as a live one. The example only fills in the form.
- W1 Every line of code named in `README.md` or `docs/DETAILS.md` holds what is said of it.
- W2 The three numbers in both texts are in `docs/test-output.txt`.
- W5 That file holds exactly the tests there are. `scripts/update-readme-lines.ts` runs them, saves it and writes the number.
- W3 The table of the saved run in `docs/DETAILS.md` is what the file holds.
- W6 Every link inside the repository leads to a file that is there. W7 A section named with its file is in that file.
- W8 Nothing is left to be filled but the live address, the video and the proof.
- W4 `THIRD-PARTY.md` is up to date, and every package has an allowed licence.

## Limits and hosting
- H1 At a visitor's limit the free checks still run and the others say that they rest. Another visitor gets all. A
  visitor may have only so many new names checked; after that 429 with Retry-After, before any call.
- H2 A visitor's limit counts paid calls, second tries and second services included. Eight checks at once cannot pass it.
- H12 Comparisons and website searches leave a part of the day and of a visitor's share for plain names. A visitor without
  a share left takes no answer from another one who asks for the same name.
- H3 A name with saved answers always passes and makes no paid call.
- H4 Requests made by another website are refused. An agent and our own page pass.
- H5 A limit of 0 means none at all.
- H6 The credit count is written to a temporary file and renamed. A file that exists but
  cannot be read, or a count that cannot be written, stops paid calls.
- Q1 Ten restarts in one day stay inside the daily limit, with a file and with a store outside.
- Q2 A store emptied while the app runs closes paid calls at once and on every later day, also when it is emptied in the
  middle of a call. The app never writes the opening mark.
- Q3 Two calls at the same moment, from one process or from two, cannot both take the last credit.
- Q4 A store emptied and the app restarted: nothing is given. A person opens it with the number used, and it goes on.
- Q5 With a store that is down at the start, or silent, the free checks run, no paid call is made, and the page says why.
- Q6 The event has a limit of its own, over all days.
- Q7 A damaged file is left alone and stops paid calls.
- Q10 A store that goes down between two calls: the first is made, the second is not.
- Q11 Ten restarts in a row with the store down make no paid call at all. The old start allowance is gone everywhere.
- Q12 A count is opened once. After that only a higher number is taken. The command never prints the store's address.
- Q13 Fifty requests at the same moment with 5 calls left make 5.
- Q14 With `NODE_ENV=production` a file is no store. An address that cannot be read stops only paid calls.
- Q15 On one's own computer a missing, lost or damaged file closes paid calls. The page says that, and `/healthz` how to open them.
- Q16 `/healthz` stays a 200 and says in one field whether paid lookups rest. The saved runs open in every such state.
- Q17 The mark opens nothing without a whole number of 0 or more beside it, also when only the numbers are lost, at any
  step on the way to a call. Giving back never makes a number that was not there.
- Q18 A store that is emptied at any step of the opening never ends up open with too low a number. A lost number is
  reported, and the count is closed.
- Q19 Two people open at the same moment: the higher number stands and both are told it, in a store, a file and memory.
- Q20 The reason that ends last wins: event before day before visitor, on the page, in `/healthz` and in the API.
- Q21 `/healthz` answers within about a second with a slow or silent store, with a 200.
- Q22 A connection that goes silent without closing is replaced, while visitors ask and while nobody does. One that
  answers is kept.
- Q23 A folder that cannot be written closes paid calls, and `/healthz` says so.
- Q25 A call that is not made never lowers a number that a person has set since, nor today's count for one of yesterday.
- Q26 A lock file left behind is told by its name in `/healthz`, in the log and by the command. The page only says that
  the count is locked. A lock of a moment is no fault.
- Q28 A lock that a living process holds for longer is told as that, with the number of the process. Neither is ever deleted.
- Q27 A store that answers and refuses to count is told as that, and nobody is told to wait. Its own first word is in the
  log once, and no address.
- Q24 When the answer to the opening is late, the command says that it does not know. The store's address can be typed
  unseen and is never printed.
- By hand, `node tests/real-store.ts <path of valkey-server>`: the scripts, Q13, Q17, Q19, Q25 and Q27 in a real store.
- By hand, `node tests/real-store-app.ts <path of valkey-server>`: the whole app with a real store that is empty, loses its
  data, is silent or gone, and near each limit with one and two processes. What came out is in `docs/REAL-STORE.md`.
- Q8 A visitor's address is never in the store, and the count is forgotten within a day.
- Q9 When one counter is full, nothing is added to the others.
- H8 At the daily stop the free checks still run and the answer says which ones rest.
- H9 A visitor is told apart by the header the host sets, never by one a visitor can set.
- H11 A cache that cannot be read or written only makes a check slower. Answers stay in memory, and the
  log says once that they could not be written.
- H12 Only GET reaches a service. `/healthz` answers without asking any.

- LS1 to LS3 (`tests/settings.test.ts`) `render.yaml`, `.env.example`, `docs/DETAILS.md` and the code name the same limits, and the
  README and the page name none of them. The start command is `node` itself.
- CP1 to CP4 (`tests/com-page.test.ts`) A single name whose .com is held: the page there is read after the advice, with one paid call; never for a free .com or a comparison; nobody is asked when the
  companies check or the web check has something at exactly that address; the advice waits for none of it.
- CP5 to CP9 What is said: the title is quoted and no owner is claimed; another host is named; a page for sale, parked, empty, with an error, a login or a check for robots names nobody; the advice
  and the reasons stay; the record and the JSON answer have the call; hostile titles come as one line of text and cannot end the quotation.
- ND1 ND2 ND3 No sentence denies a page at the .com whose title has exactly this name: the headline, "Who holds it" and the web card change when its line comes, in the stream, in the JSON answer and in a saved
  one, also beside a failed check, a small use, a kind and the step; level, label, reasons and order stay. With any other title, or a page that was not read, parked or for sale, every sentence stays.
- ND4 ND5 ND6 ND8 The same for a page worth a look whose title is exactly this name, with and without the .com beside it. A title that says more than the name changes nothing.
- ND7 A website where our search found nothing, and another question found a page after all, does not say that there is none.
- ND9 In a real browser no sentence of the whole visible page denies such a page, live and from the saved answer (skipped where no Chromium is installed).
- CP22 CP23 Of a page at the .com that refused us, or did not work just then, we say that we did not see who is there; only 404 and 410 say that there is no page. A market's address is an offer, and so is a title that offers the domain, read widely at the name's own address; the titles of real firms stay.
- C5f (`tests/page-first.test.ts`) Of a page at the .com whose title is only "About" or "Home" we say that the title does not say who is there, and not that the page does not. Of one titled "Coming soon" we say that we did not see who is there.
- CP21 An offer and a refusal are read by one rule, whether the web search, a found website or the page at the .com shows them.
- CS1 to CS6 (`tests/com-seen.test.ts`) The line of the .com, the card of the domains and the headline never deny one another: the registrar saying free, held, unknown and nothing, each with a page of
  the name, one without it, an offer, a parked page, a refusal, an error, a 404 and no answer; streamed, not streamed, saved and in a real browser, also when the web search has met the page too. A .com
  that leads to another domain of the name, and a page met by the question about the kind, count as seen there. A .com that is not held is never opened, and no paid call is added.
- CP10 to CP14 and CP20 The money: 3 calls, 12 with the usual step, 2 at most for the page; it comes after the step and takes nothing from it; each limit, the count, the failures and the places, with nothing sent; the numbers in the details.
- CP15 to CP18 Services that never answer, an outage, a second visitor at the same time and later, one who leaves, and a name with two spellings.
- CP19 In a real browser at 1280 and 320 px (skipped where no Chromium is installed): the place is there with the advice, and the title is text.
- KQ1 to KQ5 (`tests/kind-question.test.ts`) The search for the question about the kind: its goals are made of the visitor's words, which are data and never code; odd signs and long kinds are refused before
  any search, other scripts work; it is new for each check and free; the router's ranking decides; the code host's route is passed over, unless nothing else fits; with no route nobody is asked; each service that was not asked has its reason.
- KQ6 to KQ11 The money: one paid call, 2 at most; none without a kind or in a comparison; after the websites, in the price of the step; 11 usually, 12 with the page at the .com, 14 at most when nothing fails, 2 + 15 + 2 when these fail; each limit, with nothing sent.
- KQ12 to KQ14 The advice does not wait for it; a search or a service that never answers ends within the time it is given and is said; an outage.
- KQ15 to KQ19 What the answer may do: only a page of exactly this name that says itself that it is of this kind; the advice changes only when it was read again and works; nothing found changes no word; what is known already is not told twice; hostile titles.
- KQ20, KQ21 The page can say what ran, never that Produck has a service for the kind; the stream and the whole JSON answer hold the same.
- KQ22 to KQ24 Two visitors at once, a saved answer, the page asking a second time by itself, and a visitor who goes on: nothing more is sent.
- KQ25, KQ26 In a real browser (skipped where no Chromium is installed): its own place under the advice, titles as text, another kind chosen meanwhile, what is known is marked in its tile, and a connection that breaks.
- LE1 to LE7 (`tests/edges.test.ts`) Call 110 and 111 of a day, 440 and 441 of the event, the 30 kept for plain names, and
  the step at each of these edges. With 45 the second and third name of a visitor get the step and the fourth does not. Two
  people behind one address share the 45. All visitors together get the step 7 times a day.
- SG1 and SG2 (`tests/stop.test.ts`) The app is started by the command in `render.yaml` and gets a SIGTERM while 5 paid calls
  are on their way: it ends with 0 and all are written down, also when the visitors have left.
- RL1 to RL7 (`tests/release-failed.test.ts`) The command that releases failed calls, with the file and with a stand-in for the
  outside store: 8 invented refusals close paid calls, and a release opens them for a running server at its next check. Restarts
  before, in between and after change nothing, and neither do two people or a failing call at the same moment. Paid counts stay as they
  are, each refusal of the command changes nothing, and nobody reaches it from the web.

- UC1 to UC5 (`tests/unchecked.test.ts`) Nothing can be asked, in five cases: no key, the key refused at the connection, the
  router's credits at 0, a router that never answers (on a made-up clock), a refusal inside the answer. For one name, three names and
  given websites, as JSON and on the page at 1280 and 375 px: the name could not be checked and nothing is said about it, no count
  with a zero, the reason once, no order for us, the saved result with its date in full under it, the reason once in the log, and
  `/healthz` not open. In the hanging case the check ends within its time, and what the free checks found stays.
- UC6 With one good answer everything reads as before. UC7 and UC8 `/healthz` says since when we are refused and is open again after the
  next good answer; it asks nobody and changes no count. UC9 Reasons that differ are each said once.
- OT1 to OT11 (`tests/outage.test.ts`) The router is down, over the real client and a stand-in: for everything, for all but the searches, only
  for paid calls, halfway through a check, for three names, for two visitors at once, up again after 30 and after 70 seconds. No outage counts for more than
  one failure, ten pauses in a row neither, a second outage after an answered call is a second one. Two instances or a restart send no burst. Each paid call
  still counts for the day. An error of one service keeps its second try and its spare.
- OT14 Only the first web search service hangs, for three names and then five more: the second one answers, no pause, no word about Produck on the page or in
  `/healthz`, rest at 8 failures with the true reason. OT15 All paid calls hang: a pause, the true sentence, one failure. OT16 Which time-outs speak for the router. OT17 When all hung and then only one goes on hanging, the pauses end by themselves.
- OT12 at 1280, 375 and 320 px and OT13 "Try again" in a real browser: pressed too early it sends nothing, says how long and moves nothing; then the
  full result comes while what was found stays, for one name, for a comparison, and when nothing at all had answered.
- FS1 to FS8 (`tests/first-screen.test.ts`) In a real browser. The form holds the name and the kind of the saved result beside it; Check opens that run
  with its date and asks nobody, any change makes a normal check, one press empties the form. Four samples open saved results with their date. At 375
  by 667 and 320 by 568 px the saved advice is on the first screen, and at every width, light and dark, nothing of the page appears late. A result has its
  three lines first, "taken" is said at no moment, each website stands once with its title as a title, no sentence stands twice, and a missing check is
  seen without a press. What a word means stands apart from the holders. When no line comes for 60 seconds the page says so and keeps what was found.
- FS9 (`tests/first-screen.test.ts`) Check, Enter and the live button do nothing before the script runs, held back for 3 seconds; then Check opens the saved run without a call.
  FS10 They also work when what the page loads later fails.
- SA1 to SA4 (`tests/server-away.test.ts`) In a real browser. When the server cannot be reached, or the connection breaks before anything was found, the
  message stands first and under it all that the first screen showed, each with its label and date, from what the page holds and without a request.
  A finding that came before the break stands alone. When the server is back the next check works as before. A refusal of the server looks as it did.
- NL1 to NL4 (`tests/not-loaded.test.ts`) In a real browser. When `/app.js` or a module it imports fails or never comes, the page says after 8 seconds under Check that it did not
  load fully, with a link that reloads it; until then the line is not read out, takes no focus and no click. It goes when the script comes late. On a normal
  load it is never shown and nothing moves. Without JavaScript another line stands there at once.
- CW11 (`tests/counted-words.test.ts`) With `HELD_BALANCE` at 0, 25, 50, 75, 100, 150 and 200, one test each: what is said of the lookups that are
  kept is true, and never more are kept than there are. CW12 A project with one star reads "1 star".
- NR1 to NR7 (`tests/not-read.test.ts`) A page that was found and that its site did not show us (any status but 2xx, 404 and 410, a robot check, "access
  denied", a sign-in page, an empty page) is told as found and not confirmed, on a chosen site and on one found for the kind, in the advice, the lines, a
  comparison and "What ran", and costs no more paid calls than a page that is gone. That one, and a page seen under another name, are told as before. A robot
  check in place of an entry of the encyclopedia, and a code search that ran out of time, do not say that there is none.
- DO1 to DO14 (`tests/domain-offer.test.ts`) A page that only offers a domain of the name, on the name's own address or elsewhere, is told as that. It counts as no
  use, the advice is "Look closer", and nothing says that the name or the address is free, also when the registrar said so: in the advice, the tiles, a
  comparison and a real browser. 13 titles of firms with broker, domain, sale or parked in them are no offers and keep the words they had.
  Neither are 9 titles of a site that is used, on the name's own address and elsewhere, and 25 more that count only on the first page of the name's own address, with the .com taken, not taken and not
  known, nor anything that only the text of a page says. When it is not said which domain is offered, the .com is told neither as offered nor as free. Only the domain that is
  named is told as offered, and not when a website was seen there.
- OA1 to OA3 (`tests/own-address.test.ts`) One table of the titles that either of two earlier versions knew as an offer or a refusal at the name's own address: each is one still, found by a search or opened by us. Shops, firms and news
  with such words, and names that are such words, stay. The wide reading is that of the first page there only; an address that leads to a market is an offer.
- OA4 to OA10 Streamed, not streamed and saved, the parts of an answer agree: offers and pages in doubt at the .com name nobody; an offer on a market's page, also with name and ending apart in its address or found only by
  a replacing question or the one about the kind, takes "free" and the price from the domain; one that names no ending is not certain; a website seen there goes before an offer and before a silent registrar; a sign-in page at a part of the site is
  not denied by the headline; an address with a hyphen is the name's own.
- OA13 OA14 A sign of the trade in domains beside the name ("Domain Brokers", "Premium domains", "Parked") is neither a holder nor a denial; a question whether the domain is for sale and a known market beside the name are an offer. Found by a search at
  .com and .io with every answer of the registrar, and opened by us: the address is never told as one that can be registered, and has no price. Real users of the name with a similar word stay holders.
- OA15 "name.com - name Resources and Information" at the own address is a parked page. In the table (OA1, OA2) also: the domain itself with a deal in any order is an offer; so is the address or the name itself for sale, lease or rent ("For sale: name.com", "name for sale"), and nothing told by "Cars for sale" or "homes for rent"; "Expired", "is available", "Get name.com" and "Name - For sale by owner" say too little and are found, not confirmed; "Lease a car", "Get the app" and "available on iOS" stay.
- OA16 A domain for lease or rent is told as "offers the domain", without "for sale", in the advice, the card, the line of the .com and the JSON answer. In the table also: the whole address with nothing beside it but words of trade, politeness and filler
  is an offer or in doubt, in seven languages, and never a holder ("name.com - Buy Now", "name.com te koop", "name.com - Price"); "Cars for sale", "Buy now, pay later" and "Winter sale" stay. "Name Login", "Password Protected Store" and "not available in your country" are found, not confirmed.
- OA17 A title from a search is cut to the 120 signs of one that we read ourselves, before it is read as an offer or a refusal; no offer or refusal is read from what was cut off, and 10,000 letters are read in under 50 ms. In the table also: a pair of deal words beside the name
  ("Buy & Sell", "An- und Verkauf") is found, not confirmed, while "Buy or lease this domain" stays an offer; the name in quotation marks, "listed for sale", "could be yours", "lease to own", "OBO" and "BIN" with a price, and a short set in Chinese, Japanese, Russian, Polish, Turkish, Swedish and Danish are offers; "name.com | Atom", "Unsupported region" and "Client Portal Login" are found, not confirmed. "Buy & Sell Used Cars" and "satılık daire" stay.
- OA18 Whether a page writes the name is decided on its whole title: when the name stands only behind the 120 signs, the page is a use and the full answer does not deny it.
- OA11 The same in a real browser (skipped where no Chromium is installed). OA12 The number of paid calls is as it was.
- ST1 to ST10 (`tests/seen-there.test.ts`) A domain at whose own address a page was seen is never told as one that can be registered: eight kinds of page, .com
  and .io, with the registrar saying free, held and nothing, in the verdict, the whole JSON answer, the lines sent while it runs, the longer names, a comparison, a
  saved run and a real browser. A search result at the name's own address whose title shows only a refusal is no holder and no use. No check makes more paid calls.
- LM1 to LM9 (`tests/list-page.test.ts`) The encyclopedia's list of meanings never stands after "Who holds it", with "(disambiguation)" in its title or without, alone and beside
  other holders, for one name, in a comparison, in the saved runs and in a real browser. Where it stood among the holders it keeps its link on a line of its own; where it did not, there is
  no such line. Alone, the line says that we name no holder and that the encyclopedia lists the name; below a headline that names a thing of the list only the second.
  A real page stays a holder. For names with a real page, with neither, or with a list that did not stand among the holders, the whole verdict is that of tag step-11a, to the letter (`tests/step-11a-verdicts.json`).
- SW1 to SW3 (`tests/saved-words.test.ts`) No file in `runs/` holds a derived sentence that the code of today would not write. An old one is found wherever it
  stands. `node scripts/rejudge-runs.ts` writes them again from the recorded answers, and no answer, time, date or number of calls changes.
- LT1 to LT7 (`tests/late-steps.test.ts`) The question about the kind and the page at the .com on a clock of ours: sent and answered on a slow day, and when the 18.5 s are used up, also after the step; at most 10 s more, all together, when they
  hang or are slow, side by side or one after the other; no more time while the router or a service is silent or paid calls are paused; a visitor who leaves; the advice at the same moment; each call counted once, none sent after the end.
- LT8 to LT11 UK Companies House on the same clock: an answer after 6 or 8 s is read with one paid call; one that never comes costs one, is said as not read, and ends within the 10 s; after an early failure a second call is made and read, after a late one none is sent;
  the question about the kind, the page at the .com and the .com registry are sent and answered all the same.
- WT1 (`tests/waiting.test.ts`) Three names before services that never answer take about 37 seconds, the number in DETAILS.md.
- TW1 to TW5 (`tests/title-words.test.ts`) A page of a company's own website is quoted by its title, and no text says from it what the
  company makes: line, table row, details, what is said early, saved runs, README and details. The saved runs are judged as by tag
  step-10, and the test lists every sort of firm that is not. A page without a title is not quoted.
- OP1 to OP7 (`tests/own-page.test.ts`) A company is a strong holder by a page of its own website only when that page names software:
  no online shop, brochure or job; another trade wins over an app; an API is a substance in medicines; a namesake's trade is not laid on a firm that says "software".
- CW1 to CW10 (`tests/counted-words.test.ts`) Every sentence that prints a count, with 0 and with 1. When nothing failed, the reason is
  how many limited lookups are kept and for what.

## Brand
- B1 The tokens are exactly those of `brand/BRAND.lock`, light and dark.
- B2 No colour is written outside the tokens file.
- B3 The highlight is only a fill, never text or a border.
- B4 Every text colour has a contrast of at least 4.5 on its grounds.

## Close names already in use (`tests/close-names.test.ts`)
- E1 What is close and what is not: 30 pairs. E2 Short names have none, or only doubled letters and the same sound.
- E3 "Ghosty" finds Ghostty, and "Ghostty" does not find itself. E6 At most 5, no ordinary word, no address of a person.
- E4 Nothing found, failed and not run are three different texts. E5 The advice never changes.
- E7 Saved runs keep their words. E8 No paid call, and at most two free ones. E9 The page at 1280 and 375 px.
- E11 A legal ending on the typed name makes no difference to its close names. A taken address goes by the spelling that was asked. A name that is hardly more than an ending finds no odd one.
- E12 A name of fewer than 4 letters without its legal ending ("Kik Ltd") says that we did not look for close names of “Kik”, and then no spelling was looked up.
- E13 A typed name is compared without its legal ending first, and then with its last words, as that of "Golden Spa" only looks like an ending. The name itself, however it is written, is never close, and "we saw no close name" is never said beside one.

## The parts of step 13 together (`tests/joined.test.ts`)
- D1 With the server away a saved example opens with its date from what the page holds, and so does the way back. One that was not loaded yet says so, and no live check starts.
- D2 The line for agents on the page has the address at which the page runs, and what it says works.
- D3 Above the folded tiles stands which service the search picked for each second source that answered in this run: two, one, none, and after another service stepped in.
- D4 `npm run ready-to-publish` names file and line of every place that is left to be filled, and is content when there is none.
- D5 The most paid calls of one press, before step 13 and now, printed and inside the limits of the code.
- D6 One whole press for Ghostty in the browser at 1280 and 375 px. D7 No sentence says what is no longer true.

## What the review of step 13 found (`tests/step-13-review.test.ts`)
- V1 With GLEIF failing and the UK register's answer saved, the page is whole after a reload, a second check, a kind button and sites by hand. So it is when any of the six tiles was drawn as failed.
- V2 A company is called gone only for the states that end one, in UK Companies House and in GLEIF. Any other wording leaves it registered.
- V3 An error, a robot check, a cut page or an odd answer is never told as none or as free, in all readers of registers and domains.
- V4 A name with an entity or with marks for bold, italic or code is matched. V5 The tile says why the service in our code was taken.
- V6 For each status, whether the same service is asked once more or the next one, as README and page say it. V7 Chosen sites without a page are named in view beside another finding.
- V8 The page "No results found" of UK Companies House is read as none, whole or as each service may give it; cut before that, with an error or beside a company it is not read. A company of that name stays one.
- V9 UK Companies House has none only when its page says nothing that the real one does not say: an unknown line, heading or title makes it not read. An error beside an answer of GLEIF, the registrar, the .com registry or a page service is never none, no entry or free.

## The registers and the domains on real answers (`tests/real-pages.test.ts`, `tests/fixtures/real`)
- RP1 Our step from html to text gives rows as the recorded services gave them. RP2 Found, RP3 ended and RP4 none at UK Companies House.
- RP5 Found, none and ended at GLEIF. RP6 Found and none at the .com registry. RP7 Free and held at the registrar.
- RP8 A whole check of a free name says that both registers have none. RP9 Liquidation is no end, dissolved is one, and no .com is called free by the registry.
- RP10 The page "No results found" as firecrawl really gave it on 1 January 2027 is read and told as none, and our own step writes it just so. From tavily and exa that page was not seen.
- RP11 RP12 The page with 20 results for Cascadia as firecrawl really gave it: the living company of this name is told as registered, the four dissolved ones as dissolved, and neither a previous name nor a longer name counts as this name. The exact sentences are in the test. RP13 The same answer after 7 seconds, in the browser: read with one paid call, and the verdict is that of a quick answer.
- RP14 On the same page "Cascadia" with each of six legal endings finds CASCADIAN LIMITED as a close name, and never CASCADIA LTD itself.
- RP15 The headline counts the living companies of both registers, on what both really answered about Cascadia in one live press: "so is 1 more" before the UK register is read, "so are 2 more" after it. One company in both counts once and a dissolved one never. Without a living one in GLEIF, or without the UK register, the line is as before.
- RP16 One British company counts once and is named once, also when one register writes "Limited" and the other "Ltd" or "Ltd.". The same words in another country, and a PLC beside a Ltd, stay two.
- RP17 RP18 "Who holds it" names the companies that the headline counts, from the same list and each with its own entry in its register: three for Cascadia, also in the browser at 1280 and 375. With many the first few are named, and "and N more registered companies with this name" makes up the rest. Two that are called alike have the country beside them. Saved runs keep their words.

## 6 API and page
- A1 `/api/check?name=` gives the whole answer as JSON.
- A2 A bad name gets 400; too many checks get 429 with Retry-After.
- A3 The page fills tile by tile and shows fetched text only as text.
- A4 The key is in no response and no file sent to the browser.
- A6 The verdict comes with the first strong holder, once, and says "still checking".
- A5 No sideways scrolling at 375 px. Looked at by hand in a real browser, with a script that is
  not in the repository, as a browser would be a large package.
