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
   and keeps those that fit. The plan is cached for 10 minutes. One of up
   to 6 hours is still used at once, and one new search, at most two side by side, runs in the background for the next
   visitor. If that one fails, the old plan stays, and the next search is after 10 minutes. A plan whose search or whose
   route failed is never used that long. One request keeps the plans it was priced with. One
   new search is made in each check all the same, and it may choose one free call. A written-down
   route is tried only after every found one has failed, and is shown as such.
2. **Checks.** Six run side by side through `execute`. Each can fail alone.
3. **Follow-ups.** They need an earlier answer: the top matching repository gives
   stars, last push and archived; a taken .com gives prices for variants.
4. **Rules.** Plain written rules give "No exact match found", Crowded or Avoid. No AI model.

Every need is a goal in words and never names a service. The router's ranking, merged from two
wordings, decides which service is tried first. The next one it returned is used on a failure.

A route fits when (`src/needs.ts`, `src/planner.ts`):

- we may call it, and it only reads: a GET, or a POST whose address ends in search, scrape, query,
  lookup or autocomplete, and in both cases without delete, remove, create, update or send as a word;
- its address holds no login, and for companies its path speaks of companies, organisations, businesses
  or firms, because the fields "name" and "domain" are common to many things;
- it takes what we can say (a search text, a website to stay on, a title …) and requires nothing else;
- the answer it describes has the content type and the fields we look for.

The name of its service plays no part. Lists are read by their shape, a name or title and a link
(`src/items.ts`), and our own rules then judge the exact name and the link. An answer in which nothing
is on the website asked about, or an encyclopedia page that never mentions the name, is a failure
("answered about something else"), and the next service is asked.

A website is asked for with a goal made of its own address, and with a second goal that all websites share.
There is no table of kinds or sites. A service whose address is on that website comes first. Without one, a web search limited to the website is used. github.com in the
code check is looked up in the same way.

| Need | Route found on 30 December 2026 | Time limit |
| --- | --- | --- |
| domains | vercel `POST /v1/registrar/domains/search` | 10 s |
| legal | gleif `GET /lei-records` | 6 s |
| encyclopedia | wikipedia `GET /page/summary/{title}`, then exa `POST /search` on en.wikipedia.org (8 s), then firecrawl `POST /scrape` (12 s) | 5 s |
| companies | companyenrich `GET /v2/companies/autocomplete` | 6 s |
| code | github `GET /search/repositories`, then tavily or exa `POST /search` on github.com only | 8 s |
| web | tavily or exa `POST /search` | 8 s |
| sites (optional) | exa, then tavily `POST /search`, three example searches side by side | 8 s |
| places (optional) | the site's own (github, wikipedia, replicate), else tavily or exa `POST /search`, one per website | 8 s |
| readback (follow-up) | firecrawl `POST /scrape`, then exa `POST /search` for a fresh copy of that address | 12 s |
| com (follow-up, a single name only) | the same as readback, on the first page of the name's own .com, after the advice and the step | 12 s |
| meanings (follow-up) | wikipedia `GET /page/html/{title}`, then the same search | 6 s |
| repo (follow-up) | github `GET /repos/{owner}/{repo}` | 4 s |

The router's search returns all of these for the same goal, behind Wikipedia's own service. One paid search
gives the entry, the other entries with this name and their list, so it answers both questions at once.

Domains, legal and repo have one usable service each on our key. There the search confirms the route and cannot choose. Companies have one too, and a spare for when it fails: exa `POST /search` with the category "company" (8 s). Routes that do not fit are listed with why.

Each tile shows how its answer was found: the services the search returned, the
route picked and why, and every try with its wait. It is drawn only from the
record of that run, so a kept plan or a saved answer is named as one.

## What we learned from the router

- An answer has an outer `error` and an inner `status`. Both are checked.
- Vercel's `available: false` means the registrar will not register the domain now. We
  say "cannot be registered", never "taken": its schema says that `false` also covers
  "its availability could not be confirmed". The page says this under Domains.
- The router tells the balance of credits nowhere: no route, no tool and no header.
- CompanyEnrich autocomplete matches the start of a **domain**, not a company
  name, so results are kept only when the name or domain label is equal.
- An invented .in name also comes back as not available, so .in is not asked and is shown as
  "not checked".
- .ai prices are for 2 years. The number of years is always shown.
- CompanyEnrich answers `{companies: […]}` although its schema says `items`.
- The router adds 1 to 2 seconds to each call. CompanyEnrich needs about 1.4 s
  itself, so its limit is 6 s: a limit of 2.5 s would often cut off a paid call.
- GLEIF's name filter finds names *containing* the word. Only equal names, after
  removing legal endings such as Inc or GmbH, count as holders.

## Meanings: who the encyclopedia lists

If the plain page is a list of meanings, that list is read. If it is about one subject,
`{name}_(disambiguation)` is tried once; "not found" there is normal.

- The page is parsed with parse5 (MIT). Only its text is used. A link is kept only if it
  is the item's own link to a page of the encyclopedia. We never open it.
- An item counts if it begins with the exact name and calls itself a company, software,
  product, service or brand. We read the noun it uses: "a hard disk manufacturer" is a
  manufacturer; "a software paradigm" is a paradigm and holds no name. The heading
  above it only helps where the item does not say. No product name is in the code.
- Software, internet and technology come first, then exact names. The tile shows five
  and says how many more there are.
- Clash: a technology holder, or any company or product with exactly this name, unless
  the text calls it former or gives it a date. Those are notes. A founding or release
  year ("founded in 2009") is not such a date. We never claim that a holder is active.
- An entry whose text we read is judged by two questions (`src/former.ts`). Does its description or text say that it ended
  ("until 2012", "it closed in 2015", "defunct", "renamed")? Then it is former. Does the text say only "Name was a …", with no
  word on an end and none that it is still there? Then nobody can tell: the advice is "Look closer", the description is
  quoted, and it is called neither former nor "already" one. Signs of both leave it open too. "That was …" is an end only
  when the next word says so: "that was closed", and not "that was based on a novel". Words count only when they are
  about the thing itself, not about its shop, its rival or the story it tells. A title that was lost ("the largest shop until
  2012") is no end. Under the bare name a widely known firm stays one to avoid when it is gone, as "already well known".
- A listed holder whose own page the web search found too is one strong holder, not two.
- Other trades under a longer name ("Name Foods") are in the tile, and only counted in
  the verdict.
- Wikipedia limits requests, so one check of a plain name in one spelling asks it twice in most cases, with one retry on the
  second. If the list cannot be read, the check counts as missing and the best verdict is not given.
- A redirect is not followed, as that would be a third request.
- **An answer that was cut short** (the router says so) is asked for once more, when the route is free. If the list is
  cut again, or the second try fails, the parts that arrived are used for what they do show: only whole items, and only
  when the title at the start is the list we asked for. The tile and the verdict name the incomplete list, the check
  counts as missing, and the part is not saved. An incomplete list never means that nobody is listed.
- **"Name (kind)":** when the visitor says what is being named, the page under that title is asked for too, with the
  visitor's own words as one of the kind in small letters (`titleKinds` in `src/kind.ts`). It counts as a strong holder of
  the same kind only when its title is still exactly this name and its description or first sentence says itself that
  it is one (`saysItIs`). A title that leads elsewhere is told and does not count; if it leads to a list of meanings,
  the visitor is sent there. "Not found" means only that there is no page under that title. It is asked for only by a
  free route, never through a paid second way, and not when the bare name's entry says already that it is one. So a check
  with a kind asks Wikipedia one time more, and one more again when the first title has no page and the words may be
  written in two ways ("stories", "lamps", "APP"); a failed request has its one retry.
  A page that could not be read leaves the check open, also beside a strong holder: it cannot make that name better, but
  it can change which name comes first.
- **It is the last lookup of all**, in a comparison after those of every name. Wikipedia limits requests, so asked for
  earlier it could use up what another lookup needs, and send that one to a paid service. A 429 to it is remembered
  apart (`#pausedExtras` in `src/checker.ts`) and keeps back only other pages of this sort. What this cannot rule out:
  two visitors at the same moment share Wikipedia's limit, so one visitor's last page may still take a request that the
  other one's lookup needed.
- **What is read whole:** only pages of meanings, which were 5,000 to 80,000 characters. For a name with one subject the
  app asks for the short summary (about 2,000 characters) and for "Name (disambiguation)", whose "not found" is
  small. The long article itself is never asked for, so there was no smaller call to change to.

**The second way** (`src/entry-search.ts`) is a web search limited to en.wikipedia.org that returns the start
of each page as text. An entry is taken only from its own address, when its title is exactly the name. Other
entries with the name in their title, and the items of the list of meanings, go through the same rules as
above. Finding nothing is a failure, because a search cannot prove that there is no entry. If the list was
not found, or only its first 5,000 characters came, the check counts as missing, also beside a strong holder.

**The third way** (`loadedWiki` in `src/readers.ts`) loads the entry's ordinary page and reads its title, short
description, first paragraph and the box that marks a list. "No entry" is only the encyclopedia's own 404
under the title we asked for. Another site, no final address, another status, a page without a paragraph, or
an entry that never mentions the name is a failure. It is not used for the list of meanings, which the
encyclopedia refused to the loading service (403).

**Asking less.** After a 429 a service is left alone for as long as it says, or for one minute, and the next one
is asked at once. If that one fails too, or no paid calls are left, the first is asked after all. Calls to the
encyclopedia start 250 ms apart over all checks. The same question is sent once in a check, also when the
visitor chose wikipedia.org. A page with several meanings still takes two requests, because the encyclopedia's
short answer does not hold the list.

## What are you naming?

The visitor's own words decide which websites are searched. Rules in `src/kind.ts` and `src/sites.ts`:

- At most 40 characters: letters, digits, spaces and simple punctuation. Anything else is refused before any call.
- A web search is asked for "<kind> called <word>" with three ordinary words, never with the visitor's name.
  A website that comes up for two of the three is kept, best first, at most 3 for one name and 2 in a comparison.
- Where only parts of a website came up (one.host.example, two.host.example), all three words must lead to it. Two
  unrelated pages can stand on one host of other people's pages.
- Left out: the encyclopedia, the code host of the code check, the websites of the services our checks use, and
  everything a typed website would be refused for. No other website is excluded, because that would be a list.
- One lost search leaves two, and both must then agree. Two lost searches are a failure, and it is said.
- Kept for a day per kind, only when all three searches answered and a website was found.
- Websites chosen by hand win. Then nothing is looked for.
- A page on a found website whose title is exactly the name, and whose link works, is a strong holder and comes
  first. "Already lists a <kind> called" needs the kind in the title or the address; otherwise "has a page titled".
  What may stand beside the name in a title: the site's name, the words of the kind, small words, a year, and
  what stands in that site's other titles too. A longer or unclear title is a note.
- The name with **one** of the kind behind it ("Name Kind", "Name Kind - Buy") is a class of its own (`isNameWithKind`), for
  found websites and for those chosen by hand. "Quicksand Font" is a font of that name and "Green Tea" is not a tea called
  Green, and the title does not tell which. So the page quotes the title and asks the visitor to look. The advice is
  then never "take it", and never "avoid" because of it. The visitor's own word counts letter for letter, whatever it
  ends in: "Name Lens" for a lens, "Name News" for news.
- The name, a separator, and the kind in the form for **several** ("Lisbon | Hotels") is quoted in the same way. It may be
  the part of a shop where the page stands. One of the kind there ("Name | Font") still says that the thing is one.
- Where the kind has one form for one and several ("Name | Series", "Name - Software", "Name | Music") it is quoted too. The
  thing is one of the kind only when the title says so ("Name (TV series)", "Name, a series") or the page's own text in the
  search result does ("Name is a crime series"). Read from the endings -series, -species, -ware and -wear, and from a list in
  `src/kind.ts` of words of the language that are not counted, such as music, furniture and sheep. No sentence puts "a"
  before such a word. "Name | Glass" says that it is a glass, as several would be glasses.
- The name with **several** of the kind behind it ("Paris Hotels" for a hotel) is a list. It is a page that mentions the name.
- None of these is exact, so none starts the second, paid reading that an exact title starts.
- A page that has the name in it, but of which we are not sure, is never told as "no page": the visitor is sent to it.

- What is said about the search on these websites is what really ran: which name was searched where, and why not.
- When the encyclopedia's article is not plainly one of the kind, its line says that it is an article about this or that,
  so that it does not read as a finding about the kind. "Something else than a <kind>" is said only when it is
  proven: the encyclopedia has another page of its own for the name and the kind. The words of a description prove nothing:
  "typeface from a font foundry" is a font.

## The first answers decide what is searched next

One name, typed on the page with no kind and no websites. When its six checks are done, a **step** may follow by itself.

- **Rule for the kind** (`src/known.ts`). Read is only the description or trade that a live answer of this check gives of a
  holder with exactly this name: the encyclopedia's article, an item of its list, or a code project that says "a …". The kind is
  the noun that ends the phrase, with the words before it. The phrase ends before "for", "by", "that" and the like. Words that
  only say when, where, how big or how good are left out. Rather no kind than a wrong one. Unclear is: two nouns joined by
  "and", "or" or a comma, a bracket before the noun, a phrase cut inside ("easy to use"), a last word that says little
  ("solution", "place"), a noun with "of" behind it, a general noun alone or with praise only ("company", "unified framework"),
  the past tense, pronouns and other small words, another language, signs that a kind may not hold, over 12 words.
- **Rule for the strongest holder** (`src/verdict.ts`), from the surest down: 1. the encyclopedia's own article under the bare name
  about something that is there, 2. the company on the name's .com, 3. a company with a page on its own domain whose title names software or an app, or that is documentation, 4. a code
  project with 1,000 stars or more, changed within a year, 5. an article that only tells the year a thing came out, 6. an item of the
  encyclopedia's list, 7. what only the web search found, 8. an article about what ended or only was. With no strong holder an article
  leads too. Limits: a list does not say how widely known an item is, stars only count developers, and "there" is what the text says.
- The step reads the leading holder only. If two stand on the same rung with different kinds, both are told and nothing starts. A
  second kind on a lower rung is told too. If the leader's words are unclear, or it is a company, the page stays as today.
- **Flow.** The page asks with `step=1`; other callers never get a step. The stream sends the usual lines and `done`, then those of the
  step: the search for websites, the name on at most 3 of them, and a last line with the advice after it. A check that the page may
  finish has no step in its first answer, only in the second. When the page goes away or another kind is pressed, the
  stream is closed and the server sends no more paid calls for it.
- **Highest cost**, worked out before the start: 3 searches + 3 websites x (1 search + 1 page read again) + 4 more tries = 13 paid
  calls, less what is saved. The step's purse counts and stops there. The question about the kind comes behind it with 2 more at most, and then the page at the .com with 2. The step does not start with less than 13 + 2 left before the part
  kept for plain names. It never uses the last 4 failures of the 25-credit hold, and leaves 2 of the 5 places to others.

- **One more question about the kind**, for a single name of which the kind is known. A new search of the router, never a saved one, with goals made of the kind;
  then the name in quotes and the kind to the service it ranks first, of those that can be called. Nothing is written down for it. It adds uses and takes nothing away. 2 paid
  calls at most, after the websites. Rules in `src/kind-question.ts`, `kindPages` in `src/readers.ts` and `src/verdict.ts`.

**INTENDED CHANGES** against `finish-9`:

| Case | `finish-9` | Now |
| --- | --- | --- |
| One name on the page, leading holder with clear words | six checks | the same, then the step: 4 to 11 more paid calls when nothing fails, with the question about the kind, 15 at most. Since step 13 also the second sources, 3 at most when GLEIF answers |
| The same, and too few lookups are left for it | six checks | also says that the websites were not looked at, and why |
| Two leading holders of different kinds | one is named | also names both kinds |
| The step finds a page with exactly this name (Everdell) | Look closer | Avoid, and the page says what changed it |
| Fathom: an item of the list, and a living project with 8,037 stars | the item leads | the project leads, the item stands under it |
| Everdell: an article "2018 board game", a company on .co.uk | the company leads | the article leads, the company stands under it |
| An article about something that is there, and stronger marks elsewhere | the .com company or the project leads | the article leads |
| An article about something that ended, and a living strong holder | the article leads | the living one leads |

Unchanged: comparisons, a kind or websites given by the visitor, saved runs, examples, the JSON answers but for the order of holders.

## Who is at the .com

A single name whose .com cannot be registered. `src/com-page.ts` holds the rules, `Checker.comPage` the call, `src/server.ts` the order.

- **Source:** a company of the companies check on exactly that domain, then a web result on it whose title says something, then a saved
  reading, then one new reading. The first three stand in the answer with the advice. For the last the answer has `reading`, and a line `com`
  follows it in the stream. The JSON answer waits for it and has it in `followUps.com`.
- **Order:** advice, step, page. A check that the page may finish has it only in the second answer.
- **Purse:** the one of the step with 2 calls at most, counted as larger work. It starts only when 2 are left beside the part for plain names.
- **Time:** what is left of the time of the check from the request on, or of the step when one ran before it, and at least 10 seconds (`LATE_MS`), shared with the question about the kind.
- **Rule for the title:** one line of text, 120 signs at most, no hidden signs, no quotation marks like ours. It names nobody when the status is not 2xx, when it led to a seller of domains, or when a part of it looks like a page for sale, parked, without content, an error, a login or a check
  for robots. It never enters the level or the reasons, and in the headline only as "apart from the one at the .com", so that nothing there denies it.

## Names with "&", and reasons

- A company's name may hold "&", so the company is asked for by its name as typed. A company written with "and" is the
  same name. A domain cannot hold it, so two spellings are asked for in one call, with "and" and with nothing, and the
  page names them. Either .com that is gone is a finding, and an ending counts once.
- Any other lost letter or sign makes another name, so no domain and no company is looked up.
- A reason is told in full once on the page (`src/told.ts`): everything that is missing for it stands beside it, and tiles
  and table cells only point there. When another reason stands between, "above" would mean the wrong one, so the reason
  is written again, without what follows from it.
- A page that could not be read again is told beside the advice, and among the reasons with the cause. Its own tile only
  says that it was not confirmed.

## Or choose the websites yourself

A visitor can choose up to 5 websites to look at, behind a fold. A user asked another name checker
for this on Hacker News (item 37315942).

- The service is found with a live router search, like every other need, and is asked for
  the name on that one website. If it fails, the next one is asked.
- One search per place. We first tried one search for all places: in a recorded test
  two of five places were pushed out by busier ones (see NOTES.md).
- A page counts only if the name is a whole word in its title or address, and its
  host is the place or a part of it. The place's own name in the address is ignored.
- Results say "page found", "no page found" or "could not check". The words free and
  available are never used, because this is a search index and not the site's list.
- A found page is a clash only if it is about exactly this name **and** it was read again,
  answered, is still on that site and carries exactly the name. A similar name, a dead link or
  a page that only mentions the word is a note. The rule is in `src/place-rule.ts` and
  `PLACES_COUNT=off` turns it off. "No page found" adds nothing, so it cannot improve the verdict.
- Only 404 and 410 say that a page is gone, and only a page that we saw can carry another name. Any other status that is not
  2xx, a robot check, "access denied", a sign-in page, an empty page, a mere question about cookies and one titled with nothing but its site mean that we could not read it. Then it is told as
  found and not confirmed, with the reason, and no other service is asked for it.
- The places come first in the result. Without opening anything each one says in one sentence what the
  search offered, what was taken and why, and any switch (`src/place-said.ts`, `how` in the JSON answer).
  Below it stand the goal, the services returned and the calls.
- Only plain site names are accepted. The page and the server check them with the same
  code, `src/places.ts`. Our server never opens these sites. A service of the router reads
  the found page again.
- Try again asks only for what failed, because good answers are saved.

## What a visitor reads

The verdict below is a grade by which names are compared (`label` in the JSON answer). A person reads advice made
from it, one reason, and everything else under it in normal size (`advice`, `reason` and `rest`):

- **Avoid** for the grade Avoid. The reason is the strongest holder.
- **Take it** for "No exact match found", when no chosen or found website failed either. Beside it stands that trademark
  registers and some similar names were not checked.
- **Look closer** for all else. The reason is the leading holder, the one use found, the domain that is gone, or the
  check that could not be done.

These three are values for programs. A person reads `shown` and `line`: "Avoid", "Look closer", or, when no exact page was
found, "No exact page found". That stands as a sentence of its own only when all six checks and every website answered.
Otherwise what is missing is named in the same sentence: "No exact page found, but companies were not checked." So is a lost
search for websites: "…, but 1 of the 3 searches for websites got no answer." The advice is then not "Take it". Nobody is
told to take a name, and no name is called free; a domain "can be registered". A page that was found and only mentions the
name, or could not be read again, is named there too, so it is never denied.

Of a domain the page says in one word what the registrar answered, from the first line to the last card: it "can be registered" or it
"cannot be registered". When a website is known there (a company record, or a page the web check found on it), "and has a website" stands
beside it. Only without one the page explains the doubt in "cannot be registered".

Under the advice of one name stand three lines first: who holds it, each once with its source; what we could not check; and what to do
next. They come with the verdict as `lines`. The encyclopedia's list of meanings holds no name, whatever its title: where an item of it without a page of its own would
put it among other holders, it stands on a line of its own below them (`listed`). When nothing else was found the first line says that we name no holder and that the
encyclopedia lists the name, with the link; when the headline names a thing of that list, only the latter. The box says a thing short, the card in full: the reason why a check is missing stands in
its card. No sentence stands twice. A remark that is only the meaning of a word (`meaning` in the JSON answer) stands under the
holders, apart from them. A page's title is quoted as a title, and each website of the web check has one line.

Left to the tile of its check, and out of the reasons: a holder with a longer name, a register read only in part, a page
on a website that does not count, and, beside a strong holder, every remark and every code project that is not strong.

## Verdict rules

Strong clash, each with exactly this name:

- A page on a website found for the visitor's own words, under the rule above. It comes first.
- The encyclopedia's main entry for the name is an organisation or product, in any trade.
  Whoever has the main article is known widely.
- The encyclopedia lists a technology or software holder that is not a game and not former.
- The encyclopedia's only entry titled with the name and its kind, in any trade. When the plain entry is about another
  subject and there is no list of meanings, "Name (software)", "Name (company)" and "Name (app)" are looked up, one
  after the other, until one is found. "(service)" and "(brand)" are not asked, to spare the encyclopedia's shared
  limit. In a list of several meanings only software and technology are strong, as before.
- Three facts together: the encyclopedia has an entry of exactly this name about something that somebody makes or runs,
  an active registered firm has exactly this name, and the .com cannot be registered. The entry may be the main one, or
  one in the list of meanings about a current company, service or product in any trade. A word, a place, a person, a
  game, a former holder, or a thing that only stands under a heading such as "Business" does not count. The three make
  one holder at most, and the page says that we do not know whether they belong to the same owner.
- The web search found an encyclopedia entry whose title says software, such as "Name (app)", or "Name (company)"
  when a company is also on the name's own .com. A copy of the encyclopedia on another host counts the same.
- A company on the name's own .com, and at least 3 separate websites with a product or company page for the name, one
  of them a list of products.
- A living repository with 1,000 or more stars.
- A company on the name's own domain, whatever its ending, with a page on that domain that
  says so itself: its title plainly names software ("software", "SDK", "database", "programming language"), or it speaks of an app or an
  API, or its address is /docs, /api, /sdk or /changelog. Another trade told by the encyclopedia for this name cancels the last
  two. A plain title is only cancelled by what is told of that very firm. The page is quoted by its title.

Clash: .com cannot be registered; an active legal entity with this name; another company with
this name; another holder listed by the encyclopedia (see Meanings); a repository that is not
known to be abandoned; a website whose domain is this name, unless that domain is already
counted; a page on a chosen place that passed the rule above; 5 or more separate websites with a page
titled exactly so, while no holder is known; 3 or more of .dev .io .app .ai that cannot be registered.

A page that only offers a domain of the name, or says that it is parked, shows nobody who uses the name (`src/domain-offer.ts`). It is a
remark and no use, and it is read only from the title and the address, never from the text of the page. On the first page of the name's own address the title is read widely: a whole
sentence about "this domain" or "this website" is enough, whatever stands beside it, and words such as "make an offer" count when nothing but the name, the address or a market stands beside them. A question whether it is for sale and a known market beside the name are an offer too, and so is one domain as the thing that is spoken of ("domain" in the singular, no "domain registration") with a word of a deal, in any order, and the address or the name itself for sale, lease or rent when nothing else can be meant. When it cannot be told what is for sale, the page is in doubt; when another thing is, it is a user of the name. "name.com - name Resources and Information" is the title of a parked page.
When the whole address with its ending stands in the title and beside it only words of trade, politeness and filler, in seven languages, the title does not say what the site is or does: with a clear word of an offer it is an offer, else it is in doubt, and never a user of the name. A shop's own "Sale" stays. Nothing but two words of a deal beside the name or the address ("Buy & Sell", "An- und Verkauf") is a trade as often as an offer, so it is in doubt, unless the pair says itself what can be had ("Buy or lease this domain", "For sale or lease: name.com"). In Chinese, Japanese, Russian, Polish, Turkish, Swedish and Danish only a short set is known; there "for sale" alone counts only with the full address and nothing else in the title. A title from a search is cut to 120 signs before any rule for offers and refusals reads it, like one that we read ourselves; whether a page writes the name is decided on the whole title. A domain for lease or rent is told as "offers the domain", not as for sale.
A title there that may be an offer, or that shows only a sign of the trade in domains, makes the page one that was found: it was not confirmed that somebody uses the name, and nothing denies the page. Elsewhere every part must be understood, but for the page of a known market. The advice is "Look closer". A domain is told as offered or parked only when the page names it, in its title or in its address ("?d=name&e=com" too), or speaks of its own address, and no website was seen there. All pages of the check count, whichever question found them (`src/seen-there.ts`). When it
is not said which one is meant, each .com is told as not certain. Nothing says that a domain so told can be registered, whatever the registrar said, and it has no price, on the page and in the JSON answer.
When a website was seen there, the card speaks of the website, also when the registrar gave no answer.

A domain at whose own address a page was seen, of whatever kind, is never told as one that can be registered (`src/seen-there.ts`). When the
registrar says that it is free, it is told as not certain, without a price: in the cards, the advice, the longer names and the JSON answer. A
search result at the name's own address, or at a part of it, whose title shows only a refusal, an error or a sign-in page was not seen by the search either: it was found and not confirmed.
However the hyphens are set, it is the name's own address: zuva-qen.com for "Zuvaqen" too. The advice is never "Take it" when a page was seen at one.
The page that we open at the .com ourselves follows the same rule, and so do the address it led to and the pages of the question about the kind. A .com that answers 404 or 410, or does not
answer, was not seen. When such a page changes what was told of a domain, a line `domains` goes before its own line.

A website counts once, however many of its pages were found. When a holder is known (a company on the name's own
domain, a website or an encyclopedia entry of this name, or any strong clash), pages of others are taken to be about it
and are no uses. "Name.Cool", "Name Help" and "What is Name?" are not the name: while nobody is known they make one
remark together, so that the advice is to look closer, and never a clash.

Note only: common word, inactive legal entity, abandoned repository, a repository with fewer than 5 stars (the line
says so), a project of another name under an
account with this name, web pages when the encyclopedia did not answer, web pages
about a name that is a common word.

- **Avoid**: at least one strong clash. Many weak ones never add up to it.
- **Crowded**: at least one clash, and not only domains that are gone (see below).
- **A few exact uses, when only domains are gone**: all 6 checks answered, and there is no company, no active
  firm, no encyclopedia entry, no counted code project, no website of this name and no counted page. The line then says
  that the domain cannot be registered and that no page with exactly this name was found, or names the few uses. With a check
  missing it stays Crowded and denies nobody, because the missing one may hide a holder.
- **A few exact uses**: no clash, all 6 checks answered, and at least one remark names an exact use: an
  inactive firm, an account, an abandoned project, a former meaning, an entry or a word in the encyclopedia,
  or one to four websites. The line gives their number, and the links stand under it.
- **No exact match found**: no clash, no such use, and all 6 checks answered in full. A failed check may hide a
  holder, so with one missing there is no verdict. It never says that a name is clear or free to use.
  A domain that cannot be registered is not a use, and neither is a page on a chosen place that did not
  pass the rule above: both stay remarks.

A page that the web check found on a code host counts as a code project when its address is a project of
exactly this name, also when the code search did not list it.
- Otherwise **no verdict**, and the line names the checks that could not be confirmed.

A check that answered only in part does not count as done and is named with its reason: the .com of
which the registrar says nothing, a register read only in part without a match, a full list of
code projects or companies without the name, an unread list of meanings, and a project whose details failed, because its stars could make it a strong holder.

"All 6 checks answered" is about the six checks. A chosen website that could not be checked, or whose page could not
be read again, is named right after it.

If a check is missing, it is named and "this may change" is said. The trade of a holder is said, or that
the source does not say it. Beside every verdict stands that trademark registers
were not checked, and some similar names only: for a single name a few close spellings are looked at, and they never
change the verdict. A comparison and older saved runs say that similar names were not checked. There are links to the official searches of India, the United States and the EU.

**The leading holder.** When the name has any strong clash, the company on the name's own .com counts as strong
too. The verdict is Avoid already, so this only keeps that company from standing below a code project. A
company that the encyclopedia lists under the same longer name is named once, with its trade.

**Made for the name** (`src/code-project.ts`). A code project whose own description says that it is a client,
wrapper, library, plugin, theme, clone or the like for or of the name holds nothing. It is a remark, whatever
its stars, and it points at the holder. "Name client" and "Name theme" decide nothing, because the project
itself may be called that. A project under an account with the name is the holder's own. Without a clear
description it is "a code project with this name".

An encyclopedia entry titled exactly with the name, whose description says that it is what the visitor is naming, is a
strong holder and leads everything: "Name is already a musical: Musical by …". The words of the kind must end what the
description calls the thing, before "by", "from", "in" and the like, so "Song from a musical" does not count.

Order of reasons: strongest first. Among the strong ones the encyclopedia's main entry leads, then the company
on .com. Within a level: chosen places, companies, registered firms, encyclopedia, code projects, web, domains,
remarks that name nobody. The page shows five and folds the rest under "N more", together with what the
sources leave open.

Words on the page and in the JSON answer (`word`): "Clearly in use" for a strong clash, "In use" for a clash,
"Longer name" for a holder whose name only begins with this one, "Domain" before what is said of a domain, and "Cannot be registered" or "Can be registered" in the table, "Not a holder"
for a project made for the name, "Note", "No holder found", "Could not check". They say what was found,
not how good a company is. The colour only repeats the word.

## Shortlist

Two to five names, separated by commas, are checked two at a time and shown side by
side: one row per check, one column per name. On a phone the names stand under each
check, and each cell says its name. Each name leads to its full answer, which is then
saved and costs nothing. Rules in `src/shortlist.ts`:

- Order: No exact match found, a few exact uses, Crowded, Avoid. Then fewer strong holders, then fewer
  clashes, then a free .com. Equal names keep the order they were typed in. There is an order only when every check
  answered in full for every name.
- **A check is missing for every name alike:** it could still change who comes first, so there is no winner and no
  order: "No winner yet: companies and web pages were not checked for any of them." Every name stays with what did run.
- **"Avoid X in any case"** is said beside it when nothing that is missing could take the "Avoid" back (`settled` in
  `src/verdict.ts`). More answers only add holders, with two exceptions, which are not called settled: an entry that only
  the web search found, while the encyclopedia is missing (its list may call the entry a former one), and a project,
  while the code search is missing (it may name another project). `tests/no-winner.test.ts` tries twelve invented
  names with every combination of services away.
- The headline says which name has weaker conflicts than the others, or which are level, and why. With two names it gives
  the reason of both. Each row keeps its own "Avoid" or "Look closer".
- **Not checked equally:** when a check or a website answered for one name and not for another, there is no winner, and
  nothing is called weaker: "No winner: the names were not checked equally." The names stay in the order typed, without
  numbers, and the headline says what was not checked for which name.
- A failed check is named under its name and in its cell, with the reason.
- Before the start the page says how many paid calls it may use: up to 2 per name and 2
  per name and place, less what is saved and what a site's own free search answers. A failed call that is tried again costs more, and
  a web search that fails moves to a second paid service; the page says so.
- If the calls that are left do not cover it, only the free checks run, for every name alike, so that no name is
  checked more than another. The page says so before the result, and how many names would fit in full.
- API: `/api/shortlist?names=a,b` and `/api/shortlist/cost?names=a,b`, both with `places` or `kind`.
- With `kind` the websites are looked for once, and every name is searched on the same two.

## Limits and hosting

- **Where counts are** (`src/counts.ts`): one small interface, `add`, `read`, `claim`, `release` and `replace`. A file
  locally, a Redis compatible store at `COUNT_STORE_URL` on a host, and with `NODE_ENV=production` never a file. `add` and
  `replace` are one step in each: a small script in the store, and a lock file beside the local file. We add first, look
  at the new total, and take it back when it is over the limit, so two at once cannot both take the last one. Taking back
  never makes a count that is missing, and never leads below 0.
- **A silent connection** to the store is replaced. The client pings every 4 s and closes a connection on which nothing
  moved for 6 s. That alone does not help while visitors ask, because each question sent starts the 6 s again. So an
  answer that is later than 1.5 s also makes us connect anew.
- **Per visitor** (`src/visitors.ts`): counted in paid calls per UTC day, under a keyed hash of the address
  with the day in it, forgotten at midnight. Behind a
  proxy the address comes from the one header named in `ADDRESS_HEADER`, never from
  X-Forwarded-For, which a visitor can write. One IPv6 /64 is one visitor. Each paid call is counted
  for the visitor and for the day just before it is made (`src/purse.ts`), so checks at the same moment cannot pass
  the limit together. New names have a limit of their own, because the free services are shared by all.
- **A part for plain names**: `PLAIN_CREDITS` of the day and of the event, and `VISITOR_PLAIN_CREDITS` of a visitor's
  share. There is one count. Larger work (a comparison, or finding and searching websites) stops that much earlier.- **Per day and for the event** (`src/credits.ts`): each call is counted before it is made. The file is
  written to a temporary file and renamed. A file that exists but cannot be read, or cannot be
  written, stops paid calls.
- **Time**: the six checks, the websites and the places end after 18.5 seconds at the latest, counted from the moment the routes are known; from the start when
  the router answers nothing at all. The step for websites has 18.5 seconds of its own. The question about the kind and the page at the .com, which come after the advice, have one end together: that of what ran before,
  or 10 seconds from their start when that is later. It is not later while paid calls are paused, or when a service or a search of the router let its whole time pass since the request came and has not answered since. The page shows each step while it runs.
- **Nothing answered** (`src/unchecked.ts`): the result is that the name could not be checked now, which says nothing about
  it, and the reason once. When the router itself refused, that alone is the reason. `/healthz` reports what the router's last answers
  were (`src/heard.ts`).
- **The router is down, or several services behind it hang** (`src/outage.ts`, in the same store): the router answers 5xx, cannot be reached, or lets three tries in a row
  time out that went to more than one service or to its search. One service that hangs alone is no outage: its time-outs are failures of that service. Then no paid call is sent for 60 seconds, in any check and any process: no second try, no spare, no website search. Free
  calls keep their second try. After that one paid call goes first; the others wait for it, and go when it was answered. When it fails,
  the pause starts again. An error of one service inside a good answer of the router is not meant.
- **One outage is one failure**: all paid calls without an answer, from the first until one is answered again, also the time-outs before it was clear, count once in the
  failures of 24 hours, whoever made them. In the counts of the day, the event and the visitor each still counts.
- **The page says** that Produck or some of the services behind it did not answer, that this says nothing about the name, what was checked and what was not, with a
  button "Try again". In the pause it sends nothing and says in how many seconds. After it, it asks only for what is missing.
- **The gate** (`src/gate.ts`), in the same store: a paid call takes one of `PAID_AT_ONCE` slots, or waits for one within
  the time of its check. A slot ends by itself after 30 s, so a process that dies keeps none. Each paid call that was
  sent and did not end in a usable answer counts for 24 hours, kept by the hour, so for up to 25. Paid calls rest when
  25 x (failures counted + on their way + 1) is more than `HELD_BALANCE`. With fewer than 3 more failures left there is no second
  try. The process remembers which failures it wrote were refusals (401, 402 or 403); when that is all of them, the reason says so. After `out_of_credits` they rest for 10 minutes, and then a single call finds out. The 25 credits are what we
  were told on 30 December 2026 about another team's account; we have not seen it on ours.
- **Finishing** (`src/finish.ts`): a check of which some calls got no turn, or had no time left, is asked for once more by
  the page. `onlyWaited` reads the answers and the record of all calls: every gap must carry `waited`, and no call or
  search may have failed, not even one whose second try answered. The server adds that no limit is reached and that
  enough is left for what is missing, and says so with `mayFinish`. The second request has `finish=1` and takes the
  ordinary way in. It uses the same example words and websites, kept for 15 minutes for that one check, and looks first at
  the pages that were read already, so that no question is paid for twice. Its answer never has `mayFinish`. The page
  keeps the first result until the second is whole, and shows the calls of both as those of one check.
- **What did not run** (`notRun` in the verdict) stands above the result, with the reason. Such a gap never gives
  "No exact match found" or "Take it", and never the sentence "No exact page found." on its own.
- **No working count, no paid call** (`src/credits.ts`): a store counts only with the mark `takenby:open` and beside it a
  whole number of 0 or more in `takenby:event`. Only a person writes them, with `scripts/open-count.ts`. The app cannot
  tell an emptied store from a new one, so it does not guess. Both are looked at before a call, and again after the call
  is counted, so a store that is emptied in between gives nothing away. A store that is empty, away, damaged or not set
  up, one that answers and refuses to count, and a lock file that was left behind close paid calls, on every later day
  too, and the page says which of these it is. To see a refusal before a call, 0 is added to the numbers: that changes
  nothing and fails where counting would fail. The log then has the first word of what the store said, and no more of it.
- **Releasing failures** (`scripts/release-failed.ts`): typed by a person, and never run by the app. One `replace` lowers the number of
  that hour, raises `takenby:released` and writes the record as a text at `takenby:released:<n>`, which never ends. When a call failed
  meanwhile it reads again; when another person released meanwhile it stops, as both may mean the same calls. The balance may fall by
  0.5 for each paid call in between, rounded up, and may not rise, because added credits would hide a hold.
- **Opening** writes both numbers and the mark in one step, and only if none of them changed since it was read;
  otherwise it reads again. So the highest number given stands. It reads the number once more half a second later and
  tells that one. When it is lower than asked, the mark is taken away again and the command reports an error. Each opening
  writes another mark. A call that is not made takes its 1 off again only while the mark is still the one it was counted
  under, in one step in the store. So it never lowers a number that a person has set since; that may then be a little high.
- **Of several reasons to rest the one that ends last is told**: the event and the router's credits have no known end,
  then the failures of 24 hours or the day, whichever ends later, then the visitor's share.
- **`/healthz`** is always a 200. `paidLookups` is `open`, or `resting:` with the reason, or `paused:` while the router is down or several services behind it hang, and since when. The store has 1 second for all
  its answers together. Render gives a health check 5 seconds.
- **Without a key** the server starts, shows what is saved, and answers a new check with 503 and one
  sentence that says how to add a key.
- **At the stop** the four free checks still run, and the page says which ones rest. Beside it stand the saved
  comparison and the saved full run with their dates, and when live checks start again (`startsAgain`, an ISO time
  that the page writes in the visitor's own time). For the event's limit, a store that does not answer and used-up
  credits at the router it is null, and the page says that we do not know.
- **No credits at the router**: `out_of_credits`, or a 402 from the router itself, stops all paid services for that
  check without a retry, and the call that was counted is given back. A 402 from a service behind it only means that
  this service refused.
- Fully saved answers always pass. A limit of 0 means none at all.
- Requests that another website makes are refused (Sec-Fetch-Site, or a foreign Origin).
- `render.yaml` holds the settings for a free Node service. We have not deployed it.

## Saved run

`/saved-run` shows `runs/saved-run.json`, one real run made by `scripts/save-run.ts` in which nothing
was made to fail. `/caused-failure` shows `runs/caused-failure.json`, where we made one service fail;
the page says so at the top and at each such call. Neither makes a call. The words "Saved run, not
live" and the date stay in view while scrolling.

The page puts first what a visitor needs first, and folds the rest: on `/` the saved comparison, what is not
checked and which services answer; on a saved run also the websites and the six basic checks. A closed line
says what is behind it and names each failure (`src/page-lines.ts`, worked out from the record). It says that nothing
failed only when every call behind it was answered at the first try, the router's searches and the searches that found
the websites included. What is
missing from a verdict is never in a fold. On a live check the results stand open.

The first screen shows `runs/saved-comparison.json`, made by `scripts/save-comparison.ts`, in a closed fold until a
visitor checks a name. It is labelled "Saved comparison, not live" with its date. The file holds the
answers as they came; the server puts them in order with the present rules. `src/first-screen.ts` writes the saved result, the
samples and the closed line of the comparison into the page before it is sent, so nothing appears late. The form is filled with the
name and the kind of that result. Check with both unchanged opens that saved run and asks nobody; any change makes a normal check.
"Try an example live" and, on a saved run, "Check it live now" are the only buttons there that say live. When no line of an answer has
come for 60 seconds the page stops waiting, says so, and keeps what was found. Other people's code accounts are left out of the saved files.

## Decisions

- Node 22 runs the TypeScript directly, and the server takes the types out of the
  page script when it starts. There is no build step.
- `node:http`, no web framework. Direct packages: the MCP SDK, zod and parse5 (all MIT).
- One retry, only for 429, 5xx, a timeout and network faults, and none for a paid call while the router is down or several services behind it hang, or after a timeout when no time would be left for the next service. A second try of a paid call
  counts as one more credit, as the first one may have gone through. A try or a service that never got its turn, or was
  stopped by our own limit, never hides the error of the one before it.
- The credit price of a route is not published. The limits count each try of an `instant` route as one call and
  `public` as none. For costs we reckon with 0.5 credit per paid call, measured on 30 December 2026.

## Steps

1. Plan and written checks
2. Router client with the reliability module
3. Run-time search planner
4. Six checks and follow-ups with recorded answers
5. Verdict rules
6. `/api/check` and a bare page

7. Product name, locked colours and fonts, and the discovery record in each tile
8. Places that matter to you
9. Meanings, order and wording of the reasons
10. Shortlist view
11. Limits per visitor, credit stop and host settings
12. Places first, trademark line, verdict that tells names apart, saved run, README
13. What are you naming: websites found from the visitor's own words

Later: the live link, the video and the Produck proof in README.md.
