import test from 'node:test';
import assert from 'node:assert/strict';
import { planifier, aSupprimer } from '../src/plan.mjs';

const s = (date, heure, nom) => ({ date, heure, nom });
const fichier = [s('2027-01-06', '18:30', 'A'), s('2027-01-08', '18:30', 'B'), s('2027-01-10', '18:30', 'C')];
const agenda = [{ id: 7, ...s('2027-01-06', '18:30', 'A') }, { id: 9, ...s('2027-01-08', '18:30', 'Autre') }];

test('planifier : à créer, déjà présentes, créneaux occupés', () => {
  assert.deepEqual(planifier(fichier, agenda), {
    aCreer: [fichier[2]],
    dejaPresentes: [fichier[0]],
    creneauxOccupes: [{ seance: fichier[1], occupePar: 'Autre' }],
  });
});
test('planifier compare les noms après normalisation des espaces et NFC', () => {
  const nfd = 'Été'.normalize('NFD');
  assert.notEqual(nfd, 'Été');
  const r = planifier([s('2027-01-06', '18:30', 'Mon  séance'), s('2027-01-08', '18:30', nfd), s('2027-01-10', '18:30', 'Autre')],
    [{ id: 1, ...s('2027-01-06', '18:30', ' Mon séance  \t') }, { id: 2, ...s('2027-01-08', '18:30', 'Été') },
      { id: 3, ...s('2027-01-10', '18:30', 'Eté') }]);
  assert.deepEqual(r.dejaPresentes.map((x) => x.nom), ['Mon  séance', nfd]);
  assert.deepEqual(r.creneauxOccupes.map((x) => x.seance.nom), ['Autre']);
});
test('aSupprimer ne touche que ce qui correspond au fichier', () => {
  assert.deepEqual(aSupprimer(fichier, agenda), [agenda[0]]);
});
test('aSupprimer normalise aussi les noms', () => {
  const o = { id: 3, ...s('2027-01-06', '18:30', 'A  ') };
  assert.deepEqual(aSupprimer(fichier, [o]), [o]);
});
