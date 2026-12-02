// Lance Google Chrome avec un profil dédié et exécute les appels HTTP dans la page Polar Flow
// via le protocole DevTools (la session de l'utilisateur reste dans Chrome, jamais lue ici).

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';

const URL_DEPART = 'https://flow.polar.com/diary';
const PREFIXE_FLOW = 'https://flow.polar.com/';
const DELAI_DEMARRAGE_MS = 20_000;
const DELAI_APPEL_MS = 30_000;
const DELAI_SORTIE_MS = 5_000;
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

export class NavigateurFerme extends Error {
  constructor(message = 'La fenêtre Chrome a été fermée.') {
    super(message);
    this.name = 'NavigateurFerme';
  }
}

/** @param {NodeJS.ProcessEnv} [env] */
export function trouverChrome(env = process.env) {
  const relatif = join('Google', 'Chrome', 'Application', 'chrome.exe');
  const candidats = [
    env.POLAR_IMPORT_CHROME,
    env['ProgramFiles(x86)'] && join(env['ProgramFiles(x86)'], relatif),
    env.ProgramFiles && join(env.ProgramFiles, relatif),
    env.LOCALAPPDATA && join(env.LOCALAPPDATA, relatif),
  ];
  const trouve = candidats.find((c) => c && existsSync(c));
  if (!trouve) throw new Error('Chrome introuvable. Indique son chemin dans la variable POLAR_IMPORT_CHROME.');
  return trouve;
}

const portLibre = () =>
  new Promise((resolve, reject) => {
    const serveur = createServer();
    serveur.once('error', reject);
    serveur.listen(0, '127.0.0.1', () => {
      const { port } = serveur.address();
      serveur.close(() => resolve(port));
    });
  });

/** Expression JavaScript exécutée dans la page : un fetch same-origin dont méthode, chemin et corps passent par JSON.stringify. */
export const expression = (methode, chemin, corps) => {
  const entetes = { 'X-Requested-With': 'XMLHttpRequest' };
  if (corps !== undefined) entetes['Content-Type'] = 'application/json';
  const init = { method: methode, credentials: 'same-origin', headers: entetes };
  if (corps !== undefined) init.body = JSON.stringify(corps);
  return `fetch(${JSON.stringify(chemin)}, ${JSON.stringify(init)})` +
    '.then(async (r) => ({ status: r.status, texte: await r.text() }))';
};

/** Envoie une commande CDP unique sur une WebSocket dédiée ; rejette en cas d'échec ou de délai. */
const evaluer = (urlWs, expr) =>
  new Promise((resolve, reject) => {
    let ws;
    const fin = (fn, v) => {
      clearTimeout(minuteur);
      try { ws?.close(); } catch { /* déjà fermée */ }
      fn(v);
    };
    const minuteur = setTimeout(() => fin(reject, new Error('délai dépassé')), DELAI_APPEL_MS);
    try {
      ws = new WebSocket(urlWs);
    } catch (e) {
      return fin(reject, e);
    }
    ws.addEventListener('open', () => ws.send(JSON.stringify({
      id: 1,
      method: 'Runtime.evaluate',
      params: { expression: expr, awaitPromise: true, returnByValue: true },
    })));
    ws.addEventListener('message', (ev) => {
      let m;
      try { m = JSON.parse(String(ev.data)); } catch { return; }
      if (m.id === 1) fin(resolve, m);
    });
    ws.addEventListener('error', () => fin(reject, new Error('connexion DevTools impossible')));
    ws.addEventListener('close', () => fin(reject, new Error('connexion DevTools fermée')));
  });

/** Envoie `Browser.close` sur la WebSocket du navigateur ; se termine dès la réponse, la fermeture de la socket ou un délai. */
const commandeBrowserClose = (urlWs) =>
  new Promise((resolve) => {
    let ws;
    const fin = () => {
      clearTimeout(minuteur);
      try { ws?.close(); } catch { /* déjà fermée */ }
      resolve();
    };
    const minuteur = setTimeout(fin, 2_000);
    try {
      ws = new WebSocket(urlWs);
    } catch {
      return fin();
    }
    ws.addEventListener('open', () => ws.send(JSON.stringify({ id: 1, method: 'Browser.close' })));
    ws.addEventListener('message', fin);
    ws.addEventListener('error', fin);
    ws.addEventListener('close', fin);
  });

/**
 * @param {{profil: string, sansFenetre?: boolean, url?: string}} options
 * @returns {Promise<{http(methode:string, chemin:string, corps?:object): Promise<{status:number, texte:string}>, fermer(): Promise<void>}>}
 */
export async function lancerChrome({ profil, sansFenetre = false, url = URL_DEPART }) {
  const chrome = trouverChrome();
  mkdirSync(profil, { recursive: true });
  const port = await portLibre();
  const args = [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profil}`,
    '--no-first-run',
    '--no-default-browser-check',
    ...(sansFenetre ? ['--headless=new'] : []),
    url,
  ];
  const enfant = spawn(chrome, args, { stdio: 'ignore' });
  let termine = false;
  const sortie = new Promise((resolve) => {
    enfant.once('exit', () => { termine = true; resolve(); });
    enfant.once('error', () => { termine = true; resolve(); });
  });

  const base = `http://127.0.0.1:${port}`;
  const cibles = async () => {
    if (termine) throw new NavigateurFerme();
    try {
      const r = await fetch(`${base}/json`, { signal: AbortSignal.timeout(5_000) });
      return await r.json();
    } catch {
      throw new NavigateurFerme();
    }
  };

  // Demande à Chrome de se fermer proprement (cookies écrits sur disque) via le WebSocket du navigateur.
  const fermetureDouce = async () => {
    try {
      const r = await fetch(`${base}/json/version`, { signal: AbortSignal.timeout(2_000) });
      const { webSocketDebuggerUrl } = await r.json();
      await commandeBrowserClose(webSocketDebuggerUrl);
    } catch { /* Chrome déjà parti ou injoignable : le repli s'en charge */ }
  };

  const fermerReellement = async () => {
    if (termine) return;
    const limite = Symbol('limite');
    const sortiDansLeDelai = async () => (await Promise.race([sortie, attendre(DELAI_SORTIE_MS).then(() => limite)])) !== limite;
    await fermetureDouce();
    if (await sortiDansLeDelai()) return;
    enfant.kill();
    if (await sortiDansLeDelai()) return;
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(enfant.pid), '/T', '/F'], { stdio: 'ignore' });
    else enfant.kill('SIGKILL');
    await sortie;
  };
  let fermeture = null;
  const fermer = () => (fermeture ??= fermerReellement());

  // Attend que le port de débogage réponde.
  const echeance = Date.now() + DELAI_DEMARRAGE_MS;
  for (;;) {
    try {
      await cibles();
      break;
    } catch {
      if (termine || Date.now() > echeance) {
        const arrete = termine;
        await fermer();
        throw new Error(arrete
          ? 'Chrome s\'est arrêté au démarrage. Une fenêtre Chrome de polar-import est peut-être déjà ouverte : ferme-la puis relance.'
          : 'Chrome n\'a pas répondu à temps sur son port de débogage.');
      }
      await attendre(200);
    }
  }

  return {
    async http(methode, chemin, corps) {
      const onglet = (await cibles()).find((c) => c.type === 'page' && c.url?.startsWith(PREFIXE_FLOW));
      if (!onglet?.webSocketDebuggerUrl) return { status: 401, texte: '' };
      let reponse;
      try {
        reponse = await evaluer(onglet.webSocketDebuggerUrl, expression(methode, chemin, corps));
      } catch (e) {
        if (termine) throw new NavigateurFerme();
        return { status: 0, texte: e.message };
      }
      if (reponse.error) return { status: 0, texte: String(reponse.error.message ?? 'erreur DevTools') };
      if (reponse.result?.exceptionDetails) {
        const d = reponse.result.exceptionDetails;
        return { status: 0, texte: String(d.exception?.description ?? d.text ?? 'erreur dans la page') };
      }
      const v = reponse.result?.result?.value;
      return { status: Number(v?.status) || 0, texte: String(v?.texte ?? '') };
    },
    fermer,
  };
}
