// @ts-check
// The drawing vocabulary of the guide and the README: one palette, one icon set, six drawings.
// Whiteprint by day, cyanotype by night; brass marks what a person does and what compounds.
// Everything here returns SVG markup as a string. Nothing reads the clock, the disk or the network.
import { WORDMARK } from "./wordmark.mjs";

/** @typedef {{ paper: string, panel: string, ink: string, ink2: string, rule: string, brass: string, red: string, ok: string }} Palette */
/** @typedef {{ display: string, body: string, mono: string, hand: string, handStyle: string }} Fonts */

/** @type {Palette} */
export const LIGHT = { paper: "#EEF2F8", panel: "#DFE7F3", ink: "#1B2E72", ink2: "#5368A2", rule: "#B4C2DF", brass: "#8F5508", red: "#BE381E", ok: "#1E6B4C" };
/** @type {Palette} */
export const DARK = { paper: "#0A2152", panel: "#112E6B", ink: "#E7EFFF", ink2: "#A4B9E8", rule: "#31508F", brass: "#F3BD58", red: "#FF977C", ok: "#86DDB0" };
/** The same names as CSS custom properties, for drawings placed inside the guide. @type {Palette} */
export const TOKENS = { paper: "var(--paper)", panel: "var(--panel)", ink: "var(--ink)", ink2: "var(--ink2)", rule: "var(--rule)", brass: "var(--brass)", red: "var(--red)", ok: "var(--ok)" };

/** Fonts for a drawing shown as an image: only what the reader's system already has. @type {Fonts} */
export const SYSTEM_FONTS = {
  display: '"Iowan Old Style","Palatino Linotype",Georgia,"Times New Roman",serif',
  body: '"Helvetica Neue",Helvetica,Arial,sans-serif',
  mono: 'ui-monospace,"SF Mono",Menlo,Consolas,"Liberation Mono",monospace',
  hand: '"Iowan Old Style","Palatino Linotype",Georgia,serif',
  handStyle: "italic",
};
/** @type {Fonts} */
export const PAGE_FONTS = { display: "var(--display)", body: "var(--body)", mono: "var(--mono)", hand: "var(--hand)", handStyle: "normal" };

/** @param {number} v */
const n = (v) => String(Math.round(v * 10) / 10);
/** @param {string} s */
export const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * The class rules every drawing uses, written for one palette and one set of fonts.
 * @param {Palette} p
 * @param {Fonts} f
 * @param {string} [scope] a selector prefix, e.g. a media-query-free way to restate the rules for dark
 * @returns {string}
 */
export function drawingCss(p, f, scope = "") {
  const s = `${scope}.dw`;
  return [
    `${s}{font-family:${f.body}}`,
    `${s} .sheet{fill:${p.paper};stroke:${p.ink};stroke-width:1.5}`,
    `${s} .sheet2{fill:none;stroke:${p.ink};stroke-width:.75}`,
    `${s} .ln{fill:none;stroke:${p.ink};stroke-width:1.5}`,
    `${s} .hv{fill:none;stroke:${p.ink};stroke-width:3;stroke-linecap:square}`,
    `${s} .th{fill:none;stroke:${p.rule};stroke-width:1}`,
    `${s} .da{fill:none;stroke:${p.ink2};stroke-width:1;stroke-dasharray:4 4}`,
    `${s} .pa{fill:${p.paper};stroke:${p.ink};stroke-width:1.5}`,
    `${s} .pn{fill:${p.panel};stroke:${p.ink};stroke-width:1.5}`,
    `${s} .sl{fill:${p.panel};stroke:${p.rule};stroke-width:1}`,
    `${s} .br{fill:none;stroke:${p.brass};stroke-width:1.75}`,
    `${s} .bp{fill:${p.paper};stroke:${p.brass};stroke-width:1.75}`,
    `${s} .bd{fill:none;stroke:${p.brass};stroke-width:1.5;stroke-dasharray:6 5}`,
    `${s} .brf{fill:${p.brass};stroke:none}`,
    `${s} .inkf{fill:${p.ink};stroke:none}`,
    `${s} .hl{stroke:${p.ink2};stroke-width:1}`,
    `${s} .ah{fill:${p.ink};stroke:none}`,
    `${s} .ahb{fill:${p.brass};stroke:none}`,
    `${s} text{stroke:none}`,
    `${s} .t{font:400 13px ${f.body};fill:${p.ink}}`,
    `${s} .ts{font:400 11.5px ${f.body};fill:${p.ink2}}`,
    `${s} .tb{font:600 13.5px ${f.body};fill:${p.ink}}`,
    `${s} .m{font:500 10.5px ${f.mono};letter-spacing:.12em;fill:${p.ink2}}`,
    `${s} .mk{font:600 12.5px ${f.mono};fill:${p.ink}}`,
    `${s} .lt{font:600 16px ${f.body};fill:${p.ink}}`,
    `${s} .ls{font:400 13px ${f.body};fill:${p.ink2}}`,
    `${s} .d{font:400 28px ${f.display};fill:${p.ink}}`,
    `${s} .di{font:italic 400 30px ${f.display};fill:${p.brass}}`,
    `${s} .lead{font:400 15.5px ${f.body};fill:${p.ink}}`,
    `${s} .hd{font:${f.handStyle} 400 15px ${f.hand};fill:${p.brass}}`,
    `${s} .bal circle{fill:${p.paper};stroke:${p.ink};stroke-width:1.5}`,
    `${s} .bal text{font:600 11px ${f.mono};fill:${p.ink};text-anchor:middle}`,
    `${s} .ic{fill:none;stroke:${p.ink};stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}`,
    `${s} .ic .f{fill:${p.ink};stroke:none}`,
    `${s} .sta{fill:${p.paper};stroke:${p.ink};stroke-width:1.5}`,
    `${s} .stc{fill:${p.panel};stroke:${p.ink};stroke-width:3}`,
    `${s} .stamp rect{fill:none;stroke:currentColor}`,
    `${s} .stamp .so{stroke-width:3}`,
    `${s} .stamp .si{stroke-width:1}`,
    `${s} .stamp text{fill:currentColor;text-anchor:middle;font-family:${f.mono}}`,
    `${s} .stamp .sw{font-weight:700;font-size:25px;letter-spacing:.14em}`,
    `${s} .stamp .ss{font-weight:600;font-size:9.5px;letter-spacing:.2em}`,
    `${s} .s-ok{color:${p.ok}}`,
    `${s} .s-no{color:${p.red}}`,
    `${s} .s-in{color:${p.brass}}`,
    `${s} .s-ha{color:${p.ink}}`,
    `${s} .wm{fill:${p.ink};stroke:none}`,
    `${s} .ds{font:400 12.5px ${f.body};fill:${p.ink}}`,
    `${s} .me path{fill:none;stroke-width:1.75}`,
    `${s} .me .lb{font:600 11.5px ${f.mono}}`,
    `${s} .me .pl{fill:${p.paper};stroke:none}`,
    `${s} .e-go path{stroke:${p.ink}}`,
    `${s} .e-go .lb{fill:${p.ink}}`,
    `${s} .e-ok path{stroke:${p.ok}}`,
    `${s} .e-ok .lb{fill:${p.ok}}`,
    `${s} .e-x path{stroke:${p.red}}`,
    `${s} .e-x .lb{fill:${p.red}}`,
    `${s} .aho{fill:${p.ok};stroke:none}`,
    `${s} .ahr{fill:${p.red};stroke:none}`,
    `${s} .endp{fill:${p.ink};stroke:none}`,
    `${s} .endt{font:600 11px ${f.mono};fill:${p.paper}}`,
    `${s} .tok{fill:${p.brass};stroke:${p.paper};stroke-width:2.5;opacity:0}`,
  ].join("\n");
}

/* ───────────────────────── primitives ───────────────────────── */

/** A numbered balloon, the draftsman's callout. @param {number} x @param {number} y @param {number} num */
const balloon = (x, y, num) => `<g class="bal"><circle cx="${n(x)}" cy="${n(y)}" r="11"/><text x="${n(x)}" y="${n(y)}" dy="0.36em">${num}</text></g>`;

/** @param {string} cls @param {number} x @param {number} y @param {string} s @param {"start" | "middle" | "end"} [anchor] */
const text = (cls, x, y, s, anchor = "start") => `<text class="${cls}" x="${n(x)}" y="${n(y)}"${anchor === "start" ? "" : ` text-anchor="${anchor}"`}>${esc(s)}</text>`;

/** @param {string} id */
const defs = (id) => `<defs><marker id="${id}-ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path class="ah" d="M0 1.2L10 5L0 8.8z"/></marker>` +
  `<marker id="${id}-ahb" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path class="ahb" d="M0 1.2L10 5L0 8.8z"/></marker>` +
  `<pattern id="${id}-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line class="hl" x1="0" y1="0" x2="0" y2="7"/></pattern></defs>`;

/**
 * One drawing. `sheet` adds the paper and the frame, for a drawing shown on its own.
 * @param {{ id: string, w: number, h: number, title: string, desc: string, inner: string, sheet?: boolean }} o
 * @returns {string}
 */
export function svg(o) {
  const frame = o.sheet ? `<rect class="sheet" x="1" y="1" width="${o.w - 2}" height="${o.h - 2}" rx="4"/><rect class="sheet2" x="6" y="6" width="${o.w - 12}" height="${o.h - 12}" rx="2"/>` : "";
  return `<svg class="dw" id="${o.id}" viewBox="0 0 ${o.w} ${o.h}" role="img" aria-labelledby="${o.id}-t ${o.id}-d"><title id="${o.id}-t">${esc(o.title)}</title><desc id="${o.id}-d">${esc(o.desc)}</desc>${defs(o.id)}${frame}${o.inner}</svg>`;
}

/**
 * A drawing as a file: literal colours, system fonts, and the night palette when the reader's system asks for it.
 * @param {string} markup the result of svg()
 * @param {number} w
 * @param {number} h
 * @returns {string}
 */
export function standalone(markup, w, h) {
  const style = `<style>${drawingCss(LIGHT, SYSTEM_FONTS)}\n@media (prefers-color-scheme:dark){\n${drawingCss(DARK, SYSTEM_FONTS)}\n}</style>`;
  return markup.replace(/^<svg class="dw"/, `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" class="dw"`).replace(/<defs>/, `${style}<defs>`) + "\n";
}

/* ───────────────────────── icons: 24 × 24, one stroke ───────────────────────── */

/** @type {Record<string, { d: string, says: string }>} */
export const ICONS = {
  claim: { says: "a claim: one sentence that could be shown false", d: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h6M9 16h4"/>' },
  obligation: { says: "an obligation: where a claim is checked, and how strongly", d: '<rect x="4" y="4" width="16" height="16"/><path d="M4 12h16M12 4v16"/><circle class="f" cx="16" cy="8" r="1.7"/>' },
  search: { says: "search the pack before writing", d: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5"/>' },
  sign: { says: "a person signs", d: '<path d="M12 2.5l4.5 8.5L12 19l-4.5-8z"/><path d="M12 11.5V19M5 22h14"/><circle cx="12" cy="9.8" r="1.2"/>' },
  check: { says: "a check: a test named for its obligation", d: '<path d="M8 4H5v16h3M16 4h3v16h-3M8.5 12.5l2.5 2.5 4.5-5.5"/>' },
  record: { says: "the ledger: what the tools printed", d: '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M9 3v18M12 8h4M12 12h4M12 16h4"/>' },
  calibrate: { says: "calibration: a planted bug the checks must catch", d: '<ellipse cx="12" cy="13.5" rx="4.5" ry="5.5"/><path d="M12 8V5.5M10 6L8.5 4M14 6l1.5-2M7.5 11.5H4M7.6 15.5H4.5M16.5 11.5H20M16.4 15.5h3.1M12 10v9"/>' },
  review: { says: "review by someone who did not write the checks", d: '<path d="M2.5 12s3.5-5.5 9.5-5.5 9.5 5.5 9.5 5.5-3.5 5.5-9.5 5.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.6"/>' },
  gate: { says: "the gate: one grid between two rails", d: '<path d="M5 3v18M19 3v18M5 7h14M5 12h14M5 17h14M9.7 7v10M14.3 7v10"/>' },
  capture: { says: "capture what was learned", d: '<path d="M4 8l8-4 8 4v9l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v9"/>' },
  pack: { says: "a pack: reusable patterns, relations and lessons", d: '<path d="M12 3l9 4.5-9 4.5-9-4.5z"/><path d="M3 12l9 4.5 9-4.5M3 16.5L12 21l9-4.5"/>' },
  hole: { says: "a hole: a signed gap with an owner and a date", d: '<rect x="4" y="4" width="16" height="16" stroke-dasharray="2.6 2.6"/><path d="M4 10l6-6M4 16L16 4M8 20L20 8M14 20l6-6"/>' },
  kept: { says: "a kept case: a confirmed failure, rerun for ever", d: '<path d="M7 3h10v18l-5-4-5 4z"/><path d="M10 9h4"/>' },
  person: { says: "a person", d: '<circle cx="12" cy="8" r="3.5"/><path d="M5 21c0-4 3-6.5 7-6.5s7 2.5 7 6.5"/>' },
  agent: { says: "an agent", d: '<rect x="5" y="7" width="14" height="11" rx="2.5"/><path d="M12 7V4M9 21h6"/><circle class="f" cx="9.5" cy="12.5" r="1.1"/><circle class="f" cx="14.5" cy="12.5" r="1.1"/>' },
  tool: { says: "your own test tools", d: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M7 10l3 2.5L7 15M12.5 15H17"/>' },
  ci: { says: "continuous integration", d: '<path d="M4 12a8 8 0 0113.7-5.7L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 01-13.7 5.7L4 15.5M4 20v-4.5h4.5"/>' },
  static: { says: "static: nothing runs", d: '<path d="M4 20V5l15 15z"/><path d="M8 16.5v-3.8l3.8 3.8z"/>' },
  logic: { says: "logic: one function or module", d: '<path d="M8 4c-2 0-2.5 1-2.5 3v2.5c0 1.5-.7 2.5-2 2.5 1.3 0 2 1 2 2.5V17c0 2 .5 3 2.5 3M16 4c2 0 2.5 1 2.5 3v2.5c0 1.5.7 2.5 2 2.5-1.3 0-2 1-2 2.5V17c0 2-.5 3-2.5 3"/><circle class="f" cx="12" cy="12" r="1.4"/>' },
  service: { says: "service: one deployable with its real database", d: '<ellipse cx="12" cy="6.5" rx="7" ry="3"/><path d="M5 6.5v11c0 1.7 3.1 3 7 3s7-1.3 7-3v-11M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>' },
  product: { says: "product: the whole system through its interface", d: '<rect x="3" y="4.5" width="18" height="15" rx="1.5"/><path d="M3 9h18"/><circle class="f" cx="6" cy="6.8" r=".8"/><circle class="f" cx="8.6" cy="6.8" r=".8"/>' },
  example: { says: "example: one input, one expected result", d: '<circle cx="12" cy="12" r="8"/><circle class="f" cx="12" cy="12" r="1.8"/>' },
  generated: { says: "generated: a rule on many inputs, seed recorded", d: '<rect x="4" y="4" width="16" height="16" rx="2.5"/><circle class="f" cx="8.5" cy="8.5" r="1.1"/><circle class="f" cx="12" cy="12" r="1.1"/><circle class="f" cx="15.5" cy="15.5" r="1.1"/>' },
  proven: { says: "proven: a checker verified it for all inputs", d: '<path d="M6.5 5l5.5 14 5.5-14M8.7 10.5h6.6"/>' },
};

/** An icon inside a drawing. @param {string} name @param {number} x @param {number} y @param {number} [size] */
const icon = (name, x, y, size = 24) => `<g class="ic" transform="translate(${n(x)} ${n(y)}) scale(${n(size / 24)})">${ICONS[name].d}</g>`;

export { balloon, text, icon };

/** An icon for the page's own text. @param {string} name @param {number} [size] */
export const iconHtml = (name, size = 20) => `<svg class="dw ico" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><g class="ic">${ICONS[name].d}</g></svg>`;

/** @param {number} x1 @param {number} y1 @param {number} x2 @param {number} y2 @param {string} id @param {string} [cls] */
const arrow = (x1, y1, x2, y2, id, cls = "ln") => `<path class="${cls}" d="M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}" marker-end="url(#${id}-${cls === "ln" ? "ah" : "ahb"})"/>`;

/* ───────────────────────── the mark ───────────────────────── */

/** The gate as a portcullis: one grid between two rails, one cell holding evidence. Drawn in a 64 unit square. */
export const MARK = '<rect class="brf" x="26.5" y="17" width="11" height="15"/><path class="hv" d="M13 8v48M51 8v48"/><path class="ln" style="stroke-width:2.5" d="M13 17h38M13 32h38M13 47h38M26.5 17v30M37.5 17v30"/>';

/** @param {number} x @param {number} y @param {number} size */
const mark = (x, y, size) => `<g transform="translate(${n(x)} ${n(y)}) scale(${n(size / 64)})">${MARK}</g>`;

/** @param {boolean} sheet with its paper tile @param {string} [id] unique on a page that shows the mark twice */
export function markSvg(sheet, id = "mark") {
  return svg({ id, w: 64, h: 64, title: "Agentic Test Harness mark", desc: "A gate drawn as a grid between two rails, with one cell filled.", sheet: false, inner: (sheet ? '<rect class="pa" x="1.5" y="1.5" width="61" height="61" rx="11"/>' : "") + MARK });
}

/* ───────────────────────── stamps ───────────────────────── */

/** @typedef {{ word: string, exit: number, cls: string, turn: number, means: string }} Verdict */
/** @type {Verdict[]} */
export const VERDICTS = [
  { word: "COMMIT", exit: 0, cls: "s-ok", turn: -4, means: "Nothing recorded contradicts the signed claims." },
  { word: "REJECT", exit: 2, cls: "s-no", turn: 3, means: "A check failed, or has no evidence for this code." },
  { word: "INVALID", exit: 3, cls: "s-in", turn: -2, means: "Refused: unsigned, edited or unreadable input." },
  { word: "HALT", exit: 5, cls: "s-ha", turn: 4, means: "A hard-stop claim failed. Stop and tell a person." },
];

/** @param {number} x @param {number} y @param {Verdict} v @param {number} [scale] */
const stamp = (x, y, v, scale = 1) => `<g class="stamp ${v.cls}" transform="translate(${n(x)} ${n(y)}) rotate(${v.turn}) scale(${n(scale)})"><rect class="so" x="-92" y="-34" width="184" height="68" rx="6"/><rect class="si" x="-85" y="-27" width="170" height="54" rx="3"/><text class="ss" y="-13">HARNESS GATE</text><text class="sw" y="9">${v.word}</text><text class="ss" y="23">EXIT ${v.exit}</text></g>`;

/** One stamp for the page's own text. @param {Verdict} v @param {number} [width] */
export const stampHtml = (v, width = 190) => `<svg class="dw" viewBox="-104 -46 208 92" width="${width}" role="img" aria-label="${v.word}, exit ${v.exit}">${stamp(0, 0, v)}</svg>`;

export function stampsSvg(sheet = false) {
  let o = "";
  VERDICTS.forEach((v, i) => {
    const x = 155 + i * 283;
    o += stamp(x, 62, v) + text("ts", x, 128, v.means, "middle");
  });
  return svg({ id: "fig-stamps", w: 1160, h: 150, sheet, title: "The four verdicts of the gate", desc: "Commit exits 0, reject exits 2, invalid exits 3 and halt exits 5.", inner: o });
}

/* ───────────────────────── who decides: one wall, one hatch ───────────────────────── */

export function flowSvg(sheet = false) {
  const id = "fig-flow";
  /** @param {number} x @param {number} y @param {string} ic @param {string} title @param {string} sub */
  const card = (x, y, ic, title, sub) => `<rect class="pa" x="${x}" y="${y}" width="196" height="84"/>${icon(ic, x + 14, y + 14, 26)}${text("tb", x + 50, y + 33, title)}${text("ts", x + 14, y + 65, sub)}`;
  let o = "";
  // 1. the workshop
  o += `<g data-k="f1">${text("m", 52, 30, "WORKSHOP · AGENTS WRITE")}`;
  o += card(36, 48, "claim", "Claims", ".harness/contract.json") + card(242, 48, "check", "Checks", "named for the obligation");
  o += card(36, 142, "proven", "Proofs", "Lean 4 · Verus · Bend") + card(242, 142, "calibrate", "Planted bugs", "the checks must catch them");
  o += balloon(36, 26, 1) + "</g>";
  // 2. a person signs
  o += `<g data-k="f2"><rect class="bp" x="36" y="252" width="402" height="70"/>${icon("sign", 50, 274, 26)}${text("tb", 88, 282, "A person reads the contract and signs it")}${text("ts", 88, 302, "The CLI refuses a signature without a terminal.")}`;
  o += `<path class="br" d="M36 287H18V90H34" marker-end="url(#${id}-ahb)"/>${balloon(438, 252, 2)}</g>`;
  o += text("hd", 36, 362, "agents write; they do not sign and they do not decide");
  // 3. the tools run
  o += `<g data-k="f3">${text("m", 494, 30, "YOUR TEST TOOLS · RUN")}<rect class="pn" x="478" y="48" width="230" height="178"/>${icon("tool", 490, 60, 26)}${text("tb", 526, 79, "Your own commands")}`;
  ["pytest · Hypothesis · mutmut", "JUnit 5 · jqwik · PIT", "Selenium · Playwright", "REST Assured · requests", "lean · verus · bend"].forEach((s, i) => { o += text("t", 492, 112 + i * 22, s); });
  o += balloon(478, 26, 3) + arrow(438, 137, 476, 137, id) + "</g>";
  o += text("hd", 478, 250, "only what the tools printed") + text("hd", 478, 269, "passes the wall:") + text("mk", 478, 292, "JUnit XML · mutation report") + text("mk", 478, 310, "proof checker exit code");
  // the wall and its hatch
  o += `<rect class="pa" x="742" y="26" width="22" height="91"/><rect x="742" y="26" width="22" height="91" fill="url(#${id}-hatch)"/><rect class="pa" x="742" y="157" width="22" height="179"/><rect x="742" y="157" width="22" height="179" fill="url(#${id}-hatch)"/>`;
  o += text("hd", 753, 17, "the wall", "middle");
  o += arrow(708, 137, 798, 137, id);
  // 4. the ledger
  o += `<g data-k="f4">${text("m", 816, 30, "THE CLI · NO MODEL · NO NETWORK")}<rect class="pa" x="800" y="48" width="150" height="178"/>${icon("record", 812, 60, 26)}${text("tb", 848, 79, "Ledger")}${text("ts", 814, 108, "one record per run,")}${text("ts", 814, 124, "bound to the code,")}${text("ts", 814, 140, "hash-chained")}`;
  for (let i = 0; i < 4; i++) o += `<rect class="sl" x="814" y="${158 + i * 15}" width="122" height="9"/>`;
  o += balloon(800, 26, 4) + "</g>";
  // 5. the gate
  o += `<g data-k="f5"><rect class="pn" x="986" y="48" width="154" height="178"/>${mark(1017, 62, 92)}${text("tb", 1063, 208, "The gate decides", "middle")}${balloon(986, 48, 5)}`;
  VERDICTS.forEach((v, i) => { o += stamp(846 + i * 88, 286, v, 0.41); });
  o += "</g>" + arrow(950, 137, 984, 137, id);
  // CI
  o += `<g data-k="f6"><rect class="da" x="478" y="348" width="662" height="58"/>${icon("ci", 492, 365, 24)}${text("tb", 528, 372, "CI repeats 3 to 5 on a clean checkout")}${text("ts", 528, 392, "That run is the gate to trust. An agent's or a laptop's run says where you stand.")}${balloon(478, 348, 6)}</g>`;
  return svg({ id, w: 1160, h: 424, sheet, title: "Who does what", desc: "Agents write claims, checks, proofs and planted bugs. A person signs the contract. Your test tools run. Only their reports pass the wall to the CLI, which records them in a ledger and decides: commit, reject, invalid or halt. CI repeats the run on a clean checkout.", inner: o });
}

/* ───────────────────────── one grid, two rails ───────────────────────── */

/** What lives in each evidence cell. A missing entry is a rare cell. @type {Record<string, Record<string, string[]>>} */
const CELLS = {
  product: { example: ["user-story test", "in a real browser", "Selenium · Playwright"], generated: ["crawl", "every reachable page"] },
  service: { example: ["API test", "integration, contract", "REST Assured · requests"], generated: ["stateful test", "schema-driven inputs"], proven: ["model check", "of the protocol"] },
  logic: { example: ["unit test", "pytest · JUnit 5"], generated: ["property test", "metamorphic, fuzz", "Hypothesis · jqwik"], proven: ["proof", "Lean 4 · Verus · Bend"] },
  static: { example: ["analysis", "types · lint · scan", "mypy · ruff · SpotBugs"] },
};
/** @type {Record<string, string>} */
const SCOPE_SAYS = { product: "through the UI", service: "one deployable + real DB", logic: "one function or module", static: "nothing runs" };
/** @type {Record<string, string>} */
const DEPTH_SAYS = { hole: "a signed gap", policy: "a person judged it", example: "one case, one result", generated: "many inputs, seeded", proven: "all inputs" };

/**
 * @param {readonly string[]} scopes bottom to top, as the code lists them
 * @param {readonly string[]} depths weakest to strongest
 * @param {boolean} [sheet]
 */
export function gridSvg(scopes, depths, sheet = false) {
  const id = "fig-grid";
  const rows = [...scopes].reverse(); // drawn top to bottom: product first
  const X0 = 340, CW = 160, Y0 = 84, RH = 90;
  const widths = [96, 160, 224, 288];
  let o = text("m", 20, 24, "FRONT · WHERE IT IS CHECKED") + text("m", X0, 24, "SIDE · HOW STRONG THE EVIDENCE");
  // projection lines from the pyramid to the grid
  rows.forEach((_, i) => { o += `<path class="da" d="M${160 + widths[i] / 2} ${Y0 + RH * i}H${X0}"/>`; });
  o += `<path class="da" d="M${160 + widths[3] / 2} ${Y0 + RH * 4}H${X0}"/>`;
  // the two merged columns: hole and policy
  const H = RH * rows.length;
  o += `<g data-k="d-hole"><rect class="pa" x="${X0}" y="${Y0}" width="${CW}" height="${H}"/><rect x="${X0}" y="${Y0}" width="${CW}" height="${H}" fill="url(#${id}-hatch)"/><rect class="pa" x="${X0 + 12}" y="${Y0 + 140}" width="${CW - 24}" height="80"/>${text("tb", X0 + CW / 2, Y0 + 168, "not tested yet", "middle")}${text("ts", X0 + CW / 2, Y0 + 188, "reason · owner · expiry,", "middle")}${text("ts", X0 + CW / 2, Y0 + 204, "signed by a person", "middle")}</g>`;
  o += `<g data-k="d-policy"><rect class="pa" x="${X0 + CW}" y="${Y0}" width="${CW}" height="${H}"/>${icon("person", X0 + CW * 1.5 - 13, Y0 + 124, 26)}${text("tb", X0 + CW * 1.5, Y0 + 176, "a person's verdict", "middle")}${text("ts", X0 + CW * 1.5, Y0 + 196, "exploratory testing,", "middle")}${text("ts", X0 + CW * 1.5, Y0 + 212, "review, sign-off", "middle")}</g>`;
  // evidence cells
  rows.forEach((scope, i) => {
    depths.slice(2).forEach((depth, j) => {
      const x = X0 + CW * (j + 2), y = Y0 + RH * i, c = CELLS[scope]?.[depth];
      o += `<g data-k="sc-${scope} d-${depth}">`;
      if (c) o += `<rect class="pa" x="${x}" y="${y}" width="${CW}" height="${RH}"/>${text("tb", x + 12, y + 32, c[0])}${c.slice(1).map((s, k) => text("ts", x + 12, y + 52 + k * 16, s)).join("")}`;
      else o += `<rect class="da" x="${x + 5}" y="${y + 5}" width="${CW - 10}" height="${RH - 10}"/>${text("ts", x + CW / 2, y + RH / 2 + 4, "rare", "middle")}`;
      o += "</g>";
    });
  });
  // column heads, numbered after the scopes
  depths.forEach((depth, j) => {
    const x = X0 + CW * j;
    o += `<g data-k="d-${depth}"><rect class="pn" x="${x}" y="36" width="${CW}" height="48"/>${text("mk", x + 36, 58, depth)}${text("ts", x + 36, 74, DEPTH_SAYS[depth])}${balloon(x + 18, 60, scopes.length + j + 1)}</g>`;
  });
  // the pyramid: the grid seen from the front
  rows.forEach((scope, i) => {
    const w = widths[i], x = 160 - w / 2, y = Y0 + RH * i;
    o += `<g data-k="sc-${scope}"><rect class="${scope === "static" ? "pa" : "pn"}" x="${x}" y="${y}" width="${w}" height="${RH}"/>${scope === "static" ? `<rect x="${x}" y="${y}" width="${w}" height="${RH}" fill="url(#${id}-hatch)" opacity=".45"/><rect class="pa" x="${160 - 76}" y="${y + 20}" width="152" height="52" style="stroke-width:0"/>` : ""}${text("mk", 160, y + 42, scope, "middle")}${text("ts", 160, y + 60, SCOPE_SAYS[scope], "middle")}${balloon(x, y, scopes.indexOf(scope) + 1)}</g>`;
  });
  // the two rails, drawn as one track under every column
  const TY = Y0 + H + 40;
  for (let x = X0 + 20; x <= X0 + CW * depths.length - 20; x += 40) o += `<rect class="sl" x="${x - 4}" y="${TY - 10}" width="8" height="64"/>`;
  depths.forEach((_, j) => { o += `<path class="da" d="M${X0 + CW * j + CW / 2} ${Y0 + H}V${TY - 10}"/>`; });
  const k1 = scopes.length + depths.length + 1;
  o += `<g data-k="r-kept"><path class="hv" d="M${X0} ${TY}H${X0 + CW * depths.length}"/>${text("tb", X0 - 28, TY - 3, "kept (regression)", "end")}${text("ts", X0 - 28, TY + 13, "every confirmed failure, rerun for ever", "end")}${balloon(X0, TY, k1)}</g>`;
  o += `<g data-k="r-calibration"><path class="hv" d="M${X0} ${TY + 44}H${X0 + CW * depths.length}"/>${text("tb", X0 - 28, TY + 41, "calibration", "end")}${text("ts", X0 - 28, TY + 57, "every check must be able to fail", "end")}${balloon(X0, TY + 44, k1 + 1)}</g>`;
  o += text("hd", X0, TY + 86, "The pyramid is this grid seen from the front. Depth is the axis it leaves out.");
  return svg({ id, w: 1160, h: TY + 104, sheet, title: "One grid, two rails", desc: "Four scopes (static, logic, service, product) by five depths (hole, policy, example, generated, proven). The testing pyramid is the front view of this grid. Two rails run under every cell: kept cases, which are regression tests, and calibration, which shows the checks can fail.", inner: o });
}

/* ───────────────────────── the loop ───────────────────────── */

/** @typedef {{ title: string, who: "agent" | "other" | "cli", icon: string, says: string }} Station */

/**
 * @param {Station[]} stations in order
 * @param {boolean} [sheet]
 */
export function loopSvg(stations, sheet = false) {
  const id = "fig-loop", CX = 480, CY = 326, RX = 250, RY = 212;
  /** @param {number} deg */
  const at = (deg) => { const a = (deg * Math.PI) / 180; return { x: CX + RX * Math.cos(a), y: CY + RY * Math.sin(a), c: Math.cos(a), s: Math.sin(a) }; };
  let o = `<ellipse class="ln" cx="${CX}" cy="${CY}" rx="${RX}" ry="${RY}"/>`;
  const step = 360 / stations.length;
  stations.forEach((_, i) => {
    const a = ((-90 + step * i + step / 2) * Math.PI) / 180, x = CX + RX * Math.cos(a), y = CY + RY * Math.sin(a);
    const turn = (Math.atan2(RY * Math.cos(a), -RX * Math.sin(a)) * 180) / Math.PI;
    o += `<path class="ln" transform="translate(${n(x)} ${n(y)}) rotate(${n(turn)})" d="M-5 -5L4 0L-5 5"/>`;
  });
  // what compounds: the last step feeds the second
  const from = at(-90 + step * (stations.length - 1)), to = at(-90 + step);
  o += `<path class="bd" d="M${n(from.x + 30)} ${n(from.y + 8)}Q${CX} ${n(from.y + 104)} ${n(to.x - 34)} ${n(to.y + 10)}" marker-end="url(#${id}-ahb)"/>${text("hd", CX, from.y + 84, "the next story finds it at step 2", "middle")}`;
  stations.forEach((st, i) => {
    const p = at(-90 + step * i);
    o += `<g data-k="s${i + 1}">`;
    if (st.who === "other") o += `<circle class="br" style="stroke-width:1" cx="${n(p.x)}" cy="${n(p.y)}" r="35"/><circle class="bp" cx="${n(p.x)}" cy="${n(p.y)}" r="30"/>`;
    else o += `<circle class="${st.who === "cli" ? "stc" : "sta"}" cx="${n(p.x)}" cy="${n(p.y)}" r="30"/>`;
    o += icon(st.icon, p.x - 15, p.y - 15, 30) + balloon(p.x - 25, p.y - 25, i + 1);
    const top = Math.abs(p.c) < 0.3 && p.s < 0, anchor = top ? "middle" : p.c > 0 ? "start" : "end";
    const lx = top ? p.x : p.x + (p.c > 0 ? 44 : -44), ly = top ? p.y - 64 : p.y + (Math.abs(p.c) < 0.5 ? 26 * p.s : 0) - 2;
    o += text("lt", lx, ly, st.title, anchor) + text("ls", lx, ly + 18, st.says, anchor) + "</g>";
  });
  o += text("d", CX, CY + 22, "one story", "middle") + text("ls", CX, CY + 46, "from the first claim to the kept lesson", "middle");
  /** @param {number} x @param {string} cls @param {string} label */
  const key = (x, cls, label) => (cls === "bp" ? `<circle class="br" style="stroke-width:1" cx="${x}" cy="${CY + 78}" r="10"/>` : "") + `<circle class="${cls}" cx="${x}" cy="${CY + 78}" r="7" ${cls === "stc" ? 'style="stroke-width:2.5"' : ""}/>${text("ls", x + 16, CY + 82.5, label)}`;
  o += key(CX - 160, "sta", "the agent") + key(CX - 52, "bp", "someone else") + key(CX + 84, "stc", "the CLI");
  return svg({ id, w: 960, h: 624, sheet, title: `The loop: ${["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"][stations.length] ?? stations.length} steps for one story`, desc: stations.map((s, i) => `${i + 1}. ${s.title}: ${s.says}`).join(". ") + `. What step ${stations.length} captures is found by the next story at step 2.`, inner: o });
}

/* ───────────────────────── day one: a codebase with no tests ───────────────────────── */

/**
 * @param {readonly string[]} scopes
 * @param {readonly string[]} depths
 * @param {boolean} [sheet]
 */
export function zeroSvg(scopes, depths, sheet = false) {
  const id = "fig-zero", rows = [...scopes].reverse(), X0 = 130, CW = 118, Y0 = 88, RH = 62;
  let o = text("m", 20, 26, "AN EXAMPLE · AN INVOICING MODULE ON ITS FIRST DAY");
  depths.forEach((d, j) => { o += text("m", X0 + CW * j + CW / 2, 74, d.toUpperCase(), "middle"); });
  rows.forEach((s, i) => {
    o += text("mk", X0 - 12, Y0 + RH * i + RH / 2 + 4, s, "end");
    depths.forEach((_, j) => { o += `<rect class="th" x="${X0 + CW * j}" y="${Y0 + RH * i}" width="${CW}" height="${RH}"/>`; });
  });
  /** @param {string} scope @param {string} depth @param {string} label @param {boolean} hole */
  const chip = (scope, depth, label, hole) => {
    const x = X0 + CW * depths.indexOf(depth) + 14, y = Y0 + RH * rows.indexOf(scope) + 15;
    return hole
      ? `<rect class="pa" x="${x}" y="${y}" width="90" height="32"/><rect x="${x}" y="${y}" width="90" height="32" fill="url(#${id}-hatch)"/><rect class="pa" x="${x + 16}" y="${y + 6}" width="58" height="20" style="stroke-width:0"/>${text("mk", x + 45, y + 21, label, "middle")}`
      : `<rect class="bp" x="${x}" y="${y}" width="90" height="32"/>${text("mk", x + 12, y + 21, label)}<path class="br" d="M${x + 62} ${y + 17}l5 5 10-12"/>`;
  };
  o += `<g data-k="z-holes z-claims">${chip("product", "hole", "C1.h", true)}${chip("service", "hole", "C2.h", true)}${chip("static", "hole", "C3.h", true)}</g>`;
  o += `<g data-k="z-checks z-claims">${chip("logic", "example", "C1.a", false)}${chip("logic", "generated", "C1.b", false)}</g>`;
  const by = Y0 + RH * rows.length;
  o += `<path class="da" d="M${X0 + 59} ${Y0 + RH * 4}V${by + 22}"/>` + text("hd", X0, by + 40, "the list of holes is the plan");
  o += `<path class="da" d="M${X0 + CW * 2.5} ${Y0 + RH * 3 - 10}v${RH + 62}"/>` + text("hd", X0 + CW * 2.5 + 10, by + 66, "start here: one example, one rule");
  o += `<g data-k="z-sign"><path class="br" d="M${X0} ${by + 104}h230"/>${icon("sign", X0 + 236, by + 82, 22)}${text("ts", X0, by + 120, "a person reads the contract and signs")}</g>`;
  o += `<g data-k="z-gate">${stamp(612, by + 96, VERDICTS[0], 0.62)}${text("ts", 612, by + 136, "and lists what it did not establish", "middle")}</g>`;
  return svg({ id, w: 760, h: by + 150, sheet, title: "Day one in a codebase with no tests", desc: "An example map: one claim checked by an example and a generated rule at the logic scope, and three signed holes at product, service and static. A person signs, and the gate commits while listing what it did not establish.", inner: o });
}

/* ───────────────────────── the banner and the icon sheet ───────────────────────── */

/** @param {number} x @param {number} y @param {number} cw @param {number} rh @param {string} id */
function miniGrid(x, y, cw, rh, id) {
  let o = `<rect x="${x}" y="${y}" width="${cw}" height="${rh * 4}" fill="url(#${id}-hatch)"/>`;
  o += `<rect class="brf" x="${x + cw * 2}" y="${y + rh * 2}" width="${cw}" height="${rh}"/><rect class="brf" x="${x + cw * 3}" y="${y + rh * 2}" width="${cw}" height="${rh}" opacity=".55"/><rect class="brf" x="${x + cw * 2}" y="${y + rh}" width="${cw}" height="${rh}" opacity=".3"/>`;
  for (let i = 0; i <= 4; i++) o += `<path class="ln" d="M${x} ${y + rh * i}h${cw * 5}"/>`;
  for (let j = 0; j <= 5; j++) o += `<path class="ln" d="M${x + cw * j} ${y}v${rh * 4}"/>`;
  const ty = y + rh * 4 + 30;
  for (let sx = x + 16; sx <= x + cw * 5 - 12; sx += 28) o += `<rect class="sl" x="${sx - 3}" y="${ty - 8}" width="6" height="42"/>`;
  return o + `<path class="hv" d="M${x} ${ty}h${cw * 5}M${x} ${ty + 26}h${cw * 5}"/>`;
}

/** @param {string} version @param {string} id */
function bannerInner(version, id) {
  let o = mark(58, 76, 92);
  o += `<path class="wm" transform="translate(172 152) scale(0.86)" d="${WORDMARK.d}"/>`;
  o += text("di", 60, 218, "Agents write the tests. The gate decides.");
  o += text("m", 60, 262, "CLAIMS → OBLIGATIONS → EVIDENCE → VERDICT");
  o += text("lead", 60, 292, "A skill and a zero-dependency gate for Java and Python teams");
  o += text("lead", 60, 314, "working with GitHub Copilot, Claude and other agents.");
  o += text("m", 850, 58, "ONE GRID") + miniGrid(850, 70, 56, 40, id) + text("m", 850, 318, "TWO RAILS");
  return o + text("m", 1140, 336, `V${version} · MIT · NODE 18+`, "end");
}

const BANNER_SAYS = "Agents write the tests. The gate decides. A skill and a zero-dependency gate for Java and Python teams working with GitHub Copilot, Claude and other agents.";

/** The head of the README. @param {string} version */
export function bannerSvg(version) {
  return svg({ id: "banner", w: 1200, h: 360, sheet: true, title: "Agentic Test Harness", desc: BANNER_SAYS, inner: bannerInner(version, "banner") });
}

/** The same sheet at 1280 by 640, the size GitHub asks for a repository's social preview. @param {string} version */
export function socialSvg(version) {
  return svg({ id: "social", w: 1280, h: 640, sheet: true, title: "Agentic Test Harness", desc: BANNER_SAYS, inner: `<g transform="translate(40 126)">${bannerInner(version, "social")}</g>` });
}

export function iconsSvg(sheet = true) {
  const names = Object.keys(ICONS), per = 8, cw = 140, rh = 92;
  let o = text("m", 24, 30, "ICONS · 24 UNIT GRID · ONE 1.75 STROKE · ROUND JOINS");
  names.forEach((name, i) => {
    const x = 20 + (i % per) * cw, y = 48 + Math.floor(i / per) * rh;
    o += icon(name, x + cw / 2 - 18, y + 8, 36) + text("ts", x + cw / 2, y + 68, name, "middle");
  });
  return svg({ id: "fig-icons", w: 20 * 2 + per * cw, h: 48 + Math.ceil(names.length / per) * rh + 8, sheet, title: "The icon set", desc: names.map((k) => `${k}: ${ICONS[k].says}`).join(". "), inner: o });
}

/** One icon as its own file. @param {string} name */
export function iconFile(name) {
  return standalone(svg({ id: `i-${name}`, w: 24, h: 24, title: name, desc: ICONS[name].says, inner: `<g class="ic">${ICONS[name].d}</g>` }), 24, 24);
}
