#!/usr/bin/env node
// Madriguera's open engine: write a lesson script and render it to a vertical MP4 on your own
// computer, with your own accounts. Nothing here calls the Madriguera site except to fetch the
// music bed (pass --music none to skip it).
//
//   madriguera write "<tema>" [--level 3b] [--subject matematica] [--mode rapida|completa]
//                    [--style normal|pirata|trailer|nino] [-o guion.json]
//   madriguera render <guion.json> [-o leccion.mp4] [--voice auto|say|say:<Nombre>|elevenlabs|none]
//                    [--mode completa] [--style normal] [--no-outro] [--music <url|file|none>]
//                    [--fps 30] [--height 1920]
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fromScript } from "../engine/guion.js";
import { elevenlabsClips, run, sayClips, sayVoice } from "../engine/localvoice.js";
import { LESSON_SCHEMA } from "../engine/schema.js";
import { SYSTEM, lessonRequest, writeLesson } from "../engine/script.js";
import { normalize, nextTopics, voiceLines } from "../engine/validate.js";
import { renderLesson } from "../export/render.js";

const SITE = process.env.MADRIGUERA_SITE || "https://madriguera-sh.vercel.app";
const MODELS = { rapida: "claude-haiku-5-5", completa: "claude-opus-5-5" };

const argv = process.argv.slice(2);
const cmd = argv.shift();
const flag = (name) => { const i = argv.indexOf(name); return i === -1 ? false : (argv.splice(i, 1), true); };
const opt = (name, dflt) => { const i = argv.indexOf(name); return i === -1 ? dflt : argv.splice(i, 2)[1]; };
const say = (msg) => process.stderr.write(`${msg}\n`);
const usage = () => {
  say('usage: madriguera write "<tema>" [-o guion.json]  |  madriguera render <guion.json> [-o leccion.mp4]');
  process.exit(2);
};

// Claude writes the script: with ANTHROPIC_API_KEY through the API, otherwise through Claude Code
// (`claude -p`), which runs on the subscription of whoever is signed in on this computer.
async function write() {
  const out = opt("-o", "guion.json");
  const mode = opt("--mode", "rapida");
  const req = { topic: argv[0], style: opt("--style", "normal"), mode, level: opt("--level"), subject: opt("--subject") };
  if (!req.topic) usage();
  const model = MODELS[mode] || MODELS.rapida;
  let data, next;
  if (process.env.ANTHROPIC_API_KEY) {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    ({ lesson: data, next } = await writeLesson(new Anthropic(), { ...req, model }));
  } else {
    say(`writing with Claude Code (claude -p, ${model})…`);
    const raw = await run(
      "claude",
      ["-p", "--output-format", "json", "--json-schema", JSON.stringify(LESSON_SCHEMA), "--system-prompt", SYSTEM,
        "--tools", "", "--model", model, "--no-session-persistence", lessonRequest(req)],
      { timeoutMs: 10 * 60 * 1000 },
    );
    // `--output-format json` prints the session's events; the last one, type "result", carries
    // the object that matched the schema in `structured_output`.
    const events = [].concat(JSON.parse(raw));
    const res = events.findLast((e) => e?.type === "result");
    if (!res || res.is_error) throw new Error(`claude: ${res?.result || res?.subtype || "no result"}`);
    const reply = res.structured_output ?? JSON.parse(res.result);
    data = normalize(reply, { mode, style: req.style });
    next = nextTopics(reply.next);
  }
  await writeFile(out, JSON.stringify({ data, next, audio: [] }, null, 2));
  console.log(JSON.stringify({ out, title: data.title, scenes: data.scenes.length, check: Boolean(data.check) }));
}

async function voicesFor(lesson, choice, dir) {
  const lines = voiceLines(lesson.data);
  if (choice === "auto" && lesson.audio.length) return lesson.audio;
  if (choice === "none") return [];
  const wantsEleven = choice === "elevenlabs" || (choice === "auto" && process.env.ELEVENLABS_API_KEY);
  if (wantsEleven) {
    if (!process.env.ELEVENLABS_API_KEY) throw new Error("--voice elevenlabs needs ELEVENLABS_API_KEY");
    return elevenlabsClips(lines, dir, lesson.data.style, false, process.env.ELEVENLABS_API_KEY);
  }
  const name = await sayVoice(choice.startsWith("say:") ? choice.slice(4) : undefined);
  if (!name) {
    if (choice === "auto") { say("no voice available: rendering with subtitles only"); return []; }
    throw new Error(`voice not found: ${choice}`);
  }
  say(`voice: ${name} (macOS; licensed for personal, non-commercial use only: do not publish this video)`);
  return sayClips(lines, dir, name);
}

// The site's music bed for this tone, from its public storage.
async function siteMusic(tone) {
  const { url } = await (await fetch(`${SITE}/api/config`, { signal: AbortSignal.timeout(15000) })).json();
  return `${url}/storage/v1/object/public/voces/music/${tone}.mp3`;
}

async function render() {
  const out = opt("-o", "leccion.mp4");
  const voice = opt("--voice", "auto");
  const mode = opt("--mode", "completa");
  const style = opt("--style", "normal");
  const musicOpt = opt("--music");
  const fps = Number(opt("--fps", 30)), height = Number(opt("--height", 1920));
  const outro = !flag("--no-outro");
  const file = argv[0];
  if (!file) usage();
  const lesson = fromScript(JSON.parse(await readFile(file, "utf8")), { mode, style });
  lesson.data = { ...lesson.data, outro };
  const tone = ["pirata", "trailer", "nino"].includes(lesson.data.style) ? lesson.data.style : "normal";
  const music = musicOpt === "none" ? undefined : musicOpt || (await siteMusic(tone));

  const dir = await mkdtemp(join(tmpdir(), "madriguera-voz-"));
  try {
    lesson.audio = await voicesFor(lesson, voice, dir);
    let last = 0;
    const r = await renderLesson(lesson, out, {
      music, fps, scale: height / 960,
      onFrame: (f, n) => {
        const pct = Math.floor((f / n) * 10);
        if (pct !== last) { last = pct; process.stderr.write(`${pct * 10}% `); }
      },
    });
    process.stderr.write("\n");
    console.log(JSON.stringify({ out, title: lesson.data.title, length: r.length, voices: lesson.audio.length, seconds: r.seconds }));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

try {
  if (cmd === "write") await write();
  else if (cmd === "render") await render();
  else usage();
} catch (err) {
  say(`madriguera: ${err.message}`);
  process.exit(1);
}
