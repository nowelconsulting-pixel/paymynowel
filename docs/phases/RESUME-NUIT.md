# Résumé de la nuit du 30/11/2026

Mis à jour à la fin de chaque phase. État au moment de la dernière mise à jour ci-dessous.

## Phases

| Phase | État | Branche | Pull request |
|---|---|---|---|
| 1 — Dépôt unifié et nettoyage | ✅ Terminée | `phase-1` | https://github.com/nowelconsulting-pixel/paymynowel/pull/1 |
| 2 — Schéma Supabase cible | ✅ Terminée (validation du schéma par Florian en attente) | `phase-2` | (voir ci-dessous) |
| 3 — Moteur sur Postgres | ⏳ En cours | `phase-3` | — |
| 4 — Contrôle humain renforcé | Non commencée | — | — |
| 5 — Sourcing français (code et tests simulés) | Non commencée | — | — |

## Tests (avant / après)

| Phase | Avant | Après |
|---|---|---|
| 1 | Moteur : 4 011 réussis, 40 ignorés | Moteur : 2 869 réussis, 480 ignorés (dont 462 reportés), 0 échec ; `node --check` 12/12 ; cockpit chargé sans erreur |
| 2 | Schéma : — | Schéma : 35 réussis sur Postgres 16 local ; moteur inchangé (2 869 / 480 / 0) ; intégrité : 13 contrôles à 0 |

## Critères d'acceptation

- Phase 1 : tous prouvés (`docs/phases/phase-1.md` § 5).
- Phase 2 : techniques prouvés (`docs/phases/phase-2.md` § 4) ; **en attente de vous** : relecture et validation du schéma avant tout projet distant ; vérification sur un vrai Supabase.

## Décisions prises seul

- [Structure du dépôt et nom du paquet](../decisions/2026-11-30-structure-depot.md)
- [Périmètre de web/ en phase 1](../decisions/2026-11-30-perimetre-web-phase-1.md)
- [Base Postgres locale (pas de Docker)](../decisions/2026-12-01-postgres-local.md)
- [Conventions du schéma](../decisions/2026-12-01-conventions-schema.md)

## Questions pour Florian

Voir [questions-en-attente.md](questions-en-attente.md).
