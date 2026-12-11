// Minimal Chrome DevTools Protocol client over --remote-debugging-pipe: launch headless Chrome,
// open one page, send commands. No dependencies, so the exporter runs wherever Node and Chrome do.
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CANDIDATES = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
];

export function findChrome() {
  const path = CANDIDATES.find((p) => p && existsSync(p));
  if (!path) throw new Error("Chrome not found: set CHROME_PATH");
  return path;
}

export async function launch({ chrome = findChrome() } = {}) {
  const profile = await mkdtemp(join(tmpdir(), "madriguera-chrome-"));
  const proc = spawn(
    chrome,
    [
      "--headless=new",
      "--remote-debugging-pipe",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--hide-scrollbars",
      "--mute-audio",
      "--force-color-profile=srgb",
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] },
  );
  const out = proc.stdio[3], inp = proc.stdio[4];
  let id = 0, buf = Buffer.alloc(0);
  const pending = new Map(), listeners = new Set();
  proc.stderr.resume();

  inp.on("data", (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    let end;
    while ((end = buf.indexOf(0)) !== -1) {
      const msg = JSON.parse(buf.subarray(0, end).toString("utf8"));
      buf = buf.subarray(end + 1);
      if (msg.id && pending.has(msg.id)) {
        const { ok, ko } = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? ko(new Error(`${msg.error.message} ${msg.error.data || ""}`.trim())) : ok(msg.result);
      } else listeners.forEach((fn) => fn(msg));
    }
  });

  const send = (method, params = {}, sessionId) =>
    new Promise((ok, ko) => {
      const msg = { id: ++id, method, params };
      if (sessionId) msg.sessionId = sessionId;
      pending.set(msg.id, { ok, ko });
      out.write(JSON.stringify(msg) + "\0");
    });

  const once = (method, sessionId) =>
    new Promise((ok) => {
      const fn = (m) => {
        if (m.method === method && (!sessionId || m.sessionId === sessionId)) { listeners.delete(fn); ok(m.params); }
      };
      listeners.add(fn);
    });

  async function newPage() {
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);
    await call("Page.enable");
    await call("Runtime.enable");
    return {
      call,
      async goto(url) {
        const loaded = once("Page.loadEventFired", sessionId);
        await call("Page.navigate", { url });
        await loaded;
      },
      async evaluate(expression) {
        const r = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
      },
    };
  }

  const exited = new Promise((ok) => proc.once("exit", ok));
  async function close() {
    try { await send("Browser.close"); } catch {}
    const timer = setTimeout(() => proc.kill("SIGKILL"), 5000);
    await exited;
    clearTimeout(timer);
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }

  return { newPage, close, call: (method, params) => send(method, params) };
}
