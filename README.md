# TakenBy

**See who already uses your name.** For anyone about to name a product, app or shop. Type up to 5 names and say in your own words what you are naming. TakenBy shows who already holds each name, with links to the evidence.

It is easy to miss a holder, because names live in many places. TakenBy asks domains, company registers, the encyclopedia, code sites and the web at once. It also looks for websites about your kind of thing while it runs. It describes what it needs in plain words, and **Produck's search offers the services, and TakenBy calls the first one that fits, a website's own service before all others**. For some checks only one does.

**One real result:** the same name, "Everdell", as two kinds of thing. Nobody told TakenBy about these websites.

| You say | Websites it found | Advice |
| --- | --- | --- |
| "board game" | boardgameguys.com, board-game-rules.com, boardgame.tips | **Avoid.** It is already a board game, and two of these sites list it |
| "python package" | pypi.org, piwheels.org, pypistats.org | **Look closer.** No page for it there, but a company is on everdell.co.uk |

![The first screen of TakenBy: a saved result with its date, and the form for new names](docs/screenshot.png)

**Live:** <https://takenby.onrender.com>

**Video:** handed in with the entry form.

Both checks are saved from 30 December 2026: [board game](runs/one-kind.json), [python package](runs/other-kind.json). [A saved comparison](runs/saved-comparison.json) puts three names side by side.

## How it uses Produck

TakenBy speaks to the router with the official MCP SDK. It uses both tools:

- **`search`** finds services for a goal, lists their routes and reads the description of each route we may call.
- **`execute`** calls the chosen route. The answer can start the next call.

**From your words to a page.** For "board game", search offered five services for a web search, and Tavily was chosen: ranked 2 of 5, and the first one open to us. It was asked for board games called feather, willow and harbour. Websites that came up for at least two of the three words were kept, three at most. Each was then searched for "Everdell", and a page found there was read again before it counted. For "python package" the choice fell on Exa instead, for a goal of its own.

**From the first answers to the next search.** Type one name and nothing else, and the six checks run. If they plainly say what kind of thing already has the name, the page quotes the source, tells which words of it we search with, and TakenBy looks for websites about such things. Then it looks for the name on three of them at most. The advice stands before that. If a page found there changes it, the page says so once, and why. The words describe who has the name. They say nothing about what you are naming, so one press chooses another kind. If the words are not clear, or too few lookups are left, no search starts. A name alone makes 3 paid calls, or 5 when its .com cannot be registered. With this search and the question below it makes 7 to 14, or up to 16 with such a .com, when nothing fails. The search itself never makes more than 13, and the question 2.

**One more question about the kind.** When the kind of thing is known, from your words or from the first answers, one new search of Produck's is made for this check, for example "find a board game by its name". It is free. Then one paid call asks the service that it ranks first, of those we may call: "Kestrel" board game. A page whose title is exactly the name, and that says itself that it is a board game, is a use that was found. The advice changes by it only when we opened the page and it works. The same general services come back for every kind. Finding nothing changes nothing. The page shows what was searched, when, how many services came back, who was asked and why, and how long it took. A comparison does not have this.

**Who is at the .com?** When the name's own .com cannot be registered, TakenBy says what it finds there. If the companies check or the web check has it already, that is quoted. If not, one more call opens the page after the advice, and its title is quoted: 'example.com opens a page titled "…"'. A title proves no owner, so the advice never changes by it. Only a single name gets this, not a comparison.

**Two checks with two sources each.** The company register and the domains each ask one sure free source first: GLEIF, and the registrar. For a single name each also has a second source: UK Companies House, and the Verisign registry for a .com that is not free. These have no service of their own at the router, so the search is asked who can load a page, and the first one in its order that can do it reads them. That question holds no name, so the order is the same for every name. For UK Companies House there are two calls at most, within 10 seconds. After a server error or too many requests, that service is asked once more, unless the wait it asks for is longer than 3 seconds or leaves too little time. Then, and after any other failure of that service, the next one is asked at once. A second call is made only while 5.5 seconds are left for it, so nobody else is asked when the first service gives no answer in time. If no call brings an answer we can read, the page says that this register was not read. Each tile names its sources and that service, and a line above the tiles says it in view. The company register is answered when one of its two registers is, and "no company" is said only of one that was read. When GLEIF's own service fails, its answer is asked for once more as a page. When the registrar fails, the registry can still say that the .com is registered, and never that it is free.

**When the first choice refuses.** This chain is from [another saved run](runs/saved-run.json). We checked the name Marrow and asked for replicate.com, a site for machine learning models.

1. **The goal, in words.** "find a machine learning model by name on a model hub", and "web search limited to chosen websites".
2. **What search offered.** Ten services: hugging-face, spotify, replicate, firecrawl, openrouter, tavily, fal, exa, jina, parallel.
3. **What was chosen, and why.** Replicate, because "it belongs to replicate.com itself, and the router ranked it 3 of 10 for this goal". Tavily and Exa were next in line.
4. **The call.** Replicate refused with a 401. We did not cause that. TakenBy did not ask it again.
5. **The next service.** Tavily answered with a 200 after 2.1 seconds. It found no page for exactly this name on replicate.com.

In the same run, one answer changed the advice. For github.com, search offered nine services, and GitHub's own was called. It returned a project named exactly "marrow". That started a new search, for a service that can load a page. Firecrawl was chosen, and it confirmed that the link works. The result: "Look closer. github.com, which you added, has a page for exactly this name, "marrow"."

The whole check made 4 paid calls. All six checks answered: domains, company register, encyclopedia, companies, code projects and web mentions.

**Trace and reuse.** Each saved run in [runs/](runs/) lists its `search` and `execute` calls. A search is saved with its goal, the services found, the one picked and those passed over, with the reason. A call is saved with its service, its route, its status and the paid calls it made.

Search results are kept for 10 minutes. An older one, of up to 6 hours, is still used while a new search runs for the next visitor. Good answers are kept for up to 24 hours and shown with their time. "Everdell" as a board game needed [11 paid calls](runs/one-kind.json). Five minutes later, as a python package, 8 of its [14 calls](runs/other-kind.json) used kept answers, and 6 paid calls were made.

Routes are chosen by what they take and what they return, not by the name of the service. A few known routes are kept in the code as a last resort, and they are labelled when used. Some checks have only one usable service today. [The details](docs/DETAILS.md) say which.

## What happens when something fails

| What happened | What we do | What the visitor sees |
| --- | --- | --- |
| A service refuses access (401, 402, 403) | Never ask it the same question again. Ask the next service, if there is one | Who refused, and who answered instead |
| A timeout, a broken connection or a server error | Try once more, then ask the next service. After a timeout of a paid call ask it at once when there is no time for both. The second source of a check costs two paid calls at most, so after a second failure it is told as not checked. UK Companies House gets one long try of 9 seconds, and after a timeout nobody else is asked | The answer, and the service it came from |
| "Too many requests" (429) | Wait if the service asks for 3 seconds or less. Otherwise let it rest and ask the next one | That the service asked for a pause |
| Too many checks run at once, and a call gets no turn in time | If nothing else went wrong and no limit is reached, the page asks for it once more by itself | "Finishing the checks that had to wait." |
| No service is left for a check | Mark the check as missing | Which check is missing and why, never "nothing found" |
| The limit for paid lookups is reached, or the store that counts them does not work | Make no paid call. The free checks go on | What is missing, before everything else |

A comparison names no winner while a check is missing, or when the names were not checked equally.

To show a failure, we made Tavily fail on purpose in [a second saved run](runs/caused-failure.json). It failed twice, then Exa answered. The run is labelled as caused by us.

`npm run replay` runs our checks again on failures, without a key and without the network ([scripts/replay.ts](scripts/replay.ts)).
Each line says "recorded", with the date, or "made up".

## What it does not check

- **Every similar name.** Only exactly the same name counts for the advice. For a single name we also list a few close names that we saw, such as Ghostty for "Ghosty". We try one changed letter and sound-alikes, not every close name.
- **Trademark registers.** The page links the official searches of [India](https://tmrsearch.ipindia.gov.in/tmrpublicsearch/), the [United States](https://tmsearch.uspto.gov/search/search-information) and the [European Union](https://euipo.europa.eu/eSearch/).
- **Social media handles.**
- **The app stores' own lists.**
- **Companies without an LEI outside the UK.** The company register lists only firms with an LEI number. For a single name we also read the public search of UK Companies House.
- **Who owns a domain.** For a single name we quote the title of the page at its .com. That names no owner.

You can add up to 5 websites of your own. Most websites are looked up through a web search, so "no page found" does not prove that nobody uses the name there.

**It does not find every website that matters.** For "board game" it did not search a well-known one, boardgamegeek.com: it came up, but fourth, and three are kept. Add the websites that matter to you.

"Take it" means that we found nobody in the places we checked. It is not legal advice.

## Run it

You need Node 22.18 or newer.

```
npm ci
npm start
```

Open http://localhost:3000. Without a key you see the saved results, each with its date and "not live"; a new name then "could not be checked now". To check new names, add your Produck key:

```
PRODUCK_API_KEY=your-key npm start
```

The free checks now work. Paid lookups are counted, and none is made until a person opens the count, once:

```
npm run open-count -- --used 0
```

On your own computer the count is a file. On a host it is a store: [the details](docs/DETAILS.md) say how to open that one.

An agent can ask too, and gets JSON:

```
curl "http://localhost:3000/api/check?name=Marrow&places=github.com"
```

To test everything, run `npm run check`. It needs no key and costs nothing. The [saved output](docs/test-output.txt) shows **1178** automatic tests, and none fails.

## Read more

- [docs/DETAILS.md](docs/DETAILS.md): every rule with its line in the code, the full saved run, limits, hosting
- [PLAN.md](PLAN.md): the design and the rules behind the advice
- [CHECKS.md](CHECKS.md): what is tested
- [NOTES.md](NOTES.md): the live calls we made and what the router taught us

MIT licence, see [LICENSE](LICENSE). Other people's work and its licences: [THIRD-PARTY.md](THIRD-PARTY.md).
