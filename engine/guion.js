// A lesson script (guion) from outside the site, for the open engine. Two shapes are accepted:
// - written by Claude or by your own prompt: { title, hook, scenes: [{ say, svg, sky, deco }],
//   check, final_say, facts, next }, the shape of LESSON_SCHEMA; it goes through normalize(), so
//   drawings are cleaned and missing colors or art get defaults;
// - a saved lesson: { data: { v: 2, ... }, audio, next }, as `madriguera write` saves it or the
//   site stores it.
import { normalize, nextTopics } from "./validate.js";

export function fromScript(json, { mode = "completa", style = "normal" } = {}) {
  if (!json || typeof json !== "object") throw new Error("the script is not a JSON object");
  if (json.data) {
    if (json.data.v !== 2 || !Array.isArray(json.data.scenes)) throw new Error("data is not a v2 lesson");
    return { data: json.data, audio: Array.isArray(json.audio) ? json.audio : [], next: nextTopics(json.next) };
  }
  if (!Array.isArray(json.scenes)) throw new Error("the script needs a scenes list");
  return { data: normalize(json, { mode, style }), audio: [], next: nextTopics(json.next) };
}
