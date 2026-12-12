// The open engine (bin/madriguera.js): scripts from outside the site, local voices and local clips.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { fromScript } from "../engine/guion.js";
import { parseSayVoices, pickSayVoice } from "../engine/localvoice.js";
import { lessonRequest } from "../engine/script.js";
import { download } from "../export/render.js";

const LISTING = [
  "Eddy (Español (España)) es_ES    # ¡Hola! Me llamo Eddy.",
  "Francisca (Enhanced) es_CL    # ¡Hola! Me llamo Francisca.",
  "Paulina (Español (México)) es_MX    # ¡Hola! Me llamo Paulina.",
  "Samantha            en_US    # Hello! My name is Samantha.",
].join("\n");

test("say voices are read with their full name and locale", () => {
  assert.deepEqual(parseSayVoices(LISTING), [
    { name: "Eddy (Español (España))", locale: "es_ES" },
    { name: "Francisca (Enhanced)", locale: "es_CL" },
    { name: "Paulina (Español (México))", locale: "es_MX" },
    { name: "Samantha", locale: "en_US" },
  ]);
});

test("the default voice is Chilean Spanish, then Latin American, then any Spanish voice", () => {
  const all = parseSayVoices(LISTING);
  assert.equal(pickSayVoice(all), "Francisca (Enhanced)");
  assert.equal(pickSayVoice(all.filter((v) => v.locale !== "es_CL")), "Paulina (Español (México))");
  assert.equal(pickSayVoice(all.filter((v) => v.locale === "es_ES" || v.locale === "en_US")), "Eddy (Español (España))");
  assert.equal(pickSayVoice(all.filter((v) => v.locale === "en_US")), null);
});

test("a voice asked for by name is used only if it exists", () => {
  const all = parseSayVoices(LISTING);
  assert.equal(pickSayVoice(all, "Samantha"), "Samantha");
  assert.equal(pickSayVoice(all, "Nadie"), null);
});

test("the example script becomes a v2 lesson with its three scenes and its check question", async () => {
  const lesson = fromScript(JSON.parse(await readFile(new URL("../examples/guion.json", import.meta.url), "utf8")));
  assert.equal(lesson.data.v, 2);
  assert.equal(lesson.data.title, "La tabla del 6");
  assert.equal(lesson.data.scenes.length, 3);
  assert.deepEqual(lesson.data.check.options, ["42", "36", "48"]);
  assert.equal(lesson.data.check.answer, 0);
  assert.deepEqual(lesson.audio, []);
  assert.deepEqual(lesson.next, ["La tabla del 7", "El doble y la mitad", "Multiplicar por 12"]);
});

test("a saved lesson keeps its data and its voice clips", () => {
  const data = { v: 2, title: "t", scenes: [{ say: "a" }, { say: "b" }], final: { say: "f", facts: [] } };
  const audio = [{ text: "a", url: "https://x/0.mp3", dur: 2 }];
  const lesson = fromScript({ data, audio });
  assert.equal(lesson.data, data);
  assert.equal(lesson.audio, audio);
});

test("a script without scenes, or saved data that is not v2, is refused", () => {
  assert.throws(() => fromScript({ title: "sin escenas" }), /scenes/);
  assert.throws(() => fromScript({ data: { title: "v1", html: "<p>" } }), /v2/);
  assert.throws(() => fromScript("texto"), /JSON object/);
});

test("the request to Claude names the topic, the audience and the scene count of the mode", () => {
  const text = lessonRequest({ topic: "La tabla del 6", mode: "rapida", level: "3b", subject: "matematica" });
  assert.match(text, /^Tema: La tabla del 6\n/);
  assert.match(text, /3° básico/);
  assert.match(text, /Escenas: 3$/);
});

test("a local clip path is used as is, without a download", async () => {
  assert.equal(await download("/tmp/voz-0.mp3", "/unused.mp3"), "/tmp/voz-0.mp3");
});

test("the command line explains its use and exits 2 without a command", () => {
  const r = spawnSync(process.execPath, [new URL("../bin/madriguera.js", import.meta.url).pathname], { encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /madriguera write .* madriguera render/);
});

test("the site's voices still retry a busy ElevenLabs, upload each clip and time it from its size", async (t) => {
  const { voices } = await import("../engine/voices.js");
  const env = { ...process.env };
  Object.assign(process.env, { ELEVENLABS_API_KEY: "k", SUPABASE_URL: "https://sb.test", SUPABASE_SERVICE_ROLE_KEY: "s" });
  const calls = [];
  let busy = 1;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push(String(url));
    if (String(url).startsWith("https://api.elevenlabs.io")) {
      if (busy-- > 0) return new Response("", { status: 429 });
      return new Response(new Uint8Array(4000)); // 4000 bytes at 32 kbps = 1 s
    }
    return new Response("{}", { status: 200 });
  });
  try {
    const out = await voices("abc", ["hola"], "normal", true);
    assert.deepEqual(out, [{ text: "hola", url: "https://sb.test/storage/v1/object/public/voces/abc/0.mp3", dur: 1 }]);
    assert.equal(calls.filter((u) => u.includes("elevenlabs")).length, 2);
    assert.ok(calls.includes("https://sb.test/storage/v1/object/voces/abc/0.mp3"));
  } finally {
    process.env = env;
  }
});
