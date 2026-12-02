// Déroulé des commandes d'import et de suppression d'objectifs dans Polar Flow.

import { NavigateurFerme } from './chrome.mjs';
import { SessionExpiree } from './flow-client.mjs';
import { versCorpsFlow } from './flow-payload.mjs';
import { aSupprimer, planifier } from './plan.mjs';

/** @typedef {import('./format.mjs').Seance} Seance */
/** @typedef {{seance: Seance, id: number}} Creee */
/** @typedef {{creees: Creee[], dejaPresentes: Seance[], creneauxOccupes: {seance: Seance, occupePar: string}[], echecs: {seance: Seance, raison: string}[], interrompu: string|null}} Bilan */

const FERME = 'la fenêtre Chrome a été fermée';
const EXPIREE = 'session Polar Flow expirée';
const NON_RETABLIE = 'connexion à Polar Flow non rétablie';
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const libelle = (x) => `${x.date} ${x.heure} ${x.nom}`;

/**
 * Attend que l'utilisateur se connecte dans la fenêtre Chrome.
 * @param {{estConnecte: () => Promise<boolean>}} client
 * @param {{journal: (ligne:string)=>void, delaiMs?: number, intervalleMs?: number, delaiMessageMs?: number}} options
 */
export class ConnexionNonRetablie extends Error {
  constructor() {
    super('Connexion à Polar Flow non détectée dans le délai imparti.');
    this.name = 'ConnexionNonRetablie';
  }
}

export async function attendreConnexion(client, { journal, delaiMs = 600_000, intervalleMs = 2000, delaiMessageMs = 8000 }) {
  const fin = Date.now() + delaiMs;
  let deconnecteDepuis = null;
  let annonce = false;
  for (;;) {
    if (await client.estConnecte()) return;
    deconnecteDepuis ??= Date.now();
    if (!annonce && Date.now() - deconnecteDepuis >= delaiMessageMs) {
      annonce = true;
      journal("Connecte-toi à Polar Flow dans la fenêtre Chrome qui vient de s'ouvrir… (l'opération reprendra toute seule)");
    }
    if (Date.now() >= fin) break;
    await attendre(intervalleMs);
  }
  throw new ConnexionNonRetablie();
}

const periode = (seances) => {
  const dates = seances.map((s) => s.date).sort();
  return [dates[0], dates[dates.length - 1]];
};

/** Exécute `action` ; sur SessionExpiree, attend la connexion puis la retente une fois. */
async function avecReprise(action, client, journal, attente) {
  try {
    return { resultat: await action() };
  } catch (e) {
    if (!(e instanceof SessionExpiree)) throw e;
  }
  await attendreConnexion(client, { journal, ...attente });
  try {
    return { resultat: await action() };
  } catch (e) {
    if (e instanceof SessionExpiree) return { expiree: true };
    throw e;
  }
}

/** Liste les objectifs de la période ; null si la session reste expirée après la reprise. */
async function listerObjectifs(client, seances, journal, attente) {
  const [debut, fin] = periode(seances);
  const essai = await avecReprise(() => client.listerObjectifs(debut, fin), client, journal, attente);
  return essai.expiree ? null : essai.resultat;
}

/**
 * @param {{seances: Seance[], client: any, simulation?: boolean, pauseMs?: number, journal: (ligne:string)=>void, delaiMs?: number, intervalleMs?: number, delaiMessageMs?: number}} options
 * @returns {Promise<Bilan>}
 */
export async function executerImport({ seances, client, simulation = false, pauseMs = 400, journal, delaiMs, intervalleMs, delaiMessageMs }) {
  const attente = { delaiMs, intervalleMs, delaiMessageMs };
  /** @type {Bilan} */
  const bilan = { creees: [], dejaPresentes: [], creneauxOccupes: [], echecs: [], interrompu: null };
  if (seances.length === 0) return bilan;

  try {
    const existants = await listerObjectifs(client, seances, journal, attente);
    if (existants === null) {
      bilan.interrompu = EXPIREE;
      return bilan;
    }
    const { aCreer, dejaPresentes, creneauxOccupes } = planifier(seances, existants);
    bilan.dejaPresentes = dejaPresentes;
    bilan.creneauxOccupes = creneauxOccupes;
    for (const s of dejaPresentes) journal(`= ${libelle(s)} (déjà présente)`);
    for (const { seance, occupePar } of creneauxOccupes) {
      const raison = `créneau déjà occupé par « ${occupePar} »`;
      if (!simulation) bilan.echecs.push({ seance, raison });
      journal(`✗ ${libelle(seance)} : ${raison}`);
    }

    if (simulation) {
      for (const s of aCreer) journal(`+ ${libelle(s)} (serait créée)`);
      return bilan;
    }

    let premier = true;
    for (const s of aCreer) {
      if (!premier && pauseMs > 0) await attendre(pauseMs);
      premier = false;
      const essai = await avecReprise(() => client.creerObjectif(versCorpsFlow(s)), client, journal, attente);
      if (essai.expiree) {
        bilan.echecs.push({ seance: s, raison: EXPIREE });
        journal(`✗ ${libelle(s)} : ${EXPIREE}`);
        bilan.interrompu = EXPIREE;
        return bilan;
      }
      const r = essai.resultat;
      if (r.ok) {
        bilan.creees.push({ seance: s, id: r.id });
        journal(`✓ ${libelle(s)}`);
      } else {
        bilan.echecs.push({ seance: s, raison: r.raison });
        journal(`✗ ${libelle(s)} : ${r.raison}`);
      }
    }
  } catch (e) {
    if (e instanceof NavigateurFerme) bilan.interrompu = FERME;
    else if (e instanceof ConnexionNonRetablie) bilan.interrompu = NON_RETABLIE;
    else throw e;
  }
  return bilan;
}

/**
 * @param {{seances: Seance[], client: any, confirmer: (n:number)=>Promise<boolean>, pauseMs?: number, journal: (ligne:string)=>void, delaiMs?: number, intervalleMs?: number, delaiMessageMs?: number}} options
 * @returns {Promise<{supprimees: number, echecs: {objectif: any, raison: string}[], annule: boolean, interrompu: string|null}>}
 */
export async function executerSuppression({ seances, client, confirmer, pauseMs = 400, journal, delaiMs, intervalleMs, delaiMessageMs }) {
  const attente = { delaiMs, intervalleMs, delaiMessageMs };
  const resultat = { supprimees: 0, echecs: [], annule: false, interrompu: null };
  if (seances.length === 0) return resultat;

  try {
    const existants = await listerObjectifs(client, seances, journal, attente);
    if (existants === null) {
      resultat.interrompu = EXPIREE;
      return resultat;
    }
    const cibles = aSupprimer(seances, existants)
      .sort((a, b) => libelle(a).localeCompare(libelle(b)));
    if (cibles.length === 0) return resultat;
    if (!(await confirmer(cibles.length))) return { ...resultat, annule: true };

    let premier = true;
    for (const o of cibles) {
      if (!premier && pauseMs > 0) await attendre(pauseMs);
      premier = false;
      const essai = await avecReprise(() => client.supprimerObjectif(o.id), client, journal, attente);
      if (essai.expiree) {
        resultat.echecs.push({ objectif: o, raison: EXPIREE });
        journal(`✗ ${libelle(o)} : ${EXPIREE}`);
        resultat.interrompu = EXPIREE;
        return resultat;
      }
      if (essai.resultat.ok) {
        resultat.supprimees++;
        journal(`✓ ${libelle(o)} (supprimée)`);
      } else {
        resultat.echecs.push({ objectif: o, raison: essai.resultat.raison });
        journal(`✗ ${libelle(o)} : ${essai.resultat.raison}`);
      }
    }
  } catch (e) {
    if (e instanceof NavigateurFerme) resultat.interrompu = FERME;
    else if (e instanceof ConnexionNonRetablie) resultat.interrompu = NON_RETABLIE;
    else throw e;
  }
  return resultat;
}
