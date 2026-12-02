import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lireSaison } from '../src/format.mjs';
import { versCorpsFlow, hms } from '../src/flow-payload.mjs';

const [phased, volume, libre] = lireSaison(
  readFileSync(new URL('../exemples/exemple.json', import.meta.url), 'utf8')).seances;
const feuille = (name, duration, intensityType, lowerZone, upperZone) => ({ phaseType: 'PHASE', name,
  phaseChangeType: 'AUTOMATIC', goalType: 'DURATION', distance: null, duration, intensityType, lowerZone, upperZone });

test('hms', () => { assert.equal(hms(1200), '00:20:00'); assert.equal(hms(359999), '99:59:59'); });

test('séance à phases', () => {
  assert.deepEqual(versCorpsFlow(phased), {
    type: 'PHASED', name: 'S1 mer - 8 x 1 min vite / 1 min trot', description: 'texte libre',
    datetime: '2027-01-06T18:30',
    exerciseTargets: [{ sportId: 1, distance: null, calories: null, duration: null, id: null, phases: [
      feuille('Échauffement', '00:20:00', 'HEART_RATE_ZONES', 1, 2),
      { phaseType: 'REPEAT', repeatCount: 8, phases: [
        feuille('Vite', '00:01:00', 'HEART_RATE_ZONES', 4, 5),
        feuille('Trot', '00:01:00', 'NONE', null, null) ] },
      feuille('Retour au calme', '00:10:00', 'HEART_RATE_ZONES', 1, 2) ] }] });
});

test('objectif simple en durée', () => {
  assert.deepEqual(versCorpsFlow(volume), { type: 'VOLUME', name: 'S1 sam - 1h EF', description: '',
    datetime: '2027-01-09T09:00',
    exerciseTargets: [{ sportId: 27, distance: null, calories: null, duration: '01:00:00', id: null, phases: [] }] });
});

test('objectif simple en distance', () => {
  const corps = versCorpsFlow({ ...volume, dureeS: null, distanceM: 5000 });
  assert.deepEqual([corps.exerciseTargets[0].distance, corps.exerciseTargets[0].duration], [5000, null]);
});

test('séance libre', () => {
  const corps = versCorpsFlow(libre);
  assert.equal(corps.type, 'FREE');
  assert.deepEqual(corps.exerciseTargets, [{ sportId: 178, distance: null, calories: null, duration: null, id: null, phases: [] }]);
});

test('phase en distance', () => {
  const s = lireSaison(JSON.stringify({ version: 1, seances: [{ date: '2027-03-01', nom: 'x',
    phases: [{ distance_m: 1000, zones: 4, type_zones: 'allure' }] }] })).seances[0];
  assert.deepEqual(versCorpsFlow(s).exerciseTargets[0].phases[0], { phaseType: 'PHASE', name: 'Bloc',
    phaseChangeType: 'AUTOMATIC', goalType: 'DISTANCE', distance: 1000, duration: null,
    intensityType: 'SPEED_ZONES', lowerZone: 4, upperZone: 4 });
});
