// @ts-check
// A small driver for a headless Chrome over the DevTools protocol, with nothing but Node (fetch, WebSocket).
// Used by the showcase keyboard test (R-12). It returns null when no Chrome is installed or Node has no WebSocket.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** The first Chrome on the PATH, or "". */
export function findChrome() {
  for (const c of [process.env.CHROME_BIN ?? "", "google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
    if (c && spawnSync(c, ["--version"], { encoding: "utf8" }).status === 0) return c;
  }
  return "";
}

/**
 * Open a local file in headless Chrome.
 * @param {string} file
 * Resolves only once the tab holds this file and the document is complete (VB-3).
 * @returns {Promise<{ loaded: () => Promise<boolean>, eval: (js: string) => Promise<any>, key: (k: string) => Promise<void>, close: () => void } | null>}
 */
export async function open(file) {
  const chrome = findChrome();
  const WS = /** @type {any} */ (globalThis).WebSocket;
  if (!chrome || !WS) return null;
  const profile = mkdtempSync(join(tmpdir(), "ath-chrome-"));
  const proc = spawn(chrome, ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--window-size=1280,800", `--user-data-dir=${profile}`, "--remote-debugging-port=0", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const close = () => { proc.kill(); try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome may still hold it */ } };
  try {
    const browserUrl = await new Promise((ok, no) => {
      let buf = "";
      const t = setTimeout(() => no(new Error("Chrome did not start in 20 s")), 20000);
      proc.stderr.on("data", (d) => { buf += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) { clearTimeout(t); ok(m[1]); } });
    });
    const port = new URL(browserUrl).port;
    /** @type {any} */
    let page;
    for (let i = 0; i < 100 && !page; i++) {
      page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((/** @type {any} */ t) => t.type === "page");
      if (!page) await new Promise((r) => setTimeout(r, 100));
    }
    const ws = new WS(page.webSocketDebuggerUrl);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
    let id = 0;
    /** @type {Map<number, (v: any) => void>} */
    const waiting = new Map();
    ws.onmessage = (/** @type {any} */ ev) => { const m = JSON.parse(ev.data); if (m.id && waiting.has(m.id)) { /** @type {any} */ (waiting.get(m.id))(m); waiting.delete(m.id); } };
    /** @param {string} method @param {any} params */
    const send = (method, params) => new Promise((ok) => { id++; waiting.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
    /** @param {string} js */
    const evaluate = async (js) => {
      for (let i = 0; i < 50; i++) {
        const r = await send("Runtime.evaluate", { expression: js, returnByValue: true, awaitPromise: true });
        if (!r.error && !r.result.exceptionDetails) return r.result.result.value;
        if (i === 49) throw new Error(JSON.stringify(r.error ?? r.result.exceptionDetails));
        await new Promise((ok) => setTimeout(ok, 100));
      }
    };
    // VB-3: the tab starts on about:blank, then goes to the file. Waiting on the first document the tab holds could be
    // the empty one, already "complete", while the file is still loading. So wait until the tab holds the file itself.
    const href = pathToFileURL(file).href;
    await send("Page.navigate", { url: href });
    const loaded = `location.href === ${JSON.stringify(href)} && document.readyState === "complete"`;
    for (let i = 0; ; i++) {
      if (await evaluate(loaded)) break;
      if (i >= 400) throw new Error(`${href} did not finish loading in 40 s`);
      await new Promise((ok) => setTimeout(ok, 100));
    }
    const CODES = /** @type {Record<string, number>} */ ({ ArrowRight: 39, ArrowLeft: 37, Home: 36, End: 35, Enter: 13, Tab: 9 });
    /** @param {string} k */
    const key = async (k) => {
      for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: k, code: k, windowsVirtualKeyCode: CODES[k], ...(k === "Enter" && type === "keyDown" ? { text: "\r" } : {}) });
    };
    return { loaded: () => evaluate(loaded), eval: evaluate, key, close: () => { try { ws.close(); } catch { /* closing */ } close(); } };
  } catch (e) { close(); throw e; }
}
