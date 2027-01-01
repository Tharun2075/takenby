# TakenBy: the details

For developers. The [README](../README.md) says what TakenBy does and shows one result.

Three numbers. The first is from the saved test output, [test-output.txt](test-output.txt), the others from
[the saved run](../runs/saved-run.json):

- **1178** automatic tests, and none fails
- **1 of 1** failed searches in the saved run was answered by another service (a refusal that we did
  not cause)
- **4** paid calls for that whole check, three chosen websites included

**For agents.** `/api/check?name=Marrow&places=github.com` answers in JSON: `verdict.advice` ("Take it", "Look closer" or
"Avoid"), `verdict.reason`, the one reason for it, `verdict.reasons`, all of them with a source for each, `places` (the
name on each chosen website), and `ran`, the record of every search and call.

**Close names.** For a single name, `followUps.close` lists at most 5 close names already in use, each with `name`, `source` and `link`
([src/close-names.ts](../src/close-names.ts)). They come from the answers that the check holds anyway, and from two free lookups after
everything else: a few spellings as .com addresses, and the same spellings among code projects. No limited lookup is used for it. They never
change the advice. When it failed or did not run, `state` is "failed" with the reason in `why`. A comparison does not look for them.

**Not checked:** similar names beyond those few, trademark registers, social media handles, the app stores' own lists, and who owns a domain. The page links
the official trademark searches of India, the United States and the European Union. India's search asks for a
one-time code, so we did not check it.

## How we used Produck

The server speaks to `https://agentic.tryproduck.com/mcp` with the official MCP SDK and uses
both tools, `search` and `execute`. Everything below is in the code at the line named, and a test
(`tests/readme.test.ts`) fails when a line moves.

### Search: which service, which route

There are twelve needs, each written as a goal in words and never with the name of a service
([src/needs.ts:154](../src/needs.ts#L154)). A website gets a goal made of its own address, "… : search by name", which
brings up a service of the site itself if there is one ([src/needs.ts:148](../src/needs.ts#L148)). One more is made of the kind of thing during a check, see "One more question about the
kind". A second goal, a web
search limited to chosen websites, is shared by all websites ([src/needs.ts:144](../src/needs.ts#L144)). The saved run is
older than this rule. Its goals for the three websites were worded differently, for replicate.com "find a machine
learning model by name on a model hub". For each goal
one `search` call does three things:

1. It asks `produck.search` for services, with the goal in two wordings ([src/planner.ts:81](../src/planner.ts#L81)).
2. It asks for the routes of each returned service that is open to us ([src/planner.ts:129](../src/planner.ts#L129)).
3. It reads the full description of each route we may call with `produck.getRoute` ([src/planner.ts:88](../src/planner.ts#L88)).

A route is chosen by what it takes and what it returns, not by the name of its service ([src/planner.ts:155](../src/planner.ts#L155)): we may
call it, it only reads, it takes what we can say ([src/needs.ts:45](../src/needs.ts#L45)), and its answer has the fields
we look for. Lists are read by their shape, a name and a link ([src/items.ts:43](../src/items.ts#L43)), so a service that
is nowhere in our code can be used. `tests/discovery.test.ts` shows it: another search answer gives another
call, with no change in the code.

The search offers the services, and we call the first one that fits, a website's own service before all others. For some checks only one does.

A few known routes are kept in the code as a last resort, by the name of their service ([src/needs.ts:90](../src/needs.ts#L90)):

| For | Kept in the code |
| --- | --- |
| domains and longer .com names | Vercel |
| company register | GLEIF |
| encyclopedia | Wikipedia, Exa, Firecrawl |
| its list of meanings | Wikipedia, Exa |
| companies | CompanyEnrich, and Exa as the spare |
| code projects, web mentions, the chosen websites, the search for websites | Exa, Tavily |
| details of a project | GitHub |
| second reading of a page | Firecrawl, Exa |
| pages of the UK register, the .com registry and GLEIF | Firecrawl |

Such a route is called only when the search gives no route that fits, or when every found one fails or rests, and the page labels it when it is
used. The new question, asked when a check has no answer, has no such route.

For a website, a service that belongs to it by its address comes first. Otherwise the router's ranking decides
([src/planner.ts:221](../src/planner.ts#L221)). The routes kept in the code come last ([src/planner.ts:433](../src/planner.ts#L433)).
The searches run when the server starts
([src/checker.ts:797](../src/checker.ts#L797)) and are kept for 10 minutes. After a quiet
time an older plan, of up to 6 hours, is used at once, and a new search runs for the next visitor. The page then names the
day and time of the old one. A plan for a website comes from two searches, and each is shown with its own time. Once a
route of a plan has failed or refused us, no later check uses that plan when it is older than 10 minutes.
While a check has to wait for its plans, "Now:" says so. The free calls begin as soon as their own plan is there,
but for the one check described next. The paid ones wait until everything is priced. A comparison waits for all its
plans, as its price is shown first.

When the plans for the domains, the company register and the code projects are there, one new search is made all the same,
for the one that was searched longest ago. Names that are compared share it. None is made when all three answers are saved,
or when the page asks a second time by itself. The check waits for it for at most 3 seconds, the domains
for 1.5, and not when at most one other check is still open. In time, its answer chooses the call. Otherwise the plan that
was there does, and an answer that comes later serves the next visitor. It costs no paid call, and no paid check waits for it. The tile says what came of it.

**What the router allows today** (recorded in `tests/fixtures/plans.json`): for github.com and wikipedia.org the
search returns the site's own service, and it answers us. For replicate.com it does too, but that service
refuses us with a 401. The page says for each website, in one sentence, what the search offered and what was
taken ([src/place-said.ts:34](../src/place-said.ts#L34)). For shops, package registries, app stores, launch sites, music and video nothing of the
site itself is open to us, so these places get a web search limited to the site. For the encyclopedia the search
ranks Wikipedia's own service first and also returns four others, two of which are next in line. When Wikipedia's service fails or asks for a
pause, a web search limited to wikipedia.org gives the entry with the start of its text. If that finds nothing, the
third loads the entry's ordinary page, because a search cannot prove that there is no entry. A page of the encyclopedia
that arrives cut short is asked for once more. A page found on a
website is read again by Firecrawl; if that fails, Exa is asked for a fresh copy of exactly that address. When Exa has
none, the page says that we do not know whether the link works. When the site itself refuses to show the page, or shows a robot
check, a sign-in page or nothing, no other service is asked, and the page is told as found and not confirmed. Domains, the company register and repository
details have one usable service each: there the search confirms the route and finds no other. Companies have one too, and a spare.

**The spare for companies.** CompanyEnrich is always asked first. Exa's `POST /search` with the category "company" is
asked only when CompanyEnrich fails or has asked us to wait, whatever place the router gives it, and never when CompanyEnrich answered, also not
when that answer was "none" ([src/needs.ts:113](../src/needs.ts#L113)). It is no second service of the same worth. It searches by meaning, and on
31 December 2026 it missed a company that CompanyEnrich has (Everdell). Exa itself marks this category as "legacy", so it
may be taken away; then the spare fails and the check is missing. Only a record whose company name is exactly the name counts.
Without one the check counts as read only in part, and the web is asked for a company of this name, as after a failure. When little time is left, both are asked at the same time. A profile page, a deeper page or a page of Exa's own is not shown as the company's website.
On that day seven plain wordings were tried, and one of them, "find a company by its name", offers both services:
CompanyEnrich first and Exa fifth. We search with that one and one more. The order between the two is ours, not a choice of the search.

**No second service of the same kind for domains and for the company register: we found none.** We looked on 31 December 2026 from 01:34 to 01:37 UTC. 55 services were listed, 27 of them
with a route that is open to a Produck key alone. We put 11 wordings to each of the 27, and 30 wordings to all. A search
shows at most 5 results, and 14 open routes were never seen (GitHub 2, OpenRouter 3, Vercel 9). So the sure route stays first for its own source, and each of the two checks
got a second source that a page service reads, chosen by the search ("Two checks with two sources each" below).

### The websites you choose

Apart from the two app stores and the talk sites there is no list of websites in the code; a test (`tests/naming.test.ts`, I3) looks for one. You type up to 5. For each
one, the router's search looks for a service of that website, and your name is searched there. A page there counts as a
use of the name when it has exactly that name and its link works. Alone it gives "Look closer", not "Avoid". What you say
you are naming is used for a free lookup in the encyclopedia, "Name (kind)".

### Execute: which answer starts which next call

Six checks and the chosen websites start at the same time ([src/checker.ts:353](../src/checker.ts#L353)):
domains, company register, encyclopedia, companies, code projects, web mentions. Then:

| This answer | starts this call |
| --- | --- |
| .com cannot be registered | prices for four variants, such as get- and -hq ([src/checker.ts:357](../src/checker.ts#L357)) |
| the .com of a single name cannot be registered, and neither the companies check nor the web check has anything at that address | the page there is read, after the advice and after the step that may follow ([src/checker.ts:450](../src/checker.ts#L450)) |
| the kind of thing is known, for a single name | the name and the kind, as one question to the web, after the advice and after the websites ([src/checker.ts:546](../src/checker.ts#L546)) |
| the encyclopedia has an entry | the page that lists all meanings of the word ([src/checker.ts:377](../src/checker.ts#L377)) |
| the encyclopedia's entry of that name is about something else, and there is no such list | entries titled with the name and a kind: the kind you typed, "Name (kind)", and "Name (software)", "(company)", "(app)", until one is found ([src/checker.ts:903](../src/checker.ts#L903)) |
| the encyclopedia answered, and you said what you are naming | the page titled with the name and your own words, "Name (your words)"; it counts only if its own text says that it is one ([src/checker.ts:918](../src/checker.ts#L918)) |
| a code project has exactly the name | its stars, last change and archived state ([src/checker.ts:391](../src/checker.ts#L391)) |
| a page for exactly the name on a chosen website | that page is read again, to see that the link works ([src/checker.ts:841](../src/checker.ts#L841)) |

Only a page on a chosen or found website that passes the last step may move the verdict ([src/place-rule.ts:18](../src/place-rule.ts#L18)), and a page that the question about the kind found, by the same rule.

### One more question about the kind

For a single name of which the kind is known: you typed it, or the first answers told it and the step below runs. Not for websites chosen
by hand without a kind, and not in a comparison.

- **A new search each time.** Its goals are made of the kind: "find a board game by its name" and "board game database"
  ([src/needs.ts:268](../src/needs.ts#L268)). It is free, is made during this check, and no saved search is used for it. Your words are data in it, never code,
  and at most 40 characters. With a typed kind it runs beside the six checks, else beside the search for websites. After 8 seconds nobody waits for it any more.
- **The router's ranking decides who is asked.** We tried 14 kinds: the search took 3.4 to 6 seconds and offered the same general services for
  every kind. So there is no special service for a kind, and the page does not say so. The code host's own search is passed over when the check of code projects has
  asked it, unless nothing else fits. No route is written down in our code for this. When none fits, nobody is asked, and the page says so.
- **One paid call,** for example "Kestrel" board game, and at most 2 with a second try, the next service, or the reading of one page that it found.
  It comes after the six checks and the websites, so it takes nothing that they could need, and leaves the part for plain names, the last 4 failures and
  2 of the 5 places to others.
- **It only adds.** A page counts when its title is exactly the name, its own title or text says that it is one of the kind, and it was read again and works.
  Then it is a use like a page on a website that was found, and may change the advice. Otherwise it is "worth a look", with the reason, and the
  advice stays. When its title is exactly the name, the headline says "apart from one worth a look". A list, a search or a page of meanings names no holder, and a page about the past never counts. What another check has told of, or another page of the same holder, is marked there and not told
  twice. "Nothing found" makes no name better.
- **It has time of its own:** at least 10 seconds from its start, shared with the page at the .com; see "A time limit for each part" below. When the search or the service did not answer in time, one line says that, and that it says nothing about the name.
- **A saved answer** to the same question, at most a day old, is used as it is. Then nothing is searched for it, and nothing is paid.

### Two checks with two sources each

The company register and the domains ask one sure source first, always through the same free service: GLEIF, and the registrar. For a single name, a second source is read for each after the advice,
as a page ([src/register.ts](../src/register.ts)), and [src/sources.ts](../src/sources.ts) puts both together. A comparison has the first sources only.

- **One need for all pages:** "load one page by url". A service that takes one address fits, and so does one that takes a list of addresses. The first one in the order of the search that can do it is asked. The question holds no name, so the order is the same for every name.
  On 1 January 2027 at 03:40 UTC the search gave notion, firecrawl, parallel, tavily, exa, spotify and jina; of these firecrawl, then tavily, then exa are open to us and can load a page ([the answer](../tests/fixtures/register-search.json)).
- **The company register** is answered when GLEIF or UK Companies House is. Both count the same. When GLEIF has a living company, the number in its line holds the living ones of both, and one that both have counts once, also when one writes "Limited" and the other "Ltd". "Who holds it" names the same companies, and gives the number of those that it does not name. What is missing is named, and "no company" is said only of a register that was read.
  Of UK Companies House one page of at most 20 results is read. Only a name that is exactly this one counts, without Ltd and the like; a previous name does not.
- **A company is called gone only when its register says so.** At UK Companies House that is dissolved, converted or closed, closed and removed; at GLEIF it is INACTIVE. Any other state, also an unknown or a missing one, leaves it registered. The line of a UK company can have a second part, as in "Incorporated on 23 July 1909 - Liquidation"; the page says it too, and only such an ended state in it ends the company. The .com registry has no such state for us: a domain with an entry is registered.
- **"None" is said only when the source itself says it, in an answer that is whole.** At UK Companies House that is its page of results with a line or heading of its own that there are none and no company beside it, or rows that are all whole without this name. Above its foot that page may hold only what the real one holds: any other line or heading, and any other title, means that it was not read. At GLEIF it is an empty list with the total 0 and nothing beside it that the real one does not have; at the .com registry a 404 with an empty body, which is how it answers for a domain that it does not have, and only when the page service reports that status for this very address. A domain can be registered only when the registrar says so for it, with its price. An error beside an answer, from the source or from the service that loaded the page, makes it no whole answer. Everything else could not be checked.
  An ended company is only a note. The address of a company is never kept or shown, as it can be a private home.
- **GLEIF once more:** only when its own service fails, the same question goes to GLEIF's public address through a page service, and the same reader reads it. This was not seen live yet. What cannot be read is a failure.
- **The domains:** when the registrar says that the .com cannot be registered, the .com registry at Verisign is asked too. The tile says that both agree, or what each says when they differ.
  A difference never makes a .com look free. When the registrar fails, the registry alone may say that the .com is registered, and nothing about other endings, so the check stays missing.
  A 404 with a page in it, an empty page without that status, and an answer that cannot be read are told as not read. Of the page services we know only from firecrawl that it reports the status; none was seen with such an empty 404. When the registrar says that the .com can be registered, the registry is not asked.
- **In the record:** the answer has `sources`, for both checks: each source, whether it answered, the service, its place in the order of the search and that whole order.
- **They are the first to be left out.** UK Companies House makes at most 2 paid calls, GLEIF as a page 1 and the registry 1, only when these are left beside the most that the question about the kind and the page at the .com may cost.
  They start a moment after those two and leave more places and more failures to others. The registry goes first, then GLEIF as a page, then UK Companies House.
- **One try of UK Companies House may take 9 seconds,** as its page is slow: one without a result took 4.0 seconds, as measured on 1 January 2027. For a fresh one with 20 results only the parts were measured: it was ready after about 4 seconds, and the way back took 1 to 2.7 more. So we work out about 5 to 7 seconds in all. It ends within 10 seconds of the start of the last steps, also when more is left.
  A second call is made only while 5.5 seconds are left for it. So a slow register costs one paid call, and one that fails early still gets a second. One try of the .com registry, or of GLEIF as a page, may take 4.5 seconds.

### Who is at the .com

For a single name whose .com cannot be registered, the page says who is there, as far as it can tell. A comparison does not.

- **From a check, when one knows it:** "The companies service lists X with this domain", or the title that the web search gives
  for a page at exactly this address ("www." makes no difference). Then nobody is asked.
- **Otherwise the page is opened,** with the same need as the second reading of a page, and quoted: 'kestrel.com opens a page
  titled "…"', or 'kestrel.com leads to example.com, a page titled "…"'. When a search service gave a copy, the line says so.
- **It claims no more.** A title proves no owner and no company. The advice and the order of names never change by it. When the
  title has exactly this name, no sentence of the result denies the page: the headline then says "no page with exactly this name was found, apart from the one at the .com". The
  .com stands under "Who holds it" only when the title has exactly this name.
- **What names nobody** is said as what it looks like: for sale, parked, without content yet, a login, a check for robots, a title
  that only says "Home" or the address ([src/com-page.ts:30](../src/com-page.ts#L30)). Offers and refusals are read by the same rules as for every
  page that was found ([src/domain-offer.ts:385](../src/domain-offer.ts#L385), [src/place-rule.ts:79](../src/place-rule.ts#L79)); only here it also counts where the address led to and which status it gave. On the
  first page of the name's own address a title is read widely: "Domain for sale", "Make an offer" or "Premium domain broker service" are offers there when nothing but the name or a market stands beside them.
  So is a title that speaks of the domain itself and of a sale, a lease or an auction in any order, that has nothing but the name or its address and "for sale", that asks whether it is for sale, or that names a known market such as Sedo beside the name. A title with the whole address and only words of a deal beside it ("name.com - Buy Now") is an offer, or in doubt when no clear word of an offer is in it. Two words of a deal and nothing else ("Buy & Sell") are in doubt too, because a real trade says that of itself. A title that speaks only of the trade in domains ("Domain Brokers", "Premium domains", "Parked"), or that says too little ("Expired", "Get name.com"), names nobody and is not denied:
  we quote it and say that it was not confirmed that somebody uses the name. "Fine lamps", "Insurance brokers" or "Parking garages" beside the name are a user of it like any other. These are lists of words of our own,
  in English, German, French and Spanish, those of a deal also in Italian, Portuguese and Dutch, and a few for a domain for sale in Chinese, Japanese, Russian, Polish, Turkish, Swedish and Danish, so a page may be taken for another sort. The title is quoted beside it, so you can see for yourself; of a longer one we read and quote the first 120 signs, and only whether it has the name is decided on all of it.
- **A page that did not let us in denies nobody.** When it refused us (401, 403, 407, 429, 451), did not work just then (5xx), is down for maintenance or gives another status, the line says so,
  and that we did not see who is there. Only 404 and 410 say that there is no page.
- **A page seen there is a page seen at that domain.** So the .com, and another domain of the name that it leads to, is never told as one that can be registered, by the one rule for
  every page. The same holds for a domain that any page of the check offers for sale; when that page does not say which ending it means, the .com is told as not certain ([src/seen-there.ts](../src/seen-there.ts)). A .com that answers 404 or 410, or does not answer, was not seen.
  When a page was read there in the last 24 hours and the registrar now says something else, the page is still told, and nobody is asked for it.
- **It comes last:** after the advice, the step and the question about the kind. When the most that this question and the page may cost is left, both run side by side. So it takes no paid call that one of them could need. It
  makes at most 2, second tries included, leaves the part for plain names, the last 4 failures and 2 of the 5 places to others, and shares the time of that
  question: at least 10 seconds from the start of the two. When it does not run, one line says why.

### Errors, sign-in and retries

**A real refusal, in the saved run.** For replicate.com the router's search returned Replicate's own search, labelled
open. It answered 401. Nobody caused that. The app did not knock again, asked the next service the search had
returned, and that one answered. [runs/saved-run.json](../runs/saved-run.json) holds both calls, and `/saved-run` shows
them. A failure that **we caused ourselves** is in a second run, labelled so; see below. The rules behind both:

- **Sign-in.** The key stays on the server and is sent only to the router ([src/mcp.ts:93](../src/mcp.ts#L93)).
  401, 402 and 403 mean "refused access" and are never tried again ([src/reliability.ts:118](../src/reliability.ts#L118)).
  GitHub's 403 "rate limit exceeded" is named as a rate limit ([src/router.ts:228](../src/router.ts#L228)).
- **Two layers.** The router can fail ([src/router.ts:69](../src/router.ts#L69)), and so can the service behind
  it, inside a good router answer ([src/router.ts:226](../src/router.ts#L226)). Both are read.
- **One retry**, only for 429, 5xx, a timeout or a broken connection
  ([src/reliability.ts:88](../src/reliability.ts#L88), [src/reliability.ts:145](../src/reliability.ts#L145)). Retry-After is
  respected; if it asks for more than 3 seconds we stop ([src/reliability.ts:220](../src/reliability.ts#L220)).
- **Next service.** After a timeout of a paid call there is no second try when it would leave no time for the next service. When a service still fails, the next one the search returned is used
  ([src/checker.ts:1080](../src/checker.ts#L1080)). Web, code and website searches have two or three, the
  encyclopedia has three, its list of meanings and the second reading of a page have two, companies have one and a spare, and the other needs have one.
- **A new question.** When a check still has no answer, the app asks the router's search for the missing fact in new
  words, and puts a new question to a service that has not just failed
  ([src/checker.ts:947](../src/checker.ts#L947)). Today that is a web search. What it finds narrows the gap and never
  closes it: the check still counts as missing, and the advice names it.
- **A time limit for each part.** The six checks, the websites and the places have 18.5 seconds. What has no answer by then is named as not checked. The time counts
  from the moment the routes are known. When the router gives no answer at all, waiting for the routes is part of it. A check of three names can take up to about 37 seconds
  when a service hangs: two names are checked at a time, and the third waits for its turn. The page itself stops waiting when no line has come for 60 seconds, says so, and keeps what was found.
  The step for websites, which the app begins by itself after the advice, has 18.5 seconds of its own. What comes last, the question about the kind and the page at the .com, has what is left of
  that time, and at least 10 seconds from its start, both together ([src/server.ts:534](../src/server.ts#L534)). So a single name takes about 28.5 seconds at most once the routes are known, and about 47 with the step. The advice stands before that and does not
  wait for it; only the JSON answer, which comes as one piece, does. No time is added while paid calls are paused, or when the router or a service behind it let its whole time pass in this check without an answer.
- **When nothing at all answers,** nothing was looked at, so nothing is said about the name: "NAME could not be checked now.
  This says nothing about the name." Then the reason, once. There is no advice, no kind to choose and no count, and the saved
  result of the first screen stands under it with its date. A comparison says it once for all names, and in the JSON answer
  `unchecked` holds both sentences while `label`, `advice` and `restsOn` are null ([src/unchecked.ts:16](../src/unchecked.ts#L16)). As soon
  as one check of a name has answered, the result reads as usual.
- **A pause when we are asked for one.** After a 429 a service is left alone for as long as it says, or for one
  minute, and the names that follow go to the next service at once ([src/checker.ts:1194](../src/checker.ts#L1194)). The page
  says so. Calls to the encyclopedia start a quarter of a second apart, and no question is sent twice in one check,
  unless its answer arrived cut short.
- **An answer cut short.** The encyclopedia is asked once more. If the page of meanings is cut again, only the part that
  arrived is used, and the page says which list is incomplete.
- **No winner while something is missing.** A comparison puts no name first while a check has no full answer, also when
  it is missing for every name.
- **Paid calls.** Each try is counted before it is sent, a second try too ([src/router.ts:154](../src/router.ts#L154)).
  Routes labelled `instant`, and all of a service we know to cost money, count as paid. We found nothing from
  Produck on what a `ready` route costs, so we count `public` and `ready` routes as unpaid by assumption.
- **No credits left at the router.** An answer with `out_of_credits` is not tried again, and every paid service rests
  ([src/reliability.ts:103](../src/reliability.ts#L103)). We never met one, so its test answers are written by hand.
- **Nothing hidden.** A failed check is named with its reason and never reads as "nothing found". When a later try or
  the next service gets no turn, or meets our own limit, the reason stays the failure before it
  ([src/reliability.ts:180](../src/reliability.ts#L180)).

### One saved real run

[runs/saved-run.json](../runs/saved-run.json) is the full record, and `/saved-run` shows it without any call. Name:
Marrow, with github.com, wikipedia.org and replicate.com, on 2026-12-30 at 17:56 UTC.
Verdict: Look closer. github.com, which you added, has a page for exactly this name, "marrow". All 6 checks answered. Cost: 4 paid calls. Nothing in it was made to fail.
A question that two parts share, such as the code search, was sent once.

| Part | Route | Answer | Paid |
| --- | --- | --- | --- |
| encyclopedia | `wikipedia:get:/page/summary/{title}` | 200 | 0 |
| domains | `vercel:post:/v1/registrar/domains/search` | 200 | 0 |
| variants | `vercel:post:/v1/registrar/domains/search` | 200 | 0 |
| legal | `gleif:get:/lei-records` | 200 | 0 |
| code | `github:get:/search/repositories` | 200 | 0 |
| meanings | `wikipedia:get:/page/html/{title}` | 200 | 0 |
| companies | `companyenrich:get:/v2/companies/autocomplete` | 200 | 1 |
| web | `tavily:post:/search` | 200 | 1 |
| github.com | `github:get:/search/repositories` | 200 | 0 |
| github.com, page read again | `firecrawl:post:/scrape` | 200 | 1 |
| wikipedia.org | `wikipedia:get:/page/summary/{title}` | 200 | 0 |
| replicate.com | `replicate:get:/search` | 401, by itself | 0 |
| replicate.com | `tavily:post:/search` | 200, in place of Replicate's own service | 1 |

**Different places, different services:** github.com and wikipedia.org answered through their own service,
because the router's search returned one. Replicate's own service refused our sign-in, so the next service
answered. In the file, one other person's account name is replaced by "(account left out)".

**A failure we caused.** [runs/caused-failure.json](../runs/caused-failure.json), at `/caused-failure`, is a run for the name
Tidepool where **we made Tavily fail on purpose** (`FAIL=tavily:500`), and it is labelled so. Tavily failed twice, and Exa
answered.

**A saved comparison** of three names, [runs/saved-comparison.json](../runs/saved-comparison.json), can be
read before a visitor checks a name. It took 7.7 seconds and 6 paid calls. It is labelled "Saved comparison, not live" with its date.

### Finding websites for the kind you name

When you say what you are naming, TakenBy looks for websites about it. It asks a web search three times, for example
for a board game called feather, willow and harbour. A website that comes up for at least two of the three words is
kept, three at most. The words come from a pool of ordinary words, never from the name being checked. When it finds none,
it says so. It does not find every website that matters. General talk sites
(reddit.com, quora.com, facebook.com, x.com and twitter.com) are not searched when they come up, because people write about
everything there; the page names them, and no other site moves up. One that you type is searched. When your words name an app
([src/app-stores.ts](../src/app-stores.ts)), the App Store and Google Play are two of the places, by a web search limited to
them. Their own search pages are never loaded.

- **"board game"**, with the name Everdell ([runs/one-kind.json](../runs/one-kind.json), 11 paid calls): it found
  boardgameguys.com, board-game-rules.com and boardgame.tips. It missed the largest site for board games,
  boardgamegeek.com, which came up for two words and lost its place because only three are kept
  ([NOTES.md](../NOTES.md), eighth session). Firecrawl ran into a timeout of 12 seconds in this run and answered on the
  second try. We did not cause it.
- **"python package"**, with the same name ([runs/other-kind.json](../runs/other-kind.json), 6 paid calls): it found pypi.org,
  piwheels.org and pypistats.org. An earlier try used the goal of the web check, for which Tavily was chosen. It
  led to github.io and a blog host, and to no package index. With a goal of its own, "find websites that list things of
  one kind", the router ranked Exa 4 of 9, the first one open to us and ahead of Tavily, and pypi.org came up.
- **Two more kinds**, not saved as runs, took 12.2 and 10.4 seconds and made 7 and 8 paid calls ([NOTES.md](../NOTES.md),
  ninth session).

### When a name is typed alone

One name, on the page, with no kind and no websites. After its six checks a step may follow by itself: the websites for
the kind of thing that already has the name are looked for, and then the name on three of them at most. One more question about the
kind follows, as told above.

**What it reads.** Only the answers of this check, or those kept from the last 24 hours, about a holder with exactly this
name: the short description of the encyclopedia's article, an item of its list of meanings, or the description of a code
project that begins with "a" or "an" ([src/known.ts:151](../src/known.ts#L151)). The kind is the noun that ends the phrase,
with the words before it, four at most. "Swedish audio streaming service" gives "audio streaming service". Words that only
say when, where, how big, how free or how good are left out. A word that belongs to the name of the thing stays: "fast food
restaurant chain". The lists are in `src/known-words.ts`, and none leads from a name, a service or a word to a kind.

**What the page says.** "On NAME, en.wikipedia.org says: “…”." The quote is the start of the source's own text as it stands there,
with a link to it. Then the page tells which words of it are searched with. So the sentence is true even when the words were read
wrongly. A screen reader is told it once.

**When it reads nothing.** Rather no kind than a wrong one. Nothing is read when

- a bracket stands before the noun: "a cat(1) clone";
- two nouns are joined by "and", "or" or a comma: "text editor and video game";
- the phrase was cut before a word that belongs to it: "easy to use", "company known for shoes", "alternative to find";
- the last word is no noun, or a project's last word is none that we know as something made, such as "smithy";
- the last word says little ("solution", "place", "clone", "project"), or says little without a word that tells what for:
  "software company", "unified framework", "Python library";
- the phrase holds two words that belong together and one of them would be cut off: "client side", "server-side", "fully cross
  platform";
- the last word says how it stands to another thing: "competitor", "rival", "game changer", "drop-in replacement";
- a word tells the state of the thing: "deprecated", "abandoned", "archived", "unmaintained", "discontinued", "fake";
- the years in it are closed: "Airline (1950-1987)". Only this reader takes them for an end;
- the text is in the past tense, only mentions the name, stands in another language, has over 12 words before its end, or holds
  quotation marks, markup or a request.

Then the page is as it was: six checks, and the buttons for a kind.

**The limits of this rule.** It knows forms of words and not what they mean. A word used as a picture, such as "brain" or "doctor",
cannot be told from the thing itself. A name with a small letter, or an adjective that is on no list, can stay in the kind. It
reads English only, and it misses many kinds that a person would see: in 875 public project descriptions it reads 56 and passes over
about 38 good ones. We tried it on texts it was not made with, 1,054 descriptions of projects and 790 of the encyclopedia. Of 70 and
535 kinds read, we judged 2 and about 9 to be wrong or to say nothing.

**Who is named first.** For a name typed alone, holders stand in this order. The headline names the first one, and the
others stay in the list ([src/verdict.ts:210](../src/verdict.ts#L210)).

1. The encyclopedia's own article under exactly this name, about something made or run that is still there.
2. The company on the name's .com.
3. A company with a page on its own domain whose title names software or an app, or that is documentation.
4. A code project with 1,000 stars or more, changed within the last year.
5. An article that only tells the year a thing came out, such as "1994 video game".
6. An item of the encyclopedia's list of meanings.
7. What only the web search found.
8. An article about something that ended, or of which the text only says what it was.

Without any strong holder, an article leads. The limits of this order: nobody measures how many people use a thing. A list does
not say how well known an item is, stars only count developers, and "still there" is what the text says. No source tells the
trade of a company on the .com, so when such a company leads, no step starts. A comparison, and a check with a kind or websites
of yours, keep the order they had.

**When two lead.** Two holders on the same step of the order with different kinds are both named, and nothing starts. When the
first one leads clearly, it starts for that one, and the other kind is named too. If the encyclopedia, the companies or the code
check has no full answer, a stronger holder may be hidden, so it starts only for number 1.

**What it does not do.** It never says what you are naming, and it does not fill in your words. It asks nothing of the six
checks again. It does not find websites for every kind, and when it finds none it says so. It changes the advice only when a
page with exactly this name is found, on one of the websites or by the question about the kind, and that page works. Then the page says once which one it was. The
JSON answer has no such step; only the page asks for it, with `step=1` on the streamed request.

**When you choose.** One press on another kind, or a new check, ends the step. The page takes no more lines of it, and the
server starts no more paid calls for it. A call that is on its way ends and is counted.

**What it costs.** A name alone makes 3 paid calls, or 5 when its .com cannot be registered. With the step it makes 7 to 14, or up to 16 with such a .com, when nothing fails:
3 searches for websites, 1 or 2 for each website, and 1 for the question about the kind, or 2 when a page that it found is opened. The search for websites never makes
more than 13, second tries included: 3 searches, 2 for each of 3 websites, and 4 more tries. The question adds 2 at most, the page at the .com 2, the UK register 2 and the .com registry 1.
So when only these fail, a name makes at most 2 + 15 + 2 + 3 = 22. The six checks can need more than 2 when their services fail, as before: with every paid call failing, a
stand-in counted 10 for them, and 26 in all before the second sources came. These add 3 at most, which makes 29. When GLEIF's own service fails as well, a stand-in counted 34, with the limit of failures lifted: 33 before, and GLEIF as a page. What is saved is not paid again. The step starts only when the 15 of the websites and the question are left beside the part that is
kept for plain names, for the day, the event and the visitor. It uses at most 3 of the 5 places, and never the last 4 of the 8 failures that fit
([src/purse.ts:71](../src/purse.ts#L71)). Otherwise the page says that these websites were not looked at, and why.

**How often.** A check with its step usually makes 12 paid calls. With the limits below, one visitor then gets the step for 2 new
names a day, and all visitors together for 6 a day and 33 in the whole event. A name that has too few left gets its six checks and no step, and the page says why.
When the .com cannot be registered each time, a check with its step usually makes 14 paid calls. Then it is 2 new names a day for one visitor,
and for all visitors together 5 a day and 29 in the whole event.

## Run it

Needs Node 22.18 or newer. New checks need a Produck API key.

```
npm ci
npm run open-count -- --used 0
PRODUCK_API_KEY=... npm start
```

The second line opens the count of paid calls, once. Without it only the free checks run.
Open http://localhost:3000. All settings are explained in `.env.example`.

- **What you are naming:** a few plain words, on the page or as `&kind=garden%20lamp`. See above.
- **Or choose the websites yourself:** up to 5, on the page or as `&places=etsy.com,pypi.org`.
  Most of them are looked up in a web search index, not in the site's own list, so "no page found" does
  not mean that nobody uses the name there. `PLACES_COUNT=off` keeps them out of the verdict.
- **Shortlist:** 2 to 5 names separated by commas, compared side by side. The page says how many
  paid calls that may use before it starts, and when it may be more. For agents: `/api/shortlist?names=Linear,Zuvaqen`, and
  `/api/shortlist/cost?names=…` for the cost alone.
- **Line by line:** with `Accept: application/x-ndjson` each result is sent as soon as it lands.

## Limits

- **Per visitor:** 45 paid calls in a UTC day (`VISITOR_CREDITS`), second tries included. A plain name makes 3, or 7 to 14
  with the step that may follow by itself, and 2 more when its .com cannot be registered; finding the websites for a new kind makes 3, each website 1, or 2 when its page is opened, and the question about the kind 1, or 2 when a page that it found is opened. A service that fails, or a check that has to wait and is
  asked again, may make it more. At the limit the free checks
  still run. Two people behind one address, as in one home or office, count as one visitor and share the 45. The address is
  never kept, only a keyed hash that is forgotten at midnight.
- **Per day and for the event:** 110 and 440 paid calls (`DAILY_CREDITS`, `EVENT_CREDITS`), each counted before
  it is made ([src/router.ts:154](../src/router.ts#L154)). 440 is the most: a lower credit balance at the router lowers it, as without credits no paid call
  goes through. At the stop the free checks still run, and the page says
  which ones rest and why.
- **A part is kept for plain names:** comparisons, website searches, the question about the kind, the page at the .com and the second sources stop 30 calls before the end of the day and of the
  event, and 10 before the end of a visitor's share (`PLAIN_CREDITS`, `VISITOR_PLAIN_CREDITS`). A plain name may use all of it.
- **A comparison that does not fit** runs its free checks for every name alike, and says what is missing.
- **At the same moment:** 5 paid calls for the whole app (`PAID_AT_ONCE`). More wait their turn within the time of
  their check. One that gets no turn is named as not checked, and does not count.
- **What had to wait is asked for once more**, by the page itself and without a press ([src/finish.ts:20](../src/finish.ts#L20)).
  The server allows it, with `mayFinish` in the answer, only when all that is missing was never sent because it had to
  wait, no call was refused or failed, and enough limited lookups are left. The page then sends the same request with
  `finish=1`, which counts like any other: each paid call, and one more of the new names a visitor may check a day. The
  answers that are there are used again. There is never a third time.
- **When the router is down, or several services behind it hang** (the router answers 5xx, cannot be reached, or three tries in a row time out that went to more than one service or to its search), no paid call is sent for
  60 seconds, whoever asks, also by another instance or after a restart. Then one goes first, and the others follow when it is answered.
  The page says that Produck or some of the services behind it did not answer and that this says nothing about the name, and shows a button "Try again" that asks only for
  what is missing. In those 60 seconds it sends nothing and says how long is left. All paid calls that one outage hits count as **one** failure in the
  next point, also the time-outs before it was clear; for the limits of the day, the event and the visitor each one still counts ([src/outage.ts:14](../src/outage.ts#L14)).
- **When one service hangs** and the others answer, that is no outage: each of its time-outs is a failure of its own, and the next service is asked.
- **After failures:** paid calls rest when 25 credits for each failure counted in the last 24 hours, for each call on its way and for the
  next one would be more than 200 (`HELD_BALANCE`), so after 8 failures. The page and `/healthz` name the number that is counted, and that an outage counts as one, so more
  lookups than that may have failed. We were told on 30 December 2026, about another team's account,
  that a paid call holds 25 credits until it is settled and a failed one for a day. We have not seen this ourselves,
  so this is only a precaution ([src/gate.ts:148](../src/gate.ts#L148)). When every one of these failures was a refusal (401, 402
  or 403, from a service or from the router), the page and `/healthz` say that we were refused. Only the running server knows
  that, so after a restart they only say how many failed.
- **To release failed calls by hand,** when a service refused us and works again: `npm run release-failed` lists them by hour, with
  `--store` for an outside store. With the hour, how many, who, why, the dashboard balance before and now, and the paid calls in between,
  it takes them out of this count and keeps a record. It refuses when the balance fell by more than those calls cost. No other count changes.
- **Companies stop earlier:** a call to the two companies services starts only when more than 2 of these failures are
  left, with the calls on their way counted. So when those services refuse everything, the web questions of the other
  names are still sent. The companies check then says that it was not asked, and why.
- **What we have to do is not told to a visitor.** The page and the JSON answer say what is missing and why. How to add the
  key or open the count stands in the server's log, once each time, and in `/healthz`.
- **What did not run is said first:** the result names those checks and the reason above everything else, and no
  name reads as free or without a match because of them.
- **Cost:** the limits count calls, not credits. We measured 0.5 credit per paid call on 30 December 2026. That is no
  published price.
- **New names:** the free services are shared by all, so one visitor may have 100 new names checked a day
  (`VISITOR_CHECKS`). After that the answer is a 429 with Retry-After; saved names still open.
- **At any of these stops** the page links the saved comparison and the saved full run, each with its date and "not
  live", and says when live checks start again, in the visitor's own time. When the router's credits are used up,
  or the limit for the event, or the store of counts is empty or away, nobody knows when, and the page says that.
- **Saved answers:** good answers are kept for 24 hours, cost nothing and always pass. Each shows the time it was made.
- Pages of other websites may not call the API. Programs and agents may.

## Host it

`render.yaml` holds the settings for a free Node service and a free Key Value store on Render. Nothing
deploys by itself, and we have not deployed it.

1. Create a Blueprint from this repository. When asked, type in `PRODUCK_API_KEY`.
   The start command is `node` itself and not `npm start`. When a host stops the app, npm ends before the paid calls on their
   way do, and those would never be written down. Started directly the app waits for them, for 20 seconds at most.
2. Open the count of paid calls. A new store is empty, and an empty store is closed: the app cannot tell a new one
   from one that lost its count. In the store's settings let your own address in, copy its external URL, and run on
   your computer `npm run open-count -- --used 0 --store`, with the number of paid calls made so far in place of 0.
   Paste the URL when it asks: it holds a password, so it is not shown and does not stay in the shell's history. If you
   know how many of the calls were made today, add `--today` and that number; otherwise all count for today. Then take
   your address out again. It refuses when a count is open, unless the number is higher.
   **Render may restart a free store at any time, and then everything in it is lost.** Paid calls then rest until a
   person does this step again.
3. Open `/healthz`; it answers `{"ok":true,"paidLookups":"open"}`. It asks only the store of counts, for one second at
   most. While paid lookups rest, or the store is slow, it stays a 200, and the field says `resting:` and why. When it
   says that the store refuses to count, waiting does not help: the server's log has the store's own word for it.
   It also says when the router's last answers were refusals (`refused:`, for the key, the plan or the credits) or when none
   came from it or from some of the services behind it (`no answer:`), why, and since when, until the next good answer ([src/heard.ts:51](../src/heard.ts#L51)). A good answer to a free
   call does not end a refusal that only paid calls met. This opens and closes no count, and no call is made for it. While the router is
   down, or several services behind it hang, it says `paused:`, since when, and when the next paid call goes first. A server that has just started knows it from its first searches.
4. Check the visitor's address. `ADDRESS_HEADER` is `cf-connecting-ip`, which Cloudflare sets in
   front of Render. Render does not document it and **we have not tried it there**. Do one new check
   from a computer and one from a phone on mobile data with `VISITOR_CREDITS=2`: both must be complete. If
   checks rest in the second, the header is missing and all visitors share one limit.

**The first visit after a rest is slow.** A free service sleeps after 15 minutes without visitors.
Render says waking takes about one minute and shows its own loading page meanwhile. A check in the
first seconds after that also waits for the route searches.

**A restart loses the disk**, and with it the saved answers. They only make a check slower and cost calls
again. The counts are kept outside, in the store at `COUNT_STORE_URL`, so ten restarts in a day stay inside the
daily limit. The router does not tell the real balance (we looked for a route, a tool and a header). So when
the store is empty or does not answer, no paid call is made, not one, and the page says why. The free checks and
the saved runs go on. We tested this with the real client against a small stand-in, and the counting against a real
Valkey store on our own computer, not on Render.

On your own computer the count is the file `.cache/credits.json`, for one server at a time. When it is lost or cannot be
read, no paid call is made. Look at it, move it away, and open the count again with the number already made. When a
program stopped while it was writing, `.cache/credits.json.lock` stays behind and no paid call is made either: the log and `/healthz`
name that file, and the page only says that the count is locked. Delete it if no other TakenBy is running; the count itself is whole. When
the process that made the file still runs, they say that instead, with the number of the process. We never delete the file ourselves. With `NODE_ENV=production` a file
is not used at all.

## Test it

`npm run check` runs the type checks and the tests. They use recorded answers, so they need no key
and cost no credits. To see a failure: `FAIL=gleif:500 npm start`. Services: vercel, gleif,
wikipedia, companyenrich, exa, tavily, firecrawl, github, and `search` for the router's own search.
Ways to fail: 500, slow, 429, empty, closed. It is off when `NODE_ENV=production`.

## Read more

[PLAN.md](../PLAN.md) has the design and the verdict rules, [CHECKS.md](../CHECKS.md) what is tested, and [NOTES.md](../NOTES.md) the live
calls made and what the router taught us.

MIT licence, see `LICENSE`. Other people's work and its licences: `THIRD-PARTY.md`.
