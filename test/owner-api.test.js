// The owner API (POST /api/v1/lessons): who may call it, what it stores and whose budget it spends.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { ownerAuthorized, hostedScript } from "../api/_lib/owner.js";
import { OWNER, checkQuota, checkOwnerQuota } from "../api/_lib/quota.js";

// generate.js builds an Anthropic client when it loads. A stub stands in for the SDK, so these
// tests run without it installed and prove a script never reaches Claude.
registerHooks({
  resolve: (spec, ctx, next) =>
    spec === "@anthropic-ai/sdk"
      ? { url: "data:text/javascript,export default class Anthropic { get messages() { throw new Error('Claude was called'); } }", shortCircuit: true }
      : next(spec, ctx),
});

const TOKEN = "t0ken-for-tests-only-0123456789";
Object.assign(process.env, {
  SUPABASE_URL: "https://sb.test",
  SUPABASE_SERVICE_ROLE_KEY: "service",
  OWNER_API_TOKEN: TOKEN,
  LESSON_ENGINE: "v2",
});
delete process.env.ELEVENLABS_API_KEY;
const { default: handler } = await import("../api/v1/lessons.js");
const example = JSON.parse(await readFile(new URL("../examples/guion.json", import.meta.url), "utf8"));

// A fake Supabase that keeps lessons and log rows in memory, and records every outside call.
let db, calls;
beforeEach(() => {
  db = { lessons: [], log: [] };
  calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url);
    const method = init.method || "GET";
    calls.push(`${method} ${u.host}${u.pathname}`);
    const ok = (body, status = 200) => new Response(body === undefined ? "" : JSON.stringify(body), { status });
    if (u.host !== "sb.test") return ok({ error: "unexpected call" }, 500);
    const table = u.pathname.split("/").pop();
    const id = (u.searchParams.get("id") || u.searchParams.get("lesson_id") || "").replace("eq.", "");
    if (table === "lessons" && method === "POST") return db.lessons.push({ status: "pending", ...JSON.parse(init.body) }), ok(undefined, 201);
    if (table === "lessons" && method === "GET") return ok(db.lessons.filter((l) => l.id === id));
    if (table === "lessons" && method === "PATCH") return Object.assign(db.lessons.find((l) => l.id === id), JSON.parse(init.body)), ok();
    if (table === "generation_log" && method === "POST") return db.log.push(JSON.parse(init.body)), ok(undefined, 201);
    if (table === "generation_log" && method === "GET") return ok(db.log.filter((r) => r.ip_hash === u.searchParams.get("ip_hash").replace("eq.", "")));
    if (table === "generation_log" && method === "PATCH") return Object.assign(db.log.find((r) => r.lesson_id === id), JSON.parse(init.body)), ok();
    return ok({ error: "unexpected call" }, 500);
  };
});

const call = async (body, authorization = `Bearer ${TOKEN}`, { omit = false } = {}) => {
  const res = { code: 0, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  const headers = { host: "madriguera.test", ...(omit ? {} : { authorization }) };
  await handler({ method: "POST", headers, body }, res);
  return res;
};

test("without the owner token the API answers 401 and touches nothing", async () => {
  assert.equal((await call({ topic: "La tabla del 6" }, null, { omit: true })).code, 401, "no header");
  for (const auth of ["", "Bearer", "Bearer wrong-token-0123456789", `Basic ${TOKEN}`, TOKEN, `Bearer ${TOKEN}x`]) {
    const res = await call({ topic: "La tabla del 6" }, auth);
    assert.equal(res.code, 401, `authorization: ${auth}`);
  }
  assert.deepEqual(calls, []);
});

test("an unset or short owner token never authorizes, not even an empty bearer", () => {
  assert.equal(ownerAuthorized("Bearer x", {}), false);
  assert.equal(ownerAuthorized("Bearer ", { OWNER_API_TOKEN: "" }), false);
  assert.equal(ownerAuthorized("Bearer short", { OWNER_API_TOKEN: "short" }), false);
  assert.equal(ownerAuthorized(`Bearer ${TOKEN}`, { OWNER_API_TOKEN: TOKEN }), true);
});

test("a script becomes an unlisted lesson, made without calling Claude", async () => {
  const res = await call({ script: example, mode: "rapida" });
  assert.equal(res.code, 201);
  assert.equal(res.body.status, "ready");
  assert.equal(res.body.listed, false);
  assert.match(res.body.url, /^https:\/\/madriguera\.test\/l\/[0-9a-f-]{36}$/);
  const [lesson] = db.lessons;
  assert.equal(lesson.listed, false);
  assert.equal(lesson.status, "ready");
  assert.equal(lesson.topic, "La tabla del 6");
  assert.equal(lesson.data.v, 2);
  assert.equal(lesson.data.scenes.length, 3);
  assert.deepEqual(lesson.next, ["La tabla del 7", "El doble y la mitad", "Multiplicar por 12"]);
  assert.equal(db.log[0].ip_hash, OWNER);
  assert.equal(db.log[0].model, "script");
  assert.equal(Number(db.log[0].cost_usd), 0); // no Claude, no ElevenLabs key: nothing spent
  assert.ok(calls.every((c) => c.includes("sb.test")), calls.join("\n"));
});

test("a lesson is listed on the wall only when the caller asks for it", async () => {
  const res = await call({ script: example, listed: true });
  assert.equal(res.code, 201);
  assert.equal(db.lessons[0].listed, true);
});

test("a saved lesson sent to the API is cleaned again and its audio URLs are dropped", () => {
  const saved = {
    data: {
      v: 2,
      title: "Prueba",
      scenes: [
        { say: "Uno.", svg: "<svg viewBox='0 0 400 400'><script>alert(1)</script><circle r='9' onclick='x()'/></svg>" },
        { say: "Dos.", svg: "<svg viewBox='0 0 400 400'><circle r='9'/></svg>" },
      ],
      final: { say: "Fin.", facts: ["Un dato."] },
    },
    audio: [{ text: "Uno.", url: "https://evil.test/a.mp3", dur: 1 }],
    next: ["Otra"],
  };
  const { data, next } = hostedScript(saved);
  assert.doesNotMatch(data.scenes[0].svg, /script|onclick/i);
  assert.equal(data.final.say, "Fin.");
  assert.deepEqual(data.final.facts, ["Un dato."]);
  assert.deepEqual(next, ["Otra"]);
  assert.equal(JSON.stringify({ data, next }).includes("evil.test"), false);
});

test("a bad script or topic is refused with 400 before anything is stored", async () => {
  assert.equal((await call({ script: { title: "Sin escenas" } })).code, 400);
  assert.equal((await call({ script: [1, 2] })).code, 400);
  assert.equal((await call({ topic: "x" })).code, 400);
  assert.deepEqual(db.lessons, []);
});

test("the owner has a daily budget of its own", async () => {
  db.log.push({ lesson_id: "a", ip_hash: OWNER, mode: "completa", cost_usd: 0.9 });
  const res = await call({ topic: "La tabla del 6", mode: "completa" }); // 0.90 + 0.19 > USD 1
  assert.equal(res.code, 429);
  assert.equal(res.body.reason, "owner_budget");
  assert.deepEqual(db.lessons, []);
  assert.equal(checkOwnerQuota([{ ip_hash: OWNER, mode: "rapida", cost_usd: 0.9 }], "rapida", { owner: 1 }), null); // 0.93 fits
});

test("the owner's spending does not use up the visitors' budget, nor the other way round", () => {
  const lim = { budget: 2, perIp: { rapida: 5, completa: 1 }, owner: 1 };
  assert.equal(checkQuota([{ ip_hash: OWNER, mode: "completa", cost_usd: 1.95 }], "a".repeat(64), "completa", lim), null);
  assert.equal(checkOwnerQuota([{ ip_hash: "b".repeat(64), mode: "completa", cost_usd: 1.95 }], "completa", lim), null);
});

const page = async (query) => {
  const { default: lessonPage } = await import("../api/lesson.js");
  const res = { code: 0, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, send(b) { this.body = b; return this; } };
  await lessonPage({ query, headers: {} }, res);
  return res;
};

test("an unlisted lesson opens from its link, read on the server and kept out of search engines", async () => {
  const { body } = await call({ script: example });
  const res = await page({ id: body.id });
  assert.equal(res.code, 200);
  assert.match(res.body, /<meta name="robots" content="noindex">/);
  assert.match(res.body, /La tabla del 6/);
  assert.ok(calls.some((c) => c === "GET sb.test/rest/v1/lessons"));
});

test("the waiting screen asks the server for the status, never Supabase with the anon key", async () => {
  db.lessons.push({ id: "11111111-2222-4333-8444-555555555555", topic: "Espera", status: "pending", mode: "rapida", listed: false });
  const res = await page({ id: "11111111-2222-4333-8444-555555555555", status: "1" });
  assert.deepEqual([res.code, res.body, res.headers["Cache-Control"]], [200, { status: "pending" }, "no-store"]);
  const wait = await page({ id: "11111111-2222-4333-8444-555555555555" });
  assert.match(wait.body, /\/api\/lesson\?status=1&id=/);
  assert.doesNotMatch(wait.body, /rest\/v1\/lessons/);
  assert.equal((await page({ id: "99999999-2222-4333-8444-555555555555", status: "1" })).code, 404);
});

test("the video exporter reads a ready lesson through the site, unlisted ones included", async () => {
  const { body } = await call({ script: example });
  const res = await page({ id: body.id, json: "1" });
  assert.equal(res.code, 200);
  assert.equal(res.body.status, "ready");
  assert.equal(res.body.data.title, "La tabla del 6");
  db.lessons.push({ id: "22222222-2222-4333-8444-555555555555", topic: "Espera", status: "pending", listed: true });
  assert.equal((await page({ id: "22222222-2222-4333-8444-555555555555", json: "1" })).code, 404);
});
