// @ts-check
/**
 * PF14 (P2 of fix round E4b): the tripwire for code that runs while a Lean project is built.
 *
 * Building Lean code runs code: a `run_cmd`, an `#eval`, an `initialize` block, an elaborator, a lakefile script all
 * run with the rights of the person who builds, before and while the harness asks Lean what the theorem means. Such
 * code can change the files the check reads (shown on real Lean: V2P-1). No check that shares the filesystem with the
 * build can be made airtight against it. So the harness looks for it, and when it finds it the proof is "not pinned"
 * (it then passes or fails as `proof.unpinned` says) unless a person, having read the file, waives the named marker
 * in that exact file content.
 *
 * What is scanned (V3P-3): the harness works out the list itself, from the files of the revision, and never takes it
 * from code the build ran: the proof module, the context modules, every project module their `import` lines name
 * (followed through the repository, read with `leanHeader` below), the lakefile; lake-manifest.json is hashed, not
 * scanned. A module whose imports cannot be read, or that is found nowhere, makes the proof not pinned. Comments do
 * not count; everything else does, strings and syntax quotations included (a macro that expands to `run_cmd` holds
 * the word in its quotation).
 *
 * It is a tripwire, not a guarantee: the markers are spellings of known ways to run code while a module is built or
 * checked. Code written to avoid every spelling is not found (references/10-limits.md, About proofs, item 1).
 *
 * The markers are chosen so that an ordinary proof project (theorems, definitions, `macro`, `notation`, `syntax`,
 * `simp` attributes, instances) has none: each marks a way to run code at build time, not a way to change meaning
 * (Lean's own check handles meaning).
 */
import { COMMENT, blanked, classify } from "./proof.mjs";

/** The prefix of every tripwire marker, so a waiver of one never waives a proof-scan marker of the same word. */
export const BUILD_PREFIX = "build:";

/** Markers in a Lean module (and in a lakefile.lean, which is Lean code Lake runs). [name, pattern] */
export const LEAN_BUILD_MARKERS = /** @type {Array<[string, string]>} */ ([
  ["initialize", "(?<![\\p{L}\\p{N}_'.])(?:builtin_)?initialize(?![\\p{L}\\p{N}_'])"],
  ["@[init]", "(?:@|\\battribute\\s*)\\[[^\\]]*\\b(?:builtin_)?init\\b"],
  ["run_cmd", "(?<![\\p{L}\\p{N}_'.])run_(?:cmd|elab|meta|tac)(?![\\p{L}\\p{N}_'])"],
  // V3P-4: Lake's `run_io` term and `meta if` run IO while the file is elaborated (G2, G3, G4, B16)
  ["run_io", "(?<![\\p{L}\\p{N}_'.])run_io(?![\\p{L}\\p{N}_'])"],
  ["meta if", "(?<![\\p{L}\\p{N}_'.])meta\\s+if(?![\\p{L}\\p{N}_'])"],
  ["#eval", "#eval"],
  ["elab", "(?<![\\p{L}\\p{N}_'.])elab(?:_rules)?(?![\\p{L}\\p{N}_'])"],
  ["@[elaborator]", "(?:@|\\battribute\\s*)\\[[^\\]]*\\b(?:command_elab|term_elab|tactic|delab|app_delab|app_unexpander|simproc|builtin_[a-z_]+)\\b"],
  ["simproc", "(?<![\\p{L}\\p{N}_'.])d?simproc(?:_decl)?(?![\\p{L}\\p{N}_'])"],
  ["command syntax built by hand", "\\b(?:runCmd|runElab|runMeta|evalBang|Command\\.eval|Command\\.initialize|Command\\.elab(?:_rules)?|Syntax\\.node\\d?|mkNode|mkAtom|mkAtomFrom)\\b|(?<![\\p{L}\\p{N}_'])\\.node\\b"],
  ["IO.Process", "\\bIO\\.Process\\b|(?<![\\p{L}\\p{N}_'])Process\\.(?:spawn|output|run)\\b"],
  ["IO.FS", "\\bIO\\.FS\\b|(?<![\\p{L}\\p{N}_'])FS\\.(?:writeFile|writeBinFile|createDir(?:All)?|removeFile|removeDirAll|rename|Handle\\.mk)\\b"],
  // V3P-4: `unsafeIO`, `unsafeBaseIO`, `unsafeEIO`, `unsafeCast` too (G4)
  ["unsafe", "(?<![\\p{L}\\p{N}_'.])unsafe(?:[A-Z][\\p{L}\\p{N}_']*)?(?![\\p{L}\\p{N}_'])"],
  ["@[extern]", "(?:@|\\battribute\\s*)\\[[^\\]]*\\b(?:extern|implemented_by)\\b"],
  ["debug option", "\\bdebug\\.[A-Za-z]"],
  // V3P-4: an IO action run by applying it to the world token `()` (G1, B09), and compiled code run by the kernel's
  // stand-in while a module other than the proof's own is built
  ["IO action applied to ()", "(?:(?<![\\p{L}\\p{N}_'.])(?!(?:pure|return|fun|match|with|then|else|do|by|if|let|have|show|from|at|in|some|Except\\.ok)(?![\\p{L}\\p{N}_'.]))[\\p{L}_][\\p{L}\\p{N}_'!?.]*|\\))[ \\t]*(?:\\(\\s*\\)|Unit\\.unit(?![\\p{L}\\p{N}_'])|⟨\\s*⟩)"],
  // V3P-4: any other IO name (IO.println, IO.getEnv, IO.appPath, ...) or IO opened as a namespace
  ["IO", "(?<![\\p{L}\\p{N}_'.])(?:E|Base)?IO\\.(?!FS\\b|Process\\b)[\\p{L}_]|(?<![\\p{L}\\p{N}_'.])(?:open|export)(?![\\p{L}\\p{N}_'])[^\\n]*?(?<![\\p{L}\\p{N}_'.])(?:E|Base)?IO(?![\\p{L}\\p{N}_'])"],
  ["native_decide", "(?<![\\p{L}\\p{N}_'.])native_decide(?![\\p{L}\\p{N}_'])|\\bdecide\\s*\\+native\\b|\\bofReduceBool\\b"],
]);

/** Markers in a lakefile.toml. [name, pattern] (each line is read without its # comment) */
export const TOML_BUILD_MARKERS = /** @type {Array<[string, string]>} */ ([
  ["buildDir", "^\\s*buildDir\\s*="],
  ["srcDir", "^\\s*srcDir\\s*="],
  ["packagesDir", "^\\s*packagesDir\\s*="],
  ["moreLeanArgs", "^\\s*moreLeanArgs\\s*="],
  ["weakLeanArgs", "^\\s*weakLeanArgs\\s*="],
  ["moreServerOptions", "^\\s*moreServerOptions\\s*="],
  ["leanOptions", "^\\s*(?:leanOptions\\s*=|\\[\\s*(?:[\\w.]+\\.)?leanOptions\\s*\\])"],
  ["extraDepTargets", "^\\s*extraDepTargets\\s*="],
  ["precompileModules", "^\\s*precompileModules\\s*="],
  ["nativeFacets", "^\\s*(?:nativeFacets|defaultFacets)\\s*="],
  ["plugins", "^\\s*(?:plugins|dynlibs|moreLinkArgs)\\s*="],
  ["debug option", "\\bdebug\\.[A-Za-z]"],
]);

/** Markers only a lakefile.lean has (it is scanned with LEAN_BUILD_MARKERS too). [name, pattern] */
export const LAKEFILE_LEAN_MARKERS = /** @type {Array<[string, string]>} */ ([
  ["script", "(?<![\\p{L}\\p{N}_'.])script(?![\\p{L}\\p{N}_'])"],
  ["target", "(?<![\\p{L}\\p{N}_'.])(?:target|extern_lib|module_facet|library_facet|package_facet|input_file|input_dir)(?![\\p{L}\\p{N}_'])"],
  ["post_update", "(?<![\\p{L}\\p{N}_'.])post_update(?![\\p{L}\\p{N}_'])"],
  ["buildDir", "\\bbuildDir\\b"],
  ["srcDir", "\\bsrcDir\\b"],
  ["packagesDir", "\\bpackagesDir\\b"],
  ["moreLeanArgs", "\\bmoreLeanArgs\\b"],
  ["weakLeanArgs", "\\bweakLeanArgs\\b"],
  ["moreServerOptions", "\\bmoreServerOptions\\b"],
  ["leanOptions", "\\bleanOptions\\b"],
  ["extraDepTargets", "\\bextraDepTargets\\b"],
  ["precompileModules", "\\bprecompileModules\\b"],
  ["nativeFacets", "\\b(?:nativeFacets|defaultFacets)\\b"],
  ["plugins", "\\b(?:plugins|dynlibs|moreLinkArgs)\\b"],
]);

/** V3P-3: the roots of the modules Lean ships; an import of one is never followed into the repository. */
export const LEAN_ROOTS = ["Init", "Std", "Lean", "Lake", "LakeMain"];

/**
 * V3P-3: the `import` lines of a Lean 4 file, read the way Lean reads a module's header: blank space and comments
 * (`--` to the end of the line, nested block comments), an optional `prelude`, then `import [runtime] <name>`, one
 * name each, until the first other word. A name may be written in «» parts. Returns `error` when the header cannot be
 * read (an unclosed comment, an `import` with no name): the harness then cannot know what the module loads.
 * @param {string} text
 * @returns {{ imports: Array<{ module: string, line: number, unsure?: string }>, prelude: boolean } | { error: string }} unsure: the import as written, when a part in «» is not a plain name (V4P-1)
 */
export function leanHeader(text) {
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const lineAt = (/** @type {number} */ at) => text.slice(0, at).split("\n").length;
  const skip = () => {
    for (;;) {
      while (i < text.length && " \t\r\n".includes(text[i])) i++;
      if (text.startsWith("--", i)) { const e = text.indexOf("\n", i); i = e < 0 ? text.length : e + 1; continue; }
      if (text.startsWith("/-", i)) {
        let depth = 0;
        for (;;) {
          if (i >= text.length) return false;
          if (text.startsWith("/-", i)) { depth++; i += 2; } else if (text.startsWith("-/", i)) { depth--; i += 2; if (depth === 0) break; } else i++;
        }
        continue;
      }
      return true;
    }
  };
  const word = (/** @type {string} */ w) => text.startsWith(w, i) && !/[\p{L}\p{N}_'!?.]/u.test(text[i + w.length] ?? "");
  // V4P-1: a part in «» whose content is not a plain name (a dot, a slash, a space...) is one name part that Lean reads
  // from a file the harness does not resolve with certainty (`«Proofs.B»` is the file Proofs.B.lean, not Proofs/B.lean)
  let unsure = false;
  /** @returns {string | null} */
  const ident = () => {
    const parts = [];
    unsure = false;
    for (;;) {
      if (text[i] === "«") { const e = text.indexOf("»", i); if (e < 0) return null; const part = text.slice(i + 1, e); if (!/^[\p{L}_][\p{L}\p{N}_'!?]*$/u.test(part)) unsure = true; parts.push(part); i = e + 1; }
      else { const m = /^[\p{L}_][\p{L}\p{N}_'!?]*/u.exec(text.slice(i, i + 400)); if (!m) return null; parts.push(m[0]); i += m[0].length; }
      if (text[i] === "." && (text[i + 1] === "«" || /[\p{L}_]/u.test(text[i + 1] ?? ""))) { i++; continue; }
      return parts.join(".");
    }
  };
  /** @type {Array<{ module: string, line: number, unsure?: string }>} */
  const imports = [];
  if (!skip()) return { error: "a comment is not closed" };
  const prelude = word("prelude");
  if (prelude) i += "prelude".length;
  for (;;) {
    if (!skip()) return { error: "a comment is not closed" };
    if (!word("import")) break;
    const at = i;
    i += "import".length;
    if (!skip()) return { error: "a comment is not closed" };
    if (word("runtime")) { i += "runtime".length; if (!skip()) return { error: "a comment is not closed" }; }
    const m = ident();
    if (m === null || m === "") return { error: `line ${lineAt(at)}: an import with no module name Lean would read` };
    imports.push({ module: m, line: lineAt(at), ...(unsure ? { unsure: text.slice(at, i).replace(/\s+/g, " ") } : {}) });
  }
  return { imports, prelude };
}

/**
 * @typedef {{ marker: string, line: number }} Hit  marker carries the BUILD_PREFIX
 */

/**
 * PF14: the build-time markers in one file, each once, at the first line it appears on.
 * @param {string} path the file's path (its name decides how it is read: lakefile.toml, lakefile.lean, or a module)
 * @param {string} text
 * @returns {Hit[]}
 */
export function scanBuildTime(path, text) {
  const name = path.replace(/\\/g, "/").split("/").pop() ?? "";
  /** @type {Hit[]} */
  const hits = [];
  /** @param {string} marker @param {number} at offset */
  const add = (marker, at) => { if (!hits.some((h) => h.marker === BUILD_PREFIX + marker)) hits.push({ marker: BUILD_PREFIX + marker, line: text.slice(0, at).split("\n").length }); };
  if (name === "lakefile.toml") {
    const lines = text.split("\n");
    let off = 0;
    /** @type {Array<{ at: number, name: string, path: boolean }>} */
    const reqs = [];
    /** @type {{ at: number, name: string, path: boolean } | null} */
    let req = null;
    for (const raw of lines) {
      const line = raw.replace(/(^|[^"'\\])#.*$/, "$1");
      for (const [m, src] of TOML_BUILD_MARKERS) if (new RegExp(src, "u").test(line)) add(m, off);
      if (/^\s*\[\[\s*require\s*\]\]/.test(line)) { req = { at: off, name: "?", path: false }; reqs.push(req); }
      else if (/^\s*\[/.test(line)) req = null;
      else if (req) {
        const nm = /^\s*name\s*=\s*"([^"]*)"/.exec(line);
        if (nm) req.name = nm[1];
        if (/^\s*path\s*=/.test(line)) req.path = true;
      }
      off += raw.length + 1;
    }
    // a dependency's own build-time code runs too; the lakefile pins it, and a person reads the lakefile
    for (const q of reqs) add(`require ${q.name}${q.path ? " (a path)" : ""}`, q.at);
    return hits;
  }
  const r = classify("lean", text);
  // a name written «IO».«FS» is the name IO.FS: the guillemets are read away (own attack O8b)
  const code = (r.ok ? blanked(text, r.kinds, [COMMENT]) : text).replace(/[«»]/g, "");
  const markers = name === "lakefile.lean" ? [...LEAN_BUILD_MARKERS, ...LAKEFILE_LEAN_MARKERS] : LEAN_BUILD_MARKERS;
  for (const [m, src] of markers) {
    const hit = new RegExp(src, "um").exec(code);
    if (hit) add(m, hit.index);
  }
  if (name !== "lakefile.lean") {
    // V3P-4: a project module that imports Lean's or Lake's own metaprogramming can run code while it is built
    const h = leanHeader(text);
    for (const im of "imports" in h ? h.imports : []) {
      const root = im.module.split(".")[0];
      if (root === "Lean" || root === "Lake" || root === "LakeMain") add(`import ${root === "LakeMain" ? "Lake" : root}`, text.split("\n").slice(0, im.line - 1).join("\n").length + (im.line > 1 ? 1 : 0));
    }
  }
  if (name === "lakefile.lean") {
    for (const m of code.matchAll(/(?<![\p{L}\p{N}_'.])require\s+(?:"([^"]+)"\s*\/\s*)?«?([\p{L}\p{N}_\-.]+)»?([^\n]*)/gu)) add(`require ${m[2]}${/\bfrom\s+(?!git\b)/.test(m[3]) || /\bfrom\s*"/.test(m[3]) ? " (a path)" : ""}`, m.index ?? 0);
    const pk = [...code.matchAll(/(?<![\p{L}\p{N}_'.])package(?![\p{L}\p{N}_'])/gu)];
    if (pk.length > 1) add("a second package", pk[1].index ?? 0);
    for (const m of code.matchAll(/^\s*import\s+([^\n]+)/gmu)) if (m[1].trim().split(/\s+/).some((x) => x !== "Lake")) add("import of a module other than Lake", m.index ?? 0);
  }
  return hits;
}
