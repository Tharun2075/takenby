export interface Name {
  /** As typed, tidied. */
  display: string;
  /** The label used in domains; empty when there are no Latin letters or digits. */
  slug: string;
  /** For the cache. */
  key: string;
}

export class NameError extends Error {}

const MAX_LENGTH = 50;

/** Letters that no accent rule takes apart, as people spell them in a domain. */
const SPELLED: Record<string, string> = { ø: "o", ł: "l", ß: "ss", æ: "ae", œ: "oe", đ: "d", ð: "d", þ: "th", ı: "i", ħ: "h" };
/** Signs that make another name: C++ is not C. Others, such as a hyphen or a dot, do not matter. */
const SIGNS = /[+#@$%*]/gu;

/** Takes out the signs that nobody can see, such as a zero-width space or a soft hyphen. */
export const withoutHidden = (text: string): string => text.replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, "");

/** So much of a title is quoted and read as an offer or a refusal, whoever gave it. So neither depends on what nobody sees. */
const LONGEST_TITLE = 120;
/** A title in one line, cut to so many signs. */
export function cutTitle(text: string, most = LONGEST_TITLE): string {
  const line = withoutHidden(text).replace(/[\p{Cc}\s]+/gu, " ").trim();
  const signs = [...line];
  return signs.length > most ? `${signs.slice(0, most - 1).join("").trimEnd()}…` : line;
}

const plain = (text: string): string =>
  withoutHidden(text).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[øłßæœđðþıħ]/g, (letter) => SPELLED[letter]!);

/** Lower case, no accents; only letters, digits and signs that matter. */
export function fold(text: string): string {
  return plain(text).replace(/[^\p{L}\p{N}+#@$%*]/gu, "");
}

export function parseName(input: string): Name {
  if (/\p{Cc}/u.test(input)) throw new NameError("The name contains characters that cannot be checked.");
  const display = withoutHidden(input).normalize("NFKC").trim().replace(/\s+/g, " ");
  if (!display) throw new NameError("Type a name to check.");
  const markup = /[<>{}[\]\\|^`~=]/.exec(display)?.[0];
  if (markup) throw new NameError(`A name cannot contain "${markup}". Type the plain name.`);
  if (display.length > MAX_LENGTH) throw new NameError(`The name is longer than ${MAX_LENGTH} characters.`);
  const folded = fold(display);
  if (!/[\p{L}\p{N}]/u.test(folded)) throw new NameError("The name needs at least one letter or digit.");
  // Half a name is another name, so when anything is lost there is no label at all.
  return { display, slug: lostInDomain(display) ? "" : folded, key: display.toLowerCase() };
}

/** The first letter or sign that a domain cannot hold. */
export const lostInDomain = (display: string): string | undefined => /[^a-z0-9]/.exec(fold(display))?.[0] ?? /&/.exec(display)?.[0];

/** The longest label a domain may have. */
const LONGEST_LABEL = 63;
/**
 * How a domain may spell the name. Only "&" has two ways, "and" or nothing: "A & B" is aandb and ab. Empty when a letter
 * or another sign would be lost, because that makes another name.
 */
export function spellingsOf(display: string): string[] {
  const bare = fold(display);
  if (/[^a-z0-9]/.test(bare)) return [];
  const joined = fold(display.replace(/^[\s&]+|[\s&]+$/g, "").replace(/&+/g, " and "));
  return [...new Set([joined, bare])].filter((label) => label !== "" && label.length <= LONGEST_LABEL);
}
/** The host's domain is one of these spellings, however its hyphens are set: zuva-qen.com is an address of "Zuva-Qen" too. */
export const hasLabel = (host: string, labels: string[]): boolean => labels.includes(domainLabel(host).replaceAll("-", ""));
export const isOwnHost = (host: string, display: string): boolean => hasLabel(host, spellingsOf(display));
/** Longer .com names, for when the .com itself is gone. */
export const longerOf = (label: string): string[] => [`get${label}`, `try${label}`, `${label}hq`, `${label}app`];
/** The hosts whose domain is the name, or one of the longer names. */
export function ownHosts(urls: URL[], display: string): string[] {
  const labels = spellingsOf(display).flatMap((label) => [label, ...longerOf(label)]);
  return [...new Set(urls.map((url) => url.hostname))].filter((host) => hasLabel(host, labels));
}
/** The same name with "and" for "&", as others may write it. */
export const withAnd = (display: string): string => display.replace(/\s*&+\s*/g, " and ");

/** What an encyclopedia title keeps of the way a name was typed: all capitals but the first, which it sets itself. */
export const titleKey = (display: string): string => display.charAt(0).toUpperCase() + display.slice(1);

/** "stack overflow" gives "Stack Overflow". Undefined when only the first letter would change, as that makes no other page. */
export function inTitleCase(display: string): string | undefined {
  const titled = display.replace(/(^|[\s-])(\p{Ll})/gu, (_, before: string, letter: string) => before + letter.toUpperCase());
  return titled.slice(1) === display.slice(1) ? undefined : titled;
}

export const MOST_NAMES = 5;

/** One name, or a shortlist separated by commas. A name typed twice counts once. */
export function parseNames(input: string): Name[] {
  const typed = input.split(/[,;\n]+/).filter((part) => part.trim());
  const all = typed.map(parseName);
  const names = all.filter((name, i) => all.findIndex((other) => other.key === name.key) === i);
  if (names.length === 0) throw new NameError("Type a name to check.");
  if (names.length > MOST_NAMES) throw new NameError(`Compare up to ${MOST_NAMES} names. You gave ${names.length}.`);
  return names;
}

export function sameName(a: string, b: string): boolean {
  const folded = fold(a);
  return folded !== "" && folded === fold(b);
}

const ROMAN: [string, number][] = [["x", 10], ["ix", 9], ["v", 5], ["iv", 4], ["i", 1]];
/** "VII" as "7", up to 39. Only in a name of several words, because one alone is a word of its own. */
function withDigits(word: string): string {
  if (!/^(?=.)x{0,3}(?:ix|iv|v?i{0,3})$/i.test(word)) return word;
  let [rest, sum] = [word.toLowerCase(), 0];
  for (const [sign, worth] of ROMAN) for (; rest.startsWith(sign); rest = rest.slice(sign.length)) sum += worth;
  return String(sum);
}
/** Letters that are also written as two, with a sign or without one. */
const WRITTEN_OUT: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue", ø: "oe", å: "aa" };
/**
 * True when both are the same name, only written in another way: capital letters, accents or their written-out forms (ue for
 * ü), hyphens, spaces and apostrophes, "and" for "&", Roman numerals for digits. A changed, missing or added letter is not.
 */
export function isSameWriting(a: string, b: string): boolean {
  const ways = (text: string): string[] => {
    const words = withAnd(text).normalize("NFC").toLowerCase().split(/[\s-]+/).filter(Boolean);
    const joined = words.map((word) => (words.length > 1 ? withDigits(word) : word)).join(" ");
    return [joined, joined.replace(/[äöüøå]/g, (letter) => WRITTEN_OUT[letter]!)].map(fold);
  };
  return sameName(a, b) || ways(a).some((way) => way !== "" && ways(b).includes(way));
}
/** How many letters must be added, left out, changed or swapped with the next one to make `b` of `a`. */
export function lettersApart(a: string, b: string): number {
  const rows = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const swapped = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? rows[i - 2]![j - 2]! + 1 : Infinity;
      row.push(Math.min(rows[i - 1]![j]! + 1, row[j - 1]! + 1, rows[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1), swapped));
    }
    rows.push(row);
  }
  return rows[a.length]![b.length]!;
}
/** A number in place of letters, or another number, is no spelling: "Super Bowl 40" and "Super Bowl XL". */
const numbersIn = (folded: string) => folded.replace(/\P{N}+/gu, " ").trim();
const NUMERAL = /^(?=.)m{0,3}(?:cm|cd|d?c{0,3})(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})$/i;
/** The words of a longer name that are Roman numerals or sizes. "Rocky IV" is no spelling of "Rocky VI", nor XL of XXL. */
const signsOf = (name: string): string => {
  const words = name.toLowerCase().split(/[\s-]+/).filter(Boolean);
  return words.length > 1 ? words.filter((word) => NUMERAL.test(word) || /^x*[sml]$/.test(word)).join(" ") : "";
};
/** The same numbers, numerals and sizes in both. */
export const isSameSigns = (a: string, b: string): boolean => numbersIn(fold(a)) === numbersIn(fold(b)) && signsOf(a) === signsOf(b);
/** Another spelling of nearly the same letters: "calibre" and "caliber". One letter in four may differ, and one in a short name. */
export function isNearSpelling(a: string, b: string): boolean {
  const [one, other] = [fold(a), fold(b)];
  const shorter = Math.min(one.length, other.length);
  return shorter >= 3 && numbersIn(one) === numbersIn(other) && signsOf(a) === signsOf(b) && !isSameWriting(a, b) && lettersApart(one, other) <= Math.max(1, Math.floor(shorter / 4));
}

const LEGAL_ENDINGS = new Set(
  ("ab ag aps as asa bv bvba co company corp corporation doo eood gmbh inc incorporated kft kg kk llc llp lp ltd ltda " +
    "limited mbh nv oo oy oyj ou plc private pte pty pvt sa sab sarl sas se sl spa spzoo sro srl ug").split(" "),
);

/** The words of the name of a company, with its legal ending. */
export const companyWords = (legal: string): string[] => legal.replace(/\./g, "").split(/[\s,()/]+/).filter(Boolean);
/** "Acme Inc." as "Acme". Never empty. */
export function withoutLegalEnding(legal: string): string {
  const words = companyWords(legal);
  while (words.length > 1 && LEGAL_ENDINGS.has(fold(words.at(-1)!))) words.pop();
  return words.join(" ");
}
/** Equal once endings such as Inc, GmbH or S.r.l. are taken off. */
export function sameLegalName(legal: string, name: string): boolean {
  if (sameName(legal, name)) return true;
  const words = legal.replace(/\./g, "").split(/[\s,()/&]+/).filter(Boolean);
  while (words.length > 1 && LEGAL_ENDINGS.has(fold(words.at(-1)!))) words.pop();
  return sameName(words.join(" "), name);
}

/** The same company name: legal endings and another way to write it make no difference. */
export const isSameCompany = (called: string, name: string): boolean => sameLegalName(called, name) || isSameWriting(withoutLegalEnding(called), name);

/** Lower case words without accents or signs, one space between them. */
export const wordsOf = (text: string): string =>
  plain(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(" ");

/** True when the name stands in the text as whole words. */
export function mentions(text: string, name: string): boolean {
  if (name.match(SIGNS) && !plain(text).includes(plain(name))) return false;
  return ` ${wordsOf(text)} `.includes(` ${wordsOf(name)} `);
}

/** Stands for another person's account in a saved run. */
export const ACCOUNT_LEFT_OUT = "(account left out)";
/** "owner/name", or a sentence's beginning without the owner where the account is left out. */
export function projectName(path: string): string {
  const [owner, project] = path.split("/");
  return owner === ACCOUNT_LEFT_OUT ? `A code project named ${project}` : path;
}

const SECOND_LEVEL =new Set(["ac", "co", "com", "gov", "net", "org"]);

/** "www.linear.co.uk" gives "linear". */
export function domainLabel(host: string): string {
  const parts = host.toLowerCase().split(".").slice(0, -1);
  if (parts.length > 1 && SECOND_LEVEL.has(parts.at(-1)!)) parts.pop();
  return parts.at(-1) ?? "";
}

/** Links come from other people's data, so only plain web links are kept. */
export function webLink(url: string): URL | null {
  const parsed = URL.parse(url);
  return parsed && (parsed.protocol === "https:" || parsed.protocol === "http:") ? parsed : null;
}
