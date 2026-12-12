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

Passe de nuit du 01/12/2026 (mode autonome + économe) : PR unique phase-5 → main ouverte (nowelconsulting-pixel/paymynowel#6, fusion par Florian) ; phase 6 version pilote sur la branche `phase-6` (part de `phase-5`), sans écran. S'arrêter à la fin de la phase 6.

- FAIT : `sellbird/parcours.py` (rôles, relations, deux axes, états et réveils, transfert, opportunités et pipeline après transmission), SQLite v31, branchements (Handler, sourcing), scénarios `tests/test_parcours.py` (6). Décision : `docs/decisions/2026-12-01-parcours-remplace-deals.md`.
- FAIT : suites complètes (SQLite 2 841 / 0 ; Postgres 2 754 / 0, 81 attendus ; schéma 62 ; cockpit OK) ; `docs/phases/phase-6.md` ; RESUME.md ; PR phase-6 → phase-5.
- ARRÊT demandé à la fin de la phase 6. Suite : attendre Florian (fusion de nowelconsulting-pixel/paymynowel#6, échantillon, mise en service, QA15 à QA17).

## Comment travailler

- Tests du moteur : `cd engine && python -m pytest -q tests` (environnement virtuel : `requirements.txt` + `pytest<9` + `pytest-asyncio<1`). Fin de phase 4 : 2 817 réussis, 481 ignorés, 0 échec.
- Banc Postgres : `cd engine && NRH_BACKEND=pg python -m pytest -q tests` (Postgres local démarré, voir `tests/README.md`) ; `NRH_QA7_STRICT=1` pour voir la vraie cause des échecs attendus du tableau de bord.
- Test du cockpit : `node tests/web/test_chargement.js` (Playwright préinstallé ; `NODE_PATH=$(npm root -g)`).
- Chaque fichier Sellbird modifié reçoit l'en-tête « Modifié par NOWEL RH, AAAA-MM-JJ » et une ligne dans `engine/CHANGELOG-NOWEL-RH.md`.
- Questions non bloquantes : `docs/phases/questions-en-attente.md` + décision dans `docs/decisions/`.
