'use strict';
/**
 * Utilisation du forfait Claude, à partir des mesures que Claude Desktop
 * enregistre lui-même dans chaque profil (plan-usage-history.json : une mesure
 * toutes les ~4-5 min tant que Claude est ouvert sur le compte).
 *
 * Claude n'enregistre pas l'heure de remise à zéro : on l'ESTIME d'après
 * l'historique (moment où la fenêtre de 5 h a commencé, dernière chute du
 * pourcentage hebdomadaire). Les valeurs sont donc approximatives.
 */
const H = 3600 * 1000;
const FIVE_HOURS = 5 * H;
const WEEK = 7 * 24 * H;

const pct = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : null);

/** Mesures valides de la dernière organisation utilisée, triées par date. */
function cleanSamples(raw) {
  const all = (Array.isArray(raw) ? raw : []).filter((s) => s && Number.isFinite(s.t) && s.u && typeof s.u === 'object');
  if (!all.length) return [];
  all.sort((a, b) => a.t - b.t);
  const org = all[all.length - 1].org;
  return all.filter((s) => s.org === org);
}

/**
 * Début estimé de la fenêtre de 5 h en cours : première mesure > 0 après une
 * mesure à 0, une chute nette, ou un trou de plus de 5 h.
 */
function estimateFiveHourReset(samples, now) {
  const n = samples.length;
  if (!n || !(samples[n - 1].u.fh > 0)) return null;
  let start = samples[n - 1].t;
  for (let i = n - 1; i >= 0; i--) {
    const cur = samples[i];
    const prev = samples[i - 1];
    start = cur.t;
    if (!prev || !(prev.u.fh > 0) || prev.u.fh > cur.u.fh + 5 || cur.t - prev.t > FIVE_HOURS) break;
  }
  const reset = start + FIVE_HOURS;
  return reset > now ? reset : null;
}

/** Prochaine remise à zéro hebdomadaire estimée : dernière chute nette + 7 jours. */
function estimateWeeklyReset(samples, now) {
  for (let i = samples.length - 1; i > 0; i--) {
    const a = samples[i - 1].u.sd;
    const b = samples[i].u.sd;
    if (Number.isFinite(a) && Number.isFinite(b) && a - b >= 3) {
      // La remise à zéro a eu lieu entre ces deux mesures : on prend le milieu.
      let next = Math.round((samples[i - 1].t + samples[i].t) / 2) + WEEK;
      while (next <= now) next += WEEK;
      return next;
    }
  }
  return null;
}

/** Résumé affichable d'un historique de mesures. */
function summarize(rawSamples, now = Date.now()) {
  const samples = cleanSamples(rawSamples);
  if (!samples.length) return null;
  const last = samples[samples.length - 1];
  return {
    at: last.t,
    fiveHour: pct(last.u.fh),
    weekly: pct(last.u.sd),
    weeklyOpus: pct(last.u.so),
    weeklySonnet: pct(last.u.sn),
    fiveHourResetAt: estimateFiveHourReset(samples, now),
    weeklyResetAt: estimateWeeklyReset(samples, now),
  };
}

/** Charge la plus élevée d'un compte (5 h ou semaine), ou null si inconnue. */
function load(usage) {
  if (!usage) return null;
  const v = [usage.fiveHour, usage.weekly].filter((x) => x !== null && x !== undefined);
  return v.length ? Math.max(...v) : null;
}

/**
 * Compte le plus éloigné de ses limites, parmi ceux qui ont des mesures.
 * @param {{id: string, usage: object|null}[]} accounts
 */
function leastUsed(accounts) {
  let best = null;
  for (const a of accounts) {
    const l = load(a.usage);
    if (l === null) continue;
    const w = a.usage.weekly ?? 0;
    if (!best || l < best.l || (l === best.l && w < best.w)) best = { a, l, w };
  }
  return best ? best.a : null;
}

/** Palier d'alerte atteint (0, 80 ou 95) pour une valeur en %. */
function alertLevel(v, levels = [80, 95]) {
  let lvl = 0;
  for (const x of levels) if (v !== null && v !== undefined && v >= x) lvl = x;
  return lvl;
}

module.exports = { summarize, estimateFiveHourReset, estimateWeeklyReset, cleanSamples, load, leastUsed, alertLevel, FIVE_HOURS, WEEK };
