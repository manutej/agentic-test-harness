(() => {
  const DATA = JSON.parse(document.getElementById("cases-data").textContent);
  const $ = (id) => document.getElementById(id);
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const WHO = { agent: ["agent", "the agent"], person: ["other", "a person"], tools: ["", "your tools"], cli: ["cli", "the CLI"] };
  const SCOPES = ["product", "service", "logic", "static"], DEPTHS = ["hole", "policy", "example", "generated", "proven"];
  let sc = 0, st = 0, timer = 0, typing = 0, before = {};

  const colour = (line) => {
    const t = esc(line);
    if (/^GATE: COMMIT/.test(line)) return `<span class="ok hi">${t}</span>`;
    if (/^GATE: REJECT/.test(line)) return `<span class="no hi">${t}</span>`;
    if (/^GATE: /.test(line)) return `<span class="in hi">${t}</span>`;
    if (/^\s*(refused:|Note:)/.test(line)) return `<span class="in">${t}</span>`;
    if (/^\s*failed:|FAIL\b|^FAILED|^-/.test(line)) return `<span class="no">${t}</span>`;
    if (/PASS\b|passed$|^\+/.test(line)) return `<span class="ok">${t}</span>`;
    return t;
  };

  function board(step) {
    const cell = (s, d) => step.cells.filter((c) => c.scope === s && c.depth === d).map((c) => `<span class="ob ${c.status}${before[c.id] && before[c.id] !== c.status ? " new" : ""}" title="${c.id}: ${c.status}">${c.id}</span>`).join("");
    let h = `<div class="h"></div>${DEPTHS.map((d) => `<div class="h">${d}</div>`).join("")}`;
    for (const s of SCOPES) h += `<div class="r">${s}</div>${DEPTHS.map((d) => `<div>${cell(s, d)}</div>`).join("")}`;
    $("gridb").innerHTML = h;
    $("kept").innerHTML = step.kept.length ? step.kept.map((k) => `<span class="ob ${k.status}${before[k.key] && before[k.key] !== k.status ? " new" : ""}">${k.key}</span>`).join("") : "none yet";
    const v = $("verdict");
    v.innerHTML = step.verdict ? $("stamp-" + step.verdict).innerHTML : "";
    before = Object.fromEntries([...step.cells.map((c) => [c.id, c.status]), ...step.kept.map((k) => [k.key, k.status])]);
  }

  function show(animate) {
    const C = DATA[sc], S = C.steps[st];
    document.querySelectorAll(".case").forEach((b, i) => { b.setAttribute("aria-selected", String(i === sc)); b.tabIndex = i === sc ? 0 : -1; });
    $("blurb").textContent = C.blurb;
    // the list is drawn again: a reader whose focus was on a step keeps it, on the current step, without a scroll
    const list = $("steplist"), keep = list.contains(document.activeElement);
    list.innerHTML = C.steps.map((x, i) => `<li tabindex="0" data-i="${i}" class="${i === st ? "on" : i < st ? "done" : ""}"><div><h3>${x.code === null ? esc(x.cmd) : esc(x.cmd.split(" ").slice(0, 3).join(" "))}<span class="who ${WHO[x.who][0]}">${WHO[x.who][1]}</span></h3>${i === st ? `<p>${esc(x.say)}</p>` : ""}</div></li>`).join("");
    if (keep) list.querySelector(".on").focus({ preventScroll: true });
    const pre = $("term"), body = S.out.split("\n").map(colour).join("\n");
    const prompt = S.code === null ? "#" : "$";
    clearInterval(typing);
    const finish = () => { pre.innerHTML = `<span class="p">${prompt}</span> <span class="hi">${esc(S.cmd)}</span>\n${S.code === null ? `<span class="dim">${body}</span>` : body}`; pre.scrollTop = 0; };
    if (animate && !calm) {
      let n = 0; const stepN = Math.max(1, Math.ceil(S.cmd.length / 28));
      typing = setInterval(() => { n += stepN; pre.innerHTML = `<span class="p">${prompt}</span> <span class="hi">${esc(S.cmd.slice(0, n))}</span>▍`; if (n >= S.cmd.length) { clearInterval(typing); finish(); } }, 16);
    } else finish();
    $("exit").className = "badge " + (S.code === null ? "na" : "e" + S.code);
    $("exit").textContent = S.code === null ? "not the CLI" : "exit " + S.code;
    $("report").hidden = !S.report;
    $("report").textContent = S.report === "sample" ? "hand-written sample report" : "real pytest report";
    $("count").textContent = `Step ${st + 1} of ${C.steps.length}`;
    // VB-10: a button about to be disabled loses focus to the page; hand it to Next first
    if (st === 0 && document.activeElement === $("prev")) $("next").focus({ preventScroll: true });
    $("prev").disabled = st === 0;
    $("next").textContent = st === C.steps.length - 1 ? (sc === DATA.length - 1 ? "First case" : "Next case") : "Next step";
    board(S);
  }

  const go = (i) => { st = Math.max(0, Math.min(DATA[sc].steps.length - 1, i)); show(true); };
  const pick = (i) => { sc = (i + DATA.length) % DATA.length; st = 0; before = {}; show(true); try { history.replaceState(null, "", "#case-" + DATA[sc].id); } catch { /* the address is a convenience */ } };
  const next = () => (st < DATA[sc].steps.length - 1 ? go(st + 1) : pick(sc + 1));
  const stop = () => { clearInterval(timer); timer = 0; $("play").textContent = "Play"; };

  document.querySelectorAll(".case").forEach((b, i) => b.addEventListener("click", () => { stop(); pick(i); }));
  // the case picker is a tab list with one tab stop: arrows, Home and End move the selection and the focus with it
  $("picker").addEventListener("keydown", (e) => {
    const n = DATA.length, to = { ArrowRight: sc + 1, ArrowDown: sc + 1, ArrowLeft: sc - 1, ArrowUp: sc - 1, Home: 0, End: n - 1 }[e.key];
    if (to === undefined || !e.target.closest(".case")) return;
    e.preventDefault(); stop(); pick(to);
    document.querySelectorAll(".case")[sc].focus({ preventScroll: true });
  });
  $("steplist").addEventListener("click", (e) => { const li = e.target.closest("li"); if (li) { stop(); go(Number(li.dataset.i)); } });
  $("steplist").addEventListener("keydown", (e) => { const li = e.target.closest("li"); if (li && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); stop(); go(Number(li.dataset.i)); $("steplist").querySelector(".on").focus({ preventScroll: true }); } });
  $("prev").addEventListener("click", () => { stop(); go(st - 1); });
  $("next").addEventListener("click", () => { stop(); next(); });
  $("play").addEventListener("click", () => { if (timer) return stop(); $("play").textContent = "Pause"; next(); timer = setInterval(next, 3600); });
  $("cases").addEventListener("keydown", (e) => {
    if (e.target.closest("pre,[role=tab]")) return;
    if (e.key === "ArrowRight") { e.preventDefault(); stop(); next(); }
    if (e.key === "ArrowLeft") { e.preventDefault(); stop(); go(st - 1); }
  });
  const want = DATA.findIndex((c) => "#case-" + c.id === location.hash);
  if (want >= 0) sc = want;
  show(false);
})();
