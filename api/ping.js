import { supabase } from "./_lib/supabase.js";

// Daily cron: a tiny query so the Supabase Free project never counts as inactive and gets paused.
export default async function handler(req, res) {
  await supabase("lessons?select=id&limit=1");
  res.status(200).json({ ok: true });
}
