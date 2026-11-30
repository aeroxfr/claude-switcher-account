'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const i18n = require('../src/renderer/i18n');

test('chaque texte traduisible de l’interface a sa version anglaise', () => {
  const missing = [];
  for (const f of ['src/main.js', 'src/renderer/app.js']) {
    const s = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    const re = /\bt\(\s*('((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g;
    let m;
    while ((m = re.exec(s))) {
      const key = m[2] !== undefined ? m[2] : m[3];
      if (!Object.prototype.hasOwnProperty.call(i18n.EN, key)) missing.push(`${f}: ${key}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('variables et repli sur le français', () => {
  assert.equal(i18n.translate('en', 'Retirer « {name} » ?', { name: 'Perso' }), 'Remove “Perso”?');
  assert.equal(i18n.translate('fr', 'Retirer « {name} » ?', { name: 'Perso' }), 'Retirer « Perso » ?');
  assert.equal(i18n.translate('en', 'texte inconnu {x}', { x: 1 }), 'texte inconnu 1');
});
