// @ts-check
// Local laws of the report readers on real output from other runners (JavaScript, retry plugins, Go, PHP).
// The fixtures are real tool output unless their name says "handwritten"; tests/fixtures/README.md says which tool made each.
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseJUnit } from "../skills/test-harness/scripts/lib/junit.mjs";
import { groupJUnit, verdictOf } from "../skills/test-harness/scripts/lib/ledger.mjs";
import { cli, fixture, signed, tmp, writeContract } from "./helpers.mjs";

const SIGN = { HARNESS_SIGN_NONINTERACTIVE: "1" };
/** The ids the reviewer's scratch projects used when the fixtures were made. */
const known = new Set(["C1.a", "C1.b", "C2.a", "C3.a"]);

/** A signed contract with the four obligations the fixtures cite. Not a git repository. */
function project() {
  const root = tmp();
  writeContract(root, signed({
    format: "ath-contract/v1",
    story: { id: "S-1", title: "Calculator", as: "a user", want: "to add, subtract and divide", so: "sums are right", acceptance: ["Given 1 and 2, when added, then 3."] },
    claims: [
      { id: "C1", statement: "Adding is right.", obligations: [
        { id: "C1.a", scope: "logic", depth: "example", oracle: "specified", novel: "fixture" },
        { id: "C1.b", scope: "logic", depth: "example", oracle: "specified", novel: "fixture" }] },
      { id: "C2", statement: "Subtracting is right.", obligations: [{ id: "C2.a", scope: "logic", depth: "example", oracle: "specified", novel: "fixture" }] },
      { id: "C3", statement: "Dividing is right.", obligations: [{ id: "C3.a", scope: "logic", depth: "example", oracle: "specified", novel: "fixture" }] },
    ],
  }));
  return root;
}

/** @param {string} root @param {string} name */
function recordFixture(root, name) {
  const f = join(root, name);
  writeFileSync(f, fixture(name));
  return cli(root, ["record", "--format", "junit", "--file", f, "--seed", "1"]);
}

test("JU9 a jest-junit test.todo is not a pass: a suite holding more cases than it counts as tests reads its zero-time passes as not run", () => {
  const cases = parseJUnit(fixture("jest-junit-todo.real.xml"));
  const todo = cases.find((c) => c.name.includes("[C2.a]"));
  assert.ok(todo);
  assert.equal(todo.status, "skipped", "the todo test ran nothing");
  assert.match(todo.message, /todo/);
  assert.equal(cases.find((c) => c.name.includes("[C1.a]"))?.status, "pass", "a case that took time is a real pass");
  const g = groupJUnit(fixture("jest-junit-todo.real.xml"), { known });
  assert.notEqual(verdictOf(g.byTarget.get("C2.a") ?? []), "pass");
  assert.ok(g.notes.some((n) => /jest-junit/.test(n) && /test\.todo/.test(n)), "the record says why");
  const mixed = parseJUnit(fixture("jest-junit.real.xml"));
  assert.equal(mixed.find((c) => c.name.endsWith("todo one"))?.status, "skipped");
  assert.equal(mixed.find((c) => c.name.endsWith("adds two numbers"))?.status, "pass");
  // a suite whose count matches what it holds is read as before
  assert.equal(parseJUnit('<testsuite tests="1"><testcase name="[C1.a] x" time="0"/></testsuite>')[0].status, "pass");
  assert.equal(parseJUnit('<testsuite><testcase name="[C1.a] x" time="0"/></testsuite>')[0].status, "pass");
});

test("JU9 end to end: a jest report whose only C2.a test is a todo does not commit", () => {
  const root = project();
  const r = recordFixture(root, "jest-junit-todo.real.xml");
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /C2\.a\s+SKIPPED/);
  assert.match(r.out, /test\.todo/);
  assert.equal(cli(root, ["gate", "--as-of", "2026-12-08"]).code, 2);
});
