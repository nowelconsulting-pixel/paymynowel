# Reprise — où en est le travail

Travail autonome (consignes de Florian du 30/11 et du 01/12/2026 : phases dans l'ordre, une branche et une pull request par phase, chacune partant de la précédente ; aucune fusion dans `main` ; aucun projet Supabase distant, aucun appel externe, aucun envoi réel ; `RESUME.md` mis à jour à chaque fin de session).

## Mode économe (consigne de Florian du 01/12/2026, toutes les sessions)

1. Reprendre d'ici ; ne relire PROMPT_MAITRE.md et les annexes que par sections utiles.
2. Lire les fichiers par extraits (recherche ciblée, plages de lignes).
3. Pendant le travail : seulement les tests concernés (`pytest -q -x --tb=short`). Suites complètes SQLite + Postgres en fin de phase, sortie dans un fichier, ne rapporter que le résumé et les échecs.
4. Messages courts ; compte rendu seulement en fin de phase.
5. Pas d'exploration « au cas où » : information manquante → question consignée, on continue.
6. Mettre à jour ce fichier (où on en est, prochaine étape exacte) après chaque commit.
7. Contexte plein → /compact plutôt que relire.

## État

| Phase | Branche | État | Compte rendu |
|---|---|---|---|
| 0 | `claude/quirky-johnson-muik54` | Validée par Florian | `phase-0-audit.md` |
| 1 | `phase-1` | Terminée, pull request ouverte | `phase-1.md` |
| 2 | `phase-2` (part de `phase-1`) | Terminée, pull request ouverte (validation du schéma en attente) | `phase-2.md` |
| 3 | `phase-3` (part de `phase-2`) | Terminée, pull request ouverte | `phase-3.md` |
| 4 | `phase-4` (part de `phase-3`) | Terminée, pull request ouverte | `phase-4.md` |

## Prochaine étape exacte

Phases 3 et 4 terminées (consigne du 01/12/2026 : phase 3 puis phase 4). La suite attend Florian :

1. Revue du schéma (PR 2, migrations 0001 à 0015) et des PR 3 et 4.
2. Réponses aux questions QA9 à QA14 (`questions-en-attente.md`).
3. Feu vert pour la phase 5 (sourcing français, PROMPT_MAITRE § 11), à faire sur une branche `phase-5` partant de `phase-4`.

Mesures de fin de phase 4 : SQLite 2 817 / 481 ignorés / 0 échec ; Postgres 2 728 réussis / 0 échec / 81 échecs attendus (tableau de bord) ; schéma 51. Version de schéma attendue : 15.

## Comment travailler

- Tests du moteur : `cd engine && python -m pytest -q tests` (environnement virtuel : `requirements.txt` + `pytest<9` + `pytest-asyncio<1`). Fin de phase 4 : 2 817 réussis, 481 ignorés, 0 échec.
- Banc Postgres : `cd engine && NRH_BACKEND=pg python -m pytest -q tests` (Postgres local démarré, voir `tests/README.md`) ; `NRH_QA7_STRICT=1` pour voir la vraie cause des échecs attendus du tableau de bord.
- Test du cockpit : `node tests/web/test_chargement.js` (Playwright préinstallé ; `NODE_PATH=$(npm root -g)`).
- Chaque fichier Sellbird modifié reçoit l'en-tête « Modifié par NOWEL RH, AAAA-MM-JJ » et une ligne dans `engine/CHANGELOG-NOWEL-RH.md`.
- Questions non bloquantes : `docs/phases/questions-en-attente.md` + décision dans `docs/decisions/`.
