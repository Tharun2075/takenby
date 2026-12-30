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

- \`tests/fixtures/meanings.json\` and some lines in \`tests/fixtures/answers.json\` and
  \`runs/saved-run.json\` hold text from Wikipedia, by its authors, CC BY-SA 4.0:
  https://creativecommons.org/licenses/by-sa/4.0/

## Packages the server uses

Not copied into this repository: \`npm ci\` fetches them, each with its own licence text.

${list(false)}
## Packages used only while developing

${list(true)}`;
}

if (import.meta.main ?? process.argv[1]?.endsWith("list-licences.ts")) {
  writeFileSync(new URL("../THIRD-PARTY.md", import.meta.url), document());
}
