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
 * What is scanned: the lakefile (and lake-manifest.json is hashed, not scanned) and every module of the project that
 * Lean loaded for the proof module and the context modules (the list comes from Lean itself, so a module cannot hide
 * by being imported under another name or through a symbolic link). Comments do not count; everything else does,
 * strings and syntax quotations included (a macro that expands to `run_cmd` holds the word in its quotation).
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
  ["#eval", "#eval"],
  ["elab", "(?<![\\p{L}\\p{N}_'.])elab(?:_rules)?(?![\\p{L}\\p{N}_'])"],
  ["@[elaborator]", "(?:@|\\battribute\\s*)\\[[^\\]]*\\b(?:command_elab|term_elab|tactic|delab|app_delab|simproc|builtin_[a-z_]+)\\b"],
  ["simproc", "(?<![\\p{L}\\p{N}_'.])d?simproc(?:_decl)?(?![\\p{L}\\p{N}_'])"],
  ["command syntax built by hand", "\\b(?:runCmd|runElab|runMeta|evalBang|Command\\.eval|Command\\.initialize|Command\\.elab(?:_rules)?|Syntax\\.node|mkNode|mkAtom|mkAtomFrom)\\b|(?<![\\p{L}\\p{N}_'])\\.node\\b"],
  ["IO.Process", "\\bIO\\.Process\\b|(?<![\\p{L}\\p{N}_'])Process\\.(?:spawn|output|run)\\b"],
  ["IO.FS", "\\bIO\\.FS\\b|(?<![\\p{L}\\p{N}_'])FS\\.(?:writeFile|writeBinFile|createDir(?:All)?|removeFile|removeDirAll|rename|Handle\\.mk)\\b"],
  ["unsafe", "(?<![\\p{L}\\p{N}_'.])unsafe(?![\\p{L}\\p{N}_'])"],
  ["@[extern]", "(?:@|\\battribute\\s*)\\[[^\\]]*\\b(?:extern|implemented_by)\\b"],
  ["debug option", "\\bdebug\\.[A-Za-z]"],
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
  if (name === "lakefile.lean") {
    for (const m of code.matchAll(/(?<![\p{L}\p{N}_'.])require\s+(?:"([^"]+)"\s*\/\s*)?«?([\p{L}\p{N}_\-.]+)»?([^\n]*)/gu)) add(`require ${m[2]}${/\bfrom\s+(?!git\b)/.test(m[3]) || /\bfrom\s*"/.test(m[3]) ? " (a path)" : ""}`, m.index ?? 0);
    const pk = [...code.matchAll(/(?<![\p{L}\p{N}_'.])package(?![\p{L}\p{N}_'])/gu)];
    if (pk.length > 1) add("a second package", pk[1].index ?? 0);
    for (const m of code.matchAll(/^\s*import\s+([^\n]+)/gmu)) if (m[1].trim().split(/\s+/).some((x) => x !== "Lake")) add("import of a module other than Lake", m.index ?? 0);
  }
  return hits;
}
