// Export a v2 lesson to a vertical MP4: the same player the browser runs, shown frame by frame
// with window.Madriguera.seek(t), then the voice clips placed at their start times and the music
// bed mixed under them, as the lesson page does. Needs Chrome and ffmpeg on the machine.
import { spawn } from "node:child_process";
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { plan as timeline } from "../engine/timeline.js";
import { launch } from "./cdp.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const json = (v) => JSON.stringify(v).replace(/</g, "\\u003c");
const MUSIC_VOLUME = 0.14; // same gain as the lesson page
const MUSIC_FADE = 2.5;

// The player document with its CSS and JS inline, so it loads from a file with no server.
export async function playerHtml(data, plan) {
  const [css, js] = await Promise.all([
    readFile(join(ROOT, "player/player.css"), "utf8"),
    readFile(join(ROOT, "player/player.js"), "utf8"),
  ]);
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body>
<script id="lesson" type="application/json">${json({ data, plan })}</script>
<script>${js.replace(/<\/script/gi, "<\\/script")}</script></body></html>`;
}

// A stuck ffmpeg must not keep burning CPU on a host that bills for it: kill it after timeoutMs.
function run(cmd, args, { input, timeoutMs = 120000 } = {}) {
  const proc = spawn(cmd, args, { stdio: [input ? "pipe" : "ignore", "ignore", "pipe"] });
  let err = "", killed = false;
  const timer = setTimeout(() => { killed = true; proc.kill("SIGKILL"); }, timeoutMs);
  proc.stderr.on("data", (d) => { err = (err + d).slice(-4000); });
  const done = new Promise((ok, ko) =>
    proc.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) ok();
      else ko(new Error(killed ? `${cmd} timed out after ${timeoutMs / 1000} s` : `${cmd} exited ${code}: ${err}`));
    }),
  );
  return { stdin: proc.stdin, done };
}

// ffmpeg reading HTTPS inputs (and looping one) can stall and spin; fetch the audio first, with a
// deadline, and mix local files.
// A local path (clips made by the open engine on this computer) is used as is.
export async function download(url, file, timeoutMs = 30000) {
  if (!/^https?:\/\//i.test(url)) return url;
  const r = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Error(`download ${r.status}: ${url}`);
  await writeFile(file, Buffer.from(await r.arrayBuffer()));
  return file;
}

const write = (stream, buf) => new Promise((ok) => (stream.write(buf) ? ok() : stream.once("drain", ok)));

// ffmpeg arguments that put the voice clips at their start times, the music bed under them at the
// page's gain, fading out over the last seconds, and copy the silent video track alongside.
export function muxArgs(plan, { video, music, length = plan.total, out }) {
  const clips = plan.items.filter((it) => it.clip);
  const args = ["-y", "-loglevel", "error", "-i", video];
  clips.forEach((c) => args.push("-i", c.clip));
  if (music) args.push("-stream_loop", "-1", "-t", String(length), "-i", music); // input-side cap: the loop never outlives the video
  const parts = clips.map((c, k) => {
    const ms = Math.round(c.start * 1000);
    return `[${k + 1}:a]aresample=44100,aformat=channel_layouts=stereo,adelay=${ms}|${ms}[v${k}]`;
  });
  const mixIn = clips.map((_, k) => `[v${k}]`);
  if (music) {
    const fadeAt = Math.max(0, length - MUSIC_FADE).toFixed(3);
    parts.push(`[${clips.length + 1}:a]aresample=44100,aformat=channel_layouts=stereo,volume=${MUSIC_VOLUME},atrim=0:${length},afade=t=out:st=${fadeAt}:d=${MUSIC_FADE}[m]`);
    mixIn.push("[m]");
  }
  if (mixIn.length) {
    // normalize=0: amix would otherwise divide every input's level by the number of inputs.
    parts.push(`${mixIn.join("")}amix=inputs=${mixIn.length}:normalize=0:duration=longest,apad=whole_dur=${length},atrim=0:${length}[a]`);
    args.push("-filter_complex", parts.join(";"), "-map", "0:v", "-map", "[a]", "-c:a", "aac", "-b:a", "128k");
  } else args.push("-map", "0:v");
  args.push("-c:v", "copy", "-t", String(length), "-movflags", "+faststart", out);
  return args;
}

// lesson: { data, audio, style }. Returns timing numbers for the report.
export async function renderLesson(lesson, out, opts = {}) {
  const work = await mkdtemp(join(tmpdir(), "madriguera-export-"));
  try {
    return await renderIn(work, lesson, out, opts);
  } finally {
    await rm(work, { recursive: true, force: true }); // also after a failure
  }
}

async function renderIn(work, lesson, out, { fps = 30, width = 540, height = 960, scale = 2, music, limit = 0, onFrame } = {}) {
  const plan = timeline(lesson.data, Array.isArray(lesson.audio) ? lesson.audio : [], { outro: lesson.data.outro !== false });
  const length = limit > 0 ? Math.min(limit, plan.total) : plan.total; // seconds to export
  const page = join(work, "lesson.html"), video = join(work, "video.mp4");
  await writeFile(page, await playerHtml(lesson.data, plan));
  const t0 = performance.now();

  let chromeCpu = null;
  const browser = await launch();
  try {
    const tab = await browser.newPage();
    await tab.call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
    await tab.goto(pathToFileURL(page).href);
    await tab.evaluate("document.fonts.ready.then(() => true)");

    const enc = run("ffmpeg", [
      "-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(fps), "-i", "-",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-preset", "medium", "-r", String(fps), video,
    ], { input: true, timeoutMs: Math.max(120, length * 20) * 1000 });
    const frames = Math.ceil(length * fps);
    for (let f = 0; f < frames; f++) {
      const t = f / fps;
      await tab.evaluate(`Madriguera.seek(${t}); new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
      const { data } = await tab.call("Page.captureScreenshot", { format: "jpeg", quality: 92, optimizeForSpeed: true });
      await write(enc.stdin, Buffer.from(data, "base64"));
      onFrame?.(f + 1, frames);
    }
    enc.stdin.end();
    await enc.done;
    // Chrome's own CPU time across all its processes: what a host billing per CPU-second charges.
    const info = await browser.call("SystemInfo.getProcessInfo").catch(() => null);
    chromeCpu = info ? info.processInfo.reduce((s, p) => s + (p.cpuTime || 0), 0) : null;
  } finally {
    await browser.close();
  }
  const tFrames = performance.now();

  const local = {
    ...plan,
    items: await Promise.all(plan.items.map(async (it, i) => (it.clip ? { ...it, clip: await download(it.clip, join(work, `clip-${i}.mp3`)) } : it))),
  };
  const bed = music ? await download(music, join(work, "music.mp3")) : undefined;
  const args = muxArgs(local, { video, music: bed, length, out });
  await run("ffmpeg", args).done;

  const t1 = performance.now();
  return {
    total: plan.total,
    length,
    frames: Math.ceil(length * fps),
    seconds: { frames: (tFrames - t0) / 1000, audio: (t1 - tFrames) / 1000, all: (t1 - t0) / 1000, chromeCpu },
    plan,
  };
}
