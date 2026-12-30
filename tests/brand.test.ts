import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
type Palette = Record<string, string>;
const lock = JSON.parse(read("brand/BRAND.lock")) as { light: Palette; dark: Palette; type: Palette };
const tokens = read("web/tokens.css");

test("B1 the tokens are exactly the locked ones, light and dark", () => {
  for (const [name, light] of Object.entries(lock.light)) {
    assert.ok(tokens.includes(`--${name}: light-dark(${light}, ${lock.dark[name]});`), name);
  }
  const known = new Set([...Object.values(lock.light), ...Object.values(lock.dark)]);
  for (const colour of tokens.match(/#[0-9a-f]{3,8}\b/gi) ?? []) assert.ok(known.has(colour), colour);
  for (const font of Object.values(lock.type)) assert.ok(tokens.includes(`"${font.replace(/ \(.*/, "")}"`), font);
});

test("B2 no colour is written anywhere but in the tokens file", () => {
  for (const file of ["web/app.css", "web/index.html", "web/app.ts"]) {
    assert.doesNotMatch(read(file), /#[0-9a-f]{6}\b|\brgba?\(|\bhsla?\(|\boklch\(/i, file);
  }
});

test("B3 the highlight is only ever a fill, never text, a border or an outline", () => {
  const uses = read("web/app.css").match(/[\w-]+:[^;{}]*var\(--highlight\)/g) ?? [];
  assert.ok(uses.length > 0);
  for (const use of uses) assert.match(use, /^background/);
});

test("B4 every text colour can be read on every ground it stands on", () => {
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const contrast = (a: string, b: string) => {
    const [high, low] = [light(a), light(b)].sort((x, y) => y - x);
    return (high! + 0.05) / (low! + 0.05);
  };
  for (const palette of [lock.light, lock.dark]) {
    for (const text of ["ink", "muted", "accent", "success", "warn", "error"]) {
      for (const ground of ["bg", "surface"]) assert.ok(contrast(palette[text]!, palette[ground]!) >= 4.5, `${text} on ${ground}`);
    }
  }
  assert.ok(contrast(lock.light.surface!, lock.light.accent!) >= 4.5);
  assert.ok(contrast(lock.dark.bg!, lock.dark.accent!) >= 4.5);
});
