// Owner API helpers: the bearer token check and the script a caller may send instead of a topic.
import { createHash, timingSafeEqual } from "node:crypto";
import { normalize, nextTopics } from "../../engine/validate.js";

const digest = (s) => createHash("sha256").update(String(s)).digest();

// True only when OWNER_API_TOKEN is set and the header carries exactly that token. Hashing both
// sides first gives equal-length buffers, so the comparison takes the same time for any guess.
export function ownerAuthorized(header, env = process.env) {
  const token = String(env.OWNER_API_TOKEN || "");
  if (token.length < 16) return false;
  const m = /^Bearer\s+(\S+)$/i.exec(String(header || ""));
  return !!m && timingSafeEqual(digest(m[1]), digest(token));
}

// A script sent to the hosted API always goes through normalize(), which cleans every drawing.
// A saved lesson ({data: {v: 2}}) is turned back into the script shape first, and its audio is
// dropped: the server renders the voices itself and never stores URLs a caller sent.
export function hostedScript(script, { mode = "completa", style = "normal" } = {}) {
  if (!script || typeof script !== "object" || Array.isArray(script)) throw new Error("the script is not a JSON object");
  const src = script.data && typeof script.data === "object"
    ? { ...script.data, final_say: script.data.final?.say, facts: script.data.final?.facts, next: script.next }
    : script;
  if (!Array.isArray(src.scenes)) throw new Error("the script needs a scenes list");
  return { data: normalize(src, { mode, style }), next: nextTopics(src.next) };
}
