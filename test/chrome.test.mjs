import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expression, NavigateurFerme, trouverChrome } from '../src/chrome.mjs';

const racine = mkdtempSync(join(tmpdir(), 'polar-import-chrome-'));
const fauxChrome = (base) => {
  const dossier = join(base, 'Google', 'Chrome', 'Application');
  mkdirSync(dossier, { recursive: true });
  const chemin = join(dossier, 'chrome.exe');
  writeFileSync(chemin, '');
  return chemin;
};

test('trouverChrome : POLAR_IMPORT_CHROME prime', () => {
  const perso = join(racine, 'perso.exe');
  writeFileSync(perso, '');
  const dansPF = fauxChrome(join(racine, 'pf'));
  assert.equal(trouverChrome({ POLAR_IMPORT_CHROME: perso, ProgramFiles: join(racine, 'pf') }), perso);
  assert.equal(trouverChrome({ ProgramFiles: join(racine, 'pf') }), dansPF);
});

test('trouverChrome : ordre des dossiers, candidats inexistants ignorés', () => {
  const x86 = fauxChrome(join(racine, 'x86'));
  const pf = fauxChrome(join(racine, 'pf'));
  const local = fauxChrome(join(racine, 'local'));
  const env = { POLAR_IMPORT_CHROME: join(racine, 'absent.exe'), 'ProgramFiles(x86)': join(racine, 'x86'),
    ProgramFiles: join(racine, 'pf'), LOCALAPPDATA: join(racine, 'local') };
  assert.equal(trouverChrome(env), x86);
  assert.equal(trouverChrome({ ...env, 'ProgramFiles(x86)': join(racine, 'vide') }), pf);
  assert.equal(trouverChrome({ LOCALAPPDATA: join(racine, 'local') }), local);
});

test('trouverChrome : introuvable', () => {
  assert.throws(() => trouverChrome({}), /Chrome introuvable\. Indique son chemin dans la variable POLAR_IMPORT_CHROME\./);
});

test('expression : méthode, chemin et corps passent par JSON.stringify', () => {
  const chemin = '/api/x?a="b"&c=\'d\'';
  const corps = { name: 'a"b\'c`${x}\n', n: 1 };
  const e = expression('POST', chemin, corps);
  const init = { method: 'POST', credentials: 'same-origin',
    headers: { 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/json' }, body: JSON.stringify(corps) };
  assert.ok(e.startsWith(`fetch(${JSON.stringify(chemin)}, ${JSON.stringify(init)})`));
  assert.ok(e.endsWith('.then(async (r) => ({ status: r.status, texte: await r.text() }))'));
});

test('expression : sans corps, ni body ni Content-Type', () => {
  const e = expression('GET', '/x');
  assert.ok(!e.includes('"body"'));
  assert.ok(!e.includes('Content-Type'));
  assert.ok(e.includes('"X-Requested-With":"XMLHttpRequest"'));
});

test('NavigateurFerme porte son nom', () => {
  assert.equal(new NavigateurFerme().name, 'NavigateurFerme');
});
