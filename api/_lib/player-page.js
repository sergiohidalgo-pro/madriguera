// Pieces of the /l/:id page for v2 lessons (data + player). The lesson runs in a sandboxed iframe
// built from player/player.js; this page plays the voice clips, because iOS Safari and installed
// PWAs block audio started inside a sandboxed iframe, and tells the player what time it is.
const json = (v) => JSON.stringify(v).replace(/</g, "\\u003c");
const VERSION = process.env.VERCEL_DEPLOYMENT_ID || "dev";

// The srcdoc document. Relative URLs resolve against this page, so the player's own files load
// as plain script and stylesheet even from the iframe's opaque origin.
export const playerDoc = (data, plan) => `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/player/player.css?v=${VERSION}"></head><body>
<script id="lesson" type="application/json">${json({ data, plan })}</script>
<script src="/player/player.js?v=${VERSION}"></script></body></html>`;

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export const controlsHtml = (total) => `<div class="ctl" hidden>
<button id="pp" type="button">Pausar</button>
<input id="seek" type="range" min="0" max="${total}" step="0.1" value="0" aria-label="Posición en la lección" aria-valuetext="0:00 de ${clock(total)}">
<span id="clock" aria-hidden="true">0:00 / ${clock(total)}</span></div>`;

export const controlsCss = `
  body:has(.ctl:not([hidden])){--ctl:52px}
  .ctl[hidden]{display:none}
  .ctl{height:52px;display:flex;align-items:center;gap:12px;padding:0 16px;border-top:1px solid #2a2850}
  .ctl button{min-width:7.5em;background:#1d1b3a;border:1px solid #7c3aed;color:#f5f3ff;border-radius:999px;padding:8px 14px;font-weight:700;cursor:pointer}
  .ctl button:focus-visible,.ctl input:focus-visible{outline:2px solid #c4b5fd;outline-offset:3px}
  .ctl input{flex:1;accent-color:#a78bfa;min-width:0;height:32px}
  .ctl span{font-variant-numeric:tabular-nums;color:#a5a3c4;font-size:.9rem}`;

// Voice as the clock: while a clip plays, lesson time = its start + clip.currentTime. Between
// clips (the breath after each line) and in the silent outro, wall time moves it forward.
export const controllerScript = ({ plan, music }) => `<script>
(function () {
  const P = ${json(plan)}, MUSIC = ${json(music)};
  const frame = document.querySelector(".stagewrap iframe"), btn = document.getElementById("voz");
  const ctl = document.querySelector(".ctl"), pp = document.getElementById("pp"), seek = document.getElementById("seek"), clockEl = document.getElementById("clock");
  const audio = new Audio(); audio.preload = "auto";
  let playing = false, ended = false, base = 0, ref = 0, clip = -1, started = -1, waiting = false, waitTimer = 0, lastSync = 0, scrub = false;
  const fmt = (s) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
  const itemAt = (t) => { let i = 0; while (i < P.items.length - 1 && t >= P.items[i + 1].start) i++; return i; };
  const now = () => (playing && !waiting ? base + (performance.now() - ref) / 1000 : base);
  const setBase = (t) => { base = t; ref = performance.now(); };
  const post = (m) => frame.contentWindow.postMessage(m, "*");
  const sync = () => { lastSync = performance.now(); post({ t: "sync", time: now(), playing: playing && !waiting }); };

  // Hold the clock while a clip loads, so the picture never runs ahead of the voice.
  function playClip(i, offset) {
    setBase(P.items[i].start + offset);
    clip = i; started = i; waiting = true; clearTimeout(waitTimer);
    // No sound after 3 s (network, blocked autoplay): the lesson goes on silently.
    waitTimer = setTimeout(() => { if (waiting) { waiting = false; clip = -1; setBase(base); sync(); } }, 3000);
    audio.src = P.items[i].clip;
    if (offset > 0.05) audio.addEventListener("loadedmetadata", () => { try { audio.currentTime = offset; } catch (e) {} }, { once: true });
    audio.play().catch(() => { waiting = false; clip = -1; });
    sync();
  }
  audio.addEventListener("playing", () => { if (!waiting) return; waiting = false; clearTimeout(waitTimer); setBase(P.items[clip].start + audio.currentTime); sync(); });
  audio.addEventListener("ended", () => { if (clip < 0) return; setBase(P.items[clip].start + audio.currentTime); clip = -1; });
  audio.addEventListener("error", () => { waiting = false; clip = -1; });

  function tick() {
    if (!playing) return;
    if (clip >= 0 && !waiting && !audio.paused) setBase(P.items[clip].start + audio.currentTime);
    const t = now();
    if (t >= P.total) return finish();
    const i = itemAt(t), it = P.items[i];
    if (it.clip && started !== i && t - it.start < it.speak - 0.1) playClip(i, t - it.start);
    if (performance.now() - lastSync > 250) sync();
    show(t);
    requestAnimationFrame(tick);
  }
  function show(t) {
    if (!scrub) seek.value = t.toFixed(1);
    const label = fmt(t) + " de " + fmt(P.total);
    seek.setAttribute("aria-valuetext", label);
    clockEl.textContent = fmt(t) + " / " + fmt(P.total);
  }
  function setPlaying(on) {
    if (on && ended) { ended = false; setBase(0); started = -1; clip = -1; }
    setBase(now());
    playing = on;
    pp.textContent = on ? "Pausar" : ended ? "Ver de nuevo" : "Reproducir";
    if (on) {
      if (clip >= 0 && audio.src) { waiting = true; audio.play().catch(() => { waiting = false; clip = -1; }); }
      music(true);
      requestAnimationFrame(tick);
    } else { audio.pause(); waiting = false; music(false); }
    sync();
  }
  function finish() {
    playing = false; ended = true; clip = -1; setBase(P.total); audio.pause();
    pp.textContent = "Ver de nuevo"; show(P.total); sync(); music(false, true);
  }
  function jump(t) {
    ended = false; audio.pause(); clip = -1; started = -1; waiting = false;
    setBase(Math.max(0, Math.min(t, P.total)));
    if (!playing) pp.textContent = "Reproducir";
    show(base); sync();
    if (playing) requestAnimationFrame(tick);
  }

  // Background music per style, quiet under the voice. Web Audio gain because iOS ignores
  // <audio>.volume; it pauses with the lesson and fades out at the end.
  let actx = null, gain = null, fallback = null;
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
  function music(on, fade) {
    if (actx) {
      if (fade) { gain.gain.setValueAtTime(gain.gain.value, actx.currentTime); gain.gain.linearRampToValueAtTime(0, actx.currentTime + 2.5); return; }
      if (on) { gain.gain.cancelScheduledValues(actx.currentTime); gain.gain.setValueAtTime(0.14, actx.currentTime); actx.resume(); } else actx.suspend();
    }
    if (fallback) { if (on) fallback.play().catch(() => {}); else fallback.pause(); }
  }

  btn.onclick = () => {
    btn.remove(); ctl.hidden = false;
    startMusic();
    playing = true; setBase(0);
    if (P.items[0].clip) playClip(0, 0); // inside the tap: unlocks audio on iOS
    pp.textContent = "Pausar";
    sync();
    requestAnimationFrame(tick);
  };
  pp.onclick = () => setPlaying(!playing);
  seek.addEventListener("pointerdown", () => { scrub = true; });
  seek.addEventListener("input", () => jump(Number(seek.value)));
  seek.addEventListener("change", () => { scrub = false; });
  addEventListener("message", (e) => {
    if (e.source === frame.contentWindow && e.data && e.data.t === "tap" && !btn.isConnected) setPlaying(!playing);
  });
  addEventListener("pagehide", () => { audio.pause(); if (actx) actx.close(); if (fallback) fallback.pause(); });
})();
</script>`;
