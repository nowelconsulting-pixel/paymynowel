# Questions en attente (non bloquantes)

Questions apparues pendant le travail autonome. Pour chacune, l'option la plus prudente et la plus facile à annuler a été appliquée, avec une décision écrite ; Florian peut la changer.

| N° | Phase | Question | Choix appliqué | Décision |
|---|---|---|---|---|
| QA1 | 1 | Le paquet Python du moteur garde le nom technique `sellbird` (et la commande `sellbird`). Faut-il le renommer (par exemple `nowel_moteur`) ? | Nom gardé (identifiant technique, PROMPT_MAITRE § 3.11) ; le produit s'appelle NOWEL RH partout ailleurs | [structure du dépôt](../decisions/2026-11-30-structure-depot.md) |
| QA2 | 1 | `web/` ne contient en phase 1 que les couches génériques du socle ; les écrans métier seront repris en phase 8. D'accord ? | ✅ Validé par Florian le 01/12/2026. Écrans métier reportés en phase 8 | [périmètre de web/](../decisions/2026-11-30-perimetre-web-phase-1.md) |
| QA3 | 1 | La levée de la limite de 2 contacts par entreprise (Q1) est faite en phase 5 avec les titres français et les rôles d'achat, pour ne pas multiplier les messages à une même entreprise avant que le modèle relationnel existe. D'accord ? | Levée en phase 5 | ce tableau |
| QA4 | 2 | Le schéma (7 migrations) doit être relu et validé avant toute exécution sur un projet Supabase distant. | ⏳ En revue par Florian (PR 2) ; aucun projet distant tant qu'elle n'est pas terminée. En attente : rien n'est créé à distance ; les phases 3 et suivantes travaillent sur la base locale | [phase-2.md](phase-2.md) § 5 |
| QA5 | 2 | Colonnes reprises de Sellbird gardées en anglais, nouvelles colonnes en français. D'accord ? | ✅ Validé par Florian le 01/12/2026. Mélange gardé (moindre risque pour la phase 3) | [conventions du schéma](../decisions/2026-12-01-conventions-schema.md) |
| QA6 | 2 | Une personne sans compte (demande entrante dont l'entreprise est inconnue) est signalée par le contrôle d'intégrité. Tolérer quelques jours ? | Signalée (option la plus stricte) | [phase-2.md](phase-2.md) § 5 |
| QA7 | 3 | Le tableau de bord Sellbird (`dashboard.py`, 114 requêtes) n'est pas porté sur Postgres : il est retiré en phase 8. Ses tests tournent sur SQLite seulement, d'où un écart au critère « 100 % de la suite sur Postgres ». D'accord ? | ✅ Validé par Florian le 01/12/2026 : tableau de bord exclu du critère, ses tests listés à part (`phase-3.md`). Non porté | [architecture du portage](../decisions/2026-12-01-architecture-portage-postgres.md) |
| QA8 | 3 | La table `settings` de Sellbird devient `reglages_moteur` (états techniques du moteur) au lieu d'être absorbée par `parametres` (réglages métier). Écart au modèle cible D. D'accord ? | ✅ Validé par Florian le 01/12/2026 ; `D-modele-donnees-cible.md` mis à jour. Table distincte | [réglages du moteur](../decisions/2026-12-01-reglages-moteur.md) |
| QA9 | 3 | Le moteur accepte une personne connue seulement par son numéro de téléphone (demande entrante par appel) ; le schéma la refusait. Faut-il l'accepter dans NOWEL RH ? | Acceptée (comportement du moteur inchangé), migration 0012 réversible | [corrections du schéma](../decisions/2026-12-01-corrections-schema-phase-3.md) |

