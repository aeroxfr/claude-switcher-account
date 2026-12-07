'use strict';
/**
 * Export / import de la liste des comptes, pour passer sur un autre ordinateur.
 * Le fichier ne contient que des métadonnées (nom, e-mail affiché, couleur,
 * emoji, abonnement) et les réglages : jamais de session ni de jeton. Chaque
 * compte importé devra être reconnecté une fois dans Claude.
 */
const { cleanEmoji, COLORS, PLANS } = require('./store');

const KIND = 'claude-switcher-accounts';
// Réglages propres à une machine : jamais exportés.
const LOCAL_SETTINGS = new Set(['claudePath', 'launchAtLogin']);

function buildExport(data, now = Date.now()) {
  const settings = {};
  for (const [k, v] of Object.entries(data.settings || {})) if (!LOCAL_SETTINGS.has(k)) settings[k] = v;
  return {
    tool: 'claude-switcher',
    kind: KIND,
    version: 1,
    exportedAt: new Date(now).toISOString(),
    accounts: data.accounts.map((a) => ({
      principal: a.id === 'principal' || undefined,
      isDefault: a.id === data.defaultId || undefined,
      name: a.name,
      email: a.email || '',
      color: a.color,
      emoji: a.emoji || '',
      plan: a.plan || '',
    })),
    settings,
  };
}

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * Analyse un fichier d'export et le compare aux comptes existants.
 * Un compte est déjà présent s'il a le même e-mail (non vide) ou, sans e-mail,
 * le même nom. Le compte principal exporté met à jour le compte principal.
 * @returns {{add: object[], principal: object|null, skipped: string[], settings: object|null, defaultName: string|null}}
 */
function planImport(existing, raw) {
  if (!raw || typeof raw !== 'object' || raw.tool !== 'claude-switcher' || raw.kind !== KIND || !Array.isArray(raw.accounts)) {
    throw new Error('Ce fichier n’est pas un export de Claude Switcher.');
  }
  const key = (a) => (a.email ? `e:${a.email.toLowerCase()}` : `n:${a.name.toLowerCase()}`);
  const seen = new Set(existing.filter((a) => a.id !== 'principal').map(key));
  const out = { add: [], principal: null, skipped: [], settings: null, defaultName: null };
  for (const r of raw.accounts.slice(0, 200)) {
    if (!r || typeof r !== 'object') continue;
    const a = {
      name: str(r.name, 60),
      email: str(r.email, 120),
      color: COLORS.includes(r.color) ? r.color : null,
      emoji: cleanEmoji(r.emoji),
      plan: PLANS.includes(r.plan) ? r.plan : '',
    };
    if (!a.name) continue;
    if (a.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email)) a.email = '';
    if (r.isDefault === true) out.defaultName = a.name;
    if (r.principal === true) {
      out.principal = a;
      continue;
    }
    if (seen.has(key(a))) {
      out.skipped.push(a.name);
      continue;
    }
    seen.add(key(a));
    out.add.push(a);
  }
  if (raw.settings && typeof raw.settings === 'object') {
    const s = {};
    for (const [k, v] of Object.entries(raw.settings)) if (!LOCAL_SETTINGS.has(k)) s[k] = v;
    out.settings = s;
  }
  return out;
}

module.exports = { buildExport, planImport, KIND };
