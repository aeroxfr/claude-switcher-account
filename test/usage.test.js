'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const u = require('../src/usage');

const H = 3600 * 1000;
const s = (t, fh, sd, org = 'o') => ({ t, org, u: { fh, sd } });

test('remise à zéro 5 h : début de la fenêtre + 5 h', () => {
  const t0 = 1_000_000_000_000;
  const samples = [s(t0, 0, 10), s(t0 + 0.5 * H, 12, 11), s(t0 + 1 * H, 30, 12), s(t0 + 2 * H, 55, 14)];
  const r = u.summarize(samples, t0 + 2 * H);
  assert.equal(r.fiveHour, 55);
  assert.equal(r.fiveHourResetAt, t0 + 0.5 * H + 5 * H);
});

test('remise à zéro 5 h : aucune fenêtre active ou déjà passée', () => {
  const t0 = 1_000_000_000_000;
  assert.equal(u.summarize([s(t0, 40, 10), s(t0 + H, 0, 10)], t0 + H).fiveHourResetAt, null);
  assert.equal(u.summarize([s(t0, 40, 10)], t0 + 6 * H).fiveHourResetAt, null);
});

test('remise à zéro hebdomadaire : chute nette + 7 jours, ramenée dans le futur', () => {
  const t0 = 1_000_000_000_000;
  const samples = [s(t0, 0, 62), s(t0 + 2 * H, 0, 1), s(t0 + 30 * H, 10, 14)];
  const r = u.summarize(samples, t0 + 30 * H);
  assert.equal(r.weeklyResetAt, t0 + H + u.WEEK);
  const later = u.summarize(samples, t0 + 9 * 24 * H);
  assert.equal(later.weeklyResetAt, t0 + H + 2 * u.WEEK);
  assert.equal(u.summarize([s(t0, 0, 5), s(t0 + H, 0, 9)], t0 + H).weeklyResetAt, null);
});

test('seule la dernière organisation compte', () => {
  const r = u.summarize([s(1, 90, 90, 'a'), s(3, 10, 20, 'b'), s(2, 80, 80, 'a')], 5);
  assert.equal(r.fiveHour, 10);
});

test('compte le moins utilisé et paliers d’alerte', () => {
  const acc = [
    { id: 'a', usage: { fiveHour: 10, weekly: 70 } },
    { id: 'b', usage: { fiveHour: 40, weekly: 20 } },
    { id: 'c', usage: null },
  ];
  assert.equal(u.leastUsed(acc).id, 'b');
  assert.equal(u.leastUsed([{ id: 'c', usage: null }]), null);
  assert.deepEqual([u.alertLevel(79), u.alertLevel(80), u.alertLevel(97), u.alertLevel(null)], [0, 80, 95, 0]);
});
