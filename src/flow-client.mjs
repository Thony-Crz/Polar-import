// Client des routes web internes de Polar Flow, via une fonction `http` injectée.

const JOUR_MS = 86_400_000;
const TAILLE_TRANCHE = 31;

export class SessionExpiree extends Error {
  constructor(message = 'Session Polar Flow expirée : reconnecte-toi.') {
    super(message);
    this.name = 'SessionExpiree';
  }
}

const enJours = (iso) => {
  const [a, m, j] = iso.split('-').map(Number);
  return Date.UTC(a, m - 1, j) / JOUR_MS;
};
const depuisJours = (n) => new Date(n * JOUR_MS);
const formatFlow = (d) => `${d.getUTCDate()}.${d.getUTCMonth() + 1}.${d.getUTCFullYear()}`;

const analyserTableau = (texte) => {
  try {
    const v = JSON.parse(texte);
    return Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
};

const refus = (status, texte) => status === 0
  ? { ok: false, raison: "pas de réponse de Flow — vérifie ce créneau dans l'agenda" }
  : { ok: false, raison: `refus de Flow (${status}) : ${texte.slice(0, 200)}` };

/** Réponse qui ne ressemble pas à une réponse normale de l'API : statut 0, redirection ou page HTML. */
const inattendue = (r) => r.status === 0 || (r.status >= 300 && r.status < 400) || r.texte.trimStart().startsWith('<');

/**
 * @param {(methode:string, chemin:string, corps?:object) => Promise<{status:number, texte:string}>} http
 */
export function creerClientFlow(http) {
  const evenements = (debut, fin) =>
    http('GET', `/training/getCalendarEvents?start=${formatFlow(debut)}&end=${formatFlow(fin)}`);

  const estConnecte = async () => {
    try {
      const jour = depuisJours(Math.floor(Date.now() / JOUR_MS));
      const r = await evenements(jour, jour);
      return r.status === 200 && analyserTableau(r.texte) !== null;
    } catch (e) {
      // Pas d'import de chrome.mjs ici : on reconnaît l'erreur par son nom.
      if (e?.name === 'NavigateurFerme') throw e;
      return false;
    }
  };

  /** Réponse non reconnue : si la session est perdue, c'est elle la cause. */
  const verifierSession = async () => {
    if (!(await estConnecte())) throw new SessionExpiree();
  };

  return {
    estConnecte,

    async listerObjectifs(debut, fin) {
      const dernier = enJours(fin);
      const parId = new Map();
      for (let j = enJours(debut); j <= dernier; j += TAILLE_TRANCHE) {
        const finTranche = Math.min(j + TAILLE_TRANCHE - 1, dernier);
        const r = await evenements(depuisJours(j), depuisJours(finTranche));
        if (r.status === 401) throw new SessionExpiree();
        if (r.status !== 200) throw new Error(`Polar Flow n'a pas répondu correctement (statut ${r.status}).`);
        const liste = analyserTableau(r.texte);
        if (liste === null) throw new SessionExpiree();
        for (const e of liste) {
          if (!e || e.type !== 'TRAININGTARGET') continue;
          if (typeof e.ListItemId !== 'number') throw new Error('Réponse inattendue de Polar Flow : séance planifiée sans identifiant.');
          const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(e.datetime ?? '');
          if (!m || parId.has(e.ListItemId)) continue;
          parId.set(e.ListItemId, { id: e.ListItemId, nom: e.title, date: m[1], heure: m[2] });
        }
      }
      return [...parId.values()];
    },

    async creerObjectif(corps) {
      const r = await http('POST', '/api/trainingtarget', corps);
      if (r.status === 201) return { ok: true, id: Number(r.texte) };
      if (r.status === 401) throw new SessionExpiree();
      if (r.texte.includes('twoTargetsForSameTime')) {
        return { ok: false, raison: 'créneau déjà occupé par une autre séance' };
      }
      if (r.status === 200 || inattendue(r)) await verifierSession();
      return refus(r.status, r.texte);
    },

    async supprimerObjectif(id) {
      const r = await http('DELETE', `/training/target/${id}`);
      if (r.status === 200) return { ok: true };
      if (r.status === 401) throw new SessionExpiree();
      if (r.texte.includes('deleteError')) return { ok: false, raison: 'séance introuvable' };
      if (inattendue(r)) await verifierSession();
      return refus(r.status, r.texte);
    },
  };
}
