# Résumé de la nuit du 30/11/2026

Mis à jour à la fin de chaque phase. État au moment de la dernière mise à jour ci-dessous.

## Phases

| Phase | État | Branche | Pull request |
|---|---|---|---|
| 1 — Dépôt unifié et nettoyage | ✅ Terminée | `phase-1` | https://github.com/nowelconsulting-pixel/paymynowel/pull/1 |
| 2 — Schéma Supabase cible | ⏳ En cours | `phase-2` | — |
| 3 — Moteur sur Postgres | Non commencée | — | — |
| 4 — Contrôle humain renforcé | Non commencée | — | — |
| 5 — Sourcing français (code et tests simulés) | Non commencée | — | — |

## Tests (avant / après)

| Phase | Avant | Après |
|---|---|---|
| 1 | Moteur : 4 011 réussis, 40 ignorés | Moteur : 2 869 réussis, 480 ignorés (dont 462 reportés), 0 échec ; `node --check` 12/12 ; cockpit chargé sans erreur |

## Critères d'acceptation

- Phase 1 : tous prouvés (`docs/phases/phase-1.md` § 5).

## Décisions prises seul

- [Structure du dépôt et nom du paquet](../decisions/2026-11-30-structure-depot.md)
- [Périmètre de web/ en phase 1](../decisions/2026-11-30-perimetre-web-phase-1.md)

## Questions pour Florian

Voir [questions-en-attente.md](questions-en-attente.md).
