import test from 'node:test';
import assert from 'node:assert/strict';
import { resumeFichier, bilanImport, bilanSuppression, ligneInterruption, dureePlanifieeS, ligneDureePlanifiee } from '../src/affichage.mjs';

const s = (date, type) => ({ date, heure: '18:00', nom: 'N', type });

test('resumeFichier compte les types et la période', () => {
  const t = resumeFichier([s('2027-01-10', 'FREE'), s('2027-01-06', 'PHASED'), s('2027-01-09', 'VOLUME')]);
  assert.equal(t, '3 séances du 2027-01-06 au 2027-01-10 (1 à phases, 1 simples, 1 libres)');
});
test('resumeFichier au singulier', () => {
  assert.match(resumeFichier([s('2027-01-06', 'FREE')]), /^1 séance du /);
});
test('bilanImport liste les échecs', () => {
  const l = bilanImport({ creees: [1, 2], dejaPresentes: [1], echecs: [{ seance: s('2027-01-06', 'FREE'), raison: 'refus' }] }, false);
  assert.deepEqual(l, ['Créées : 2 · Déjà présentes : 1 · Échecs : 1', '✗ 2027-01-06 18:00 N : refus']);
});
test('bilanImport en simulation', () => {
  const l = bilanImport({ creees: [], dejaPresentes: [1], creneauxOccupes: [1, 2], echecs: [] }, true, 4);
  assert.deepEqual(l, ['Seraient créées : 4 · Déjà présentes : 1 · Créneaux occupés : 2']);
});
test('bilanSuppression', () => {
  const l = bilanSuppression({ supprimees: 2, echecs: [{ objectif: s('2027-01-06'), raison: 'x' }], annule: false });
  assert.deepEqual(l, ['Supprimées : 2 · Échecs : 1', '✗ 2027-01-06 18:00 N : x']);
});
test('ligneInterruption', () => {
  assert.equal(ligneInterruption('Import', 'raison'), 'Import interrompu : raison.');
  assert.equal(ligneInterruption('Suppression', 'raison'), 'Suppression interrompue : raison.');
});

const phase = (dureeS, distanceM = null) => ({ kind: 'phase', dureeS, distanceM });
test('dureePlanifieeS : phases déroulées, distances ignorées, séances simples, libres', () => {
  const seances = [
    { type: 'PHASED', phases: [phase(1200), { kind: 'repeat', fois: 8, phases: [phase(60), phase(60)] }, phase(null, 500), phase(600)] },
    { type: 'VOLUME', dureeS: 3600, distanceM: null, phases: [] },
    { type: 'VOLUME', dureeS: null, distanceM: 10000, phases: [] },
    { type: 'FREE', dureeS: null, distanceM: null, phases: [] },
  ];
  assert.equal(dureePlanifieeS(seances), 1200 + 960 + 600 + 3600);
  assert.equal(ligneDureePlanifiee(seances), 'Durée planifiée : 1 h 46');
});
test('ligneDureePlanifiee : arrondi à la minute et rien à compter', () => {
  assert.equal(ligneDureePlanifiee([{ type: 'VOLUME', dureeS: 3599, phases: [] }]), 'Durée planifiée : 1 h 00');
  assert.equal(ligneDureePlanifiee([{ type: 'VOLUME', dureeS: 300, phases: [] }]), 'Durée planifiée : 0 h 05');
  assert.equal(ligneDureePlanifiee([{ type: 'FREE', dureeS: null, phases: [] }, { type: 'VOLUME', dureeS: null, distanceM: 5, phases: [] }]), 'Durée planifiée : —');
});
