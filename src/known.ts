/**
 * What kind of thing a holder of the name is, read from what a source says of it: "Swedish audio streaming service" is an
 * "audio streaming service". It is a rule of grammar: the noun that ends the phrase, with the words before it. The word
 * lists in known-words.ts only say what is left out, or what makes a text unclear. Nothing here leads from a name, a service or a word
 * to a kind. When in doubt nothing is read, and then the visitor is asked as before.
 */
import { timeOf } from "./former.ts";
import { ABOUT_IT, DONE, isUncounted, KindError, NOT_ONE, parseKind } from "./kind.ts";
import { ALONE, BARE, BOUND, COPY, DOING, EMPTY, GENERAL, HOW, LOOSE, LOOSE_PAIR, MADE_WITH, NAMED, NO_DOER, ON_SCREEN, OTHER_TONGUE, PART, RELATION, RUNS_ON, SAYS_FOR, SMALL, STATE, THING, VAGUE, WHEN, WHERE } from "./known-words.ts";
import { endOfName } from "./meanings.ts";
import { fold, mentions } from "./names.ts";

/** A kind, in the words of the source at `source`. `says` is the start of what stands there, as it stands there. */
export interface Known { kind: string; source: string; says: string }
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

/** A text that speaks to its reader describes nothing. */
const TO_READER = /\b(?:ignore|disregard|please|you (?:must|should|shall|are|have to|need to))\b/i;
/** Forms that no noun for a thing has: "available", "beautiful", "interactive", "slightly", "known". */
const SUPERLATIVE = /.{3}est$/;
const MANY = /(?:[^su]s|data|information)$/;
const NO_NOUN = /(?:.{3}[ai]ble|.{2}ful|.{3}ous|.{3}less|.{3}ish|.{3}tive|.{3}sive|.{4}ical|.{3}ly|.{2}ed|.{2}ing)$/;
/** Nouns of these forms. */
const NOUN = /^(?:vegetable|table|cable|collective|cooperative|locomotive|detective|forest|harvest|contest|request|interest|assembly|family|supply|weekly|daily|monthly|quarterly|feed|seed|shed|embed|breed|newsfeed|string|spring|building|painting|drawing|clothing|wedding|recording|housing|bearing|earring|offering)$/;
/** Endings behind a hyphen that say how a thing is made or used: "git-based", "production-ready", "easy-to-use". */
const HOW_TAIL = /-(?:based|backed|driven|powered|first|only|ready|friendly|agnostic|hosted|platform|performance|weight|rich|in-one|to-use|generation|grade|class|quality|free|safe|aware|oriented|centric|focused|written|native|level|scale|end|purpose|style|size|sized|featured|threaded|tested|contained|configuration|config|dependency|growing|speed|play|in|up|bit|compatible|enabled|embedded|kawaii|like)$/;
/** All of it is English text, without quotation marks, markup, addresses and the like. */
const PLAIN_WORD = /^[A-Za-z0-9][A-Za-z0-9+#&./’'-]*$/;
const TITLED = /^\p{Lu}\p{Ll}[\p{L}’'-]*$/u;
/** "Collaboration software" begins with a common word, and "Quillsoft software" with a name. */
const COMMON = /(?:tion|sion|ment|ity|ance|ence|ics|logy|graphy|ware|.{3}ing|work|place|al|age)$/;
/**
 * "(1950-1987)" and "(1964-74)": it had an end, like "from 1950 to 1987". "1950-present" and "2005-" have none, and "2019-05" is a month.
 * Only the reader goes by this: a series of "2008–2013" can still be seen, so the advice does not call it former.
 */
function hasClosedYears(text: string): boolean {
  if (/\b(?:1[5-9]|20)\d\d\s*[-–—]\s*(?:$|[),;]|(?:the )?(?:present|today|now)\b)/i.test(text)) return false;
  return [...text.matchAll(/\b((?:1[5-9]|20)\d)(\d)\s*[-–—]\s*((?:1[5-9]|20)\d\d|\d\d)\b(?![-–—\d])/g)].some(([, decade, one, end]) => {
    const last = Number(end!.length === 2 ? decade!.slice(0, 2) + end : end);
    return last >= Number(decade! + one) && last <= new Date().getFullYear();
  });
}
const MOST_WORDS = 4;
/** A phrase that goes on for longer is a sentence whose grammar we do not know. */
const LONGEST_PHRASE = 12;

const small = (word: string) => word.toLowerCase();
const partsOf = (word: string) => small(word).split("-");
/** "Client side", "server-side": one word in two. What is cut into it, or left of it, is wrong. */
const isOnSide = (word: string, before = "") => (partsOf(word).at(-1) === "side" && (before !== "" || word.includes("-")));
/** Behind the phrase, in brackets or after a comma or a dash: "a chat server (deprecated)". */
const STATE_AFTER = new RegExp(String.raw`(?:[(\[,;:]|\s[-–—])\s*(?:(?:now|currently|since|long|mostly|officially)[\s-]+)?(?:${[...STATE].join("|")})\b`, "i");
/** "American", "Berlin-based": it says where, and nothing about the thing. */
export const isWhere = (word: string) => /-(?:based|born)$/.test(word) ? /^\p{Lu}/u.test(word) && !/^(?:git|cloud|web|text|term|llm|ai)/i.test(word) : small(word).split("-").every((part) => WHERE.has(part));
const isWhen = (word: string) => WHEN.has(word) || /^(?:1\d|20)\d\ds?$/.test(word) || /^\d+(?:st|nd|rd|th)(?:-century)?$/.test(word) || word === "century";
/** Of these names we know that they are names, wherever they stand. */
const ownName = (word: string) => /^(?:Android|Windows|Linux|Mac|Unix)$/.test(word) || (MADE_WITH.has(small(word)) && !HOW.has(small(word)));
const isAdverb = (word: string) => /.{3}ly$/.test(word) && !NOUN.test(word) && !LOOSE.has(word);
/** It only praises, or says when, how or where it is made. "Audio" and "text" say what the thing is for. */
const saysHow = (given: string): boolean => {
  const word = small(given);
  return LOOSE.has(word) || HOW.has(word) || isWhen(word) || isWhere(given) || HOW_TAIL.test(word) || (NO_NOUN.test(word) && !/.ing$/.test(word) && !NOUN.test(word));
};
/** Whether a word before the noun says what the thing is or does. A noun that says little asks for more. */
function saysWhat(given: string, noun: string): boolean {
  const word = small(given);
  if (saysHow(given) || RUNS_ON.has(word) || MADE_WITH.has(word) || VAGUE.has(word)) return false;
  return !GENERAL.has(noun) || ((!GENERAL.has(word) || SAYS_FOR.has(word)) && !ON_SCREEN.has(word) && (!TITLED.test(given) || PART.has(noun)));
}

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

/** Begins what is said about the thing. "Based" does so only before "on": "a Python based tool" goes on. */
const isAbout = (word: string, next: string) => ABOUT_IT.test(word) || DOING.has(word)
  || (DONE.test(word) && (ABOUT_IT.test(next) || /^\d/.test(next)) && !(word === "based" && !/^(?:on|in|at|upon|around|off)$/.test(next)));

/** The words of the phrase itself, up to its noun, or null when it is not one we can read. */
function phraseOf(text: string): string[] | null {
  // What stands in brackets is left out when the phrase was over before them. "A cat(1) clone" and "an engineering (SRE) framework" go on.
  const open = text.replace(/ \([^()]*\)(?=\s*(?:$|[,;:]|[-–—]\s))/g, "").replace(/ \([^()]*\)(?= ([\p{L}]+)(?: ([\p{L}\d]+))?)/gu, (all, word: string, next = "") => (isAbout(small(word), small(next)) ? "" : all));
  // A colon and a dash end the phrase, and so does what is said about the thing.
  const [first = ""] = open.split(/;|:\s|\s[-–—]\s/);
  const words = first.trim().split(/\s+/).filter(Boolean);
  let phrase: string[] = [];
  for (const [i, given] of words.entries()) {
    const bare = given.replace(/,$/, "");
    const word = small(bare);
    const next = small(words[i + 1]?.replace(/,$/, "") ?? "");
    if (isAbout(word, next)) {
      // "Line of knives", "maker of pianos": what it is stands behind the noun.
      if (word === "of") return null;
      // "A language first released in 1987", "a game now made by Quill".
      while (/^(?:first|now|also|still|then|once|originally|currently|formerly|mainly|mostly|primarily|commonly|later)$/.test(small(phrase.at(-1) ?? ""))) phrase.pop();
      break;
    }
    const joins = /^(?:and|or|&)$/.test(word);
    if (!joins) phrase.push(bare);
    if (phrase.length > LONGEST_PHRASE) return null;
    if (!joins && !given.endsWith(",")) continue;
    // After its noun a comma may begin what is said about it. Two nouns that are joined are two things.
    if (!joins && isAbout(next, small(words[i + 2] ?? ""))) break;
    // "Fast, small" and "free and open-source" only come before the noun.
    if (!phrase.every(saysHow)) return null;
    phrase = [];
  }
  return phrase;
}

/** Whether the word can end a kind: it names a thing by itself, or with the words before it. */
function isThing(noun: string, before: string[], sort: "phrase" | "free"): boolean {
  const word = small(noun);
  const last = small(before.at(-1) ?? "");
  if (NAMED.has(`${last} ${word}`)) return true;
  if (RELATION.has(partsOf(word).at(-1)!) || (GENERAL.has(word) && RELATION.has(partsOf(last).at(-1)!) && !NAMED.has(`${small(before.at(-2) ?? "")} ${last}`))) return false;
  if (EMPTY.has(word) || /\d/.test(word) || !/[a-z]{2}|^[A-Z]{2,}$/.test(noun)) return false;
  if (!THING.has(word) && (saysHow(noun) || isAdverb(word) || (NO_NOUN.test(word) && !NOUN.test(word)))) return false;
  // In "A … cameras" the words were read wrongly, so there a noun must be known, or do something.
  if (sort === "free" && !THING.has(word) && (!/.{3}(?:er|or)$/.test(word) || NO_DOER.has(word) || WHERE.has(word))) return false;
  const asksMore = GENERAL.has(word) || BARE.has(word) || (sort === "free" && !ALONE.has(word));
  return !asksMore || before.some((w, i) => saysWhat(w, word) || BOUND.has(`${small(w)} ${small(before[i + 1] ?? "")}`));
}

/**
 * The kind in a description, in its own words, or null when they are not clear. `sort` is "phrase" for a source whose
 * descriptions are always such a phrase, and "free" for one in which anything may stand: there it must begin with "a".
 */
export function kindRead(description: string, name: string, sort: "phrase" | "free"): string | null {
  // What is read stands at the start, so a very long text costs nothing.
  const start = description.slice(0, 600).normalize("NFKC").replace(/\s+/g, " ").trim();
  if (TO_READER.test(start) || timeOf("", name, start) === "former") return null;
  const said = saidOf(start.split(/(?<=\p{Ll}{2}|\d{2})[.!?](?:\s|$)/u)[0]!.replace(/[\p{Extended_Pictographic}\uFE0F\s]+$/u, ""), name);
  if (!said || (sort === "free" && !said.article)) return null;
  // Then it speaks of the name, and is not what the name is.
  if (mentions(said.text, name)) return null;
  if (STATE_AFTER.test(said.text) || hasClosedYears(said.text)) return null;

  const words = phraseOf(said.text);
  if (!words || !words.every((word) => PLAIN_WORD.test(word))) return null;
  if (words.some((word) => (word !== "US" && SMALL.has(small(word))) || OTHER_TONGUE.has(word) || OTHER_TONGUE.has(small(word)) || NOT_ONE.test(small(word)))) return null;

  if (words.some((word, i) => isOnSide(word, words[i - 1]) || partsOf(word).some((part) => STATE.has(part)))) return null;

  // Only the first word of a text has a capital for no other reason. Whether it is a name we cannot see, so before a noun that says little it must have the form of a common word.
  const [opens = ""] = words;
  const capital = !said.article && TITLED.test(opens) && !ownName(opens);
  let kind = words;
  for (;;) {
    const [first, second = ""] = kind;
    if (!first || BOUND.has(`${small(first)} ${small(second)}`)) break;
    if (LOOSE.has(small(first))) {
      // Of "open sourced" the second word would stay.
      if (LOOSE_PAIR.has(`${small(first)} ${small(second)}`) && !LOOSE.has(small(second))) return null;
      kind = kind.slice(1);
      continue;
    }
    // "San Francisco bicycle maker": two capitals at the start are a name of a place or a person. A project may be for a program of such a name.
    const names = sort === "phrase" ? kind.findIndex((word) => !TITLED.test(word)) : 0;
    if (names > 2 || (names === 2 && /^[IVX]+$/.test(kind[2] ?? ""))) return null;
    if (names === 2) kind = kind.slice(names);
    else if (LOOSE_PAIR.has(`${small(first)} ${small(second)}`) || small(second) === "based") kind = kind.slice(2);
    else if (small(first) === "based") kind = kind.slice(1);
    // "Highly configurable" is one word more.
    else if (isAdverb(small(first)) && !isWhen(small(first))) {
      // It may go with the next word only when that says how, and is not the first half of a pair: "fully cross platform chat client".
      const third = small(kind[2] ?? "");
      const pair = `${small(second)} ${third}`;
      if (!saysHow(second) && !/^multi|(?:ed|ing)$/.test(small(second)) && third !== "based") return null;
      if ((LOOSE_PAIR.has(pair) || BOUND.has(pair)) && !LOOSE.has(third)) return null;
      kind = kind.slice(2);
    }
    else if (HOW_TAIL.test(small(first)) || isWhen(small(first)) || (sort === "phrase" && isWhere(first))) kind = kind.slice(1);
    else break;
  }
  // Of a longer one only what says how it works may go, or a part of a word would stay.
  while (kind.length > MOST_WORDS && saysHow(kind[0]!) && !BOUND.has(`${small(kind[0]!)} ${small(kind[1]!)}`)) kind = kind.slice(1);
  const noun = kind.at(-1);
  if (!noun || kind.length > MOST_WORDS) return null;
  // English writes a noun in small letters. A capital there is a name, a title or another language.
  if (TITLED.test(noun) && !(kind.length === 1 && words.length === 1)) return null;
  // "The claimed oldest pub" is one of a kind, and "website covering issues" a sentence.
  if (kind.some((word) => SUPERLATIVE.test(word) && !NOUN.test(word)) || kind.some((word, i) => i > 0 && /.{3}ing$/.test(word) && GENERAL.has(small(kind[i - 1]!)) && MANY.test(noun))) return null;
  if (sort === "free" && kind.some((word) => COPY.has(small(word)))) return null;
  if (capital && kind[0] === opens && (kind.length !== 2 || COMMON.test(opens) || isUncounted(opens))) kind = [small(opens), ...kind.slice(1)];
  // "MD Ada Quill" is a name.
  if (sort === "phrase" && kind.some((word) => TITLED.test(word) && word !== opens && !ownName(word))) return null;
  if (!isThing(kind.at(-1)!, kind.slice(0, -1), sort)) return null;
  const text = kind.map((word, i) => (i === 0 && capital && word === opens ? small(word) : word)).join(" ");
  try {
    return parseKind(text) === text ? text : null;
  } catch (error) {
    if (error instanceof KindError) return null;
    throw error;
  }
}

const MOST_QUOTED = 90;
/** The start of the source's own description, for the page to quote. It is never cut before the end of the kind that was read in it. */
export function startOf(description: string, kind: string): string {
  const text = description.replace(/\s+/g, " ").trim();
  if (text.length <= MOST_QUOTED) return text;
  const at = text.toLowerCase().indexOf(kind.toLowerCase());
  const least = Math.max(MOST_QUOTED - 15, at < 0 ? 0 : at + kind.length);
  const space = text.indexOf(" ", least);
  // A word without an end is cut.
  return space < 0 && text.length <= least + 40 ? text : `${text.slice(0, space < 0 || space > least + 40 ? least : space)}…`;
}

const endsWith = (text: string, end: string) => ` ${text}`.endsWith(` ${end}`);
/** "Chat software" and "team chat software" are one kind. */
export const isSameKind = (a: string, b: string): boolean => {
  const [one, other] = [a, b].map((kind) => kind.split(/[\s-]+/).map((word) => fold(word).replace(/([^su])s$/, "$1")).join(" ")) as [string, string];
  return endsWith(one, other) || endsWith(other, one);
};
