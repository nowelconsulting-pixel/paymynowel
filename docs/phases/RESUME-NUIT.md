# Résumé de la nuit du 30/11/2026

Mis à jour à la fin de chaque phase. État au moment de la dernière mise à jour ci-dessous.

## Phases

| Phase | État | Branche | Pull request |
|---|---|---|---|
| 1 — Dépôt unifié et nettoyage | ✅ Terminée | `phase-1` | https://github.com/nowelconsulting-pixel/paymynowel/pull/1 |
| 2 — Schéma Supabase cible | ✅ Terminée (validation du schéma par Florian en attente) | `phase-2` | https://github.com/nowelconsulting-pixel/paymynowel/pull/2 |
| 3 — Moteur sur Postgres | ⏳ En cours (92 % de la suite verte sur Postgres) | `phase-3` | https://github.com/nowelconsulting-pixel/paymynowel/pull/3 (brouillon) |
| 4 — Contrôle humain renforcé | Non commencée (dépend de la phase 3) | — | — |
| 5 — Sourcing français (code et tests simulés) | Non commencée (après la phase 4) | — | — |

## Tests (avant / après)

| Phase | Avant | Après |
|---|---|---|
| 1 | Moteur : 4 011 réussis, 40 ignorés | Moteur : 2 869 réussis, 480 ignorés (dont 462 reportés), 0 échec ; `node --check` 12/12 ; cockpit chargé sans erreur |
| 2 | Schéma : — | Schéma : 35 réussis sur Postgres 16 local ; moteur inchangé (2 869 / 480 / 0) ; intégrité : 13 contrôles à 0 |
| 3 (en cours) | Moteur sur Postgres : 2 145 réussis, 693 échecs, 36 erreurs | Moteur sur Postgres : 2 652 réussis, 212 échecs, 10 erreurs ; sur SQLite : 2 874 / 480 / 0 (vert à chaque commit) ; schéma : 49 réussis |

## Critères d'acceptation

- Phase 1 : tous prouvés (`docs/phases/phase-1.md` § 5).
- Phase 3 : non atteints à ce stade (100 % sur Postgres, boucle complète en simulation) ; « aucun agent ni signature de StateManager modifiés » respecté jusqu'ici (`docs/phases/phase-3.md` § 4).
- Phase 2 : techniques prouvés (`docs/phases/phase-2.md` § 4) ; **en attente de vous** : relecture et validation du schéma avant tout projet distant ; vérification sur un vrai Supabase.

## Décisions prises seul

- [Structure du dépôt et nom du paquet](../decisions/2026-11-30-structure-depot.md)
- [Périmètre de web/ en phase 1](../decisions/2026-11-30-perimetre-web-phase-1.md)
- [Base Postgres locale (pas de Docker)](../decisions/2026-12-01-postgres-local.md)
- [Conventions du schéma](../decisions/2026-12-01-conventions-schema.md)
- [Architecture du portage sur Postgres](../decisions/2026-12-01-architecture-portage-postgres.md) (avec son complément sur les fonctions de date)
- [Réglages techniques du moteur](../decisions/2026-12-01-reglages-moteur.md)

## Questions pour Florian (les plus importantes d'abord)

1. **Relire et valider le schéma Supabase** (`supabase/migrations/0001` à `0010`, QA4) avant la création du projet dédié. Rien n'a été créé à distance.
2. **QA8** : les états techniques du moteur dans une table `reglages_moteur` plutôt que dans `parametres` (écart au modèle cible). D'accord ?
3. **QA7** : le tableau de bord Sellbird n'est pas porté sur Postgres, car il est retiré en phase 8. Le critère « 100 % sur Postgres » exclut donc ses tests. D'accord ?
4. **QA5** : colonnes reprises de Sellbird gardées en anglais, nouvelles colonnes en français. D'accord ?
5. **QA2** : `web/` ne contient que les couches génériques du socle ; les écrans métier seront faits en phase 8. D'accord ?
6. **QA1, QA3, QA6** : nom technique du paquet, levée de la limite de contacts en phase 5, personnes sans compte.

Détail : [questions-en-attente.md](questions-en-attente.md).

## Pourquoi la nuit s'arrête en phase 3

PROMPT_MAITRE estime la phase 3 à 3 à 4 semaines : 354 requêtes et 49 fragments à rendre communs aux deux bases, et toute la suite à faire tourner sur Postgres. Cette nuit, le socle du portage est posé (backend, noms de tables, banc d'essai, fonctions testées), et 92 % de la suite passe déjà sur Postgres. La phase 4 dépend de la phase 3 (consigne : phases dans l'ordre, critères prouvés) : elle n'a pas été commencée. La reprise est décrite pas à pas dans [REPRISE.md](REPRISE.md) et [phase-3.md](phase-3.md).

## Incident signalé

Un commit de la phase 3 (`79d9b5b`) annonçait « Schéma : 35 réussis » alors qu'un test du schéma échouait (rejeu des migrations). Corrigé dans le commit suivant (`1e2065e`), dont le message le dit explicitement.
