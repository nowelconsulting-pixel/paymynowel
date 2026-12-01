# Questions en attente (non bloquantes)

Questions apparues pendant le travail autonome. Pour chacune, l'option la plus prudente et la plus facile à annuler a été appliquée, avec une décision écrite ; Florian peut la changer.

| N° | Phase | Question | Choix appliqué | Décision |
|---|---|---|---|---|
| QA1 | 1 | Le paquet Python du moteur garde le nom technique `sellbird` (et la commande `sellbird`). Faut-il le renommer (par exemple `nowel_moteur`) ? | Nom gardé (identifiant technique, PROMPT_MAITRE § 3.11) ; le produit s'appelle NOWEL RH partout ailleurs | [structure du dépôt](../decisions/2026-11-30-structure-depot.md) |
| QA2 | 1 | `web/` ne contient en phase 1 que les couches génériques du socle ; les écrans métier seront repris en phase 8. D'accord ? | Écrans métier reportés en phase 8 | [périmètre de web/](../decisions/2026-11-30-perimetre-web-phase-1.md) |
| QA3 | 1 | La levée de la limite de 2 contacts par entreprise (Q1) est faite en phase 5 avec les titres français et les rôles d'achat, pour ne pas multiplier les messages à une même entreprise avant que le modèle relationnel existe. D'accord ? | Levée en phase 5 | ce tableau |
| QA4 | 2 | Le schéma (7 migrations) doit être relu et validé avant toute exécution sur un projet Supabase distant. | En attente : rien n'est créé à distance ; les phases 3 et suivantes travaillent sur la base locale | [phase-2.md](phase-2.md) § 5 |
| QA5 | 2 | Colonnes reprises de Sellbird gardées en anglais, nouvelles colonnes en français. D'accord ? | Mélange gardé (moindre risque pour la phase 3) | [conventions du schéma](../decisions/2026-12-01-conventions-schema.md) |
| QA6 | 2 | Une personne sans compte (demande entrante dont l'entreprise est inconnue) est signalée par le contrôle d'intégrité. Tolérer quelques jours ? | Signalée (option la plus stricte) | [phase-2.md](phase-2.md) § 5 |

