# Phase 3 — Moteur sur Postgres

Dates : 30/11 → 01/12/2026 · Branche : `phase-3` (part de `phase-2`) · Référence : PROMPT_MAITRE § 6.2 et § 11.

## En bref

| Mesure | Départ (avant tout portage) | Fin de phase |
|---|---|---|
| Suite du moteur **sur SQLite** | 2 874 réussis, 480 ignorés, 0 échec | **2 876 réussis, 481 ignorés, 0 échec** (vert à chaque commit) |
| Suite du moteur **sur Postgres** (`NRH_BACKEND=pg`) | 2 145 réussis, 693 échecs, 36 erreurs | **2 787 réussis, 0 échec, 0 erreur** ; 81 échecs attendus (tableau de bord, QA7) ; 489 ignorés (480 comme sur SQLite, 9 propres à SQLite) |
| Tests du schéma (`tests/schema`) | 35 | **49 réussis** |

- **100 % de la suite hors tableau de bord passe sur Postgres** : tout test qui tourne sur SQLite tourne aussi sur Postgres et réussit, sauf les 81 tests du tableau de bord (QA7, liste au § 5) et 9 tests propres à SQLite (§ 5).
- Le moteur tourne en boucle ou **un cycle à la fois** (`sellbird run --un-cycle`), et **jamais deux à la fois** sur la même base (verrou consultatif Postgres).
- **Une boucle complète du moteur en simulation** (envoi d'un message approuvé, puis lecture d'une désinscription) est jouée sur Postgres local.
- **Aucune signature de `StateManager` modifiée** (159 méthodes, comparaison automatique avec `phase-2`).
- **Un écart** au critère « aucun agent modifié » : un nom de table dans une requête de `agents/sender.py` (§ 4).
- Schéma : **4 migrations de correction** (0011 à 0014) ; les migrations 0001 à 0010 en revue chez Florian ne sont pas modifiées. **Aucun projet Supabase distant** créé ni contacté.

## 1. Ce qui a été fait

| Commit | Objet |
|---|---|
| `955b2b8` | [Décision d'architecture du portage](../decisions/2026-12-01-architecture-portage-postgres.md) : psycopg 3 asynchrone, mêmes noms de tables, un SQL commun par requête, adaptateur de forme, `NULL` au lieu de `''` |
| `ae64f7f` | Backend `pg:` (`engine/sellbird/storage_pg.py`) dans le mécanisme de `storage.py` |
| `a4dc5e7` | Migration SQLite v24 : les tables Sellbird prennent les noms du schéma Postgres |
| `79d9b5b`, `1e2065e` | Premières requêtes communes, accord daté (`valide_le`, SQLite v25), `reglages_moteur` (SQLite v26, Supabase 0008), banc `NRH_BACKEND=pg` ; `schema_version` ne redescend jamais |
| `e1856f8` → `0c2e1ea` | Tranches 2 à 5 et suivantes : insertions, faits sourcés, fonctions de date et JSON (Supabase 0009), historique des étapes dans le journal et `rowid` (Supabase 0010), conversations, adresses |
| `dc3220a` | Réponses de Florian (QA2, QA5, QA7, QA8) |
| `fe3c122` | Les 30 fichiers de test qui ouvraient SQLite passent par `StateManager` (`tests/base_directe.py`) ; classement QA7 |
| `19ab56c` | Défauts du moteur révélés par ce banc, corrigés ; migrations 0011 à 0014 ; SQLite v27 ; [décision du banc](../decisions/2026-12-01-banc-postgres-des-tests.md) |
| `af22284` | Mode « cycle unique » et verrou « un seul moteur » ; boucle complète en simulation |
| `968707d` | Partie moteur de `test_gmail_send_outcomes` mesurée sur Postgres ; audit des échecs attendus |

### Défauts du moteur trouvés grâce au banc (consigne 2 de Florian)

Faire passer les tests par `StateManager` a révélé des requêtes qui ne marchaient que sur SQLite. Toutes sont réécrites en SQL commun, sans changer leur résultat sur SQLite :
- `signal_counts` : colonnes manquantes dans le `GROUP BY` ;
- `get_observations(latest_only=True)` : « dernière observation par compte et signal » reposait sur un `GROUP BY` à colonnes libres, propre à SQLite (et non garanti par SQLite lui-même) ;
- `save_email_pattern` : `MAX(a, b)` à deux arguments ;
- `increment_usage` : colonne ambiguë dans `ON CONFLICT … DO UPDATE` ;
- boîte principale écrite `''` (`mailboxes.set_campaign_pool`, `set_thread_mailbox`, `update_outbox_item`) ;
- message « envoyé » sans date d'envoi (`add_outbox_item`, `update_outbox_item`) ;
- `sellbird companies` lisait le fichier SQLite au lieu de la base résolue par `StateManager`.

## 2. Décisions

- [Architecture du portage](../decisions/2026-12-01-architecture-portage-postgres.md).
- [Réglages du moteur](../decisions/2026-12-01-reglages-moteur.md) : `reglages_moteur` distincte de `parametres` (QA8, validé ; `D-modele-donnees-cible.md` à jour).
- [Banc Postgres des tests](../decisions/2026-12-01-banc-postgres-des-tests.md) : un seul accès direct par `StateManager` ; écritures directes des tests complétées par un trigger de banc, jamais celles du moteur ; tests propres à SQLite et tests du tableau de bord comptés à part.
- [Corrections du schéma 0011 à 0014](../decisions/2026-12-01-corrections-schema-phase-3.md) : horodatage explicite gardé, personne joignable par téléphone (QA9), boîte principale d'une campagne, date de début de chauffe.
- Verrou et cycle unique : ci-dessous (§ 3).

## 3. Cycle unique et verrou « un seul moteur »

- `sellbird run --un-cycle` appelle `main(une_fois=True)`, puis `heartbeat(une_fois=True)` : un passage complet (lecture des réponses, décision, agents, envoi de ce qui est dû et approuvé, événements), puis arrêt là où la boucle dormirait. C'est le mode prévu pour GitHub Actions, toutes les heures en journée (décision d'hébergement de la phase 0). Le mode boucle reste inchangé.
- Sur Postgres, `main()` prend `pg_try_advisory_lock` (`storage_pg.verrou_moteur`) sur une connexion dédiée avant de démarrer. Un second moteur, même sur une autre machine, est refusé et s'arrête. Le verrou appartient à la session : il tombe quand la connexion se ferme, même si le processus meurt. Sur SQLite, le verrou de fichier de Sellbird reste en place.
- Tests (`engine/tests/test_cycle_unique.py`, sur les deux bases) : un cycle unique fait un passage complet puis rend la main ; boucle complète en simulation ; un seul moteur à la fois (le second est refusé, puis accepté quand le premier s'arrête).

## 4. Critères d'acceptation (PROMPT_MAITRE § 11, phase 3)

| Critère | État | Preuve |
|---|---|---|
| 100 % de la suite au vert sur Postgres (hors tableau de bord, QA7) | ✅ | `NRH_BACKEND=pg` : 2 787 réussis, 0 échec, 0 erreur ; 81 échecs attendus du tableau de bord (liste § 5) ; 9 tests propres à SQLite ignorés (liste § 5). Audit `NRH_QA7_STRICT=1` : les 81 échouent uniquement par une lecture SQLite du tableau de bord |
| Aucune signature de `StateManager` modifiée | ✅ | Comparaison des 159 méthodes (arguments et types de retour) avec `phase-2` : aucune différence |
| Aucun agent modifié pour le changement de base | ⚠️ **Un écart** | `agents/sender.py`, ligne 331 : `FROM prospects` devient `FROM personnes` (renommage des tables, SQLite v24, commit `a4dc5e7`). L'agent lit la base directement pour compter les envois du jour ; sa logique est inchangée. Correction proposée : déplacer ce comptage dans `StateManager` quand l'agent sera repris (phase 5 ou 6) ; aucun autre fichier de `agents/` n'est touché |
| Une boucle complète du moteur sur Postgres local en simulation | ✅ | `test_boucle_complete_en_simulation` sur le banc Postgres : cycle 1, envoi d'un message approuvé (accord daté vérifié) ; cycle 2, lecture d'une désinscription, la personne passe en « opposée », une autre personne n'est pas touchée ; deux cycles journalisés. Fournisseur de messagerie et modèle simulés : aucun e-mail réel, aucun appel externe |
| Verrou « un seul moteur » et mode cycle unique | ✅ | § 3 et `test_cycle_unique.py` |
| Script d'import SQLite → Supabase | Sans objet | Q14 : aucune donnée existante |

## 5. Tests comptés à part

### Tableau de bord Sellbird (QA7) — 81 échecs attendus sur Postgres

Le tableau de bord lit son fichier SQLite directement ; il est retiré en phase 8. Classement fait par le banc (`engine/tests/conftest.py`) : un test qui échoue **après** une lecture SQLite du tableau de bord est noté « échec attendu » ; tout autre échec reste un échec. Quatre tests sont marqués explicitement `tableau_de_bord` parce qu'ils portent sur ce qui n'existe pas dans le schéma cible (fichier SQLite, table `agent_requests`, compteur Codex, publications sociales). Ces 81 tests réussissent tous sur SQLite.

| Fichier | Nombre | Tests |
|---|---|---|
| `test_agent_report.py` | 3 | test_who_did_it_comes_from_the_record, test_the_day_counts_and_the_chip, test_the_name_follows_the_brain |
| `test_compliance_footer.py` | 3 | test_the_outbox_shows_the_footer_and_asks_for_a_missing_address, test_an_unreadable_config_still_shows_the_outbox, test_campaigns_carry_the_footer_for_sending_by_hand |
| `test_dashboard_companies.py` | 4 | test_companies_carry_fit_and_status_best_fit_first, test_profile_has_register_row_and_observations, test_register_csv_lists_every_company, test_best_fit_first_across_more_than_the_page_cap |
| `test_dashboard_conversations.py` | 8 | test_conversations_include_the_emails_they_answer_and_a_waiting_draft, test_a_conversation_without_emails_or_draft, test_a_prospect_in_two_campaigns_sees_only_the_sequence_the_reply_answers, test_an_escalated_conversation_shows_on_today_and_can_be_handed_back, test_awaiting_reply_cards_are_opt_in, test_awaiting_reply_lists_everyone_emailed_who_has_not_replied, test_only_people_still_waiting_on_a_reply_are_awaiting, test_a_colleague_of_someone_who_replied_is_not_awaiting |
| `test_dashboard_frame.py` | 2 | test_calendar_counts_each_day_by_what_is_due, test_calendar_days_follow_the_viewers_time_zone |
| `test_dashboard_live_status.py` | 7 | test_live_status_without_a_database_file, test_businesses_without_a_website_do_not_stall_reading, test_queued_drafts_are_not_counted_as_sent, test_unconfirmed_emails_are_reported_not_hidden, test_a_live_run_shows_progress_and_time_left, test_a_killed_run_is_reported_as_stopped_not_running, test_drafts_waiting_in_the_outbox_point_there_not_at_gmail |
| `test_dashboard_manual_send.py` | 19 | test_campaigns_list_their_recipients, test_campaign_with_no_prospects_has_no_recipients, test_mark_sent_and_undo, test_unticking_never_erases_a_reply, test_missing_body_means_sent, test_sending_by_hand_cancels_what_sellbird_had_queued, test_undo_puts_the_prospect_and_their_drafts_back_for_review, test_unticking_someone_sellbird_emailed_is_refused, test_recipients_say_who_can_be_sent_by_hand, test_no_gmail_button_while_sellbird_can_send_but_a_hand_send_can_still_be_recorded, test_someone_with_approved_mail_cant_be_marked_sent, test_someone_whose_mail_is_being_sent_cant_be_marked_sent, test_mail_that_may_have_gone_out_counts_as_sent_by_sellbird, test_mail_that_plainly_failed_doesnt_block_a_hand_send, test_the_outbox_tab_shows_mail_being_sent_and_surfaces_stuck_mail, test_drafts_awaiting_review_dont_hide_the_gmail_button_when_sellbird_cant_send, test_a_hand_sent_prospect_is_marked_for_the_sender, test_marking_twice_says_it_was_already_marked, test_mail_approved_while_marking_is_refused_and_the_marker_removed |
| `test_dashboard_opt_out.py` | 7 | test_shows_what_triggered_the_opt_out, test_an_opt_out_from_before_reasons_were_kept_shows_their_last_message, test_someone_who_never_opted_out, test_undo_puts_them_back_as_replied_and_keeps_the_record, test_undo_refuses_someone_who_is_not_opted_out, test_an_undone_opt_out_without_a_reason_still_shows_their_message, test_the_contact_list_flags_an_undone_opt_out |
| `test_dashboard_pipeline.py` | 2 | test_pipeline_buckets_each_contact_once, test_a_paused_brain_is_on_today_not_hidden |
| `test_dashboard_signals.py` | 2 | test_today_leads_with_unconfirmed_signals, test_today_flags_a_fully_rejected_vocabulary |
| `test_dashboard_trend.py` | 2 | test_trend_counts_each_day_and_fills_gaps_with_zero, test_trend_counts_days_in_the_viewers_time_zone |
| `test_dashboard_usage_date.py` | 2 | test_stats_use_local_day_when_sqlite_utc_day_differs |
| `test_events.py` | 1 | test_the_events_route_lists_types_endpoints_and_events_without_secrets |
| `test_inbound_leads.py` | 1 | test_today_says_when_a_lead_has_no_answer |
| `test_numbers_api.py` | 4 | test_numbers_series_previous_and_funnel, test_numbers_by_campaign_and_all, test_stat_pages_list_the_records, test_calendar_hours |
| `test_outbox_review.py` | 4 | test_pending_drafts_carry_the_facts_behind_them, test_an_edit_is_logged_with_what_it_replaced, test_every_open_role_shows_and_unlabelled_signals_keep_their_code, test_a_closed_role_shows_as_not_hiring_to_the_reviewer |
| `test_sending_held.py` | 2 | test_today_shows_the_hold, test_the_outbox_card_on_today_says_which_mode |
| `test_stages_and_sequences.py` | 2 | test_the_pipeline_route_names_stages_sources_and_what_stops_a_sequence, test_moving_a_stage_and_recording_a_meeting_from_the_dashboard |
| `test_suite_screen.py` | 2 | test_every_part_has_a_state_and_hosted_parts_have_no_button, test_switching_a_feature_on_changes_its_state |
| `test_suite_screens.py` | 3 | test_the_never_email_list_adds_counts_exports_and_removes, test_every_agent_call_is_logged_including_the_refused_ones, test_cutting_the_agent_off_refuses_everything_at_once_and_only_you_can_undo_it |
| `test_writer_email_rules.py` | 1 | test_today_says_the_writer_is_stopped |

Pour auditer : `NRH_QA7_STRICT=1 NRH_BACKEND=pg python -m pytest tests` désactive le classement et montre la cause réelle de chaque échec.

### Propres à SQLite — 9 tests ignorés sur Postgres (`sqlite_seulement`)

Ils portent sur ce qui n'existe que dans SQLite ; ils réussissent sur SQLite.

| Test | Ce qu'il vérifie |
|---|---|
| `test_send_window.py::test_existing_prospects_get_an_empty_zone_on_upgrade` | Migration SQLite v14 sur une base d'avant |
| `test_sending_mode.py::test_rows_approved_before_the_upgrade_count_as_approved` | Migration SQLite v12 sur une base d'avant |
| `test_export_suppression.py::test_export_does_not_drop_legacy_null_pipeline_status` | Statut `NULL` d'avant une migration (interdit par le schéma cible) |
| `test_signals_export.py::test_legacy_company_rows_parse` | JSON invalide d'avant la v5 (interdit par le type `jsonb`) |
| `test_state_extra.py::test_init_db_is_idempotent`, `test_init_db_creates_parent_dirs` | Création du fichier SQLite et de ses dossiers |
| `test_storage.py::test_state_on_sqlite_still_migrates`, `test_a_bare_state_manager_uses_the_current_homes_database` | Migrations SQLite, emplacement du fichier |
| `test_register.py::test_cli_without_a_database_says_so` | Absence du fichier de base |

## 6. Compatibilité de transition (consigne 1 de Florian)

Ces éléments existent pour que le moteur tourne sur les deux bases avec le même SQL, sans modifier les agents. Ils sont **transitoires** : leur raison d'être disparaît quand SQLite n'est plus utilisé.

| Élément | Où | Utilisations dans le moteur (hors tableau de bord) | Sort proposé |
|---|---|---|---|
| `instr(text, text)` | Supabase 0008 | 2 (`state.py`, domaine d'une adresse) | Retirer : `split_part(email, '@', 2)` |
| `datetime(timestamptz)`, `datetime(text, text)` (`'now'`, `'-N days'`) | Supabase 0009 | 10 requêtes de `state.py`, 1 de `agents/sender.py` | Retirer : comparaisons directes de `timestamptz` et `now() - interval` |
| `julianday(text)` | Supabase 0009 | 1 (`state.py`, fraîcheur d'une vérification) | Retirer : soustraction de dates |
| `json_valid(text)`, `json_extract(text, text)` | Supabase 0009 | 2 requêtes (`state.py`) | Retirer : opérateurs `jsonb` (`->>`) |
| Colonne `rowid` (identité) sur 6 tables | Supabase 0010 | une vingtaine de tris « par date, puis ordre d'écriture » et la dernière observation | **Garder** (justification ci-dessous) |
| Vue `stage_events` sur le journal | Supabase 0010 | 3 requêtes | Retirer quand le moteur écrira le journal directement (`journal()`, phase 6 ou 7) |
| `storage.Ligne` : `NULL` relu `''` pour 13 colonnes de référence (`COLONNES_VIDES`) | `engine/sellbird/storage.py` | toutes les lectures | Retirer quand le code teste `None` au lieu de `''` (avec la reprise des modèles, phase 5) |
| `ModeleNRH` : `NULL` relu comme valeur par défaut | `engine/sellbird/models/base.py` | tous les modèles | Idem |
| Trigger de banc `nrh_banc_completer`, `tests/base_directe.py`, aides du banc | tests seulement | aucune | Retirer avec les tests SQLite |

`reglages_moteur` n'est pas transitoire (QA8 : table définitive, validée).

### Pourquoi garder `rowid`

Dans Postgres, `now()` vaut la même heure pour toute une transaction : plusieurs lignes écrites ensemble ont la même date de création. Le moteur trie souvent « par date, puis dans l'ordre d'écriture » (historique d'une personne, dernière observation, événements à livrer). Sans numéro d'insertion, cet ordre ne serait plus garanti et des résultats changeraient d'une exécution à l'autre. Une colonne d'identité ne coûte presque rien. Proposition : la garder, éventuellement renommée `ordre` lors du retrait de SQLite.

### Plan de retrait proposé

1. **Quand** : après la phase 8 (retrait du tableau de bord Sellbird, qui utilise aussi ces fonctions), en une étape dédiée, quand le moteur ne tournera plus que sur Postgres et que la suite SQLite sera retirée.
2. **Comment** : réécrire la vingtaine de requêtes concernées en SQL Postgres (dont une ligne de `agents/sender.py`), puis une migration qui supprime `instr`, `datetime`, `julianday`, `json_valid`, `json_extract` et la vue `stage_events` (si le journal est alors écrit directement). La suite Postgres doit rester à 100 %.
3. **Avant cela**, ne rien retirer : ces fonctions sont ce qui permet de mesurer le même moteur sur les deux bases.

Décision à prendre par Florian : QA10 dans `questions-en-attente.md`.

## 7. Comment rejouer les mesures

- Postgres local : voir `tests/README.md` (serveur sur le port 54329, sans Docker).
- SQLite : `cd engine && python -m pytest -q tests`.
- Postgres : `cd engine && NRH_BACKEND=pg python -m pytest -q tests` (environ 5 minutes ; une base par test, créée depuis un modèle migré).
- Schéma : `python -m pytest -q tests/schema`.

## 8. Questions pour Florian

- **QA9** : une personne connue seulement par son numéro de téléphone est-elle acceptable ? (Acceptée pour l'instant, migration 0012.)
- **QA10** : plan de retrait de la compatibilité (§ 6) — d'accord pour le faire après la phase 8, en gardant `rowid` ?
- **Écart « agent modifié »** (§ 4) : d'accord pour laisser cette ligne de `sender.py` en l'état jusqu'à la reprise de l'agent ?
