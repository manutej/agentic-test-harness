// @ts-check
// A map drawn from its data: steps down the page and numbered, what each does beside it, lines back on the
// left, ways out on the right. The same drawing serves the README (as a file) and the walkable block (inline).
import { balloon, esc, icon, svg, text } from "./draw.mjs";

/** @typedef {import("./map-walk.mjs").FlowMap} FlowMap */

const W = 1080, BX = 230, BW = 236, BH = 54, GAP = 44, TOP = 124, CH = 7.1;
/** @type {Record<string, [string, string]>} icon and words for who acts */
const WHO = { agent: ["agent", "the agent"], person: ["person", "a person"], tools: ["tool", "your tools"], cli: ["gate", "the CLI"], ci: ["ci", "CI"] };

/** @param {string} s @param {number} n */
function wrap(s, n) {
  /** @type {string[]} */
  const lines = [];
  let cur = "";
  for (const w of s.split(" ")) { if (cur && (cur + " " + w).length > n) { lines.push(cur); cur = w; } else cur = cur ? cur + " " + w : w; }
  if (cur) lines.push(cur);
  return lines;
}
/** A label on a line, on its own patch of paper. @param {number} x @param {number} y @param {string} s @param {"start" | "end"} anchor */
const label = (x, y, s, anchor) => { const w = s.length * CH + 12, x0 = anchor === "end" ? x - w + 6 : x - 6; return `<rect class="pl" x="${x0}" y="${y - 13}" width="${w}" height="18" rx="4"/><text class="lb" x="${x}" y="${y}"${anchor === "end" ? ' text-anchor="end"' : ""}>${esc(s)}</text>`; };

/**
 * @param {FlowMap} map
 * @param {boolean} [sheet] with its paper and frame, for a drawing shown as a file
 * @returns {{ markup: string, w: number, h: number }}
 */
export function mapSvg(map, sheet = false) {
  const id = `map-${map.name}`, n = map.nodes.length;
  const at = new Map(map.nodes.map((nd, i) => [nd.name, i]));
  const exits = map.nodes.map((nd) => map.edges.filter((e) => e.from === nd.name && e.to === "END"));
  // the ways out take the room their longest label needs; what each step does gets the rest of the sheet
  const need = Math.max(40, ...map.edges.filter((e) => e.to === "END").map((e) => 14 + (e.when === "always" ? 20 : e.when.length * CH + 12) + 30 + (7 + (e.stop ?? "").length) * CH + 20));
  const EXR = BX + BW + need, DX = EXR + 20;
  const pillX = EXR - Math.max(0, ...map.edges.filter((e) => e.to === "END").map((e) => (7 + (e.stop ?? "").length) * CH + 20));
  if (W - 24 - DX < 180) throw new Error(`${map.name}: the ways out leave no room to say what each step does: shorten a condition or a stop reason`);
  const says = map.nodes.map((nd) => wrap(nd.does, Math.floor((W - 24 - DX) / 6.5)));
  const hs = map.nodes.map((_, i) => Math.max(BH, exits[i].length * 30 + 6, says[i].length * 16 + 14));
  /** @type {number[]} */
  const ys = [];
  let y = TOP;
  for (let i = 0; i < n; i++) { ys.push(y); y += hs[i] + GAP; }
  const H = y - GAP + 70, CX = BX + BW / 2;
  /** @param {import("./map-walk.mjs").MapEdge} e @param {number} i @param {number} j */
  const tone = (e, i, j) => (e.tone === "ok" ? "ok" : e.tone === "stop" ? "x" : e.when === "always" && e.to !== "END" ? "go" : e.to === "END" || j < i ? "x" : "ok");
  const head = { go: "ah", ok: "aho", x: "ahr" };
  let o = `<defs>${Object.entries(head).map(([k, cls]) => `<marker id="${id}-m${k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path class="${cls}" d="M0 1.2L10 5L0 8.8z"/></marker>`).join("")}</defs>`;
  o += text("m", 24, 32, `${map.kind.toUpperCase()} · MAPS/${map.name.toUpperCase()}.JSON`) + text("d", 24, 66, map.title) + text("hd", 24, 92, map.question);
  o += text("hd", CX, TOP - 10, "start", "middle");

  // arcs: every line that is neither to the next step nor to END runs down the left, one lane per overlap
  const arcs = map.edges.map((e, k) => ({ e, k, i: /** @type {number} */ (at.get(e.from)), j: e.to === "END" ? -1 : /** @type {number} */ (at.get(e.to)) })).filter((a) => a.j >= 0 && a.j !== a.i + 1);
  /** @type {Map<number, number>} */
  const lane = new Map();
  for (const a of [...arcs].sort((p, q) => Math.abs(p.i - p.j) - Math.abs(q.i - q.j))) {
    const lo = Math.min(a.i, a.j), hi = Math.max(a.i, a.j);
    let L = 0;
    while (arcs.some((b) => lane.get(b.k) === L && Math.min(b.i, b.j) < hi && Math.max(b.i, b.j) > lo)) L++;
    lane.set(a.k, L);
  }
  /** @type {Map<number, number>} how many arcs already leave or enter a step, to keep their ends apart */
  const used = new Map();
  /** @param {number} i */
  const slot = (i) => { const s = used.get(i) ?? 0; used.set(i, s + 1); return s; };
  /** @type {Map<number, number>} how many labelled lines already arrive at a step from the left */
  const arrived = new Map();

  let lines = "";
  map.edges.forEach((e, k) => {
    const i = /** @type {number} */ (at.get(e.from));
    let d = "", lab = "", tx = 0, ty = 0, t = "go";
    if (e.to === "END") {
      const m = exits[i].indexOf(e), ey = exits[i].length === 1 ? ys[i] + hs[i] / 2 : ys[i] + 18 + m * 30;
      const stop = e.stop ?? "", pw = (4 + 3 + stop.length) * CH + 20, px = pillX, lw = e.when.length * CH + 12;
      if (BX + BW + 14 + lw + 8 > px - 6 && e.when !== "always") throw new Error(`${map.name}: "${e.when}" and "${stop}" do not fit on one line out of ${e.from}: shorten one`);
      t = tone(e, i, n);
      d = `M${BX + BW} ${ey}H${px - 2}`;
      lab = (e.when === "always" ? "" : label(BX + BW + 16, ey + 4, e.when, "start")) + `<rect class="endp" x="${px}" y="${ey - 11}" width="${pw}" height="22" rx="11"/>${text("endt", px + 10, ey + 4, `END · ${stop}`)}`;
      tx = px + pw / 2; ty = ey;
    } else {
      const j = /** @type {number} */ (at.get(e.to));
      t = tone(e, i, j);
      if (j === i + 1) {
        const y1 = ys[i] + hs[i], y2 = ys[j] - 2;
        d = `M${CX} ${y1}V${y2}`;
        if (e.when !== "always") lab = label(CX + 14, (y1 + y2) / 2 + 4, e.when, "start");
        tx = CX; ty = (y1 + y2) / 2;
      } else {
        const x = BX - 22 - 24 * /** @type {number} */ (lane.get(k)), up = j < i;
        const y1 = ys[i] + hs[i] / 2 - 10 + slot(i) * 9, y2 = ys[j] + hs[j] / 2 + 10 - slot(j) * 9, r = 8, s = up ? -1 : 1;
        if (x < 96) throw new Error(`${map.name}: too many lines cross on the left; split the map`);
        d = `M${BX} ${y1}H${x + r}Q${x} ${y1} ${x} ${y1 + s * r}V${y2 - s * r}Q${x} ${y2} ${x + r} ${y2}H${BX - 2}`;
        // the condition is written where the line arrives: "into this step, when ..."
        if (e.when !== "always") {
          const a = arrived.get(j) ?? 0;
          arrived.set(j, a + 1);
          if (a > 1) throw new Error(`${map.name}: more than two labelled lines arrive at ${e.to} from the left; split the map`);
          lab = label(BX - 12, a === 0 ? y2 + 16 : y2 - 7, e.when, "end");
          if (BX - 12 - e.when.length * CH < 4) throw new Error(`${map.name}: the condition "${e.when}" is too long`);
        }
        tx = x; ty = (y1 + y2) / 2;
      }
    }
    lines += `<g class="me e-${t}" data-edge="${k}" data-from="${e.from}" data-to="${e.to}" data-when="${esc(e.when)}" data-tx="${tx}" data-ty="${ty}"><path d="${d}" marker-end="url(#${id}-m${t})"/>${lab}</g>`;
  });
  o += lines;

  map.nodes.forEach((nd, i) => {
    const yy = ys[i], cls = nd.who === "person" ? "bp" : nd.who === "cli" || nd.who === "ci" ? "pn" : "pa";
    const flags = [nd.gate ? "gate" : "", nd.effect ? "side effect" : ""].filter(Boolean).join(" · ");
    o += `<g class="mn" data-node="${nd.name}" data-tx="${CX}" data-ty="${yy + hs[i] / 2}"><rect class="${cls}" x="${BX}" y="${yy}" width="${BW}" height="${hs[i]}" rx="6"/>${icon(WHO[nd.who][0], BX + 12, yy + 15, 22)}${text("tb", BX + 44, yy + 24, nd.label.length > 26 ? nd.label.slice(0, 25) + "…" : nd.label)}${text("ts", BX + 44, yy + 41, WHO[nd.who][1] + (flags ? ` · ${flags}` : ""))}${balloon(BX, yy, i + 1)}${says[i].map((s, q) => text("ds", DX, yy + 20 + q * 16, s)).join("")}</g>`;
  });
  o += `<circle class="tok" r="8" cx="0" cy="0"/>`;
  o += text("m", 24, H - 36, "NAVY: ALWAYS GOES ON · GREEN: HOLDS, GO ON · BROWN: GO BACK, OR STOP · BRASS BOX: A PERSON");
  o += text("m", 24, H - 16, `COVERS ${map.covers.map((c) => c.file + (c.section ? ` § ${c.section.replace(/^#+ /, "")}` : "")).join(" · ").toUpperCase()}`);
  const says2 = `Steps: ${map.nodes.map((nd, i) => `${i + 1} ${nd.label} (${WHO[nd.who][1]})`).join("; ")}. Lines: ${map.edges.map((e) => `${e.from} to ${e.to}${e.when === "always" ? "" : ` when ${e.when}`}${e.stop ? `, stop ${e.stop}` : ""}`).join("; ")}.`;
  return { markup: svg({ id, w: W, h: H, sheet, title: map.title, desc: says2, inner: o }), w: W, h: H };
}

/** The words of a map for a reader who cannot see the drawing. @param {FlowMap} map */
export const mapAlt = (map) => `${map.title}. ${map.nodes.map((nd, i) => `${i + 1}. ${nd.label}, by ${WHO[nd.who][1]}`).join(". ")}. It can stop as: ${[...new Set(map.edges.filter((e) => e.stop).map((e) => e.stop))].join(", ")}.`;

/**
 * One walkable block: the drawing, then the map as data for the script that walks it. Without the script the
 * drawing is still the whole diagram.
 * @param {FlowMap} map
 */
export function mapBlock(map) {
  const slim = { name: map.name, start: map.start, nodes: map.nodes.map(({ name, label, who, does }) => ({ name, label, who, does })), edges: map.edges.map(({ from, to, when, stop }) => ({ from, to, when, ...(stop ? { stop } : {}) })), walks: map.walks };
  return `<figure class="ath-map" id="block-${map.name}" data-map="${map.name}"><div class="scroll">${mapSvg(map).markup}</div><script type="application/json">${JSON.stringify(slim).replace(/</g, "\\u003c")}</script></figure>`;
}
