/** The answers for one whole press on Ghostty: the recorded pages of the two registers, and what a live check showed. */
import { pause } from "./browser.ts";
import { answers, reply, type Sent } from "./helpers.ts";

/** What a live check of Ghostty showed on 31 December 2026 (A-live.png). Which longer names were free did not stand there, so none is. */
const PROJECT = { name: "ghostty", full_name: "ghostty-org/ghostty", html_url: "https://github.com/ghostty-org/ghostty", stargazers_count: 65_627, pushed_at: "2026-12-31T00:00:00Z", archived: false, description: "👻 Ghostty is a fast, feature-rich, and cross-platform terminal emulator that uses platform-native UI and GPU acceleration." };
const PAGES = [["Ghostty: Terminal con GPU para Founders Tech | 2026 – El Ecosistema Startup", "https://ecosistemastartup.com/ghostty"], ["Warp vs Ghostty in 2026: an AI development environment vs a pure terminal", "https://crystl.dev/warp-vs-ghostty"], ["ghostty | The Open Source Drop", "https://opensourcedrop.com/ghostty"], ["Ghostty Review 2026: Pricing, Alternatives | Mindber", "https://mindber.com/ghostty"]];
let asked = 0;
export const ghostty = async ({ route_id: route, body }: Sent): Promise<unknown> => {
  if (route.startsWith("companyenrich")) await pause(900); // as in life, the page has brought the result up before it is there
  if (route.includes("/page/")) return reply(404, {});
  if (/company-information|rdap\.verisign/.test(body?.url ?? "")) return undefined; // recorded, in helpers.ts
  if (route.startsWith("firecrawl")) return reply(500, null); // what stands at ghostty.com was not recorded
  if (route.startsWith("vercel")) return reply(200, { results: body.domains.map((domain: string) => (domain === "ghostty.ai" ? { ...answers.zuvaqen.domains.result.body.results[0], domain, purchasePrice: 160, renewalPrice: 160, years: 2 } : { domain, available: false })) });
  if (route.startsWith("companyenrich")) return reply(200, { companies: [{ name: "Ghostty", domain: "ghostty.org" }] });
  if (route === "github:get:/search/repositories") return reply(200, { total_count: 1, items: [PROJECT] });
  if (route.startsWith("github")) return reply(200, PROJECT);
  if (/ called /.test(body?.query ?? "")) return reply(200, { results: asked++ % 3 < 2 ? [{ title: "r/terminals", url: "https://www.reddit.com/r/terminals" }] : [] });
  if (/^(tavily|exa):/.test(route)) return reply(200, { results: body.include_domains || body.includeDomains || /terminal emulator/.test(body.query) ? [] : PAGES.map(([title, url]) => ({ title, url })) });
  return undefined;
};
/** The same, with a page at the .com that has no title. That one is invented. */
export const withCom = async (sent: Sent): Promise<unknown> => (/^https:\/\/ghostty\.com/.test(sent.body?.url ?? "")
  ? reply(200, { success: true, data: { markdown: "", metadata: { statusCode: 200, title: "", url: sent.body.url } } }) : ghostty(sent));
