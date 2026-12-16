import { test } from "node:test";
import assert from "node:assert/strict";
import { checkQuota, limits } from "../api/_lib/quota.js";
import { claudeCost, voiceCost } from "../api/_lib/cost.js";

const lim = { budget: 2, perIp: { rapida: 5, completa: 1 } };
const row = (ip_hash, mode, cost_usd) => ({ ip_hash, mode, cost_usd });

test("a first lesson goes ahead", () => {
  assert.equal(checkQuota([], "a", "rapida", lim), null);
});

test("an IP gets 5 fast lessons and 1 full lesson per day", () => {
  const four = Array.from({ length: 4 }, () => row("a", "rapida", 0.02));
  assert.equal(checkQuota(four, "a", "rapida", lim), null);
  assert.equal(checkQuota([...four, row("a", "rapida", 0.02)], "a", "rapida", lim), "ip");
  assert.equal(checkQuota([row("a", "completa", 0.17)], "a", "completa", lim), "ip");
});

test("one mode's quota does not use up the other's", () => {
  const five = Array.from({ length: 5 }, () => row("a", "rapida", 0.02));
  assert.equal(checkQuota(five, "a", "completa", lim), null);
});

test("other visitors do not count against an IP", () => {
  const others = Array.from({ length: 5 }, () => row("b", "rapida", 0.02));
  assert.equal(checkQuota(others, "a", "rapida", lim), null);
});

test("the daily budget stops everyone before it is exceeded", () => {
  // USD 1.90 spent: a full lesson (est. 0.19) would pass USD 2, a fast one (0.03) would not.
  const spent = [row("b", "completa", 1.9)];
  assert.equal(checkQuota(spent, "a", "completa", lim), "budget");
  assert.equal(checkQuota(spent, "a", "rapida", lim), null);
});

test("limits fall back to defaults when variables are unset or invalid", () => {
  assert.deepEqual(limits({}), { budget: 2, perIp: { rapida: 5, completa: 1 }, owner: 1 });
  assert.deepEqual(
    limits({ DAILY_BUDGET_USD: "abc", QUOTA_IP_COMPLETA: "3", OWNER_DAILY_BUDGET_USD: "0.5" }),
    { budget: 2, perIp: { rapida: 5, completa: 3 }, owner: 0.5 },
  );
});

test("costs follow the published unit prices", () => {
  // Haiku 5.5: USD 0.10 in / 0.50 out per million tokens.
  assert.equal(claudeCost("claude-haiku-5-5", 1_000_000, 1_000_000), 0.6);
  // Opus 5.5: USD 4 / 20 per million tokens; unknown models are priced as Opus.
  assert.equal(claudeCost("claude-opus-5-5", 1_000_000, 0), 4);
  assert.equal(claudeCost("some-fallback-model", 0, 1_000_000), 20);
  // ElevenLabs: USD 0.04 (Flash) and 0.08 (Multilingual v2) per 1,000 characters.
  assert.equal(voiceCost("eleven_flash_v2_5", 1000), 0.04);
  assert.equal(voiceCost("eleven_multilingual_v2", 500), 0.04);
});
