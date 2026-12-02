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

Session du 02/12/2026, 14 h 30 à 18 h (Paris), arrêt à 17 h 45 au plus tard. Branche `exploitation` (← `phase-8`). Mode économe. Napkin : `.claude/napkin.md`.

- a. FAIT : PR phases 6 à 8 → main (nowelconsulting-pixel/paymynowel#10), sans conflit.
- b. FAIT : jours fériés (Nager.Date, hôte ajouté à l'environnement « paymynowel »), tests `test_jours_feries.py`.
- c. FAIT : supervision (moteur, workflow `if: failure()`, affichage dans « Maintenant »).
- d. FAIT : dernière activité (`personnes.derniere_activite`, SQLite v33, migration 0018) + purge des inactifs à chaque cycle (`compliance.purge_inactifs_mois`, 24 mois, QA19), journalisée par identifiant seulement ; oppositions jamais purgées ; QA18 (journal inaltérable). Tests `test_purge.py`.
- e. FAIT : adaptateur Adzuna (`sourcing_fr/adzuna.py`), prêt à brancher, simulé ; branché dans `sourcer` et `cycle-moteur`.
- f. FAIT : `tests/test_journee_complete.py` (deux bases).
- Suites complètes (02/12, avant la correction de la revue) : SQLite 2 859 réussis, 483 ignorés ; Postgres 2 772 réussis, 81 attendus (QA7), 489 ignorés ; schéma 62 ; cockpit 3/3. ponytail-review : 1 correction appliquée (purge isolée dans le cycle, alerte en cas d'échec).
- QA18 FAIT (réponse de Florian) : migration 0019, `effacer_personne_du_journal` (moteur seul, journalisée), appelée par la purge ; tests `test_purge.py` (Postgres) et schéma. QA19 confirmé (24 mois).
- Écran Transmission du cockpit FAIT (dossier d'une page, résultat en un geste, clavier, état vide) ; `tests/web/test_transmission.js`.
- Session du 02/12/2026 (17 h) : FAIT — test Postgres du résultat de rendez-vous (utilisateur : oui ; lecture : non) ; écran Agents (exécutions, erreurs, dernière réussie, pause globale des envois réservée à l'administrateur et journalisée, migration 0020) ; file LinkedIn manuelle (migration 0021, table `file_linkedin`, 10 par jour au plus, case « fait » seule modifiable, aucune automatisation) ; écran Playbook (versions, comparaison, activation par un administrateur seulement, migration 0022). Tests navigateur : `test_agents.js`, `test_linkedin.js`, `test_playbook.js`. ponytail-review : 3 corrections appliquées (jour de Paris écrit par le moteur, dernière exécution réussie exacte, focus après annulation).
- À FAIRE (prochaine étape exacte) : le moteur ne remplit pas encore `file_linkedin` (5 à 10 personnes par jour, `jour` en heure de Paris, raison, message préparé ; service_role) ; ajouter l'étape au cycle, avec test sur Postgres.
- Suites complètes (02/12, 17 h) : SQLite 2 848 réussis, 483 ignorés ; Postgres 2 760 réussis, 81 attendus (QA7), 489 ignorés ; schéma 67 ; cockpit 7 tests navigateur. Échecs restants, tous hors de ce travail : 11 tests du tableau de bord Sellbird (`test_dashboard_auth.py` ×9, `test_dashboard_signals.py::test_cohort_csv_requires_authorization`, `test_outbox_review.py::test_editing_needs_the_dashboard_token`) qui reçoivent 503 au lieu de 401/403.
- Environnement : `tests/test_dashboard_auth.py` échoue (503 au lieu de 401) y compris sur le commit de départ `caa080d` avec un venv neuf sans versions épinglées ; sans lien avec ce travail, à regarder (dépendance non épinglée ?).
- PR du bloc : nowelconsulting-pixel/paymynowel#11, `exploitation` → `phase-8` (travail de l'après-midi seulement), à fusionner par Florian après la #10. Aucune fusion.

## Comment travailler

- Tests du moteur : `cd engine && python -m pytest -q tests` (environnement virtuel : `requirements.txt` + `pytest<9` + `pytest-asyncio<1`). Fin de phase 4 : 2 817 réussis, 481 ignorés, 0 échec.
- Banc Postgres : `cd engine && NRH_BACKEND=pg python -m pytest -q tests` (Postgres local démarré, voir `tests/README.md`) ; `NRH_QA7_STRICT=1` pour voir la vraie cause des échecs attendus du tableau de bord.
- Test du cockpit : `node tests/web/test_chargement.js` (Playwright préinstallé ; `NODE_PATH=$(npm root -g)`).
- Chaque fichier Sellbird modifié reçoit l'en-tête « Modifié par NOWEL RH, AAAA-MM-JJ » et une ligne dans `engine/CHANGELOG-NOWEL-RH.md`.
- Questions non bloquantes : `docs/phases/questions-en-attente.md` + décision dans `docs/decisions/`.
