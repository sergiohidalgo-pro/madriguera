// The lesson's timeline comes from its voice clips: each scene lasts as long as its clip plus a
// short breath. The player renders any instant t from this plan, so playback, pause, seek and
// (later) frame-by-frame export all show the same picture at the same t.

const GAP = 0.5; // seconds of silence after each line
const FINAL_MIN = 7; // the three facts pop in one after another and need time to be read
const OUTRO = 5;

// Clips are constant-bitrate mp3 (32 kbps fast, 64 kbps full), so bytes give the length.
// Measured against ffprobe: about 0.12 s long, which only lengthens the pause after the line.
export const mp3Seconds = (bytes, kbps) => Math.round(((bytes * 8) / (kbps * 1000)) * 1000) / 1000;

// Without a clip (voice failed), a line lasts what a narrator needs: about 0.38 s per word.
export const spokenSeconds = (say) => Math.max(2.5, String(say).split(/\s+/).filter(Boolean).length * 0.38 + 0.6);

export function plan(lesson, clips = [], { outro = true } = {}) {
  const lines = [...lesson.scenes.map((s) => s.say), lesson.final.say];
  const items = [];
  let t = 0;
  lines.forEach((say, i) => {
    const voice = Number(clips[i]?.dur) > 0 ? Number(clips[i].dur) : 0;
    const speak = voice || spokenSeconds(say);
    const last = i === lines.length - 1;
    const dur = Math.round((last ? Math.max(FINAL_MIN, speak + GAP) : speak + GAP) * 1000) / 1000;
    items.push({ kind: last ? "final" : "scene", start: Math.round(t * 1000) / 1000, dur, speak, clip: voice ? clips[i].url : null });
    t += dur;
  });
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
