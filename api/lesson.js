// /l/:id — shareable page for one lesson, with link-preview tags for WhatsApp and X.
import { plan as timeline } from "../engine/timeline.js";
import { playerDoc, controlsHtml, controlsCss, controllerScript } from "./_lib/player-page.js";
import { TONES, badge } from "../engine/catalog.js";
import { supabase } from "./_lib/supabase.js";

const escape = (s = "") =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export default async function handler(req, res) {
  const id = String(req.query.id || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(404).send("No existe");

  // Read on the server: an unlisted lesson is hidden from the anon key, but its link still opens it.
  if (req.query.status === "1") {
    const [row] = await (await supabase(`lessons?id=eq.${id}&select=status`)).json();
    res.setHeader("Cache-Control", "no-store");
    return row ? res.status(200).json({ status: row.status }) : res.status(404).json({ error: "not found" });
  }
  // The lesson as data, for the video exporter: same access as the link, unlisted lessons included.
  if (req.query.json === "1") {
    const [row] = await (await supabase(`lessons?id=eq.${id}&select=status,style,data,audio`)).json();
    if (!row?.data || row.status !== "ready") return res.status(404).json({ error: "not a ready v2 lesson" });
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json(row);
  }
  const [lesson] = await (
    await supabase(`lessons?id=eq.${id}&select=topic,style,status,html,data,next,mode,audio,level,subject,listed`)
  ).json();
  if (!lesson) return res.status(404).send("No existe");

  const title = `${lesson.topic} · Madriguera`;
  const desc = "Una micro-lección animada con voz, a la medida de tu curso. Haz la tuya en Madriguera.";
  const tag = badge(lesson.level, lesson.subject);
  const pending = lesson.status !== "ready" && lesson.status !== "error";
  const mode = lesson.mode === "rapida" ? "rapida" : "completa";
  // All narration plays from this top-level page: iOS Safari and installed PWAs block audio started
  // inside a sandboxed iframe. The lesson's speechSynthesis is swapped for a bridge that posts each
  // line here; we play the ElevenLabs clip when there is one, else speak it with the browser voice.
  // v2 lessons are data drawn by player/player.js; v1 lessons are a full HTML page written by Claude.
  const v2 = lesson.status === "ready" && !!lesson.data;
  const ready = lesson.status === "ready" && (v2 || !!lesson.html);
  const embed = req.query.embed === "1"; // projector and home page: the lesson only, no voice
  const clips = ready && Array.isArray(lesson.audio) ? lesson.audio.map((c) => c && c.url).filter(Boolean) : [];
  const plan = v2 ? timeline(lesson.data, Array.isArray(lesson.audio) ? lesson.audio : [], { outro: lesson.data.outro !== false }) : null;
  const BRIDGE = `<script>(function(){var cur=null;function retime(d){var sp=document.querySelectorAll('.scene.on .sub span');var n=sp.length;if(!n||!(d>0))return;var st=d*0.9/n;for(var k=0;k<n;k++)sp[k].style.animationDelay=(k*st).toFixed(2)+'s';}var fake={speaking:false,pending:false,onvoiceschanged:null,getVoices:function(){return[]},cancel:function(){cur=null},speak:function(u){cur=u;var t=String(u.text||'');retime(t.split(/\\s+/).length*0.38);parent.postMessage({t:'say',text:t},'*')}};try{Object.defineProperty(window,'speechSynthesis',{value:fake,configurable:true})}catch(e){}addEventListener('message',function(e){var d=e.data;if(d==='start'){var b=document.getElementById('play');if(b)b.click();}else if(d&&d.t==='dur'){retime(d.d);}else if(d&&d.t==='end'&&cur){var u=cur;cur=null;if(u.onend)u.onend();}});})();</script>`;
  const lessonHtml = v2
    ? playerDoc(lesson.data, plan)
    : ready
    ? /<head[^>]*>/i.test(lesson.html)
      ? lesson.html.replace(/<head[^>]*>/i, (m) => m + BRIDGE)
      : BRIDGE + lesson.html
    : "";
  const unescape = (s) =>
    s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const firstLine = ready && !v2 ? unescape((lesson.html.match(/data-say="([^"]*)"/) || [])[1] || "").split("*").join("") : "";
  const body =
    lesson.status === "ready"
      ? `<div class="stagewrap"><iframe sandbox="allow-scripts" srcdoc="${escape(lessonHtml)}" title="${escape(lesson.topic)}"></iframe>${
          !embed && ready ? `<button id="voz" class="voz">${clips.length ? "▶ Ver con voz real 🎙️" : v2 ? "▶ Ver lección" : "▶ Ver con voz 🔊"}</button>` : ""
        }</div>${v2 && !embed ? controlsHtml(plan.total) : ""}`
      : lesson.status === "error"
        ? `<div class="wait"><div class="rabbit">🐇</div><p>Esta lección se perdió en la madriguera.</p><p><a href="/" style="color:#c4b5fd">🐇 Prueba con otro tema</a></p></div>`
        : `<div class="wait pending"><div class="rabbit">🐇</div>
<h1 class="topic">${escape(lesson.topic)}</h1>
<div class="track" role="progressbar" aria-label="Progreso de la lección"><div id="fill"></div></div>
<p id="stage" class="stage">Leyendo tu tema…</p>
<p id="fact" class="fact"></p>
<p class="share-hint">Mientras tanto, comparte el link: la lección aparecerá aquí sola.</p></div>`;

  const MUSIC_URL = `${process.env.SUPABASE_URL}/storage/v1/object/public/voces/music/${["pirata", "trailer", "nino"].includes(lesson.style) ? lesson.style : "normal"}.mp3`;
  const next = Array.isArray(lesson.next) ? lesson.next.slice(0, 3) : [];
  // Links back to the form keep this lesson's course and subject.
  const ctx = `${lesson.level ? `&l=${encodeURIComponent(lesson.level)}` : ""}${lesson.subject ? `&a=${encodeURIComponent(lesson.subject)}` : ""}`;
  const cur = TONES.some((t) => t.slug === lesson.style) ? lesson.style : "normal";
  const remix = TONES.filter((t) => t.slug !== cur)
    .map((t) => `<a href="/?go=1&t=${encodeURIComponent(lesson.topic)}&s=${t.slug}${ctx}">${escape(t.label)}</a>`)
    .join("");
  const hole = `<div class="hole">${
    next.length
      ? `<span>🕳️ Sigue aprendiendo:</span>${next
          .map((t) => `<a href="/?go=1&t=${encodeURIComponent(t)}${ctx}">${escape(t)}</a>`)
          .join("")}`
      : ""
  }<span>🔁 Otro tono:</span>${remix}</div>`;

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", lesson.status === "ready" ? "public, max-age=60" : "no-store");
  res.status(200).send(`<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/icons/icon-192.png">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<meta name="theme-color" content="#0b0b14">${lesson.listed === false ? '\n<meta name="robots" content="noindex">' : ""}
<title>${escape(title)}</title>
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(desc)}">
<meta property="og:type" content="website">
<meta property="og:image" content="https://madriguera-sh.vercel.app/icons/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<style>
  html,body{margin:0;height:100%;background:#0b0b14;color:#f5f3ff;font-family:system-ui,sans-serif}
  .stagewrap{position:relative;height:calc(100% - var(--bar,56px) - var(--hole,0px) - var(--ctl,0px))}
  body.embed{--bar:0px}
  iframe{border:0;width:100%;height:100%;display:block}
  .voz{position:absolute;inset:0;margin:auto;width:min(340px,80vw);height:72px;border:0;border-radius:999px;background:linear-gradient(90deg,#7c3aed,#22d3ee);color:#fff;font-size:1.25rem;font-weight:800;cursor:pointer;box-shadow:0 0 0 100vmax #0b0b14f0}
  body:has(.hole){--hole:64px}
  .hole{height:64px;display:flex;align-items:center;gap:8px;padding:0 16px;overflow-x:auto;white-space:nowrap;border-top:1px solid #2a2850}
  .hole span{color:#a5a3c4;font-weight:700}
  .hole a{background:#1d1b3a;border:1px solid #7c3aed;color:#f5f3ff;border-radius:999px;padding:8px 14px;text-decoration:none;font-size:.95rem}
  .hole a:hover{background:#7c3aed}
  .bar{height:56px;display:flex;align-items:center;justify-content:space-between;padding:0 16px;gap:12px}
  .bar .mode{font-size:.85rem;color:#a5a3c4;border:1px solid #2a2850;border-radius:999px;padding:4px 10px;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .bar a{color:#c4b5fd;text-decoration:none;font-weight:600}
  .bar button{background:#7c3aed;color:#fff;border:0;border-radius:999px;padding:10px 16px;font-weight:700;cursor:pointer}
  .wait{height:calc(100% - var(--bar,56px));display:grid;place-content:center;text-align:center;font-size:1.3rem}
  .rabbit{font-size:5rem;animation:dig 1s ease-in-out infinite alternate}
  .wait.pending{padding:0 20px;overflow-y:auto;align-content:center;gap:4px}
  .topic{font-size:clamp(1.6rem,6vw,2.6rem);margin:8px 0 16px;line-height:1.15;overflow-wrap:anywhere}
  .track{width:min(480px,86vw);height:12px;background:#1d1b3a;border:1px solid #2a2850;border-radius:999px;overflow:hidden;margin:0 auto}
  #fill{height:100%;width:0;background:linear-gradient(90deg,#7c3aed,#c4b5fd);border-radius:999px;transition:width .5s linear}
  .stage{font-size:1.1rem;margin:14px 0 6px;color:#c4b5fd;font-weight:600}
  .fact{font-size:1rem;color:#a5a3c4;max-width:34rem;margin:8px auto;min-height:3.2em;transition:opacity .4s}
  .share-hint{font-size:.95rem;color:#a5a3c4;margin:12px 0 0}
  @keyframes dig{to{transform:translateY(12px) rotate(-8deg)}}${v2 ? controlsCss : ""}
</style></head>
<body${embed ? ' class="embed"' : ""}>
${embed ? "" : `<div class="bar"><a href="/">🐇 Madriguera</a><span class="mode">${tag ? `${escape(tag)} · ` : ""}${mode === "rapida" ? "⚡ Rápida" : "🎨 Completa"}</span><button id="share">Compartir</button></div>`}
${body}
${embed ? "" : hole}
${embed ? "" : `<script>
document.getElementById("share").onclick = async () => {
  const data = { title: ${JSON.stringify(title)}, text: "Mira esta micro-lección 🐇", url: location.href };
  if (navigator.share) { try { await navigator.share(data); } catch (e) {} }
  else { await navigator.clipboard.writeText(location.href); document.getElementById("share").textContent = "¡Link copiado!"; }
};
</script>`}
${!embed && v2 ? controllerScript({ plan, music: MUSIC_URL }) : ""}
${!embed && ready && !v2 ? `<script>
(function () {
  const clips = ${JSON.stringify(clips).replace(/</g, "\\u003c")};
  const first = ${JSON.stringify(firstLine).replace(/</g, "\\u003c")};
  const frame = document.querySelector(".stagewrap iframe"), btn = document.getElementById("voz");
  const audio = new Audio(); audio.preload = "auto";
  const synth = window.speechSynthesis || null;
  let voice = null;
  const pickVoice = () => { if (!synth) return; const v = synth.getVoices(); voice = v.find((x) => /^es-ES/i.test(x.lang)) || v.find((x) => /^es/i.test(x.lang)) || null; };
  if (synth) { pickVoice(); synth.onvoiceschanged = pickVoice; }
  let idx = 0, primed = false, current = 0;
  function say(i, text) {
    const tok = ++current;
    const done = () => { if (tok === current) frame.contentWindow.postMessage({ t: "end" }, "*"); };
    if (clips[i]) {
      audio.onended = done; audio.onerror = done;
      audio.onloadedmetadata = () => { if (tok === current && isFinite(audio.duration)) frame.contentWindow.postMessage({ t: "dur", d: audio.duration }, "*"); };
      audio.src = clips[i]; audio.play().catch(() => setTimeout(done, 800));
    } else if (synth && text) {
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text); u.lang = "es-ES"; if (voice) u.voice = voice;
      u.onend = done; u.onerror = done;
      synth.speak(u);
    } else {
      setTimeout(done, Math.max(2500, (text || "").length * 60));
    }
  }
  // Background music per style, quiet under the voice. Web Audio gain because iOS ignores
  // <audio>.volume; it fades out when no new line arrives for a while (the lesson ended).
  const MUSIC = ${JSON.stringify(MUSIC_URL)};
  let actx = null, gain = null, idle = null, fallback = null;
  function startMusic() {
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) {}
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { fallback = new Audio(MUSIC); fallback.loop = true; fallback.volume = 0.12; fallback.play().catch(() => {}); return; }
    actx = new AC(); actx.resume();
    gain = actx.createGain(); gain.gain.value = 0.14; gain.connect(actx.destination);
    fetch(MUSIC).then((r) => r.arrayBuffer()).then((b) => new Promise((ok, ko) => actx.decodeAudioData(b, ok, ko))).then((data) => {
      const src = actx.createBufferSource(); src.buffer = data; src.loop = true; src.connect(gain); src.start();
    }).catch(() => {});
  }
  function keepMusic() {
    clearTimeout(idle);
    idle = setTimeout(() => {
      if (gain) { gain.gain.setValueAtTime(gain.gain.value, actx.currentTime); gain.gain.linearRampToValueAtTime(0, actx.currentTime + 3); }
      if (fallback) fallback.pause();
    }, 25000);
  }
  btn.onclick = () => {
    btn.remove(); primed = true;
    startMusic();
    say(0, first); // inside the tap: unlocks audio and speech on iOS
    keepMusic();
    frame.contentWindow.postMessage("start", "*");
  };
  addEventListener("message", (e) => {
    if (e.source !== frame.contentWindow || !e.data || e.data.t !== "say") return;
    keepMusic();
    if (primed && idx === 0) { idx = 1; return; }
    say(idx++, e.data.text || "");
  });
  addEventListener("pagehide", () => { if (synth) synth.cancel(); audio.pause(); if (actx) actx.close(); if (fallback) fallback.pause(); });
})();
</script>` : ""}
${pending ? `<script>
(function () {
  const ID = ${JSON.stringify(id)};
  const TOTAL = ${JSON.stringify(mode === "rapida" ? 25 : 70)} * 1000;
  const STAGES = ["Leyendo tu tema…", "Armando la explicación…", "Revisando los datos…", "Dibujando las escenas…", "Preparando la pregunta…", "Ensayando la voz…"];
  const FACTS = [
    "Los dientes de los conejos nunca dejan de crecer.",
    "Un conejo puede ver casi 360° a su alrededor.",
    "Una madriguera de conejos, llamada warren en inglés, puede tener decenas de entradas y túneles.",
    "Cuando un conejo muy feliz salta y gira en el aire, se llama binky.",
    "Los conejos no pueden vomitar.",
    "Los wombats hacen caca en forma de cubos.",
    "Los pulpos tienen tres corazones.",
    "La miel bien guardada prácticamente no se echa a perder."
  ];
  const fill = document.getElementById("fill"), stage = document.getElementById("stage"), fact = document.getElementById("fact");
  const t0 = Date.now();
  function pct() {
    const x = (Date.now() - t0) / TOTAL;
    // linear to 70% at 60% of the time, then slows asymptotically toward 95%
    if (x < 0.6) return (x / 0.6) * 70;
    return 70 + 25 * (1 - Math.exp(-(x - 0.6) * 2.5));
  }
  function tick() {
    const p = Math.min(pct(), 95);
    fill.style.width = p.toFixed(1) + "%";
    stage.textContent = STAGES[Math.min(STAGES.length - 1, Math.floor((p / 95) * STAGES.length))];
  }
  tick(); setInterval(tick, 500);
  let fi = Math.floor(Math.random() * FACTS.length);
  function showFact() { fact.style.opacity = 0; setTimeout(() => { fact.textContent = "🐇 ¿Sabías que? " + FACTS[fi++ % FACTS.length]; fact.style.opacity = 1; }, 300); }
  showFact(); setInterval(showFact, 5000);
  async function poll() {
    try {
      const r = await fetch("/api/lesson?status=1&id=" + encodeURIComponent(ID), { cache: "no-store" });
      const st = r.ok ? (await r.json()).status : null;
      if (st === "ready" || st === "error") { fill.style.width = "100%"; location.reload(); }
    } catch (e) {}
  }
  setInterval(poll, 3000);
  // Safety net: if the phone navigated away before the generate request left, ask again once.
  setTimeout(() => fetch("/api/generate", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: ID }) }).catch(() => {}), TOTAL * 4);
})();
</script>` : ""}
</body></html>`);
}
