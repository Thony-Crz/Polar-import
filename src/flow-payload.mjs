/**
 * Traduction d'une séance validée (sortie de `lireSaison`) vers le corps JSON
 * attendu par l'API web de Polar Flow pour `POST /api/trainingtarget`.
 */

/** @typedef {import('./format.mjs').Seance} Seance */
/** @typedef {import('./format.mjs').Phase} Phase */
/** @typedef {import('./format.mjs').Repetition} Repetition */

/**
 * Formate une durée en secondes en `HH:MM:SS`.
 * @param {number} secondes
 * @returns {string}
 */
export function hms(secondes) {
  const h = Math.floor(secondes / 3600);
  const m = Math.floor((secondes % 3600) / 60);
  const s = secondes % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}

/** @param {Phase} p */
function versPhase(p) {
  const aZones = p.zoneType !== 'NONE';
  const zones = {
    intensityType: p.zoneType,
    lowerZone: aZones ? p.zoneBas : null,
    upperZone: aZones ? p.zoneHaut : null,
  };
  const base = { phaseType: 'PHASE', name: p.nom, phaseChangeType: 'AUTOMATIC' };
  if (p.dureeS !== null) {
    return { ...base, goalType: 'DURATION', distance: null, duration: hms(p.dureeS), ...zones };
  }
  return { ...base, goalType: 'DISTANCE', distance: p.distanceM, duration: null, ...zones };
}

/** @param {Phase|Repetition} el */
function versElement(el) {
  if (el.kind === 'repeat') {
    return { phaseType: 'REPEAT', repeatCount: el.fois, phases: el.phases.map(versPhase) };
  }
  return versPhase(el);
}

/**
 * @param {number} sportId
 * @param {number|null} distance
 * @param {string|null} duration
 * @param {object[]} phases
 */
const cible = (sportId, distance, duration, phases) => ({
  sportId, distance, calories: null, duration, id: null, phases,
});

/**
 * Construit le corps Flow d'une séance.
 * @param {Seance} seance
 * @returns {object}
 */
export function versCorpsFlow(seance) {
  const corps = {
    type: seance.type,
    name: seance.nom,
    description: seance.note,
    datetime: `${seance.date}T${seance.heure}`,
  };
  if (seance.type === 'PHASED') {
    corps.exerciseTargets = [cible(seance.sportId, null, null, seance.phases.map(versElement))];
  } else {
    const duree = seance.dureeS === null ? null : hms(seance.dureeS);
    corps.exerciseTargets = [cible(seance.sportId, seance.distanceM, duree, [])];
  }
  return corps;
}
