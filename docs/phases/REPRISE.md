# Reprise — où en est le travail

Mode autonome de nuit du 30/11/2026 (consignes de Florian : phases 1 → 4 puis phase 5 simulée ; une branche et une pull request par phase, chacune partant de la précédente ; aucune fusion dans `main` ; aucun projet Supabase distant, aucun appel externe, aucun envoi réel).

## État

| Phase | Branche | État | Compte rendu |
|---|---|---|---|
| 0 | `claude/quirky-johnson-muik54` | Validée par Florian | `phase-0-audit.md` |
| 1 | `phase-1` | Terminée, pull request ouverte | `phase-1.md` |
| 2 | `phase-2` (part de `phase-1`) | Terminée, pull request ouverte (validation du schéma en attente) | `phase-2.md` |
| 3 | `phase-3` (part de `phase-2`) | À commencer | — |

## Prochaine étape exacte

Phase 3 : créer `phase-3` depuis `phase-2` ; démarrer le Postgres local s'il est arrêté (`tests/README.md`) ; décision écrite sur la bibliothèque (psycopg 3 asynchrone) ; backend `pg:` dans `engine/sellbird/storage.py` ; réécriture des requêtes de `state.py` table par table en s'appuyant sur `docs/phases/phase-0-annexe-sql.md` et `docs/decisions/2026-12-01-conventions-schema.md`.

## Comment travailler

- Tests du moteur : `cd engine && python -m pytest -q tests` (environnement virtuel : `requirements.txt` + `pytest<9` + `pytest-asyncio<1`). Fin de phase 1 : 2 869 réussis, 480 ignorés, 0 échec.
- Test du cockpit : `node tests/web/test_chargement.js` (Playwright préinstallé ; `NODE_PATH=$(npm root -g)`).
- Chaque fichier Sellbird modifié reçoit l'en-tête « Modifié par NOWEL RH, AAAA-MM-JJ » et une ligne dans `engine/CHANGELOG-NOWEL-RH.md`.
- Questions non bloquantes : `docs/phases/questions-en-attente.md` + décision dans `docs/decisions/`.
