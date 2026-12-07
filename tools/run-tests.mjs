#!/usr/bin/env node
// @ts-check
/** Run every tests/*.test.mjs with the built-in runner. Works the same on Node 18, 20 and 22. */
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const files = readdirSync(join(root, "tests")).filter((f) => f.endsWith(".test.mjs")).sort().map((f) => join("tests", f));
if (files.length === 0) { console.error("no test files found: refusing to report success"); process.exit(1); }
const r = spawnSync(process.execPath, ["--test", ...files], { cwd: root, stdio: "inherit" });
process.exit(r.status ?? 1);
