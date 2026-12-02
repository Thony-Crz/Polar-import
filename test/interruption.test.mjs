import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { installerInterruption } from '../src/interruption.mjs';

const montage = () => {
  const processus = new EventEmitter();
  const trace = [];
  const retirer = installerInterruption({
    processus,
    fermer: async () => { trace.push('fermer'); },
    ecrire: (l) => trace.push(`ecrire:${l}`),
    quitter: (c) => trace.push(`quitter:${c}`),
  });
  return { processus, trace, retirer };
};
const tour = () => new Promise((r) => setImmediate(r));

test('chaque signal ferme Chrome, écrit « Interrompu. » et quitte avec 130', async () => {
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK']) {
    const { processus, trace } = montage();
    processus.emit(signal);
    await tour();
    assert.deepEqual(trace, ['fermer', 'ecrire:Interrompu.', 'quitter:130']);
  }
});

test('un second signal pendant la fermeture est ignoré', async () => {
  const { processus, trace } = montage();
  processus.emit('SIGINT');
  processus.emit('SIGINT');
  await tour();
  assert.deepEqual(trace, ['fermer', 'ecrire:Interrompu.', 'quitter:130']);
});

test('retirer supprime les gestionnaires', () => {
  const { processus, retirer } = montage();
  assert.equal(processus.listenerCount('SIGINT'), 1);
  retirer();
  for (const s of ['SIGINT', 'SIGTERM', 'SIGBREAK']) assert.equal(processus.listenerCount(s), 0);
});
