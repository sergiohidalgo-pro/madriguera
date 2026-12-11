import { createHash, randomUUID } from "node:crypto";
import { supabase } from "./_lib/supabase.js";
import { ESTIMATE_USD } from "./_lib/cost.js";
import { checkQuota } from "./_lib/quota.js";
import { TONES, pickLevel, pickSubject } from "../engine/catalog.js";

const STYLES = new Set(TONES.map((t) => t.slug));
const MODES = new Set(["rapida", "completa"]);

const MESSAGES = {
  budget: "Madriguera llegó a su presupuesto de hoy. Vuelve mañana: las lecciones de la biblioteca siguen abiertas.",
  ip: "Ya creaste las lecciones de hoy en este modo. Prueba el otro modo o vuelve mañana.",
};

// POST {topic, style, mode, level, subject}: the only way to queue a lesson. It checks the per-IP quota and the
// daily budget before anything is spent, then creates the lesson with the service role.
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const topic = String(req.body?.topic || "").trim();
  const style = STYLES.has(req.body?.style) ? req.body.style : "normal";
  const mode = MODES.has(req.body?.mode) ? req.body.mode : "rapida";
  const level = pickLevel(req.body?.level);
  const subject = pickSubject(req.body?.subject);
  if (topic.length < 2 || topic.length > 140) return res.status(400).json({ error: "El tema debe tener entre 2 y 140 caracteres." });

  // The raw IP is never stored: only a salted hash, kept in a table nobody can read from the client.
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  const ipHash = createHash("sha256").update(`${process.env.IP_SALT || ""}:${ip}`).digest("hex");

  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const rows = await (
    await supabase(`generation_log?select=ip_hash,mode,cost_usd&created_at=gte.${since}&limit=5000`)
  ).json();
  const blocked = checkQuota(rows, ipHash, mode);
  if (blocked) return res.status(429).json({ error: MESSAGES[blocked], reason: blocked });

  const id = randomUUID();
  await supabase("lessons", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ id, topic, style, mode, level, subject }),
  });
  await supabase("generation_log", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ lesson_id: id, ip_hash: ipHash, mode, cost_usd: ESTIMATE_USD[mode] }),
  });
  return res.status(201).json({ id });
}
