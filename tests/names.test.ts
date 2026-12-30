import assert from "node:assert/strict";
import { test } from "node:test";
import { domainLabel, parseName, sameLegalName, sameName } from "../src/names.ts";

test("a name is cleaned, and gives a domain label", () => {
  assert.deepEqual(parseName("  My   Cool-App "), { display: "My Cool-App", slug: "mycoolapp", key: "my cool-app" });
  assert.equal(parseName("Café").slug, "cafe");
  assert.equal(parseName("名前").slug, "");
});

test("A2 names that cannot be checked are refused", () => {
  for (const bad of ["", "   ", "!!!", "x".repeat(51), "a\u0000b", "a\nb"]) assert.throws(() => parseName(bad), JSON.stringify(bad));
});

test("names are equal apart from case, accents and punctuation, never when only near", () => {
  assert.ok(sameName("My Cool App", "my-cool-app"));
  assert.ok(!sameName("Zuvaqen", "Zuva"));
  assert.ok(!sameName("Linear", "Linearity"));
  assert.ok(!sameName("!!", "??"));
});

test("legal endings do not matter, other words do", () => {
  assert.ok(sameLegalName("LINEAR S.R.L.", "Linear"));
  assert.ok(sameLegalName("Stripe, Inc.", "stripe"));
  assert.ok(sameLegalName("Acme Pte. Ltd.", "Acme"));
  assert.ok(!sameLegalName("Linear Holding B.V.", "Linear"));
  assert.ok(sameLegalName("The Limited", "The Limited"));
});

test("the label of a site is its registered part", () => {
  assert.equal(domainLabel("www.linear.app"), "linear");
  assert.equal(domainLabel("linear.co.uk"), "linear");
  assert.equal(domainLabel("linear.example.com"), "example");
});
