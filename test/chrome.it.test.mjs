// réseau et Chrome requis : POLAR_IMPORT_IT=1 node --test test/chrome.it.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lancerChrome } from '../src/chrome.mjs';

test('http passe par la page Flow', { skip: !process.env.POLAR_IMPORT_IT }, async () => {
  const chrome = await lancerChrome({ profil: mkdtempSync(join(tmpdir(), 'polar-import-')), sansFenetre: true, url: 'https://flow.polar.com/login' });
  try {
    let r; for (let i = 0; i < 30 && !(r?.status === 200); i++) { r = await chrome.http('GET', '/api/sports/sports'); await new Promise(f => setTimeout(f, 500)); }
    assert.equal(r.status, 200);
    assert.equal(JSON.parse(r.texte)['1'], 'RUNNING');
  } finally { await chrome.fermer(); }
});
