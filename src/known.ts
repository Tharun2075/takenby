/**
 * What kind of thing a holder of the name is, read from what a source says of it: "Swedish audio streaming service" is an
 * "audio streaming service". It is a rule of grammar: the noun that ends the phrase, with the words before it. The word
 * lists below only say what is left out, or what makes a text unclear. Nothing here leads from a name, a service or a word
 * to a kind. When in doubt nothing is read, and then the visitor is asked as before.
 */
import { timeOf } from "./former.ts";
import { ABOUT_IT, DONE, KindError, NOT_ONE, parseKind } from "./kind.ts";
import { endOfName } from "./meanings.ts";
import { fold, mentions } from "./names.ts";

/** A kind, in the words of the source at `source`. */
export interface Known { kind: string; source: string }
/**
 * What the first answers say of the leading holder. `also` is another strong holder of another kind. `level`: the two stand
 * equally high, so nobody can say which one leads.
 */
export interface Leading { known: Known; also?: Known; level?: true }

/** What follows on the six checks of one name. Only there when the page asked for it, and the first answers said a kind plainly. */
export interface Next extends Leading {
  /** Whether the websites for that kind are looked for now. */
  starts: boolean;
  /** Why not, when no holder stands as high as the first. */
  why?: string;
}

const list = (words: string) => new Set(words.trim().split(/\s+/));

/** They only say when. Years and centuries are read from their form. */
const WHEN = list("modern contemporary current ancient medieval early late new old recent previous annual monthly weekly daily");
/** They only say where. */
const WHERE = list(`
  international multinational global worldwide regional national local domestic foreign overseas transnational
  north south east west northern southern eastern western central middle
  european african asian american arab arabic latin nordic scandinavian baltic balkan caribbean oceanian eurasian british
  english scottish welsh irish french german austrian swiss dutch flemish belgian danish swedish norwegian finnish icelandic greenlandic
  spanish catalan basque portuguese italian greek cypriot maltese turkish polish czech slovak hungarian romanian bulgarian serbian
  croatian slovene slovenian bosnian macedonian montenegrin albanian kosovar moldovan ukrainian russian belarusian estonian latvian lithuanian
  georgian armenian azerbaijani kazakh uzbek turkmen tajik kyrgyz mongolian chinese taiwanese japanese korean vietnamese thai lao cambodian
  burmese malaysian malay singaporean indonesian filipino philippine indian pakistani bangladeshi nepalese nepali bhutanese afghan iranian
  persian iraqi syrian lebanese jordanian israeli palestinian saudi emirati qatari kuwaiti bahraini omani yemeni egyptian libyan tunisian
  algerian moroccan sudanese ethiopian eritrean somali kenyan ugandan tanzanian rwandan nigerian ghanaian ivorian senegalese malian cameroonian
  congolese angolan zambian zimbabwean mozambican namibian botswanan malagasy mauritian canadian mexican guatemalan honduran salvadoran nicaraguan
  panamanian cuban haitian dominican jamaican colombian venezuelan ecuadorian peruvian bolivian brazilian paraguayan uruguayan argentine
  argentinian chilean australian tasmanian fijian samoan maori hawaiian californian texan
  anglo franco sino indo italo afro euro luso hispano germano russo us usa uk eu uae`);
/** They say how it is given away, how big or how well known it is. At the start of a kind they are left out too. */
const LOOSE = list(`free open-source open source proprietary commercial public private nonprofit non-profit popular famous large largest small smaller big major minor leading
  main independent simple fast tiny lightweight powerful beautiful official successful award-winning`);
/** So general that they say nothing alone, not even with a word of the lists above. */
const GENERAL = list(`company companies corporation firm business enterprise organisation organization institution group conglomerate holding startup start-up subsidiary division
  service services product products brand trademark software hardware system project platform program programme application app website site tool tools thing item object
  technology solution manufacturer maker producer provider supplier developer publisher vendor retailer distributor operator owner
  plugin plug-in extension add-on client wrapper library package module clone port fork alternative replacement version way method collection set series range topic topics name title`);
/** The small words of English that stand in no noun phrase of this sort. "a" is read apart. */
const SMALL = list(`i me my mine we us our you your he him his she her it its they them their this these those that such who whom whose which what when where why how
  is are was were be been being am do does did done has have had having can could will would shall should may might must let
  not no nor never none all any each every some both either neither many much more most few less least other another same one two three several
  a an the if then than so but because while although though however also too very just only still already again yet now here there
  please like via per plus etc upcoming forthcoming`);
/** Small words of other languages. One of them shows that the text is not English. */
const OTHER_TONGUE = list(`der die das den dem des ein eine einen einem einer eines und oder mit im am zum zur ist nicht von vom auf aus bei nach
  le la les un une et ou du de des au aux pour avec dans sur est el los las una unos unas y o en con para por del al es
  il lo gli uno di da della dello dei delle per che e um uma os do da dos das em na no nas nos ao com
  het een van voor met og och av til ett som med pa w i z na dla jest`);
/** A text that speaks to its reader describes nothing. */
const TO_READER = /\b(?:ignore|disregard|please|you (?:must|should|shall|are|have to|need to))\b/i;
/** "Available on phones" and "beautiful" say how a thing is, and not what it is. */
const NO_NOUN = /(?:.{3}[ai]ble|.{2}ful|.{3}ous|.{3}less)$/;
/** All of it is English text, without quotation marks, markup, addresses and the like. */
const PLAIN_WORD = /^[A-Za-z0-9][A-Za-z0-9+#&./’'-]*$/;
const TITLED = /^\p{Lu}\p{Ll}[\p{L}’'-]*$/u;
const MOST_WORDS = 4;
/** A phrase that goes on for longer is a sentence whose grammar we do not know. */
const LONGEST_PHRASE = 12;

const isWhere = (word: string) => /-(?:based|born)$/.test(word) || word.split("-").every((part) => WHERE.has(part));
const isWhen = (word: string) => WHEN.has(word) || /^(?:1\d|20)\d\ds?$/.test(word) || /^\d+(?:st|nd|rd|th)(?:-century)?$/.test(word) || word === "century";
const small = (word: string) => word.toLowerCase();

/** The text after "Name is a", "Name: a" or "A", or null when the sentence is about something else. `article`: "a" or "an" stood there. */
function saidOf(sentence: string, name: string): { text: string; article: boolean } | null {
  let text = sentence.trim();
  const bare = text.replace(/^the\s+/i, "");
  const end = endOfName(bare, name);
  if (end > 0) {
    const verb = /^(?:\s+(?:is|are)\s+|\s*[:,]\s+|\s+[-–—]\s+)/.exec(bare.slice(end));
    if (!verb) return null; // "Name player" is a longer name, and "Name was a …" tells of the past
    text = bare.slice(end + verb[0].length);
  }
  const article = /^an?\s+/i.exec(text);
  return { text: article ? text.slice(article[0].length) : text, article: article !== null };
}

/** The words of the phrase itself, or null when it is not one we can read. */
function phraseOf(text: string): string[] | null {
  // A bracket, a colon and a dash end the phrase. So does a comma, when a new phrase or something about the thing begins after it.
  const [first = ""] = text.split(/[;(]|:\s|\s[-–—]\s/);
  const words = first.trim().split(/\s+/).filter(Boolean);
  const phrase: string[] = [];
  for (const [i, given] of words.entries()) {
    const word = small(given.replace(/[,.]$/, ""));
    const next = small(words[i + 1]?.replace(/[,.]$/, "") ?? "");
    if (ABOUT_IT.test(word) || (DONE.test(word) && (ABOUT_IT.test(next) || /^\d/.test(next)))) {
      // "Line of knives", "maker of pianos": what it is stands behind the noun.
      if (word === "of") return null;
      break;
    }
    if (phrase.length > 0 && phrase.at(-1)!.endsWith(",") && /^(?:an?|the)$/.test(word)) break;
    phrase.push(given);
    if (phrase.length > LONGEST_PHRASE) return null;
  }
  return phrase;
}

/**
 * The kind in a description, in its own words, or null when they are not clear. `sort` is "phrase" for a source whose
 * descriptions are always such a phrase, and "free" for one in which anything may stand: there it must begin with "a".
 */
export function kindRead(description: string, name: string, sort: "phrase" | "free"): string | null {
  // What is read stands at the start, so a very long text costs nothing.
  const start = description.slice(0, 600).normalize("NFKC").replace(/\s+/g, " ").trim();
  if (TO_READER.test(start) || timeOf("", name, start) === "former") return null;
  const said = saidOf(start.split(/(?<=\p{Ll}{2}|\d{2})[.!?](?:\s|$)/u)[0]!, name);
  if (!said || (sort === "free" && !said.article)) return null;
  // Then it speaks of the name, and is not what the name is.
  if (mentions(said.text, name)) return null;

  const phrase = phraseOf(said.text);
  if (!phrase) return null;
  const words = phrase.map((word) => word.replace(/[,.]$/, ""));
  if (!words.every((word) => PLAIN_WORD.test(word))) return null;
  if (words.some((word) => SMALL.has(small(word)) || OTHER_TONGUE.has(word) || OTHER_TONGUE.has(small(word)) || NOT_ONE.test(small(word)))) return null;

  // The noun ends the phrase, so of several parts only the last one surely holds it.
  const joint = phrase.findLastIndex((word, i) => i < phrase.length - 1 && (word.endsWith(",") || /^(?:and|or|&)$/.test(word)));
  let kind = words.slice(joint + 1);
  // "San Francisco bicycle maker": two capitals at the start are a name of a place or a person.
  const names = kind.findIndex((word) => !TITLED.test(word));
  if (names >= 2) kind = kind.slice(names);
  kind = kind.slice(kind.findLastIndex((word) => isWhen(small(word)) || isWhere(small(word))) + 1);
  while (kind.length > 0 && LOOSE.has(small(kind[0]!))) kind.shift();
  kind = kind.slice(-MOST_WORDS);

  const noun = kind.at(-1);
  if (!noun || !/[a-z]{2}|^[A-Z]{2,}$/.test(noun) || NO_NOUN.test(noun)) return null;
  // English writes a noun in small letters. A capital there is a name, a title or another language.
  if (TITLED.test(noun) && !(kind.length === 1 && words.length === 1)) return null;
  if (kind.every((word) => GENERAL.has(small(word)) || LOOSE.has(small(word)))) return null;
  while (kind.length > 1 && kind.join(" ").length > 40) kind.shift();
  if (kind.every((word) => GENERAL.has(small(word)))) return null;
  const text = kind.map((word, i) => (i === 0 && TITLED.test(word) ? small(word) : word)).join(" ");
  try {
    return parseKind(text) === text ? text : null;
  } catch (error) {
    if (error instanceof KindError) return null;
    throw error;
  }
}

const endsWith = (text: string, end: string) => ` ${text}`.endsWith(` ${end}`);
/** "Chat software" and "team chat software" are one kind. */
export const isSameKind = (a: string, b: string): boolean => {
  const [one, other] = [a, b].map((kind) => kind.split(/[\s-]+/).map((word) => fold(word).replace(/([^su])s$/, "$1")).join(" ")) as [string, string];
  return endsWith(one, other) || endsWith(other, one);
};
