# 04 — Guide de duplication du code

Objectif : créer une nouvelle application (exemple : `nowelrh-prospection`) **avec son propre dépôt, son propre projet Supabase,
son propre site Netlify et ses propres secrets**. Aucune donnée commerciale GRAFFAGNINO n'est copiée : les données vivent dans
Supabase, jamais dans le dépôt, et le nouveau projet Supabase part vide.

## Étape 1 — Préparer le nouveau dépôt

1. Créer un dépôt GitHub vide pour la nouvelle application. Le choix public / privé a des conséquences :
   - **public** : minutes GitHub Actions gratuites (le worker tourne toutes les 5 minutes) ; le code est visible de tous ;
   - **privé** : minutes Actions décomptées du forfait ; à préférer si le code ou les listes métier sont confidentiels.
2. Ne pas « forker » le dépôt GRAFFAGNINO : on veut un historique propre, sans les fichiers spécifiques.

## Étape 2 — Copier le code

Depuis un clone du dépôt GRAFFAGNINO, copier **sans l'historique** (`git archive`), puis supprimer ce qui ne doit pas être repris :

```bash
git archive --format=tar HEAD | (mkdir -p ../nouvelle-app && tar -x -C ../nouvelle-app)
```

### Fichiers à copier tels quels

| Fichier | Pourquoi |
|---|---|
| `js/vendor/` | Bibliothèques (supabase-js, Leaflet si une carte est utile) |
| `js/data/repository.js`, `js/data/supabase-repository.js` | Accès aux données (adapter seulement `TEXTES` / `NULLABLES`) |
| `js/services/auth.js`, `permissions.js`, `images.js` | Socle |
| `js/ui/dom.js`, `record-panel.js`, `pipeline-ui.js`, `relances-view.js`, `documents-view.js`, `appel.js`, `briefing.js`, `elan.js` | Socle d'interface |
| `worker/etudes.mjs`, `worker/package.json`, `worker/package-lock.json` | File de traitements serveur (adapter la liste des fichiers chargés) |
| `netlify/functions/etudes-demarrer.mjs` | Déclenchement du worker (adapter les constantes) |
| `.github/workflows/etudes.yml` | Worker planifié |
| `supabase/schema.sql`, `002`, `003`, `004`, `005`, `006`, `007` | Voir l'étape 6 : à reprendre avec adaptation |

### Fichiers à adapter

| Fichier | Adaptation |
|---|---|
| `index.html` | Titre, logo, menu (retirer « Carte » si inutile), sections, liste des `<script>` |
| `css/app.css` | Jetons `:root` (couleurs, polices) ; supprimer les blocs des modules retirés (classes `.ex-*`, `.gc-*`, `.rd-*` si non repris) |
| `js/config.js` | Nom, URL et clé publishable Supabase, `sessionKey`, toutes les listes métier |
| `js/app.js` | Routes, `reload()` (tables chargées), texte et lien de `ecranMiseAJour()` |
| `js/services/prospects.js` | `createProspect` (champs par défaut), `installer` (conversion propre au métier) |
| `js/services/pipeline.js` | `manques()`, `progression()`, `potentiel()` |
| `js/services/export-xlsx.js` | Colonnes |
| `js/services/entreprises.js` | Ajouter la recherche par critères si nécessaire |
| `js/ui/crm-view.js`, `dashboard-view.js`, `admin-view.js`, `login.js` | Colonnes, filtres, indicateurs, onglets, nom |
| `js/ui/sourcing-view.js`, `js/services/etude-moteur.js` | Garder la liste des études et le mécanisme ; remplacer l'assistant et les étapes |
| `CLAUDE.md`, `README.md`, `netlify.toml` | Règles et documentation de la nouvelle application ; retirer la commande de vérification de la carte |

### Fichiers à supprimer

```bash
cd ../nouvelle-app
rm -rf carte data tools/make_*.py graffagnino-prospection.html img/*
rm .github/workflows/verrou-carte.yml
rm js/data/zones.js js/services/moteur.js js/services/exploration.js js/services/exploration-moteur.js js/services/sourcing.js
rm js/ui/map-view.js js/ui/carte-ajouts.js js/ui/carte-crm.js js/ui/score-view.js js/ui/opportunites-view.js
rm js/ui/foncier-view.js js/ui/exploration-view.js js/ui/radar.js js/ui/visite-view.js
rm -rf docs/CRM-MODELE   # ou le garder comme référence, sans le modifier
```

**Avant de supprimer `js/services/sourcing.js`**, en extraire les fonctions génériques de la file de traitements dans un nouveau
fichier `js/services/etudes.js` (par exemple `GA.etudes`) : `cleLancement`, `demander`, `reveiller`, `pause`, `reprendre`,
`etudeParId`, `listeEtudes`, `chargerEtude`, `decider`, `supprimerEtude`, `acteursDe`. Elles ne dépendent pas du métier géographique
(sauf `chargerEtude`, qui calcule une dimension commerciale à retirer). Remplacer ensuite `GA.sourcing.` par `GA.etudes.` dans
`js/ui/sourcing-view.js` (liste des études), puis réécrire l'assistant de lancement de cet écran pour le métier.

Avant de supprimer `moteur.js` et `sourcing.js`, retirer leurs usages dans les fichiers conservés (recherche : `GA.moteur`,
`GA.sourcing`, `GA.mapView`, `GA.scoreView`, `GA.foncierView`, `GA.radar`, `GA.explorationView`, `GA.ZONES`, `zone_id`).
Points d'appel connus : `js/app.js` (`GA.mapView`), `js/ui/record-panel.js` (score, foncier, zone), `js/ui/dashboard-view.js`
(découverte, études), `js/ui/briefing.js` (5 références), `js/ui/admin-view.js` (réglages du moteur, réseau), `js/ui/pipeline-ui.js` (installation de site), `js/services/pipeline.js` (`potentiel`), `js/ui/dom.js`
(`zoneChip`, `zoneOptions`), `js/services/prospects.js` (`zone`), `worker/etudes.mjs` (liste des fichiers chargés).
`visite-view.js` peut être gardé si le métier comporte des rendez-vous sur place (il dépend de `GA.ZONES` pour la zone la plus proche :
retirer cette partie).

### À ne surtout pas reprendre tels quels

| Élément | Risque |
|---|---|
| `js/config.js` (`supabaseUrl`, `supabaseKey`) | La nouvelle application écrirait dans la base GRAFFAGNINO |
| `netlify/functions/etudes-demarrer.mjs` (constantes `SUPABASE_URL`, `SUPABASE_PUBLIC_KEY`, `DEPOT`) | Vérification des jetons contre le mauvais projet, déclenchement du worker GRAFFAGNINO |
| `js/config.js` (`sessionKey: 'ga.auth.v1'`) | Collision de session si les deux applications partagent un domaine |
| Les blocs d'insertion de 006 (laboratoire de Baillet, secteur « Val-d'Oise », objectif « Deuxième distributeur ») | Données GRAFFAGNINO dans la nouvelle base |
| `CLAUDE.md` tel quel | Règles de la carte verrouillée sans objet, chemins faux |
| Toute exportation de la base GRAFFAGNINO | Interdit : aucune donnée commerciale ne doit être copiée |

## Étape 3 — Nettoyer les éléments métier

Rechercher les termes propres à GRAFFAGNINO et décider pour chacun : supprimer, renommer, ou garder comme générique.

```bash
grep -rniE "graffagnino|baillet|distributeur|emplacement|pizza|laboratoire|zone_id|typologie" index.html js css supabase worker netlify
```

Vocabulaire à remplacer (exemple pour une prospection d'entreprises) : « emplacement » → « entreprise » ; « Installé » → « Client » ;
« distributeur » → « contrat » ; « laboratoire » → supprimé.

## Étape 4 — Renommer et configurer

1. `js/config.js` : `appName`, `sessionKey` (par exemple `nrh.auth.v1`), URL et clé **publishable** du nouveau projet Supabase.
2. `index.html` : `<title>`, logo (`.logo` dans la barre et sur la page de connexion), icônes (`img/favicon.png`, `img/apple-touch-icon.png`).
3. `netlify/functions/etudes-demarrer.mjs` : `SUPABASE_URL`, `SUPABASE_PUBLIC_KEY`, `DEPOT` (propriétaire/nom du nouveau dépôt).
4. `js/app.js` : lien vers la migration dans `ecranMiseAJour()`.

## Étape 5 — Créer le projet Supabase

Voir `05-CONFIGURATION-ET-DEPLOIEMENT.md`, section 1. Un projet par application, jamais partagé.

## Étape 6 — Reprendre et adapter les migrations SQL

Les migrations de GRAFFAGNINO racontent une histoire (V1 puis V2) : elles convertissent d'anciens statuts et sauvegardent des tables.
Sur une base vide, deux options :

**Option A — la plus rapide (exécuter l'historique, puis nettoyer)**

1. Exécuter dans l'ordre : `schema.sql`, `002_documents_visites.sql`, `003_position_fiches.sql`, `004_moteur.sql`,
   `005_suppression_fiches.sql`, `006_v2_crm_sourcing.sql`, `007_etudes_serveur.sql`.
   La conversion V1 → V2 de la 006 ne touche aucune ligne sur une base vide ; ses contrôles finaux doivent afficher `ok = true`,
   sauf « réseau initialisé » qui dépend des insertions GRAFFAGNINO.
2. **Avant** d'exécuter la 006, retirer de sa copie les insertions de données GRAFFAGNINO (section « réseau » : insertions dans
   `sites`, `secteurs`, `objectifs`) et adapter la contrainte `prospects_statut_check`, la liste des rôles de contact et les types
   d'échange si le métier les change.
3. Les tables spécifiques (`sites`, `concurrents`) et colonnes spécifiques (`analyse`, `terrain_*`, `electricite`…) restent présentes
   mais inutilisées : sans risque, mais à documenter.

**Option B — recommandée pour une application durable (un socle propre)**

Écrire une migration unique `supabase/001_socle.sql` qui reprend, sans historique ni données :
`profiles`, `prospects` (colonnes génériques de `02-MODELE-CRM.md`, section 2), `contacts`, `exchanges`, `documents` et le bucket,
`evenements`, `parametres`, `secteurs`, `objectifs`, `lieux`, `etudes` (avec les colonnes de la 007), `etude_lieux`, `acteurs`,
`lieu_acteurs` ; les fonctions `is_admin`, `is_active`, `handle_new_user`, `touch_prospect`, `guard_prospect` (version de la 006),
`guard_last_admin`, `prospect_v2_avant`, `journal`, `prospect_v2_journal`, `contact_v2_journal`, `exchange_v2_journal` ; toutes les
policies et droits ; `schema_version` = 7. Puis une migration `002_<metier>.sql` pour les colonnes et tables du métier.

Dans les deux cas : **ne jamais exécuter une migration sur la base GRAFFAGNINO** depuis la nouvelle application, et vérifier dans
Supabase › Table editor que toutes les tables ont la RLS activée.

## Étape 7 — Comptes et permissions

Voir `06-SECURITE-ET-PERMISSIONS.md`. En résumé : créer les comptes dans Supabase › Authentication › Users › Add user ; le profil est
créé automatiquement par `handle_new_user` ; nommer le premier administrateur avec une requête SQL ; l'application ne crée pas de compte.

## Étape 8 — API et variables

- API publiques sans clé : vérifier qu'elles servent le métier (SIRENE oui ; IGN, OpenStreetMap, carburants : probablement non).
- Secrets : `SUPABASE_DB_URL` (GitHub) et `GITHUB_DISPATCH_TOKEN` (Netlify), propres à la nouvelle application.

## Étape 9 — GitHub Actions

Conserver `etudes.yml`, supprimer `verrou-carte.yml`. Ajouter le secret `SUPABASE_DB_URL`. Lancer « Run workflow » une fois :
le journal doit finir par « Aucune étude en attente. » (ou « SUPABASE_DB_URL absent » si le secret manque).

## Étape 10 — Netlify

Nouveau site relié au nouveau dépôt ; dans `netlify.toml`, remplacer la commande de vérification de la carte (par exemple
`command = "node --check js/app.js"`) ou la retirer. Voir `05-CONFIGURATION-ET-DEPLOIEMENT.md`.

## Étape 11 — Tests

Voir la checklist de recette de `07-GUIDE-AGENT-IA.md`. Au minimum :

```bash
for f in $(git ls-files 'js/*.js' 'js/**/*.js' 'worker/*.mjs' 'netlify/functions/*.mjs'); do node --check "$f" || echo "ERREUR $f"; done
grep -rn "GA\.\(moteur\|sourcing\|mapView\|ZONES\)" js || echo "aucune référence aux modules retirés"
```

Puis parcours manuel : connexion, création d'un dossier, contact, échange, changement d'étape avec ses conditions, abandon avec motif,
relance, cockpit, journal, export Excel, et un traitement serveur (lancement, pause, reprise).

## Étape 12 — Première mise en production

Ordre recommandé : migrations → premier administrateur → secrets → site Netlify → test avec un compte non administrateur →
invitation des utilisateurs. Grouper les changements avant chaque mise en ligne : chaque mise en ligne de production consomme des
crédits Netlify.
