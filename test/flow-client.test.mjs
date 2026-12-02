import test from 'node:test';
import assert from 'node:assert/strict';
import { creerClientFlow, SessionExpiree } from '../src/flow-client.mjs';

const faux = (reponses) => { const appels = []; return { appels,
  http: async (m, c, b) => { appels.push([m, c, b]); return reponses.shift(); } }; };
const evt = (o) => ({ type: 'TRAININGTARGET', ListItemId: 7, title: 'A', datetime: '2027-01-06T18:30:00.000', ...o });

test('estConnecte', async () => {
  assert.equal(await creerClientFlow(faux([{ status: 200, texte: '[]' }]).http).estConnecte(), true);
  assert.equal(await creerClientFlow(faux([{ status: 200, texte: '<html>' }]).http).estConnecte(), false);
  assert.equal(await creerClientFlow(faux([{ status: 401, texte: '' }]).http).estConnecte(), false);
});

test('listerObjectifs découpe par tranches et filtre', async () => {
  const f = faux([
    { status: 200, texte: JSON.stringify([evt({}), { type: 'EXERCISE', listItemId: 1 }]) },
    { status: 200, texte: JSON.stringify([evt({}), evt({ ListItemId: 8, title: 'B', datetime: '2027-02-10T09:00:00.000' })]) }]);
  const r = await creerClientFlow(f.http).listerObjectifs('2027-01-04', '2027-02-20');
  assert.deepEqual(r, [{ id: 7, nom: 'A', date: '2027-01-06', heure: '18:30' },
                       { id: 8, nom: 'B', date: '2027-02-10', heure: '09:00' }]);
  assert.deepEqual(f.appels.map(a => a[1]), [
    '/training/getCalendarEvents?start=4.1.2027&end=3.2.2027',
    '/training/getCalendarEvents?start=4.2.2027&end=20.2.2027']);
});

test('listerObjectifs déconnecté', async () => {
  await assert.rejects(creerClientFlow(faux([{ status: 200, texte: '<html>' }]).http)
    .listerObjectifs('2027-01-04', '2027-01-05'), SessionExpiree);
  await assert.rejects(creerClientFlow(faux([{ status: 401, texte: '' }]).http)
    .listerObjectifs('2027-01-04', '2027-01-05'), SessionExpiree);
});

test('listerObjectifs ignore les événements sans datetime valide', async () => {
  const f = faux([{ status: 200, texte: JSON.stringify([evt({ datetime: undefined }), evt({ datetime: 'bof' }), evt({})]) }]);
  const r = await creerClientFlow(f.http).listerObjectifs('2027-01-04', '2027-01-05');
  assert.deepEqual(r, [{ id: 7, nom: 'A', date: '2027-01-06', heure: '18:30' }]);
});

test('creerObjectif', async () => {
  const f = faux([{ status: 201, texte: '1464944405' },
    { status: 400, texte: '{"time": ["error.trainingTarget.twoTargetsForSameTime"]}' },
    { status: 400, texte: 'x'.repeat(300) }, { status: 401, texte: '' }]);
  const c = creerClientFlow(f.http);
  assert.deepEqual(await c.creerObjectif({ a: 1 }), { ok: true, id: 1464944405 });
  assert.deepEqual(f.appels[0], ['POST', '/api/trainingtarget', { a: 1 }]);
  assert.deepEqual(await c.creerObjectif({}), { ok: false, raison: 'créneau déjà occupé par une autre séance' });
  assert.deepEqual(await c.creerObjectif({}), { ok: false, raison: `refus de Flow (400) : ${'x'.repeat(200)}` });
  await assert.rejects(c.creerObjectif({}), SessionExpiree);
});

test('supprimerObjectif', async () => {
  const f = faux([{ status: 200, texte: '' }, { status: 400, texte: 'deleteError' }, { status: 401, texte: '' }]);
  const c = creerClientFlow(f.http);
  assert.deepEqual(await c.supprimerObjectif(7), { ok: true });
  assert.deepEqual(f.appels[0], ['DELETE', '/training/target/7', undefined]);
  assert.deepEqual(await c.supprimerObjectif(7), { ok: false, raison: 'séance introuvable' });
  await assert.rejects(c.supprimerObjectif(7), SessionExpiree);
});

class Ferme extends Error { constructor() { super('fermée'); this.name = 'NavigateurFerme'; } }

test('estConnecte laisse passer NavigateurFerme et avale les autres erreurs', async () => {
  await assert.rejects(creerClientFlow(async () => { throw new Ferme(); }).estConnecte(), { name: 'NavigateurFerme' });
  assert.equal(await creerClientFlow(async () => { throw new Error('autre'); }).estConnecte(), false);
});

test('listerObjectifs : seuls 401 et 200 non tableau sont une session expirée', async () => {
  await assert.rejects(creerClientFlow(faux([{ status: 200, texte: '{}' }]).http).listerObjectifs('2027-01-04', '2027-01-05'), SessionExpiree);
  for (const status of [500, 0, 302]) {
    await assert.rejects(creerClientFlow(faux([{ status, texte: '<html>' }]).http).listerObjectifs('2027-01-04', '2027-01-05'),
      (e) => !(e instanceof SessionExpiree) && e.message === `Polar Flow n'a pas répondu correctement (statut ${status}).`);
  }
});

test('listerObjectifs : une séance planifiée sans identifiant numérique est une erreur', async () => {
  for (const ListItemId of [undefined, '7', null]) {
    await assert.rejects(creerClientFlow(faux([{ status: 200, texte: JSON.stringify([evt({ ListItemId })]) }]).http)
      .listerObjectifs('2027-01-04', '2027-01-05'),
      (e) => !(e instanceof SessionExpiree) && e.message === 'Réponse inattendue de Polar Flow : séance planifiée sans identifiant.');
  }
});

const vivante = { status: 200, texte: '[]' };
const perdue = { status: 401, texte: '' };

test('creerObjectif : réponse non reconnue et session perdue -> SessionExpiree', async () => {
  for (const r of [{ status: 0, texte: 'Failed to fetch' }, { status: 302, texte: '' }, { status: 200, texte: '<html>' },
    { status: 500, texte: '<html>erreur</html>' }]) {
    const f = faux([r, perdue]);
    await assert.rejects(creerClientFlow(f.http).creerObjectif({}), SessionExpiree);
    assert.equal(f.appels.length, 2);
    assert.equal(f.appels[1][0], 'GET');
  }
});

test('creerObjectif : réponse non reconnue et session vivante -> échec rapporté', async () => {
  const c = creerClientFlow(faux([{ status: 0, texte: 'délai dépassé' }, vivante, { status: 200, texte: '' }, vivante, { status: 500, texte: '<b>' }, vivante]).http);
  assert.deepEqual(await c.creerObjectif({}), { ok: false, raison: "pas de réponse de Flow — vérifie ce créneau dans l'agenda" });
  assert.deepEqual(await c.creerObjectif({}), { ok: false, raison: 'refus de Flow (200) : ' });
  assert.deepEqual(await c.creerObjectif({}), { ok: false, raison: 'refus de Flow (500) : <b>' });
});

test('creerObjectif : NavigateurFerme pendant la sonde se propage', async () => {
  let n = 0;
  const http = async () => { if (n++ === 0) return { status: 0, texte: 'x' }; throw new Ferme(); };
  await assert.rejects(creerClientFlow(http).creerObjectif({}), { name: 'NavigateurFerme' });
});

test('supprimerObjectif : réponse non reconnue', async () => {
  await assert.rejects(creerClientFlow(faux([{ status: 0, texte: 'x' }, perdue]).http).supprimerObjectif(7), SessionExpiree);
  await assert.rejects(creerClientFlow(faux([{ status: 302, texte: '' }, perdue]).http).supprimerObjectif(7), SessionExpiree);
  await assert.rejects(creerClientFlow(faux([{ status: 500, texte: '<html>' }, perdue]).http).supprimerObjectif(7), SessionExpiree);
  assert.deepEqual(await creerClientFlow(faux([{ status: 0, texte: 'x' }, vivante]).http).supprimerObjectif(7),
    { ok: false, raison: "pas de réponse de Flow — vérifie ce créneau dans l'agenda" });
});
