// Unit prices in USD, from the official pricing pages read on 2026-12-11.
// Claude: per million tokens. ElevenLabs: per 1,000 characters.
const CLAUDE = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-opus-5-5": { input: 4, output: 20 },
};
const VOICE = { eleven_flash_v2_5: 0.04, eleven_multilingual_v2: 0.08 };

// Charged up front when a lesson is queued, then replaced by the real cost when it finishes.
// Rough figures until generation_log has real ones: most of a fast lesson is its voice.
export const ESTIMATE_USD = { rapida: 0.02, completa: 0.17 };

// Unknown models are priced as Opus, so a fallback never looks cheaper than it is.
export function claudeCost(model, inputTokens = 0, outputTokens = 0) {
  const key = Object.keys(CLAUDE).find((k) => String(model || "").startsWith(k));
  const p = CLAUDE[key] || CLAUDE["claude-opus-5-5"];
  return (inputTokens * p.input + outputTokens * p.output) / 1e6;
}

export function voiceCost(ttsModel, chars = 0) {
  return (chars / 1000) * (VOICE[ttsModel] ?? VOICE.eleven_multilingual_v2);
}
