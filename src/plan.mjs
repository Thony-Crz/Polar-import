// Comparaison entre les séances d'un fichier et celles déjà présentes dans l'agenda Flow.

/** @typedef {import('./format.mjs').Seance} Seance */
/** @typedef {{id:number, nom:string, date:string, heure:string}} Objectif */

// Noms comparés après normalisation Unicode (NFC) et des espaces (trim + suites réduites à une espace).
const normaliser = (nom) => String(nom).normalize('NFC').trim().replace(/\s+/g, ' ');
const creneau = (x) => `${x.date} ${x.heure}`;
const cle = (x) => JSON.stringify([x.date, x.heure, normaliser(x.nom)]);

/**
 * @param {Seance[]} seances
 * @param {Objectif[]} existants
 * @returns {{aCreer: Seance[], dejaPresentes: Seance[], creneauxOccupes: {seance: Seance, occupePar: string}[]}}
 */
export function planifier(seances, existants) {
  const presentes = new Set(existants.map(cle));
  const parCreneau = new Map();
  for (const o of existants) if (!parCreneau.has(creneau(o))) parCreneau.set(creneau(o), o.nom);
  const aCreer = [];
  const dejaPresentes = [];
  const creneauxOccupes = [];
  for (const s of seances) {
    if (presentes.has(cle(s))) dejaPresentes.push(s);
    else if (parCreneau.has(creneau(s))) creneauxOccupes.push({ seance: s, occupePar: parCreneau.get(creneau(s)) });
    else aCreer.push(s);
  }
  return { aCreer, dejaPresentes, creneauxOccupes };
}

/**
 * Objectifs de l'agenda qui correspondent à une séance du fichier (jamais les autres).
 * @param {Seance[]} seances
 * @param {Objectif[]} existants
 * @returns {Objectif[]}
 */
export function aSupprimer(seances, existants) {
  const voulues = new Set(seances.map(cle));
  return existants.filter((o) => voulues.has(cle(o)));
}
