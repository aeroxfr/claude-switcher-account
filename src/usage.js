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

/**
 * Historique jour par jour (fuseau local) sur les `days` derniers jours :
 * pic de la session de 5 h et maximum hebdomadaire de chaque jour.
 * Les jours sans mesure valent null.
 */
function dailyHistory(rawSamples, now = Date.now(), days = 30) {
  const samples = cleanSamples(rawSamples);
  const end = new Date(now);
  end.setHours(0, 0, 0, 0);
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(end);
    d.setDate(d.getDate() - i);
    const next = new Date(d);
    next.setDate(next.getDate() + 1);
    out.push({ day: d.getTime(), next: next.getTime(), fiveHour: null, weekly: null });
  }
  for (const s of samples) {
    const slot = out.find((o) => s.t >= o.day && s.t < o.next);
    if (!slot) continue;
    const fh = pct(s.u.fh);
    const sd = pct(s.u.sd);
    if (fh !== null) slot.fiveHour = Math.max(slot.fiveHour ?? 0, fh);
    if (sd !== null) slot.weekly = Math.max(slot.weekly ?? 0, sd);
  }
  const first = samples.length ? samples[0].t : null;
  return { first, days: out.map(({ day, fiveHour, weekly }) => ({ day, fiveHour, weekly })) };
}

/** Chiffres clés d'un historique : jours actifs, pic moyen, jours à la limite. */
function historyStats(days, limit = 95) {
  const active = days.filter((d) => d.fiveHour !== null && d.fiveHour > 0);
  return {
    activeDays: active.length,
    avgPeak: active.length ? Math.round(active.reduce((n, d) => n + d.fiveHour, 0) / active.length) : null,
    limitDays: active.filter((d) => d.fiveHour >= limit).length,
  };
}

/**
 * Surveillance des remises à zéro : quand une limite atteint `threshold` %,
 * on retient son heure de remise à zéro estimée ; une fois cette heure passée,
 * le compte est de nouveau disponible pour cette limite.
 * @returns {{watch: {fh: number|null, sd: number|null}, fired: ('fh'|'sd')[]}}
 */
function watchResets(prev, usage, now = Date.now(), threshold = 80) {
  const watch = { fh: (prev && prev.fh) || null, sd: (prev && prev.sd) || null };
  const fired = [];
  const measuredAt = (usage && usage.at) || 0;
  for (const [k, v, at, period] of [
    ['fh', usage && usage.fiveHour, usage && usage.fiveHourResetAt, FIVE_HOURS],
    ['sd', usage && usage.weekly, usage && usage.weeklyResetAt, WEEK],
  ]) {
    if (watch[k] && now >= watch[k]) {
      fired.push(k);
      watch[k] = null;
    }
    // La mesure doit appartenir à la période qui se termine à `at` (sinon c'est
    // une ancienne valeur, d'avant la remise à zéro précédente).
    if (v !== null && v !== undefined && v >= threshold && at && at > now && measuredAt >= at - period) watch[k] = at;
  }
  return { watch, fired };
}

module.exports = { dailyHistory, historyStats, watchResets, summarize, estimateFiveHourReset, estimateWeeklyReset, cleanSamples, load, leastUsed, alertLevel, FIVE_HOURS, WEEK };
