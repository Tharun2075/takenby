/**
 * Whether a thing in the encyclopedia is still there, going by its description and the start of its text.
 *
 * Two questions, in this order. Does it say that the thing ended ("until 2012", "it closed in 2015", "defunct")? Then it is
 * former. Does it say only "Name was a …", with no word on an end and none that it is still there? Then nobody can tell.
 * Signs of both leave it open too. This reads words of the language, and knows no kind of thing and no name.
 */
import { ENDS_PHRASE, endOfName } from "./meanings.ts";

/** "former": it ended. "unclear": it was one, and nobody says what became of it. "living": it was one and is still there. */
export type Time = "former" | "unclear" | "living";

/** With one of these a new sentence can begin that is not about the name, or that says when: "In 2003 …". */
const WHEN = "(?:In|On|At|By|During|Since|After|Before|From|Until|When|While|As|For|With|Around)";
/** More of a firm's name: "Inc.", "& Co. KG", "plc". A pronoun with a capital begins a new sentence. */
const LONGER_NAME = String.raw`(?:[\s,]+(?!(?:It|He|She|They|This|That|These|Those|There|Its|His|Her|Their|The|An?)\b)(?!${WHEN}\s+(?:the\s+)?\d)(?!(?<=\.\s+)${WHEN}\b)(?:[\p{Lu}\p{N}&][\p{L}\p{M}\p{N}.&'’/-]*|(?:plc|ltd|inc|llc|gmbh|a\.?s|s\.?a|s\.?r\.?o)\b\.?))*`;
/** ", also known as Other," or ", originally called Other until 1990,", and not ", known for its lamps,". */
const OTHER_NAME = String.raw`(?:,\s+(?:\p{L}+\s+){0,3}(?:(?:called|named|styled|stylized|abbreviated|spelled|titled|shortened)\b(?!\s+(?:for|by)\b)|(?:known|written|trading)\b(?!\s+(?:for|by)\b)(?:\s+[\p{L}\p{M}]+){0,4}?\s+as\b)[^,]*(?=,))*`;
/** "Name or Name Video was …" */
const OR_NAME = String.raw`(?:\s+or\s+\p{Lu}[^,.;]{0,40}?(?=\s(?:was|were|is|are)\s))?`;
const verb = (words: string) => new RegExp(String.raw`^${LONGER_NAME}${OR_NAME}${OTHER_NAME}[\s,]+(?:${words}) (?:an?|the|one of(?: the)?) `, "u");
/** The first verb after the name, so "Name opened in 2003 and was a hit" is not meant. */
const WAS_ONE = verb("was|were|used to be");
const IS_ONE = verb("is|are");

const YEAR = String.raw`(?:1[5-9]|20)\d\ds?`;
/** What may stand before a year: "until the end of", "until about", "until 3 May". */
const NEAR = String.raw`(?:(?:about|around|at least|the|early|mid|late|end|of|spring|summer|autumn|fall|winter|January|February|March|April|May|June|July|August|September|October|November|December|\d{1,2}),?[\s-]+){0,5}`;
const THE_END = "(?:closure|closing|demise|dissolution|demolition|bankruptcy|liquidation|collapse|discontinuation|merger|end)";
const UNTIL = String.raw`\b(?:until|till)\s+(?:${NEAR}${YEAR}|(?:its|their|the) (?:\p{L}+ )?${THE_END}\b)`;
const FROM_TO = String.raw`\bfrom\s+${NEAR}${YEAR}\s+(?:to|until|till|through)\s+${NEAR}${YEAR}|\bbetween\s+${NEAR}${YEAR}\s+and\s+${NEAR}${YEAR}`;
/** "Closed on Sundays", "shut down for a week": it opened again. "Closed in winter 2012" is an end. */
const FOR_A_WHILE = String.raw`(?!\s+(?:on|in|at|during|for|over)\s+(?:the\s+)?(?:\p{L}+days|weekends?|nights?|holidays|winters?|summers?|season|repairs?|renovations?|refurbishment|maintenance|(?:a|an|one|two|three|several|some|\d+) (?:\p{L}+ )?(?:days?|weeks?|months?|years?|while))\b(?!\s+(?:of\s+)?${YEAR}))`;
/** After the verb no object, so "it closed its shop in Oslo" is not meant. */
const NO_OBJECT = String.raw`${FOR_A_WHILE}(?=\s*(?:$|[,;.])|\s+(?:in|on|by|after|during|following|due|because|at|when|and|for|from|with|within|before|shortly|soon|later|only|as|owing|${YEAR})\b)`;
/** The thing itself came to an end. */
const ENDED = String.raw`(?:(?:closed(?: down| permanently| for good| its doors)?|shut(?: ?down)?|shuttered|shut its doors|stopped (?:trading|operating|publishing)|dissolved|discontinued|disbanded|demolished|abolished|liquidated|wound up|defunct|went (?:bankrupt|out of business|defunct))${NO_OBJECT}|ceased(?! (?:\p{L}+ ){0,2}(?:of|its|their)\b)(?! (?:making|selling|producing|offering|using)\b)|no longer (?:exists?|operates?|active|available|sold|made|produced|published|supported|in (?:use|business|operation|production|print|service))\b)`;
/** These end it only for what already "was" one: a living thing gets a new name too, and a series that ended can still be seen. */
const ENDED_AS_IT_WAS = String.raw`(?:(?:cancell?ed|withdrawn|ended|(?<!\b(?:was|were) )folded|sold off|taken over|broken up|scrapped|axed|retired|torn down|wound down|taken off the market|replaced|superseded)${NO_OBJECT}|renamed(?! from\b)|merged (?:into|with|in|by)\b|absorbed (?:into|by)\b|succeeded by\b)`;
const HARDLY = String.raw`(?<!\b(?:temporarily|briefly|partly|partially|nearly|almost|never|not|be|the|an?|of|for|by|some|many|several)\s)(?<!-)`;
const GONE_BEFORE = /(?:^formerly an?\s|(?:^|\s)(?:former|defunct|discontinued|dissolved|disbanded|demolished|abolished|ceased|bankrupt|obsolete|closed(?!-))(?=\s|$))/iu;
/** "The largest shop until 2012", "the official supplier until 2012": it lost the title, and that is no end. */
const A_TITLE = /^(?:(?:very|second|third|then|world['’]s|country['’]s)[- ])?(?:first|last|only|sole|most|best|main|leading|official|\p{L}+est)\b/iu;

/** Its own life goes on. "It is still remembered" tells no such thing. */
const DOES = "(?:has|have|employs?|sells?|operates?|runs?|serves?|offers?|makes?|owns?|produces?|ships?|exists?|trades?|publish(?:es)?|brews?|does|do|continues?)";
const NOT_ALIVE = String.raw`(?!(?:been |widely |best |fondly |often )*(?:remembered|loved|known|regarded|considered|seen|found|visible|standing|cited|discussed|sought|collected|missed|celebrated|closed|defunct)\b)`;
/** It ended, and came back. */
const BACK = /\b(?:re-?opened|re-?launched|re-?started|revived|resumed|re-?established|re-?founded)\b/i;

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** What something is called, without what follows it: "weekly magazine" of "weekly magazine until 2009". */
const headOf = (phrase: string) => `${phrase} `.split(ENDS_PHRASE)[0]!.split(/[,;:]|\s(?:until|till|between|before|when|about|and|sold|closed)\s|\s\d/iu)[0]!.replace(/\.\s*$/, "").trim();
/** "A musical about a man who ran a shop until 1990" tells the end of the shop. */
const withoutStory = (text: string) => text
  // "In a building that was demolished", "by a firm that was dissolved": that is the building and the firm.
  .replace(/\s(?:by|in|from|at|near|for)\san?\s[^,;]*?\b(?:who|that|which|whose)\b[^,;]*/giu, "")
  .replace(/\s(?:about|depicting|telling|following|starring|featuring|based on|inspired by|set in)\s[^,;]*?\b(?:who|that|which|whose|when|where)\b[^,;]*/giu, "");

/** What is said of the thing after "was a", or in its description, tells that it ended. */
function endedAsSaid(said: string, itEnded: string): boolean {
  const text = withoutStory(said);
  if (GONE_BEFORE.test(headOf(text)) || /\bnow[- ](?:defunct|closed)\b/i.test(text)) return true;
  // "Whose shops closed" and "its factory closed" are about something else. A sign stays, so that "sold off its lamps" keeps an object.
  const own = text.replace(/\b(?:whose|its|their)\b(?! doors\b)[^,;]*/giu, "§");
  if (new RegExp(`${HARDLY}\\b(?:${itEnded})`, "iu").test(own)) return true;
  if (/\bbefore (?:its|their|closing|ceasing|shutting|being (?:closed|discontinued|dissolved|renamed|demolished))\b/i.test(text)) return true;
  return !A_TITLE.test(text) && new RegExp(`${UNTIL}|${FROM_TO}`, "iu").test(text) && !/\b(?:not|never|\p{L}+n['’]t)\b[^,;]*\b(?:until|till)\b/iu.test(text);
}

/**
 * Reads the description and the start of the text. Null when neither says "was a" or tells an end, which proves nothing
 * about today, but gives no reason to doubt.
 */
export function timeOf(extract: string, title: string, description = ""): Time | null {
  let text = extract.replace(/["“”„«»]/g, "").trim().replace(/^the\s+/i, "");
  for (let i = 0; i < 3; i++) text = text.replace(/\s*\([^()]*\)/g, "");
  const name = title.replace(/^the\s+/i, "");
  const end = endOfName(text, name);
  const rest = end > 0 ? text.slice(end) : "";
  const was = WAS_ONE.exec(rest)?.[0];
  const start = was ?? IS_ONE.exec(rest)?.[0];
  // Before "was a" stands what it was once called, and that is not its end.
  const sentences = (start === undefined ? text : rest.slice(start.length)).split(/(?<=\p{Ll}{2}|\d{2})[.!?](?:\s+|$)/u);
  const said = start === undefined ? "" : rest.slice(start.length).split(/(?<=\p{Ll}{2}|\d{2})[.!?](?:\s|$)/u)[0]!;

  const noun = headOf(said).split(/\s+/).at(-1)!;
  const itself = String.raw`(?:it|they|${escaped(name)}|the (?:\p{L}+ )?(?:company|firm|business|brand|service|site|website|product|group|chain|project${noun ? `|${escaped(noun)}` : ""}))`;
  const helped = String.raw`(?:(?:was|were|has|have|had|been|is now|are now|is|later|then|since|finally|(?!temporar|brief|part|near)\p{L}+ly)\s+)*`;
  // A thing that got the name it has now did not end by that.
  const anyEnd = String.raw`${ENDED}|(?!renamed (?:to |as )?${escaped(name)}\b)${ENDED_AS_IT_WAS}`;
  const itEnded = new RegExp(String.raw`\b(?<!['’.-])${itself}\s+(?!is closed\b)${helped}(?:${was === undefined ? ENDED : anyEnd})|\b(?:discontinued|dissolved|shut down|demolished|abolished) (?:it|${escaped(name)})(?=\s*(?:$|[,;.])|\s+(?:in|on|by|after|for)\b)|\b(?:production|publication|operations|trading|sales) (?:was |were )?(?:ceased|ended|stopped|discontinued)\b`, "iu");
  // What opened and closed is the run of a show, as long as the text says that the show "is" one.
  const isRun = (sentence: string) => was === undefined && /\bclosed\b/i.test(sentence) && /\b(?:opened|premiered|ran|previews?|performances?)\b/i.test(sentence);
  const saidOfIt = was !== undefined ? endedAsSaid(said, anyEnd)
    : GONE_BEFORE.test(headOf(said)) || new RegExp(String.raw`\b(?:(?:that|which) (?:was|were|has been|have been) (?:\p{L}+ly )?${ENDED}|discontinued in ${YEAR}|(?:sold|produced|manufactured|made|available|published|operated|existed) ${UNTIL})`, "iu").test(withoutStory(said));
  const ended = (description !== "" && endedAsSaid(description.replace(/[()]/g, ", "), anyEnd)) || saidOfIt || sentences.some((s) => itEnded.test(s) && !isRun(s));

  const goesOn = [
    String.raw`\b(?:and|but|${itself})\s+(?:(?:is|are|has|have)\s+)?(?:still|to this day)\s+${NOT_ALIVE}\p{L}`,
    String.raw`\b(?:today|now|nowadays|currently),?\s+(?:${itself}\s+)?(?:still\s+)?${DOES}\b(?! (?:been|closed)\b)`, String.raw`\b(?:${itself}|and)\s+(?:today|now|currently|still)\s+${DOES}\b`,
    String.raw`\b(?:${itself}|and)\s+(?:has|have)\s+(?:since\s+)?(?:grown|expanded|continued|remained|run|operated|traded|been (?:open|run|running|operating|trading|published|sold|in (?:use|business|operation)))\b`,
    String.raw`\b${itself}\s+(?:employs|operates|sells|owns|produces|serves|is (?:based|headquartered)|has (?:about |around |over |nearly |more than )?\d|continues)\b`,
    String.raw`\b(?:is|are) now (?:run|sold|based|owned|available|headquartered|published|made|led|active)\b`,
  ].some((sign) => new RegExp(sign, "iu").test(text));

  if (ended) return goesOn || BACK.test(text) ? "unclear" : "former";
  return was === undefined ? null : goesOn ? "living" : "unclear";
}

/** An entry whose own text was read: what it says goes before a year in its description. */
export function withTime<M extends { past: boolean }>(meaning: M, time: Time | null): M & { unclear?: true } {
  return { ...meaning, past: time === null ? meaning.past : time === "former", ...(time === "unclear" && { unclear: true as const }) };
}
