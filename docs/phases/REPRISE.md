# Reprise — où en est le travail

Travail autonome (consignes de Florian du 30/11 et du 01/12/2026 : phases dans l'ordre, une branche et une pull request par phase, chacune partant de la précédente ; aucune fusion dans `main` ; aucun projet Supabase distant, aucun appel externe, aucun envoi réel ; `RESUME.md` mis à jour à chaque fin de session).

## État

| Phase | Branche | État | Compte rendu |
|---|---|---|---|
| 0 | `claude/quirky-johnson-muik54` | Validée par Florian | `phase-0-audit.md` |
| 1 | `phase-1` | Terminée, pull request ouverte | `phase-1.md` |
| 2 | `phase-2` (part de `phase-1`) | Terminée, pull request ouverte (validation du schéma en attente) | `phase-2.md` |
| 3 | `phase-3` (part de `phase-2`) | Terminée, pull request ouverte | `phase-3.md` |
| 4 | `phase-4` (part de `phase-3`) | **En cours** | `phase-4.md` (à écrire en fin de phase) |

## Prochaine étape exacte

Phase 4 (contrôle humain renforcé, PROMPT_MAITRE § 11) sur la branche `phase-4` :

1. Retirer le pilote automatique (`sending_mode.py`, réglage `require_approval`, routes et commandes associées) ; « approve-all » est déjà retiré (phase 1).
2. La garde avant envoi refuse : sans accord humain enregistré (qui et quand), sans mention d'information, vers une opposition, vers un compte exclu ou client, IDCC non confirmée.
3. Migration Supabase qui refuse `approved_by = 'autopilot'` (et les accords sans auteur nominatif).
4. Un test par chemin de code, sur SQLite et sur le banc Postgres.

Mesures de fin de phase 3 : SQLite 2 876 / 481 ignorés / 0 échec ; Postgres 2 787 réussis / 0 échec / 81 échecs attendus (tableau de bord) ; schéma 49. Version de schéma attendue : 14.

## Comment travailler

- Tests du moteur : `cd engine && python -m pytest -q tests` (environnement virtuel : `requirements.txt` + `pytest<9` + `pytest-asyncio<1`). Fin de phase 3 : 2 876 réussis, 481 ignorés, 0 échec.
- Banc Postgres : `cd engine && NRH_BACKEND=pg python -m pytest -q tests` (Postgres local démarré, voir `tests/README.md`) ; `NRH_QA7_STRICT=1` pour voir la vraie cause des échecs attendus du tableau de bord.
- Test du cockpit : `node tests/web/test_chargement.js` (Playwright préinstallé ; `NODE_PATH=$(npm root -g)`).
- Chaque fichier Sellbird modifié reçoit l'en-tête « Modifié par NOWEL RH, AAAA-MM-JJ » et une ligne dans `engine/CHANGELOG-NOWEL-RH.md`.
- Questions non bloquantes : `docs/phases/questions-en-attente.md` + décision dans `docs/decisions/`.
