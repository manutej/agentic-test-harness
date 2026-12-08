// @ts-check
// The showcase: seven example cases replayed from real runs of the CLI (tools/build-demo.mjs records them),
// a switchboard that says who does what, and an honest "is it for you". Show, do not tell.
import { PAGE_FONTS, TOKENS, VERDICTS, drawingCss, esc, iconHtml, markSvg, stampHtml } from "./draw.mjs";
import { NOT_RUN, Words, words } from "./facts.mjs";

/** @typedef {{ id: string, title: string, asks: string, icon: string, blurb: string, steps: { cmd: string, out: string, verdict: string, code: number | null, report?: string }[] }} Case */

/**
 * What people ask of a test harness, and who actually does it. `does`: self = the harness itself,
 * with = the harness with your tools, not = not its job.
 * @type {{ want: string, does: "self" | "with" | "not", main: string, agent: string, tools: string, harness: string, person: string, read: string }[]}
 */
const WANTS = [
  { want: "Click through my web app the way a user would", does: "with", main: "tools", agent: "Writes the Playwright or Selenium script from the acceptance line a person signed. Locates by role and label, waits for a condition, asserts what the user can perceive.", tools: "Selenium or Playwright drives the browser. pytest or JUnit writes the report.", harness: "Does not open a browser. It holds the claim at the product scope, records the report, and treats a locator “repair” that changes an assertion as a contract change.", person: "Signs the acceptance lines. Approves any screenshot baseline.", read: "references/07-ui-and-service.md" },
  { want: "Check that every form field loads from the backend", does: "with", main: "tools", agent: "Writes three service checks: the fields are served, the schema equals the approved one, no valid request gets a server error.", tools: "requests or REST Assured calls the API. No browser is needed.", harness: "Holds the claim at the service scope, apart from the browser claim, so a failure points at the front end or at the API.", person: "Approves the recorded schema. A change is a diff to read.", read: "pack item core/form-fields-served" },
  { want: "Try thousands of inputs I would never think of", does: "with", main: "tools", agent: "Picks a relation from the shared pack (symmetry, round trip, monotonicity, an invariant after any sequence) and writes the rule.", tools: "Hypothesis or jqwik generates the inputs and shrinks a failure.", harness: "Records the seed, so a failure can be replayed, and counts the claim as held at depth “generated”.", person: "", read: "references/04-python.md, 05-java.md" },
  { want: "Prove it for every input", does: "with", main: "tools", agent: "Writes the proof.", tools: "Lean 4, Verus or another checker checks it; Bend checks every input of a finite domain, which is bounded, not a proof. Only Lean 4, z3 and Bend were run for real here.", harness: "Binds the proof to the statement in the signed contract, and scans the source for sorry, assume and new axioms. A model must name the check that ties it to the real code.", person: "Writes or signs the statement to be proved.", read: "references/06-proof-lanes.md" },
  { want: "Never ship the same bug twice", does: "self", main: "harness", agent: "Adds the failing case with keep add before fixing the bug.", tools: "Run the kept case with everything else.", harness: "Keeps every confirmed failure as a case K1, K2 … that must pass on every later change. A kept case that is not running is not kept.", person: "Only a person may retire a kept case.", read: "references/02-the-run.md" },
  { want: "Find out whether my tests can fail at all", does: "self", main: "harness", agent: "Shows a new check failing before the change, or plants the essential mutants by hand.", tools: "PIT or mutmut plants bugs and reports which survived.", harness: "The calibration rail: a new check should fail first or kill a planted bug. By default a check never seen failing is listed in every report; set fail_first to require and the gate rejects it.", person: "", read: "pack item core/essential-mutants" },
  { want: "Stop an agent from marking its own work", does: "self", main: "harness", agent: "Writes claims, checks, proofs and planted bugs. Without a terminal it cannot sign, quarantine a flaky test, retire a kept case or judge a policy, and its review of its own checks does not count.", tools: "", harness: "This is what it is for. The contract is signed by a person, evidence is tied to the exact content of the code, the ledger is hash-chained, and the gate is a pure function of all three. A hand edit of .harness/ is caught by review of that folder and a committed lock, not by the CLI.", person: "Reads the contract and signs it. Protects .harness/ with CODEOWNERS.", read: "references/03-roles.md, 10-limits.md" },
  { want: "Start in a codebase that has no tests", does: "self", main: "harness", agent: "Proposes a few candidate claims and stops. Where nobody knows the rule, records what the code does today and marks it as a recording.", tools: "Any runner that writes JUnit XML.", harness: "init notices there are no tests. Holes with an owner and a date turn “not tested” into a plan, and the map shows it.", person: "Picks the one thing that must not break. Signs.", read: "references/11-starting-from-zero.md" },
  { want: "Decide whether a pull request may merge", does: "self", main: "harness", agent: "Reports what GATE.md says: the decision, the failures, what is open, what was not established.", tools: "CI runs the tests on a clean checkout.", harness: "One process, one exit code: 0 commit, 2 reject, 3 invalid, 5 halt. The gate CI runs from its own test run is the one to trust.", person: "Reads the “did not establish” list.", read: "assets/ci-github-actions.yml" },
  { want: "Reuse what a colleague already worked out", does: "self", main: "harness", agent: "Searches before writing, cites what it uses, captures what it learned.", tools: "", harness: "Packs: versioned folders of patterns, relations, generators, review lenses and lessons that travel between repositories. Every obligation says what it uses, or why nothing fit.", person: "", read: "references/08-reuse-and-packs.md" },
  { want: "Run my tests, drive my browser, or measure coverage", does: "not", main: "tools", agent: "", tools: "Your test runner, your browser driver and your coverage tool keep doing this. Nothing is replaced.", harness: "It runs nothing unless you ask it to with harness run. It reads what your tools print, and decides.", person: "", read: "references/10-limits.md" },
];
const DOES = { self: "The harness does this itself", with: "The harness does this with your tools", not: "Not its job" };
const LANES = [["agent", "agent", "The agent"], ["tools", "tool", "Your tools"], ["harness", "gate", "The harness"], ["person", "person", "A person"]];

/**
 * @param {{ version: string, cases: Case[], data: string, css: string, js: string, items: number, loopSteps: number }} g
 * @returns {string}
 */
export function showcase(g) {
  const steps = g.cases.reduce((n, c) => n + c.steps.length, 0);
  const runs = g.cases.reduce((n, c) => n + c.steps.filter((s) => s.code !== null).length, 0);
  const nav = [["cases", "See it decide"], ["who", "Who does what"], ["fit", "Is it for you"], ["start", "Start"]];
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Agentic Test Harness Showcase</title>
<meta name="claude:search" content="An interactive showcase of the Agentic Test Harness, an open-source skill and command-line gate that lets AI agents write tests without deciding that they passed. Pick one of ${words(g.cases.length)} example cases and step through real recorded runs of the CLI: shipping a story, a planted bug, an agent cutting corners, a codebase with no tests, a browser story, a backend form check and a proof. A switchboard shows what the harness does itself and what it leaves to tools such as Playwright, Selenium, pytest and JUnit. Drawn as a blueprint with a terminal replay and a grid that fills in.">
<meta name="description" content="See the Agentic Test Harness decide: ${words(g.cases.length)} example cases replayed from real runs of the CLI, and an honest account of what it does itself and what it leaves to your tools.">
<meta property="og:title" content="Agentic Test Harness">
<meta property="og:description" content="Agents write the tests. The gate decides. ${Words(g.cases.length)} example cases, replayed from real runs.">
<meta property="og:image" content="assets/social-preview.png">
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
  <ul>${nav.map(([id, t]) => `<li><a href="#${id}">${t}</a></li>`).join("")}<li><a href="maps.html">Maps</a></li><li><a href="guide.html">Field guide →</a></li></ul>
</div></nav>

<main class="page" id="top">

<header class="top">
  <div>
    <p class="eyebrow">Show, don't tell · v${g.version} · open source, MIT</p>
    <h1>Agentic Test Harness</h1>
    <p class="sub">Agents write the tests. The gate decides.</p>
    <p class="lead">When an AI agent writes your code, writes the tests and then tells you they pass, who checked? This is a skill for GitHub Copilot, Claude and other agents, and a small command-line gate, built for Java and Python teams. Below, it decides ${words(g.cases.length)} real cases while you watch.</p>
    <p class="hero-cta"><a class="btn" href="#cases">See it decide</a><a class="btn ghost" href="guide.html">Read the field guide</a><a class="btn ghost" href="https://github.com/manutej/agentic-test-harness">GitHub</a></p>
  </div>
  <dl class="tb" aria-label="What is on this page">
    <div><dt>Example cases</dt><dd><b>${g.cases.length}</b>questions teams ask</dd></div>
    <div><dt>Real runs of the CLI</dt><dd><b>${runs}</b>replayed as recorded</dd></div>
    <div><dt>Mocked verdicts</dt><dd><b>0</b>a test re-runs every case</dd></div>
    <div><dt>Browser, API, proofs</dt><dd>your tools do them; the harness holds the claim</dd></div>
  </dl>
</header>

<section class="plate" id="cases" aria-labelledby="cases-h">
  <div class="ph"><p class="eyebrow">Plate I <span class="src"><code>tools/build-demo.mjs</code><code>examples/</code></span></p><h2 id="cases-h">See it decide</h2>
  <p>Pick the question you would ask. ${Words(runs)} of the ${steps} steps are real commands with the output the CLI printed; the other ${steps - runs} are edits and test runs the CLI does not make, marked “not the CLI”. The grid shows where every obligation stands after that step. Use the buttons, or the left and right arrow keys.</p></div>
  <div class="picker" id="picker" role="tablist" aria-label="Example cases">
${g.cases.map((c) => `    <button class="case" role="tab" type="button" aria-selected="false">${iconHtml(c.icon, 22)}<b>${esc(c.asks)}</b><span>${esc(c.title)}</span></button>`).join("\n")}
  </div>
  <p class="blurb" id="blurb"></p>
  <div class="stage">
    <ol class="steps" id="steplist" aria-label="Steps of this case"></ol>
    <div class="stage-r">
      <div class="term" role="group" aria-label="Terminal replay">
        <div class="term-bar"><i></i><i></i><i></i>a scratch copy of the example<span>recorded, not simulated</span></div>
        <pre id="term" tabindex="0" aria-live="polite"></pre>
        <div class="term-foot"><span class="badge na" id="exit"></span><span class="badge na" id="report" hidden></span></div>
      </div>
      <div class="ctl"><button class="btn ghost" id="prev" type="button">Back</button><button class="btn" id="next" type="button">Next step</button><button class="btn ghost" id="play" type="button">Play</button><output id="count"></output></div>
      <div class="board" aria-label="Where each obligation stands">
        <div class="gridb" id="gridb"></div>
        <div class="rail"><span>Kept cases (regression):</span><span id="kept"></span><div class="verdict" id="verdict" aria-live="polite"></div></div>
        <div class="legend"><span class="ob pass">held</span><span class="ob fail">failed</span><span class="ob hole">signed hole</span><span class="ob stale">green, but for other code</span><span class="ob none">no evidence yet</span><span class="ob unreadable">the gate refused to read its inputs</span></div>
      </div>
    </div>
  </div>
  <noscript><p class="note">This replay needs JavaScript. The <a href="guide.html">field guide</a> covers the same ground in plain pages.</p></noscript>
  ${VERDICTS.map((v) => `<div hidden id="stamp-${v.word}">${stampHtml(v, 170)}</div>`).join("")}
</section>

<section class="plate" id="who" aria-labelledby="who-h">
  <div class="ph"><p class="eyebrow">Plate II <span class="src"><code>references/</code></span></p><h2 id="who-h">Who does what</h2>
  <p>The harness does not drive a browser, call an API or check a proof. Your tools do, and the agent writes what they run. What the harness adds is the part nobody else does: it holds the claim, records what the tools printed, and decides. Pick what you want done.</p></div>
  <div class="sw" data-tabs="want">
    <div role="tablist" aria-label="What you want done" aria-orientation="vertical">
${WANTS.map((w, i) => `      <button role="tab" id="w-${i}" aria-controls="wp-${i}" type="button">${esc(w.want)}</button>`).join("\n")}
    </div>
    <div>
${WANTS.map((w, i) => `      <div class="panel" id="wp-${i}" role="tabpanel" aria-labelledby="w-${i}">
        <h3 class="ptitle">${esc(w.want)}</h3>
        <span class="does ${w.does}">${DOES[w.does]}</span>
        <div class="lanes">${LANES.map(([k, ic, label]) => { const t = /** @type {Record<string, string>} */ (w)[k]; return `<div class="lane${t ? "" : " off"}${w.main === k ? " main" : ""}"><h4>${iconHtml(ic, 18)}${label}</h4><p>${t ? esc(t) : "Nothing to do here."}</p></div>`; }).join("")}</div>
        <p class="note">Read more: <code>${esc(w.read)}</code></p>
      </div>`).join("\n")}
    </div>
  </div>
</section>

<section class="plate" id="fit" aria-labelledby="fit-h">
  <div class="ph"><p class="eyebrow">Plate III <span class="src"><code>references/10-limits.md</code></span></p><h2 id="fit-h">Is it for you?</h2>
  <p>It is a narrow tool. It is good at one thing: making every green traceable to something a tool printed about the code you are about to merge.</p></div>
  <div class="two">
    <div class="do"><h3>Good for</h3><ul>
      <li>Teams where agents write code and tests, and a person still has to answer for the merge.</li>
      <li>Changes that need an audit trail: who claimed what, what was run, on which code.</li>
      <li>Old code with no tests, where you need an honest map before you need coverage.</li>
      <li>Suites nobody trusts: flaky tests, snapshots nobody approved, tests that cannot fail.</li>
      <li>Several repositories that keep rediscovering the same test ideas.</li>
      <li>Java and Python first. Any runner that writes JUnit XML works.</li>
    </ul></div>
    <div class="dont"><h3>Not for</h3><ul>
      <li>Replacing pytest, JUnit, Selenium, Playwright or your CI. It sits behind them.</li>
      <li>A coverage dashboard. It maps claims, not lines.</li>
      <li>A fully hands-off pipeline. One person must read the contract and sign it.</li>
      <li>Telling you the claims are the right ones. A commit means nothing recorded contradicts them.</li>
      <li>Proof of who typed a command. The defence is CI recording from its own run.</li>
    </ul></div>
  </div>
  <div class="two"><div class="dont"><h3>What was not run here</h3><ul>${NOT_RUN.slice(0, 2).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div><div class="dont"><h3>&nbsp;</h3><ul>${NOT_RUN.slice(2).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div></div>
  <ul class="kinds" aria-label="What you need"><li><b>1</b>Node 18 or later, nothing to install</li><li><b>2</b>a test runner that writes JUnit XML</li><li><b>3</b>Git</li><li><b>4</b>one person willing to read a contract and sign it</li></ul>
</section>

<section class="plate" id="start" aria-labelledby="start-h">
  <div class="ph"><p class="eyebrow">Plate IV <span class="src"><code>tools/install.mjs</code></span></p><h2 id="start-h">Start</h2>
  <p>Two commands put the skill where GitHub Copilot looks for it. Claude and other agents are one flag away, and the field guide has every step.</p></div>
  <pre class="cmd"><code>git clone https://github.com/manutej/agentic-test-harness
node agentic-test-harness/tools/install.mjs --target copilot --dest /path/to/your/repo
<span class="c"># then ask your agent: "Start the test harness for this story: ..."</span></code></pre>
  <p class="hero-cta"><a class="btn" href="guide.html">Open the field guide</a><a class="btn ghost" href="https://github.com/manutej/agentic-test-harness">Repository</a><a class="btn ghost" href="https://github.com/manutej/agentic-test-harness/blob/main/skills/test-harness/SKILL.md">The skill itself</a></p>
</section>

<footer class="imprint">
  <div>${markSvg(true, "mark-foot").replace('class="dw"', 'class="dw" width="72" height="72"')}</div>
  <div><h3>How this page was made</h3><ul>
    <li>${g.cases.length} cases, ${steps} steps, ${runs} of them commands run by the real CLI. <code>npm run demo</code> records them again; a test re-runs every case and compares, byte for byte, what the CLI printed, the exit codes, the verdicts and the grid.</li>
    <li>Reports marked “real” are saved output of pytest and Hypothesis. Reports marked “sample” were written by hand: no browser, API or proof checker ran to build this page.</li>
    <li>Signatures were replayed with the CLI's test switch. At a terminal, a person confirms.</li>
  </ul></div>
  <div><h3>More</h3><ul>
    <li><a href="guide.html">Field guide</a>: install, the ${words(g.loopSteps)}-step loop, Python and Java, CI, limits</li>
    <li><a href="https://github.com/manutej/agentic-test-harness">github.com/manutej/agentic-test-harness</a>, MIT, v${g.version}</li>
    <li>The starter pack has ${g.items} reusable items</li>
    <li>The idea of engineering the slop away: <a href="https://ghuntley.com/slop/">Geoffrey Huntley</a></li>
  </ul></div>
</footer>

</main>
<script type="application/json" id="cases-data">${g.data}</script>
<script>
${g.js.trim()}
</script>
</body>
</html>
`;
}
