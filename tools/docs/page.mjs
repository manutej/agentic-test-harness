// @ts-check
// The field guide: one self-contained page. The words are here; the numbers, the step names, the command
// reference and the vocabulary of the drawings are read from the repository by tools/build-docs.mjs, so the
// guide cannot quietly disagree with the skill.
import { PAGE_FONTS, TOKENS, VERDICTS, drawingCss, esc, iconHtml, markSvg, stampHtml } from "./draw.mjs";
import { NOT_RUN, Words, words } from "./facts.mjs";
import { DEPTHS, SCOPES } from "../../skills/test-harness/scripts/lib/taxonomy.mjs";

/**
 * @typedef {object} Guide
 * @property {string} version
 * @property {string[]} stepTitles the step names, from SKILL.md
 * @property {string} help the output of `harness help`
 * @property {Record<string, number>} kinds pack items by kind
 * @property {number} items pack items in all
 * @property {number} references number of reference files
 * @property {string} verdictSample two gate outputs, as the recorder stored them
 * @property {{ copilotAgents: string[], prompts: string[], roleAgents: string[] }} packaging counted from .github/ and agents/
 * @property {string} css page.css
 * @property {string} js page.js
 * @property {{ flow: string, grid: string, loop: string, zero: string }} drawings inline SVG
 */

/** @param {string} s a command block; lines starting with # are comments */
const cmd = (s) => `<pre class="cmd"><code>${esc(s).split("\n").map((l) => (l.trimStart().startsWith("#") ? `<span class="c">${l}</span>` : l)).join("\n")}</code></pre>`;
/** @param {string} s output, shown as printed */
const out = (s) => `<pre class="out"><code>${esc(s)}</code></pre>`;
/** @param {string[]} files */
const src = (files) => `<span class="src">${files.map((f) => `<code>${esc(f)}</code>`).join("")}</span>`;
/** @param {number} n @param {string} id @param {string} title @param {string[]} files @param {string} intro */
const head = (n, id, title, files, intro) => `<div class="ph"><p class="eyebrow">Plate ${["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"][n - 1]} ${src(files)}</p><h2 id="${id}-h">${title}</h2><p>${intro}</p></div>`;

/** The six parts of "who decides". */
const FLOW = [
  ["Agents write", "Claims, the checks that hold them, proofs, and planted bugs. They write files. They decide nothing."],
  ["A person signs", "One person reads the contract and signs it at a terminal. Any later edit to a claim, an obligation or a hole date voids the signature."],
  ["Your tools run", "pytest, Maven, PIT, a proof checker: the team's own commands, unchanged."],
  ["The CLI records", "It stores what each report says, tied to the exact content of the code, in a hash-chained ledger."],
  ["The gate decides", `A pure function of the contract, the ledger and the settings. ${Words(VERDICTS.length)} verdicts, ${words(VERDICTS.length)} exit codes.`],
  ["CI repeats it", "On a clean checkout, from its own test run. That is the gate to trust."],
];

/** @type {Record<string, string>} */
const SCOPE_TEXT = {
  static: "Nothing runs: types, lints, scans.",
  logic: "One function or module, in-process. You may know it as a unit test.",
  service: "One deployable with its real database, queue and API: backend, API, integration and contract tests.",
  product: "The whole system through its user interface: UI and end-to-end tests written from user stories.",
};
/** @type {Record<string, string>} */
const DEPTH_TEXT = {
  hole: "No evidence. A signed gap with a reason, an owner and an expiry date. When the date passes, it fails the gate.",
  policy: "A named person judged it: exploratory testing, review.",
  example: "One input, one expected result.",
  generated: "A rule checked on many generated inputs, with the seed recorded: property-based, metamorphic, fuzz.",
  proven: "A checker verified the rule for all inputs of a named subject (Lean 4, Verus and others), or, bounded, for every input of a finite domain (Bend, Kani, TLC).",
};

/** What each step of the loop asks for. Titles come from SKILL.md. @type {{ who: string, label: string, text: string, code: string }[]} */
export const LOOP = [
  { who: "agent", label: "the agent", text: "Write the story and its claims in <code>.harness/contract.json</code>: one claim per promise, each with obligations. Validate, then read the map.", code: "harness init\nharness check\nharness map" },
  { who: "agent", label: "the agent", text: "Look for a pattern, relation or generator that already exists. Cite it as <code>\"uses\"</code>, or say <code>\"novel\"</code> and why nothing fit.", code: "harness reuse search booking overlap" },
  { who: "other", label: "a person", text: "A person reads the contract and signs. An agent does not sign and does not look for a way around it.", code: 'harness sign --by "Your Name"' },
  { who: "agent", label: "the agent", text: "Name each test for the obligation it holds. Expected values come from the contract, never from output just observed.", code: "test_C1_b__overlap_is_symmetric      # Python\nC1_b__overlapIsSymmetric             # Java" },
  { who: "cli", label: "your tools, then the CLI", text: "Run the team's own test command into an empty report folder, then record the report. Record failures too.", code: 'harness record --format junit --file reports/pytest.xml \\\n  --seed 20261207 --author "who wrote the checks"' },
  { who: "agent", label: "the agent and your tools", text: "Show the checks can fail: a fail-first run for new checks, or a mutation report.", code: "harness record --format mutation-pit --file target/pit-reports/mutations.xml" },
  { who: "other", label: "someone else", text: "A different agent or person, started fresh, scores the work. A reviewer who wrote the checks does not count.", code: 'harness record --format review --lens claim-coverage \\\n  --score 0.85 --confidence 0.8 --reviewer "reviewer-agent"' },
  { who: "other", label: "a person", text: "Every record made since the last lock, by anyone, waits for a person: <code>harness lock</code> lists each change in full, and writes only when the person types how many there are. No other command moves the lock.", code: "harness lock" },
  { who: "cli", label: "the CLI", text: "Read <code>.harness/GATE.md</code> and report its decision, its failures and its “did not establish” list, in that order.", code: "harness gate" },
  { who: "agent", label: "the agent", text: "A confirmed failure becomes a kept case. A lesson becomes a pack item the next story finds at step 2.", code: 'harness keep add --title "back-to-back slots are not a double booking"\nharness capture --kind lesson ...\nharness index' },
];

const REFUSALS = [
  ["Zero tests ran, a test an obligation cites was skipped, or the report could not be read completely", "refused or rejected", "in"],
  ["A signed contract whose obligations are all holes: nothing was checked", "rejected", "no"],
  ["Green results recorded for different code", "rejected", "no"],
  ["Yesterday's report file recorded again after the code changed", "refused", "in"],
  ["Editing the contract after it was signed: dropping a claim, lowering a depth, extending a hole", "invalid", "in"],
  ["Editing a line of the ledger, or deleting a kept case once the lock exists", "invalid", "in"],
  ["Calling a failing test flaky, without the same test passing and failing on the same code on record", "refused", "in"],
  ["Another test of an obligation whose flaky test was set aside fails: only the flaky test is set aside", "rejected", "no"],
  ["A quarantine edited by hand once a lock exists, or longer than 90 days", "invalid", "in"],
  ["A test the report shows passing only after a retry", "not a pass", "no"],
  ["A proof with <code>sorry</code>, <code>assume</code> or a new axiom, or a proof of some other statement", "rejected", "no"],
  ["A review by whoever wrote the checks: refused when recorded, rejected by the gate", "refused", "in"],
  ["A snapshot or golden file nobody approved", "contract refused", "in"],
  ["A misspelt or unknown key in <code>config.json</code>, named in the refusal", "refused", "in"],
];

/**
 * @param {Guide} g
 * @returns {string}
 */
export function page(g) {
  const nav = [["idea", "Idea"], ["install", "Install"], ["loop", "The loop"], ["from-zero", "From zero"], ["languages", "Python · Java"], ["verdict", "Verdict"], ["reuse", "Reuse"], ["copilot", "Copilot"], ["ci", "CI"], ["limits", "Limits"], ["commands", "Commands"]];
  const scopes = ["static", "logic", "service", "product"], depths = ["hole", "policy", "example", "generated", "proven"];
  const kindNames = [["pattern", "claim patterns"], ["relation", "relations"], ["lesson", "lessons"], ["rubric", "review lenses"], ["adapter", "tool recipes"], ["generator", "generators"], ["operator", "mutant operators"]];
  const fav = "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="2" y="2" width="60" height="60" rx="11" fill="#EEF2F8" stroke="#1B2E72" stroke-width="2"/><rect x="26.5" y="17" width="11" height="15" fill="#8F5508"/><path d="M13 8v48M51 8v48" stroke="#1B2E72" stroke-width="4" fill="none"/><path d="M13 17h38M13 32h38M13 47h38M26.5 17v30M37.5 17v30" stroke="#1B2E72" stroke-width="2.5" fill="none"/></svg>`);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Agentic Test Harness Field Guide</title>
<meta name="claude:search" content="A field guide to the Agentic Test Harness, an open-source skill and command-line gate that lets AI agents write tests without deciding that they passed. It explains the idea, how to install it for GitHub Copilot or Claude, the ${words(g.stepTitles.length)}-step loop, how to start in a codebase with no tests, Python and Java commands, and how to read the verdict. Drawn as blueprint plates with numbered steps that light up the matching part of each diagram.">
<meta name="description" content="How to use the Agentic Test Harness: install it for GitHub Copilot or Claude, run the ${words(g.stepTitles.length)}-step loop, start from zero tests, and read the verdict.">
<link rel="icon" href="${fav}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@400;500;600;700&family=Kalam:wght@400&display=swap" rel="stylesheet">
<style>
${g.css.trim()}
${drawingCss(TOKENS, PAGE_FONTS)}
</style>
</head>
<body>
<nav class="nav" aria-label="Sections"><div class="nav-in">
  <a class="brand" href="#top">${markSvg(false, "mark-nav").replace('class="dw"', 'class="dw" width="26" height="26"')}Test Harness</a>
  <ul><li><a href="index.html">← See it work</a></li><li><a href="maps.html">Maps</a></li>${nav.map(([id, t]) => `<li><a href="#${id}">${t}</a></li>`).join("")}</ul>
</div></nav>

<main class="page" id="top">

<header class="top">
  <div>
    <p class="eyebrow">Field guide · v${g.version} · MIT licence</p>
    <h1>Agentic Test Harness</h1>
    <p class="sub">Agents write the tests. The gate decides.</p>
    <p class="lead">A skill and a small command-line gate for teams whose code is written with AI agents. Agents write claims, checks, proofs and planted bugs. Your own test tools run them. One CLI with no dependencies records what the tools printed and decides. It calls no model and opens no network connection.</p>
    <p class="chips" aria-label="Where each part of this guide comes from">
      <a class="chip" href="#loop">SKILL.md</a><a class="chip" href="#grid">01-layers.md</a><a class="chip" href="#from-zero">11-starting-from-zero.md</a><a class="chip" href="#languages">04-python.md · 05-java.md</a><a class="chip" href="#reuse">08-reuse-and-packs.md</a><a class="chip" href="#copilot">09-ci-and-agents.md</a><a class="chip" href="#limits">10-limits.md</a>
    </p>
  </div>
  <dl class="tb" aria-label="Title block">
    <div><dt>Runs on</dt><dd>Node 18 or later, nothing to install</dd></div>
    <div><dt>Built for</dt><dd>Java and Python; any runner that writes JUnit XML</dd></div>
    <div><dt>The loop</dt><dd><b>${g.stepTitles.length}</b>steps, one signature</dd></div>
    <div><dt>The grid</dt><dd><b>${SCOPES.length} × ${DEPTHS.length}</b>scopes by depths, two rails</dd></div>
    <div><dt>Reuse</dt><dd><b>${g.items}</b>pack items to cite before you write</dd></div>
    <div><dt>Held by</dt><dd>a test for every law, strict types</dd></div>
  </dl>
</header>

<section class="plate linked" id="idea" aria-labelledby="idea-h">
  ${head(1, "idea", "Who decides", ["SKILL.md", "references/00-why.md"], "Writing code is cheap now. Verifying it is the work. An agent that writes a test and then reports that it passed has marked its own homework. The harness separates the two jobs with one wall.")}
  <figure class="fig wide"><div class="scroll">${g.drawings.flow}</div>
  <figcaption>Hover or tab through the numbers below to light each part. Only files the test tools wrote cross the wall; nothing an agent says about them does.</figcaption></figure>
  <ol class="steps cols">
${FLOW.map(([t, d], i) => `    <li data-k="f${i + 1}" tabindex="0"><div><h3>${t}</h3><p>${d}</p></div></li>`).join("\n")}
  </ol>
</section>

<section class="plate linked" id="grid" aria-labelledby="grid-h">
  ${head(2, "grid", "One grid, two rails", ["references/01-layers.md"], "Every test answers two questions: where is the claim checked, and how strong is the evidence? Most confusion about the testing pyramid comes from mixing them. A claim gets obligations, and each obligation is one cell.")}
  <figure class="fig wide"><div class="scroll">${g.drawings.grid}</div>
  <figcaption>Regression is not a layer. It is the first rail, and it runs under every cell. So does calibration.</figcaption></figure>
  <div class="three">
    <div><p class="group">Where: scope</p><ol class="steps">
${scopes.map((s) => `      <li data-k="sc-${s}" tabindex="0"><div><h3><code>${s}</code></h3><p>${SCOPE_TEXT[s]}</p></div></li>`).join("\n")}
    </ol></div>
    <div><p class="group">How strongly: depth</p><ol class="steps" start="${scopes.length + 1}" style="counter-reset:s ${scopes.length}">
${depths.map((d) => `      <li data-k="d-${d}" tabindex="0"><div><h3><code>${d}</code></h3><p>${DEPTH_TEXT[d]}</p></div></li>`).join("\n")}
    </ol></div>
    <div><p class="group">Beside every cell: rails</p><ol class="steps" start="${scopes.length + depths.length + 1}" style="counter-reset:s ${scopes.length + depths.length}">
      <li data-k="r-kept" tabindex="0"><div><h3>Kept</h3><p>Every confirmed failure becomes a kept case <code>K1</code>, <code>K2</code> … and must pass on every later change. This is regression testing.</p></div></li>
      <li data-k="r-calibration" tabindex="0"><div><h3>Calibration</h3><p>A new check fails before the change (fail-first), or kills a planted bug (mutation). A test that cannot fail is not a test.</p></div></li>
    </ol></div>
  </div>
</section>

<section class="plate" id="install" aria-labelledby="install-h">
  ${head(3, "install", "Put it where your agent looks", ["tools/install.mjs", "references/09-ci-and-agents.md"], "The skill is one folder. It follows the open Agent Skills format, so the same folder works for every agent that reads skills.")}
  <div data-tabs="install">
    <div role="tablist" aria-label="Agent">
      <button role="tab" id="t-copilot" aria-controls="p-copilot" type="button">GitHub Copilot</button>
      <button role="tab" id="t-claude" aria-controls="p-claude" type="button">Claude</button>
      <button role="tab" id="t-other" aria-controls="p-other" type="button">Other agents</button>
    </div>
    <div class="panel" id="p-copilot" role="tabpanel" aria-labelledby="t-copilot">
      <h3 class="ptitle">GitHub Copilot</h3>
      <ol class="steps">
        <li><div><h3>Clone this repository beside yours</h3>${cmd("git clone https://github.com/manutej/agentic-test-harness")}</div></li>
        <li><div><h3>Install into your repository</h3>${cmd("node agentic-test-harness/tools/install.mjs --target copilot --dest /path/to/your/repo")}<p>It writes <code>.github/skills/test-harness/</code> (the skill), <code>.github/agents/</code> (${words(g.packaging.copilotAgents.length)} custom agents) and <code>.github/prompts/</code> (${words(g.packaging.prompts.length)} prompt files).</p></div></li>
        <li><div><h3>Commit those folders</h3><p>Teammates and the Copilot cloud agent get the skill from the repository.</p></div></li>
        <li><div><h3>Ask</h3><p>“Start the test harness for this story: …” In VS Code, Visual Studio or a JetBrains IDE, <code>/harness-start</code> does the same.</p></div></li>
      </ol>
      <p class="note">With GitHub CLI 2.90 or later (<code>gh skill</code> is in preview) you can install the skill folder alone, without the custom agents and prompt files: <code>gh skill install manutej/agentic-test-harness test-harness</code></p>
    </div>
    <div class="panel" id="p-claude" role="tabpanel" aria-labelledby="t-claude">
      <h3 class="ptitle">Claude</h3>
      <ol class="steps">
        <li><div><h3>Add the marketplace</h3>${cmd("/plugin marketplace add manutej/agentic-test-harness")}</div></li>
        <li><div><h3>Install the plugin</h3>${cmd("/plugin install agentic-test-harness@agentic-test-harness")}<p>The plugin carries the same skill and ${words(g.packaging.roleAgents.length)} role agents: ${g.packaging.roleAgents.slice(0, -1).join(", ")} and ${g.packaging.roleAgents.at(-1)}.</p></div></li>
      </ol>
      <p class="note">Without the plugin: <code>node tools/install.mjs --target claude --dest /path/to/your/repo</code> writes <code>.claude/skills/test-harness/</code> and the role agents to <code>.claude/agents/</code>.</p>
    </div>
    <div class="panel" id="p-other" role="tabpanel" aria-labelledby="t-other">
      <h3 class="ptitle">Other agents</h3>
      <div class="scroll"><table>
        <thead><tr><th><code>--target</code></th><th>In a repository</th><th>With <code>--scope user</code></th></tr></thead>
        <tbody>
          <tr><td><code>copilot</code></td><td><code>.github/skills/test-harness/</code></td><td><code>~/.copilot/skills/test-harness/</code></td></tr>
          <tr><td><code>claude</code></td><td><code>.claude/skills/test-harness/</code></td><td><code>~/.claude/skills/test-harness/</code></td></tr>
          <tr><td><code>agents</code>, <code>codex</code></td><td><code>.agents/skills/test-harness/</code></td><td><code>~/.agents/skills/test-harness/</code></td></tr>
          <tr><td><code>cursor</code></td><td><code>.cursor/skills/test-harness/</code></td><td><code>~/.cursor/skills/test-harness/</code></td></tr>
          <tr><td><code>gemini</code></td><td><code>.gemini/skills/test-harness/</code></td><td><code>~/.gemini/skills/test-harness/</code></td></tr>
          <tr><td><code>all</code></td><td colspan="2">every folder above</td></tr>
        </tbody>
      </table></div>
      <p class="note"><code>--link</code> links the folder instead of copying it. <code>--dry-run</code> prints what would be written.</p>
    </div>
  </div>
  <div class="ph"><h3>Then, by hand or by agent</h3></div>
  ${cmd(`# one alias, from anywhere inside your repository
alias harness='node "$(git rev-parse --show-toplevel)/.github/skills/test-harness/scripts/harness.mjs"'

harness help
harness init      # creates .harness/ at the top of the repository and says whether it found any tests`)}
</section>

<section class="plate linked" id="loop" aria-labelledby="loop-h">
  ${head(4, "loop", "The loop", ["SKILL.md"], `${Words(g.stepTitles.length)} steps for one story. ${Words(LOOP.filter((x) => x.who === "other").length)} of them belong to someone other than the agent that writes the checks, and ${words(LOOP.filter((x) => x.who === "cli").length)} belong to the CLI.`)}
  <div class="beside">
    <ol class="steps">
${g.stepTitles.map((t, i) => `      <li data-k="s${i + 1}" tabindex="0"><div><h3>${esc(t)}<span class="who ${LOOP[i].who}">${LOOP[i].label}</span></h3><p>${LOOP[i].text}</p>${cmd(LOOP[i].code)}</div></li>`).join("\n")}
    </ol>
    <figure class="fig mid"><div class="scroll">${g.drawings.loop}</div>
    <figcaption>The dashed line is what makes the work compound: what one story captures, the next story finds before it writes anything.</figcaption></figure>
  </div>
</section>

<section class="plate linked" id="from-zero" aria-labelledby="from-zero-h">
  ${head(5, "from-zero", "No tests yet? Start here", ["references/11-starting-from-zero.md"], "The harness does not need a test suite. It needs one claim. A repository with no tests is where it helps most, because the first thing it produces is an honest map of what is not checked. Do not try to cover everything: coverage written in a hurry looks like safety and holds nothing.")}
  <div class="beside">
    <ol class="steps">
      <li><div><h3>Pick one thing that must not break</h3><p>One user story, one calculation, one endpoint. If you cannot choose, pick what broke last.</p></div></li>
      <li><div><h3>Give the code a test runner</h3>${cmd("pip install pytest hypothesis          # Python\n# Java: add junit-jupiter and jqwik as test dependencies")}</div></li>
      <li><div><h3>Run <code>harness init</code></h3><p>From any folder. It creates <code>.harness/</code> at the top, says “No tests found”, and names the next commands.</p></div></li>
      <li data-k="z-claims" tabindex="0"><div><h3>Write one to three claims</h3><p>One sentence each, that could be shown false.</p></div></li>
      <li data-k="z-holes" tabindex="0"><div><h3>Write down what you are not checking</h3><p>Every area you know is untested becomes an obligation with <code>"depth": "hole"</code>, a reason, an owner and a date. This is the step people skip. Without it the gate would be green over code nobody has looked at.</p></div></li>
      <li data-k="z-checks" tabindex="0"><div><h3>Search the pack, then write the first checks</h3><p>One example per claim, with the expected value taken from the story. One generated rule where the claim is a rule.</p></div></li>
      <li data-k="z-sign" tabindex="0"><div><h3>A person signs</h3></div></li>
      <li data-k="z-gate" tabindex="0"><div><h3>Run, record, gate</h3><p>The gate commits with a long “did not establish” list. That list is the plan.</p></div></li>
    </ol>
    <div class="plate">
      <figure class="fig mid"><div class="scroll">${g.drawings.zero}</div>
      <figcaption>An invented example. Two checks and three signed holes are an honest first day.</figcaption></figure>
      <div class="card"><h3>${iconHtml("record")}When nobody knows what the code should do</h3>
        <p>Old code often has no specification. Then the first tests record what the code does today, and a person reads the recording and accepts it. Mark it for what it is: <code>"oracle": "recorded"</code> with <code>"approved_by"</code>. A recording detects change, not correctness. Replace it with stated rules as you learn them.</p>
        ${cmd("harness reuse show core/characterisation-first")}</div>
      <div class="two">
        <div class="do"><h3>An agent should</h3><ul><li>Propose three candidate claims and stop for a person.</li><li>Mark what it inferred from the code alone as a candidate claim or a recorded oracle.</li><li>Write holes for what it saw and did not test.</li></ul></div>
        <div class="dont"><h3>An agent should not</h3><ul><li>Generate a test file for every source file.</li><li>Take an expected value from output it just observed.</li><li>Turn a red gate green by loosening the settings.</li></ul></div>
      </div>
    </div>
  </div>
</section>

<section class="plate" id="languages" aria-labelledby="languages-h">
  ${head(6, "languages", "Python and Java", ["references/04-python.md", "references/05-java.md", "examples/"], "The same story, the same contract, two languages. The name of a test cites the obligation it holds. The code below is from the two worked examples in the repository.")}
  <div data-tabs="language">
    <div role="tablist" aria-label="Language">
      <button role="tab" id="t-python" aria-controls="p-python" type="button">Python</button>
      <button role="tab" id="t-java" aria-controls="p-java" type="button">Java</button>
    </div>
    <div class="panel" id="p-python" role="tabpanel" aria-labelledby="t-python">
      <h3 class="ptitle">Python: pytest, Hypothesis, mutmut</h3>
      <ol class="steps">
        <li><div><h3>Name the test for its obligation</h3>${cmd(`def test_C1_a__an_overlapping_slot_is_rejected():
    booked = reserve([], Slot(540, 600))  # 9:00-10:00
    with pytest.raises(DoubleBooking):
        reserve(booked, Slot(570, 630))  # 9:30-10:30


@given(slots, slots)
def test_C1_b__overlap_is_symmetric(a, b):
    assert overlaps(a, b) == overlaps(b, a)`)}</div></li>
        <li><div><h3>Run into a folder Git ignores, with a fixed seed</h3>${cmd("pytest --junitxml=reports/pytest.xml --hypothesis-seed=20261207")}</div></li>
        <li><div><h3>Record what pytest printed</h3>${cmd('harness record --format junit --file reports/pytest.xml --seed 20261207 --author "who wrote the checks"')}</div></li>
        <li><div><h3>Calibrate</h3>${cmd('mutmut run\nharness record --format mutation-summary --killed 41 --survived 6 --tool mutmut --scope "booking/"')}<p>The numbers are the totals mutmut prints. Its report formats differ between versions, so the harness takes the counts.</p></div></li>
      </ol>
    </div>
    <div class="panel" id="p-java" role="tabpanel" aria-labelledby="t-java">
      <h3 class="ptitle">Java: JUnit 5, jqwik, PIT</h3>
      <ol class="steps">
        <li><div><h3>Name the test for its obligation</h3>${cmd(`@Example
void C1_a__anOverlappingSlotIsRejected() {
    List<Slot> booked = Slots.reserve(List.of(), new Slot(540, 600)); // 9:00-10:00
    assertThrows(DoubleBookingException.class, () -> Slots.reserve(booked, new Slot(570, 630)));
}

@Property(seed = "20261207")
boolean C1_b__overlapIsSymmetric(@ForAll("slots") Slot a, @ForAll("slots") Slot b) {
    return Slots.overlaps(a, b) == Slots.overlaps(b, a);
}`)}</div></li>
        <li><div><h3>Run</h3>${cmd("mvn -q clean test")}</div></li>
        <li><div><h3>Record the Surefire reports</h3>${cmd('harness record --format junit --file target/surefire-reports --seed 20261207 --author "who wrote the checks"')}</div></li>
        <li><div><h3>Calibrate with PIT</h3>${cmd("mvn -q test-compile org.pitest:pitest-maven:mutationCoverage\nharness record --format mutation-pit --file target/pit-reports/mutations.xml --tool pitest --scope all")}</div></li>
      </ol>
      <p class="note">The Java readers are tested on hand-written Surefire, Gradle and PIT reports. The CI job <code>java-example</code> is their first run against a real Maven build.</p>
    </div>
  </div>
</section>

<section class="plate" id="verdict" aria-labelledby="verdict-h">
  ${head(7, "verdict", "Reading the verdict", ["references/02-the-run.md", "README.md"], "<code>harness gate</code> prints one of four words, exits with its code, and writes the full report to <code>.harness/GATE.md</code>. Exit 1 is reserved for an error in the CLI itself.")}
  <div class="cards">
${VERDICTS.map((v) => `    <div class="card verdict">${stampHtml(v)}<p><b>Exit ${v.exit}.</b> ${v.means}</p></div>`).join("\n")}
  </div>
  <div class="two">
    <div class="plate">
      <div class="ph"><h3>What it looks like</h3><p>Recorded by <code>npm run demo</code> in the case “A bug slips in”: signed and recorded, then again after a bug is planted (<code>&lt;</code> becomes <code>&lt;=</code>) and before any test is rerun. Lines are cut only where marked “…”.</p></div>
      ${out(g.verdictSample)}
      <p class="note">Report in this order: the decision; what failed and why; what is open, with owner and date; what the gate did not establish. If you did not run something, say that you did not run it.</p>
    </div>
    <div class="plate">
      <div class="ph"><h3>What the gate will not let through</h3></div>
      <div class="scroll"><table>
        <thead><tr><th>Attempt</th><th>Result</th></tr></thead>
        <tbody>
${REFUSALS.map(([a, r, c]) => `          <tr><td>${a}</td><td class="v ${c}">${r}</td></tr>`).join("\n")}
        </tbody>
      </table></div>
    </div>
  </div>
</section>

<section class="plate" id="reuse" aria-labelledby="reuse-h">
  ${head(8, "reuse", "Reuse is built in", ["references/08-reuse-and-packs.md", "packs/core/pack.json"], "Nobody should rediscover the relation that fits intervals, or why a snapshot test lied. Reusable parts live in packs: versioned folders that travel between repositories.")}
  <ul class="kinds" aria-label="What the starter pack holds">${kindNames.map(([k, label]) => `<li><b>${g.kinds[k] ?? 0}</b>${label}</li>`).join("")}</ul>
  <div class="two">
    <ol class="steps">
      <li><div><h3>${iconHtml("search")}Search before you write</h3>${cmd("harness reuse search overlap booking")}</div></li>
      <li><div><h3>${iconHtml("obligation")}Cite what you use</h3><p>Each obligation says <code>"uses": "core/symmetry"</code>, or <code>"novel": "why nothing fit"</code>.</p></div></li>
      <li><div><h3>${iconHtml("capture")}Capture what you learn</h3>${cmd("harness capture --kind lesson --id snapshot-lied --title \"...\" --summary \"...\" --from notes.md")}</div></li>
      <li><div><h3>${iconHtml("pack")}Share</h3>${cmd("harness pack export --as payments --to ../team-test-packs\nharness pack add ../team-test-packs/payments        # in another repository")}<p>An update never silently drops items the receiver already has.</p></div></li>
    </ol>
    <div class="plate">
      <div class="ph"><h3>What a search returns</h3></div>
      ${out(`$ harness reuse search overlap booking
core/no-double-allocation  (pattern)  No double allocation
    One resource is never given to two holders at once:
    bookings, seats, stock, locks, usernames.
core/symmetry  (relation)  Symmetry: f(a, b) = f(b, a)
    Swapping the arguments must not change the answer.
core/intervals  (generator)  Generating intervals and schedules
    Strategies for valid time slots and schedules in
    Hypothesis and jqwik, without discarding most draws.`)}
    </div>
  </div>
</section>

<section class="plate" id="copilot" aria-labelledby="copilot-h">
  ${head(9, "copilot", "With GitHub Copilot", ["references/09-ci-and-agents.md", ".github/"], `${Words(4)} kinds of file, read in different places. This table follows GitHub's documentation as of 7 December 2026.`)}
  <div class="scroll"><table>
    <thead><tr><th>Piece</th><th>Where it lives</th><th>Where Copilot reads it</th></tr></thead>
    <tbody>
      <tr><td>The skill</td><td><code>.github/skills/test-harness/</code><br>personal: <code>~/.copilot/skills/</code></td><td>Cloud agent, Copilot code review, Copilot CLI, the Copilot app, agent mode in VS Code</td></tr>
      <tr><td>${Words(g.packaging.copilotAgents.length)} custom agents</td><td>${g.packaging.copilotAgents.map((f) => `<code>.github/agents/${esc(f)}</code>`).join("<br>")}</td><td>GitHub.com, Copilot CLI, VS Code. In preview for JetBrains IDEs, Eclipse and Xcode</td></tr>
      <tr><td>${Words(g.packaging.prompts.length)} prompt files</td><td>${g.packaging.prompts.map((f) => `<code>.github/prompts/${esc(f)}</code>`).join("<br>")}</td><td>VS Code, Visual Studio and JetBrains IDEs only</td></tr>
      <tr><td>The rules in brief</td><td><code>AGENTS.md</code> or <code>.github/copilot-instructions.md</code></td><td>Paste the block from <code>assets/AGENTS.block.md</code></td></tr>
    </tbody>
  </table></div>
  <ol class="steps cols">
    <li><div><h3>${iconHtml("tool")}Copilot asks before it runs the CLI</h3><p>The skill does not pre-approve the shell, on purpose. A pre-approved shell runs commands with no confirmation, and GitHub advises leaving it out when in doubt. Approve <code>node .github/skills/test-harness/scripts/harness.mjs</code> when asked.</p></div></li>
    <li><div><h3>${iconHtml("sign")}Signing stays with a person</h3><p>The cloud agent has no terminal, so <code>harness sign</code> is refused there. Sign before you assign the work, or check out the agent's branch, read the contract, sign, push, and ask Copilot to continue.</p></div></li>
    <li><div><h3>${iconHtml("ci")}Give the cloud agent your test tools</h3><p>Copy <code>assets/copilot-setup-steps.yml</code> to <code>.github/workflows/copilot-setup-steps.yml</code> on the default branch. The job must keep the name <code>copilot-setup-steps</code>.</p></div></li>
    <li><div><h3>${iconHtml("gate")}The agent's own gate is a progress report</h3><p>The cloud agent works on an Actions runner, so what it records is marked as recorded in CI. The gate to trust is still your workflow's own job on the pull request.</p></div></li>
  </ol>
  <p class="note">Checked against GitHub's documentation and the Agent Skills specification, and held by a test in <code>tests/docs.test.mjs</code>. Not yet exercised inside a live Copilot session.</p>
</section>

<section class="plate" id="ci" aria-labelledby="ci-h">
  ${head(10, "ci", "CI records, CI gates", ["references/09-ci-and-agents.md", "assets/ci-github-actions.yml"], "The gate is one process with an exit code. Every undeserved green an independent red team found needs an edit to the repository, and a pull request is one. CI recording from its own test run removes the ones that forge evidence. A forged signature written by hand, a record written by hand into <code>.harness/attested.jsonl</code>, or a relaxed <code>config.json</code>, is caught only by review of <code>.harness/</code> (CODEOWNERS) and a committed lock.")}
  <div class="two">
    <ol class="steps">
      <li><div><h3>Check out the code and empty the report folder</h3></div></li>
      <li><div><h3>Run the team's tests and write JUnit XML</h3><p>Fail the job if the test tool wrote no report.</p></div></li>
      <li><div><h3>Record, then check the lock, then gate</h3>${cmd('harness record --format junit --file "$RUNNER_TEMP/reports" --author "$GITHUB_ACTOR"\nharness lock --check\nharness gate')}</div></li>
      <li><div><h3>Publish <code>.harness/GATE.md</code> in the job summary</h3><p>Never pass <code>--rev</code> or <code>--as-of</code> to the gating command.</p></div></li>
      <li><div><h3>What a run cannot make, CI reads from the code</h3><p>A person's judgement, a review, a fail-first record, a waiver and a quarantine's flake evidence are written to <code>.harness/attested.jsonl</code>, which is committed. CI's gate reads it and lists each record it took from it, the ones it used first. A judgement or a review counts only for the code it was made for; every record, only while the committed lock anchors the file. One made without a terminal waits until a person, shown it by <code>harness lock</code>, accepts it.</p></div></li>
    </ol>
    <div class="plate">
      <div class="ph"><h3>Protect the files that weaken the gate when edited</h3><p>In <code>CODEOWNERS</code>:</p></div>
      ${cmd(`/.harness/contract.json   @your-org/test-owners
/.harness/config.json     @your-org/test-owners
/.harness/kept.jsonl      @your-org/test-owners
/.harness/quarantine.json @your-org/test-owners
/.harness/attested.jsonl  @your-org/test-owners
/.harness/.gitattributes  @your-org/test-owners
/.harness/lock.json       @your-org/test-owners`)}
      <p class="note"><code>assets/pre-commit-config.yaml</code> runs the language analyzers, then <code>harness check</code> and <code>harness lock --check</code>, before each commit.</p>
    </div>
  </div>
</section>

<section class="plate" id="limits" aria-labelledby="limits-h">
  ${head(11, "limits", "What it does not prove", ["references/10-limits.md"], "The limits are part of the product. These are the ones to know before you rely on a green gate.")}
  <ol class="steps cols">
    <li><div><h3>It records; it does not run</h3><p><code>harness record</code> stores what a report says. A hand-written report is accepted. The defence is CI recording from its own run.</p></div></li>
    <li><div><h3>A signature is a statement, not proof of identity</h3><p>The CLI refuses to sign without a terminal. It cannot prove who was at the keyboard. A record in <code>.harness/attested.jsonl</code> is trusted exactly as far as the lock and the signature, and no further.</p></div></li>
    <li><div><h3>The settings are not signed</h3><p>Anyone can relax <code>.harness/config.json</code>. Every gate report prints what the settings let through.</p></div></li>
    <li><div><h3>Commit means “nothing recorded contradicts the signed claims”</h3><p>It does not mean the claims are the right ones.</p></div></li>
    <li><div><h3>No law of the gate is machine-proven</h3><p>The laws are held by example and by seeded generated tests.</p></div></li>
    <li><div><h3>Not yet run</h3>${NOT_RUN.map((x) => `<p>${esc(x)}</p>`).join("")}</div></li>
  </ol>
</section>

<section class="plate" id="commands" aria-labelledby="commands-h">
  ${head(12, "commands", "Commands", ["scripts/harness.mjs"], "This is <code>harness help</code>, as the CLI prints it. <code>harness guide &lt;word&gt;</code> explains a term in plain language.")}
  ${out(g.help.trimEnd())}
</section>

<footer class="imprint">
  <div>${markSvg(true, "mark-foot").replace('class="dw"', 'class="dw" width="72" height="72"')}</div>
  <div><h3>Drawn from</h3><ul>
    <li><code>skills/test-harness/SKILL.md</code> and its ${g.references} references</li>
    <li><code>packs/core/pack.json</code>, <code>scripts/lib/taxonomy.mjs</code>, <code>harness help</code></li>
    <li><code>README.md</code> and the output of <code>npm run example</code></li>
    <li>Rebuilt by <code>npm run docs</code>; a test fails if this page is stale.</li>
  </ul></div>
  <div><h3>Sources and licence</h3><ul>
    <li><a href="https://github.com/manutej/agentic-test-harness">github.com/manutej/agentic-test-harness</a>, MIT</li>
    <li>GitHub Docs: <a href="https://docs.github.com/en/copilot/how-tos/use-copilot-agents/cloud-agent/create-skills">agent skills</a>, <a href="https://docs.github.com/en/copilot/reference/custom-agents-configuration">custom agents</a>, <a href="https://docs.github.com/en/copilot/tutorials/customization-library/prompt-files/your-first-prompt-file">prompt files</a>, <a href="https://docs.github.com/en/copilot/how-tos/use-copilot-agents/cloud-agent/customize-the-agent-environment">setup steps</a></li>
    <li><a href="https://agentskills.io/specification">Agent Skills specification</a> · <a href="https://cli.github.com/manual/gh_skill_install">gh skill install</a></li>
    <li>The idea of engineering the slop away: <a href="https://ghuntley.com/slop/">Geoffrey Huntley</a></li>
  </ul></div>
</footer>

</main>
<script>
${g.js.trim()}
</script>
</body>
</html>
`;
}
