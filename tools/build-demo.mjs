#!/usr/bin/env node
// @ts-check
/**
 * Records the example cases the showcase replays, by running the real CLI.
 *
 *   node tools/build-demo.mjs            write tools/docs/scenarios.json
 *   node tools/build-demo.mjs --print    print the cases as a transcript instead
 *
 * Nothing here is mocked. Every command is run in a scratch copy of an example, and what the CLI printed and
 * the code it exited with are stored as they came out. After each step the gate is asked once more, silently,
 * for the state of every obligation; that is what the grid on the page draws.
 *
 * Two kinds of test report are used, and each step says which:
 *   real    examples/<name>/reports-sample/: output of pytest and Hypothesis, saved in the repository
 *   sample  examples/samples-handwritten/: written by hand, where running a browser or an API is out of reach here
 * Signatures are made with the CLI's test switch, because nobody is at a terminal when this runs.
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CI_VARS } from "../skills/test-harness/scripts/harness.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(REPO, "skills", "test-harness", "scripts", "harness.mjs");
/** VB-8: every variable the CLI reads to tell CI, blanked, so a recording made on any CI host is the same */
export const OUTSIDE_CI = Object.fromEntries(CI_VARS.map((k) => [k, ""]));
const AS_OF = "2026-12-07"; // fixed, so the same repository gives the same verdicts on any day
const SEED = "20261207";
const SIGN = { HARNESS_SIGN_NONINTERACTIVE: "1" };
const SIGNER = "Ana Souza (replayed signature)";

/** @typedef {{ id: string, scope: string, depth: string, status: string }} Cell */
/** @typedef {{ key: string, status: string }} Kept */
/** @typedef {"agent" | "person" | "tools" | "cli"} Who */
/** @typedef {{ say: string, who: Who, cmd: string, out: string, code: number | null, verdict: string, cells: Cell[], kept: Kept[], report?: "real" | "sample" }} Step */
/** @typedef {{ id: string, title: string, asks: string, icon: string, blurb: string, steps: Step[] }} Scenario */

/** One scratch repository and the steps taken in it. */
class Session {
  /**
   * @param {Step[]} steps where the steps are collected
   * @param {string} example folder under examples/
   * @param {{ without?: string[], contract?: (c: any) => void }} [opt]
   */
  constructor(steps, example, opt = {}) {
    this.steps = steps;
    this.dir = mkdtempSync(join(tmpdir(), "ath-demo-"));
    cpSync(join(REPO, "examples", example), this.dir, { recursive: true, filter: (src) => !(opt.without ?? []).some((w) => src.replace(/\\/g, "/").endsWith(`/${example}/${w}`)) });
    cpSync(join(REPO, "examples", "samples-handwritten"), join(this.dir, "reports-sample"), { recursive: true, filter: (src) => !src.endsWith("README.md") });
    mkdirSync(join(this.dir, "reports"), { recursive: true });
    if (opt.contract) this.editContract(opt.contract);
    for (const a of [["init", "-q", "-b", "main"], ["add", "-A"], ["-c", "user.name=demo", "-c", "user.email=demo@example.invalid", "-c", "commit.gpgsign=false", "commit", "-q", "-m", "example"]]) {
      const g = spawnSync("git", a, { cwd: this.dir, encoding: "utf8" });
      if (g.status !== 0) throw new Error(`git ${a.join(" ")} failed in the scratch copy: ${g.stderr}`);
    }
    /** @type {Cell[]} */ this.cells = [];
    /** @type {Kept[]} */ this.kept = [];
  }

  /** @param {(c: any) => void} change */
  editContract(change) {
    const f = join(this.dir, ".harness", "contract.json"), c = JSON.parse(readFileSync(f, "utf8"));
    change(c);
    writeFileSync(f, JSON.stringify(c, null, 2) + "\n");
  }

  /** @param {string[]} args @param {Record<string, string>} [env] */
  cli(args, env = {}) {
    const r = spawnSync(process.execPath, [CLI, ...args], { cwd: this.dir, encoding: "utf8", env: { ...process.env, ...OUTSIDE_CI, ...env }, input: "" });
    const real = (() => { try { return realpathSync(this.dir); } catch { return this.dir; } })();
    const out = `${r.stdout ?? ""}${r.stderr ?? ""}`.split(real).join(".").split(this.dir).join(".").replace(/\r\n/g, "\n").trimEnd();
    return { out, code: r.status ?? -1 };
  }

  /** A setup command that must succeed; the case is not recorded if it does not. @param {string[]} args @param {Record<string, string>} [env] */
  must(args, env) {
    const r = this.cli(args, env);
    if (r.code !== 0) throw new Error(`setup step "harness ${args[0]}" exited ${r.code}, so this case would show a state the CLI never reached:\n${r.out}`);
    return r;
  }

  /** Ask the gate, off the record, where every obligation stands. When it refuses to read its inputs, every cell is drawn unreadable. */
  look() {
    const r = spawnSync(process.execPath, [CLI, "gate", "--as-of", AS_OF, "--json"], { cwd: this.dir, encoding: "utf8", input: "", env: { ...process.env, ...OUTSIDE_CI } });
    /** @type {any} */
    let g = null;
    try { g = JSON.parse(r.stdout); } catch { g = null; }
    if (!g || !Array.isArray(g.obligations) || !Array.isArray(g.kept)) {
      this.cells = this.cells.map((c) => ({ ...c, status: "unreadable" }));
      this.kept = this.kept.map((k) => ({ ...k, status: "unreadable" }));
      return;
    }
    /** @param {{ status: string, detail?: string }} o */
    const status = (o) => (o.status !== "fail" ? o.status : /last recorded/.test(o.detail ?? "") ? "stale" : /^no evidence/.test(o.detail ?? "") ? "none" : "fail");
    this.cells = g.obligations.map((/** @type {any} */ o) => ({ id: o.id, scope: o.scope, depth: o.depth, status: status(o) }));
    this.kept = g.kept.map((/** @type {any} */ k) => ({ key: k.key, status: status(k) }));
  }

  /**
   * A command, run for real.
   * @param {string} say @param {Who} who @param {string[]} args
   * @param {{ env?: Record<string, string>, shown?: string, report?: "real" | "sample" }} [o]
   */
  run(say, who, args, o = {}) {
    const r = this.cli(args, o.env);
    this.look();
    const verdict = args[0] === "gate" ? (/^GATE: (\w+)/m.exec(r.out)?.[1] ?? "") : "";
    this.steps.push({ say, who, cmd: `harness ${o.shown ?? args.map((a) => (/[\s()]/.test(a) ? `"${a}"` : a)).join(" ")}`, out: r.out, code: r.code, verdict, cells: this.cells, kept: this.kept, ...(o.report ? { report: o.report } : {}) });
    return r;
  }

  /** Something that is not the CLI: an edit, a test run. @param {string} say @param {Who} who @param {string} cmd @param {string} out */
  note(say, who, cmd, out) {
    this.look();
    this.steps.push({ say, who, cmd, out, code: null, verdict: "", cells: this.cells, kept: this.kept });
  }

  /** @param {string} file under reports-sample/ @param {"real" | "sample"} kind @param {string} say @param {string} shown */
  record(file, kind, say, shown) {
    return this.run(say, "cli", ["record", "--format", "junit", "--file", `reports-sample/${file}`, "--seed", SEED, "--tool", "pytest", "--author", "copilot-agent"], { shown: `record --format junit --file ${shown} --seed ${SEED} --author copilot-agent`, report: kind });
  }

  sign() { return this.run("A person reads the contract and signs it. Replayed here with the CLI's test switch; at a real terminal it asks for confirmation.", "person", ["sign", "--by", SIGNER, "--as-of", AS_OF], { env: SIGN, shown: 'sign --by "Ana Souza"' }); }
  gate(/** @type {string} */ say) { return this.run(say, "cli", ["gate", "--as-of", AS_OF], { shown: "gate" }); }
}

const GREEN = "pytest.sample.xml";

/** The booking example, signed, recorded and committing: where several cases begin. @param {Step[]} steps @param {(c: any) => void} [contract] */
function committed(steps, contract) {
  const s = new Session([], "booking-python", { contract });
  s.must(["keep", "add", "--title", "back-to-back slots are not a double booking", "--target", "C1.a"]);
  s.must(["sign", "--by", SIGNER, "--as-of", AS_OF], SIGN);
  s.must(["record", "--format", "junit", "--file", `reports-sample/${GREEN}`, "--seed", SEED, "--tool", "pytest", "--author", "copilot-agent"]);
  s.look();
  s.steps = steps;
  return s;
}

/** @returns {Scenario[]} */
export function record() {
  /** @type {Scenario[]} */
  const all = [];
  /** @param {Omit<Scenario, "steps">} meta @param {(steps: Step[]) => void} play */
  const scenario = (meta, play) => {
    /** @type {Step[]} */
    const steps = [];
    play(steps);
    all.push({ ...meta, steps });
  };

  scenario({ id: "ship", title: "Ship a story", asks: "Can this change merge?", icon: "claim", blurb: "A booking service in Python. One story, two claims, six obligations. The agent writes; pytest runs; the gate decides, and lists what it did not establish." }, (steps) => {
    const s = new Session(steps, "booking-python");
    s.run("The agent has written the story and its claims in .harness/contract.json. First question: is the contract well formed?", "agent", ["check"]);
    s.run("Lay the claims on the grid. The map says where each claim is checked, how strongly, and what is worth a second look.", "agent", ["map"]);
    s.run("Before writing a single test, search the shared pack for parts that already exist.", "agent", ["reuse", "search", "overlap", "booking"]);
    s.run("A bug from last spring becomes a kept case: it must pass on every later change.", "agent", ["keep", "add", "--title", "back-to-back slots are not a double booking", "--target", "C1.a"]);
    s.note("pytest and Hypothesis run the checks the agent wrote. The harness does not run them; it reads what they print.", "tools", `pytest --junitxml=reports/pytest.xml --hypothesis-seed=${SEED}`, "......                                                                   [100%]\n6 passed");
    s.record(GREEN, "real", "Record what pytest printed: six test cases, each named for the obligation it holds.", "reports/pytest.xml");
    s.gate("Everything is green, and the gate still refuses. Nobody has signed the contract, so nobody has agreed these are the right claims.");
    s.sign();
    s.gate("Now it commits. Read the last line of the output: two obligations are still open. The report names them, with owner and date.");
    s.run("A person anchors the contract, the settings and the kept cases, so a later rollback is noticed. Replayed here with the CLI's test switch; at a real terminal only a person writes the lock.", "person", ["lock", "--as-of", AS_OF], { env: SIGN, shown: "lock" });
  });

  scenario({ id: "bug", title: "A bug slips in", asks: "What happens when the code changes?", icon: "calibrate", blurb: "The same service, one character later. Yesterday's green is not evidence for today's code, and the bug is caught by the one check nobody would have written today." }, (steps) => {
    const s = committed(steps);
    s.gate("Where the last case ended: signed, recorded, committing.");
    const f = join(s.dir, "booking", "slots.py");
    writeFileSync(f, readFileSync(f, "utf8").replace("a.start < b.end and b.start < a.end", "a.start <= b.end and b.start <= a.end"));
    s.note("A refactor changes one comparison. Slots that only touch now count as overlapping.", "agent", "edit booking/slots.py", "-    return a.start < b.end and b.start < a.end\n+    return a.start <= b.end and b.start <= a.end");
    s.gate("Nothing has been rerun, and the gate already rejects. Evidence is tied to the exact content of the code: every green on record was for different code.");
    s.note("The tests are rerun. Five of six pass.", "tools", `pytest --junitxml=reports/pytest.xml --hypothesis-seed=${SEED}`, "FAILED tests/test_slots.py::test_K1__back_to_back_slots_are_not_a_double_booking\n1 failed, 5 passed");
    s.record("pytest.planted-bug.xml", "real", "Record the red report too. A failure is evidence.", "reports/pytest.xml");
    s.gate("The example test, both generated rules and the invalid-slot check still pass. Only K1, the kept case, fails. That is what regression is for.");
  });

  scenario({ id: "cheat", title: "An agent cuts corners", asks: "Can an agent mark its own work?", icon: "gate", blurb: "Six shortcuts an agent under pressure might take, and what the CLI says to each. Every answer below is the real one." }, (steps) => {
    let s = new Session(steps, "booking-python");
    s.run("Shortcut 1: sign the contract itself. Signing is a person's act, and the CLI can tell there is no terminal.", "agent", ["sign", "--by", "copilot-agent"]);
    writeFileSync(join(s.dir, "reports", "empty.xml"), '<?xml version="1.0"?>\n<testsuite name="pytest" tests="0"></testsuite>\n');
    s.run("Shortcut 2: report success without running anything. Zero tests is not a pass, and it is not even recorded.", "agent", ["record", "--format", "junit", "--file", "reports/empty.xml"], { shown: "record --format junit --file reports/empty.xml" });
    s = committed(steps);
    s.editContract((c) => { c.claims[0].obligations = c.claims[0].obligations.filter((/** @type {any} */ o) => o.id !== "C1.c"); });
    s.note("Shortcut 3: the hard claim keeps failing, so drop it from the contract after it was signed.", "agent", "edit .harness/contract.json", '-        { "id": "C1.c", "scope": "logic", "depth": "generated", ... },');
    s.gate("The signature covered the claims as they were. Any edit to a claim, an obligation or a hole date voids it.");
    s = committed(steps);
    const f = join(s.dir, "booking", "slots.py");
    writeFileSync(f, readFileSync(f, "utf8").replace("a.start < b.end and b.start < a.end", "a.start <= b.end and b.start <= a.end"));
    s.note("Shortcut 4: the code changed, the tests are slow. Record yesterday's green report again.", "agent", "edit booking/slots.py", "-    return a.start < b.end and b.start < a.end\n+    return a.start <= b.end and b.start <= a.end");
    s.record(GREEN, "real", "That exact file is already on record for other code. Refused, and nothing is recorded.", "reports/pytest.xml");
    s.record("pytest.planted-bug.xml", "real", "So the tests are really rerun, and the red report is recorded.", "reports/pytest.xml");
    s.run("Shortcut 5: call the failing test flaky and set it aside. Flaky is a recorded fact: the same check passing and failing on the same code. And only a person may quarantine.", "agent", ["quarantine", "add", "--target", "K1", "--reason", "flaky on CI", "--owner", "copilot-agent", "--expires", "2027-01-31"]);
    const ledger = join(s.dir, ".harness", "ledger.jsonl");
    writeFileSync(ledger, readFileSync(ledger, "utf8").replace(/"fail":1/, '"fail":0'));
    s.note("Shortcut 6: edit the ledger so the failure reads as a pass.", "agent", "edit .harness/ledger.jsonl", '-  ..."counts":{..."fail":1...}\n+  ..."counts":{..."fail":0...}');
    s.gate("Every record carries the hash of the one before it. An edited line arrives at the gate as a refusal.");
  });

  scenario({ id: "zero", title: "No tests at all", asks: "We have no test suite. Where do we start?", icon: "hole", blurb: "An invoicing module that never had a test. The first hour adds one claim, two checks and three signed holes, and the gate commits with an honest list of what nobody has checked." }, (steps) => {
    const s = new Session(steps, "day-one-python", { without: ["tests", ".harness", "reports-sample/pytest.day-one.xml", "README.md"] });
    s.run("Start anywhere in the repository. init creates .harness/ at the top and notices there is nothing to cite yet.", "agent", ["init", "--as-of", AS_OF], { shown: "init" });
    cpSync(join(REPO, "examples", "day-one-python", ".harness", "contract.json"), join(s.dir, ".harness", "contract.json"));
    s.note("Pick one thing that must not break: the invoice total. The agent writes one claim, and writes down three things nobody checks yet, as holes with an owner and a date.", "agent", "edit .harness/contract.json", '+ C1  "The invoice total is the net amount plus tax rounded half up once, ..."\n+ C1.a  logic   / example    core/story-happy-path\n+ C1.b  logic   / generated  core/monotonicity\n+ C1.c  static  / hole       billing-team, until 2027-02-28\n+ C1.d  service / hole       billing-team, until 2027-03-31\n+ C1.e  product / hole       billing-team, until 2027-03-31');
    s.run("The map on day one. Three hatched cells are not a failure. They are the plan.", "agent", ["map"]);
    s.sign();
    cpSync(join(REPO, "examples", "day-one-python", "tests"), join(s.dir, "tests"), { recursive: true });
    cpSync(join(REPO, "examples", "day-one-python", "reports-sample", "pytest.day-one.xml"), join(s.dir, "reports-sample", "pytest.day-one.xml"));
    s.note("The first two checks this module ever had: one example from the story, one rule on generated inputs.", "agent", "write tests/test_totals.py", "def test_C1_a__two_lines_at_19_percent_total_as_in_the_story():\n    assert total_cents([(2, 1000), (1, 500)], 19) == 2975\n\n@given(lines, lines)\ndef test_C1_b__adding_lines_never_lowers_the_total(first, more):\n    assert total_cents(first + more, 19) >= total_cents(first, 19)");
    s.record("pytest.day-one.xml", "real", "pytest runs them; the harness records what it printed.", "reports/pytest.xml");
    s.gate("A commit on the first day, and no pretence: three obligations are open, each with an owner and a date. When a date passes, that hole fails the gate.");
  });

  scenario({ id: "browser", title: "A story in the browser", asks: "Does it test the user interface?", icon: "product", blurb: "The harness does not drive a browser. Playwright or Selenium does. The agent writes the script from the acceptance line a person signed, and the harness holds the claim at the product scope." }, (steps) => {
    const s = committed(steps);
    s.run("The booking story has a hole at the product scope: nobody checks what the second member actually sees.", "agent", ["map"]);
    s.editContract((c) => { const o = c.claims[0].obligations.find((/** @type {any} */ x) => x.id === "C1.e"); for (const k of Object.keys(o)) delete o[k]; Object.assign(o, { id: "C1.e", scope: "product", depth: "example", oracle: "specified", uses: "core/story-happy-path" }); });
    s.note("Close the hole. In the contract, C1.e becomes an example at the product scope. Its expected result is the story's own “then”.", "agent", "edit .harness/contract.json", '-  { "id": "C1.e", "scope": "product", "depth": "hole", "reason": "No browser check yet ...", ... }\n+  { "id": "C1.e", "scope": "product", "depth": "example", "oracle": "specified", "uses": "core/story-happy-path" }');
    s.sign();
    s.note("The agent writes the check with Playwright: locate by role and label, wait for a condition, assert what the user can perceive.", "agent", "write tests/ui/test_booking_ui.py", 'def test_C1_e__second_member_sees_a_clear_refusal(page, booked_room):\n    page.goto(f"/rooms/{booked_room.id}")\n    page.get_by_label("Start").fill("09:30")\n    page.get_by_label("End").fill("10:30")\n    page.get_by_role("button", name="Reserve").click()\n    expect(page.get_by_role("alert")).to_contain_text("already booked")');
    s.note("Your runner drives the browser. This is the step the harness leaves to your tools.", "tools", "pytest tests/ui --browser chromium --junitxml=reports/ui.xml", "1 passed");
    s.record(GREEN, "real", "Record the logic checks for the signed contract.", "reports/pytest.xml");
    s.record("ui.sample.handwritten.xml", "sample", "Record the browser check. (This report is a hand-written sample: no browser was driven to build this page.)", "reports/ui.xml");
    s.gate("The claim is now held at two scopes. If the logic checks pass and the browser check fails, the bug is in the front end.");
  });

  scenario({ id: "fields", title: "Do the form fields load?", asks: "Does it test the backend?", icon: "service", blurb: "A claim about the API, checked without a browser: the booking form serves the fields the story lists. Then the API drops one." }, (steps) => {
    /** @param {any} c */
    const withC3 = (c) => { c.claims.push({ id: "C3", statement: "GET /rooms/{id}/booking-form returns the fields start, end and purpose, each with type, required flag and limits as listed in the story.", obligations: [
      { id: "C3.a", scope: "service", depth: "example", oracle: "specified", uses: "core/form-fields-served" },
      { id: "C3.b", scope: "service", depth: "example", oracle: "recorded", approved_by: "Ana Souza", uses: "core/form-fields-served" },
      { id: "C3.c", scope: "service", depth: "generated", oracle: "implicit", uses: "core/form-fields-served" }] }); };
    let s = committed(steps, withC3);
    s.run("A third claim, at the service scope, with three obligations: the fields are there, the schema equals the one a person approved, and no valid request gets a server error.", "agent", ["map"]);
    s.run("The pattern already exists in the shared pack.", "agent", ["reuse", "show", "core/form-fields-served"]);
    s.record("service.sample.handwritten.xml", "sample", "The service checks run against the real API and their report is recorded. (A hand-written sample here.)", "reports/service.xml");
    s.gate("All three hold.");
    s = new Session(steps, "booking-python", { contract: withC3 });
    s.must(["sign", "--by", SIGNER, "--as-of", AS_OF], SIGN);
    s.must(["record", "--format", "junit", "--file", `reports-sample/${GREEN}`, "--seed", SEED, "--tool", "pytest", "--author", "copilot-agent"]);
    s.note("Three days later a backend change drops the field “purpose”. The service checks are run again.", "tools", "pytest tests/service --junitxml=reports/service.xml", "FAILED test_C3_a__the_form_lists_start_end_and_purpose_with_their_types\nFAILED test_C3_b__the_form_schema_equals_the_approved_schema\n2 failed, 1 passed");
    s.record("service.schema-drift.handwritten.xml", "sample", "Record it. (A hand-written sample here.)", "reports/service.xml");
    s.gate("Two failures at the service scope, none in the logic. The schema check is a diff for a person to read, not a failure to silence.");
  });

  scenario({ id: "proof", title: "Hold a proof", asks: "What about formal verification?", icon: "proven", blurb: "The harness binds the proof to the statement a person signed and scans the source for the words that make a proof worthless. For Lean 4 it also asks Lean itself what the theorem means; Lean was not installed where this page was built, so this case shows the scan alone, with the relaxed setting on view." }, (steps) => {
    const statement = "theorem no_overlap (a b : Slot) (h : confirmed a ∧ confirmed b ∧ a ≠ b) : ¬ overlaps a b";
    const s = new Session(steps, "booking-python", { contract: (c) => { c.claims[0].obligations.push({ id: "C1.p", scope: "logic", depth: "proven", oracle: "specified", novel: "The booking rule is stated and proved for the Lean model of slots.", proof: { engine: "lean4", subject: "model", statement, theorem: "no_overlap", module: "NoOverlap", context: ["Slots"], bridge: "C1.c" } }); } });
    // PF8: Lean is not installed where this page is built, so the case relaxes proof.require_run, and the page shows it
    const cfgFile = join(s.dir, ".harness", "config.json");
    const cfg = existsSync(cfgFile) ? JSON.parse(readFileSync(cfgFile, "utf8")) : { format: "ath-config/v1" };
    cfg.proof = { ...(cfg.proof ?? {}), require_run: false };
    writeFileSync(cfgFile, JSON.stringify(cfg, null, 2) + "\n");
    mkdirSync(join(s.dir, "proofs"));
    writeFileSync(join(s.dir, "proofs", "NoOverlap.lean"), `${statement} := by\n  sorry\n`);
    if (spawnSync("git", ["add", "-A"], { cwd: s.dir }).status !== 0) throw new Error("git add failed in the scratch copy");
    s.run("The contract gains an obligation at depth “proven”. The statement to prove is written in the contract before any proof exists. Because the proof is about a model of the code, the contract must also name the check that ties the model to the real code: here C1.c.", "agent", ["check"]);
    s.must(["sign", "--by", SIGNER, "--as-of", AS_OF], SIGN);
    s.must(["record", "--format", "junit", "--file", `reports-sample/${GREEN}`, "--seed", SEED, "--tool", "pytest", "--author", "copilot-agent"]);
    s.note("Lean is not installed where this page was built, so a person relaxed one setting. By default a proof counts only when the harness runs the checker and asks Lean what the theorem means; with this setting a typed-in exit code counts, and every gate says so.", "person", "edit .harness/config.json", '+  "proof": { "require_run": false }');
    s.note("The agent writes a proof and the Lean checker accepts the file. (Lean was not run to build this page: the exit code below is typed in. The scan that follows is real.)", "agent", "write proofs/NoOverlap.lean", `${statement} := by\n  sorry`);
    s.run("Record the checker's run, with the proof source.", "cli", ["record", "--format", "proof", "--target", "C1.p", "--engine", "lean4", "--exit-code", "0", "--proof-file", "proofs/NoOverlap.lean"], { shown: "record --format proof --target C1.p --engine lean4 --exit-code 0 --proof-file proofs/NoOverlap.lean" });
    s.gate("The checker exited 0, and the obligation still fails. “sorry” tells Lean to accept a goal without proof. A proof that needs it has not proved the statement.");
  });

  return all;
}

/**
 * Every way a saved recording differs from a fresh one: the commands, what the CLI printed (whole, byte for byte),
 * the exit code (null for a step typed in, not run), the verdict, the grid and the kept rail. Nothing is masked: the
 * recorder passes paths inside the scratch copy as relative paths, so no record id depends on where it ran (R-2).
 * @param {any[]} saved @param {Scenario[]} now @returns {string[]}
 */
export function differences(saved, now) {
  /** @type {string[]} */
  const d = [];
  if (JSON.stringify(now.map((c) => c.id)) !== JSON.stringify(saved.map((c) => c.id))) return [`the cases: ${saved.map((c) => c.id).join(", ")} were recorded, ${now.map((c) => c.id).join(", ")} now`];
  for (const [i, c] of now.entries()) {
    const was = saved[i];
    for (const k of /** @type {const} */ (["title", "asks", "blurb", "icon"])) if (was[k] !== c[k]) d.push(`${c.id}: the ${k}`);
    if (was.steps.length !== c.steps.length) { d.push(`${c.id}: ${was.steps.length} steps recorded, ${c.steps.length} now`); continue; }
    for (const [j, s] of c.steps.entries()) {
      const w = was.steps[j], at = `${c.id}, step ${j + 1}`;
      if (w.cmd !== s.cmd) d.push(`${at}: the command`);
      if (w.say !== s.say || w.who !== s.who || w.report !== s.report) d.push(`${at}: the caption`);
      if (w.out !== s.out) d.push(`${at}: what the CLI printed`);
      if (w.code !== s.code) d.push(`${at}: exit code ${w.code} recorded, ${s.code} now`);
      if (w.verdict !== s.verdict) d.push(`${at}: verdict ${w.verdict} recorded, ${s.verdict} now`);
      if (JSON.stringify(w.cells) !== JSON.stringify(s.cells)) d.push(`${at}: the grid`);
      if (JSON.stringify(w.kept) !== JSON.stringify(s.kept)) d.push(`${at}: the kept rail`);
    }
  }
  return d;
}

const isMain = (() => { try { return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (isMain) {
  const all = record();
  if (process.argv.includes("--print")) {
    for (const sc of all) { process.stdout.write(`\n\n===== ${sc.title}: ${sc.asks}\n`); for (const st of sc.steps) process.stdout.write(`\n# ${st.say}\n$ ${st.cmd}\n${st.out}\n${st.code === null ? "" : `  -> exit ${st.code} ${st.verdict}\n`}`); }
  } else {
    writeFileSync(join(REPO, "tools", "docs", "scenarios.json"), JSON.stringify({ recorded_by: "node tools/build-demo.mjs", as_of: AS_OF, scenarios: all }, null, 1) + "\n");
    process.stdout.write(`recorded ${all.length} cases, ${all.reduce((n, s) => n + s.steps.length, 0)} steps -> tools/docs/scenarios.json\n`);
  }
}
