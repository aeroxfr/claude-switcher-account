'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildExport, planImport } = require('../src/transfer');
const { normalize, cleanEmoji } = require('../src/store');

const data = normalize({
  defaultId: 'p-aaaaaaaa',
  accounts: [
    { id: 'principal', name: 'Travail', email: 'w@ex.com', color: '#6366f1', plan: 'max5' },
    { id: 'p-aaaaaaaa', name: 'Perso', email: 'me@ex.com', color: '#10b981', plan: 'pro', emoji: '🏠' },
    { id: 'p-bbbbbbbb', name: 'Démo', email: '', color: '#f59e0b' },
  ],
  settings: { claudePath: '/Applications/Claude.app', launchAtLogin: true, usageAlerts: false },
});

test('export : métadonnées et réglages, sans ce qui est propre à la machine', () => {
  const e = buildExport(data, 0);
  assert.equal(e.kind, 'claude-switcher-accounts');
  assert.equal(e.accounts.length, 3);
  assert.equal(e.accounts[0].principal, true);
  assert.equal(e.accounts[1].isDefault, true);
  assert.equal(e.accounts[1].emoji, '🏠');
  assert.equal(e.settings.usageAlerts, false);
  assert.ok(!('claudePath' in e.settings) && !('launchAtLogin' in e.settings));
  assert.ok(!JSON.stringify(e).includes('p-aaaaaaaa'));
});

test('import : ajoute les nouveaux, ignore les présents (e-mail ou nom), met à jour le principal', () => {
  const e = buildExport(data, 0);
  e.accounts.push({ name: 'Client', email: 'c@ex.com', color: '#nope', plan: 'bogus', emoji: 'ab' });
  e.settings.claudePath = '/evil';
  const existing = [
    { id: 'principal', name: 'Compte principal', email: '' },
    { id: 'p-cccccccc', name: 'Autre nom', email: 'ME@ex.com' },
  ];
  const p = planImport(existing, e);
  assert.deepEqual(p.add.map((a) => a.name), ['Démo', 'Client']);
  assert.deepEqual(p.skipped, ['Perso']);
  assert.equal(p.principal.name, 'Travail');
  assert.equal(p.defaultName, 'Perso');
  assert.deepEqual(p.add[1], { name: 'Client', email: 'c@ex.com', color: null, emoji: '', plan: '' });
  assert.ok(!('claudePath' in p.settings));
  assert.throws(() => planImport(existing, { tool: 'x' }));
});

test('emoji : un seul graphème pictographique', () => {
  assert.equal(cleanEmoji(' 🚀 '), '🚀');
  assert.equal(cleanEmoji('👩‍💻'), '👩‍💻');
  assert.equal(cleanEmoji('🇫🇷'), '🇫🇷');
  assert.equal(cleanEmoji('🚀🚀'), '');
  assert.equal(cleanEmoji('A'), '');
  assert.equal(cleanEmoji(42), '');
});
