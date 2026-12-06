# Phase 9 — Supervision, revue du lundi, coûts (et finitions du cockpit)

Date : 06/12/2026 · Branche : `exploitation` (PR nowelconsulting-pixel/paymynowel#11) · Aucun appel au modèle, aucun envoi réel.

## Fait

| Exigence (PROMPT_MAITRE § 8 et § 11) | Où |
|---|---|
| Écran Agents : exécutions, erreurs, dernière exécution réussie, pause globale des envois (administrateur, journalisée) | `web/js/ui/agents.js`, migration 0020 |
| Revue du lundi (cette semaine) : envois, rendez-vous, coût, coût par rendez-vous, réveils, alertes ouvertes ; une par semaine ISO, sans modèle | `engine/sellbird/revue.py`, appelée par le cycle |
| Coût par rendez-vous | revue du lundi et écran Budget |
| Versions de playbook restaurables : une copie inactive de l'ancienne version ; seul un administrateur active (0022) ; aucun prompt modifié sans validation (test) | `playbooks.restaurer`, `web/js/ui/playbook.js` |
| Écran Playbook : versions, comparaison A/B, activation | `web/js/ui/playbook.js` |
| File LinkedIn manuelle : 5 à 10 personnes par jour (limite en base), raison, message à relire, case « fait » ; le moteur la remplit, ne contacte jamais LinkedIn | `engine/sellbird/file_linkedin.py`, migration 0021, `web/js/ui/linkedin.js` |
| Administration : utilisateurs, boîtes d'envoi (plafond, pause), oppositions, mention d'information | `web/js/ui/administration.js` |
| Maintenant : « À surveiller » (5 comptes au plus), « En arrière-plan », « C'est tout pour aujourd'hui » ; recherche globale `Ctrl K` | `web/js/ui/maintenant.js`, `web/js/ui/recherche.js` |

## Pas fait (et pourquoi)

- **Propositions d'amélioration du playbook par l'analyste** (au plus 3 par semaine) et **expériences** : elles demandent le vrai modèle ; aucun appel autorisé avant la mise en service. L'écran Playbook et la restauration sont prêts à les recevoir.
- **Plafonds de dépense par jour** : le paramètre `budget_plafond_jour_eur` existe, l'écran Budget montre le budget du mois ; l'application du plafond par le moteur est à vérifier avec les vrais coûts.
- **Alerte « immédiate » par notification** (navigateur ou e-mail interne) : canal à décider (E-ux-cockpit.md) ; aujourd'hui, tête de la file Maintenant.

## Tests

Voir REPRISE.md pour les chiffres des suites complètes. Nouveaux : `tests/test_file_linkedin.py`, `tests/test_phase9.py` (deux bases), schéma (pause, LinkedIn, playbook, administration), navigateur (`test_agents`, `test_linkedin`, `test_playbook`, `test_administration`, `test_maintenant_recherche`, `test_parcours_cockpit`).
