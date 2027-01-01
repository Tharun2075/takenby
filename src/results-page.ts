/**
 * What the page of results of UK Companies House says besides its companies, from the real pages of 1 January 2027 (tests/fixtures/real).
 * A page that holds anything else may be a failing one, so "none" is not believed of it. That is a rule about what is known, not a list of errors.
 */

/** The longest first, as some are a part of others. Case does not count. */
const byLength = (texts: string[]): string[] => texts.map((text) => text.toLowerCase()).sort((a, b) => b.length - a.length);
const KNOWN = [
  "Cookies on Companies House services", "We use some essential cookies to make our services work", "We'd also like to use analytics cookies so we can understand how you use our services and to make improvements",
  "Accept analytics cookies", "Reject analytics cookies", "View cookies", "You've accepted analytics cookies", "You've rejected analytics cookies", "You can change your cookie settings at any time", "Hide this message",
  "We use cookies to make our services work and collect analytics information", "To accept or reject analytics cookies, turn on JavaScript in your browser settings and reload this page",
  "Skip to main content", "GOV.UK", "Find and update company information", "Companies House does not check the accuracy of the information filed", "link opens a new window", "Link opens in new window", "Link opens in new tab",
  "Sign in / Register", "Please press ENTER to search", "Advanced company search", "Company search results", "Search results", "Company results",
  "Search for companies or officers", "Search for disqualified officers", "Search for", "Companies", "Officers", "Disqualifications", "All", "selected", "Search",
  "No results found", "There are no results that match your search", "Try searching again using different search criteria",
  "Is there anything wrong with this page?", "Policies", "Cookies", "Contact us", "Accessibility statement", "Developers", "Built by", "Companies House",
];
/** With these its foot begins. What comes after says nothing of the results. */
const FOOT = ["tell us what you think of this service", "support links", "crown copyright"];
/** These stand there only beside companies. */
const BESIDE_ROWS = ["Matching previous names", "matches found", "Previous page", "Next page", "Previous", "Next", "Page"];

const ALONE = byLength([...KNOWN, ...FOOT]);
const WITH_ROWS = byLength([...ALONE, ...BESIDE_ROWS]);

/** The line as a reader sees it: without the address of a link, and with the words of a picture. */
const seen = (line: string): string => line.replace(/\]\([^)]*\)/g, "").replace(/!?\[/g, "").replaceAll("’", "'").toLowerCase();
const less = (line: string, texts: string[]): string => texts.reduce((rest, text) => rest.replaceAll(text, " "), line);
const isEmpty = (rest: string, digits: boolean): boolean => !(digits ? /\p{L}/u : /[\p{L}\p{N}]/u).test(rest);

/** Whether all that the line says is known from the real page. Numbers are known only beside companies, where pages are counted. */
export const isKnownLine = (line: string, hasRows: boolean): boolean => isEmpty(less(seen(line), hasRows ? WITH_ROWS : ALONE), hasRows);
export const isFoot = (line: string): boolean => FOOT.some((text) => seen(line).includes(text)) && isKnownLine(line, false);
/** What a line inside a row may say before that of the number: earlier names, which stand in capitals. */
export const isOfRow = (line: string): boolean => { const rest = line.replace(/Matching previous names:?/i, ""); return rest === rest.toUpperCase(); };
