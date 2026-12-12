# Décision — Corrections du schéma révélées par le banc Postgres (migrations 0011 à 0014)

Date : 01/12/2026 · Phase 3 · Option la plus prudente et réversible appliquée (consignes du mode autonome) ; à confirmer par Florian avec la revue du schéma (PR 2, QA4).

Les migrations 0001 à 0010 ne sont pas modifiées : la revue de Florian porte sur elles. Chaque correction est une migration de plus, numérotée, rejouable, qui dit pourquoi.

| Migration | Correction | Pourquoi |
|---|---|---|
| `0011_horodatage_explicite.sql` | `updated_at` : une date donnée explicitement par la mise à jour est gardée ; sinon `now()` comme avant | Le moteur écrit lui-même cette date, avec son horloge (par exemple pour compter les envois du jour dans le fuseau de l'expéditeur). L'écraser changeait son comportement par rapport à SQLite |
| `0012_personne_joignable_par_telephone.sql` | Une personne peut n'être connue que par son numéro | Le moteur accepte une demande entrante avec seulement un numéro (« une adresse ou un numéro »). Le test du schéma correspondant est mis à jour (une personne sans aucun identifiant reste refusée) |
| `0013_boite_principale_d_une_campagne.sql` | Dans `campagnes_boites`, `NULL` désigne la boîte principale ; unicité sur (campagne, boîte) | La boîte principale vient de la configuration et n'est pas une ligne de `boites_envoi` : choisir « boîte principale + une autre » pour une campagne était refusé |
| `0014_date_de_debut_de_chauffe.sql` | `boites_envoi.warmup_started_at` devient une `date` | Le moteur l'enregistre et la relit au jour près ; en `timestamptz` elle revenait avec une heure et n'était plus lue comme une date |

`parametres.schema_version` = 14 ; `storage_pg.SCHEMA_VERSION` = 14.

Question liée pour Florian : QA9 (une personne connue seulement par son numéro est-elle acceptable pour NOWEL RH ?) dans `questions-en-attente.md`.
