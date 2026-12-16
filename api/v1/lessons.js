// POST /api/v1/lessons — the owner API: make a lesson from a topic, or from a script written
// elsewhere, and wait until it is ready. Authorization: Bearer <OWNER_API_TOKEN>.
//   {topic, level, subject, mode, style, listed}  Claude writes the lesson, as on the site.
//   {script, mode, style, listed}                 the lesson is drawn from your script; only voices are made.
// Lessons stay off the public wall unless listed is true; anyone with the link can open them.
import { randomUUID } from "node:crypto";
import { supabase } from "../_lib/supabase.js";
import { ESTIMATE_USD } from "../_lib/cost.js";
import { OWNER, checkOwnerQuota } from "../_lib/quota.js";
import { ownerAuthorized, hostedScript } from "../_lib/owner.js";
import { TONES, pickLevel, pickSubject } from "../../engine/catalog.js";
import { generate } from "../generate.js";

const STYLES = new Set(TONES.map((t) => t.slug));
const MODES = new Set(["rapida", "completa"]);

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  if (!ownerAuthorized(req.headers.authorization)) return res.status(401).json({ error: "unauthorized" });

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const style = STYLES.has(body.style) ? body.style : "normal";
  const mode = MODES.has(body.mode) ? body.mode : "completa";
  const row = {
    id: randomUUID(),
    style,
    mode,
    level: pickLevel(body.level),
    subject: pickSubject(body.subject),
    listed: body.listed === true,
  };

  if (body.script !== undefined) {
    let lesson;
    try {
      lesson = hostedScript(body.script, { mode, style });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
    Object.assign(row, { topic: lesson.data.title.slice(0, 140), data: lesson.data, next: lesson.next });
  } else {
    const topic = String(body.topic || "").trim();
    if (topic.length < 2 || topic.length > 140) return res.status(400).json({ error: "topic must be 2 to 140 characters" });
    row.topic = topic;
  }

  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const rows = await (await supabase(`generation_log?select=ip_hash,mode,cost_usd&ip_hash=eq.${OWNER}&created_at=gte.${since}`)).json();
  if (checkOwnerQuota(rows, mode)) return res.status(429).json({ error: "owner daily budget reached", reason: "owner_budget" });

  await supabase("lessons", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(row) });
  await supabase("generation_log", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ lesson_id: row.id, ip_hash: OWNER, mode, cost_usd: ESTIMATE_USD[mode] }),
  });

  const { status } = await generate(row.id);
  const url = `https://${req.headers["x-forwarded-host"] || req.headers.host}/l/${row.id}`;
  return res.status(status === "ready" ? 201 : 502).json({ id: row.id, url, status, listed: row.listed });
}
