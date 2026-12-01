# 01 — Architecture technique

## 1. Pile technique

| Élément | Choix | Où |
|---|---|---|
| Interface | HTML + CSS + JavaScript « vanilla », sans framework ni étape de compilation | `index.html`, `css/app.css`, `js/` |
| Organisation du code | Un espace de noms global `window.GA`, un fichier = un module (IIFE qui renvoie un objet) | tous les `js/**/*.js` |
| Bibliothèques embarquées | `supabase-js` 2.118.0, Leaflet 1.9.4 (copiées dans le dépôt, pas de CDN) | `js/vendor/` |
| Base de données, comptes, fichiers | Supabase (Postgres + Row Level Security, Auth e-mail / mot de passe, Storage) | `supabase/*.sql` |
| Hébergement | Netlify, site statique publié depuis la racine ; une fonction serveur | `netlify.toml`, `netlify/functions/` |
| Traitements longs | Worker Node 22 exécuté par GitHub Actions, connexion Postgres directe (`pg` 8.13.1) | `worker/`, `.github/workflows/etudes.yml` |
| Outils hors ligne | Scripts Python de préparation des données publiques et de construction du fichier unique | `tools/` |

Il n'y a **ni `package.json` à la racine, ni bundler, ni transpilation** : les fichiers servis sont exactement ceux du dépôt.

## 2. Arborescence

```
index.html                  page unique : connexion, barre de menus, 6 sections (vues), panneau latéral, modales
css/app.css                 tout le style ; jetons de design en variables CSS (:root)
js/config.js                configuration et référentiels métier (listes, étapes, libellés) — aucune logique
js/data/
  supabase-repository.js    fabrique du dépôt de données (toutes les requêtes Supabase)
  repository.js             crée le client Supabase et expose GA.repo
  zones.js                  57 zones de la carte GRAFFAGNINO (spécifique)
js/services/                logique métier, sans DOM
js/ui/                      écrans et composants (DOM)
js/app.js                   démarrage, routes, rechargement des données partagées
js/vendor/                  supabase-js, Leaflet
supabase/                   migrations SQL numérotées, à exécuter dans l'ordre
worker/                     worker serveur des traitements longs (package.json, etudes.mjs)
netlify/functions/          fonction « démarrer un traitement maintenant »
.github/workflows/          verrou de la carte (empreinte) et worker planifié
tools/                      préparation des fichiers data/ et du fichier unique graffagnino-prospection.html
data/                       données publiques préparées (25 Mo : carroyage INSEE, BPE, parcelles, gares…) — spécifique
carte/                      carte historique verrouillée + son empreinte SHA-256 — spécifique
img/                        icônes
graffagnino-prospection.html  version « fichier unique » générée par tools/bundle.py
CLAUDE.md, README.md        règles du dépôt et documentation utilisateur
```

## 3. Chargement et couches

Ordre de chargement (balises `<script>` de `index.html`, lignes 96 à 133) : configuration → données → bibliothèques → dépôt →
services → écrans → `app.js`. Chaque fichier ajoute une propriété à `window.GA`.

```mermaid
flowchart TB
  CFG["js/config.js<br/>GA.config, GA.STATUTS, GA.ROLES_CONTACT…"]
  REPO["js/data/supabase-repository.js + repository.js<br/>GA.repo"]
  AUTH["services/auth.js GA.auth<br/>services/permissions.js GA.perm"]
  SVC["services/prospects.js GA.svc<br/>services/pipeline.js GA.pipe<br/>autres services"]
  UI["ui/dom.js GA.ui (outils)<br/>ui/*-view.js, record-panel.js, pipeline-ui.js…"]
  APP["js/app.js GA.app + GA.store"]
  CFG --> REPO --> AUTH --> SVC --> UI --> APP
```

| Couche | Rôle | Règle |
|---|---|---|
| `GA.repo` (`js/data/`) | Seul point d'accès aux données. Méthodes dédiées (`listProspects`, `addExchange`…) et génériques (`lister`, `inserer`, `modifier`, `supprimer`, `upserter`, `getParametre`, `setParametre`, `compter`, `schemaVersion`) | L'interface n'appelle jamais Supabase directement |
| `GA.svc` (`js/services/prospects.js`) | Règles métier et contrôles de droits avant écriture (création, étapes, abandon, pause, transmission, contacts, échanges, documents, utilisateurs) | Contrôles « de confort » : la vraie protection est la RLS |
| `GA.pipe` (`js/services/pipeline.js`) | Règles du pipeline : conditions d'entrée d'étape, avancement, relances en retard, dossiers immobiles, tri « proche de la signature » | Fonctions pures sur `GA.store` |
| `GA.store` (`js/app.js`) | Cache des données partagées : `prospects, users, contacts, sites, secteurs, objectifs, concurrents, seuils` | Rechargé par `GA.app.reload()` après chaque écriture importante |
| Écrans (`js/ui/`) | Rendu par `innerHTML` + gestionnaires, outils communs dans `GA.ui` (`esc`, `toast`, `run`, `modal`, `confirmBox`, formats) | Toujours échapper avec `GA.ui.esc` |

### Navigation

`js/app.js` : routes par fragment d'URL (`#bord`, `#carte`, `#opp`, `#crm`, `#relances`, `#admin`, `#fiche-<id>`).
`show(route)` affiche la section `#view-<route>` de `index.html` et appelle `render()` de la vue correspondante.
Libellés du menu (`index.html`) : Cockpit, Carte, Trouver, Pipeline, À faire, Administration (masqué si non administrateur).
Sur téléphone, le menu devient une barre basse (attribut `data-short`).

### Démarrage

`GA.app.start()` → `GA.auth.restore()` (session Supabase) → `enter()` vérifie `parametres.schema_version` (au moins 6 ;
sinon écran « Mise à jour de la base nécessaire ») → `reload()` charge les données en parallèle (une table absente ne bloque pas :
fonction `sur()`), puis affiche la route.

## 4. Flux d'une écriture typique

```mermaid
sequenceDiagram
  participant U as Écran (record-panel / pipeline-ui)
  participant S as GA.svc
  participant R as GA.repo
  participant DB as Postgres (RLS + triggers)
  U->>S: changerEtape(p, 'discussion', {prochaine_action, date_relance})
  S->>S: GA.pipe.manques(p, cible) — conditions d'entrée
  S->>R: updateProspect(id, patch)
  R->>DB: update prospects … (jeton de l'utilisateur)
  DB->>DB: policies RLS · guard_prospect · prospect_v2_avant (dates, statut_depuis)
  DB->>DB: prospect_v2_journal → evenements (journal inaltérable)
  DB-->>R: ligne mise à jour
  R-->>S: fiche
  S-->>U: puis GA.app.reload() rafraîchit GA.store et les vues
```

## 5. Traitements serveur (file d'attente avec reprise)

Les traitements longs (études d'implantation, explorations de secteur) ne tournent **jamais dans le navigateur** (règle de
`CLAUDE.md`). Mécanisme générique, réutilisable pour tout enrichissement long (ex. Nowel RH : enrichir 500 entreprises) :

```mermaid
sequenceDiagram
  participant UI as Navigateur
  participant DB as Table etudes
  participant FN as Netlify /api/etudes/demarrer
  participant GH as GitHub Actions
  participant W as worker/etudes.mjs
  UI->>DB: insert statut='en_attente', params, progression
  UI->>FN: POST (jeton Supabase de l'utilisateur)
  FN->>FN: vérifie le jeton auprès de Supabase Auth
  FN->>GH: workflow_dispatch (si GITHUB_DISPATCH_TOKEN)
  Note over GH: sinon : cron toutes les 5 min
  GH->>W: node worker/etudes.mjs (≤ 100 min)
  loop tant qu'il reste du travail
    W->>DB: réclame une étude (FOR UPDATE SKIP LOCKED, bail 5 min)
    W->>W: pas(e) = UNE étape courte (moteur partagé)
    W->>DB: enregistre etat, progression, résultats ; prolonge le bail ; lit le statut (pause ?)
  end
  W->>DB: terminee / en_attente (temps écoulé) / echec après 3 essais
  UI->>DB: relit l'état toutes les 5 s tant que l'écran est ouvert
```

- **Fichiers** : `worker/etudes.mjs` (file, bail, essais), `js/services/etude-moteur.js` (aiguillage `pas()` / `progression()`),
  `js/services/exploration-moteur.js` (exploration par cellules), `netlify/functions/etudes-demarrer.mjs`,
  `.github/workflows/etudes.yml`, colonnes ajoutées par `supabase/007_etudes_serveur.sql`.
- **Même code des deux côtés** : le worker charge les fichiers `js/` de l'application dans une machine virtuelle Node
  (`vm.runInThisContext`) et remplace `GA.repo` par une implémentation SQL directe (`worker/etudes.mjs`, lignes 31 à 80).
  Toute la logique de calcul reste donc dans `js/services/`.
- **Reprise** : l'état (`etudes.etat`) est enregistré après chaque étape ; un worker interrompu perd son bail après 5 minutes et
  le passage suivant reprend à l'étape suivante. Les résultats sont écrits avec des `upsert` sur clés uniques : pas de doublon.
- **Pause** : l'interface passe `statut = 'pause'` ; le worker s'arrête à la fin de l'étape en cours.
- **Anti-doublon de lancement** : index unique `etudes_une_active` sur `params->>'cle'` pour les statuts actifs.

## 6. Services externes

Tous sont des API publiques **sans clé**, appelées depuis le navigateur ou le worker (constantes en tête de fichier).

| Service | Usage | Fichier |
|---|---|---|
| Recherche d'entreprises (data.gouv.fr, base SIRENE) | Entreprises autour d'un point, identité d'une société, dirigeants publics | `js/services/entreprises.js`, `moteur.js`, `sourcing.js` |
| Géoplateforme IGN (géocodage, itinéraire, isochrone, fonds de carte) | Adresse → coordonnées, distance routière | `moteur.js`, `sourcing-view.js`, `carte-ajouts.js` |
| API Carto IGN (cadastre, communes, GPU) | Parcelle, zonage PLU | `exploration.js`, `sourcing.js`, `moteur.js` |
| geo.api.gouv.fr | Commune d'un point | `sourcing.js`, `carte-ajouts.js` |
| OpenStreetMap Overpass (3 serveurs) | Commerces, parkings… | `moteur.js` (`overpass()`) |
| data.economie.gouv.fr | Prix des carburants | `sourcing.js` |
| Panoramax | Photos de rue | `moteur.js`, `radar.js` |

Pour Nowel RH, seul le premier (SIRENE) est directement utile ; les autres sont propres au métier géographique de GRAFFAGNINO.

## 7. Déploiement

- **Netlify** (`netlify.toml`) : publication de la racine, commande de construction `sha256sum -c carte/carte.sha256`
  (bloque la mise en ligne si la carte verrouillée a changé), fonctions dans `netlify/functions`. Chaque mise en ligne de production
  consomme des crédits Netlify (offre à crédits) : grouper les mises en ligne.
- **GitHub Actions** : `verrou-carte.yml` (empreinte de la carte à chaque push), `etudes.yml` (worker, déclenchement manuel + cron 5 min,
  groupe de concurrence `worker-etudes`, `npm ci --prefix worker`, secret `SUPABASE_DB_URL`, durée maximale 100 min).
- **Fichier unique** : `python3 -I tools/bundle.py` produit `graffagnino-prospection.html` (styles et scripts intégrés, carte en base64).
  Utile hors ligne ou pour un envoi ; il doit être régénéré après chaque changement de `js/`, `css/` ou `index.html`.

## 8. Variables, secrets et environnements

| Valeur | Où | Nature |
|---|---|---|
| URL du projet Supabase, clé **publishable** | `js/config.js` (`supabaseUrl`, `supabaseKey`) et `netlify/functions/etudes-demarrer.mjs` (constantes) | Publiques par nature (protégées par la RLS) ; à remplacer pour chaque application |
| Clé de session du navigateur | `js/config.js` (`sessionKey`) | À renommer par application (évite les collisions de session sur un même domaine) |
| Dépôt GitHub `propriétaire/nom` | `netlify/functions/etudes-demarrer.mjs` (constante `DEPOT`), lien dans `js/app.js` (`ecranMiseAJour`) | À remplacer |
| `SUPABASE_DB_URL` | Secret GitHub Actions | **Secret** — jamais dans le dépôt |
| `GITHUB_DISPATCH_TOKEN` | Variable d'environnement Netlify | **Secret** — jamais dans le dépôt |
| `WORKER_DUREE_MIN` | `.github/workflows/etudes.yml` | Réglage (100 minutes) |

Il n'existe qu'**un seul environnement** (production) : pas de projet Supabase de recette dans ce dépôt.
**Non vérifiable depuis le dépôt** : les réglages faits dans les consoles Supabase, Netlify et GitHub (comptes, secrets réellement
définis, domaines, sauvegardes automatiques de Supabase).

## 9. Journalisation, erreurs, sauvegardes

- **Journal métier** : table `evenements`, alimentée uniquement par des triggers (`supabase/006_v2_crm_sourcing.sql`, fonctions
  `journal`, `prospect_v2_journal`, `contact_v2_journal`, `exchange_v2_journal`). Lecture seule pour l'API.
- **Erreurs d'interface** : `GA.ui.run(fn, message)` affiche l'erreur dans une notification ; `GA.repo` traduit les erreurs
  Supabase en messages lisibles (tables absentes → migration à exécuter).
- **Erreurs du worker** : `etudes.erreur`, `etudes.tentatives` (3 essais puis statut `echec`), journal de l'exécution dans GitHub Actions.
- **Sauvegardes** : la migration 006 copie les tables dans un schéma `sauvegarde_v1` avant transformation, et `006_retour_arriere.sql`
  permet de revenir en arrière. Aucune sauvegarde planifiée n'est définie dans le dépôt (**Non vérifiable** : celles de Supabase).

## 10. Tests et non-régression

- **Versionné dans le dépôt** : uniquement la vérification d'empreinte de la carte (`verrou-carte.yml`) et la règle
  `node --check` sur les fichiers modifiés (`CLAUDE.md`).
- **Non versionné** : les tests de parcours utilisés pendant le développement (Playwright avec une fausse base Supabase en mémoire,
  et un PostgreSQL local pour le worker) n'ont pas été ajoutés au dépôt. Une nouvelle application devrait en créer et les versionner
  (voir `07-GUIDE-AGENT-IA.md`, checklist de recette).

## 11. Points connus à corriger

- `js/services/sourcing.js`, fonction `labos()` : appelle `M().reglagesSync()`, qui n'existe pas dans `js/services/moteur.js`. Sans
  laboratoire dans la table `sites`, l'appel échoue. `js/services/exploration.js` contourne le problème (`laboRef`).
- `js/services/pipeline.js`, `seuils()` : contient encore un `objectif_hebdo` qui n'est plus affiché (vestige d'une version précédente).
