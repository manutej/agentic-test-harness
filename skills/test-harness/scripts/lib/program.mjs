// @ts-check
/**
 * PF16: finding a checker program and deciding whether it may be trusted as one. Used for the command a proof run
 * starts (harness run --engine) and, for Lean 4, for the `lake` and `lean` the pin itself runs (V3P-2).
 */
import { spawnSync } from "node:child_process";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

/**
 * PF16: the file a command's first word starts, as the operating system would find it (a path, or the first match on
 * PATH): `found` is that file as named (an elan proxy must keep its name), `real` its real path (links followed).
 * Null when there is none.
 * @param {string} word
 * @param {string} cwd
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {{ found: string, real: string } | null}
 */
export function findProgram(word, cwd, env = process.env) {
  const win = process.platform === "win32";
  const exts = win ? ["", ...(env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM").split(";").filter(Boolean)] : [""];
  const dirs = /[\\/]/.test(word) ? [""] : (env.PATH ?? "").split(win ? ";" : ":").filter(Boolean);
  for (const d of dirs) for (const x of exts) {
    const f = d === "" ? resolve(cwd, word + x) : resolve(cwd, join(d, word + x));
    try { const st = statSync(f); if (st.isFile() && (win || (st.mode & 0o111) !== 0)) return { found: f, real: realpathSync(f) }; } catch { /* not here */ }
  }
  return null;
}

/** PF16: a script, by its first two bytes or its name: never a built-in engine's checker. @param {string} file */
export function isScript(file) {
  if (/\.(?:sh|bash|zsh|cmd|bat|ps1|py|js|mjs|cjs|pl|rb|php)$/i.test(file)) return true;
  try { const b = readFileSync(file).subarray(0, 2); return b.length === 2 && b[0] === 0x23 && b[1] === 0x21; } catch { return true; }
}

/** PF16: whether the real path `real` is the folder `top` or inside it. @param {string} real @param {string} top */
export function insideFolder(real, top) {
  const rel = relative(top, real);
  return rel === "" || (!rel.startsWith("..") && resolve(top, rel) === real);
}

/**
 * PF16 (V3P-2): why a program may not be trusted as a built-in checker, or "": a file inside the repository (the
 * project could ship one that prints anything), or a script.
 * @param {string} real the program's real path
 * @param {string} top the repository's top folder (real path)
 * @returns {string}
 */
export function untrustedProgram(real, top) {
  if (insideFolder(real, top)) return `${real} is inside the repository: a program the project ships could print anything`;
  if (isScript(real)) return `${real} is a script, which can print anything`;
  return "";
}

/**
 * The first non-empty line a program prints for `--version` (at most 200 characters), "" when none.
 * @param {string} path
 * @param {string} cwd
 * @param {NodeJS.ProcessEnv} [env]
 */
export function versionOf(path, cwd, env = process.env) {
  const v = spawnSync(path, ["--version"], { cwd, encoding: "utf8", timeout: 20000, env });
  return (`${v.stdout ?? ""}\n${v.stderr ?? ""}`.split(/\r?\n/).map((l) => l.trim()).find((l) => l !== "") ?? "").slice(0, 200);
}
