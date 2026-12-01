# Reprise — où en est le travail

Mode autonome de nuit du 30/11/2026 (consignes de Florian : phases 1 → 4 puis phase 5 simulée ; une branche et une pull request par phase, chacune partant de la précédente ; aucune fusion dans `main` ; aucun projet Supabase distant, aucun appel externe, aucun envoi réel).

## État

| Phase | Branche | État | Compte rendu |
|---|---|---|---|
| 0 | `claude/quirky-johnson-muik54` | Validée par Florian | `phase-0-audit.md` |
| 1 | `phase-1` | Terminée, pull request ouverte | `phase-1.md` |
| 2 | `phase-2` (part de `phase-1`) | Terminée, pull request ouverte (validation du schéma en attente) | `phase-2.md` |
| 3 | `phase-3` (part de `phase-2`) | **En cours** : backend `pg:`, noms de tables communs, tranche 1 du portage | `phase-3.md` (à écrire en fin de phase) |

## Prochaine étape exacte

Phase 3, portage requête par requête (`engine/sellbird/state.py` d'abord, puis `mailboxes.py`, `register.py`, `export.py`, `agents/sender.py`) :

1. Démarrer le Postgres local s'il est arrêté (`tests/README.md`).
2. Mesurer : `cd engine && NRH_BACKEND=pg python -m pytest -q -rf tests` ; regrouper les erreurs par cause (`grep -E '^E +(psycopg|sqlite3)'`).
3. Réécrire en SQL commun (décision « architecture du portage ») : `ON CONFLICT` au lieu de `INSERT OR IGNORE/REPLACE` ; dates calculées en Python au lieu de `datetime('now', …)` / `date()` / `julianday` ; tri par `created_at, id` au lieu de `rowid` ; `NULLIF(?, '')` à l'écriture et `COALESCE(x, '')` à la lecture pour les colonnes de `storage.COLONNES_VIDES` ; booléens Python ; JSON via une fonction de dialecte.
4. Après chaque tranche : suite SQLite au vert (obligatoire), tests du schéma au vert, commit, nouvelle mesure Postgres.
5. Reste à traiter : `stage_events` (absente de Postgres, Q7 : l'historique passe par le journal des personnes), tests qui ouvrent SQLite directement (37 fichiers), verrou consultatif (`pg_try_advisory_lock`), mode « cycle unique » du moteur, tableau de bord non porté (QA7).

Mesures Postgres : départ 2 145 réussis / 693 échecs / 36 erreurs ; dernière : 2 652 réussis / 212 échecs / 10 erreurs (les intermédiaires sont dans les messages de commit). Version de schéma attendue : 10.

## Comment travailler

- Tests du moteur : `cd engine && python -m pytest -q tests` (environnement virtuel : `requirements.txt` + `pytest<9` + `pytest-asyncio<1`). Fin de phase 1 : 2 869 réussis, 480 ignorés, 0 échec.
- Test du cockpit : `node tests/web/test_chargement.js` (Playwright préinstallé ; `NODE_PATH=$(npm root -g)`).
- Chaque fichier Sellbird modifié reçoit l'en-tête « Modifié par NOWEL RH, AAAA-MM-JJ » et une ligne dans `engine/CHANGELOG-NOWEL-RH.md`.
- Questions non bloquantes : `docs/phases/questions-en-attente.md` + décision dans `docs/decisions/`.
