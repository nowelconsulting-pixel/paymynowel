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

Consigne du 01/12/2026 (après phases 3 et 4) : A (schéma 0016) puis C.1 (phase 5 resserrée), mode économe. Branche `phase-5` (part de `phase-4`).

- A : fait (migration 0016, tests du schéma 60, banc Postgres adapté). Décision : `docs/decisions/2026-12-01-accord-humain-positif.md`.
- C.1, à faire dans cet ordre :
  1-5. FAIT : `sellbird/sourcing_fr/` (Recherche d'entreprises, BODACC, France Travail, enrichissement, pipeline), garde QA12, tests `test_sourcing_fr.py`. Réseau : environnement personnel « paymynowel » (deux hôtes publics autorisés) ; filtre IDCC réel = `id_convention_collective`.
  6. Workflow `echantillon-phase-5` prêt (à lancer par Florian). Avant : BLOQUÉ PAR LE RÉSEAU (01/12/2026) : la liaison vers les deux API publiques est coupée (proxy de sortie : « ws_closed_mid_exchange », puis plus aucune réponse). Script prêt : `cd engine && python -m sellbird.sourcing_fr.echantillon 30 ../docs/phases/phase-5-echantillon.md`. Échantillon réel 30 entreprises IDCC 1486 10-49 salariés → `docs/phases/phase-5-echantillon.md`.
- FAIT aussi : 0017 (pied de message strict). FAIT : C.2 (séquence `sequences_fr.py`, alertes sur réponse et demande entrante, formulaires via `inbound.form_senders`, tests `test_parcours_paie.py`). FAIT : C.3 (`web/js/ui/validation.js`, test `tests/web/test_validation.js`). FAIT : C.4 (`docs/phases/mise-en-service.md`, workflows `cycle-moteur`, `migrations-supabase`, `echantillon-phase-5`). Compte rendu : `docs/phases/phase-5.md`. EN ATTENTE DE FLORIAN : lancer `echantillon-phase-5`, vérifier l'échantillon, fournir les éléments de la mise en service. Ancienne note C.4 (`docs/phases/mise-en-service.md`).

Mesures de fin de phase 5 : SQLite 2 834 / 0 échec ; Postgres 2 747 / 0 échec (81 attendus) ; schéma 62 ; cockpit OK. Version de schéma attendue : 17.

## Comment travailler

- Tests du moteur : `cd engine && python -m pytest -q tests` (environnement virtuel : `requirements.txt` + `pytest<9` + `pytest-asyncio<1`). Fin de phase 4 : 2 817 réussis, 481 ignorés, 0 échec.
- Banc Postgres : `cd engine && NRH_BACKEND=pg python -m pytest -q tests` (Postgres local démarré, voir `tests/README.md`) ; `NRH_QA7_STRICT=1` pour voir la vraie cause des échecs attendus du tableau de bord.
- Test du cockpit : `node tests/web/test_chargement.js` (Playwright préinstallé ; `NODE_PATH=$(npm root -g)`).
- Chaque fichier Sellbird modifié reçoit l'en-tête « Modifié par NOWEL RH, AAAA-MM-JJ » et une ligne dans `engine/CHANGELOG-NOWEL-RH.md`.
- Questions non bloquantes : `docs/phases/questions-en-attente.md` + décision dans `docs/decisions/`.
