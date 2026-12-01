# Phase 2 — Schéma Supabase cible

Dates : 30/11 → 01/12/2026 (mode autonome) · Branche : `phase-2` (part de `phase-1`) · Référence : PROMPT_MAITRE § 6.2 et § 11, `docs/nowel-rh/D-modele-donnees-cible.md`.

## En bref

- **7 migrations** dans `supabase/migrations/` (0001 à 0007). Chacune est numérotée, s'exécute dans une transaction et peut être rejouée sans effet. Elles créent :
  - **34 tables**, avec la RLS activée sur chacune ;
  - **70 policies** ;
  - **29 triggers** de journal, de garde et d'horodatage ;
  - `parametres.schema_version = 7`.
- **Script d'intégrité** `supabase/checks/integrite.sql` : 13 contrôles, dont 3 critiques (envoi sans accord, envoi vers une opposition, envoi vers un compte exclu). Tous valent 0 sur une base saine, et le test vérifie qu'un problème volontairement introduit est bien détecté.
- **35 tests du schéma**, tous réussis, sur un PostgreSQL 16 local : rejouabilité, droits par rôle, journal, gardes de la file de validation, contraintes, intégrité.
- **Validation du schéma par Florian : en attente.** Aucun projet Supabase distant n'a été créé ni contacté.

## 1. Ce qui a été fait

| Commit | Objet |
|---|---|
| `1009f98` | Décisions : [base locale](../decisions/2026-12-01-postgres-local.md), [conventions du schéma](../decisions/2026-12-01-conventions-schema.md) |
| `03dfbef` | Migrations 0001 à 0007 et couche de compatibilité `supabase/tests/compat_supabase.sql` |
| `a8b01d7` | Script de contrôle d'intégrité |
| `4c2d743` | Tests du schéma (`tests/schema/`) et mode d'emploi (`tests/README.md`) |

### Les migrations

| Migration | Contenu |
|---|---|
| `0001_socle.sql` | Repris du socle : `profiles` avec les rôles `admin`, `user` et `lecture`, fonctions `is_active()`, `is_admin()` et `can_write()`, protection du dernier administrateur. Aussi : `parametres`, le journal `evenements` (inaltérable, alimenté par la fonction `journal()` que l'API ne peut pas appeler), `documents` et leur espace de stockage privé |
| `0002_comptes_personnes.sql` | `comptes` : SIREN unique, IDCC déclarées avec leur certitude, état de la relation (une date de réveil est obligatoire pour un compte en sommeil), exclusion datée automatiquement. `personnes` : rôle dans l'achat, pouvoir, influence, engagement, un seul contact principal par compte, une adresse correspond à une seule personne, nom ou entreprise obligatoire. Puis `relations`, `signal_codes` (niveau par défaut, durée de vie), `observations` (code connu obligatoire, certitude, remplacement au lieu de l'écrasement), `signaux`, `email_patterns`. Enfin `opportunites` : maturité × force de la relation ; une étape seulement après transmission ; motif obligatoire pour « sans suite » |
| `0003_echanges_envoi.sql` | `boites_envoi` (aucun jeton : référence vers Supabase Vault, décision Q9), `campagnes`, `conversations`, `outbox`, `messages` (identifiant externe unique), `reponses_traitees`, `oppositions`, `exchanges`, `rendez_vous` (dossier de transmission, résultat en un geste), `demandes_entrantes`, `retours`. `outbox` porte l'accord daté (`valide_le`), le motif de rejet, les versions successives et la justification ; aucun message n'est approuvé ni envoyé sans accord enregistré |
| `0004_moteur_agents.sql` | `taches` (bail, essais, reprise, une seule tâche active par clé), `executions`, `actions_moteur`, `consommation` et `consommation_jour` (coût en euros, décision Q10), `alertes` à quatre niveaux, `playbooks` (versionnés, une version active par couple IDCC / rôle, activation seulement après validation), `experiences`, `evenements_sortants`, `livraisons_evenements` |
| `0005_journal_gardes.sql` | Horodatage `updated_at`. Journal automatique de 19 tables : qui, quand, avant et après, compte concerné. Gardes de `outbox`, qui s'appliquent aussi au moteur : jamais d'accord ni d'envoi vers une opposition (adresse ou domaine), une personne désinscrite ou un compte exclu ; seul le moteur envoie ; l'accord du navigateur enregistre qui et quand ; un rejet exige un motif ; une modification garde la version précédente. Enfin, un signal « immédiat » crée aussitôt une alerte |
| `0006_securite_rls.sql` | RLS sur les 34 tables. `anon` n'a aucun accès. Le navigateur lit tout si l'utilisateur est actif, et écrit seulement dans les tables métier éditables, pour les rôles `admin` et `user`. Les réglages sont réservés à l'administrateur. Les tables du moteur et le journal sont en lecture seule. Le moteur utilise le rôle de service |
| `0007_parametres_initiaux.sql` | Budget de 20 € par mois, reconduction, plafond journalier calculé, priorité aux réponses à 80 % du plafond, tarifs à renseigner avant la phase 10, modèle selon la tâche, fuseau Europe/Paris, pause des envois, `schema_version`. Une valeur déjà modifiée par Florian n'est jamais écrasée |

### Fichiers lus

`docs/nowel-rh/D-modele-donnees-cible.md`, `B` (statuts et grille), `reference/graffagnino/supabase/schema.sql`, `002`, `004`, `006_v2_crm_sourcing.sql` (journal, policies), `007` (bail des études), le schéma SQLite final de Sellbird (31 tables, obtenu en jouant ses 23 migrations) et les valeurs d'état réellement utilisées par `state.py`.

## 2. Décisions

- [Base Postgres locale et couche de compatibilité Supabase](../decisions/2026-12-01-postgres-local.md). Pas de Docker dans l'environnement : `supabase start` est donc impossible.
- [Conventions du schéma](../decisions/2026-12-01-conventions-schema.md) :
  - tables en français ;
  - colonnes issues de Sellbird gardées en anglais, pour réduire fortement le risque de la phase 3 ;
  - identifiants texte (Q8) ;
  - `NULL` au lieu de `''` pour toutes les références (Q8) ;
  - correspondance complète des tables Sellbird ;
  - `stage_events` non reprise (Q7) ;
  - tables de transition (`thread_json`, `reponses_traitees`).
- **Pilote automatique** : la base accepte encore `approved_by = 'autopilot'` pendant la phase 3, pour que la suite de non-régression tourne à l'identique sur Postgres. La phase 4 ajoutera une migration qui le refuse.

## 3. Tests

| Suite | Avant (fin de phase 1) | Après |
|---|---|---|
| Moteur (`engine/tests`) | 2 869 réussis, 480 ignorés | 2 869 réussis, 480 ignorés, 0 échec (moteur inchangé) |
| Schéma (`tests/schema`) | — | **35 réussis** |
| Cockpit (`tests/web`) | OK | OK |

Les 35 tests du schéma couvrent :
- **Migrations** : numérotées et en transaction ; jouées sur une base vierge, puis rejouées sans effet (même schéma exporté, même contenu de `evenements` et de `parametres`) ; version et budget initial présents ; RLS sur toutes les tables.
- **Droits** :
  - `anon` ne lit rien ;
  - un utilisateur « lecture » lit mais n'écrit nulle part ;
  - un utilisateur inactif ne lit rien ;
  - le navigateur, même administrateur, ne peut écrire dans aucune table du moteur (8 tables testées, dont `evenements`) ;
  - personne ne peut modifier ni supprimer le journal, pas même le moteur ou le propriétaire de la base ;
  - la fonction `journal()` n'est pas appelable par l'API ;
  - le dernier administrateur est protégé.
- **Journal** : une correction de Florian est journalisée avec son auteur ; une action du moteur est journalisée sous l'acteur « moteur ».
- **File de validation** :
  - l'accord enregistre qui et quand ;
  - aucun accord ni envoi sans accord enregistré, même pour le moteur ;
  - le navigateur n'envoie pas et ne retouche pas un message envoyé ;
  - un rejet sans motif est refusé ;
  - une modification garde la version précédente ;
  - aucun accord n'est possible vers une adresse en opposition, un domaine en opposition, une personne désinscrite ou un compte exclu (4 cas).
- **Contraintes** : SIREN unique et bien formé, état « sommeil » avec date de réveil, un seul contact principal, une adresse correspond à une seule personne, nom ou entreprise obligatoire, exclusion datée, étape seulement après transmission, motif obligatoire pour « sans suite », un seul playbook actif et seulement s'il est validé, une seule tâche active par clé, alerte créée sur signal immédiat, code de signal connu obligatoire.
- **Intégrité** : script au vert, puis détection d'un problème volontairement introduit.

## 4. Critères d'acceptation

| Critère (PROMPT_MAITRE § 11, phase 2) | État | Preuve |
|---|---|---|
| Migrations jouées sur une base locale vierge sans erreur, puis rejouées sans effet | ✅ | `test_migrations_sur_base_vierge_puis_rejouees_sans_effet` |
| Tests de policies : un utilisateur « lecture » ne peut rien écrire ; le navigateur ne peut écrire ni dans les tables du moteur ni dans `evenements` | ✅ | `test_un_utilisateur_lecture_ne_peut_rien_ecrire`, `test_le_navigateur_ne_peut_pas_ecrire_dans_les_tables_du_moteur` (8 cas), `test_le_journal_est_inalterable_meme_pour_le_moteur` |
| Script d'intégrité au vert | ✅ | `supabase/checks/integrite.sql` : 13 contrôles à 0 ; `test_le_controle_d_integrite_est_au_vert_puis_detecte_un_probleme` |
| Contraintes demandées : SIREN unique, une personne par adresse, un seul contact principal, motif obligatoire pour « sans suite », statut d'outbox contrôlé, envoi seulement avec accord | ✅ | migrations 0002, 0003 et 0005, et tests correspondants |
| **Schéma relu et validé par Florian avant toute exécution sur un projet distant** | ⏳ **En attente de Florian** | Aucun projet distant créé |
| Vérification sur un vrai Supabase (`supabase start` ou projet dédié) | ⏳ En attente | Impossible sans Docker ; à faire après la validation du schéma |

## 5. Écarts et questions pour Florian

- **Q-schéma-1** (importante) : faut-il relire le schéma ? Les tables, colonnes et règles sont dans les 7 fichiers de `supabase/migrations/`, commentés en français, et la correspondance avec Sellbird est dans la décision sur les conventions. Le projet Supabase dédié ne sera créé qu'après votre accord.
- **Q-schéma-2** : les colonnes reprises de Sellbird restent en anglais, et les nouvelles sont en français. Ce mélange est voulu (moindre risque pour la phase 3). D'accord ?
- **Q-schéma-3** : `personnes.company_id` peut être vide pour une demande entrante dont l'entreprise n'est pas encore connue. Le contrôle d'intégrité n°1 compte ces personnes comme anomalies. Faut-il les tolérer quelques jours (avec une date de création) ?

## 6. Ce que la phase 3 exige

- **Backend `pg:`** dans `engine/sellbird/storage.py`. Bibliothèque : psycopg 3 en mode asynchrone, avec cache de requêtes préparées désactivé (`prepare_threshold=None`) pour le pooler Supabase en mode transaction. À justifier dans une décision écrite.
- **Réécriture** des 354 requêtes et 49 fragments de l'inventaire SQL (annexe A de la phase 0) : noms de tables français, `$n`, `ON CONFLICT`, dates `timestamptz`, `jsonb`, `NULL` au lieu de `''`.
- **Verrou consultatif** (`pg_try_advisory_lock`) et mode « cycle unique » du moteur (hébergement par GitHub Actions).
- **Suite de tests sur SQLite et Postgres.** Il faudra adapter les 37 fichiers de test qui ouvrent SQLite directement.
- **Aucune signature de `StateManager` modifiée.**
- **Pas de script d'import** (Q14 : aucune donnée existante).
