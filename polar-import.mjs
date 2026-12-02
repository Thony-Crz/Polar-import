#!/usr/bin/env node
// Point d'entrée : verifier, importer, supprimer.

import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { bilanImport, bilanSuppression, ligneDureePlanifiee, ligneInterruption, resumeFichier } from './src/affichage.mjs';
import { lancerChrome } from './src/chrome.mjs';
import { attendreConnexion, executerImport, executerSuppression } from './src/commandes.mjs';
import { demanderConfirmation } from './src/confirmation.mjs';
import { creerClientFlow } from './src/flow-client.mjs';
import { lireSaison } from './src/format.mjs';
import { installerInterruption } from './src/interruption.mjs';

const AIDE = `Usage :
  node polar-import.mjs verifier <fichier>
  node polar-import.mjs importer <fichier> [--simulation]
  node polar-import.mjs supprimer <fichier> [--oui]`;

const OPTIONS = { verifier: [], importer: ['--simulation'], supprimer: ['--oui'] };

const out = (ligne) => console.log(ligne);
const err = (ligne) => console.error(ligne);

const dossierProfil = () =>
  process.env.LOCALAPPDATA
    ? join(process.env.LOCALAPPDATA, 'polar-import', 'chrome-profile')
    : join(homedir(), '.polar-import', 'chrome-profile');

/** @returns {{commande:string, chemin:string, options:Set<string>}|null} */
function lireArguments(argv) {
  const [commande, ...reste] = argv;
  if (!Object.hasOwn(OPTIONS, commande ?? '')) return null;
  const options = reste.filter((a) => a.startsWith('--'));
  const positionnels = reste.filter((a) => !a.startsWith('--'));
  if (positionnels.length !== 1 || options.some((o) => !OPTIONS[commande].includes(o))) return null;
  return { commande, chemin: positionnels[0], options: new Set(options) };
}

/** Lit et valide le fichier ; affiche les erreurs sur stderr. Renvoie les séances ou null. */
function chargerSeances(chemin) {
  let octets;
  try {
    octets = readFileSync(chemin);
  } catch (e) {
    err(e.code === 'ENOENT' ? `Fichier introuvable : ${chemin}` : `Fichier illisible : ${chemin} (${e.message})`);
    return null;
  }
  if (octets.length >= 2 && ((octets[0] === 0xFF && octets[1] === 0xFE) || (octets[0] === 0xFE && octets[1] === 0xFF))) {
    err('Le fichier est encodé en UTF-16 : enregistre-le en UTF-8.');
    return null;
  }
  const r = lireSaison(octets.toString('utf8'));
  if (!r.ok) {
    for (const e of r.erreurs) err(e);
    err(`${r.erreurs.length} erreur(s). Rien n'a été envoyé.`);
    return null;
  }
  return r.seances;
}

async function avecChrome(travail) {
  const chrome = await lancerChrome({ profil: dossierProfil() });
  const retirerInterruption = installerInterruption({ fermer: chrome.fermer, ecrire: err, quitter: (code) => process.exit(code) });
  try {
    const client = creerClientFlow(chrome.http);
    // NavigateurFerme (« La fenêtre Chrome a été fermée. ») remonte jusqu'au gestionnaire final : une ligne sur stderr, code 1.
    await attendreConnexion(client, { journal: out });
    return await travail(client);
  } finally {
    retirerInterruption();
    await chrome.fermer();
  }
}

async function commandeImporter(seances, simulation) {
  const bilan = await avecChrome((client) => executerImport({ seances, client, simulation, journal: out }));
  const aCreer = seances.length - bilan.dejaPresentes.length - bilan.creneauxOccupes.length;
  // Une simulation interrompue n'a pas de décompte fiable : seule la ligne d'interruption est affichée.
  if (!(simulation && bilan.interrompu)) for (const l of bilanImport(bilan, simulation, aCreer)) out(l);
  if (bilan.interrompu) {
    err(ligneInterruption('Import', bilan.interrompu));
    return 1;
  }
  return bilan.echecs.length > 0 ? 1 : 0;
}

async function commandeSupprimer(seances, oui) {
  const confirmer = oui ? async () => true : demanderConfirmation;
  const r = await avecChrome((client) => executerSuppression({ seances, client, confirmer, journal: out }));
  if (r.annule) {
    out('Suppression annulée.');
    return 0;
  }
  // executerSuppression renvoie un résultat intact quand aucune séance ne correspond.
  if (!r.interrompu && r.supprimees === 0 && r.echecs.length === 0) {
    out('Aucune séance de ce fichier dans ton agenda.');
    return 0;
  }
  for (const l of bilanSuppression(r)) out(l);
  if (r.interrompu) {
    err(ligneInterruption('Suppression', r.interrompu));
    return 1;
  }
  return r.echecs.length > 0 ? 1 : 0;
}

async function main(argv) {
  const args = lireArguments(argv);
  if (!args) {
    err(AIDE);
    return 2;
  }
  const seances = chargerSeances(args.chemin);
  if (!seances) return 1;
  if (args.commande === 'verifier') {
    out(resumeFichier(seances));
    out(ligneDureePlanifiee(seances));
    return 0;
  }
  if (args.commande === 'importer') return commandeImporter(seances, args.options.has('--simulation'));
  return commandeSupprimer(seances, args.options.has('--oui'));
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (e) {
  err(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
}
