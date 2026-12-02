# Résumé du travail autonome

Mis à jour à la fin de chaque phase et de chaque session. Dernière mise à jour : 01/12/2026, passe de nuit (suite) : phases 7 et 8 réduite, liste de parité du tableau de bord.

## Phases

| Phase | État | Branche | Pull request |
|---|---|---|---|
| 1 — Dépôt unifié et nettoyage | ✅ Terminée | `phase-1` | https://github.com/nowelconsulting-pixel/paymynowel/pull/1 |
| 2 — Schéma Supabase cible | ✅ Terminée (validation du schéma par Florian en attente) | `phase-2` | https://github.com/nowelconsulting-pixel/paymynowel/pull/2 |
| 3 — Moteur sur Postgres | ✅ Terminée (100 % hors tableau de bord ; un écart signalé, QA11) | `phase-3` | https://github.com/nowelconsulting-pixel/paymynowel/pull/3 |
| 4 — Contrôle humain renforcé | ✅ Terminée | `phase-4` | https://github.com/nowelconsulting-pixel/paymynowel/pull/4 |
| 5 — Circuit étroit (A, C.1 à C.4) | ✅ Fait ; échantillon réel et mise en service en attente de Florian | `phase-5` | https://github.com/nowelconsulting-pixel/paymynowel/pull/5 |
| 6 — Modèle relationnel et parcours (pilote, sans écran) | ✅ Terminée ; QA16, QA17 | `phase-6` | https://github.com/nowelconsulting-pixel/paymynowel/pull/7 |
| 7 — Rédaction, réponses, alertes, playbooks (simulé) | ✅ Terminée ; 2 critères à mesurer avec le vrai modèle | `phase-7` | https://github.com/nowelconsulting-pixel/paymynowel/pull/8 |
| 8 réduite — Maintenant, fiche compte, Budget | ✅ Terminée ; liste de parité faite | `phase-8` | https://github.com/nowelconsulting-pixel/paymynowel/pull/9 |

## Tests (avant / après)

| Phase | Avant | Après |
|---|---|---|
| 1 | Moteur : 4 011 réussis, 40 ignorés | Moteur : 2 869 réussis, 480 ignorés (dont 462 reportés), 0 échec ; `node --check` 12/12 ; cockpit chargé sans erreur |
| 2 | Schéma : — | Schéma : 35 réussis sur Postgres 16 local ; moteur inchangé (2 869 / 480 / 0) ; intégrité : 13 contrôles à 0 |
| 3 | Moteur sur Postgres : 2 145 réussis, 693 échecs, 36 erreurs | Moteur sur Postgres : **2 787 réussis, 0 échec** (81 échecs attendus du tableau de bord, QA7 ; 9 tests propres à SQLite ignorés) ; sur SQLite : 2 876 / 481 / 0 (vert à chaque commit) ; schéma : 49 réussis |

| 4 | Moteur SQLite : 2 876 / 481 / 0 ; Postgres : 2 787 / 0 échec | SQLite : **2 817 réussis, 0 échec** (85 cas du pilote retirés, 30 ajoutés) ; Postgres : **2 728 réussis, 0 échec** (81 attendus, QA7) ; schéma : 51 |

| 6 | SQLite 2 834 / 0 ; Postgres 2 747 / 0 | SQLite **2 841 / 0 échec** ; Postgres **2 754 / 0 échec** (81 attendus) ; schéma 62 ; cockpit OK |

| 7 | SQLite 2 841 / 0 ; Postgres 2 754 / 0 | SQLite **2 848 / 0** ; Postgres **2 761 / 0** (81 attendus) |
| 8 réduite | cockpit : 2 tests | cockpit : **3 tests OK** (chargement, validation, pilote) ; moteur inchangé |

## Critères d'acceptation

- Phase 1 : tous prouvés (`docs/phases/phase-1.md` § 5).
- Phase 3 : prouvés (`docs/phases/phase-3.md` § 4) : 100 % hors tableau de bord, signatures de `StateManager` inchangées, boucle complète en simulation sur Postgres, cycle unique et verrou. **Un écart** : une ligne de `agents/sender.py` (nom de table dans une requête, QA11).
- Phase 4 : prouvés (`docs/phases/phase-4.md` § 3) : pilote automatique retiré du code et de l'interface ; garde (accord humain qui/quand, mention d'information, opposition, compte exclu, convention non vérifiée) ; chaque refus journalisé ; un essai d'envoi non validé par chemin (agent, API, commande, base) ; migration 0015.
- Phase 2 : techniques prouvés (`docs/phases/phase-2.md` § 4) ; **en attente de vous** : relecture et validation du schéma avant tout projet distant ; vérification sur un vrai Supabase.

## Décisions prises seul

- [Structure du dépôt et nom du paquet](../decisions/2026-11-30-structure-depot.md)
- [Périmètre de web/ en phase 1](../decisions/2026-11-30-perimetre-web-phase-1.md)
- [Base Postgres locale (pas de Docker)](../decisions/2026-12-01-postgres-local.md)
- [Conventions du schéma](../decisions/2026-12-01-conventions-schema.md)
- [Architecture du portage sur Postgres](../decisions/2026-12-01-architecture-portage-postgres.md) (avec son complément sur les fonctions de date)
- [Réglages techniques du moteur](../decisions/2026-12-01-reglages-moteur.md) (validé, QA8)
- [Banc Postgres des tests](../decisions/2026-12-01-banc-postgres-des-tests.md)
- [Corrections du schéma 0011 à 0014](../decisions/2026-12-01-corrections-schema-phase-3.md)
- [Contrôle humain renforcé (phase 4)](../decisions/2026-12-01-controle-humain.md)

## Questions pour Florian (les plus importantes d'abord)

1. **Validation du schéma** (PR 2, QA4) : en cours de votre côté. La phase 3 ajoute 4 migrations de correction (0011 à 0014) sans toucher 0001 à 0010 ; elles sont à relire avec le reste. Rien n'a été créé à distance.
2. **QA10** : plan de retrait de la compatibilité de transition (fonctions `datetime`, `instr`… et vue `stage_events`) après la phase 8 ; `rowid` gardé. D'accord ?
3. **QA11** : une ligne de `agents/sender.py` modifiée (nom de table), seul écart au critère « aucun agent modifié ». La laisser jusqu'à la reprise de l'agent ?
4. **QA9** : une personne connue seulement par son numéro de téléphone (migration 0012) : acceptable ?
5. **QA12 à QA14** (phase 4) : n'écrire qu'aux comptes à convention vérifiée ? texte RGPD de la mention d'information ; réutiliser l'ancienne détection des liens « plantés » comme avertissement au relecteur ?
6. QA1, QA3, QA6 : toujours ouvertes (nom du paquet, limite de contacts en phase 5, personnes sans compte).

Détail : [questions-en-attente.md](questions-en-attente.md).

## Session du 01/12/2026 (jour)

- Réponses de Florian consignées (QA2, QA5, QA7, QA8) ; `RESUME-NUIT.md` devient `RESUME.md`.
- Les 30 fichiers de test qui ouvraient SQLite passent par `StateManager` : le banc Postgres mesure réellement le moteur. Il a révélé 7 défauts de requêtes propres à SQLite, corrigés.
- Phase 3 terminée et prouvée (PR 3 prête à relire).
- Phase 4 terminée et prouvée : pilote automatique retiré, garde renforcée et journalisée (PR 4).
- Arrêt après la phase 4, comme demandé : la phase 5 attend votre feu vert.

## Passe de nuit du 01/12/2026

- Pull request unique phases 1 à 5 → `main` : nowelconsulting-pixel/paymynowel#6 (à fusionner par vous pour activer les workflows).
- Phase 6, version pilote : `sellbird/parcours.py` remplace `deals.py` ; les 4 scénarios exigés passent sur SQLite et Postgres. Compte rendu : `docs/phases/phase-6.md`. Questions QA16, QA17.
- Arrêt à la fin de la phase 6, comme demandé.

## Incident signalé

Un commit de la phase 3 (`79d9b5b`) annonçait « Schéma : 35 réussis » alors qu'un test du schéma échouait (rejeu des migrations). Corrigé dans le commit suivant (`1e2065e`), dont le message le dit explicitement.

## Passe de nuit (suite) du 01/12/2026

- **Phase 7** (en code, tests simulés) :
  - QA16 appliqué ;
  - lecteur de réponses : grille de qualification et signaux, avec extraits vérifiés ; alerte immédiate ;
  - playbook IDCC 1486 versionné, amorcé depuis `engine/deploy/playbook-1486.md`, activé par une personne ;
  - dossier de transmission la veille ;
  - consignes et guides en français (`brain.langue: fr`).

  À mesurer avec le vrai modèle, à la mise en service : 30 brouillons relus, 20 réponses de référence.
- **Phase 8 réduite** : écrans Maintenant, Comptes et fiche (grille éditable), Budget ; tests navigateur.
- **Parité du tableau de bord Sellbird** : `docs/phases/parite-tableau-de-bord.md` (115 routes : 8 reprises, 13 en partie, 40 à reprendre, 12 reportées, 42 abandonnées). Rien n'est supprimé.
- **Pull requests** : phases 1 à 5 vers `main` (nowelconsulting-pixel/paymynowel#6) ; phase 6 (nowelconsulting-pixel/paymynowel#7) ; phase 7 (nowelconsulting-pixel/paymynowel#8) ; phase 8 réduite (lien dans le tableau des phases). Aucune fusion.

## Session du 02/12/2026 (après-midi)

Branche `exploitation` (partie de `phase-8`).

- **PR phases 6 à 8 → main** : nowelconsulting-pixel/paymynowel#10, sans conflit, à fusionner après la #6.
- **Jours fériés** : aucun envoi ni relance un jour férié français (API Nager.Date, liste annuelle gardée en base, repli sur les fériés fixes) ; les messages attendent le jour ouvré suivant.
- **Supervision** : la dernière exécution réussie est notée et affichée en haut de « Maintenant » (signalée au-delà de 3 h) ; un cycle en échec crée une alerte, y compris s'il plante dans GitHub Actions.
- **Purge des contacts inactifs** : chaque personne a une date de dernière activité (demande, réponse, envoi). Après 24 mois sans activité (réglable, QA19), elle est supprimée avec ses messages, conversations, demandes, faits, relations, rendez-vous et alertes. Le journal ne garde que son identifiant. La liste d'opposition n'est jamais purgée. Question QA18 : le journal inaltérable garde l'historique antérieur.
- **Adzuna** : second capteur du signal « recrutement paie », prêt à brancher (secrets `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`), testé avec des réponses simulées.
- **Journée complète** : un test enchaîne sourcing, campagne, validation, envoi, réponse, alerte, rendez-vous et dossier de transmission, sur SQLite et sur Postgres.
- **Tests (état final de la PR nowelconsulting-pixel/paymynowel#11)** : SQLite 2 859 réussis, 483 ignorés ; Postgres 2 772 réussis, 81 échecs attendus (QA7), 489 ignorés ; schéma 63 ; cockpit 4 tests navigateur sur 4.
- **Réponses de Florian (QA18, QA19)** : à la purge, les données personnelles de la personne sont aussi retirées de ses entrées du journal par une fonction dédiée (migration 0019), réservée au moteur et journalisée ; l'événement, son type et sa date restent, et le journal reste inaltérable pour tout le reste. 24 mois confirmés.
- **Écran Transmission** : les rendez-vous sans résultat, le dossier d'une page préparé la veille, et le résultat noté en un geste (bon, moyen, mauvais ; touches 1, 2, 3).
- **Agents, file LinkedIn, Playbook (fin d'après-midi)** : l'écran Agents montre les dernières exécutions du moteur, les erreurs et la dernière exécution réussie ; un administrateur peut mettre tous les envois en pause ou les reprendre (journalisé, migration 0020 ; reprendre ne contourne aucun accord). La file LinkedIn manuelle (migration 0021) montre 5 à 10 personnes par jour avec la raison et le message préparé ; on coche « fait » après avoir écrit soi-même sur LinkedIn, rien n'est automatisé. L'écran Playbook liste les versions, compare deux versions ; seul un administrateur en active une (migration 0022). Le résultat d'un rendez-vous enregistré depuis le cockpit est testé sur Postgres. Reste à faire : que le moteur remplisse la file LinkedIn chaque jour.
- **Tests de fin de séance** : SQLite 2 848 réussis, Postgres 2 760 réussis (81 échecs attendus QA7), schéma 67, cockpit 7 tests navigateur. 11 tests du tableau de bord Sellbird échouent (503 au lieu de 401), déjà avant ce travail avec un environnement neuf : à examiner (dépendance non épinglée ?).
