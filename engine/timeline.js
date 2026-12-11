import { lessonLines } from "./validate.js";

// The lesson's timeline comes from its voice clips: each scene lasts as long as its clip plus a
// short breath. The player renders any instant t from this plan, so playback, pause, seek and
// (later) frame-by-frame export all show the same picture at the same t.

const GAP = 0.5; // seconds of silence after each line
const FINAL_MIN = 7; // the three facts pop in one after another and need time to be read
const OUTRO = 5;
const THINK = 3; // seconds to answer the check question before the answer is revealed

// Clips are constant-bitrate mp3 (32 kbps fast, 64 kbps full), so bytes give the length.
// Measured against ffprobe: about 0.12 s long, which only lengthens the pause after the line.
export const mp3Seconds = (bytes, kbps) => Math.round(((bytes * 8) / (kbps * 1000)) * 1000) / 1000;

// Without a clip (voice failed), a line lasts what a narrator needs: about 0.38 s per word.
export const spokenSeconds = (say) => Math.max(2.5, String(say).split(/\s+/).filter(Boolean).length * 0.38 + 0.6);

export function plan(lesson, clips = [], { outro = true } = {}) {
  // Clips are stored in lessonLines order; the lesson plays scenes, check, answer, then final.
  const lines = lessonLines(lesson).map((l, i) => ({ ...l, clip: clips[i] }));
  const order = ["scene", "check", "answer", "final"];
  const items = [];
  let t = 0;
  order.forEach((kind) =>
    lines.filter((l) => l.kind === kind).forEach((l) => {
      const voice = Number(l.clip?.dur) > 0 ? Number(l.clip.dur) : 0;
      const speak = voice || spokenSeconds(l.say);
      const dur = kind === "final" ? Math.max(FINAL_MIN, speak + GAP) : kind === "check" ? speak + THINK : speak + GAP;
      items.push({ kind, start: Math.round(t * 1000) / 1000, dur: Math.round(dur * 1000) / 1000, speak, clip: voice ? l.clip.url : null });
      t += Math.round(dur * 1000) / 1000;
    }),
  );
  if (outro) {
    items.push({ kind: "outro", start: Math.round(t * 1000) / 1000, dur: OUTRO, speak: 0, clip: null });
    t += OUTRO;
  }
  return { items, total: Math.round(t * 1000) / 1000 };
}

// Index of the item playing at time t (clamped to the timeline).
export function itemAt(p, t) {
  let i = 0;
  while (i < p.items.length - 1 && t >= p.items[i + 1].start) i++;
  return i;
}
