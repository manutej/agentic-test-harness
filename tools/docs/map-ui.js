(() => {
  /*WALK*/
  const WHO = { agent: "the agent", person: "a person", tools: "your tools", cli: "the CLI", ci: "CI" };
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const blocks = [];
  for (const fig of document.querySelectorAll("figure.ath-map")) {
    if (fig.dataset.ready) continue;
    fig.dataset.ready = "1";
    const map = JSON.parse(fig.querySelector('script[type="application/json"]').textContent);
    const svg = fig.querySelector("svg"), tok = svg.querySelector(".tok");
    const nodeEl = (n) => svg.querySelector(`.mn[data-node="${n}"]`), edgeEl = (i) => svg.querySelector(`.me[data-edge="${i}"]`);
    const ui = document.createElement("div");
    ui.className = "am-ui";
    ui.innerHTML = '<p class="am-h">Walk it</p><div class="am-walks" role="group" aria-label="Walks through this map"></div><div class="am-ctl"><button type="button" class="pri" data-a="walk">Walk it</button><button type="button" data-a="step">Step</button><button type="button" data-a="reset">Reset</button></div><div class="am-out" aria-live="polite"><p class="am-say"></p><p class="am-tr"></p></div>';
    fig.appendChild(ui);
    const walksBox = ui.querySelector(".am-walks"), say = ui.querySelector(".am-say"), tr = ui.querySelector(".am-tr");
    const bWalk = ui.querySelector("[data-a=walk]"), bStep = ui.querySelector("[data-a=step]");
    let w = 0, f = -1, timer = 0, run = walkMap(map, map.walks[0].takes);
    map.walks.forEach((wk, i) => { const b = document.createElement("button"); b.type = "button"; b.textContent = wk.name; b.addEventListener("click", () => { stop(); w = i; run = walkMap(map, wk.takes); f = -1; draw(); }); walksBox.appendChild(b); });
    const stop = () => { clearTimeout(timer); timer = 0; };
    function draw() {
      [...walksBox.children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === w)));
      svg.classList.toggle("walk", f >= 0);
      svg.querySelectorAll(".seen,.now").forEach((x) => x.classList.remove("seen", "now"));
      let at = null;
      for (let i = 0; i <= f; i++) { const fr = run.frames[i], el = fr.kind === "node" ? nodeEl(fr.node) : fr.kind === "edge" ? edgeEl(fr.edge) : null; if (el) { el.classList.add("seen"); at = el; } }
      const fr = f >= 0 ? run.frames[f] : null;
      if (fr && fr.kind === "start") at = nodeEl(fr.node);
      if (at && fr.kind !== "stop") at.classList.add("now");
      if (at) { tok.style.transform = `translate(${at.dataset.tx}px,${at.dataset.ty}px)`; tok.style.opacity = "1"; } else tok.style.opacity = "0";
      if (!fr) { say.textContent = `“${map.walks[w].name}”: press Walk it, or Step.`; tr.textContent = `${map.walks[w].takes.length} answers: ${map.walks[w].takes.join(", ")}`; }
      else if (fr.kind === "start") { say.textContent = `The run starts at ${fr.node}.`; tr.textContent = JSON.stringify({ kind: "map_start", map: map.name, start: fr.node }); }
      else if (fr.kind === "node") { const n = map.nodes.find((x) => x.name === fr.node); say.textContent = `${map.nodes.indexOf(n) + 1}. ${n.label} (${WHO[n.who]}): ${n.does}`; tr.textContent = JSON.stringify({ kind: "step", node: n.name, who: n.who }); }
      else if (fr.kind === "edge") { const e = map.edges[fr.edge]; say.textContent = e.when === "always" ? `On to ${e.to}.` : `Line ${e.from} → ${e.to}: ${e.when} holds.`; tr.textContent = JSON.stringify({ kind: "edge", src: e.from, dst: e.to, when: e.when }); }
      else { say.textContent = `Stopped: ${fr.reason}.`; tr.textContent = JSON.stringify({ kind: "stop", reason: fr.reason }); }
      const end = f >= run.frames.length - 1;
      bStep.disabled = end;
      bWalk.textContent = timer ? "Pause" : end ? "Walk again" : f >= 0 ? "Continue" : "Walk it";
    }
    const tick = () => { timer = 0; if (f < run.frames.length - 1) { f++; if (f < run.frames.length - 1) timer = setTimeout(tick, 650); } draw(); };
    bWalk.addEventListener("click", () => { if (timer) { stop(); return draw(); } if (f >= run.frames.length - 1) f = -1; if (calm) { f = run.frames.length - 1; return draw(); } tick(); });
    bStep.addEventListener("click", () => { stop(); if (f < run.frames.length - 1) f++; draw(); });
    ui.querySelector("[data-a=reset]").addEventListener("click", () => { stop(); f = -1; draw(); });
    draw();
    blocks.push({ map, svg });
  }
  // Self-test, as in the class widget: the drawing on screen is checked against the data it was drawn from.
  window.__AUDIT_maps = () => {
    const checks = [], ck = (name, ok, info) => checks.push({ name, ok: !!ok, info: info || "" });
    for (const { map, svg } of blocks) {
      const dn = [...svg.querySelectorAll(".mn")].map((g) => g.dataset.node).join(), de = [...svg.querySelectorAll(".me")].map((g) => `${g.dataset.from}>${g.dataset.to}:${g.dataset.when}`).join();
      ck(`${map.name}: steps drawn equal the data`, dn === map.nodes.map((n) => n.name).join(), dn);
      ck(`${map.name}: lines drawn equal the data`, de === map.edges.map((e) => `${e.from}>${e.to}:${e.when}`).join(), `${map.edges.length} lines`);
      const taken = new Set();
      for (const wk of map.walks) { const r = walkMap(map, wk.takes); ck(`${map.name}: walk "${wk.name}" ends ${wk.ends}`, !r.problem && r.reason === wk.ends, r.problem || r.reason); r.frames.forEach((x) => x.kind === "edge" && taken.add(x.edge)); }
      ck(`${map.name}: the walks take every line`, taken.size === map.edges.length, `${taken.size}/${map.edges.length}`);
      ck(`${map.name}: every person step has a line for nobody answering`, map.nodes.filter((n) => n.who === "person").every((n) => map.edges.some((e) => e.from === n.name && e.when === "waiting")));
    }
    return { ok: checks.every((c) => c.ok), checks };
  };
})();
