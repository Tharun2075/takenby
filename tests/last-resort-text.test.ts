/** What the README and the details say of the search and of the routes that are written down in the code. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { NEED_IDS, needOf } from "../src/needs.ts";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const DETAILS = read("docs/DETAILS.md");

test("LR1 the details name every written-down route, for each need, and no other", () => {
  const FOR = {
    domains: "domains and longer .com names", legal: "company register", encyclopedia: "encyclopedia", meanings: "its list of meanings", companies: "companies", repo: "details of a project", readback: "second reading of a page", register: "pages of the UK register, the .com registry and GLEIF",
    code: "code projects, web mentions, the chosen websites, the search for websites", web: "code projects, web mentions, the chosen websites, the search for websites",
    places: "code projects, web mentions, the chosen websites, the search for websites", sites: "code projects, web mentions, the chosen websites, the search for websites",
  };
  for (const id of NEED_IDS) {
    const line = DETAILS.split("\n").find((l) => l.startsWith(`| ${FOR[id]} |`));
    assert.ok(line, id);
    const named = line.split("|")[2]!.replace("and", ",").replace("as the spare", "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    assert.deepEqual(named, needOf(id).known.map((k) => k.service), id);
  }
});

test("LR2 the search offers, and we call the first one that fits, a website's own service before all others", () => {
  for (const file of ["README.md", "docs/DETAILS.md", "web/index.html"]) assert.doesNotMatch(read(file).replace(/\s+/g, " "), /search picks|never by the name/, file);
  assert.match(read("README.md"), /Produck's search offers the services, and TakenBy calls the first one that fits, a website's own service before all others\*\*\. For some checks only one does\./);
  assert.match(DETAILS, /The search offers the services, and we call the first one that fits, a website's own service before all others\. For some checks only one does\./);
});
