// Mise en forme (pure) des résumés et bilans affichés par le point d'entrée.

/** @typedef {import('./format.mjs').Seance} Seance */

const libelle = (x) => `${x.date} ${x.heure} ${x.nom}`;
const ligneEchec = (x, raison) => `✗ ${libelle(x)} : ${raison}`;

/**
 * Résumé d'un fichier valide : nombre de séances, période, répartition par type.
 * @param {Seance[]} seances
 */
export function resumeFichier(seances) {
  const dates = seances.map((s) => s.date).sort();
  const nb = (type) => seances.filter((s) => s.type === type).length;
  const n = seances.length;
  return `${n} séance${n > 1 ? 's' : ''} du ${dates[0]} au ${dates[dates.length - 1]} ` +
    `(${nb('PHASED')} à phases, ${nb('VOLUME')} simples, ${nb('FREE')} libres)`;
}

/**
 * Durée totale planifiée en secondes : phases (répétitions déroulées, phases à distance ignorées)
 * et séances simples avec une durée.
 * @param {Seance[]} seances
 */
export function dureePlanifieeS(seances) {
  const phase = (p) => p.dureeS ?? 0;
  const element = (e) => (e.kind === 'repeat' ? e.fois * e.phases.reduce((t, p) => t + phase(p), 0) : phase(e));
  return seances.reduce((total, s) => {
    if (s.type === 'PHASED') return total + s.phases.reduce((t, e) => t + element(e), 0);
    if (s.type === 'VOLUME') return total + (s.dureeS ?? 0);
    return total;
  }, 0);
}

/** @param {Seance[]} seances */
export function ligneDureePlanifiee(seances) {
  const minutes = Math.round(dureePlanifieeS(seances) / 60);
  if (minutes === 0) return 'Durée planifiée : —';
  return `Durée planifiée : ${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

/**
 * Bilan d'un import : une ligne de synthèse puis une ligne par échec.
 * @param {{creees: unknown[], dejaPresentes: unknown[], creneauxOccupes?: unknown[], echecs: {seance: Seance, raison: string}[]}} bilan
 * @param {boolean} simulation
 * @param {number} [seraientCreees] nombre de séances qui seraient créées (simulation)
 */
export function bilanImport(bilan, simulation, seraientCreees = 0) {
  const synthese = simulation
    ? `Seraient créées : ${seraientCreees} · Déjà présentes : ${bilan.dejaPresentes.length} · Créneaux occupés : ${(bilan.creneauxOccupes ?? []).length}`
    : `Créées : ${bilan.creees.length} · Déjà présentes : ${bilan.dejaPresentes.length} · Échecs : ${bilan.echecs.length}`;
  return [synthese, ...bilan.echecs.map((e) => ligneEchec(e.seance, e.raison))];
}

/**
 * Bilan d'une suppression (hors cas « rien à supprimer » et « annulée »).
 * @param {{supprimees: number, echecs: {objectif: {date:string, heure:string, nom:string}, raison: string}[]}} r
 */
export function bilanSuppression(r) {
  return [`Supprimées : ${r.supprimees} · Échecs : ${r.echecs.length}`, ...r.echecs.map((e) => ligneEchec(e.objectif, e.raison))];
}

/** @param {'Import'|'Suppression'} commande */
export function ligneInterruption(commande, raison) {
  return `${commande} interrompu${commande === 'Suppression' ? 'e' : ''} : ${raison}.`;
}
