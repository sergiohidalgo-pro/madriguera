import Anthropic from "@anthropic-ai/sdk";
import { supabase } from "./_lib/supabase.js";
import { claudeCost, voiceCost } from "./_lib/cost.js";

const client = new Anthropic();
const MODEL = process.env.LESSON_MODEL || "claude-opus-5-5";

const STYLES = {
  normal: "un documental entusiasta, curioso y divertido",
  pirata: "un capitán pirata que narra con jerga de mar (¡arrr!)",
  trailer: "un trailer épico de Hollywood, con voz grave y frases dramáticas",
  nino: "una explicación para un niño de 5 años, tierna y muy simple",
};

const SYSTEM = `Eres el motor de Madriguera: conviertes cualquier tema, por absurdo que sea, en una micro-lección animada de unos 45 segundos que se ve como un corto de animación, no como diapositivas.

Devuelve SOLO un documento HTML completo y autocontenido, empezando por <!DOCTYPE html>. Sin texto antes ni después, sin bloques de código. Máximo 15.000 caracteres en total (el CSS base y el script de abajo ya suman unos 5.000): cada SVG de escena entre 1.000 y 1.600 caracteres, reutiliza las clases dadas en vez de escribir keyframes nuevos y no repitas estilos inline largos.

CONTENIDO
- Español neutro. Humor con el tema absurdo, pero los datos reales deben ser correctos: usa solo nombres, fechas, lugares y cifras que conozcas con certeza, sin mezclar historias distintas; si dudas de un dato, quítalo y pon un chiste en su lugar. Si el tema es ofensivo o peligroso, haz la lección sobre por qué la curiosidad es mejor que la maldad.
- 5 escenas que cuentan una historia (gancho, explicación, dato real, giro absurdo, remate) y una escena final.
- La narración de cada escena va en su atributo data-say: 1 o 2 frases, máximo 18 palabras. Marca 1 o 2 palabras clave entre asteriscos (*así*): se resaltan en pantalla y no se leen. Sin comillas dobles dentro de data-say.
- Escena final: data-say corto (por ejemplo "Tres datos curiosos para presumir mañana. Hecho en *Madriguera*.") y 3 datos curiosos reales de máximo 90 caracteres cada uno.

ESTRUCTURA OBLIGATORIA (respeta ids y clases)
<body style="--hot:COLOR_DE_ACENTO">
<div id="intro"><div class="bg">decorado animado</div> ilustración SVG grande y animada del tema, <h1>título</h1>, <p>gancho de una línea</p>, <button id="play">▶ Ver lección</button></div>
5 veces: <section class="scene" data-say="Frase con una *palabra* clave."><div class="bg">decorado</div><div class="art"><svg viewBox="0 0 400 400">ilustración</svg></div><p class="sub"></p></section>
<section class="scene final" data-say="..."><div class="bg">decorado</div><div class="art"><ul class="facts"><li>dato</li><li>dato</li><li>dato</li></ul></div><p class="sub"></p></section>
<div id="bar"></div>
El texto de .sub lo escribe el script: deja <p class="sub"></p> vacío. No agregues otros botones ni otros scripts.

CSS BASE: cópialo tal cual al inicio de tu <style> y después agrega el tuyo (fondos, colores, personajes):
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:100%;height:100%;overflow:hidden;background:#0b0b14;color:#fff;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.scene{position:fixed;inset:0;display:none;grid-template-rows:minmax(0,1fr) auto;padding:2vmin 4vmin 5vmin;overflow:hidden}
.scene.on{display:grid;animation:enter .7s cubic-bezier(.2,.9,.3,1.2) both}
.bg{position:absolute;inset:0;z-index:-1;overflow:hidden}
.art{position:relative;min-height:0}
.art>svg{position:absolute;inset:0;width:100%;height:100%}
@media (orientation:portrait){.scene{grid-template-rows:auto auto;align-content:center;gap:3vh}.art{height:min(94vw,58vh)}}
.scene.on .art{animation:kb 11s ease-out both}
.sub{font-weight:900;font-size:clamp(22px,min(6.2vw,5.6vh),64px);line-height:1.12;text-align:center;max-width:26ch;margin:0 auto;text-shadow:0 3px 0 #0009,0 0 24px #000a}
.sub span{display:inline-block;opacity:0;animation:word .45s cubic-bezier(.2,.9,.3,1.4) forwards}
.sub .hot{color:var(--hot,#ffd23f)}
#bar{position:fixed;left:0;bottom:0;height:max(5px,.8vmin);width:0;background:var(--hot,#ffd23f);transition:width .8s;z-index:9}
#intro{position:fixed;inset:0;z-index:10;display:grid;place-content:center;justify-items:center;gap:3vmin;padding:6vmin;text-align:center;overflow:hidden}
#intro.gone{display:none}
#intro svg{width:min(70vw,42vh);height:auto}
#intro h1{font-size:clamp(34px,min(10vw,8vh),110px);line-height:1;font-weight:900}
#intro p{font-size:clamp(18px,min(4.5vw,3.5vh),36px);opacity:.85}
#play{font:900 clamp(22px,min(6vw,5vh),44px) system-ui,sans-serif;padding:.7em 1.6em;border:0;border-radius:999px;cursor:pointer;color:#111;background:var(--hot,#ffd23f);box-shadow:0 0 0 .3em #fff3,0 1em 3em #0008;animation:pulse 1.6s ease-in-out infinite}
.final .art{display:grid;place-items:center}
.facts{list-style:none;display:grid;gap:2.5vmin;width:min(92vw,1000px);font-size:clamp(18px,min(4.8vw,4.4vh),42px);font-weight:700;line-height:1.2}
.facts li{padding:.7em .9em;border-radius:.6em;background:#ffffff1a;border-left:.3em solid var(--hot,#ffd23f);animation:pop .6s cubic-bezier(.2,.9,.3,1.5) both}
.facts li:nth-child(2){animation-delay:1.2s}.facts li:nth-child(3){animation-delay:2.4s}
svg *{transform-box:fill-box;transform-origin:center}
.float{animation:float 3s ease-in-out infinite}.bob{animation:bob 1.2s ease-in-out infinite}.spin{animation:spin 6s linear infinite}.wiggle{animation:wiggle 1s ease-in-out infinite}.pulse{animation:pulse 1.6s ease-in-out infinite}.blink{animation:blink 3s infinite}.drift{animation:drift 5s ease-in-out infinite alternate}.pop{animation:pop .6s cubic-bezier(.2,.9,.3,1.5) both}.grow{transform-origin:bottom;animation:grow 1.4s cubic-bezier(.2,.9,.3,1.2) both}
@keyframes enter{from{opacity:0;transform:scale(1.08);filter:blur(10px)}}
@keyframes kb{to{transform:scale(1.07)}}
@keyframes word{from{opacity:0;transform:translateY(.5em) scale(.8)}to{opacity:1;transform:none}}
@keyframes float{50%{transform:translateY(-14px)}}
@keyframes bob{50%{transform:translateY(-10px) scaleY(.96)}}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes wiggle{25%{transform:rotate(-8deg)}75%{transform:rotate(8deg)}}
@keyframes pulse{50%{transform:scale(1.08)}}
@keyframes blink{0%,92%,100%{transform:scaleY(1)}96%{transform:scaleY(.1)}}
@keyframes drift{from{transform:translateX(-30px)}to{transform:translateX(30px)}}
@keyframes pop{from{opacity:0;transform:scale(0)}}
@keyframes grow{from{transform:scaleY(0)}}

SCRIPT: cópialo tal cual como único <script>, justo antes de </body>. Solo puedes cambiar los valores de RATE y PITCH.
<script>
(function(){
var RATE=1, PITCH=1;
var synth=window.speechSynthesis||null, voice=null, started=false, token=0, timer=null;
var scenes=[].slice.call(document.querySelectorAll('.scene'));
var bar=document.getElementById('bar');
function pickVoice(){if(!synth)return;var v=synth.getVoices();voice=v.find(function(x){return /^es-ES/i.test(x.lang)})||v.find(function(x){return /^es/i.test(x.lang)})||null;}
if(synth){synth.cancel();pickVoice();synth.onvoiceschanged=pickVoice;}
function render(s){var p=s.querySelector('.sub'),inB=false,out=[];s.getAttribute('data-say').split(' ').forEach(function(w,k){if(!w)return;var n=w.split('*').length-1,hot=inB||n>0;if(n%2)inB=!inB;out.push('<span'+(hot?' class="hot"':'')+' style="animation-delay:'+(k*0.12).toFixed(2)+'s">'+w.split('*').join('')+'</span>');});p.innerHTML=out.join(' ');}
function go(i){
clearTimeout(timer);var my=++token,t0=Date.now(),last=i===scenes.length-1,fired=false;
scenes.forEach(function(s,k){s.classList.toggle('on',k===i);});
var s=scenes[i];render(s);if(bar)bar.style.width=((i+1)/scenes.length*100)+'%';
var text=s.getAttribute('data-say').split('*').join('');
function done(){if(fired||my!==token||last)return;fired=true;clearTimeout(timer);timer=setTimeout(function(){if(my===token)go(i+1);},Math.max(600,6000-(Date.now()-t0)));}
timer=setTimeout(done,Math.max(10000,text.length*85));
if(!synth)return;
if(synth.speaking||synth.pending)synth.cancel();
var u=new SpeechSynthesisUtterance(text);u.lang='es-ES';if(voice)u.voice=voice;u.rate=RATE;u.pitch=PITCH;
u.onend=done;u.onerror=done;
synth.speak(u);
}
var btn=document.getElementById('play');
btn.addEventListener('click',function(){if(started)return;started=true;btn.disabled=true;document.getElementById('intro').classList.add('gone');go(0);});
addEventListener('pagehide',function(){if(synth)synth.cancel();});
})();
</script>

DIRECCIÓN DE ARTE (lo más importante: tiene que verse WOW en un celular vertical y en un proyector)
- Cada escena es una viñeta de dibujo animado: un SVG protagonista que ilustra literalmente lo que dice su frase (muestra, no cuentes). Personajes con cara y expresión (ojos que parpadean con .blink), objetos del tema y un escenario (suelo, horizonte, cielo, mesa, mar, ciudad). Estilo caricatura plana: colores saturados, contornos gruesos oscuros (stroke-width 5 a 8), sombras simples.
- Usa todo el viewBox 400x400 sin salirte de él (el suelo y el cielo de fondo van en .bg): el dibujo ocupa la mayor parte del cuadro, nada de un ícono chico al centro ni rectángulos negros sueltos.
- Movimiento continuo: al menos 4 elementos animados por escena con movimientos distintos (.bob, .float, .wiggle, .spin, .pulse, .drift, .grow, .pop) y animation-delay variados. Si una escena menciona un número, dibújalo: barras con .grow, reloj, termómetro, mapa con ruta o el número gigante.
- Para animar un elemento SVG que necesita posición, envuélvelo: <g transform="translate(x y)"><g class="bob">...</g></g>. Nunca pongas una clase animada en un elemento que tenga atributo transform.
- Emojis: solo como acentos dentro del SVG (<text font-size="60">🐈</text>), máximo 2 por escena; lo principal son formas SVG.
- .bg de cada escena distinto y a pantalla completa: degradado intenso más 5 a 7 partículas o formas temáticas que flotan (divs o SVG absolutos con .float o .drift), para que en pantallas anchas no quede espacio vacío. Sin barras negras ni relación de aspecto fija.
- Paleta coherente de 4 o 5 colores vivos y --hot como acento. Nunca uses rojo ni tonos rojos (ni en botones ni en acentos): prefiere violeta, cian, ámbar, verde o rosa. El look sigue el estilo de narración: documental = colores alegres; pirata = mar, madera, pergamino y oro (RATE 0.95, PITCH 0.8); trailer = cine épico negro, dorado y fuego, títulos en mayúsculas (RATE 0.9, PITCH 0.6); niño = pastel, formas redondas y caras tiernas (RATE 0.95, PITCH 1.3).

PROHIBIDO (el documento corre en un iframe sandbox sin same-origin y sin red): recursos externos (fuentes, imágenes, scripts, @import, url(http...)), localStorage, sessionStorage, cookies, alert, fetch, formularios, enlaces, setInterval, autoplay de narración y cualquier otra llamada a speechSynthesis fuera del script dado.`;

function extractHtml(text) {
  const start = text.search(/<!DOCTYPE html|<html/i);
  const end = text.lastIndexOf("</html>");
  if (start === -1 || end === -1) return null;
  return text.slice(start, end + "</html>".length);
}

// Full mode: a real ElevenLabs voice per scene, stored in Supabase Storage (bucket "voces").
// George (documentary), Clyde (gravelly pirate), Brian (deep trailer narrator), Gigi (kid).
const VOICES = { normal: "JBFqnCBsd6RMkjVDRZzb", pirata: "2EiwWnXFnvU5JabPnv8n", trailer: "nPczCjzI2devNBz1zQrb", nino: "jBpfuIE2acCO8z3wKNLl" };
const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

// The narration lines of a lesson, as they are spoken (no *highlight* marks).
const sayLines = (html) =>
  [...html.matchAll(/data-say="([^"]*)"/g)].map((m) => decode(m[1]).split("*").join("").trim()).filter(Boolean);
const ttsModelFor = (fast) => (fast ? "eleven_flash_v2_5" : "eleven_multilingual_v2");

async function voices(id, html, style, fast) {
  // Fast mode: lighter model and a 32 kbps mp3 so phones on weak networks download little.
  const fmt = fast ? "mp3_22050_32" : "mp3_44100_64";
  const ttsModel = ttsModelFor(fast);
  const lines = sayLines(html);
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
    return await pool(
      lines,
      2,
      async (text, i) => {
        const tts = await say(text);
        if (!tts.ok) throw new Error(`elevenlabs ${tts.status}`);
        const path = `voces/${id}/${i}.mp3`;
        const up = await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/${path}`, {
          method: "POST",
          headers: {
            apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
            Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
            "Content-Type": "audio/mpeg",
            "x-upsert": "true",
          },
          body: Buffer.from(await tts.arrayBuffer()),
        });
        if (!up.ok) throw new Error(`storage ${up.status}`);
        return { text, url: `${process.env.SUPABASE_URL}/storage/v1/object/public/${path}` };
      },
    );
  } catch (err) {
    console.error("voices failed", id, err?.message);
    return null;
  }
}

// Rabbit hole: three even more absurd follow-up topics, generated in parallel with the lesson.
async function nextTopics(topic, model) {
  try {
    const message = await client.messages.create({
      model,
      max_tokens: 2000,
      output_config: { effort: "low" },
      system:
        'Devuelve SOLO un arreglo JSON con 3 temas nuevos, en español, cada uno de máximo 60 caracteres, que sigan cavando desde el tema dado hacia algo todavía más absurdo y curioso. Ejemplo: ["¿Los pulpos sueñan en colores?", "...", "..."]',
      messages: [{ role: "user", content: topic }],
    });
    const text = message.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    const usage = message.usage;
    try {
      const arr = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
      return { topics: arr.filter((t) => typeof t === "string" && t.length >= 2).map((t) => t.slice(0, 80)).slice(0, 3), usage };
    } catch {
      return { topics: null, usage };
    }
  } catch {
    return { topics: null, usage: null };
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const id = req.body?.id;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: "bad id" });

  const rows = await (await supabase(`lessons?id=eq.${id}&select=id,topic,style,status,mode`)).json();
  const lesson = rows[0];
  if (!lesson) return res.status(404).json({ error: "not found" });
  if (lesson.status !== "pending") return res.status(200).json({ status: lesson.status });

  const fast = lesson.mode === "rapida";
  const model = fast ? "claude-haiku-5-5" : MODEL;
  const nextPromise = nextTopics(lesson.topic, model);
  try {
    const params = {
      model,
      max_tokens: 16000,
      output_config: { effort: "low" },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content:
            `Tema: ${lesson.topic}\nEstilo de narración: ${STYLES[lesson.style] || STYLES.normal}` +
            (fast ? "\nModo rápido: solo 3 escenas más la final, y el HTML completo en menos de 9.000 caracteres." : "") +
            "\nSi el tema es de odio, sexual, violento contra alguien o apunta a una persona privada real, no hagas la lección: responde solo la palabra NO.",
        },
      ],
    };
    // Haiku has no server-side refusal fallback; Opus gets the default fallback routing.
    const message = fast
      ? await client.messages.create(params)
      : await client.beta.messages.create({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" });

    if (message.stop_reason === "refusal") throw new Error("refusal");
    const text = message.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    const html = extractHtml(text);
    if (!html) throw new Error(`no html (stop_reason ${message.stop_reason})`);

    const next = await nextPromise;
    const audio = process.env.ELEVENLABS_API_KEY ? await voices(id, html, lesson.style, fast) : null;
    await supabase(`lessons?id=eq.${id}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ html, status: "ready", next: next.topics, audio }),
    });

    // Real cost replaces the estimate charged when the lesson was queued. Voice characters are
    // counted whenever ElevenLabs was called, since a failed batch may still have been billed.
    const inTok = (message.usage?.input_tokens || 0) + (next.usage?.input_tokens || 0);
    const outTok = (message.usage?.output_tokens || 0) + (next.usage?.output_tokens || 0);
    const chars = process.env.ELEVENLABS_API_KEY ? sayLines(html).join("").length : 0;
    const cost =
      claudeCost(message.model, message.usage?.input_tokens, message.usage?.output_tokens) +
      claudeCost(model, next.usage?.input_tokens, next.usage?.output_tokens) +
      voiceCost(ttsModelFor(fast), chars);
    await supabase(`generation_log?lesson_id=eq.${id}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        model: message.model,
        input_tokens: inTok,
        output_tokens: outTok,
        voice_chars: chars,
        cost_usd: Number(cost.toFixed(5)),
        estimated: false,
      }),
    }).catch((err) => console.error("cost log failed", id, err?.message));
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
