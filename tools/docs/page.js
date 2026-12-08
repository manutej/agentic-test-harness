(() => {
  const all = (s, r = document) => [...r.querySelectorAll(s)];

  // 1. A number lights its part of the drawing, and a part lights its number.
  for (const box of all(".linked")) {
    let cur = [];
    const set = (keys, on) => { for (const k of keys) for (const el of all(`[data-k~="${k}"]`, box)) el.classList.toggle("on", on); };
    const keysOf = (t) => { const el = t instanceof Element ? t.closest("[data-k]") : null; return el && box.contains(el) ? el.getAttribute("data-k").split(" ") : []; };
    const show = (e) => { const k = keysOf(e.target); if (k.join() === cur.join()) return; set(cur, false); cur = k; set(cur, true); };
    const clear = () => { set(cur, false); cur = []; };
    box.addEventListener("mouseover", show);
    box.addEventListener("focusin", show);
    box.addEventListener("mouseleave", clear);
    box.addEventListener("focusout", clear);
  }

  // 2. Tabs. Without this script every panel is simply shown, one after the other.
  for (const tabs of all("[data-tabs]")) {
    const name = "ath-tab-" + tabs.getAttribute("data-tabs");
    const btns = all("[role=tab]", tabs);
    const panels = btns.map((b) => document.getElementById(b.getAttribute("aria-controls")));
    const pick = (i, focus) => {
      btns.forEach((b, j) => { b.setAttribute("aria-selected", String(j === i)); b.tabIndex = j === i ? 0 : -1; panels[j].hidden = j !== i; });
      if (focus) btns[i].focus();
      try { localStorage.setItem(name, btns[i].id); } catch { /* storage is a convenience only */ }
    };
    let start = 0;
    try { const k = btns.findIndex((b) => b.id === localStorage.getItem(name)); if (k >= 0) start = k; } catch { /* first tab */ }
    btns.forEach((b, i) => {
      b.addEventListener("click", () => pick(i, false));
      b.addEventListener("keydown", (e) => {
        // VB-10: Home and End move between tabs too, and none of these keys scrolls the page
        const to = { ArrowRight: (i + 1) % btns.length, ArrowLeft: (i + btns.length - 1) % btns.length, Home: 0, End: btns.length - 1 }[e.key];
        if (to !== undefined) { e.preventDefault(); pick(to, true); }
      });
    });
    tabs.classList.add("ready");
    pick(start, false);
  }

  // 3. Copy a command.
  for (const pre of all("pre.cmd")) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "copy"; b.textContent = "Copy";
    b.addEventListener("click", async () => {
      const code = pre.querySelector("code");
      try { await navigator.clipboard.writeText(code.innerText); b.textContent = "Copied"; }
      catch { const r = document.createRange(); r.selectNodeContents(code); const s = getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent = "Selected"; }
      setTimeout(() => { b.textContent = "Copy"; }, 1600);
    });
    pre.classList.add("has-copy");
    pre.appendChild(b);
  }

  // 4. The navigation shows where you are.
  const links = all(".nav ul a");
  const byId = new Map(links.map((a) => [a.getAttribute("href").slice(1), a]));
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        links.forEach((a) => a.removeAttribute("aria-current"));
        const a = byId.get(e.target.id);
        if (!a) continue;
        a.setAttribute("aria-current", "true");
        // keep the current link visible by moving the strip sideways only; never scroll the page from here
        const strip = a.closest("ul"), r = a.getBoundingClientRect(), box = strip.getBoundingClientRect();
        if (r.left < box.left || r.right > box.right) strip.scrollLeft += r.left - box.left - 16;
      }
    }, { rootMargin: "-15% 0px -75% 0px" });
    for (const id of byId.keys()) { const s = document.getElementById(id); if (s) io.observe(s); }
  }
})();
