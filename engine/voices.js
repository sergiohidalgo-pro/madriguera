// One ElevenLabs clip per narration line, stored in Supabase Storage (bucket "voces"). Each clip
// carries its length, which the player's timeline is built from.
import { mp3Seconds } from "./timeline.js";

// George (documentary), Clyde (gravelly pirate), Brian (deep trailer narrator), Gigi (kid).
const VOICES = { normal: "JBFqnCBsd6RMkjVDRZzb", pirata: "2EiwWnXFnvU5JabPnv8n", trailer: "nPczCjzI2devNBz1zQrb", nino: "jBpfuIE2acCO8z3wKNLl" };

export const ttsModelFor = (fast) => (fast ? "eleven_flash_v2_5" : "eleven_multilingual_v2");

export async function voices(id, lines, style, fast) {
  // Fast mode: lighter model and a 32 kbps mp3 so phones on weak networks download little.
  const fmt = fast ? "mp3_22050_32" : "mp3_44100_64";
  const kbps = fast ? 32 : 64;
  const ttsModel = ttsModelFor(fast);
  if (!lines.length) return null;
  // ElevenLabs allows 3 concurrent requests on this plan: 2 workers, retry on 429.
  const say = async (text) => {
    for (let attempt = 0; attempt < 12; attempt++) {
      const r = await fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${VOICES[style] || VOICES.normal}?output_format=${fmt}`,
        {
          method: "POST",
          headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY, "Content-Type": "application/json" },
          body: JSON.stringify({ text, model_id: ttsModel }),
        },
      );
      if (r.status !== 429) return r;
      await new Promise((ok) => setTimeout(ok, Math.min(3000, 600 * (attempt + 1)) + Math.random() * 400));
    }
    throw new Error("elevenlabs busy");
  };
  const pool = async (items, n, fn) => {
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
  };
  try {
    return await pool(lines, 2, async (text, i) => {
      const tts = await say(text);
      if (!tts.ok) throw new Error(`elevenlabs ${tts.status}`);
      const body = Buffer.from(await tts.arrayBuffer());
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
