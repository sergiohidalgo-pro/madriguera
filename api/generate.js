import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();
const MODEL = process.env.LESSON_MODEL || "claude-opus-5-5";

const STYLES = {
  normal: "un documental entusiasta, curioso y divertido",
  pirata: "un capitán pirata que narra con jerga de mar (¡arrr!)",
  trailer: "un trailer épico de Hollywood, con voz grave y frases dramáticas",
  nino: "una explicación para un niño de 5 años, tierna y muy simple",
};

const SYSTEM = `Eres el motor de Madriguera: conviertes cualquier tema, por absurdo que sea, en una micro-lección animada de unos 45 segundos.

Devuelve SOLO un documento HTML completo y autocontenido, empezando por <!DOCTYPE html>. Sin texto antes ni después, sin bloques de código.

Requisitos:
- Todo en español neutro. Sin recursos externos: nada de fuentes, imágenes ni scripts remotos. Usa CSS, SVG inline, emojis y JavaScript propio.
- 5 escenas que avanzan solas (unos 9 segundos cada una), con animaciones CSS o SVG llamativas, colores vivos sobre fondo oscuro y un subtítulo grande por escena.
- Pantalla de inicio con el título y un botón grande "▶ Ver lección". Al tocarlo arrancan las escenas y la narración con speechSynthesis (lang "es-ES"; si existe una voz en español, úsala). Cada escena lee su subtítulo.
- Al terminar, una escena final con 3 datos curiosos en viñetas y el texto "Hecho en Madriguera".
- Debe verse bien en un celular vertical y en un proyector (usa unidades vw/vh y clamp).
- Trata el tema absurdo con humor, pero si hay datos reales, que sean correctos. Si el tema es ofensivo o peligroso, haz una lección sobre por qué la curiosidad es mejor que la maldad.`;

async function supabase(path, init = {}) {
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
  if (!res.ok) throw new Error(`supabase ${res.status}: ${await res.text()}`);
  return res;
}

function extractHtml(text) {
  const start = text.search(/<!DOCTYPE html|<html/i);
  const end = text.lastIndexOf("</html>");
  if (start === -1 || end === -1) return null;
  return text.slice(start, end + "</html>".length);
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const id = req.body?.id;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: "bad id" });

  const rows = await (await supabase(`lessons?id=eq.${id}&select=id,topic,style,status`)).json();
  const lesson = rows[0];
  if (!lesson) return res.status(404).json({ error: "not found" });
  if (lesson.status !== "pending") return res.status(200).json({ status: lesson.status });

  try {
    const message = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `Tema: ${lesson.topic}\nEstilo de narración: ${STYLES[lesson.style] || STYLES.normal}`,
        },
      ],
    });

    if (message.stop_reason === "refusal") throw new Error("refusal");
    const text = message.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    const html = extractHtml(text);
    if (!html) throw new Error(`no html (stop_reason ${message.stop_reason})`);

    await supabase(`lessons?id=eq.${id}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ html, status: "ready" }),
    });
    return res.status(200).json({ status: "ready" });
  } catch (err) {
    console.error("generate failed", id, err?.message);
    await supabase(`lessons?id=eq.${id}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ status: "error" }),
    }).catch(() => {});
    return res.status(500).json({ status: "error" });
  }
}
