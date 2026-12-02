/**
 * Table des sports : nom (clé Polar Flow lisible) -> identifiant numérique de sport Polar.
 */
export const SPORTS = Object.freeze({
  course: 1,
  trail: 27,
  cross: 178,
  ultra: 92,
  velo: 2,
  vtt: 5,
  'ski-rando': 113,
  rando: 11,
  marche: 3,
  muscu: 15,
  autre: 16,
});

/**
 * Résout une valeur de sport en identifiant Polar.
 * - Un nom exact présent dans SPORTS donne son identifiant.
 * - Un entier strictement positif est accepté tel quel.
 * - Toute autre valeur (nom inconnu, casse différente, nombre non entier, zéro…) donne null.
 */
export function resoudreSport(valeur) {
  if (typeof valeur === 'string') {
    return Object.hasOwn(SPORTS, valeur) ? SPORTS[valeur] : null;
  }
  if (typeof valeur === 'number' && Number.isInteger(valeur) && valeur > 0) {
    return valeur;
  }
  return null;
}
