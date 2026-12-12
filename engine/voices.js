// One ElevenLabs clip per narration line, stored in Supabase Storage (bucket "voces"). Each clip
// carries its length, which the player's timeline is built from.
import { mp3Seconds } from "./timeline.js";

// George (documentary), Clyde (gravelly pirate), Brian (deep trailer narrator), Gigi (kid).
const VOICES = { normal: "JBFqnCBsd6RMkjVDRZzb", pirata: "2EiwWnXFnvU5JabPnv8n", trailer: "nPczCjzI2devNBz1zQrb", nino: "jBpfuIE2acCO8z3wKNLl" };

export const ttsModelFor = (fast) => (fast ? "eleven_flash_v2_5" : "eleven_multilingual_v2");

// Fast mode: lighter model and a 32 kbps mp3 so phones on weak networks download little.
export const ttsFormat = (fast) => (fast ? { fmt: "mp3_22050_32", kbps: 32 } : { fmt: "mp3_44100_64", kbps: 64 });

// One narration line as mp3 bytes. ElevenLabs allows 3 concurrent requests on this plan; callers
// run 2 at a time and this retries on 429.
export async function elevenlabsClip(text, style, fast, key = process.env.ELEVENLABS_API_KEY) {
  const { fmt } = ttsFormat(fast);
  for (let attempt = 0; attempt < 12; attempt++) {
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICES[style] || VOICES.normal}?output_format=${fmt}`, {
      method: "POST",
      headers: { "xi-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({ text, model_id: ttsModelFor(fast) }),
    });
    if (r.status === 429) {
      await new Promise((ok) => setTimeout(ok, Math.min(3000, 600 * (attempt + 1)) + Math.random() * 400));
      continue;
    }
    if (!r.ok) throw new Error(`elevenlabs ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  }
  throw new Error("elevenlabs busy");
}

// Runs fn over items with n workers, keeping the order of the results.
export async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}

export async function voices(id, lines, style, fast) {
  const { kbps } = ttsFormat(fast);
  if (!lines.length) return null;
  try {
    return await pool(lines, 2, async (text, i) => {
      const body = await elevenlabsClip(text, style, fast);
      const path = `voces/${id}/${i}.mp3`;
      const up = await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/${path}`, {
        method: "POST",
        headers: {
          apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
          "Content-Type": "audio/mpeg",
          "x-upsert": "true",
        },
        body,
      });
      if (!up.ok) throw new Error(`storage ${up.status}`);
      return { text, url: `${process.env.SUPABASE_URL}/storage/v1/object/public/${path}`, dur: mp3Seconds(body.length, kbps) };
    });
  } catch (err) {
    console.error("voices failed", id, err?.message);
    return null;
  }
}
