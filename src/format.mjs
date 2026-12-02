import { resoudreSport } from './sports.mjs';

/**
 * @typedef {{kind:'phase', nom:string, dureeS:number|null, distanceM:number|null,
 *   zoneType:'HEART_RATE_ZONES'|'SPEED_ZONES'|'POWER_ZONES'|'NONE',
 *   zoneBas:number|null, zoneHaut:number|null}} Phase
 * @typedef {{kind:'repeat', fois:number, phases:Phase[]}} Repetition
 * @typedef {{index:number, date:string, heure:string, sportId:number, nom:string, note:string,
 *   type:'PHASED'|'VOLUME'|'FREE', dureeS:number|null, distanceM:number|null,
 *   phases:(Phase|Repetition)[]}} Seance
 */

const MAX_NOM = 45;
const MAX_NOTE = 500;
const MAX_DISTANCE_M = 9_999_000;
const MAX_JOURS_SAISON = 731;
const MAX_PHASES_ECRITES = 20;
const MAX_PHASES_DEROULEES = 200;
const HEURE_DEFAUT = '18:00';
const SPORT_DEFAUT = 'course';

const CHAMPS_RACINE = ['version', 'defauts', 'seances'];
const CHAMPS_DEFAUTS = ['heure', 'sport'];
const CHAMPS_SEANCE = ['date', 'heure', 'sport', 'nom', 'note', 'phases', 'duree', 'distance_m'];
const CHAMPS_PHASE = ['duree', 'distance_m', 'zones', 'type_zones', 'nom'];
const CHAMPS_REPETITION = ['repeter', 'phases'];
const TYPES_ZONES = { fc: 'HEART_RATE_ZONES', allure: 'SPEED_ZONES', puissance: 'POWER_ZONES' };

const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const present = (o, cle) => Object.hasOwn(o, cle);
const montrer = (v) => (typeof v === 'string' ? v : JSON.stringify(v));

/**
 * Convertit `MM:SS` ou `HH:MM:SS` en secondes (1 s à 99:59:59).
 * @param {unknown} v
 * @returns {number|null}
 */
export function parserDuree(v) {
  if (typeof v !== 'string') return null;
  let h = 0;
  let m;
  let s;
  let g;
  if ((g = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(v))) {
    h = Number(g[1]);
    m = Number(g[2]);
    s = Number(g[3]);
    if (m > 59) return null;
  } else if ((g = /^(\d{2}):(\d{2})$/.exec(v))) {
    m = Number(g[1]);
    s = Number(g[2]);
  } else {
    return null;
  }
  if (s > 59) return null;
  const total = h * 3600 + m * 60 + s;
  return total >= 1 ? total : null;
}

const heureValide = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

function dateValide(v) {
  const g = typeof v === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v) : null;
  if (!g) return false;
  const [a, m, j] = [Number(g[1]), Number(g[2]), Number(g[3])];
  const d = new Date(Date.UTC(a, m - 1, j));
  return d.getUTCFullYear() === a && d.getUTCMonth() === m - 1 && d.getUTCDate() === j;
}

const distanceValide = (v) => Number.isInteger(v) && v > 0 && v <= MAX_DISTANCE_M;

function champsInconnus(obj, autorises, err) {
  for (const cle of Object.keys(obj)) {
    if (!autorises.includes(cle)) err(`champ inconnu « ${cle} »`);
  }
}

/** Lit duree / distance_m d'un objet (phase ou séance). */
function lireVolume(obj, err, contexte) {
  const aDuree = present(obj, 'duree');
  const aDistance = present(obj, 'distance_m');
  let dureeS = null;
  let distanceM = null;
  if (aDuree) {
    dureeS = parserDuree(obj.duree);
    if (dureeS === null) err(`${contexte}duree invalide « ${montrer(obj.duree)} » (attendu MM:SS ou HH:MM:SS, de 00:01 à 99:59:59)`);
  }
  if (aDistance) {
    if (distanceValide(obj.distance_m)) distanceM = obj.distance_m;
    else err(`${contexte}distance_m invalide « ${montrer(obj.distance_m)} » (entier > 0 et <= ${MAX_DISTANCE_M})`);
  }
  return { aDuree, aDistance, dureeS, distanceM };
}

function lireZones(obj, err, contexte) {
  const aZones = present(obj, 'zones');
  const aType = present(obj, 'type_zones');
  let zoneType = 'NONE';
  let zoneBas = null;
  let zoneHaut = null;
  if (!aZones) {
    if (aType) err(`${contexte}type_zones sans zones`);
    return { zoneType, zoneBas, zoneHaut, avecZones: false };
  }
  const z = obj.zones;
  const entier15 = (n) => Number.isInteger(n) && n >= 1 && n <= 5;
  let paire = null;
  if (entier15(z)) paire = [z, z];
  else if (Array.isArray(z) && z.length === 2 && z.every(entier15) && z[0] <= z[1]) paire = z;
  if (paire) [zoneBas, zoneHaut] = paire;
  else err(`${contexte}zones invalides « ${montrer(z)} » (entier 1–5 ou [bas, haut] avec bas <= haut)`);
  zoneType = 'HEART_RATE_ZONES';
  if (aType) {
    if (Object.hasOwn(TYPES_ZONES, obj.type_zones)) zoneType = TYPES_ZONES[obj.type_zones];
    else err(`${contexte}type_zones invalide « ${montrer(obj.type_zones)} » (fc, allure ou puissance)`);
  }
  return { zoneType, zoneBas, zoneHaut, avecZones: true };
}

function lireNom(obj, err, contexte, nomAuto) {
  if (!present(obj, 'nom')) return nomAuto;
  const nom = obj.nom;
  if (typeof nom !== 'string' || nom.trim() === '') {
    err(`${contexte}nom doit être un texte non vide`);
    return nomAuto;
  }
  if (/[\u0000-\u001F\u007F-\u009F]/.test(nom)) err(`${contexte}nom contient un caractère de contrôle (retour à la ligne, tabulation…)`);
  else if (nom !== nom.trim()) err(`${contexte}nom commence ou finit par une espace`);
  else if (nom.includes('  ')) err(`${contexte}nom contient deux espaces consécutifs`);
  if (nom.length > MAX_NOM) err(`${contexte}nom trop long (${nom.length} caractères, 45 au plus)`);
  return nom;
}

/** @returns {Phase} */
function lirePhase(obj, err, nomDefaut, indexPhase) {
  const contexte = `phase ${indexPhase} : `;
  champsInconnus(obj, CHAMPS_PHASE, (m) => err(`${contexte}${m}`));
  const { aDuree, aDistance, dureeS, distanceM } = lireVolume(obj, err, contexte);
  if (aDuree === aDistance) err(`${contexte}il faut exactement un des deux champs duree ou distance_m`);
  const zones = lireZones(obj, err, contexte);
  const nom = lireNom(obj, err, contexte, nomDefaut(zones.avecZones));
  return { kind: 'phase', nom, dureeS, distanceM, zoneType: zones.zoneType, zoneBas: zones.zoneBas, zoneHaut: zones.zoneHaut };
}

/** Lit la liste `phases` d'une séance. Renvoie {phases, ecrites, deroulees}. */
function lirePhases(liste, err) {
  const phases = [];
  let ecrites = 0;
  let deroulees = 0;
  const dernier = liste.length - 1;
  liste.forEach((el, i) => {
    const numero = i + 1;
    if (!estObjet(el)) {
      err(`phase ${numero} : doit être un objet`);
      return;
    }
    if (!present(el, 'repeter')) {
      const nomDefaut = () => {
        if (i === 0 && liste.length > 1) return 'Échauffement';
        if (i === dernier && i > 0) return 'Retour au calme';
        return 'Bloc';
      };
      phases.push(lirePhase(el, err, nomDefaut, numero));
      ecrites += 1;
      deroulees += 1;
      return;
    }
    const ctx = `répétition ${numero} : `;
    champsInconnus(el, CHAMPS_REPETITION, (m) => err(`${ctx}${m}`));
    let fois = el.repeter;
    if (!Number.isInteger(fois) || fois < 2 || fois > 99) {
      err(`${ctx}repeter doit être un entier de 2 à 99 (reçu « ${montrer(fois)} »)`);
      fois = 1;
    }
    if (!Array.isArray(el.phases) || el.phases.length === 0) {
      err(`${ctx}phases doit être une liste non vide`);
      return;
    }
    const internes = [];
    let feuilles = 0;
    el.phases.forEach((sous, j) => {
      const n = `${numero}.${j + 1}`;
      if (!estObjet(sous)) {
        err(`phase ${n} : doit être un objet`);
        return;
      }
      if (present(sous, 'repeter')) {
        err(`phase ${n} : un seul niveau de répétition est permis`);
        return;
      }
      internes.push(lirePhase(sous, err, (avecZones) => (avecZones ? 'Effort' : 'Récup'), n));
      feuilles += 1;
    });
    phases.push({ kind: 'repeat', fois, phases: internes });
    ecrites += feuilles;
    deroulees += feuilles * fois;
  });
  return { phases, ecrites, deroulees };
}

/** @returns {Seance} */
function lireSeance(brut, index, defauts, err) {
  const sortie = { index, date: '', heure: defauts.heure, sportId: 0, nom: '', note: '', type: 'FREE', dureeS: null, distanceM: null, phases: [] };
  champsInconnus(brut, CHAMPS_SEANCE, err);

  if (!present(brut, 'date')) err('date obligatoire');
  else if (!dateValide(brut.date)) err(`date invalide « ${montrer(brut.date)} » (attendu AAAA-MM-JJ, jour existant)`);
  else sortie.date = brut.date;

  if (!present(brut, 'nom')) err('nom obligatoire');
  else sortie.nom = lireNom(brut, err, '', '');

  if (present(brut, 'heure')) {
    if (heureValide(brut.heure)) sortie.heure = brut.heure;
    else err(`heure invalide « ${montrer(brut.heure)} » (attendu HH:MM, 00:00 à 23:59)`);
  }

  const nomSport = present(brut, 'sport') ? brut.sport : defauts.sport;
  const sportId = resoudreSport(nomSport);
  if (sportId === null) err(`sport inconnu « ${montrer(nomSport)} »`);
  else sortie.sportId = sportId;

  if (present(brut, 'note')) {
    if (typeof brut.note !== 'string') err('note doit être un texte');
    else if (brut.note.length > MAX_NOTE) err(`note trop longue (${brut.note.length} caractères, 500 au plus)`);
    else sortie.note = brut.note;
  }

  const vol = lireVolume(brut, err, '');
  if (present(brut, 'phases')) {
    sortie.type = 'PHASED';
    if (vol.aDuree || vol.aDistance) err('duree et distance_m sont interdits avec phases');
    if (!Array.isArray(brut.phases) || brut.phases.length === 0) {
      err('phases doit être une liste non vide');
    } else {
      const lues = lirePhases(brut.phases, err);
      sortie.phases = lues.phases;
      if (lues.ecrites > MAX_PHASES_ECRITES) err(`trop de phases (${lues.ecrites}, 20 au plus)`);
      if (lues.deroulees > MAX_PHASES_DEROULEES) err(`trop de phases une fois les répétitions déroulées (${lues.deroulees}, 200 au plus)`);
    }
  } else if (vol.aDuree || vol.aDistance) {
    sortie.type = 'VOLUME';
    if (vol.aDuree && vol.aDistance) err('il faut un seul des deux champs duree ou distance_m');
    sortie.dureeS = vol.dureeS;
    sortie.distanceM = vol.distanceM;
  }
  return sortie;
}

/**
 * Lit et valide un fichier de saison (format version 1).
 * @param {string} texte
 * @returns {{ok:true, seances:Seance[]} | {ok:false, erreurs:string[]}}
 */
export function lireSaison(texte) {
  let doc;
  try {
    doc = JSON.parse(texte.replace(/^\uFEFF/, ''));
  } catch (e) {
    return { ok: false, erreurs: [`Fichier JSON invalide : ${e.message}`] };
  }
  const erreurs = [];
  if (!estObjet(doc)) return { ok: false, erreurs: ['Le fichier doit contenir un objet JSON à la racine'] };

  if (doc.version !== 1) erreurs.push(`version doit valoir 1 (reçu « ${montrer(doc.version)} »)`);
  champsInconnus(doc, CHAMPS_RACINE, (m) => erreurs.push(m));

  const defauts = { heure: HEURE_DEFAUT, sport: SPORT_DEFAUT };
  if (present(doc, 'defauts')) {
    if (!estObjet(doc.defauts)) {
      erreurs.push('defauts doit être un objet');
    } else {
      champsInconnus(doc.defauts, CHAMPS_DEFAUTS, (m) => erreurs.push(`defauts : ${m}`));
      if (present(doc.defauts, 'heure')) {
        if (heureValide(doc.defauts.heure)) defauts.heure = doc.defauts.heure;
        else erreurs.push(`defauts : heure invalide « ${montrer(doc.defauts.heure)} » (attendu HH:MM)`);
      }
      if (present(doc.defauts, 'sport')) {
        if (resoudreSport(doc.defauts.sport) !== null) defauts.sport = doc.defauts.sport;
        else erreurs.push(`defauts : sport inconnu « ${montrer(doc.defauts.sport)} »`);
      }
    }
  }

  const seances = [];
  if (!Array.isArray(doc.seances)) {
    erreurs.push('seances doit être une liste');
  } else if (doc.seances.length === 0) {
    erreurs.push('aucune séance');
  } else {
    const vues = new Map();
    doc.seances.forEach((brut, i) => {
      const index = i + 1;
      if (!estObjet(brut)) {
        erreurs.push(`Séance ${index} : doit être un objet`);
        return;
      }
      const prefixe = `Séance ${index} (${montrer(brut.date ?? '')} « ${montrer(brut.nom ?? '')} ») : `;
      const s = lireSeance(brut, index, defauts, (m) => erreurs.push(prefixe + m));
      seances.push(s);
      if (s.date) {
        const cle = `${s.date} ${s.heure}`;
        if (vues.has(cle)) erreurs.push(`Séances ${vues.get(cle)} et ${index} : même date et même heure (${s.date} ${s.heure})`);
        else vues.set(cle, index);
      }
    });
  }

  const dates = seances.map((s) => s.date).filter(Boolean).sort();
  if (dates.length > 1) {
    const [debut, fin] = [dates[0], dates[dates.length - 1]];
    const jours = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
    if (jours(fin) - jours(debut) > MAX_JOURS_SAISON) {
      erreurs.push(`La saison s'étend sur plus de deux ans (du ${debut} au ${fin}) : vérifie les années.`);
    }
  }

  return erreurs.length > 0 ? { ok: false, erreurs } : { ok: true, seances };
}
