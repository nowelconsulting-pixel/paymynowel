# Phase 5 resserrée — circuit étroit (A, C.1 à C.4)

Date : 01/12/2026 · Branche : `phase-5` (part de `phase-4`) · Consignes de Florian du 01/12/2026.

## Fait

| Bloc | Contenu | Preuve |
|---|---|---|
| A | Migration 0016 : accord humain par règle positive, transitions d'envoi, contenu figé, playbooks activés par une personne, journal sans TRUNCATE, fonctions de compatibilité réservées au moteur, contrôle d'intégrité n° 14 | `tests/schema` ; [décision](../decisions/2026-12-01-accord-humain-positif.md) |
| A (suite) | Migration 0017 : à l'envoi, seul le pied de message enregistré par un administrateur s'ajoute (comparaison stricte, en base et avant envoi) ; la prise en main ne change pas le contenu | `test_a_l_envoi_seul_le_pied_configure_s_ajoute` (4 ajouts refusés), `test_a_footer_other_than_the_registered_one_is_never_sent` |
| Gardes actives | Les tests de `test_controle_humain.py` passent par les gardes de la base sur Postgres. Seule la préparation des comptes (exclusion, IDCC) écrit en direct | `test_the_database_guards_are_active_for_the_engine` |
| C.1 | `sellbird/sourcing_fr` : Recherche d'entreprises (IDCC 1486, 10 à 49 salariés), BODACC, France Travail et Reoon prêts à brancher, limiteur 7 appels/s, faits sourcés (source, certitude, lien) ; règle QA12 | `test_sourcing_fr.py` (9), 3 tests QA12 |
| Échantillon | Script `python -m sellbird.sourcing_fr.echantillon` ; workflow `echantillon-phase-5` | ⏳ **Critère en attente de Florian** (lancer le workflow, puis vérifier le tableau) |
| C.2 | Séquence « recrutement paie » en français (3 messages, offre de diagnostic de 30 min, sans modèle de langue) ; alertes immédiates sur réponse et demande entrante ; formulaires du site via `inbound.form_senders` | `test_parcours_paie.py` (5) |
| C.3 | Écran de validation minimal et alertes dans `web/`, branchés sur Supabase ; avertissements au relecteur, jamais bloquants (QA14) | `tests/web/test_validation.js` |
| C.4 | `NRH_BASE` (base de production par l'environnement), commandes `sourcing-fr` et `campagne-paie`, configuration `engine/deploy/sellbird.nowel-rh.yaml`, workflows `cycle-moteur` et `migrations-supabase`, procédure | [mise-en-service.md](mise-en-service.md) |

## Tests (fin de phase)

- SQLite : 2 834 réussis, 0 échec (après correction d'une note de coût), 483 ignorés.
- Postgres : 2 747 réussis, 0 échec, 81 échecs attendus (tableau de bord, QA7).
- Schéma : 62 réussis.
- Cockpit : `test_chargement.js` OK, `test_validation.js` OK.

## Décisions et questions

- Refus avant envoi : « à corriger » ou « annulé » (validé). Ajout à l'envoi : exactement le pied de message enregistré (0017).
- QA12 : règle active par défaut ; la suite héritée de Sellbird tourne sans elle, et elle a ses propres tests (`idcc_verifiee`).
- QA15 : relecture du gabarit, signature, adresse des formulaires du site.
- GitHub ne planifie un workflow que depuis la branche par défaut (`main`) : la mise en service suppose que Florian fusionne les pull requests ou change la branche par défaut. Le workflow d'échantillon a donc aussi un déclencheur sans fusion (fichier `.github/echantillon-phase-5.demande`).
