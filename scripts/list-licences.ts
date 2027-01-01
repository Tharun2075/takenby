/** Writes THIRD-PARTY.md from package-lock.json: node scripts/list-licences.ts. Asks nobody. */
import { readFileSync, writeFileSync } from "node:fs";

export interface Package { name: string; version: string; license: string; dev: boolean }

export function packages(): Package[] {
  const lock = JSON.parse(readFileSync(new URL("../package-lock.json", import.meta.url), "utf8")) as {
    packages: Record<string, { version: string; license?: string; dev?: boolean }>;
  };
  return Object.entries(lock.packages).filter(([path]) => path !== "").map(([path, p]) =>
    ({ name: path.split("node_modules/").pop()!, version: p.version, license: p.license ?? "unknown", dev: p.dev === true }));
}

export function document(): string {
  const list = (dev: boolean) => {
    const byLicence = Map.groupBy(packages().filter((p) => p.dev === dev), (p) => p.license);
    return [...byLicence].sort(([a], [b]) => a.localeCompare(b)).map(([licence, all]) =>
      `### ${licence} (${all.length})\n\n${[...new Set(all.map((p) => `${p.name} ${p.version}`))].sort().join(", ")}\n`).join("\n");
  };
  return `# Other people's work in TakenBy

TakenBy itself is under the MIT licence, see \`LICENSE\`.

## Fonts, in \`web/fonts\`

- Archivo, SIL Open Font License 1.1, full text in \`web/fonts/OFL-archivo.txt\`
- IBM Plex Sans and IBM Plex Mono, SIL Open Font License 1.1, full text in \`web/fonts/OFL-ibm-plex.txt\`

## Texts

- Wikipedia, https://en.wikipedia.org/, by the authors of its articles, CC BY-SA 4.0:
  https://creativecommons.org/licenses/by-sa/4.0/
  These files hold text from it, cut to what we use, and name the articles:
  - in \`tests/fixtures\`: \`answers.json\`, \`entry-search.json\`, \`font-visit.json\`, \`kinds.json\`,
    \`known-holders.json\`, \`meanings.json\` and \`other-titles.json\`
  - in \`runs\`, only the short descriptions of articles: \`caused-failure.json\`, \`one-kind.json\`, \`other-kind.json\`,
    \`saved-comparison.json\` and \`saved-run.json\`
- UK Companies House, https://find-and-update.company-information.service.gov.uk/, is the source of the register pages in
  \`tests/fixtures/register.json\` and of the files in \`tests/fixtures/real\` whose names begin with \`uk-\`. The pages say
  "Crown copyright". In \`cascadia-both-registers.json\` beside them stands what we read from one such page.

## Packages the server uses

Not copied into this repository: \`npm ci\` fetches them, each with its own licence text.

${list(false)}
## Packages used only while developing

${list(true)}`;
}

if (import.meta.main ?? process.argv[1]?.endsWith("list-licences.ts")) {
  writeFileSync(new URL("../THIRD-PARTY.md", import.meta.url), document());
}
