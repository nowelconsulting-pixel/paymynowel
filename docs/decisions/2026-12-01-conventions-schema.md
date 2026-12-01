# 2026-12-01 — Conventions du schéma Supabase (phase 2)

## Noms

- **Tables en français**, alignées sur `D-modele-donnees-cible.md` et le socle (PROMPT_MAITRE § 6.2.4).
- **Colonnes issues de Sellbird gardées en anglais** (`name`, `domain`, `company_id`, `first_name`, `status`, `send_at`…) ; **colonnes nouvelles en français** (`siren`, `idcc`, `etat_relation`, `role_achat`, `valide_le`…). Raison : PROMPT_MAITRE § 3.11 (« les identifiants techniques existants de Sellbird restent en anglais ») et surtout le risque de la phase 3. Les 354 requêtes de Sellbird sont réécrites pour Postgres ; garder leurs noms de colonnes limite la réécriture aux noms de tables et à la syntaxe, et évite une seconde traduction source d'erreurs. La couche de stockage ne traduit que les noms de tables.
- **Valeurs d'état de Sellbird gardées** (`pending_review`, `approved`, `sent`… pour `outbox` ; `new`, `contacted`… pour les personnes) : ce sont des identifiants techniques lus par le moteur. Les libellés français sont l'affaire du cockpit. Deux états NOWEL RH s'ajoutent à `outbox` : `a_corriger`, `bloque`.

| Sellbird (SQLite) | NOWEL RH (Postgres) |
|---|---|
| `companies` | `comptes` |
| `prospects` | `personnes` |
| `campaigns`, `campaign_mailboxes` | `campagnes`, `campagnes_boites` |
| `mailboxes` | `boites_envoi` |
| `suppressions` (+ `compliance.do_not_contact`) | `oppositions` |
| `meetings` | `rendez_vous` |
| `leads` | `demandes_entrantes` |
| `feedback` | `retours` |
| `runs` | `executions` |
| `actions` | `actions_moteur` (recopiées dans `evenements` par trigger) |
| `usage_events`, `usage_log` | `consommation`, `consommation_jour` |
| `events`, `event_deliveries` | `evenements_sortants`, `livraisons_evenements` |
| `processed_replies` | `reponses_traitees` (transition ; `messages.message_id_externe` à terme) |
| `settings` | `parametres` (valeurs en `jsonb`) |
| `conversations`, `outbox`, `observations`, `signal_codes`, `email_patterns` | mêmes noms |
| `stage_events` (Q7), `texts`, `consents`, `phone_blocks`, `mentions`, `mention_watches`, `social_posts`, `social_playbooks`, `agent_requests` | non reprises |

## Identifiants et valeurs vides (décision Q8 de Florian)

- **Identifiants texte** (`text`, valeur par défaut `gen_random_uuid()::text`) pour toutes les tables métier : le moteur génère déjà des identifiants texte. Exception : `profiles.id` et les auteurs (`auteur_id`, `responsable_id`…) restent des `uuid`, imposés par Supabase Auth.
- **`NULL` au lieu de `''`** pour toute référence (`company_id`, `campaign_id`, `mailbox_id`…), pour l'adresse e-mail, le domaine, le SIREN et tout identifiant externe : les clés étrangères et les index d'unicité partiels (`where … is not null`) deviennent possibles. Les champs de texte libre restent `not null default ''`, comme dans le socle.
- Dates en `timestamptz` ; booléens en `boolean` ; listes et objets en `jsonb`.

## Sécurité et journal

- RLS sur chaque table. Navigateur : lecture pour les utilisateurs actifs ; écriture seulement dans les tables métier éditables, pour `admin` et `user` (le rôle `lecture` n'écrit rien) ; tables du moteur, journal et exécutions en lecture seule. `anon` : rien. Moteur : rôle de service.
- `evenements` : alimenté **uniquement** par triggers (`journaliser`, fonction `journal` non appelable par l'API) ; inaltérable pour tous, propriétaire compris.
- Gardes de `outbox` (triggers, donc aussi pour le moteur) : aucun accord ni envoi vers une opposition, une personne désinscrite ou un compte exclu ; le navigateur ne fait jamais passer un message à « en cours d'envoi » ou « envoyé » ; l'accord d'une personne connectée enregistre qui et quand ; un rejet exige un motif ; une modification garde la version précédente. Contrainte : aucun message approuvé, en cours d'envoi ou envoyé sans `approved_by` et `valide_le`.
- **Pilote automatique** : la base accepte encore `approved_by = 'autopilot'` pendant la phase 3, pour que la suite de non-régression tourne à l'identique. La phase 4 ajoute une migration qui le refuse.

## Tables de transition

`conversations.thread_json` et `reponses_traitees` restent tant que le moteur s'en sert ; `messages` est créée normalisée dès maintenant. Leur retrait sera décidé à la fin de la phase 3.
