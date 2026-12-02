// Demande de confirmation en ligne de commande.

import { createInterface } from 'node:readline';

/**
 * Pose la question de suppression ; seule la réponse exacte `oui` (espaces autour tolérés) confirme.
 * Résout false si le flux d'entrée se termine sans réponse.
 * @param {number} n
 * @param {{input?: NodeJS.ReadableStream, output?: NodeJS.WritableStream}} [flux]
 * @returns {Promise<boolean>}
 */
export function demanderConfirmation(n, { input = process.stdin, output = process.stdout } = {}) {
  return new Promise((resolve) => {
    const rl = createInterface({ input, output, terminal: false });
    rl.once('close', () => resolve(false));
    rl.question(`Supprimer ${n} séance(s) de ton agenda Polar Flow ? (oui/non) `, (reponse) => {
      resolve(reponse.trim() === 'oui');
      rl.close();
    });
  });
}
