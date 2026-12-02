import test from 'node:test';
import assert from 'node:assert/strict';
import { executerImport, executerSuppression } from '../src/commandes.mjs';
import { SessionExpiree } from '../src/flow-client.mjs';
import { NavigateurFerme } from '../src/chrome.mjs';

const s = (date, nom) => ({ index: 1, date, heure: '18:30', sportId: 1, nom, note: '', type: 'FREE',
  dureeS: null, distanceM: null, phases: [] });
const seances = [s('2027-01-06', 'A'), s('2027-01-08', 'B'), s('2027-01-13', 'C')];
const client = (surCreation, existants = []) => { const crees = []; return { crees, supprimes: [],
  estConnecte: async () => true,
  listerObjectifs: async (d, f) => { assert.deepEqual([d, f], ['2027-01-06', '2027-01-13']); return existants; },
  creerObjectif: async (corps) => { crees.push(corps.name); return surCreation(corps, crees.length); },
  supprimerObjectif: async function (id) { this.supprimes.push(id); return { ok: true }; } }; };
const base = { seances, pauseMs: 0, journal: () => {} };

test('import : crée, saute les présentes, continue après un échec', async () => {
  const c = client((corps) => corps.name === 'B' ? { ok: false, raison: 'créneau déjà occupé par une autre séance' } : { ok: true, id: 5 },
    [{ id: 7, nom: 'A', date: '2027-01-06', heure: '18:30' }]);
  const b = await executerImport({ ...base, client: c });
  assert.deepEqual(c.crees, ['B', 'C']);
  assert.deepEqual(b.dejaPresentes.map(x => x.nom), ['A']);
  assert.deepEqual(b.echecs.map(e => [e.seance.nom, e.raison]), [['B', 'créneau déjà occupé par une autre séance']]);
  assert.deepEqual(b.creees.map(x => [x.seance.nom, x.id]), [['C', 5]]);
  assert.equal(b.interrompu, null);
});

test('simulation : rien envoyé', async () => {
  const c = client(() => { throw new Error('ne doit pas être appelé'); });
  const lignes = [];
  const b = await executerImport({ ...base, client: c, simulation: true, journal: l => lignes.push(l) });
  assert.deepEqual([b.creees.length, c.crees.length], [0, 0]);
  assert.equal(lignes.filter(l => /2027-01-/.test(l)).length, 3);
});

test('session expirée : attend puis retente la même séance', async () => {
  const c = client((corps, n) => { if (n === 2) throw new SessionExpiree(); return { ok: true, id: n }; });
  const b = await executerImport({ ...base, client: c });
  assert.deepEqual(c.crees, ['A', 'B', 'B', 'C']);
  assert.equal(b.creees.length, 3);
});

test('Chrome fermé : arrêt propre avec bilan partiel', async () => {
  const c = client((corps, n) => { if (n === 2) throw new NavigateurFerme(); return { ok: true, id: n }; });
  const b = await executerImport({ ...base, client: c });
  assert.equal(b.creees.length, 1);
  assert.equal(b.interrompu, 'la fenêtre Chrome a été fermée');
});

test('suppression : confirmation puis suppression des seules correspondances', async () => {
  const existants = [{ id: 7, nom: 'A', date: '2027-01-06', heure: '18:30' }, { id: 9, nom: 'Z', date: '2027-01-08', heure: '18:30' }];
  const c = client(null, existants);
  assert.deepEqual(await executerSuppression({ ...base, client: c, confirmer: async () => false }),
    { supprimees: 0, echecs: [], annule: true, interrompu: null });
  const r = await executerSuppression({ ...base, client: c, confirmer: async (n) => n === 1 });
  assert.deepEqual([r.supprimees, c.supprimes], [1, [7]]);
});

test('import : connexion non rétablie, bilan partiel conservé', async () => {
  const c = client((corps, n) => { if (n === 2) throw new SessionExpiree(); return { ok: true, id: n }; });
  c.estConnecte = async () => false;
  const b = await executerImport({ ...base, client: c, delaiMs: 20, intervalleMs: 5 });
  assert.equal(b.creees.length, 1);
  assert.equal(b.interrompu, 'connexion à Polar Flow non rétablie');
});

test('suppression : Chrome fermé en cours de route', async () => {
  const existants = [{ id: 7, nom: 'A', date: '2027-01-06', heure: '18:30' }, { id: 8, nom: 'B', date: '2027-01-08', heure: '18:30' }];
  const c = client(null, existants);
  c.supprimerObjectif = async (id) => { if (id === 8) throw new NavigateurFerme(); return { ok: true }; };
  const r = await executerSuppression({ ...base, client: c, confirmer: async () => true });
  assert.equal(r.supprimees, 1);
  assert.equal(r.interrompu, 'la fenêtre Chrome a été fermée');
});
