/** Invented answers about one name: with a list of meanings in the encyclopedia, with a real page there, and with neither. Nothing is paid. */
import { reply, type Sent, setup } from "./helpers.ts";

export const NAME = "Zuvaqen";
export interface ListWorld {
  /** What the encyclopedia has under the bare name. A list is the `list` itself. */
  article?: { description: string; text: string };
  /** The list of meanings, by its own title. `atName`: the bare name leads to it. */
  list?: { title: string; atName?: true; items: string[] };
  /** A company on this domain, and a registered one. */
  firm?: string;
  registered?: string;
  /** What the web search finds. */
  web?: { title: string; url: string }[];
}
export const wiki = (title: string) => `https://en.wikipedia.org/wiki/${title.replaceAll(" ", "_")}`;
const summary = (type: string, title: string, description: string, extract: string) => reply(200, { type, title, description, extract, content_urls: { desktop: { page: wiki(title) } } });
export const answering = ({ article, list, firm, registered, web }: ListWorld) => (s: Sent): unknown => {
  const title = decodeURIComponent(String(s.path_params?.title ?? "")).replaceAll("_", " ");
  if (s.route_id.includes("/page/summary/")) {
    if (title !== NAME) return reply(404, null);
    return article ? summary("standard", NAME, article.description, article.text) : list?.atName ? summary("disambiguation", list.title, "Topics referred to by the same term", `${NAME} may refer to:`) : reply(404, null);
  }
  if (s.route_id.includes("/page/html/")) return list?.title === title ? reply(200, `<html><head><title>${title}</title><meta property="mw:PageProp/disambiguation"/></head><body><ul>${list.items.map((i) => `<li>${i}</li>`).join("")}</ul></body></html>`) : reply(404, null);
  if (s.route_id.startsWith("companyenrich")) return reply(200, { companies: firm ? [{ name: NAME, domain: firm }] : [] });
  if (s.route_id.startsWith("gleif") && registered) return reply(200, { meta: { pagination: { total: 1 } }, data: [{ id: "529900ZUVAQEN0000001", attributes: { lei: "529900ZUVAQEN0000001", entity: { legalName: { name: registered }, jurisdiction: "GB", status: "ACTIVE", legalAddress: { country: "GB" } }, registration: { status: "ISSUED" } } }] });
  if (web && /^(tavily|exa):/.test(s.route_id) && !s.body.includeDomains && !s.body.include_domains) return reply(200, { results: web });
  return undefined;
};
export const checkerOf = (world: ListWorld) => setup({ override: answering(world) }).checker;

const OTHERS = { firm: "zuvaqen.shop", registered: "ZUVAQEN LTD" };
const BRACKETS = `${NAME} (disambiguation)`;
/** An item without a link of its own, so the list is the source of its line. */
const UNLINKED = `${NAME}, a messaging app`;
const linked = (title: string, rest: string) => `<a rel="mw:WikiLink" href="./${title.replaceAll(" ", "_")}">${title}</a>, ${rest}`;
const FIRM = { description: "Danish furniture company", text: `${NAME} is a furniture company based in Aarhus.` };
const WORD = { description: "Species of bird", text: `The ${NAME} is a species of bird of the falcon family.` };

const ITEMS = { "an item without a link": UNLINKED, "a former one without a link": `${NAME}, a defunct software company`, "only a river": `${NAME}, a river`, "only longer names": `${NAME} Motors, a car manufacturer` };
const listed = (alone: boolean, items: string[]): Record<string, { world: ListWorld; title: string }> => Object.fromEntries([BRACKETS, NAME].flatMap((title) => Object.entries(ITEMS).filter(([, item]) => items.includes(item)).map(([what, item]) =>
  [`${title}, ${what}, ${alone ? "alone" : "with others"}`, { title, world: { list: { title, atName: true, items: [item] }, ...(!alone && OTHERS) } }])));
/** The encyclopedia has a list, and no page about one holder: the list is all there is. */
export const ALONE = listed(true, Object.values(ITEMS));
/** Others hold the name too, and the list stood among them, as the source of an item. */
export const AMONG = listed(false, [UNLINKED]);

/** Here the list never stood among the holders: the whole verdict is the one of before. */
export const UNCHANGED: Record<string, ListWorld> = {
  "a firm's page": { article: FIRM },
  "a firm's page, and others": { article: FIRM, ...OTHERS },
  "a firm's page beside a list": { article: FIRM, list: { title: BRACKETS, items: [`${NAME}, a river`, linked(`${NAME} (film)`, "a 2010 film"), linked(`${NAME} (software)`, "a text editor")] } },
  "a firm's page beside a list, and others": { article: FIRM, list: { title: BRACKETS, items: [`${NAME}, a river`, `${NAME} Motors, a car manufacturer`] }, ...OTHERS },
  "a page in the list, at the bare name": { list: { title: NAME, atName: true, items: [linked(`${NAME} (software)`, "a text editor"), `${NAME}, a river`] } },
  "a page in the list, and others": { list: { title: BRACKETS, atName: true, items: [linked(`${NAME} (company)`, "a Danish furniture company")] }, ...OTHERS },
  "nothing": {},
  "others only": OTHERS,
  "a word": { article: WORD },
  "a word, and others": { article: WORD, ...OTHERS },
  ...Object.fromEntries(Object.entries(listed(false, Object.values(ITEMS).filter((item) => item !== UNLINKED))).map(([what, { world }]) => [what, world])),
  "pages of the web": { web: [{ title: `${NAME} review`, url: "https://news.example/zuvaqen" }, { title: NAME, url: "https://shop.example/zuvaqen" }] },
};
/** As in the sentence that was false: the bare name is a bird, and an item of its list has no link. */
export const BIRD: ListWorld = { article: WORD, list: { title: BRACKETS, items: [`${NAME}, a furniture company`] }, ...OTHERS };
