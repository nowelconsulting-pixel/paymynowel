# Phase 3 — Moteur sur Postgres (compte rendu d'avancement)

État au 01/12/2026 (fin du travail de nuit) · Branche : `phase-3` (part de `phase-2`) · Référence : PROMPT_MAITRE § 6.2 et § 11.

> **Phase en cours, pas terminée.** PROMPT_MAITRE estime cette phase à 3 à 4 semaines. Ce compte rendu dit exactement où en est le portage, pour qu'une nouvelle session puisse le continuer sans perte (voir aussi `REPRISE.md`). La phase 4 ne commence qu'après la phase 3 : elle n'a donc pas été commencée.

## En bref

| Mesure | Départ (avant tout portage) | Maintenant |
|---|---|---|
| Suite du moteur **sur SQLite** | 2 874 réussis, 480 ignorés, 0 échec | **2 874 réussis, 480 ignorés, 0 échec** (vert à chaque commit) |
| Suite du moteur **sur Postgres** (`NRH_BACKEND=pg`) | 2 145 réussis, 693 échecs, 36 erreurs | **2 652 réussis, 212 échecs, 10 erreurs** (dernière mesure) |
| Tests du schéma (`tests/schema`) | 35 | **49 réussis** |

Le moteur fonctionne déjà sur Postgres pour l'essentiel de ce que couvre la suite : 2 652 tests sur 2 874 (92 %). Sur les 222 restants, environ 130 sont des tests qui ouvrent SQLite directement (à adapter, pas des défauts du moteur).

## 1. Ce qui a été fait

| Commit | Objet |
|---|---|
| `955b2b8` (décision) | [Architecture du portage](../decisions/2026-12-01-architecture-portage-postgres.md) : psycopg 3 asynchrone, mêmes noms de tables, un SQL commun par requête, adaptateur de forme, `NULL` au lieu de `''`, tableau de bord non porté |
| `ae64f7f` | Backend `pg:` (`engine/sellbird/storage_pg.py`) dans le mécanisme de `storage.py`, avec ses tests |
| `a4dc5e7` | Migration SQLite v24 : les 16 tables Sellbird prennent les noms du schéma Postgres ; 277 chaînes SQL mises à jour |
| `79d9b5b` | Tranche 1 : insertions des comptes, personnes et messages en SQL commun ; accord daté (`valide_le`, SQLite v25) ; `reglages_moteur` (SQLite v26, Supabase 0008, [décision](../decisions/2026-12-01-reglages-moteur.md)) ; lignes communes aux deux bases ; banc `NRH_BACKEND=pg` |
| `1e2065e` | Correctif : `schema_version` ne redescend jamais quand on rejoue les migrations |
| `e1856f8` | Tranche 2 : autres insertions (réponses traitées, oppositions, consommation, demandes entrantes) |
| `5365eb7` | Tranche 3 : faits sourcés, `IS DISTINCT FROM`, personne réduite à une adresse |
| `e0e3a40` | Tranche 4 : fonctions de date et JSON au comportement de SQLite (Supabase 0009, testées contre SQLite), `LIKE` sur JSON, restes Codex et Instantly |
| `4579fbd` | Tranche 5 : `stage_events` devient une vue sur le journal (Q7) ; colonne `rowid` (ordre d'insertion) dans Postgres |
| `e33e0d9` | Conversations : références `NULL` ; compte rendu d'avancement |
| (suivant) | Adresse et vérification d'une personne en SQL commun |

Migrations Supabase ajoutées pendant la phase 3 :
- `0008` : réglages du moteur, `instr()` ;
- `0009` : fonctions de date et JSON ;
- `0010` : `rowid` et historique des étapes.

La version attendue du schéma est désormais **10**.

## 2. Décisions

- [Architecture du portage](../decisions/2026-12-01-architecture-portage-postgres.md), avec un complément. Les fonctions `datetime`, `julianday`, `json_valid` et `json_extract` existent côté Postgres, pour les seules formes du moteur : SQLite garde les dates en texte sous deux formats, donc calculer ces dates en Python fausserait les comparaisons côté SQLite.
- [Réglages du moteur](../decisions/2026-12-01-reglages-moteur.md) : table `reglages_moteur` distincte de `parametres` (question QA8).
- Corrections de migrations jamais déployées : le contrôle du fournisseur de boîte est retiré (le moteur enregistre `google`, `microsoft`, `smtp`) ; une personne peut n'avoir qu'une adresse e-mail.
- Pilote automatique : un accord sans auteur enregistré reçoit l'étiquette existante `earlier`. La phase 4 rendra chaque accord humain et nominatif, et refusera `autopilot` dans la base.

## 3. Ce qui reste (dans l'ordre conseillé)

1. **Relancer la mesure Postgres** et traiter les causes restantes par fréquence. Les dernières causes vues :
   - les tests qui ouvrent SQLite directement (31 fichiers, environ 110 échecs) : les faire passer par `StateManager` ;
   - des références `''` écrites ailleurs (mises à jour génériques : `update_conversation`, `update_lead`…) ;
   - les écarts de comportement révélés par les assertions (formats de date rendus, tris, booléens).
2. **`mailboxes.py`, `register.py`, `export.py`, `agents/sender.py`** : vérifier chaque requête directe sur Postgres.
3. **Verrou « un seul moteur »** : `pg_try_advisory_lock` sur Postgres, le fichier PID restant pour SQLite.
4. **Mode « cycle unique »** du moteur (décision d'hébergement : GitHub Actions toutes les heures en journée).
5. **Une boucle complète du moteur en mode simulation sur Postgres** : critère d'acceptation.
6. **Tableau de bord** : non porté (QA7).

## 4. Critères d'acceptation (état)

| Critère | État |
|---|---|
| 100 % de la suite au vert sur Postgres | ⏳ Non atteint : 2 577 sur 2 874 ; tableau de bord hors périmètre (QA7) |
| Aucune signature de `StateManager` modifiée | ✅ À ce stade (le diff ne touche que le texte SQL et les paramètres) |
| Aucun agent modifié pour le changement de base | ✅ À ce stade : `agents/` n'a pas été touché en phase 3 |
| Une boucle complète du moteur sur Postgres local en simulation | ⏳ Non fait |
| Script d'import SQLite → Supabase | Sans objet (Q14 : aucune donnée existante) |

## 5. Tests

- SQLite : `cd engine && python -m pytest -q tests`. Vert à chaque commit de la phase.
- Postgres : `cd engine && NRH_BACKEND=pg python -m pytest -q tests`. Le banc crée une base par test à partir d'un modèle migré ; serveur local décrit dans `tests/README.md`.
- Schéma : `python -m pytest -q tests/schema` (49).
