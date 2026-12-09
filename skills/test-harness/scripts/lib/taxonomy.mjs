// @ts-check
/**
 * The vocabulary of the harness. One place, so the contract schema, the gate, the map and the guide cannot drift.
 * Two axes describe a check: SCOPE (where it runs) and DEPTH (how strong a claim a pass makes).
 * Two rails run under every cell: KEPT (confirmed cases rerun forever) and CALIBRATION (a planted bug must be caught).
 * Regression is a rail, not a depth: it answers "since when", not "how strong".
 */

export const SCOPES = /** @type {const} */ (["static", "logic", "service", "product"]);
/** Ordered weakest to strongest. `hole` and `policy` need no machine evidence; the other three do. */
export const DEPTHS = /** @type {const} */ (["hole", "policy", "example", "generated", "proven"]);
export const EVIDENCE_DEPTHS = /** @type {const} */ (["example", "generated", "proven"]);
export const QUALITIES = /** @type {const} */ (["functional", "performance", "security", "accessibility", "compatibility", "resilience"]);
export const ORACLES = /** @type {const} */ (["specified", "recorded", "relational", "reference", "implicit", "judged"]);
export const VERDICTS = /** @type {const} */ (["pass", "fail", "error", "unknown", "skipped"]);
export const BINS = /** @type {const} */ (["product-bug", "test-bug", "spec-gap", "flake", "infra"]);
export const PROOF_SUBJECTS = /** @type {const} */ (["code", "model"]);
export const PACK_KINDS = /** @type {const} */ (["pattern", "relation", "generator", "operator", "rubric", "adapter", "lesson"]);

/** Process exit codes. Same numbers as tnh, so the two can be swapped in CI. */
export const EXIT = /** @type {const} */ ({ commit: 0, error: 1, reject: 2, invalid: 3, stall: 4, halt: 5 });

/** Aliases people type; normalised on input, never written back. */
export const SCOPE_ALIASES = /** @type {Record<string, string>} */ ({ unit: "logic", backend: "service", api: "service", integration: "service", ui: "product", e2e: "product", ux: "product", types: "static", lint: "static" });
export const DEPTH_ALIASES = /** @type {Record<string, string>} */ ({ property: "generated", pbt: "generated", metamorphic: "generated", fuzz: "generated", proof: "proven", formal: "proven", fixture: "example", unit: "example" });

/**
 * @typedef {{ forbid: string[], patterns: Array<[string, string]>, note: string, exit_means_proved: boolean, bounded: boolean, extensions: string[], checkers: string[], refused_options?: string[], meaning?: string[], one_check?: boolean, subjects?: string[], expect?: string, expect_all?: string, configured?: boolean }} EngineDef
 */

/**
 * Source text a proof must not contain for its engine. Finding one means the proof rests on an unproven
 * assumption, so the obligation is reported as a hole instead of a pass. Extend through a pack, never by deleting.
 * `exit_means_proved` (PF3): false when the checker exits 0 without having proved anything (z3 prints sat and exits 0),
 * so a pass needs its output read with --expect or --expect-all.
 * `bounded` (V12): the checker explores a bounded space (Kani unwinding, TLC model size, a Bend domain); the contract states the bound.
 * `extensions` (PF6): the files a --proof-file folder stands for.
 * `forbid` are plain substrings; `patterns` are [name, regular expression source] pairs for spellings a substring misses.
 * `checkers` (PF9): the programs `run --engine` accepts as this engine's checker, as words a command must begin with
 * (the program compared by its file name; `…` stands for exactly one word of any kind). `other` takes its list from
 * proof.other_checkers in config.json. `refused_options` are options that make the checker run something else.
 * `one_check` (PF11): SMT-LIB: exactly one (check-sat) in the proof files, and the output is exactly the one success line.
 * `meaning` (PF8, D8): markers that change only what the statement's text means. Lean 4 is asked the meaning itself,
 * so these count only for a proof whose meaning Lean did not check (proof.require_run false); they are waivable.
 * @type {Record<string, EngineDef>}
 */
export const ENGINES = {
  lean4: { checkers: ["lean", "lake env lean", "lake build"], refused_options: ["--run", "--plugin", "--load-dynlib", "-D"], extensions: [".lean"], bounded: false, exit_means_proved: true, forbid: [], patterns: [["sorry", "(?<![\\p{L}\\p{N}_'])sorry(?![\\p{L}\\p{N}_'])"], ["admit", "(?<![\\p{L}\\p{N}_'])admit(?![\\p{L}\\p{N}_'])"], ["native_decide", "(?<![\\p{L}\\p{N}_'])native_decide(?![\\p{L}\\p{N}_'])"], ["sorryAx", "(?<![\\p{L}\\p{N}_'])sorryAx(?![\\p{L}\\p{N}_'])"], ["mkSorry", "(?<![\\p{L}\\p{N}_'])mkSorry(?![\\p{L}\\p{N}_'])"], ["axiom", "\\baxiom\\s"], ["unsafe", "\\bunsafe\\s"], ["implemented_by", "implemented_by"], ["decide +native", "decide\\s*\\+native"], ["include", "\\binclude\\b"], ["variable [instance]", "\\bvariable\\b(?:[^\\n]|\\n(?=[ \\t\\r\\n\\[({⦃]))*?\\["], ["ofReduceBool", "\\bofReduce(?:Bool|Nat)\\b"], ["reduceBool", "\\breduce(?:Bool|Nat)\\b"], ["trustCompiler", "\\btrustCompiler\\b"], ["skipKernelTC", "skipKernelTC"], ["native := true", "\\bnative\\s*:=\\s*true\\b"], ["macro_rules", "\\bmacro_rules\\b"], ["macro", "(?<![\\p{L}\\p{N}_'.])macro(?![\\p{L}\\p{N}_'])"], ["syntax", "(?<![\\p{L}\\p{N}_'.])syntax(?![\\p{L}\\p{N}_'])"], ["notation", "(?<![\\p{L}\\p{N}_'.])notation(?![\\p{L}\\p{N}_'])"], ["infix, prefix or postfix", "(?<![\\p{L}\\p{N}_'.])(?:infix[lr]?|prefix|postfix)(?![\\p{L}\\p{N}_'])"], ["elab", "(?<![\\p{L}\\p{N}_'.])elab(?:_rules)?(?![\\p{L}\\p{N}_'])"], ["run_cmd", "\\brun_(?:cmd|elab|meta)\\b"], ["#eval", "#eval\\b"], ["instance (priority", "\\binstance\\s*\\(\\s*priority"], ["local instance", "\\b(?:local|scoped)\\s+instance\\b"], ["attribute [instance]", "\\battribute\\s*\\[\\s*(?:local\\s+|scoped\\s+)?instance\\b"], ["namespace", "(?<![\\p{L}\\p{N}_'.])namespace(?![\\p{L}\\p{N}_'])"], ["open", "(?<![\\p{L}\\p{N}_'.])open(?![\\p{L}\\p{N}_'])"], ["initialize", "\\b(?:builtin_)?initialize\\b"]], meaning: ["include", "variable [instance]", "macro_rules", "macro", "syntax", "notation", "infix, prefix or postfix", "elab", "run_cmd", "#eval", "instance (priority", "local instance", "attribute [instance]", "namespace", "open", "initialize"], note: "Lean itself is asked what the theorem means (PF8): its type is compared with the contract's statement read with the context modules only, its axioms are listed by Lean, and what it rests on is checked again by the kernel. The markers that only change what the text means (notation, macros, instances, namespaces, include, instance variables) count only for a proof Lean did not check that way (proof.require_run false)." },
  verus: { checkers: ["verus", "cargo verus"], extensions: [".rs"], bounded: false, exit_means_proved: true, forbid: ["external_body", "verifier::external", "assume_specification"], patterns: [["assume", "\\bassume\\b"], ["admit", "\\badmit\\b"], ["cfg", "#!?\\[\\s*cfg(?:_attr)?\\s*\\("], ["verifier(external...)", "verifier\\s*(?:::|\\()\\s*external"], ["verus_verify(external)", "verus_verify\\s*\\(\\s*external"]], note: "SMT-backed: the solver is part of the trusted base." },
  bend: { checkers: ["bend run-rs", "bend run", "bend run-c"], extensions: [".bend"], bounded: true, exit_means_proved: false, forbid: [], patterns: [["IO", "(?<![\\p{L}\\p{N}_'])IO\\s*/|\\bwith\\s+IO\\b"]], note: "Public Bend (0.2.x) has no proof mode: a Bend \"proof\" is a program that checks the property on every value of a finite domain, run with `bend run-rs` (exit 0 whatever it found, so --expect reads its `Result:` line). It is exhaustive only within `bounds`. A person must read `main` to see that it really covers the domain. The built-in scan looks only for `IO` (a program that prints can print the success line itself, V2P-9); add markers under proof.forbid in config.json." },
  dafny: { checkers: ["dafny verify"], extensions: [".dfy"], bounded: false, exit_means_proved: true, forbid: ["{:axiom}"], patterns: [["assume", "\\bassume\\b"], ["{:verify false}", "\\{:verify\\s+false\\}"], ["{:extern}", "\\{:\\s*extern"], ["{:only}", "\\{:\\s*only\\b"], ["{:axiom}", "\\{:\\s*axiom\\b"], ["expect", "\\bexpect\\b"], ["body-less declaration", "\\b(?:lemma|method|function|predicate)\\b[^{]*?(?=\\b(?:lemma|method|function|predicate|datatype|codatatype|class|module|trait|newtype|const|iterator|import)\\b|(?![\\s\\S]))"]], note: "SMT-backed. `expect` is an assumption for the verifier; a body-less lemma, method or function is accepted silently by `dafny verify`." },
  kani: { checkers: ["kani", "cargo kani"], extensions: [".rs"], bounded: true, exit_means_proved: true, forbid: [], patterns: [["assume", "\\bassume\\b"], ["cfg", "#!?\\[\\s*cfg(?:_attr)?\\s*\\((?!\\s*kani\\s*\\))"], ["any_where", "\\bany_where\\b"], ["kani::stub", "kani\\s*::\\s*stub"], ["should_panic", "\\bshould_panic\\b"]], note: "Bounded model checking: state the unwind bound in `bounds`." },
  tla: { checkers: ["tlc", "java -cp … tlc2.TLC", "apalache-mc check"], extensions: [".tla", ".cfg"], bounded: true, exit_means_proved: true, forbid: [], patterns: [], note: "Model checking is exhaustive only within the stated bounds. `subject` is always `model`. The invariant must be listed in the TLC configuration (.cfg) passed with --proof-file." },
  smt: { checkers: ["z3", "cvc5"], extensions: [".smt2"], bounded: false, exit_means_proved: false, expect_all: "unsat", one_check: true, subjects: ["model"], forbid: [], patterns: [["(echo", "\\(\\s*echo\\b"], ["(set-option that changes output", "\\(\\s*set-option\\s+:(?:print-success|regular-output-channel|diagnostic-output-channel|verbosity)\\b"], ["(push", "\\(\\s*push\\b"], ["(pop", "\\(\\s*pop\\b"], ["(reset", "\\(\\s*reset(?:-assertions)?\\b"], ["(exit", "\\(\\s*exit\\b"], ["(assert false)", "\\(\\s*assert\\s+(?:\\(\\s*!\\s*)*false(?![\\w.!?$%&*+\\-/<=>@^~])"], ["(get-...)", "\\(\\s*get-[a-z-]+"], ["(check-sat-assuming", "\\(\\s*check-sat-assuming\\b"], ["(include", "\\(\\s*include\\b"]], note: "SMT-LIB (z3, cvc5): the file must hold exactly one (check-sat), and the solver's whole output must be the one line unsat. Commands that print or that drop assertions are markers. No scan can tell that the file's other assertions contradict each other or do not model the claim: an SMT file is a model a person must read." },
  other: { checkers: [], extensions: [], bounded: false, exit_means_proved: false, forbid: [], patterns: [], note: "Unknown engine: no trusted-base scan is possible, and the report says so. Its exit code does not mean proved: its output is read with --expect or --expect-all." },
};

/**
 * Plain-language definitions used by `harness guide` and by the generated reports.
 * Each entry: what it is, what a pass means, what it cannot see.
 * @type {Record<string, Record<string, { is: string, pass: string, blind: string, tools?: string }>>}
 */
export const GUIDE = {
  scope: {
    static: { is: "No execution: types, lints, dependency and secret scans.", pass: "The source obeys the rule everywhere the checker looked.", blind: "Anything that only shows up when the code runs.", tools: "mypy, ruff, bandit (Python) · javac -Xlint, Error Prone, SpotBugs, ArchUnit (Java) · Semgrep" },
    logic: { is: "One function or module, in-process, milliseconds.", pass: "This unit behaves as claimed in isolation.", blind: "How units talk to each other, real data, the network.", tools: "pytest, Hypothesis (Python) · JUnit 5, jqwik (Java)" },
    service: { is: "One deployable with its real collaborators: API, database, queue. Backend, contract and integration tests live here.", pass: "The service honours its contract for these calls and keeps its data consistent.", blind: "What the user actually sees and does.", tools: "pytest + httpx, Schemathesis (Python) · REST Assured, Testcontainers, Pact (Java)" },
    product: { is: "The whole system through the user's interface, from a user story.", pass: "A user can finish this story, in this browser, this time.", blind: "Paths nobody scripted. Slow, and timing makes it flaky.", tools: "Selenium, Playwright (Java and Python)" },
  },
  depth: {
    hole: { is: "A gap someone signed for: no evidence, a reason, an owner and an expiry date.", pass: "Nothing. It is visible, and it fails the gate when it expires.", blind: "Everything." },
    policy: { is: "A human judgement recorded against the claim, such as an exploratory session or a design review.", pass: "A named person looked and agreed.", blind: "Whatever that person did not look at." },
    example: { is: "One input, one expected result.", pass: "This case works.", blind: "Every input nobody wrote down." },
    generated: { is: "A rule checked on many generated inputs, with the seed recorded. Property-based, metamorphic and fuzz tests.", pass: "No sampled input broke the rule. A failure is shrunk to the smallest case.", blind: "Inputs the generator never produced. Rules nobody stated." },
    proven: { is: "A checker verified the rule for all inputs of a named subject, or within stated bounds. For Lean 4, Lean itself is also asked whether the theorem means the signed statement, read with the context modules a person signed for.", pass: "Proven for that model or code, against that statement. Every other engine's pass, a Lean 4 proof in whose files the tripwire found a known spelling of build-time code that no person waived, and a Lean 4 statement whose words come from a dependency package, is \"accepted by the checker, not pinned\": a person reads the files.", blind: "A wrong or weakened statement, and what the context modules define the words to mean (their macros and elaborators run inside the check: whoever signs, signs for them). A project that attacks the check while it is being built, with code the tripwire's spellings do not catch (references/10-limits.md). Everything outside the model: network, browser, LLM." },
  },
  rail: {
    kept: { is: "Regression. Every confirmed failure becomes a kept case and reruns on every later change, at whatever scope and depth found it.", pass: "What was fixed is still fixed.", blind: "A past that was wrong. Anything nobody kept." },
    calibration: { is: "The test of the tests: a new check must fail before the change, and a planted bug (mutant) must be caught.", pass: "This suite can fail.", blind: "Bugs unlike the mutants." },
  },
  oracle: {
    specified: { is: "The expected result comes from the signed contract.", pass: "Matches what was promised.", blind: "A wrong promise." },
    recorded: { is: "The expected result is an approved past output: a golden file or a baseline screenshot. A person must approve it.", pass: "Same as the approved output.", blind: "It detects change, not correctness." },
    relational: { is: "No expected value. Two or more runs must relate in a stated way (metamorphic).", pass: "The relation held.", blind: "Bugs that keep the relation intact." },
    reference: { is: "Another implementation or model gives the expected result (differential).", pass: "Both agree.", blind: "A bug they share." },
    implicit: { is: "A generic rule nobody had to state: no crash, no 5xx, no accessibility violation.", pass: "Nothing obviously broke.", blind: "Wrong answers delivered politely." },
    judged: { is: "A person or a recorded rubric score decides.", pass: "The judge agreed.", blind: "The judge's blind spots." },
  },
  quality: {
    functional: { is: "It does what the claim says. The default.", pass: "", blind: "" },
    performance: { is: "A time or resource budget under a stated load.", pass: "", blind: "" },
    security: { is: "No unauthorised access and no leak.", pass: "", blind: "" },
    accessibility: { is: "Usable with assistive technology.", pass: "", blind: "" },
    compatibility: { is: "The same result across the stated environments.", pass: "", blind: "" },
    resilience: { is: "It degrades and recovers under faults.", pass: "", blind: "" },
  },
};

GUIDE.idea = {
  claim: { is: "One sentence that could be shown false. \"No two confirmed bookings of one room overlap.\"", pass: "", blind: "" },
  obligation: { is: "One place and strength at which a claim is checked: an id such as C1.b, a scope and a depth.", pass: "", blind: "" },
  contract: { is: "The story, its claims and their obligations, in .harness/contract.json. A person signs it.", pass: "", blind: "" },
  evidence: { is: "A recorded result for an obligation at one exact revision of the code.", pass: "", blind: "" },
  flake: { is: "A check that both passed and failed at one revision, on record. Not an opinion.", pass: "", blind: "" },
  quarantine: { is: "A flake set aside by a person, with an owner and an expiry of at most 90 days. Only the cases seen flaky are set aside: any other case that fails still fails. It stays listed as open.", pass: "", blind: "" },
  candidate: { is: "A claim an agent proposed and no person has accepted. Not gated, not signed.", pass: "", blind: "" },
  pack: { is: "A folder of reusable parts: patterns, relations, generators, operators, rubrics, adapters, lessons.", pass: "", blind: "" },
  gate: { is: "The decision: commit, reject, invalid or halt, computed from recorded facts only.", pass: "", blind: "" },
  seed: { is: "The number a generated test starts from. Record it, and the same inputs can be generated again.", pass: "", blind: "" },
  ledger: { is: "The append-only list of recorded results, .harness/ledger.jsonl. Each line carries the hash of the one before.", pass: "", blind: "" },
  lock: { is: "An anchor of the contract, the settings, the kept cases, the packs and the records of .harness/attested.jsonl, in .harness/lock.json. Only harness lock moves it over a record: after any record, a person runs it, reads every change it lists and types how many. Commit it; CI checks it.", pass: "", blind: "" },
  revision: { is: "A fingerprint of the code's content outside .harness/. Evidence counts only for the exact content it was recorded against.", pass: "", blind: "" },
  signature: { is: "A person's name and the hash of the story and active claims, written by `harness sign`.", pass: "", blind: "" },
  tau: { is: "The review score a change must reach when review is required (0 to 1).", pass: "", blind: "" },
  grid: { is: "The picture of the layers: scope (where) by depth (how strongly), with the kept and calibration rails beside every cell. The design plates draw it as a solid.", pass: "", blind: "" },
  retract: { is: "A person takes back a mistaken record with `record --format retract`. The record stays where it was (the ledger, or .harness/attested.jsonl, where a retraction takes back only a record of that file); the gate ignores it and every report says who retracted it and why. A failing result or judgement of a hard-stop claim cannot be retracted.", pass: "", blind: "" },
  waiver: { is: "A person says one marker the proof scan found in one file is a false alarm, with `record --format waiver`. It covers that file's exact content, at that path, only, and every gate report lists it. It is written to .harness/attested.jsonl, so it reaches CI.", pass: "", blind: "" },
  attested: { is: "A record only a person or a reviewer can make (a judgement, a review, a fail-first record, a waiver, a retraction of one of them, a quarantine's flake evidence), written to .harness/attested.jsonl. That file is committed with the code, so CI's gate reads it; every report lists each record it took from it. Every record counts only for the contract it was made for (a judgement or a review, only for that code too; otherwise it is listed as stale), and only while the committed lock anchors the file exactly. A record made without a terminal (an agent's review or fail-first run) waits until a person, shown it by harness lock, accepts it. A retraction in it takes back only a record of it: it never removes a test result. Trusted exactly as far as the lock and the signature, and no further.", pass: "", blind: "" },
  retry: { is: "A test that failed and then passed when the runner tried it again. It is not a clean pass, and by itself it is not a flake: record a run with retries off.", pass: "", blind: "" },
  junit: { is: "JUnit XML, the report format nearly every test runner can write. `harness record --format junit` reads it; each test case is evidence for the obligations its name cites.", pass: "", blind: "" },
  slop: { is: "Output that looks like work and carries no evidence: code nobody verified, a test that cannot fail, a green nobody can replay.", pass: "", blind: "" },
};

/** Everyday words mapped to the entry that defines them. */
export const GUIDE_ALIASES = /** @type {Record<string, string>} */ ({
  ...SCOPE_ALIASES, ...DEPTH_ALIASES,
  unit: "logic", regression: "kept", regressions: "kept", mutation: "calibration", mutant: "calibration", "fail-first": "calibration", flaky: "flake", flakes: "flake",
  stale: "revision", "no evidence": "revision", sign: "signature", signing: "signature", failfirst: "calibration", retraction: "retract", "attested.jsonl": "attested", "records that travel": "attested", attest: "attested", "stale record": "attested", rerun: "retry", reruns: "retry", retries: "retry", "junit xml": "junit",
  solid: "grid", map: "grid", golden: "recorded", snapshot: "recorded", baseline: "recorded", differential: "reference", metamorphic: "relational", exploratory: "policy", proof: "proven", claims: "claim", obligations: "obligation", packs: "pack",
});

/**
 * @param {string} v
 * @returns {string} the canonical scope, or the input unchanged if unknown
 */
export function normScope(v) {
  const k = v.toLowerCase();
  return SCOPE_ALIASES[k] ?? k;
}

/**
 * @param {string} v
 * @returns {string} the canonical depth, or the input unchanged if unknown
 */
export function normDepth(v) {
  const k = v.toLowerCase();
  return DEPTH_ALIASES[k] ?? k;
}

/**
 * @param {readonly string[]} set
 * @param {unknown} v
 * @returns {boolean}
 */
export function isOneOf(set, v) {
  return typeof v === "string" && set.includes(v);
}

/**
 * PF9 (VP-2): the checker entry a command begins with, or "" when it begins with none. The program (the first word)
 * is compared by its file name (`/usr/bin/lean` is `lean`; `.exe`, `.cmd` and `.bat` dropped); every other word
 * exactly; `…` in an entry matches exactly one word of any kind.
 * @param {readonly string[]} checkers
 * @param {readonly string[]} argv
 * @returns {string}
 */
export function checkerOf(checkers, argv) {
  const prog = (argv[0] ?? "").replace(/\\/g, "/").split("/").pop()?.replace(/\.(exe|cmd|bat)$/i, "") ?? "";
  const words = [prog, ...argv.slice(1)];
  for (const c of checkers) {
    const want = c.trim().split(/\s+/);
    if (want.length > words.length) continue;
    if (want.every((w, i) => w === "…" || w === words[i])) return c;
  }
  return "";
}

/**
 * PF9: the built-in engine whose checker entries overlap this one (either could start the other's command), or "".
 * A declared engine or `other` may not take a built-in engine's checker: that engine's own rules would be skipped.
 * @param {string} entry
 * @returns {string}
 */
export function reservedBy(entry) {
  const a = entry.trim().split(/\s+/);
  const meet = (/** @type {string[]} */ x, /** @type {string[]} */ y) => x.slice(0, Math.min(x.length, y.length)).every((w, i) => w === "…" || y[i] === "…" || w === y[i]);
  for (const [name, def] of Object.entries(ENGINES)) for (const c of def.checkers) if (meet(a, c.trim().split(/\s+/))) return name;
  return "";
}

/**
 * CF3 (P-11): the engines a team declared under proof.engines in config.json, checked. A declared engine cannot
 * redefine a built-in one (extend those with proof.forbid), must look for at least one marker, and, when its exit
 * code does not mean proved, must name the line that does (expect or expect_all). Every field but patterns, expect,
 * expect_all and note is required, so nothing is left to a lenient default.
 * @param {unknown} engines
 * @returns {string[]} what is wrong, named
 */
export function checkEngineDefs(engines) {
  /** @type {string[]} */
  const bad = [];
  if (engines === undefined) return bad;
  if (engines === null || typeof engines !== "object" || Array.isArray(engines)) return ["config.proof.engines must map engine names to definitions"];
  const KEYS = ["forbid", "patterns", "exit_means_proved", "bounded", "subjects", "extensions", "checkers", "expect", "expect_all", "note"];
  for (const [name, d] of Object.entries(engines)) {
    const at = `config.proof.engines.${name}`;
    if (Object.hasOwn(ENGINES, name)) { bad.push(`${at}: ${name} is a built-in engine and cannot be redefined. Add markers to it under proof.forbid.${name} instead`); continue; }
    if (!/^[a-z][a-z0-9_-]{1,30}$/.test(name)) { bad.push(`${at}: an engine name is lower-case letters, digits, - and _`); continue; }
    if (d === null || typeof d !== "object" || Array.isArray(d)) { bad.push(`${at} must be an object`); continue; }
    const v = /** @type {Record<string, unknown>} */ (d);
    for (const k of Object.keys(v)) if (!KEYS.includes(k)) bad.push(`${at}.${k} is not a field of an engine. Fields: ${KEYS.join(", ")}`);
    const strings = (/** @type {unknown} */ x, /** @type {number} */ min) => Array.isArray(x) && x.every((t) => typeof t === "string" && t.length >= min);
    if (!strings(v.forbid, 2)) bad.push(`${at}.forbid must be a list of strings of 2 or more characters (it may be empty when patterns has entries)`);
    if (v.patterns !== undefined && !(Array.isArray(v.patterns) && v.patterns.every((x) => Array.isArray(x) && x.length === 2 && typeof x[0] === "string" && x[0] !== "" && typeof x[1] === "string" && x[1] !== ""))) bad.push(`${at}.patterns must be a list of [name, regular expression] pairs`);
    else for (const [n, src] of /** @type {Array<[string, string]>} */ (v.patterns ?? [])) { try { new RegExp(src, "u"); } catch (e) { bad.push(`${at}.patterns ${n}: not a regular expression (${e instanceof Error ? e.message : String(e)})`); } }
    if ((Array.isArray(v.forbid) ? v.forbid.length : 0) + (Array.isArray(v.patterns) ? v.patterns.length : 0) === 0) bad.push(`${at} looks for no marker: give forbid or patterns. An engine with no scan would pass any source`);
    if (typeof v.exit_means_proved !== "boolean") bad.push(`${at}.exit_means_proved must be true or false: does exit 0 mean proved?`);
    if (typeof v.bounded !== "boolean") bad.push(`${at}.bounded must be true or false: does it check only within a bound?`);
    if (!(Array.isArray(v.subjects) && v.subjects.length > 0 && v.subjects.every((x) => isOneOf(PROOF_SUBJECTS, x)))) bad.push(`${at}.subjects must list "code", "model" or both`);
    if (!(Array.isArray(v.extensions) && v.extensions.length > 0 && v.extensions.every((x) => typeof x === "string" && /^\.[A-Za-z0-9]+$/.test(x)))) bad.push(`${at}.extensions must list file extensions such as ".v"`);
    for (const k of ["expect", "expect_all", "note"]) if (v[k] !== undefined && !(typeof v[k] === "string" && String(v[k]).trim() !== "")) bad.push(`${at}.${k} must be a non-empty string`);
    if (v.exit_means_proved === false && v.expect === undefined && v.expect_all === undefined) bad.push(`${at}: its exit code does not mean proved, so name the line that does (expect, or expect_all when every line must say it)`);
    // PF12 (VP-8): a declared engine has a minimum strength: a plain marker, a whole success line, its own checker
    else if (v.expect === undefined && v.expect_all === undefined) bad.push(`${at}: name the whole line the checker prints when it proved the statement (expect, or expect_all when every line must say it; Rocq: "Closed under the global context" after Print Assumptions): exit 0 alone is not enough for a declared engine`);
    if (Array.isArray(v.forbid) && v.forbid.length === 0) bad.push(`${at}.forbid must hold at least one plain marker (patterns come in addition): a pattern that never matches would scan nothing`);
    bad.push(...checkerListIssues(v.checkers, `${at}.checkers`));
  }
  return bad;
}

/** PF12: programs that run or print whatever they are given; never a checker. */
export const LAUNCHERS = ["sh", "bash", "zsh", "dash", "fish", "ksh", "cmd", "powershell", "pwsh", "env", "true", "false", "echo", "printf", "cat", "tee", "node", "deno", "bun", "python", "python3", "perl", "ruby", "php", "xargs", "time", "nice", "timeout", "sudo", "exec", "eval", "make", "npx", "npm", "yes"];

/**
 * PF9: what is wrong with a list of checker entries a team wrote (a declared engine's, or proof.other_checkers).
 * @param {unknown} list
 * @param {string} at
 * @returns {string[]}
 */
export function checkerListIssues(list, at) {
  if (!(Array.isArray(list) && list.length > 0 && list.every((x) => typeof x === "string" && x.trim() !== ""))) return [`${at} must list the checker programs run may start, as the words a command begins with ("coqc", "isabelle build"): run refuses any other program`];
  /** @type {string[]} */
  const bad = [];
  for (const c of list) {
    if (/^\s*…/.test(c)) bad.push(`${at}: "${c}" must begin with a program, not …`);
    // PF12 (VP-8): a checker is the checker, not a program that runs or prints anything it is given
    const prog = c.trim().split(/\s+/)[0];
    if (LAUNCHERS.includes(prog)) bad.push(`${at}: "${c}" starts ${prog}, which runs or prints whatever it is given; name the checker itself`);
    const owner = reservedBy(c);
    if (owner) bad.push(`${at}: "${c}" is a checker of the built-in engine ${owner}; use engine ${owner}, whose own rules then apply`);
  }
  return bad;
}

/**
 * CF3: the built-in engines and the ones config.json declares (already checked by checkEngineDefs).
 * @param {{ proof?: { engines?: Record<string, any>, other_checkers?: string[] } } | undefined} config
 * @returns {Record<string, EngineDef>}
 */
export function enginesOf(config) {
  const declared = Object.entries(config?.proof?.engines ?? {}).filter(([k]) => !Object.hasOwn(ENGINES, k));
  const other = { ...ENGINES.other, checkers: config?.proof?.other_checkers ?? [] };
  return { ...ENGINES, other, ...Object.fromEntries(declared.map(([k, v]) => [k, { ...v, patterns: v.patterns ?? [], note: v.note ?? `Declared in config.json (proof.engines.${k}); its markers and success line are the team's.`, configured: true }])) };
}
