// Fermeture de Chrome quand l'utilisateur interrompt le programme (Ctrl+C, arrêt du terminal).

const SIGNAUX = ['SIGINT', 'SIGTERM', 'SIGBREAK'];

/**
 * Installe des gestionnaires de signaux : ferme Chrome, écrit « Interrompu. » puis quitte avec le code 130.
 * @param {{fermer: () => Promise<void>, ecrire: (ligne:string)=>void, quitter: (code:number)=>void, processus?: {on: Function, off: Function}}} options
 * @returns {() => void} retire les gestionnaires
 */
export function installerInterruption({ fermer, ecrire, quitter, processus = process }) {
  let enCours = false;
  const gestionnaire = async () => {
    if (enCours) return;
    enCours = true;
    try {
      await fermer();
    } finally {
      ecrire('Interrompu.');
      quitter(130);
    }
  };
  for (const signal of SIGNAUX) processus.on(signal, gestionnaire);
  return () => {
    for (const signal of SIGNAUX) processus.off(signal, gestionnaire);
  };
}
