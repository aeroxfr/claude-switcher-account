'use strict';
/** Crée un dossier de données de démonstration pour les aperçus : node dev/seed-preview.js <dossier> */
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const root = process.argv[2];
if (!root) throw new Error('Usage : node dev/seed-preview.js <dossier>');
const H = 3600e3;
const now = Date.now();
fs.mkdirSync(path.join(root, 'profiles'), { recursive: true });
const accounts = [
  { id: 'principal', name: 'Travail', email: 'moi@entreprise.com', plan: 'max5', color: '#6366f1', createdAt: 1 },
  { id: 'p-1a2b3c4d', name: 'Perso', email: 'moi@exemple.com', plan: 'pro', color: '#10b981', createdAt: 2 },
  { id: 'p-5e6f7a8b', name: 'Client Démo', email: 'demo@client.fr', plan: 'max20', color: '#f59e0b', createdAt: 3 },
  { id: 'p-9c0d1e2f', name: 'Équipe R&D', email: '', plan: 'team', color: '#ec4899', createdAt: 4 },
];
fs.writeFileSync(path.join(root, 'accounts.json'), JSON.stringify({ version: 1, settingsVersion: 2, defaultId: 'p-1a2b3c4d', accounts, settings: {} }, null, 2));
const profile = (id, samples, signed = true) => {
  const dir = path.join(root, 'profiles', id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '.claude-switcher.json'), JSON.stringify({ tool: 'claude-switcher', id }));
  if (!signed) return;
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ lastKnownAccountUuid: `uuid-${id}` }));
  const db = new DatabaseSync(path.join(dir, 'Cookies'));
  db.exec('CREATE TABLE cookies (host_key TEXT, name TEXT, expires_utc INTEGER)');
  db.prepare('INSERT INTO cookies VALUES (?, ?, ?)').run('.claude.ai', 'sessionKey', (now + 25 * 24 * H + 11644473600000) * 1000);
  db.close();
  fs.writeFileSync(path.join(dir, 'plan-usage-history.json'), JSON.stringify({ version: 2, samples }));
};
const s = (dt, fh, sd) => ({ t: now - dt, org: 'org', u: { fh, sd } });
profile('p-1a2b3c4d', [s(80 * H, 0, 60), s(76 * H, 0, 2), s(3 * H, 0, 35), s(2 * H, 20, 37), s(1 * H, 51, 39), s(0.1 * H, 72, 41)]);
profile('p-5e6f7a8b', [s(150 * H, 10, 88), s(30 * H, 0, 90), s(20 * H, 0, 93)]);
profile('p-9c0d1e2f', [], false);
console.log('ok', root);
