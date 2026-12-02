import test from 'node:test';
import assert from 'node:assert/strict';
import { attendreConnexion, executerImport, executerSuppression } from '../src/commandes.mjs';
import { SessionExpiree } from '../src/flow-client.mjs';
import { NavigateurFerme } from '../src/chrome.mjs';

const s = (date, nom) => ({ index: 1, date, heure: '18:30', sportId: 1, nom, note: '', type: 'FREE',
  dureeS: null, distanceM: null, phases: [] });
const seances = [s('2027-01-06', 'A'), s('2027-01-08', 'B'), s('2027-01-13', 'C')];
const client = (surCreation, existants = []) => { const crees = []; return { crees, supprimes: [],
  estConnecte: async () => true,
  listerObjectifs: async () => existants,
  creerObjectif: async (corps) => { crees.push(corps.name); return surCreation(corps, crees.length); },
  supprimerObjectif: async () => ({ ok: true }) }; };
const base = { seances, pauseMs: 0, journal: () => {}, delaiMessageMs: 0 };
const FERME = 'la fenêtre Chrome a été fermée';

test('attendreConnexion : pas de message au premier échec, un seul message après le délai', async () => {
  let n = 0;
  const lignes = [];
  await attendreConnexion({ estConnecte: async () => ++n > 5 }, { journal: (l) => lignes.push(l), intervalleMs: 5, delaiMessageMs: 15 });
  assert.equal(lignes.length, 1);
  assert.equal(lignes[0], 'Connecte-toi à Polar Flow dans la fenêtre Chrome qui vient de s\'ouvrir… (l\'opération reprendra toute seule)');
  const peu = [];
  let m = 0;
  await attendreConnexion({ estConnecte: async () => ++m > 1 }, { journal: (l) => peu.push(l), intervalleMs: 1, delaiMessageMs: 60_000 });
  assert.deepEqual(peu, []);
});

test('attendreConnexion : message immédiat avec delaiMessageMs à 0, puis connexion non rétablie', async () => {
  const lignes = [];
  await assert.rejects(attendreConnexion({ estConnecte: async () => false },
    { journal: (l) => lignes.push(l), delaiMs: 20, intervalleMs: 5, delaiMessageMs: 0 }), { name: 'ConnexionNonRetablie' });
  assert.equal(lignes.length, 1);
});

test('attendreConnexion : NavigateurFerme se propage tout de suite', async () => {
  const debut = Date.now();
  await assert.rejects(attendreConnexion({ estConnecte: async () => { throw new NavigateurFerme(); } }, { journal: () => {} }),
    NavigateurFerme);
  assert.ok(Date.now() - debut < 1000);
});

test('import : Chrome fermé pendant l\'attente de reconnexion', async () => {
  const c = client((corps, n) => { if (n === 2) throw new SessionExpiree(); return { ok: true, id: n }; });
  c.estConnecte = async () => { throw new NavigateurFerme(); };
  const b = await executerImport({ ...base, client: c });
  assert.equal(b.creees.length, 1);
  assert.equal(b.interrompu, FERME);
});

test('suppression : Chrome fermé pendant l\'attente de reconnexion', async () => {
  const c = client(null, [{ id: 7, nom: 'A', date: '2027-01-06', heure: '18:30' }]);
  c.supprimerObjectif = async () => { throw new SessionExpiree(); };
  c.estConnecte = async () => { throw new NavigateurFerme(); };
  const r = await executerSuppression({ ...base, client: c, confirmer: async () => true });
  assert.equal(r.interrompu, FERME);
});

test('import : session expirée dès le listage et toujours expirée après la reprise', async () => {
  const c = client(() => { throw new Error('ne doit pas être appelé'); });
  c.listerObjectifs = async () => { throw new SessionExpiree(); };
  const b = await executerImport({ ...base, client: c });
  assert.equal(b.interrompu, 'session Polar Flow expirée');
  assert.deepEqual([b.creees.length, c.crees.length], [0, 0]);
});

test('suppression : session expirée dès le listage', async () => {
  const c = client(null);
  c.listerObjectifs = async () => { throw new SessionExpiree(); };
  const r = await executerSuppression({ ...base, client: c, confirmer: async () => true });
  assert.equal(r.interrompu, 'session Polar Flow expirée');
});

const occupe = [{ id: 7, nom: 'Autre', date: '2027-01-08', heure: '18:30' }];

test('import : un créneau occupé par une autre séance est un échec sans envoi', async () => {
  const c = client(() => ({ ok: true, id: 5 }), occupe);
  const lignes = [];
  const b = await executerImport({ ...base, client: c, journal: (l) => lignes.push(l) });
  assert.deepEqual(c.crees, ['A', 'C']);
  assert.deepEqual(b.echecs.map((e) => [e.seance.nom, e.raison]), [['B', 'créneau déjà occupé par « Autre »']]);
  assert.deepEqual(b.creneauxOccupes.map((x) => [x.seance.nom, x.occupePar]), [['B', 'Autre']]);
  assert.ok(lignes.includes('✗ 2027-01-08 18:30 B : créneau déjà occupé par « Autre »'));
});

test('simulation : un créneau occupé est journalisé sans être un échec', async () => {
  const c = client(() => { throw new Error('ne doit pas être appelé'); }, occupe);
  const lignes = [];
  const b = await executerImport({ ...base, client: c, simulation: true, journal: (l) => lignes.push(l) });
  assert.equal(c.crees.length, 0);
  assert.deepEqual(b.echecs, []);
  assert.equal(b.creneauxOccupes.length, 1);
  assert.ok(lignes.includes('✗ 2027-01-08 18:30 B : créneau déjà occupé par « Autre »'));
  assert.ok(lignes.includes('+ 2027-01-06 18:30 A (serait créée)'));
});
