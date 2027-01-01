/**
 * The real pages and answers of the registers in `fixtures/real`, each fetched once; its own line there says from where and when. Nothing is fetched here.
 * A service that loads pages gives the html as text. What firecrawl gave for the page without results is in `uk-none-firecrawl.json`, and our
 * step writes "the main part" just so (RP10). What it gave for a page with 20 rows, of another name, is in `uk-found-firecrawl.json` (RP11). For
 * tavily and exa we did not see these pages. There the step is ours, made after what they gave for this site in `fixtures/register.json`.
 */
import { readFileSync } from "node:fs";

const file = (name: string): string => readFileSync(new URL(`fixtures/real/${name}`, import.meta.url), "utf8");
/** An answer in JSON as the source gave it. */
export const real = (name: "gleif-found" | "gleif-none" | "gleif-ended" | "com-found" | "com-none" | "uk-none-firecrawl" | "uk-found-firecrawl"): any => JSON.parse(file(`${name}.json`)).body;
export const TITLE = "Company search results - Find and update company information - GOV.UK";

/** `from`: the address of the page, when links are written whole. */
interface Way { links: "whole" | "as written" | "none"; bullets: boolean; from?: string }
/** Html as markdown: headings, items, links and images with their marks, every other block on a line of its own. */
function markdown(html: string, { links, bullets, from }: Way): string {
  let text = "";
  let link: { href: string; title: string } | null = null;
  // The items of a list stand close together when none of them holds a block.
  const marked = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<ul\b(?:(?!<\/ul>)[\s\S])*<\/ul>/g, (list) => (bullets && !/<(?:h\d|p|div)\b/.test(list) ? list.replace(/<(\/?)li\b/g, "<$1li data-close") : list));
  for (const [, close, tag = "", attributes = "", words] of marked.matchAll(/<(\/?)([a-z][a-z0-9]*)([^>]*)>|([^<]+)/gi)) {
    const name = tag.toLowerCase();
    if (words !== undefined) {
      const said = words.replace(/\s+/g, " ");
      text += /[\s[]$/.test(text) || text === "" ? said.trimStart() : said;
    } else if (/^h[1-6]$/.test(name)) text = close ? `${text.trimEnd()}\n\n` : `${/- $/.test(text) ? text : `${text}\n\n`}${"#".repeat(Number(name[1]))} `;
    else if (name === "li" && attributes.includes("data-close")) text += close ? "" : "\n- ";
    else if (name === "li") text += close ? "\n\n" : bullets ? "\n\n- " : "\n\n";
    else if (name === "a" && links !== "none") {
      if (!close) {
        link = { href: /href="([^"]*)"/.exec(attributes)?.[1] ?? "", title: /title="([^"]*)"/.exec(attributes)?.[1] ?? "" };
        text += "[";
      } else if (link) {
        text = `${text.trimEnd()}](${links === "whole" && link.href ? new URL(link.href, from).href : link.href}${link.title && ` "${link.title}"`})`;
        link = null;
      }
    } else if (name === "img") text += `\n\n![](${/src="([^"]*)"/.exec(attributes)?.[1]})`;
    else if (["p", "div", "br", "ul", "button", "section", "header", "footer", "nav", "main", "article"].includes(name)) text += "\n\n";
  }
  return text.replace(/[ \t]*\n[ \t]*/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
const between = (html: string, from: string, to: string): string => {
  const start = html.indexOf(from);
  const end = html.indexOf(to, start);
  if (start < 0 || end < 0) throw new Error(`not in the page: ${from}`);
  return html.slice(start, end + to.length);
};
export type Body = (url: string, title?: string) => object;
/** What each service would make of the page, and the body of its answer. */
export function shapesOf(name: "uk-rows" | "uk-none"): Record<string, { text: string; body: Body }> {
  const html = file(`${name}.html`);
  const list = name === "uk-rows" ? between(html, "<ul id='results'", "</ul>") : between(html, '<div id="no-results"', "</div>");
  const one = (text: string): { text: string; body: Body } => ({ text, body: (url, title = TITLE) => ({ success: true, data: { markdown: text, metadata: { statusCode: 200, title, url } } }) });
  const whole: Way = { links: "whole", bullets: true, from: /Source: ([^\s,]+)/.exec(html)![1]! };
  // The form and the menu are not in what firecrawl gives.
  const main = between(html, "<main", "</main>").replace(/<(nav|form)\b[\s\S]*?<\/\1>/g, "");
  const bare = html.replace(/<(header|nav|button|section)\b[\s\S]*?<\/\1>/g, "").replace(/<ul (?:class="search-tabs"|class="govuk-footer[^"]*")[\s\S]*?<\/ul>/g, "").replace(/<a (?![^>]*(?:\/company\/|cookies))[\s\S]*?<\/a>/g, "");
  const tavily = markdown(bare, { links: "as written", bullets: false });
  const exa = `${TITLE}\n\n# Search results \n\n## Company results\n\n${markdown(list, { links: "none", bullets: true })}\n\n© Crown copyright`;
  return {
    "firecrawl, the results alone": one(markdown(list, whole)),
    "firecrawl, the main part": one(markdown(main, whole)),
    "firecrawl, the whole page": one(markdown(html, whole)),
    tavily: { text: tavily, body: (url, title = TITLE) => ({ results: [{ url, title, images: [], raw_content: tavily }], failed_results: [] }) },
    exa: { text: exa, body: (url, title = TITLE) => ({ results: [{ id: url, url, title, text: exa }], statuses: [{ id: url, source: "crawled", status: "success" }] }) },
  };
}
