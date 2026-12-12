// Narration made on this computer, for the open engine (bin/madriguera.js). Each clip is a local
// mp3 file whose length is measured with ffprobe: local encoders are not constant-bitrate, so the
// size-based estimate in timeline.js does not apply.
//
// macOS `say` voices are licensed for personal, non-commercial use only (macOS Software License
// Agreement, "Voices"): use them to preview a lesson, not for a video you publish.
import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { elevenlabsClip, pool } from "./voices.js";

export function run(cmd, args, { timeoutMs = 60000 } = {}) {
  return new Promise((ok, ko) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    const timer = setTimeout(() => p.kill("SIGKILL"), timeoutMs);
    p.on("error", (e) => { clearTimeout(timer); ko(e); });
    p.on("close", (code) => {
      clearTimeout(timer);
      code === 0 ? ok(out) : ko(new Error(`${cmd} exited ${code}: ${err.trim().slice(0, 300)}`));
    });
  });
}

export async function probeSeconds(file) {
  const out = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  const s = Number(out.trim());
  if (!(s > 0)) throw new Error(`no duration for ${file}`);
  return Math.round(s * 1000) / 1000;
}

// `say -v '?'` lists one voice per line: "Francisca (Enhanced) es_CL    # ¡Hola! Me llamo Francisca."
export function parseSayVoices(listing) {
  return String(listing)
    .split("\n")
    .map((line) => line.match(/^(.+?)\s+([a-z]{2,3}_[A-Za-z0-9]+)\s+#/))
    .filter(Boolean)
    .map((m) => ({ name: m[1].trim(), locale: m[2] }));
}

// Chilean Spanish first, then Latin American, then any Spanish voice. A voice asked for by name
// wins when it exists.
export function pickSayVoice(list, wanted) {
  if (wanted) return list.find((v) => v.name === wanted)?.name || null;
  const spanish = list.filter((v) => v.locale.startsWith("es_"));
  const rank = (v) => (v.locale === "es_CL" ? 0 : v.locale === "es_ES" ? 2 : 1);
  return spanish.sort((a, b) => rank(a) - rank(b))[0]?.name || null;
}

export async function sayVoice(wanted) {
  const listing = await run("say", ["-v", "?"]).catch(() => "");
  return pickSayVoice(parseSayVoices(listing), wanted);
}

const toMp3 = (src, dst) => run("ffmpeg", ["-y", "-loglevel", "error", "-i", src, "-c:a", "libmp3lame", "-b:a", "64k", dst]);

// macOS: one `say` recording per line, converted to mp3.
export async function sayClips(lines, dir, voice) {
  const out = [];
  for (const [i, text] of lines.entries()) {
    const aiff = join(dir, `voz-${i}.aiff`), mp3 = join(dir, `voz-${i}.mp3`);
    await run("say", ["-v", voice, "-o", aiff, "--", text]);
    await toMp3(aiff, mp3);
    out.push({ text, url: mp3, dur: await probeSeconds(mp3) });
  }
  return out;
}

// Your own ElevenLabs key: the same voices as the site, saved as files instead of uploaded.
export async function elevenlabsClips(lines, dir, style, fast, key) {
  return pool(lines, 2, async (text, i) => {
    const mp3 = join(dir, `voz-${i}.mp3`);
    await writeFile(mp3, await elevenlabsClip(text, style, fast, key));
    return { text, url: mp3, dur: await probeSeconds(mp3) };
  });
}
