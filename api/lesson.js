// /l/:id — shareable page for one lesson, with link-preview tags for WhatsApp and X.
const escape = (s = "") =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export default async function handler(req, res) {
  const id = String(req.query.id || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(404).send("No existe");

  const r = await fetch(
    `${process.env.SUPABASE_URL}/rest/v1/lessons?id=eq.${id}&select=topic,style,status,html,next`,
    { headers: { apikey: process.env.SUPABASE_ANON_KEY, Authorization: `Bearer ${process.env.SUPABASE_ANON_KEY}` } },
  );
  const lesson = (await r.json())[0];
  if (!lesson) return res.status(404).send("No existe");

  const title = `${lesson.topic} · Madriguera`;
  const desc = "Un tema absurdo convertido en micro-lección animada en segundos. Haz la tuya.";
  const body =
    lesson.status === "ready"
      ? `<iframe sandbox="allow-scripts" srcdoc="${escape(lesson.html)}" title="${escape(lesson.topic)}"></iframe>`
      : `<div class="wait"><div class="rabbit">🐇</div><p>${lesson.status === "error" ? "Esta lección se perdió en la madriguera." : "Cavando la lección…"}</p></div>`;

  const next = Array.isArray(lesson.next) ? lesson.next.slice(0, 3) : [];
  const hole = next.length
    ? `<div class="hole"><span>🕳️ Sigue cavando:</span>${next
        .map((t) => `<a href="/?go=1&t=${encodeURIComponent(t)}">${escape(t)}</a>`)
        .join("")}</div>`
    : "";

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", lesson.status === "ready" ? "public, max-age=60" : "no-store");
  res.status(200).send(`<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(desc)}">
<meta property="og:type" content="website">
<meta name="twitter:card" content="summary">
${lesson.status === "ready" ? "" : '<meta http-equiv="refresh" content="5">'}
<style>
  html,body{margin:0;height:100%;background:#0b0b14;color:#f5f3ff;font-family:system-ui,sans-serif}
  iframe{border:0;width:100%;height:calc(100% - 56px - var(--hole,0px));display:block}
  body:has(.hole){--hole:64px}
  .hole{height:64px;display:flex;align-items:center;gap:8px;padding:0 16px;overflow-x:auto;white-space:nowrap;border-top:1px solid #2a2850}
  .hole span{color:#a5a3c4;font-weight:700}
  .hole a{background:#1d1b3a;border:1px solid #7c3aed;color:#f5f3ff;border-radius:999px;padding:8px 14px;text-decoration:none;font-size:.95rem}
  .hole a:hover{background:#7c3aed}
  .bar{height:56px;display:flex;align-items:center;justify-content:space-between;padding:0 16px;gap:12px}
  .bar a{color:#c4b5fd;text-decoration:none;font-weight:600}
  .bar button{background:#7c3aed;color:#fff;border:0;border-radius:999px;padding:10px 16px;font-weight:700;cursor:pointer}
  .wait{height:calc(100% - 56px);display:grid;place-content:center;text-align:center;font-size:1.3rem}
  .rabbit{font-size:5rem;animation:dig 1s ease-in-out infinite alternate}
  @keyframes dig{to{transform:translateY(12px) rotate(-8deg)}}
</style></head>
<body>
<div class="bar"><a href="/">🐇 Madriguera</a><button id="share">Compartir</button></div>
${body}
${hole}
<script>
document.getElementById("share").onclick = async () => {
  const data = { title: ${JSON.stringify(title)}, text: "Mira esta lección absurda 🐇", url: location.href };
  if (navigator.share) { try { await navigator.share(data); } catch (e) {} }
  else { await navigator.clipboard.writeText(location.href); document.getElementById("share").textContent = "¡Link copiado!"; }
};
</script>
</body></html>`);
}
