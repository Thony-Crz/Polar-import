# Format de fichier de saison (version 1)

Ce document décrit entièrement le fichier JSON que `polar-import` sait lire. Il est autonome : il suffit de le suivre pour produire un fichier valide. Le fichier est du JSON strict (pas de commentaires, pas de virgule finale), encodé en UTF-8 (un BOM en tête est toléré ; l'UTF-16, par exemple produit par une redirection `>` de PowerShell 5, est refusé).

## Structure générale

```json
{
  "version": 1,
  "defauts": { "heure": "18:00", "sport": "course" },
  "seances": [ ... ]
}
```

| Champ | Obligatoire | Description |
|---|---|---|
| `version` | oui | Doit valoir exactement `1` (nombre). |
| `defauts` | non | Valeurs appliquées aux séances qui ne les précisent pas. |
| `seances` | oui | Liste non vide de séances. |

Tout champ inconnu, à n'importe quel niveau, est une erreur (cela protège des fautes de frappe).

### `defauts`

| Champ | Description | Valeur si absent |
|---|---|---|
| `heure` | Heure de début par défaut, `HH:MM` | `18:00` |
| `sport` | Sport par défaut (voir la table des sports) | `course` |

## Séance

| Champ | Obligatoire | Description |
|---|---|---|
| `date` | oui | `AAAA-MM-JJ`, un jour qui existe (le 2027-02-30 est refusé). |
| `nom` | oui | Texte non vide, 45 caractères au plus, sans espace en début ou en fin, sans caractère de contrôle (retour à la ligne, tabulation…) et sans deux espaces consécutifs. |
| `heure` | non | `HH:MM`, de `00:00` à `23:59`. Sinon `defauts.heure`, sinon `18:00`. |
| `sport` | non | Nom de sport de la table ci-dessous, ou identifiant Polar entier strictement positif. Sinon `defauts.sport`, sinon `course`. La casse compte : `Course` est refusé. |
| `note` | non | Texte, 500 caractères au plus. |
| `phases` | non | Liste non vide de phases et de répétitions (séance « à phases »). |
| `duree` | non | Durée de la séance entière (séance « simple »). |
| `distance_m` | non | Distance de la séance entière en mètres (séance « simple »). |

### Les trois sortes de séance

- **À phases** : le champ `phases` est présent. `duree` et `distance_m` sont alors interdits au niveau de la séance.
- **Simple** : pas de `phases`, mais `duree` **ou** `distance_m` (jamais les deux).
- **Libre** : ni `phases`, ni `duree`, ni `distance_m`. Seuls la date, l'heure, le sport, le nom et la note comptent ; c'est la forme à utiliser pour une séance qu'on ne sait pas découper.

### Durées, distances, heures

- Durée : `MM:SS` (deux chiffres pour les minutes, de 00 à 99, ex. `45:00`) ou `HH:MM:SS` (heures sur un ou deux chiffres, ex. `1:30:00` ou `01:30:00`). Les secondes vont de 00 à 59, et les minutes aussi dans la forme `HH:MM:SS`. Minimum `00:01`, maximum `99:59:59`. Les durées s'écrivent toujours avec les deux-points : `1h` est refusé.
- `distance_m` : entier strictement positif, 9 999 000 au plus (mètres).
- Heure : `HH:MM`, 24 h.

## Phases

Chaque élément de `phases` est soit une phase, soit une répétition.

### Phase

| Champ | Obligatoire | Description |
|---|---|---|
| `duree` ou `distance_m` | oui, exactement l'un des deux | Mêmes formats et limites que ci-dessus. |
| `zones` | non | Zone cible : un entier de 1 à 5 (`3`), ou une paire `[bas, haut]` d'entiers de 1 à 5 avec `bas <= haut` (`[1, 2]`). |
| `type_zones` | non, seulement avec `zones` | `fc` (fréquence cardiaque, par défaut), `allure` ou `puissance`. |
| `nom` | non | Mêmes règles que le nom de séance (non vide, 45 caractères au plus, sans espace de bord, sans caractère de contrôle, sans deux espaces consécutifs). Sinon nom automatique. |

Sans `zones`, la phase n'a pas de cible.

### Répétition

```json
{ "repeter": 8, "phases": [ { ... }, { ... } ] }
```

| Champ | Obligatoire | Description |
|---|---|---|
| `repeter` | oui | Entier de 2 à 99. |
| `phases` | oui | Liste non vide de phases. Une répétition ne peut pas contenir une autre répétition (un seul niveau). |

### Limites sur le nombre de phases

- 20 phases écrites au plus par séance (les phases à l'intérieur d'une répétition comptent une fois chacune).
- 200 phases au plus une fois les répétitions déroulées.

### Noms automatiques des phases

Appliqués quand `nom` est absent :

- Dans la liste principale de la séance (la place d'une phase est celle de son élément dans la liste, répétitions comprises) : le premier élément, s'il s'agit d'une phase et que la liste contient plus d'un élément, s'appelle `Échauffement` ; le dernier, s'il s'agit d'une phase et n'est pas aussi le premier, s'appelle `Retour au calme` ; toutes les autres phases s'appellent `Bloc`.
- À l'intérieur d'une répétition : `Effort` si la phase a des `zones`, `Récup` sinon.

## Règles entre séances

- Deux séances ne peuvent pas avoir la même date **et** la même heure (c'est une erreur, même si leurs noms diffèrent). Flow n'accepte qu'un objectif par créneau.
- Les dates du fichier ne peuvent pas s'étaler sur plus de 731 jours (environ deux ans) entre la plus ancienne et la plus récente : au-delà, c'est presque sûrement une faute d'année.
- Les noms sont comparés avec ceux de l'agenda Flow après normalisation des espaces et de la forme Unicode ; c'est pourquoi les espaces de bord et les doubles espaces sont refusés.
- Si le fichier contient la moindre erreur, rien n'est envoyé : toutes les erreurs sont listées d'un coup.

## Table des sports

| Nom | Identifiant Polar |
|---|---|
| `course` | 1 |
| `trail` | 27 |
| `cross` | 178 |
| `ultra` | 92 |
| `velo` | 2 |
| `vtt` | 5 |
| `ski-rando` | 113 |
| `rando` | 11 |
| `marche` | 3 |
| `muscu` | 15 |
| `autre` | 16 |

Un autre sport Polar peut être désigné directement par son identifiant numérique (`"sport": 17`).

## Exemple complet

Ce fichier contient une séance à phases (avec une répétition), une séance simple et une séance libre.

```json
{
  "version": 1,
  "defauts": { "heure": "18:00", "sport": "course" },
  "seances": [
    {
      "date": "2027-01-06", "heure": "18:30", "sport": "course",
      "nom": "S1 mer - 8 x 1 min vite / 1 min trot",
      "note": "texte libre",
      "phases": [
        { "duree": "20:00", "zones": [1, 2] },
        { "repeter": 8, "phases": [
            { "duree": "01:00", "zones": [4, 5], "nom": "Vite" },
            { "duree": "01:00", "nom": "Trot" } ] },
        { "duree": "10:00", "zones": [1, 2] }
      ]
    },
    { "date": "2027-01-09", "heure": "09:00", "sport": "trail",
      "nom": "S1 sam - 1h EF", "duree": "01:00:00" },
    { "date": "2027-01-10", "sport": "cross",
      "nom": "CROSS n°1", "note": "échauf 25 min, retour 20 min" }
  ]
}
```

## Consigne pour un LLM

Tu convertis un plan d'entraînement en fichier de saison au format ci-dessus.

- Réponds uniquement avec le JSON, sans texte avant ou après.
- Respecte la limite de 45 caractères pour chaque `nom` (séance et phase) : abrège si nécessaire. Pas d'espace en début ou en fin de nom, pas de saut de ligne ni de tabulation, jamais deux espaces d'affilée.
- `distance_m` est un nombre entier de mètres.
- Ne place jamais deux séances à la même date et à la même heure : décale l'heure de l'une des deux.
- Tout ce que tu ne peux pas exprimer avec les champs du format (consignes de ressenti, terrain, matériel, nutrition, variantes…) va dans `note` (500 caractères au plus). En cas de doute sur le découpage d'une séance, fais-en une séance libre avec le détail dans `note`.
- N'invente aucun champ : tout champ inconnu fait rejeter le fichier.
