import { ESTIMATE_USD } from "./cost.js";

const num = (v, fallback) => (Number.isFinite(Number(v)) && v !== "" && v != null ? Number(v) : fallback);

export function limits(env = process.env) {
  return {
    budget: num(env.DAILY_BUDGET_USD, 2),
    perIp: { rapida: num(env.QUOTA_IP_RAPIDA, 5), completa: num(env.QUOTA_IP_COMPLETA, 1) },
  };
}

// rows: generation_log rows from the last 24 h ({ip_hash, mode, cost_usd}).
// Returns null when the lesson may go ahead, or the reason it may not.
export function checkQuota(rows, ipHash, mode, lim = limits()) {
  const spent = rows.reduce((sum, r) => sum + Number(r.cost_usd || 0), 0);
  if (spent + ESTIMATE_USD[mode] > lim.budget) return "budget";
  const mine = rows.filter((r) => r.ip_hash === ipHash && r.mode === mode).length;
  if (mine >= lim.perIp[mode]) return "ip";
  return null;
}
