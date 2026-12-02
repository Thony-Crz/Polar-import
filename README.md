# polar-import

Importe des séances d'entraînement décrites dans un fichier JSON vers l'agenda de Polar Flow, en pilotant un vrai navigateur Chrome. Aucune dépendance : Node.js seul.

> **Avertissement.** Cet outil s'appuie sur les routes web internes de Polar Flow, qui ne sont pas documentées. Ce n'est pas une API officielle de Polar : elle peut changer ou cesser de fonctionner sans préavis, et son usage peut être contraire aux conditions d'utilisation de Polar. Tu l'utilises à tes risques ; vérifie les conditions de Polar avant de t'en servir.

## Prérequis

- Node.js 22 ou plus récent
- Google Chrome
- Un compte Polar Flow

## Commandes

Toutes les commandes prennent le fichier de saison en argument (format décrit dans [FORMAT.md](FORMAT.md) ; un exemple est dans `exemples/exemple.json`).

```
node polar-import.mjs verifier <fichier>
node polar-import.mjs importer <fichier> [--simulation]
node polar-import.mjs supprimer <fichier> [--oui]
```

- `verifier` contrôle le fichier sans ouvrir Chrome. S'il y a des erreurs, elles sont toutes affichées, suivies de `N erreur(s). Rien n'a été envoyé.` ; sinon un résumé (nombre de séances, période, répartition) suivi de la durée planifiée (`Durée planifiée : 12 h 30`).
- `importer` vérifie le fichier, ouvre Chrome et crée chaque séance dans ton agenda. Avec `--simulation`, rien n'est créé : l'outil indique seulement ce qui le serait. Le bilan est `Créées : a · Déjà présentes : b · Échecs : c` ; en simulation : `Seraient créées : a · Déjà présentes : b · Créneaux occupés : c`.
- `supprimer` retire de ton agenda les séances de ce fichier (même date, heure et nom). Sans `--oui`, il demande confirmation (`oui` ou `non`).

Exemples :

```
node polar-import.mjs verifier exemples/exemple.json
node polar-import.mjs importer ma-saison.json --simulation
node polar-import.mjs importer ma-saison.json
node polar-import.mjs supprimer ma-saison.json
```

Codes de sortie : 0 succès ; 1 fichier illisible ou invalide, échec d'au moins une séance ou opération interrompue ; 2 mauvais usage (l'aide s'affiche) ; 130 interruption par Ctrl+C.

## Première connexion

À la première utilisation de `importer` ou `supprimer`, une fenêtre Chrome dédiée s'ouvre sur Polar Flow. Connecte-toi dans cette fenêtre : l'outil attend (jusqu'à 10 minutes) puis reprend tout seul. L'outil ne voit, ne demande et ne stocke jamais ton mot de passe : la saisie se fait uniquement dans Chrome.

## Pendant une exécution

- Laisse la fenêtre Chrome ouverte et sur Polar Flow pendant toute l'opération : ne la ferme pas, ne quitte pas l'onglet Flow. Si tu la fermes, l'opération s'arrête (`la fenêtre Chrome a été fermée`) ; relance-la, les séances déjà créées ne sont pas recréées.
- Ctrl+C ferme proprement la fenêtre Chrome, affiche `Interrompu.` et quitte avec le code 130. Si une fenêtre Chrome de polar-import reste ouverte malgré tout, ferme-la avant de relancer.

## Profil Chrome et session

Le profil de cette fenêtre Chrome est conservé dans `%LOCALAPPDATA%\polar-import\chrome-profile` (à défaut de la variable `LOCALAPPDATA` : `~/.polar-import/chrome-profile`). Il contient ta session Polar : tant qu'il existe, tu n'as pas à te reconnecter. Traite ce dossier comme un secret : quiconque le copie peut accéder à ton compte Polar. Pour te déconnecter, supprime ce dossier.

Si Chrome n'est pas trouvé automatiquement, indique son chemin dans la variable d'environnement `POLAR_IMPORT_CHROME` (par exemple `C:\Program Files\Google\Chrome\Application\chrome.exe`).

## Doublons

Une séance du fichier est considérée comme déjà présente si ton agenda contient un objectif à la même date, à la même heure et avec le même nom. Elle n'est alors pas recréée : on peut relancer un import sans risque après une interruption.

Les noms sont comparés exactement, après normalisation des espaces (espaces de bord retirées, suites d'espaces réduites à une seule) et de la forme Unicode : c'est vrai pour la détection des doublons comme pour `supprimer`, qui ne retire que les séances dont la date, l'heure et le nom correspondent à ceux du fichier.

Si le créneau d'une séance (même date et même heure) est déjà occupé par une séance d'un autre nom, elle est signalée (`créneau déjà occupé par « … »`) et ignorée : rien n'est envoyé pour elle, et elle compte comme un échec à l'import. Flow n'accepte qu'un objectif par créneau.

## Tests

```
node --test
```

Les tests ne lancent pas Chrome et ne contactent pas Polar. Le test d'intégration avec Chrome n'est exécuté que si la variable `POLAR_IMPORT_IT` est définie.
