// Turns Claude's structured reply into the lesson the player renders. Lengths and counts are
// enforced here because JSON schema in the API cannot express them. The SVG cleanup is defense
// in depth: the real boundary is the sandboxed iframe (scripts on, no same-origin) the player runs in.

export class RefusedError extends Error {}

const DEFAULT_ACCENT = "#a78bfa";
const DEFAULT_SKY = ["#1e1b4b", "#312e81"];
const MAX_SVG = 12000;

const text = (s, max) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

function hsl(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) * 60 : max === g ? ((b - r) / d + 2) * 60 : ((r - g) / d + 4) * 60;
  return { h, s, l };
}

// The product never shows red: a saturated hue near 0° is replaced, pinks and ambers stay.
export function isRed(hex) {
  const { h, s, l } = hsl(hex);
  return s > 0.4 && l > 0.15 && l < 0.85 && (h < 18 || h > 345);
}

export function color(value, fallback) {
  const hex = String(value ?? "").trim().toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(hex) || isRed(hex)) return fallback;
  return hex;
}

const attr = (tag, name) => (tag.match(new RegExp(`\\s${name}\\s*=\\s*['"]([^'"]*)['"]`, "i")) || [])[1];
const fullFrame = (tag) =>
  attr(tag, "width") === "400" && attr(tag, "height") === "400" && !Number(attr(tag, "x") || 0) && !Number(attr(tag, "y") || 0);

export function cleanSvg(svg) {
  let s = String(svg ?? "").trim();
  const start = s.search(/<svg[\s>]/i), end = s.toLowerCase().lastIndexOf("</svg>");
  if (start === -1 || end === -1 || end - start > MAX_SVG) return null;
  s = s.slice(start, end + 6)
    .replace(/<(script|style|foreignObject)[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<(script|style|foreignObject|image|iframe)\b[^>]*\/?>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s(xlink:)?href\s*=\s*("(?!#)[^"]*"|'(?!#)[^']*')/gi, "")
    .replace(/url\(\s*(?!['"]?#)[^)]*\)/gi, "none")
    // The player paints the sky: a rect covering the whole 400x400 frame would box the drawing in.
    .replace(/<rect\b[^>]*>(\s*<\/rect>)?/gi, (tag) => (fullFrame(tag) ? "" : tag))
    .replace(/#[0-9a-f]{6}\b/gi, (hex) => (isRed(hex) ? "#f472b6" : hex));
  if (!/\sviewBox\s*=/i.test(s.slice(0, s.indexOf(">")))) s = s.replace(/<svg/i, "<svg viewBox='0 0 400 400'");
  return s;
}

// One short decoration (usually an emoji) the player repeats as floating particles.
const deco = (s) => [...String(s ?? "").replace(/[<>&"']/g, "").trim()].slice(0, 2).join("") || "✦";

const fallbackArt = (emoji) =>
  `<svg viewBox='0 0 400 400'><g class='float'><text x='200' y='250' font-size='180' text-anchor='middle'>${emoji}</text></g></svg>`;

export function normalize(reply, { mode = "completa", style = "normal" } = {}) {
  if (!reply || typeof reply !== "object") throw new Error("empty reply");
  if (reply.refused) throw new RefusedError("refused");
  const max = mode === "rapida" ? 4 : 6;
  const scenes = (Array.isArray(reply.scenes) ? reply.scenes : [])
    .map((sc) => {
      const say = text(sc?.say, 220);
      const d = deco(sc?.deco);
      const sky = Array.isArray(sc?.sky) ? sc.sky : [];
      return say && {
        say,
        svg: cleanSvg(sc?.svg) || fallbackArt(d),
        sky: [color(sky[0], DEFAULT_SKY[0]), color(sky[1], DEFAULT_SKY[1])],
        deco: d,
      };
    })
    .filter(Boolean)
    .slice(0, max);
  if (scenes.length < 2) throw new Error(`too few scenes (${scenes.length})`);
  const facts = (Array.isArray(reply.facts) ? reply.facts : []).map((f) => text(f, 140)).filter(Boolean).slice(0, 3);
  const check = normalizeCheck(reply.check);
  return {
    v: 2,
    lang: "es",
    style,
    title: text(reply.title, 90) || "Una lección de Madriguera",
    hook: text(reply.hook, 160),
    accent: color(reply.accent, DEFAULT_ACCENT),
    intro_svg: cleanSvg(reply.intro_svg) || scenes[0].svg,
    scenes,
    final: { say: text(reply.final_say, 160) || "Repasemos las ideas clave.", facts },
    ...(check && { check }),
  };
}

// A check question is optional: one with the wrong number of options or an answer index that
// points nowhere is dropped, and the lesson goes on without it.
function normalizeCheck(c) {
  if (!c || typeof c !== "object") return null;
  const question = text(c.question, 160);
  const options = (Array.isArray(c.options) ? c.options : []).map((o) => text(o, 60));
  const answer = Number(c.answer);
  if (!question || options.length !== 3 || options.some((o) => !o) || !Number.isInteger(answer) || answer < 0 || answer > 2) return null;
  return { question, options, answer, explain: text(c.explain, 160) };
}

export const LETTERS = ["A", "B", "C"];

// Every narrated line, in the order its voice clip is stored: scenes, final, then the check
// question and its answer. The check goes last so lessons stay readable by players that only
// know scenes and final (clips are matched to lines by index).
export function lessonLines(lesson) {
  const lines = lesson.scenes.map((s) => ({ kind: "scene", say: s.say }));
  lines.push({ kind: "final", say: lesson.final.say });
  const c = lesson.check;
  if (c) {
    lines.push({ kind: "check", say: `${c.question} ${c.options.map((o, k) => `${LETTERS[k]}: ${o}.`).join(" ")}` });
    lines.push({ kind: "answer", say: `La respuesta es la ${LETTERS[c.answer]}. ${c.explain}`.trim() });
  }
  return lines;
}

export const nextTopics = (list) =>
  (Array.isArray(list) ? list : []).map((t) => text(t, 80)).filter((t) => t.length >= 2).slice(0, 3);

// What the voice reads, in order: each scene, then the final one. *Highlight* marks are not spoken.
export const voiceLines = (lesson) => lessonLines(lesson).map((l) => l.say.split("*").join("").trim());
