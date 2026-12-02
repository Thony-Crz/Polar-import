import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lireSaison, parserDuree } from '../src/format.mjs';

const saison = (...seances) => JSON.stringify({ version: 1, seances });
const erreurs = (...s) => { const r = lireSaison(saison(...s)); assert.equal(r.ok, false); return r.erreurs.join('\n'); };

test('parserDuree', () => {
  assert.equal(parserDuree('20:00'), 1200);
  assert.equal(parserDuree('01:00:00'), 3600);
  assert.equal(parserDuree('1:30:00'), 5400);
  assert.equal(parserDuree('99:59:59'), 359999);
  for (const v of ['00:00', '100:00:00', '20', '5:0', '00:60', 90, null]) assert.equal(parserDuree(v), null);
});

test('exemple de la spec', () => {
  const r = lireSaison(readFileSync(new URL('../exemples/exemple.json', import.meta.url), 'utf8'));
  assert.equal(r.ok, true);
  const [a, b, c] = r.seances;
  assert.deepEqual({ ...a, phases: undefined }, { index: 1, date: '2027-01-06', heure: '18:30', sportId: 1,
    nom: 'S1 mer - 8 x 1 min vite / 1 min trot', note: 'texte libre', type: 'PHASED',
    dureeS: null, distanceM: null, phases: undefined });
  assert.deepEqual(a.phases[0], { kind: 'phase', nom: 'Échauffement', dureeS: 1200, distanceM: null,
    zoneType: 'HEART_RATE_ZONES', zoneBas: 1, zoneHaut: 2 });
  assert.equal(a.phases[1].kind, 'repeat');
  assert.equal(a.phases[1].fois, 8);
  assert.deepEqual(a.phases[1].phases.map(p => [p.nom, p.zoneType, p.zoneBas]),
    [['Vite', 'HEART_RATE_ZONES', 4], ['Trot', 'NONE', null]]);
  assert.equal(a.phases[2].nom, 'Retour au calme');
  assert.deepEqual([b.type, b.sportId, b.dureeS, b.phases], ['VOLUME', 27, 3600, []]);
  assert.deepEqual([c.type, c.sportId, c.heure, c.dureeS, c.distanceM], ['FREE', 178, '18:00', null, null]);
});

test('noms automatiques dans une répétition, zones et type_zones', () => {
  const r = lireSaison(saison({ date: '2027-03-01', nom: 'x', phases: [
    { repeter: 3, phases: [{ distance_m: 1000, zones: 4, type_zones: 'allure' }, { duree: '02:00' }] },
    { duree: '10:00' }] }));
  assert.equal(r.ok, true);
  const [rep, fin] = r.seances[0].phases;
  assert.deepEqual(rep.phases[0], { kind: 'phase', nom: 'Effort', dureeS: null, distanceM: 1000,
    zoneType: 'SPEED_ZONES', zoneBas: 4, zoneHaut: 4 });
  assert.equal(rep.phases[1].nom, 'Récup');
  assert.equal(fin.nom, 'Retour au calme');
});

test('BOM accepté, JSON invalide signalé', () => {
  assert.equal(lireSaison('\uFEFF' + saison({ date: '2027-03-01', nom: 'x' })).ok, true);
  assert.match(lireSaison('{').erreurs[0], /^Fichier JSON invalide/);
});

test('erreurs de séance', () => {
  const base = { date: '2027-03-01', nom: 'x' };
  assert.match(erreurs({ ...base, date: '2027-02-30' }), /Séance 1 .*date/);
  assert.match(erreurs({ ...base, heure: '24:00' }), /heure/);
  assert.match(erreurs({ ...base, sport: 'natation' }), /sport inconnu « natation »/);
  assert.match(erreurs({ ...base, nom: 'a'.repeat(46) }), /45/);
  assert.match(erreurs({ ...base, nom: '' }), /nom/);
  assert.match(erreurs({ ...base, note: 'a'.repeat(501) }), /500/);
  assert.match(erreurs({ ...base, 'durée': '01:00:00' }), /champ inconnu « durée »/);
  assert.match(erreurs({ ...base, duree: '01:00:00', distance_m: 5000 }), /duree.*distance_m/);
  assert.match(erreurs({ ...base, duree: '01:00:00', phases: [{ duree: '10:00' }] }), /phases/);
  assert.match(erreurs({ ...base, phases: [] }), /phases/);
  assert.match(erreurs(base, { ...base, nom: 'y' }), /séances 1 et 2/i);
});

test('erreurs de phase', () => {
  const s = (...phases) => ({ date: '2027-03-01', nom: 'x', phases });
  assert.match(erreurs(s({ duree: '10:00', zone: 2 })), /champ inconnu « zone »/);
  assert.match(erreurs(s({ duree: '10:00', distance_m: 1000 })), /duree.*distance_m/);
  assert.match(erreurs(s({})), /duree.*distance_m/);
  assert.match(erreurs(s({ duree: '10:00', zones: [3, 2] })), /zones/);
  assert.match(erreurs(s({ duree: '10:00', zones: 6 })), /zones/);
  assert.match(erreurs(s({ duree: '10:00', type_zones: 'allure' })), /type_zones/);
  assert.match(erreurs(s({ duree: '10:00', nom: 'a'.repeat(46) })), /45/);
  assert.match(erreurs(s({ distance_m: 9999001 })), /distance_m/);
  assert.match(erreurs(s({ repeter: 1, phases: [{ duree: '01:00' }] })), /repeter/);
  assert.match(erreurs(s({ repeter: 2 })), /phases/);
  assert.match(erreurs(s({ repeter: 2, phases: [{ repeter: 2, phases: [{ duree: '01:00' }] }] })), /un seul niveau/);
  assert.match(erreurs(s(...Array.from({ length: 21 }, () => ({ duree: '01:00' })))), /20/);
  assert.match(erreurs(s({ repeter: 99, phases: [{ duree: '01:00' }, { duree: '01:00' }, { duree: '01:00' }] })), /200/);
});

test('toutes les erreurs sont remontées', () => {
  const r = lireSaison(saison({ date: 'x', nom: 'a' }, { date: '2027-03-01' }));
  assert.equal(r.erreurs.length, 2);
  assert.match(r.erreurs[1], /^Séance 2 /);
});

test('version', () => {
  assert.match(lireSaison(JSON.stringify({ version: 2, seances: [] })).erreurs[0], /version/);
  assert.match(lireSaison(JSON.stringify({ version: 1, seances: [], extra: 1 })).erreurs[0], /champ inconnu « extra »/);
});

const avecNom = (nom, extra = {}) => ({ date: '2027-01-06', nom, ...extra });
test('noms : espaces de bord, caractères de contrôle et doubles espaces refusés (séance et phase)', () => {
  assert.match(erreurs(avecNom(' A')), /nom commence ou finit par une espace/);
  assert.match(erreurs(avecNom('A ')), /nom commence ou finit par une espace/);
  assert.match(erreurs(avecNom('A\nB')), /nom contient un caractère de contrôle/);
  assert.match(erreurs(avecNom('A\tB')), /nom contient un caractère de contrôle/);
  assert.match(erreurs(avecNom('A\n')), /nom contient un caractère de contrôle/);
  assert.match(erreurs(avecNom('A  B')), /nom contient deux espaces consécutifs/);
  assert.match(erreurs(avecNom('A', { phases: [{ duree: '10:00', nom: 'x  y' }] })), /phase 1 : nom contient deux espaces consécutifs/);
  assert.match(erreurs(avecNom('A', { phases: [{ duree: '10:00', nom: 'x\ny' }] })), /phase 1 : nom contient un caractère de contrôle/);
  assert.match(erreurs(avecNom('A', { phases: [{ duree: '10:00', nom: ' x' }] })), /phase 1 : nom commence ou finit par une espace/);
  assert.equal(lireSaison(saison(avecNom('A B - 8 x 1\u00a0min'))).ok, true);
});
test('distance_m doit être entière (séance et phase)', () => {
  assert.match(erreurs(avecNom('A', { distance_m: 1000.5 })), /distance_m invalide « 1000.5 »/);
  assert.match(erreurs(avecNom('A', { phases: [{ distance_m: 10.5 }] })), /phase 1 : distance_m invalide/);
  assert.equal(lireSaison(saison(avecNom('A', { distance_m: 1000 }))).ok, true);
});
test('une saison de plus de 731 jours est refusée', () => {
  const ok = lireSaison(saison(avecNom('A'), { date: '2029-01-06', nom: 'B' }));
  assert.equal(ok.ok, true);
  const ko = lireSaison(saison(avecNom('A'), { date: '2029-01-07', nom: 'B' }));
  assert.equal(ko.ok, false);
  assert.deepEqual(ko.erreurs, ['La saison s\'étend sur plus de deux ans (du 2027-01-06 au 2029-01-07) : vérifie les années.']);
  assert.equal(lireSaison(saison(avecNom('A'), { date: '2072-01-06', nom: 'B' })).ok, false);
});
test('un BOM UTF-8 en tête est toléré', () => {
  assert.equal(lireSaison(String.fromCharCode(0xFEFF) + saison(avecNom('A'))).ok, true);
});
