import { test } from "node:test";
import assert from "node:assert/strict";
import { normalize, cleanSvg, color, isRed, voiceLines, nextTopics, RefusedError } from "../engine/validate.js";
import { plan, itemAt, mp3Seconds, spokenSeconds } from "../engine/timeline.js";
import { writeLesson } from "../engine/script.js";

const svg = "<svg viewBox='0 0 400 400'><circle class='bob' cx='200' cy='200' r='80'/></svg>";
const scene = (say) => ({ say, svg, sky: ["#0ea5e9", "#7c3aed"], deco: "⭐" });
const reply = (n = 3) => ({
  refused: false,
  title: "¿Por qué la Luna cambia de forma?",
  hook: "Spoiler: no cambia.",
  accent: "#22d3ee",
  intro_svg: svg,
  scenes: Array.from({ length: n }, (_, i) => scene(`Escena ${i + 1} con una *palabra* clave.`)),
  final_say: "Tres datos curiosos para presumir mañana.",
  facts: ["Dato uno.", "Dato dos.", "Dato tres."],
  next: ["¿Y el Sol?", "x", "¿Las mareas?"],
});

test("a refused topic is an error, never a lesson", () => {
  assert.throws(() => normalize({ ...reply(), refused: true }), RefusedError);
});

test("a lesson needs at least two scenes; extra scenes are cut to the mode's size", () => {
  assert.throws(() => normalize(reply(1)), /too few scenes/);
  assert.equal(normalize(reply(9), { mode: "rapida" }).scenes.length, 4);
  assert.equal(normalize(reply(9), { mode: "completa" }).scenes.length, 6);
});

test("red is never used: red accents and skies fall back, other hues stay", () => {
  for (const red of ["#ff0000", "#e11d48", "#dc2626", "#ff3b30"]) assert.equal(isRed(red), true, red);
  for (const ok of ["#a78bfa", "#22d3ee", "#f59e0b", "#ec4899", "#10b981", "#ffffff", "#0b0b14"]) assert.equal(isRed(ok), false, ok);
  const l = normalize({ ...reply(), accent: "#ff0000", scenes: [scene("a"), { ...scene("b"), sky: ["#dc2626", "nope"] }] });
  assert.equal(l.accent, "#a78bfa");
  assert.deepEqual(l.scenes[1].sky, ["#1e1b4b", "#312e81"]);
  assert.equal(color("#22D3EE", "#000000"), "#22d3ee");
});

test("svg is kept but scripts, handlers, styles and external links are removed", () => {
  const dirty =
    "<svg viewBox='0 0 400 400' onload='alert(1)'><script>alert(2)</script><style>@import url(http://x)</style>" +
    "<a href='https://evil.test'><rect fill='url(#g)' filter=\"url('#f')\" style='background:url(http://x/y.png)'/></a>" +
    "<image href='http://x/i.png'/><use href='#g'/></svg>";
  const out = cleanSvg(dirty);
  assert.doesNotMatch(out, /script|onload|@import|http/i);
  assert.match(out, /fill='url\(#g\)'/);
  assert.match(out, /url\('#f'\)/);
  assert.match(out, /<use href='#g'\/>/);
});

test("svg without viewBox gets the 400x400 one; text that is not svg gives no art", () => {
  assert.match(cleanSvg("<svg><circle r='4'/></svg>"), /^<svg viewBox='0 0 400 400'>/);
  assert.equal(cleanSvg("no hay dibujo"), null);
  assert.equal(cleanSvg(`<svg>${"x".repeat(13000)}</svg>`), null);
});

test("a scene whose svg is unusable still shows its decoration instead of a blank frame", () => {
  const l = normalize({ ...reply(), scenes: [scene("a"), { ...scene("b"), svg: "nada" }] });
  assert.match(l.scenes[1].svg, /⭐/);
});

test("the voice reads every scene and the final line, without highlight marks", () => {
  const l = normalize(reply(3));
  assert.deepEqual(voiceLines(l), [
    "Escena 1 con una palabra clave.",
    "Escena 2 con una palabra clave.",
    "Escena 3 con una palabra clave.",
    "Tres datos curiosos para presumir mañana.",
  ]);
});

test("next topics keep up to three usable strings", () => {
  assert.deepEqual(nextTopics(["¿Y el Sol?", "x", "¿Las mareas?", "¿Eclipses?", "¿Más?"]), ["¿Y el Sol?", "¿Las mareas?", "¿Eclipses?"]);
  assert.deepEqual(nextTopics(null), []);
});

test("mp3 length from bytes: 32 kbps clip of 18,825 bytes is 4.7 s (ffprobe says 4.6)", () => {
  assert.equal(mp3Seconds(18825, 32), 4.706);
  assert.equal(mp3Seconds(64000, 64), 8);
});

test("each scene lasts its clip plus a 0.5 s breath; the final lasts at least 7 s; the outro 5 s", () => {
  const l = normalize(reply(3));
  const clips = [{ url: "a", dur: 4 }, { url: "b", dur: 6 }, { url: "c", dur: 5 }, { url: "d", dur: 3 }];
  const p = plan(l, clips);
  assert.deepEqual(p.items.map((x) => [x.kind, x.start, x.dur]), [
    ["scene", 0, 4.5],
    ["scene", 4.5, 6.5],
    ["scene", 11, 5.5],
    ["final", 16.5, 7],
    ["outro", 23.5, 5],
  ]);
  assert.equal(p.total, 28.5);
  assert.equal(plan(l, clips, { outro: false }).total, 23.5);
});

test("a line without a clip lasts about 0.38 s per spoken word", () => {
  const l = normalize(reply(3));
  const p = plan(l, []);
  assert.equal(p.items[0].clip, null);
  assert.equal(p.items[0].speak, spokenSeconds("Escena 1 con una *palabra* clave."));
  assert.equal(spokenSeconds("uno dos"), 2.5);
});

test("the item at a time is the last one that already started", () => {
  const p = plan(normalize(reply(3)), [{ dur: 4 }, { dur: 6 }, { dur: 5 }, { dur: 3 }].map((c) => ({ ...c, url: "u" })));
  assert.equal(itemAt(p, 0), 0);
  assert.equal(itemAt(p, 4.49), 0);
  assert.equal(itemAt(p, 4.5), 1);
  assert.equal(itemAt(p, 999), 4);
});

// A stand-in for the Anthropic client: records each request and answers with a fixed message.
function fakeClient(message) {
  const calls = [];
  const create = (route) => async (params) => {
    calls.push({ route, params });
    return { model: params.model, usage: { input_tokens: 100, output_tokens: 200 }, ...message };
  };
  return { calls, messages: { create: create("messages") }, beta: { messages: { create: create("beta") } } };
}
const answer = (obj) => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(obj) }] });

test("writeLesson asks for the lesson schema and returns a normalized lesson with its next topics", async () => {
  const client = fakeClient(answer(reply(3)));
  const out = await writeLesson(client, { topic: "la Luna", style: "pirata", mode: "rapida", model: "claude-haiku-5-5" });
  const { route, params } = client.calls[0];
  assert.equal(route, "messages");
  assert.equal(params.output_config.format.type, "json_schema");
  assert.match(params.messages[0].content, /Escenas: 3/);
  assert.match(params.messages[0].content, /pirata/);
  assert.equal(out.lesson.v, 2);
  assert.equal(out.lesson.scenes.length, 3);
  assert.deepEqual(out.next, ["¿Y el Sol?", "¿Las mareas?"]);
  assert.equal(out.usage.output_tokens, 200);
});

test("full mode goes through the server-side fallback route", async () => {
  const client = fakeClient(answer(reply(5)));
  await writeLesson(client, { topic: "la Luna", mode: "completa", model: "claude-opus-5-5" });
  const { route, params } = client.calls[0];
  assert.equal(route, "beta");
  assert.deepEqual(params.betas, ["server-side-fallback-2026-07-01"]);
  assert.equal(params.fallbacks, "default");
  assert.match(params.messages[0].content, /Escenas: 5/);
});

test("a refusal, a cut-off reply or broken JSON fail and still carry the billed usage", async () => {
  const refused = fakeClient({ stop_reason: "refusal", content: [] });
  await assert.rejects(writeLesson(refused, { topic: "x", mode: "rapida", model: "m" }), (e) => e instanceof RefusedError && e.usage.output_tokens === 200);
  const declined = fakeClient(answer({ ...reply(3), refused: true }));
  await assert.rejects(writeLesson(declined, { topic: "x", mode: "rapida", model: "m" }), (e) => e instanceof RefusedError && e.usage.output_tokens === 200 && e.model === "m");
  const cut = fakeClient({ stop_reason: "max_tokens", content: [{ type: "text", text: "{" }] });
  await assert.rejects(writeLesson(cut, { topic: "x", mode: "rapida", model: "m" }), (e) => /max_tokens/.test(e.message) && e.usage.input_tokens === 100);
  const broken = fakeClient({ stop_reason: "end_turn", content: [{ type: "text", text: "no es json" }] });
  await assert.rejects(writeLesson(broken, { topic: "x", mode: "rapida", model: "m" }), (e) => /invalid json/.test(e.message) && e.usage.output_tokens === 200);
});

test("a full-frame background rect is dropped (the player paints the sky); smaller rects stay", () => {
  const out = cleanSvg("<svg viewBox='0 0 400 400'><rect width='400' height='400' fill='#38bdf8'/><rect x='0' y='300' width='400' height='100' fill='#22c55e'/></svg>");
  assert.doesNotMatch(out, /#38bdf8/);
  assert.match(out, /#22c55e/);
  assert.equal(cleanSvg("<svg viewBox='0 0 400 400'><rect x='20' width='400' height='400'/></svg>").includes("<rect"), true);
});

test("red inside a drawing becomes pink; other colors are untouched", () => {
  const out = cleanSvg("<svg viewBox='0 0 400 400'><circle fill='#EF4444' stroke='#1e1b4b' r='9'/></svg>");
  assert.match(out, /fill='#f472b6'/);
  assert.match(out, /stroke='#1e1b4b'/);
});

// ---------- v0.4: check question, line order, catalog ----------
const check = { question: "¿Cuánto es 3 × 4?", options: ["7", "12", "34"], answer: 1, explain: "Tres grupos de cuatro son doce." };

test("a check question with three options and a valid answer index is kept", () => {
  const l = normalize({ ...reply(), check });
  assert.deepEqual(l.check, check);
});

test("a malformed check question is dropped and the lesson goes on without it", () => {
  for (const bad of [
    { ...check, options: ["7", "12"] },
    { ...check, options: ["7", "12", "34", "1"] },
    { ...check, answer: 3 },
    { ...check, answer: -1 },
    { ...check, answer: 1.5 },
    { ...check, question: " " },
    { ...check, options: ["7", "", "34"] },
    null,
  ]) {
    const l = normalize({ ...reply(), check: bad });
    assert.equal(l.check, undefined, JSON.stringify(bad));
    assert.equal(l.scenes.length, 3);
  }
});

test("voice clips keep the old order (scenes, final) and the check lines go after them", () => {
  const l = normalize({ ...reply(), check });
  const lines = voiceLines(l);
  assert.equal(lines.length, 3 + 1 + 2);
  assert.equal(lines[3], l.final.say); // audio[scenes.length] is still the final line
  assert.equal(lines[4], "¿Cuánto es 3 × 4? A: 7. B: 12. C: 34.");
  assert.equal(lines[5], "La respuesta es la B. Tres grupos de cuatro son doce.");
});

test("the lesson plays scenes, then the question with time to think, then the answer, then the summary", () => {
  const l = normalize({ ...reply(), check });
  const clips = [2, 2, 2, 3, 4, 3].map((dur, i) => ({ url: `c${i}.mp3`, dur }));
  const p = plan(l, clips);
  assert.deepEqual(p.items.map((it) => it.kind), ["scene", "scene", "scene", "check", "answer", "final", "outro"]);
  const q = p.items[3], a = p.items[4], f = p.items[5];
  assert.equal(q.clip, "c4.mp3"); // question clip is stored after the final one
  assert.equal(a.clip, "c5.mp3");
  assert.equal(f.clip, "c3.mp3");
  assert.equal(q.dur, 4 + 3); // spoken question plus 3 s to answer
  assert.equal(a.dur, 3.5);
  assert.equal(f.dur, 7); // the summary keeps its 7 s minimum
  assert.equal(p.total, 3 * 2.5 + 7 + 3.5 + 7 + 5);
});

test("a lesson without a check question has the same timeline as before", () => {
  const p = plan(normalize(reply()), [2, 2, 2, 3].map((dur, i) => ({ url: `c${i}.mp3`, dur })));
  assert.deepEqual(p.items.map((it) => it.kind), ["scene", "scene", "scene", "final", "outro"]);
});
