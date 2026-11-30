# Reprise — où en est le travail

Mode autonome de nuit du 30/11/2026 (consignes de Florian : phases 1 → 4 puis phase 5 simulée ; une branche et une pull request par phase, chacune partant de la précédente ; aucune fusion dans `main` ; aucun projet Supabase distant, aucun appel externe, aucun envoi réel).

## État

| Phase | Branche | État | Compte rendu |
|---|---|---|---|
| 0 | `claude/quirky-johnson-muik54` | Validée par Florian | `phase-0-audit.md` |
| 1 | `phase-1` | Terminée, pull request ouverte | `phase-1.md` |
| 2 | `phase-2` (part de `phase-1`) | À commencer | — |

## Prochaine étape exacte

Phase 2 : créer `phase-2` depuis `phase-1` ; initialiser un Postgres 16 local (binaires dans `/usr/lib/postgresql/16/bin`, à lancer avec un utilisateur non root, données hors dépôt) ; écrire `supabase/migrations/` à partir de `docs/nowel-rh/D-modele-donnees-cible.md` et de `reference/graffagnino/supabase/` ; tests de policies et d'intégrité dans `tests/`.

## Comment travailler

- Tests du moteur : `cd engine && python -m pytest -q tests` (environnement virtuel : `requirements.txt` + `pytest<9` + `pytest-asyncio<1`). Fin de phase 1 : 2 869 réussis, 480 ignorés, 0 échec.
- Test du cockpit : `node tests/web/test_chargement.js` (Playwright préinstallé ; `NODE_PATH=$(npm root -g)`).
- Chaque fichier Sellbird modifié reçoit l'en-tête « Modifié par NOWEL RH, AAAA-MM-JJ » et une ligne dans `engine/CHANGELOG-NOWEL-RH.md`.
- Questions non bloquantes : `docs/phases/questions-en-attente.md` + décision dans `docs/decisions/`.
