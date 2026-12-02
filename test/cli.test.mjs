import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../polar-import.mjs', import.meta.url));
const lancer = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
const dossier = mkdtempSync(join(tmpdir(), 'polar-import-cli-'));
const fichier = (nom, contenu) => { const p = join(dossier, nom); writeFileSync(p, contenu); return p; };

test('verifier sur l\'exemple', () => {
  const r = lancer('verifier', fileURLToPath(new URL('../exemples/exemple.json', import.meta.url)));
  assert.equal(r.status, 0);
  assert.match(r.stdout, /3 séances du 2027-01-06 au 2027-01-10 \(1 à phases, 1 simples, 1 libres\)/);
});
test('fichier absent', () => {
  const r = lancer('verifier', join(dossier, 'absent.json'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Fichier introuvable/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
});
test('fichier invalide : importer ne lance pas Chrome', () => {
  const r = lancer('importer', fichier('ko.json', '{"version":1,"seances":[{"date":"x","nom":"a"}]}'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Séance 1 /);
  assert.match(r.stderr, /1 erreur\(s\)\. Rien n'a été envoyé\./);
});
test('usage', () => {
  assert.equal(lancer().status, 2);
  assert.equal(lancer('inconnu', 'x').status, 2);
});
test('un fichier commençant par un BOM passe verifier', () => {
  const r = lancer('verifier', fichier('bom.json', '\uFEFF{"version":1,"seances":[{"date":"2027-02-01","nom":"A","duree":"30:00"}]}'));
  assert.equal(r.status, 0);
  assert.match(r.stdout, /1 séance du 2027-02-01 au 2027-02-01 \(0 à phases, 1 simples, 0 libres\)/);
});
test('verifier sur un fichier invalide affiche toutes les erreurs', () => {
  const r = lancer('verifier', fichier('ko2.json', '{"version":1,"seances":[{"date":"x","nom":"a"},{"date":"2027-01-01"}]}'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Séance 1 /);
  assert.match(r.stderr, /Séance 2 /);
  assert.match(r.stderr, /2 erreur\(s\)\. Rien n'a été envoyé\./);
  assert.equal(r.stdout, '');
});
test('importer sans fichier : code 2 et aide', () => {
  const r = lancer('importer');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /Usage/);
});
test('option inconnue : code 2', () => {
  assert.equal(lancer('verifier', 'x.json', '--oui').status, 2);
  assert.equal(lancer('importer', 'x.json', '--oui').status, 2);
  assert.equal(lancer('supprimer', 'x.json', '--simulation').status, 2);
});

test('verifier affiche la durée planifiée sur une seconde ligne', () => {
  const r = lancer('verifier', fileURLToPath(new URL('../exemples/exemple.json', import.meta.url)));
  const lignes = r.stdout.trim().split(/\r?\n/);
  assert.equal(lignes.length, 2);
  assert.equal(lignes[1], 'Durée planifiée : 1 h 46');
});
test('verifier sans aucune durée : tiret', () => {
  const r = lancer('verifier', fichier('libre.json', '{"version":1,"seances":[{"date":"2027-02-01","nom":"A"}]}'));
  assert.equal(r.stdout.trim().split(/\r?\n/)[1], 'Durée planifiée : —');
});
test('un fichier UTF-16 est signalé', () => {
  const json = '{"version":1,"seances":[{"date":"2027-02-01","nom":"A"}]}';
  const le = Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(json, 'utf16le')]);
  const be = Buffer.from(le); be.swap16(); // FE FF puis UTF-16 big-endian
  for (const [nom, octets] of [['le.json', le], ['be.json', be]]) {
    const r = lancer('verifier', fichier(nom, octets));
    assert.equal(r.status, 1);
    assert.equal(r.stderr.trim(), 'Le fichier est encodé en UTF-16 : enregistre-le en UTF-8.');
  }
});
test('Chrome qui s\'arrête au démarrage : message complet, code 1', () => {
  // node.exe tient lieu de « Chrome » : il rejette les options de débogage et se termine aussitôt.
  const profil = mkdtempSync(join(tmpdir(), 'polar-import-profil-'));
  const r = spawnSync(process.execPath, [cli, 'importer', fichier('ok.json', '{"version":1,"seances":[{"date":"2027-02-01","nom":"A"}]}')],
    { encoding: 'utf8', env: { ...process.env, POLAR_IMPORT_CHROME: process.execPath, LOCALAPPDATA: profil } });
  assert.equal(r.status, 1);
  assert.equal(r.stderr.trim(),
    'Chrome s\'est arrêté au démarrage. Une fenêtre Chrome de polar-import est peut-être déjà ouverte : ferme-la puis relance.');
});
