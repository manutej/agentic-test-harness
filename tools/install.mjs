#!/usr/bin/env node
// @ts-check
/**
 * Copy the test-harness skill into the folder an agent scans for skills.
 *   node tools/install.mjs --target copilot|claude|agents|codex|cursor|gemini|all [--scope project|user] [--dest <repo>] [--link] [--skill-only] [--dry-run]
 * project scope installs under --dest (default: current directory); user scope installs under your home folder.
 * For target copilot at project scope it also copies the custom agents and prompt files into .github/, and for target claude
 * the role agents into .claude/agents/ (skip both with --skill-only).
 */
import { cpSync, existsSync, mkdirSync, readdirSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SKILL = "test-harness";
const SRC = join(REPO, "skills", SKILL);

/** @type {Record<string, { project: string, user: string }>} */
export const TARGETS = {
  copilot: { project: ".github/skills", user: ".copilot/skills" },
  claude: { project: ".claude/skills", user: ".claude/skills" },
  agents: { project: ".agents/skills", user: ".agents/skills" },
  codex: { project: ".agents/skills", user: ".agents/skills" },
  cursor: { project: ".cursor/skills", user: ".cursor/skills" },
  gemini: { project: ".gemini/skills", user: ".gemini/skills" },
};

/** @param {string[]} argv */
function parse(argv) {
  /** @type {Record<string, string | boolean>} */
  const f = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const k = a.slice(2);
    if (argv[i + 1] !== undefined && !argv[i + 1].startsWith("--")) f[k] = argv[++i]; else f[k] = true;
  }
  return f;
}

/**
 * @param {string[]} argv
 * @returns {string[]} every path written (or that would be written with --dry-run)
 */
export function install(argv) {
  const f = parse(argv);
  const unknown = Object.keys(f).filter((k) => !["target", "scope", "dest", "link", "skill-only", "dry-run"].includes(k));
  if (unknown.length) throw new Error(`unknown option --${unknown[0]}. Options: --target, --scope, --dest, --link, --skill-only, --dry-run`);
  const target = typeof f.target === "string" ? f.target : "copilot";
  // W-13: a scope or a destination that would be ignored is refused
  if (f.scope !== undefined && f.scope !== "user" && f.scope !== "project") throw new Error(`--scope must be project or user, not "${String(f.scope)}"`);
  if (f.scope === "user" && f.dest !== undefined) throw new Error("--dest names a repository, and --scope user installs under your home folder: give one or the other");
  const scope = f.scope === "user" ? "user" : "project";
  const base = scope === "user" ? homedir() : resolve(typeof f.dest === "string" ? f.dest : ".");
  if (target !== "all" && !TARGETS[target]) throw new Error(`unknown target "${target}"; use one of ${Object.keys(TARGETS).join(", ")}, all`);
  const rels = target === "all" ? [...new Set(Object.values(TARGETS).map((t) => t[scope]))] : [TARGETS[target][scope]];
  const dry = f["dry-run"] === true;
  /** @type {string[]} */
  const done = [];
  for (const rel of rels) {
    const dest = join(base, rel, SKILL);
    done.push(dest);
    if (dry) continue;
    if (resolve(dest) === resolve(SRC)) throw new Error("refusing to install the skill onto itself");
    mkdirSync(dirname(dest), { recursive: true });
    if (existsSync(dest)) rmSync(dest, { recursive: true, force: true });
    // a junction needs no elevated rights on Windows; elsewhere the type is ignored
    if (f.link === true) symlinkSync(SRC, dest, "junction"); else cpSync(SRC, dest, { recursive: true });
  }
  if ((target === "copilot" || target === "all") && scope === "project" && f["skill-only"] !== true) {
    for (const dir of ["agents", "prompts"]) {
      const from = join(REPO, ".github", dir);
      for (const name of readdirSync(from).filter((n) => n.endsWith(".md")).sort()) {
        const dest = join(base, ".github", dir, name);
        done.push(dest);
        if (dry) continue;
        if (resolve(dest) === resolve(join(from, name))) continue;
        mkdirSync(dirname(dest), { recursive: true });
        cpSync(join(from, name), dest);
      }
    }
  }
  // Claude reads role agents from .claude/agents/ in a project
  if ((target === "claude" || target === "all") && scope === "project" && f["skill-only"] !== true) {
    const from = join(REPO, "agents");
    for (const name of readdirSync(from).filter((n) => n.endsWith(".md")).sort()) {
      const dest = join(base, ".claude", "agents", name);
      done.push(dest);
      if (dry) continue;
      mkdirSync(dirname(dest), { recursive: true });
      cpSync(join(from, name), dest);
    }
  }
  return done;
}

// compare real paths: a clone under a symlinked folder (macOS /tmp, a linked checkout) must still run
const isMain = (() => { try { return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (isMain && (process.argv.includes("--help") || process.argv.includes("-h"))) {
  process.stdout.write("node tools/install.mjs --target copilot|claude|agents|codex|cursor|gemini|all [--scope project|user] [--dest <repo>] [--link] [--skill-only] [--dry-run]\nCopies the test-harness skill into the folder your agent reads. Default: --target copilot, into the current folder.\n");
} else if (isMain) {
  try {
    const done = install(process.argv.slice(2));
    for (const d of done) process.stdout.write(`${process.argv.includes("--dry-run") ? "would write" : "wrote"} ${d}\n`);
    if (!process.argv.includes("--dry-run")) process.stdout.write("Next: open your agent in that repository and ask it to \"start the test harness for this story\".\n");
  } catch (e) {
    process.stderr.write(`install: ${e instanceof Error ? e.message : String(e)}\n`);
    process.exit(1);
  }
}
