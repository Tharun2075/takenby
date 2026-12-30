/**
 * Counts how many of the 60 names in tests/fixtures/kinds-names.json come out right, on the saved
 * answers in kinds.json. Asks no service. The rule for "right" was written with the names.
 */
import { readFileSync } from "node:fs";
import { parseName } from "../src/names.ts";
import { needOf } from "../src/needs.ts";
import { encyclopediaPage, meaningsPage } from "../src/readers.ts";
import { CallError } from "../src/reliability.ts";

const load = (file: string) => JSON.parse(readFileSync(new URL(`../tests/fixtures/${file}`, import.meta.url), "utf8"));
interface Saved { page: { status: number; body: unknown }; list: { status: number; body: string | null } | null }

/** The main entry's kind, and whether a holder with exactly this name was named. */
export function look(name: string, saved: Saved): { kind: string; named: boolean; taken: boolean } {
  const parsed = parseName(name);
  if (saved.page.status !== 200) return { kind: "no page", named: false, taken: false };
  const entry = encyclopediaPage.read(saved.page.body, parsed, { ...needOf("encyclopedia").ways[0]!, trusted: true }).entry!;
  const taken = entry.exact && (entry.kind === "organisation" || entry.kind === "made");
  let listed = false;
  if (saved.list?.status === 200) {
    try {
      const { shown } = meaningsPage.read(saved.list.body, { name: parsed, plain: entry.title, listed: entry.kind === "common" }, needOf("meanings").ways[0]!);
      listed = shown.some((m) => m.exact);
    } catch (error) {
      if (!(error instanceof CallError)) throw error;
    }
  }
  return { kind: entry.exact ? entry.kind : `leads to ${entry.title}, ${entry.kind}`, named: taken || listed, taken };
}

export function countRight() {
  const names = load("kinds-names.json") as { products: string[]; ordinary: string[] };
  const saved = load("kinds.json") as Record<string, Saved>;
  const group = (list: string[], right: (seen: ReturnType<typeof look>) => boolean) => {
    const notSaved = list.filter((name) => !saved[name]);
    const seen = list.filter((name) => saved[name]).map((name) => ({ name, ...look(name, saved[name]!) }));
    const wrong = seen.filter((s) => !right(s));
    return { of: seen.length, right: seen.length - wrong.length, wrong: wrong.map((s) => `${s.name} (${s.kind})`), notSaved };
  };
  return { products: group(names.products, (s) => s.named), ordinary: group(names.ordinary, (s) => !s.taken) };
}

if (import.meta.main) console.log(JSON.stringify(countRight(), null, 1));
