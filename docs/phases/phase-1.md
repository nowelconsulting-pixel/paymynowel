# Phase 1 — Dépôt unifié et nettoyage

Dates : 30/11/2026 (nuit, mode autonome) · Branche : `phase-1` · Référence : PROMPT_MAITRE § 11, réponses de Florian du 30/11/2026 (Q1 à Q14, consignes 1 à 6).

## En bref

- Le dépôt a sa structure cible :
  - `engine/` : le moteur issu de Sellbird 0.5.0 ;
  - `web/` : les couches génériques du socle ;
  - `supabase/migrations/` ;
  - `tests/` ;
  - `docs/` : avec `LEGAL.md`, les décisions et les comptes rendus.
- **Les 9 fonctions à retirer de l'inventaire sont retirées, sauf le pilote automatique**, laissé à la phase 4 comme prévu. Ont été retirés : Codex, startups, Instantly, LinkedIn automatisé, SMS et consentements, application de bureau, héritage Harvey, services recommandés.
- Les décisions Q1 (`scout.py`), Q3 (« tout approuver ») et Q4 (sources de découverte) sont appliquées.
- **Les 3 fonctions « Reporter » sont désactivées**, avec leurs tests marqués « ignorés pour l'instant » : Precleared, mentions et réseaux sociaux, assistant MCP.
- **Tests du moteur :** de 4 011 réussis / 40 ignorés à **2 869 réussis / 480 ignorés, 0 échec**. Chaque test retiré l'a été avec son module, et chaque retrait est listé ci-dessous.
- `node --check` passe sur les 12 fichiers JavaScript (cockpit et interface Sellbird). Le cockpit se charge sans erreur dans un navigateur automatisé.
- Il ne reste aucun fichier géographique du socle, ni dans `web/` ni dans `reference/graffagnino/`.

## 1. Ce qui a été fait (commits dans l'ordre)

| Commit | Objet | Référence |
|---|---|---|
| `18e0119` | Décisions Q1 à Q14 et hébergement consignés dans A ; constats de l'audit dans C (46 fonctions) ; hébergement en deux modes dans PROMPT_MAITRE (§ 6.1, phase 10) | Consignes 1, 2 et hébergement |
| `849a608` | `CLAUDE.md` de Sellbird et de GRAFFAGNINO renommés en `CLAUDE.reference.md`, avec un avertissement en tête (3 tests lisaient ce fichier par son nom : ils suivent le nouveau nom) | Consigne 3 |
| `4a8aa95` | Archives `.zip` supprimées | Q13 |
| `012570f` | `vendor/sellbird-0.5.0/` déplacé dans `engine/` (renommage git) ; `PROVENANCE.md`, `CHANGELOG-NOWEL-RH.md`, `.gitignore`, `supabase/migrations/`, `tests/` | § 11 phase 1, [décision de structure](../decisions/2026-11-30-structure-depot.md) |
| `21cff1e` | Retrait de l'héritage Harvey | Inventaire n° 42 |
| `3992965` | Retrait de l'application de bureau | n° 40 |
| `8b5c247` | Retrait des services recommandés et des liens d'affiliation | n° 46 |
| `9dec115` | Retrait du fournisseur Codex | n° 3 |
| `71b2c11` | 223 fichiers `__pycache__` venus de l'archive sortis du suivi git | Nettoyage |
| `75b9635` | Retrait d'Instantly (fournisseur par défaut : `gmail` ; valeur `instantly` refusée) | n° 24 |
| `276e7aa` | Retrait des SMS et consentements (normalisation des numéros extraite dans `phones.py` pour `leads.py`) | n° 35 |
| `5a18ae2` | Retrait de la prospection des startups, avec les 3 signaux `YC_BACKED`, `ACCELERATOR`, `FUNDING_ROUND` | n° 12 |
| `5d61bb5` | Retrait de l'automatisation LinkedIn | n° 34, Q1 |
| `cf883c2` | Scout : retrait de la lecture directe des pages de résultats Google, Bing et DuckDuckGo ; Serper seul actif | Q1, Q4 |
| `5ab91f7` | Découverte : retrait d'OSM, DataForSEO Listings et Maps, Scavio Maps ; Serper seule source active | Q4 |
| `8fb0b5c` | Suppression de « tout approuver » | Q3 |
| `d47a10e` | Fonctions reportées désactivées (`sellbird/reporter.py`) | n° 25, 36, 38 (Q2) |
| `f41ac12` | Éléments géographiques retirés de `reference/graffagnino/` | Décision 5, guide 04 |
| `05c7a4d` | `web/` : couches génériques du socle, coquille NOWEL RH, test de fumée | § 11, [décision du périmètre de web/](../decisions/2026-11-30-perimetre-web-phase-1.md) |
| `8b3f841` | `docs/LEGAL.md` | § 10 |

**Ordre suivi (consigne 4).** Pour chaque module, les dépendances cachées de l'audit (§ 3.3) ont été défaites dans le même commit, avant la suppression du module. Exemples :
- `brain.py` avant `codex.py` ;
- `leads.py` avant `consent.py` ;
- `writer`, `handler`, `state` et `profile` avant `startups.py` ;
- `scout.py` avant `linkedin.py` ;
- `discover`, `trulyinbox`, `cli` et `dashboard` avant `recommended.py`.

La suite complète a tourné au vert avant chaque commit.

**Écart à la consigne « un commit par ligne d'inventaire ».** Les trois fonctions « Reporter » (n° 25, 36, 38) partagent un seul commit. Elles utilisent le même mécanisme (`reporter.py`) et les mêmes points d'entrée (`cli.py`, `dashboard.py`), qu'on ne peut pas découper proprement sans commit intermédiaire incohérent.

## 2. Fichiers lus et modifiés

- **Lus en entier ou en grande partie :**
  - pour les modules retirés : leurs points d'appel dans `brain.py`, `agents/sender.py`, `agents/handler.py`, `agents/writer.py`, `agents/scout.py`, `collectors/discover.py`, `collectors/profile.py`, `config.py`, `main.py`, `cli.py`, `setup.py`, `trainer.py`, `state.py` (méthodes concernées), `dashboard.py` (routes concernées), `web/app.js` et `index.html` (parties concernées) ;
  - socle : `docs/CRM-MODELE/04` ; `js/app.js`, `config.js`, `dom.js`, `login.js`, `repository.js`, `supabase-repository.js`, `export-xlsx.js`.
- **Modifiés :** 78 fichiers Sellbird. Chacun porte l'en-tête « Modifié par NOWEL RH, 2026-11-30 » (vérifié par script), et la liste détaillée est dans `engine/CHANGELOG-NOWEL-RH.md`.
- **Créés :**
  - dans le moteur : `engine/sellbird/phones.py`, `engine/sellbird/reporter.py`, `engine/tests/heartbeat_harness.py` ;
  - le cockpit `web/` ;
  - les tests et la documentation : `tests/web/test_chargement.js`, `docs/LEGAL.md`, `reference/GEOGRAPHIQUE-RETIRE.md`, les décisions et les comptes rendus.

## 3. Décisions prises

- [Structure du dépôt et nom du paquet](../decisions/2026-11-30-structure-depot.md) : projet Sellbird entier dans `engine/`, tests du moteur dans `engine/tests/`, paquet nommé `sellbird` (identifiant technique).
- [Périmètre de `web/` en phase 1](../decisions/2026-11-30-perimetre-web-phase-1.md) : couches génériques seulement ; écrans métier en phase 8.
- Inscrites dans `docs/nowel-rh/A-decisions-arbitrages.md` : réponses Q1 à Q14 de Florian, budget de l'API Claude (Q10), hébergement en deux modes.
- Choix techniques pris en cours de route :
  - les tables SQLite des modules retirés (`texts`, `consents`, `phone_blocks`, colonnes `codex_calls`, `instantly_campaign_id`) restent dans les migrations SQLite, qui ne sont jamais modifiées ; le schéma Postgres de la phase 2 ne les reprendra pas ;
  - le refus d'une source de découverte désactivée se fait aux points d'entrée (CLI, tableau de bord), pas dans `run_discovery`, qui reste le mécanisme générique testé avec des sources factices ;
  - les 3 signaux startups sont retirés avec le module n° 12. Les 15 autres signaux marketing seront retirés en phase 5, avec l'arrivée des signaux paie.

## 4. Résultats des tests

### 4.1 Moteur (`cd engine && python -m pytest -q tests`)

| Étape | Réussis | Ignorés | Total | Variation | Motif |
|---|---|---|---|---|---|
| Base phase 0 | 4 011 | 40 | 4 051 | — | — |
| Harvey (n° 42) | 3 990 | 40 | 4 030 | −21 | `test_legacy.py` |
| Bureau (n° 40) | 3 950 | 39 | 3 989 | −41 | `test_tray.py`, `test_login_item.py` |
| Services recommandés (n° 46) | 3 935 | 39 | 3 974 | −15 | `test_recommended.py`, 1 test de lien de parrainage |
| Codex (n° 3) | 3 746 | 18 | 3 764 | −210 | `test_codex*.py` (5 fichiers, dont 21 tests déjà ignorés), tests Codex de `test_brain_provider.py` (remplacés par 3 tests « Claude seul ») |
| Instantly (n° 24) | 3 717 | 18 | 3 735 | −29 | Tests du comportement Instantly (11 fichiers) |
| SMS (n° 35) | 3 685 | 18 | 3 703 | −32 | `test_consent_and_texts.py`, assertions SMS |
| Startups (n° 12) | 3 391 | 18 | 3 409 | −294 | `test_yc_startups.py`, `test_accelerators_funding.py` |
| LinkedIn (n° 34) | 3 388 | 18 | 3 406 | −3 | Tests de l'interrupteur LinkedIn (remplacés par un test d'absence) |
| Q1 (scout) | 3 389 | 18 | 3 407 | +1 | Test « Serper seul » ajouté |
| Q4 (sources) | 3 334 | 18 | 3 352 | −55 | 39 tests des sources retirées (OSM et miroirs Overpass, cartes et annuaires Google, Scavio Maps), dont les cas paramétrés ; 2 tests ajoutés |
| Q3 (tout approuver) | 3 331 | 18 | 3 349 | −3 | 2 tests « tout approuver » remplacés par 2 tests d'absence ; une route retirée des listes paramétrées |
| Reporter (n° 25, 36, 38) | **2 869** | **480** | 3 349 | 0 | 462 tests marqués « ignorés pour l'instant » (14 fichiers) |

Les 18 tests ignorés hors Reporter le sont pour une raison d'environnement : CLI Claude, empaquetage, Windows. Ils sont tous listés dans le compte rendu de la phase 0. Aucun test n'a été désactivé pour obtenir du vert. Les tests retirés l'ont été avec leur module, ou parce qu'ils testaient une source retirée. Les tests adaptés figurent dans les messages de commit.

**Couverture perdue à signaler.** En retirant OpenStreetMap, quelques tests génériques de la découverte disparaissent aussi, parce qu'ils utilisaient OSM comme source par défaut :
- menu des sources ;
- clé manquante ;
- relance qui retrouve les entreprises connues ;
- entreprises sans site.

Le mécanisme reste couvert par les autres tests de `test_discover.py` (budget, coupure, doublons, observations…). À compléter en phase 5 avec la source SIRENE.

### 4.2 Cockpit

- `node --check` : 12 fichiers JavaScript (10 dans `web/`, 2 dans `engine/sellbird/web/`), 0 échec.
- `node tests/web/test_chargement.js` : OK. Le cockpit se charge sans erreur JavaScript et annonce que le projet Supabase n'est pas encore renseigné. Aucun appel réseau.

## 5. Critères d'acceptation

| Critère (PROMPT_MAITRE § 11, phase 1) | État | Preuve |
|---|---|---|
| La suite de tests Sellbird passe, hors tests des modules retirés (listés et justifiés) | ✅ | § 4.1 : 2 869 réussis, 0 échec ; chaque retrait est justifié dans son commit |
| `node --check` passe sur tout le JavaScript | ✅ | § 4.2 |
| Aucun fichier géographique ne subsiste (liste vérifiée) | ✅ | `reference/GEOGRAPHIQUE-RETIRE.md` ; aucune occurrence de Leaflet, Overpass, Nominatim ou zones dans `web/`. Quelques fichiers restants de `reference/graffagnino/` (écrans métier) citent encore des modules retirés : ils servent de référence et ne sont pas exécutés |
| Chaque retrait renvoie à l'inventaire | ✅ | Messages de commit et `engine/CHANGELOG-NOWEL-RH.md` (colonne « Référence ») |
| Modules Reporter désactivés, pas supprimés | ✅ | `sellbird/reporter.py`, commit `d47a10e` |
| `docs/LEGAL.md` | ✅ | Créé |
| Branche dédiée et pull request | ✅ | Branche `phase-1` (lien de la pull request dans `RESUME-NUIT.md`) |

## 6. Écarts et questions pour Florian

- **QA1 à QA3** : voir [questions-en-attente.md](questions-en-attente.md) (nom du paquet, périmètre de `web/`, levée de la limite de contacts en phase 5).
- **Interface Sellbird** (`engine/sellbird/web/`). Elle garde des écrans morts : écrans SMS, mentions et réglages Instantly côté affichage. Le serveur ne les sert plus, mais leur code JavaScript est toujours là. Comme prévu, l'interface entière est retirée en phase 8, après la liste de parité.
- **Mode « cycle unique »** du moteur (hébergement, décision du 30/11/2026). Il n'existe pas encore : à créer avec le verrou Postgres en phase 3 (voir § 7).

## 7. Ce que la phase suivante exige (phase 2 : schéma Supabase cible)

- Postgres local : les binaires PostgreSQL 16 sont présents dans l'environnement, et un cluster local sera initialisé. **Aucun projet Supabase distant.**
- Migrations numérotées et rejouables dans `supabase/migrations/` :
  - les tables de `D-modele-donnees-cible.md` ;
  - les tables du socle (`profiles`, `parametres`, `documents`, `exchanges`, `evenements`, `taches`) ;
  - la RLS, les triggers de garde et de journal repris du socle (`reference/graffagnino/supabase/`) ;
  - `parametres.schema_version` ;
  - les tables du budget (tarifs, budget du mois, reconduction : décision Q10).
- Décisions écrites à prendre :
  - identifiants texte pour les tables issues de Sellbird (Q8) ;
  - `NULL` au lieu de `''` (Q8) ;
  - correspondance des noms de tables.
- Script d'intégrité `supabase/checks/`.
- Tests des policies et du journal.
- Validation du schéma par Florian : **en attente**.
