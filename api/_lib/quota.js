import { ESTIMATE_USD } from "./cost.js";

// generation_log.ip_hash of lessons made through the owner API. A real hash is 64 hex characters,
// so this value can never collide with a visitor.
export const OWNER = "owner";

const num = (v, fallback) => (Number.isFinite(Number(v)) && v !== "" && v != null ? Number(v) : fallback);

export function limits(env = process.env) {
  return {
    budget: num(env.DAILY_BUDGET_USD, 2),
    perIp: { rapida: num(env.QUOTA_IP_RAPIDA, 5), completa: num(env.QUOTA_IP_COMPLETA, 1) },
    owner: num(env.OWNER_DAILY_BUDGET_USD, 1),
  };
}

const spent = (rows) => rows.reduce((sum, r) => sum + Number(r.cost_usd || 0), 0);

// rows: generation_log rows from the last 24 h ({ip_hash, mode, cost_usd}).
// Returns null when the lesson may go ahead, or the reason it may not.
// The owner's lessons have their own budget, so they never use up the visitors'.
export function checkQuota(rows, ipHash, mode, lim = limits()) {
  const visitors = rows.filter((r) => r.ip_hash !== OWNER);
  if (spent(visitors) + ESTIMATE_USD[mode] > lim.budget) return "budget";
  const mine = visitors.filter((r) => r.ip_hash === ipHash && r.mode === mode).length;
  if (mine >= lim.perIp[mode]) return "ip";
  return null;
}

export function checkOwnerQuota(rows, mode, lim = limits()) {
  const owner = rows.filter((r) => r.ip_hash === OWNER);
  return spent(owner) + ESTIMATE_USD[mode] > lim.owner ? "owner_budget" : null;
}
