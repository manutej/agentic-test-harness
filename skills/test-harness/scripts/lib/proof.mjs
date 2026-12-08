// @ts-check
/**
 * Reading proof sources: which text is code, which is a comment, and whether the contract's statement is a
 * declaration the checker elaborates. Nothing here runs a checker. Everything here is a tripwire, not a proof of
 * soundness: it catches the honest mistake and the lazy shortcut, and when it cannot tell, it says so (fail closed).
 * Laws (docs/ONTOLOGY.md, Evidence > proof lane): PF1 the statement tie is a declaration, not a substring.
 */

/** What each character of a source is. */
export const CODE = 0, COMMENT = 1, STRING = 2, QUOTE = 3, DEAD = 4;

/**
 * The comment and string rules a lexer knows, per engine. An engine with no syntax here is read as raw text:
 * nothing is treated as a comment, so a marker anywhere is found, and the statement tie only checks token boundaries.
 * @type {Record<string, string>}
 */
export const SYNTAX_OF = { lean4: "lean", verus: "rust", kani: "rust", dafny: "dafny", tla: "tla", smt: "smt" };

/** Identifier characters: a statement or a marker must not start or end in the middle of a name. */
const IDENT = /[\p{L}\p{N}_']/u;

/**
 * PF1: classify every character of a source as code, comment, string, quotation (Lean syntax quotation) or dead
 * (after Lean's `#exit`, outside a TLA+ module). Block comments nest where the language nests them (Lean, Rust,
 * Dafny, TLA+). An unterminated comment, string or quotation makes the whole reading untrustworthy: `ok` is false.
 * @param {string} syntax "lean" | "rust" | "dafny" | "tla" | "tlacfg" | "smt" | "" (raw)
 * @param {string} text
 * @returns {{ kinds: Uint8Array, ok: boolean, why: string }}
 */
export function classify(syntax, text) {
  const n = text.length;
  const kinds = new Uint8Array(n);
  if (syntax === "") return { kinds, ok: true, why: "" };
  // SMT-LIB (PF11): ; to the end of the line; no block comments
  const line = syntax === "lean" ? "--" : syntax === "tla" || syntax === "tlacfg" ? "\\*" : syntax === "smt" ? ";" : "//";
  const open = syntax === "lean" ? "/-" : syntax === "tla" || syntax === "tlacfg" ? "(*" : syntax === "smt" ? "\u0000\u0000" : "/*";
  const close = syntax === "lean" ? "-/" : syntax === "tla" || syntax === "tlacfg" ? "*)" : syntax === "smt" ? "\u0000\u0000" : "*/";
  const identBefore = (/** @type {number} */ i) => i > 0 && IDENT.test(text[i - 1]);
  const mark = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ k) => { kinds.fill(k, a, Math.min(b, n)); };
  let i = 0;
  while (i < n) {
    const c = text[i];
    if (text.startsWith(line, i)) {
      const end = text.indexOf("\n", i);
      const stop = end < 0 ? n : end;
      mark(i, stop, COMMENT);
      i = stop;
      continue;
    }
    if (text.startsWith(open, i)) {
      let depth = 0, j = i;
      while (j < n) {
        if (text.startsWith(open, j)) { depth++; j += open.length; continue; }
        if (text.startsWith(close, j)) { depth--; j += close.length; if (depth === 0) break; continue; }
        j++;
      }
      if (depth !== 0) return { kinds, ok: false, why: `an unterminated ${open} comment at offset ${i}` };
      mark(i, j, COMMENT);
      i = j;
      continue;
    }
    // raw strings: Lean r"..", r#".."#; Rust r"..", r#".."#, br#".."#
    if ((syntax === "lean" || syntax === "rust") && (c === "r" || (syntax === "rust" && c === "b" && text[i + 1] === "r")) && !identBefore(i)) {
      const m = /^b?r(#*)"/.exec(text.slice(i, i + 300));
      if (m) {
        const end = text.indexOf(`"${m[1]}`, i + m[0].length);
        if (end < 0) return { kinds, ok: false, why: `an unterminated raw string at offset ${i}` };
        mark(i, end + 1 + m[1].length, STRING);
        i = end + 1 + m[1].length;
        continue;
      }
    }
    // Dafny verbatim strings: @"..." where "" is a quote
    if (syntax === "dafny" && c === "@" && text[i + 1] === '"') {
      let j = i + 2;
      while (j < n && !(text[j] === '"' && text[j + 1] !== '"')) j += text[j] === '"' ? 2 : 1;
      if (j >= n) return { kinds, ok: false, why: `an unterminated verbatim string at offset ${i}` };
      mark(i, j + 1, STRING);
      i = j + 1;
      continue;
    }
    // SMT-LIB: "..." where "" is a quote; |quoted symbol| may hold any text but |
    if (syntax === "smt" && (c === '"' || c === "|")) {
      let j = i + 1;
      if (c === "|") { while (j < n && text[j] !== "|") j++; }
      else while (j < n && !(text[j] === '"' && text[j + 1] !== '"')) j += text[j] === '"' ? 2 : 1;
      if (j >= n) return { kinds, ok: false, why: `an unterminated ${c === "|" ? "quoted symbol" : "string"} at offset ${i}` };
      mark(i, j + 1, STRING);
      i = j + 1;
      continue;
    }
    if (c === '"' && syntax !== "tlacfg") {
      let j = i + 1;
      while (j < n && text[j] !== '"') j += text[j] === "\\" && syntax !== "tla" ? 2 : 1;
      if (j >= n) return { kinds, ok: false, why: `an unterminated string at offset ${i}` };
      mark(i, j + 1, STRING);
      i = j + 1;
      continue;
    }
    // a character literal ('a', '\n', '\u{41}'); after an identifier character, ' is part of the name (Lean x', Dafny x')
    if (c === "'" && (syntax === "lean" || syntax === "rust" || syntax === "dafny") && !identBefore(i)) {
      const m = /^'(?:\\(?:u\{[0-9A-Fa-f_]{1,8}\}|x[0-9A-Fa-f]{2}|[^\n])|[^\\'\n])'/u.exec(text.slice(i, i + 16));
      if (m) { mark(i, i + m[0].length, STRING); i += m[0].length; continue; }
    }
    // Lean «escaped name»: may hold any text, including -- or /-
    if (syntax === "lean" && c === "«") {
      const end = text.indexOf("»", i + 1);
      if (end < 0) return { kinds, ok: false, why: `an unterminated «name» at offset ${i}` };
      i = end + 1;
      continue;
    }
    i++;
  }
  if (syntax === "lean") {
    // a syntax quotation `(...) or `(cat| ...) builds syntax; a declaration inside it is not elaborated here
    for (let s = 0; s < n; s++) {
      if (kinds[s] !== CODE || text[s] !== "`") continue;
      let p = s + 1;
      if (text[p] === "`") p++;
      if (text[p] !== "(") continue;
      let depth = 0, j = p;
      for (; j < n; j++) {
        if (kinds[j] !== CODE) continue;
        if (text[j] === "(") depth++;
        else if (text[j] === ")") { depth--; if (depth === 0) break; }
      }
      if (j >= n) return { kinds, ok: false, why: `an unterminated syntax quotation at offset ${s}` };
      for (let k = s; k <= j; k++) if (kinds[k] === CODE) kinds[k] = QUOTE;
      s = j;
    }
    // #exit: Lean stops reading the file there; nothing after it is checked
    const re = /#exit(?![\p{L}\p{N}_'])/gu;
    for (const m of text.matchAll(re)) {
      const at = m.index ?? 0;
      if (kinds[at] === CODE) { mark(at, n, DEAD); break; }
    }
  }
  if (syntax === "tla") {
    // SANY reads only from the first ---- MODULE line to the last ==== line
    const head = /^-{4,}\s*MODULE\b/m.exec(text);
    const tails = [...text.matchAll(/^={4,}[ \t]*$/gm)];
    const from = head ? head.index : n;
    const lastTail = tails.length ? tails[tails.length - 1] : null;
    const to = lastTail && (lastTail.index ?? 0) > from ? (lastTail.index ?? 0) + lastTail[0].length : n;
    if (!head) mark(0, n, DEAD);
    else { mark(0, from, DEAD); mark(to, n, DEAD); }
  }
  return { kinds, ok: true, why: "" };
}

/**
 * The text with every character of the given kinds replaced by a space (line breaks kept), so offsets do not move.
 * @param {string} text
 * @param {Uint8Array} kinds
 * @param {number[]} blank
 * @returns {string}
 */
export function blanked(text, kinds, blank) {
  let out = "";
  for (let i = 0; i < text.length; i++) out += blank.includes(kinds[i]) && text[i] !== "\n" ? " " : text[i];
  return out;
}

/**
 * The statement as a pattern: its tokens in order, any run of white space between them (at least one where the
 * statement has one, none where it has none), not starting or ending inside a name.
 * @param {string} statement
 * @returns {RegExp | null}
 */
function statementPattern(statement) {
  const s = statement.normalize("NFC").trim();
  if (s === "") return null;
  const body = s.split(/\s+/).map((t) => t.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")).join("\\s+");
  const pre = IDENT.test(s[0]) ? "(?<![\\p{L}\\p{N}_'])" : "";
  const post = IDENT.test(s[s.length - 1]) ? "(?![\\p{L}\\p{N}_'])" : "";
  return new RegExp(pre + body + post, "gu");
}

/** What may stand before the declaration on its own line, per syntax: attributes and modifiers, nothing else. */
export const PREFIX = {
  lean: /^[ \t]*(?:(?:@\[[^\]\n]*\]|private|protected|noncomputable|nonrec|partial|public)[ \t]+)*$/,
  // VB-9: an attribute may not hold "]" except inside one nested [...], so no part of a line can be read two ways and
  // the time stays linear (with [^\n]* it doubled with each attribute)
  rust: /^[ \t]*(?:(?:#\[(?:[^[\]\n]|\[[^[\]\n]*\])*\]|pub(?:\([^)\n]*\))?|broadcast|open|closed|tracked|ghost|const|default)[ \t]+)*$/,
  dafny: /^[ \t]*(?:(?:ghost|static|opaque|abstract|\{:[^}\n]*\})[ \t]+)*$/,
  tla: /^(?:LOCAL[ \t]+)?$/,
};

/** What must follow the declaration, per syntax: the start of its proof or body, so nothing can be added to it. */
const AFTER = {
  lean: /^\s*(?::=|where(?![\p{L}\p{N}_'])|\|)/u,
  rust: /^\s*,?\s*\{/,
  dafny: /^\s*\{/,
};

/**
 * The attributes written right before an item (`#[...]` groups, nearest last), read from the code text.
 * @param {string} code text with comments blanked
 * @param {number} at where the item starts
 * @returns {string[]}
 */
export function attributesBefore(code, at) {
  /** @type {string[]} */
  const out = [];
  let end = at;
  for (;;) {
    let j = end - 1;
    while (j >= 0 && /\s/.test(code[j])) j--;
    // allow item modifiers between the attributes and the statement (pub, broadcast ...)
    const word = /(?:pub(?:\([^)]*\))?|broadcast|open|closed|tracked|ghost|const|default)$/.exec(code.slice(Math.max(0, j - 40), j + 1));
    if (word) { end = j + 1 - word[0].length; continue; }
    if (code[j] !== "]") break;
    let depth = 0, k = j;
    for (; k >= 0; k--) { if (code[k] === "]") depth++; else if (code[k] === "[") { depth--; if (depth === 0) break; } }
    if (k < 1 || code[k - 1] !== "#") break;
    out.push(code.slice(k - 1, j + 1));
    end = k - 1;
  }
  return out;
}

/**
 * Whether an offset lies inside the braces of a `verus! { ... }` invocation (code characters only).
 * @param {string} code
 * @param {number} at
 * @returns {boolean}
 */
function insideVerusMacro(code, at) {
  for (const m of code.matchAll(/\bverus!\s*([{([])/g)) {
    const openAt = (m.index ?? 0) + m[0].length - 1;
    if (openAt > at) break;
    const o = code[openAt], c = o === "{" ? "}" : o === "(" ? ")" : "]";
    let depth = 0, j = openAt;
    for (; j < code.length; j++) { if (code[j] === o) depth++; else if (code[j] === c) { depth--; if (depth === 0) break; } }
    if (at > openAt && at < j) return true;
  }
  return false;
}

/**
 * PF1: is the contract's statement a declaration that the checker elaborates in one of these files?
 * Comments, strings, syntax quotations and dead code do not count; the declaration must stand at the start of its
 * line (attributes and modifiers apart) and be followed by its proof or body, so a weaker statement that only
 * begins with the contract's text (`... ∨ True`, `... || true`, an extra `ensures`) does not match. Per engine:
 * a Verus item must be inside `verus! { }` or marked `#[verus_verify]`; a Kani harness must carry `#[kani::proof]`.
 * Engines without a known syntax get only the token-boundary rule, and their reports say so.
 * @param {string} engine
 * @param {string} statement
 * @param {Array<{ path: string, text: string }>} files
 * @returns {{ found: boolean, why: string, file?: string }}
 */
export function tieStatement(engine, statement, files) {
  const pattern = statementPattern(statement);
  if (!pattern) return { found: false, why: "the contract's statement is empty" };
  const syntax = SYNTAX_OF[engine] ?? "";
  /** @type {string[]} */
  const why = [];
  for (const f of files) {
    const fileSyntax = syntax === "tla" && /\.cfg$/i.test(f.path) ? "tlacfg" : syntax;
    if (fileSyntax === "tlacfg") continue; // a TLC configuration holds no definitions
    const text = f.text.normalize("NFC");
    const r = classify(fileSyntax, text);
    if (!r.ok) { why.push(`${f.path}: could not tell its comments and strings apart (${r.why}), so nothing in it counts`); continue; }
    // comments, quotations and dead code are blanked; strings stay, but a match may not start inside one
    const tie = blanked(text, r.kinds, [COMMENT, QUOTE, DEAD]);
    for (const m of tie.matchAll(pattern)) {
      const at = m.index ?? 0;
      const end = at + m[0].length;
      if (r.kinds[at] !== CODE) { why.push(`${f.path}: the statement appears only inside a string, a comment or dead code`); continue; }
      const lineStart = tie.lastIndexOf("\n", at - 1) + 1;
      const prefix = /** @type {Record<string, RegExp>} */ (PREFIX)[fileSyntax];
      if (prefix && !prefix.test(tie.slice(lineStart, at))) { why.push(`${f.path}: the statement does not start a declaration (something else stands before it on its line)`); continue; }
      const after = /** @type {Record<string, RegExp>} */ (AFTER)[fileSyntax];
      if (after && !after.test(tie.slice(end, end + 200))) { why.push(`${f.path}: the declaration goes on after the contract's statement (${JSON.stringify(tie.slice(end, end + 40).trim().split("\n")[0])}), so the checker proved something else`); continue; }
      if (fileSyntax === "tla") {
        const rest = tie.slice(end, tie.indexOf("\n", end) < 0 ? tie.length : tie.indexOf("\n", end));
        const next = /\n([^\n]*\S[^\n]*)/.exec(tie.slice(end));
        if (rest.trim() !== "" || (next && !/^[A-Za-z=\-]/.test(next[1]))) { why.push(`${f.path}: the definition goes on after the contract's statement, so the checker checks something else`); continue; }
      }
      if (engine === "verus" && !insideVerusMacro(tie, at) && !attributesBefore(tie, at).some((a) => /verus_verify(?!\s*\(\s*external)/.test(a))) { why.push(`${f.path}: Verus checks only items inside verus! { } or marked #[verus_verify]; this one is neither`); continue; }
      if (engine === "kani" && !attributesBefore(tie, at).some((a) => /kani::proof/.test(a))) { why.push(`${f.path}: Kani checks only functions marked #[kani::proof]; this one is not`); continue; }
      if (engine === "tla") {
        const cfg = tlcChecks(statement, files);
        if (cfg !== "") return { found: false, why: cfg };
      }
      if (engine === "bend") {
        const reach = bendReaches(statement, files);
        if (reach !== "") return { found: false, why: reach };
      }
      return { found: true, why: "", file: f.path };
    }
  }
  return { found: false, why: why.length ? [...new Set(why)].join("; ") : "none of the proof files contains the contract's statement" };
}

/**
 * PF1 (VP-13): a Bend statement is the definition of the function that tests the property, and `main` must reach it
 * through calls (Bend has no theorem syntax, so this is the only tie there is). `main` itself is not a property.
 * Text after `#` on a line is a comment. Every `def` runs to the next `def` at the start of a line.
 * @param {string} statement
 * @param {Array<{ path: string, text: string }>} files
 * @returns {string} "" when main reaches it, else why not
 */
export function bendReaches(statement, files) {
  const name = (/^\s*def\s+([A-Za-z_][A-Za-z0-9_./-]*)\s*\(/.exec(statement) ?? ["", ""])[1];
  if (name === "") return "a Bend statement is the definition of the function that tests the property: def <name>(...): ...";
  if (name === "main") return "a Bend statement is the property's function, not main: main only runs it over the domain";
  const text = files.map((f) => f.text.split(/\r?\n/).map((l) => l.replace(/#.*$/, "")).join("\n")).join("\n");
  /** @type {Map<string, string>} */
  const bodies = new Map();
  const defs = [...text.matchAll(/^def\s+([A-Za-z_][A-Za-z0-9_./-]*)\s*\(/gm)];
  defs.forEach((m, i) => bodies.set(m[1], text.slice((m.index ?? 0) + m[0].length, i + 1 < defs.length ? defs[i + 1].index : text.length)));
  if (!bodies.has("main")) return "the Bend files have no main";
  const seen = new Set(["main"]);
  const todo = ["main"];
  while (todo.length) {
    const body = bodies.get(/** @type {string} */ (todo.pop())) ?? "";
    for (const callee of bodies.keys()) if (!seen.has(callee) && new RegExp(`(?<![A-Za-z0-9_./-])${callee.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}\\s*\\(`).test(body)) { seen.add(callee); todo.push(callee); }
  }
  return seen.has(name) ? "" : `main never calls ${name}, directly or through other functions, so the run checks nothing about it`;
}

/** The keywords of a TLC configuration file. */
const CFG_KEYWORDS = new Set(["INIT", "NEXT", "SPECIFICATION", "CONSTANT", "CONSTANTS", "INVARIANT", "INVARIANTS", "PROPERTY", "PROPERTIES", "SYMMETRY", "CONSTRAINT", "CONSTRAINTS", "ACTION_CONSTRAINT", "ACTION_CONSTRAINTS", "VIEW", "CHECK_DEADLOCK", "POSTCONDITION", "ALIAS"]);

/**
 * PF1 (TLA+): TLC checks only what its configuration lists. The definition's name must be listed under INVARIANT or
 * PROPERTY in a .cfg passed as a proof file, outside comments; otherwise TLC checks nothing about it.
 * @param {string} statement
 * @param {Array<{ path: string, text: string }>} files
 * @returns {string} "" when it is listed, else why not
 */
export function tlcChecks(statement, files) {
  const name = (/^\s*([A-Za-z0-9_]+)/.exec(statement) ?? ["", ""])[1];
  const cfgs = files.filter((f) => /\.cfg$/i.test(f.path));
  if (cfgs.length === 0) return "TLC checks only what its configuration lists: pass the .cfg file with --proof-file";
  for (const f of cfgs) {
    const r = classify("tlacfg", f.text);
    if (!r.ok) continue;
    let section = "";
    for (const tok of blanked(f.text, r.kinds, [COMMENT]).split(/[\s,]+/).filter(Boolean)) {
      if (CFG_KEYWORDS.has(tok)) { section = tok; continue; }
      if (/^(INVARIANTS?|PROPERT(Y|IES))$/.test(section) && tok === name) return "";
    }
  }
  return `${cfgs.map((f) => f.path).join(", ")} does not list ${name} under INVARIANT or PROPERTY (outside a comment), so TLC does not check it`;
}

/**
 * PF11 (VP-5): how many `(check-sat)` commands the SMT-LIB files hold, in code (not in a comment, a string or a quoted
 * symbol); null when a file cannot be read that way.
 * @param {Array<{ text: string }>} files
 * @returns {number | null}
 */
export function smtChecks(files) {
  let n = 0;
  for (const f of files) {
    const r = classify("smt", f.text);
    if (!r.ok) return null;
    n += [...blanked(f.text, r.kinds, [COMMENT, STRING]).matchAll(/\(\s*check-sat\s*\)/g)].length;
  }
  return n;
}

/** The axioms every Lean 4 proof may rest on: the standard three. */
export const LEAN_STANDARD_AXIOMS = ["propext", "Classical.choice", "Quot.sound"];

/**
 * PF6: what `#print axioms <theorem>` printed for the contract's theorem, read from a checker's output
 * (`'name' depends on axioms: [a, b]` or `'name' does not depend on any axioms`, also behind lake's `info: file:` prefix).
 * Used only for a Lean proof whose meaning Lean was not asked (PF8 did not run). VP-3: the name must match exactly
 * (the contract's full theorem name when it gives one), and every matching line is counted: a proof file can print
 * such a line itself (`#eval IO.println`), so more than one (`count` > 1) means nobody can tell which Lean printed.
 * @param {string} statement the contract's statement (its theorem's name is read from it when no full name is given)
 * @param {string} output
 * @param {string} [fullName] the contract's `theorem`
 * @returns {{ theorem: string, list: string[], extra: string[], count: number } | null} null when the output has no line for it
 */
export function leanAxioms(statement, output, fullName) {
  const name = fullName ?? (/(?:^|\s)(?:theorem|lemma)\s+([^\s(:{[⦃]+)/u.exec(statement) ?? ["", ""])[1];
  if (name === "") return null;
  /** @type {{ theorem: string, list: string[], extra: string[], count: number } | null} */
  let first = null;
  let count = 0;
  for (const line of output.split(/\r?\n/)) {
    const m = /'(.+)' (?:depends on axioms: \[(.*)\]|does not depend on any axioms)\s*$/u.exec(line);
    if (!m || m[1] !== name) continue;
    count++;
    const list = (m[2] ?? "").split(",").map((x) => x.trim()).filter((x) => x !== "");
    if (!first) first = { theorem: m[1], list, extra: list.filter((a) => !LEAN_STANDARD_AXIOMS.includes(a)), count: 0 };
  }
  return first ? { ...first, count } : null;
}

/**
 * PF7 (P-13): when the statement does not tie, the line of the proof files that shares the most of its words, so a
 * person sees why (`ℕ` for `Nat`, `n+0` for `n + 0`).
 * @param {string} statement
 * @param {Array<{ path: string, text: string }>} files
 * @returns {{ path: string, line: number, text: string } | null}
 */
export function nearestLine(statement, files) {
  const words = (/** @type {string} */ t) => new Set(t.normalize("NFC").split(/[^\p{L}\p{N}_']+/u).filter((w) => w.length > 1));
  const want = words(statement);
  /** @type {{ path: string, line: number, text: string } | null} */
  let best = null;
  let score = 0;
  for (const f of files) f.text.split(/\r?\n/).forEach((l, i) => {
    let n = 0;
    for (const w of words(l)) if (want.has(w)) n++;
    if (n > score) { score = n; best = { path: f.path, line: i + 1, text: l.trim().slice(0, 160) }; }
  });
  return best;
}
