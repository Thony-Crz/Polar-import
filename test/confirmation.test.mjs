import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { demanderConfirmation } from '../src/confirmation.mjs';

async function demander(saisie, n = 3) {
  const input = new PassThrough();
  const output = new PassThrough();
  let texte = '';
  output.on('data', (d) => { texte += d; });
  const p = demanderConfirmation(n, { input, output });
  if (saisie !== null) input.write(saisie);
  input.end();
  return { reponse: await p, texte };
}

test('accepte oui', async () => {
  assert.equal((await demander('oui\n')).reponse, true);
  assert.equal((await demander(' oui \n')).reponse, true);
});
test('refuse tout le reste', async () => {
  for (const s of ['OUI\n', 'Oui\n', 'o\n', 'non\n', '\n']) assert.equal((await demander(s)).reponse, false, JSON.stringify(s));
});
test('fin du flux sans réponse : false', async () => {
  assert.equal((await demander(null)).reponse, false);
});
test('texte de la question', async () => {
  assert.equal((await demander('non\n', 7)).texte, 'Supprimer 7 séance(s) de ton agenda Polar Flow ? (oui/non) ');
});
