#!/usr/bin/env node
// node export/cli.js <lesson-id | lesson.json> [-o out.mp4] [--seconds N] [--fps 30] [--height 1920]
// A lesson id is read from the public site; a JSON file holds { data, audio, style }.
import { readFile } from "node:fs/promises";
import { renderLesson } from "./render.js";

const SITE = process.env.MADRIGUERA_SITE || "https://madriguera-sh.vercel.app";
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i === -1 ? dflt : args.splice(i, 2)[1]; };
const out = opt("-o", "lesson.mp4");
const seconds = Number(opt("--seconds", 0)); // render only the first N seconds (timing checks)
const fps = Number(opt("--fps", 30));
const height = Number(opt("--height", 1920)); // output pixels; the layout is always 540x960 CSS px
const src = args[0];
if (!src) { console.error("usage: node export/cli.js <lesson-id | lesson.json> [-o out.mp4]"); process.exit(2); }

async function load() {
  if (src.endsWith(".json")) return { lesson: JSON.parse(await readFile(src, "utf8")), base: null };
  if (!/^[0-9a-f-]{36}$/i.test(src)) throw new Error("not a lesson id");
  const { url, anonKey } = await (await fetch(`${SITE}/api/config`)).json();
  const r = await fetch(`${url}/rest/v1/lessons?id=eq.${src}&select=data,audio,style,status`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
  });
  const [row] = await r.json();
  if (!row?.data || row.status !== "ready") throw new Error("lesson not found or not a ready v2 lesson");
  return { lesson: row, base: url };
}

const { lesson, base } = await load();
const style = ["pirata", "trailer", "nino"].includes(lesson.style) ? lesson.style : "normal";
const music = base ? `${base}/storage/v1/object/public/voces/music/${style}.mp3` : undefined;
let last = 0;
const r = await renderLesson(lesson, out, {
  music,
  limit: seconds,
  fps,
  scale: height / 960,
  onFrame: (f, n) => {
    const pct = Math.floor((f / n) * 10);
    if (pct !== last) { last = pct; process.stderr.write(`${pct * 10}% `); }
  },
});
console.log(JSON.stringify({ out, total: r.total, length: r.length, frames: r.frames, seconds: r.seconds }));
