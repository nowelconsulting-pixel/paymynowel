# Phase 0 — Annexe A : inventaire SQL exhaustif de Sellbird 0.5.0

Produit le 30/11/2026 par analyse syntaxique (module `ast` de Python) de tous les fichiers `vendor/sellbird-0.5.0/sellbird/**/*.py` : chaque chaîne littérale (y compris f-strings et concaténations) qui commence par un mot-clé SQL est une **requête** ; chaque morceau de SQL assemblé ailleurs (clause `WHERE`, `ORDER BY`, sous-requête) est un **fragment**. Les commentaires `--` de tête sont ignorés. Script : `docs/phases/outils/sqlscan.py` (rejouable).

Colonnes : *Constructions* = éléments propres à SQLite ou à surveiller lors du portage vers Postgres. `{…}` dans l'extrait = partie construite dynamiquement (liste de `?`, nom de colonne, clause). `booléen 0/1` = comparaison d'entier là où Postgres aura un `boolean`.

## Synthèse par fichier

| Fichier | Requêtes | Fragments |
|---|---|---|
| `sellbird/agents/sender.py` | 1 | 0 |
| `sellbird/dashboard.py` | 109 | 5 |
| `sellbird/export.py` | 1 | 3 |
| `sellbird/inbox_cli.py` | 1 | 0 |
| `sellbird/inbox_routes.py` | 2 | 0 |
| `sellbird/mailboxes.py` | 21 | 2 |
| `sellbird/register.py` | 4 | 1 |
| `sellbird/state.py` | 215 | 38 |
| **Total** | **354** | **49** |

Par opération : SELECT 233, UPDATE 48, INSERT 37, CREATE 13, ALTER 10, DELETE 8, PRAGMA 4, WITH/? 1.

## Synthèse des constructions SQLite (requêtes + fragments)

| Construction | Occurrences | Correspondance Postgres prévue (§ 6.2) |
|---|---|---|
| ? | 253 | paramètres positionnels `$1…$n` |
| datetime() | 29 | `now()`, `interval`, `::date`, `to_char`, `AT TIME ZONE` |
| rowid | 18 | clé ou colonne de date explicite |
| booléen 0/1 | 12 | `boolean` (`true`/`false`) |
| INSERT OR IGNORE | 10 | `ON CONFLICT DO NOTHING` |
| ON CONFLICT | 8 | compatible (vérifier la cible du conflit) |
| substr/instr | 5 | `substr` compatible ; `instr` → `strpos` |
| PRAGMA | 5 | supprimé (`journal_mode`, `user_version` → `parametres.schema_version`) |
| json_extract | 4 | opérateurs `jsonb` (`->>`, `jsonb_array_elements`) |
| LIKE (casse) | 4 | `LIKE` est sensible à la casse en Postgres : `ILIKE` si besoin |
| typage souple | 1 | `CAST` explicite, types stricts |
| AUTOINCREMENT | 1 | `bigint generated always as identity` |
| COLLATE NOCASE | 1 | `citext` ou `lower()` + index |
| min/max scalaire | 1 | `GREATEST` / `LEAST` |
| julianday | 1 | différence de `timestamptz` / `extract(epoch …)` |
| INSERT OR REPLACE | 1 | `ON CONFLICT … DO UPDATE` |

## Requêtes (une ligne par requête)

| # | Fichier:ligne | Fonction | Op. | Tables | Constructions | Extrait |
|---|---|---|---|---|---|---|
| 1 | `agents/sender.py:579` | `_count_sends_today` | SELECT | prospects | ?, datetime() | `SELECT COUNT(*) FROM prospects WHERE status = 'contacted' AND datetime(updated_at) >= datetime(?)` |
| 2 | `dashboard.py:424` | `get_setup_status` | SELECT | signal_codes |  | `SELECT status, COUNT(*) AS n FROM signal_codes GROUP BY status` |
| 3 | `dashboard.py:481` | `get_suite` | SELECT | companies |  | `SELECT COUNT(*) AS n FROM companies` |
| 4 | `dashboard.py:482` | `get_suite` | SELECT | campaigns |  | `SELECT COUNT(*) AS n FROM campaigns` |
| 5 | `dashboard.py:487` | `get_suite` | SELECT | leads |  | `SELECT COUNT(*) AS n FROM leads` |
| 6 | `dashboard.py:495` | `get_suite` | SELECT | meetings |  | `SELECT COUNT(*) AS n FROM meetings` |
| 7 | `dashboard.py:556` | `campaign_report` | SELECT | campaigns |  | `SELECT id FROM campaigns ORDER BY created_at DESC LIMIT 1` |
| 8 | `dashboard.py:560` | `campaign_report` | SELECT | campaigns | ? | `SELECT id, name, status, prospect_ids_json, created_at FROM campaigns WHERE id = ?` |
| 9 | `dashboard.py:575` | `campaign_report` | SELECT | outbox | ? | `SELECT COUNT(*) AS n FROM outbox WHERE campaign_id = ? AND status = 'sent'` |
| 10 | `dashboard.py:576` | `campaign_report` | SELECT | outbox | ? | `SELECT COUNT(*) AS n FROM outbox WHERE campaign_id = ? AND status = 'pending_review'` |
| 11 | `dashboard.py:578` | `campaign_report` | SELECT | outbox | ? | `SELECT COUNT(*) AS n FROM outbox WHERE campaign_id = ? AND status = 'approved'` |
| 12 | `dashboard.py:580` | `campaign_report` | SELECT | prospects |  | `SELECT COUNT(*) AS n FROM prospects WHERE id IN ({…}) AND status IN ('replied', 'interested', 'accepted_offer'` |
| 13 | `dashboard.py:582` | `campaign_report` | SELECT | meetings |  | `SELECT COUNT(DISTINCT prospect_id) AS n FROM meetings WHERE prospect_id IN ({…})` |
| 14 | `dashboard.py:584` | `campaign_report` | SELECT | outbox | ? | `SELECT COUNT(DISTINCT prospect_id) AS n FROM outbox WHERE campaign_id = ? AND status = 'sent'` |
| 15 | `dashboard.py:975` | `get_companies` | SELECT | companies, prospects |  | `SELECT c.*, (SELECT COUNT(*) FROM prospects p WHERE p.company_id = c.id) as contact_count FROM companies c ORD` |
| 16 | `dashboard.py:1017` | `get_company_profile` | SELECT | companies | ? | `SELECT * FROM companies WHERE id = ?` |
| 17 | `dashboard.py:1021` | `get_company_profile` | SELECT | observations, signal_codes | ? | `SELECT o.signal_code, o.value_text, o.value_num, o.evidence_url, o.observed_at, COALESCE(s.label, o.signal_cod` |
| 18 | `dashboard.py:1041` | `get_company_contacts` | SELECT | prospects | ? | `SELECT * FROM prospects WHERE company_id = ? ORDER BY score DESC` |
| 19 | `dashboard.py:1070` | `add_feedback` | CREATE | feedback | datetime() | `CREATE TABLE IF NOT EXISTS feedback ( id TEXT PRIMARY KEY, entity_type TEXT, entity_id TEXT, comment TEXT, cre` |
| 20 | `dashboard.py:1079` | `add_feedback` | INSERT | feedback | ? | `INSERT INTO feedback (id, entity_type, entity_id, comment) VALUES (?, ?, ?, ?)` |
| 21 | `dashboard.py:1093` | `get_feedback` | SELECT | feedback | ? | `SELECT * FROM feedback WHERE entity_type = ? AND entity_id = ? ORDER BY created_at DESC` |
| 22 | `dashboard.py:1258` | `get_stats` | SELECT | prospects |  | `SELECT status, COUNT(*) as count FROM prospects GROUP BY status` |
| 23 | `dashboard.py:1264` | `get_stats` | SELECT | campaigns |  | `SELECT status, COUNT(*) as count FROM campaigns GROUP BY status` |
| 24 | `dashboard.py:1269` | `get_stats` | SELECT | conversations |  | `SELECT status, COUNT(*) as count FROM conversations GROUP BY status` |
| 25 | `dashboard.py:1275` | `get_stats` | SELECT | conversations, prospects | booléen 0/1 | `SELECT p.status, p.email_status, l.stage, l.intent, COUNT(*) AS count FROM prospects p LEFT JOIN (SELECT prosp` |
| 26 | `dashboard.py:1288` | `get_stats` | SELECT | actions |  | `SELECT COUNT(*) as count FROM actions` |
| 27 | `dashboard.py:1295` | `get_stats` | SELECT | usage_log | ? | `SELECT claude_calls, codex_calls FROM usage_log WHERE date = ?` |
| 28 | `dashboard.py:1341` | `_brain_status` | SELECT | settings | ? | `SELECT value FROM settings WHERE key = ?` |
| 29 | `dashboard.py:1379` | `get_usage` | SELECT | usage_events |  | `SELECT {…} FROM usage_events WHERE {…}` |
| 30 | `dashboard.py:1384` | `grouped` | SELECT | usage_events | datetime() | `SELECT {…} AS {…}, {…} FROM usage_events WHERE created_at >= datetime('now', '-30 days') GROUP BY {…} ORDER BY` |
| 31 | `dashboard.py:1394` | `get_usage` | SELECT | usage_events | datetime() | `SELECT date(created_at) AS day, {…} FROM usage_events WHERE created_at >= datetime('now', '-30 days') GROUP BY` |
| 32 | `dashboard.py:1427` | `get_prospects` | SELECT | prospects |  | `SELECT * FROM prospects ORDER BY created_at DESC LIMIT 200` |
| 33 | `dashboard.py:1430` | `get_prospects` | SELECT | actions | json_extract | `SELECT DISTINCT json_extract(details_json, '$.prospect_id') AS pid FROM actions WHERE action_type = 'opt_out_u` |
| 34 | `dashboard.py:1544` | `get_leads` | SELECT | mailboxes |  | `SELECT address FROM mailboxes WHERE state != 'removed' ORDER BY created_at LIMIT 1` |
| 35 | `dashboard.py:2010` | `get_email_records` | SELECT | mailboxes |  | `SELECT address FROM mailboxes WHERE state != 'retired'` |
| 36 | `dashboard.py:2039` | `get_suppressions` | SELECT | suppressions |  | `SELECT reason, COUNT(*) AS n FROM suppressions GROUP BY reason` |
| 37 | `dashboard.py:2164` | `agent_report` | SELECT | prospects | ? | `SELECT COUNT(*) AS n FROM prospects WHERE created_at >= ?` |
| 38 | `dashboard.py:2165` | `agent_report` | SELECT | outbox | ? | `SELECT COUNT(*) AS n FROM outbox WHERE created_at >= ?` |
| 39 | `dashboard.py:2166` | `agent_report` | SELECT | outbox | ? | `SELECT COUNT(*) AS n FROM outbox WHERE status = 'sent' AND sent_at >= ?` |
| 40 | `dashboard.py:2167` | `agent_report` | SELECT | outbox |  | `SELECT COUNT(*) AS n FROM outbox WHERE status = 'pending_review'` |
| 41 | `dashboard.py:2170` | `agent_report` | SELECT | actions | ? | `SELECT action_type, agent, details_json, created_at FROM actions WHERE agent != 'main' ORDER BY created_at DES` |
| 42 | `dashboard.py:2622` | `get_prospect_stage` | SELECT | prospects | ? | `SELECT stage, lead_source FROM prospects WHERE id = ?` |
| 43 | `dashboard.py:2644` | `set_prospect_stage` | SELECT | prospects | ? | `SELECT id FROM prospects WHERE id = ?` |
| 44 | `dashboard.py:2671` | `record_prospect_meeting` | SELECT | prospects | ? | `SELECT status FROM prospects WHERE id = ?` |
| 45 | `dashboard.py:2706` | `_with_context` | SELECT | companies, prospects |  | `SELECT p.id, p.first_name, p.last_name, p.title, p.source, p.email_status, p.score, p.personalization_notes, p` |
| 46 | `dashboard.py:2712` | `_with_context` | SELECT | campaigns |  | `SELECT id, name FROM campaigns WHERE id IN ({…})` |
| 47 | `dashboard.py:2719` | `_with_context` | SELECT | observations, signal_codes |  | `SELECT o.company_id, o.signal_code, o.value_num, o.value_text, o.observed_at, o.run_id, COALESCE(NULLIF(sc.lab` |
| 48 | `dashboard.py:2785` | `get_outbox_api` | SELECT | outbox |  | `SELECT COUNT(*) AS n FROM outbox WHERE status = 'pending_review'` |
| 49 | `dashboard.py:2790` | `get_outbox_api` | SELECT | outbox |  | `SELECT * FROM outbox WHERE status = 'sent' ORDER BY sent_at DESC LIMIT 25` |
| 50 | `dashboard.py:2793` | `get_outbox_api` | SELECT | outbox |  | `SELECT * FROM outbox WHERE status IN ('failed','rejected','cancelled') ORDER BY updated_at DESC LIMIT 25` |
| 51 | `dashboard.py:2984` | `_extra_inboxes_connected` | SELECT | mailboxes |  | `SELECT 1 FROM mailboxes WHERE state != 'retired' LIMIT 1` |
| 52 | `dashboard.py:3021` | `_sellbird_committed_ids` | SELECT | outbox | ?, substr/instr | `SELECT DISTINCT prospect_id FROM outbox WHERE status IN ('approved', 'sending', 'sent') OR (status = 'failed' ` |
| 53 | `dashboard.py:3025` | `_sellbird_committed_ids` | SELECT | campaigns |  | `SELECT prospect_ids_json FROM campaigns WHERE COALESCE(instantly_campaign_id, '') != ''` |
| 54 | `dashboard.py:3037` | `_hand_sent_ids` | SELECT | settings | ?, LIKE (casse) | `SELECT key FROM settings WHERE key LIKE ?` |
| 55 | `dashboard.py:3048` | `_sellbird_sent_to` | SELECT | outbox | ?, substr/instr | `SELECT 1 FROM outbox WHERE prospect_id = ? AND (status IN ('sending', 'sent') OR (status = 'failed' AND substr` |
| 56 | `dashboard.py:3053` | `_sellbird_sent_to` | SELECT | campaigns |  | `SELECT prospect_ids_json FROM campaigns WHERE COALESCE(instantly_campaign_id, '') != ''` |
| 57 | `dashboard.py:3080` | `mark_prospect_sent` | SELECT | prospects | ? | `SELECT status FROM prospects WHERE id = ?` |
| 58 | `dashboard.py:3201` | `get_campaigns` | SELECT | campaigns |  | `SELECT * FROM campaigns ORDER BY created_at DESC LIMIT 100` |
| 59 | `dashboard.py:3219` | `get_campaigns` | SELECT | prospects |  | `SELECT id, email, first_name, last_name, company, title, status, email_status, source, personalization_notes F` |
| 60 | `dashboard.py:3245` | `get_opt_out` | SELECT | prospects | ? | `SELECT status FROM prospects WHERE id = ?` |
| 61 | `dashboard.py:3266` | `get_opt_out` | SELECT | conversations | ? | `SELECT id, thread_json, updated_at FROM conversations WHERE prospect_id = ? ORDER BY updated_at DESC` |
| 62 | `dashboard.py:3289` | `undo_opt_out` | SELECT | prospects | ? | `SELECT email FROM prospects WHERE id = ?` |
| 63 | `dashboard.py:3307` | `get_offers_accepted` | SELECT | conversations, prospects |  | `SELECT c.id AS conversation_id, c.status, c.updated_at, c.prospect_id, p.first_name, p.last_name, p.email, p.t` |
| 64 | `dashboard.py:3315` | `get_offers_accepted` | SELECT | settings | ? | `SELECT value FROM settings WHERE key = ?` |
| 65 | `dashboard.py:3326` | `get_conversations` | SELECT | conversations, prospects |  | `SELECT c.*, p.first_name, p.last_name, p.email as prospect_email, p.company, p.status as prospect_status FROM ` |
| 66 | `dashboard.py:3340` | `get_conversations` | SELECT | outbox |  | `SELECT prospect_id, campaign_id, step, subject, body, sent_at FROM outbox WHERE kind = 'sequence' AND status =` |
| 67 | `dashboard.py:3346` | `get_conversations` | SELECT | outbox |  | `SELECT id, conversation_id, subject, body, send_at FROM outbox WHERE kind = 'reply' AND status = 'pending_revi` |
| 68 | `dashboard.py:3375` | `_awaiting_reply` | SELECT | conversations, outbox, prospects |  | `SELECT o.prospect_id, o.step, o.subject, o.body, o.sent_at, p.first_name, p.last_name, p.email AS prospect_ema` |
| 69 | `dashboard.py:3416` | `set_conversation_status` | SELECT | conversations | ? | `SELECT status FROM conversations WHERE id = ?` |
| 70 | `dashboard.py:3441` | `per_day` | SELECT |  | ?, datetime() | `SELECT date({…}, ?) AS d, COUNT(*) AS n FROM {…} WHERE date({…}, ?) >= ? {…} GROUP BY d` |
| 71 | `dashboard.py:3477` | `_range` | SELECT |  | ?, datetime() | `SELECT MIN(date({…}, ?)) AS d FROM {…} WHERE {…} IS NOT NULL` |
| 72 | `dashboard.py:3512` | `_series` | SELECT |  | ?, datetime() | `SELECT date({…}, ?) AS d, COUNT(*) AS n FROM {…} WHERE date({…}, ?) >= ? {…} {…} GROUP BY d` |
| 73 | `dashboard.py:3533` | `get_numbers` | SELECT | prospects | ?, datetime() | `SELECT id FROM prospects WHERE date(created_at, ?) >= ? {…}` |
| 74 | `dashboard.py:3535` | `get_numbers` | SELECT | outbox |  | `SELECT DISTINCT prospect_id FROM outbox WHERE status = 'sent' AND prospect_id IN ({…})` |
| 75 | `dashboard.py:3536` | `get_numbers` | SELECT | conversations |  | `SELECT DISTINCT prospect_id FROM conversations WHERE prospect_id IN ({…})` |
| 76 | `dashboard.py:3537` | `get_numbers` | SELECT | meetings, prospects |  | `SELECT id FROM prospects WHERE id IN ({…}) AND (stage IN ('meeting_booked', 'proposal', 'won') OR status = 'me` |
| 77 | `dashboard.py:3541` | `count` | SELECT |  |  | `SELECT COUNT(*) AS n FROM ({…})` |
| 78 | `dashboard.py:3549` | `get_numbers` | SELECT | campaigns |  | `SELECT id, name, prospect_ids_json FROM campaigns ORDER BY created_at DESC` |
| 79 | `dashboard.py:3551` | `get_numbers` | SELECT | outbox | ?, datetime() | `SELECT campaign_id, COUNT(*) AS n FROM outbox WHERE status = 'sent' AND date(sent_at, ?) >= ? GROUP BY campaig` |
| 80 | `dashboard.py:3554` | `get_numbers` | SELECT | conversations | ?, datetime() | `SELECT campaign_id, COUNT(*) AS n FROM conversations WHERE date(created_at, ?) >= ? GROUP BY campaign_id` |
| 81 | `dashboard.py:3564` | `get_numbers` | SELECT | mailboxes |  | `SELECT id, address FROM mailboxes ORDER BY created_at` |
| 82 | `dashboard.py:3566` | `get_numbers` | SELECT | outbox | ?, datetime() | `SELECT mailbox_id, COUNT(*) AS n FROM outbox WHERE status = 'sent' AND date(sent_at, ?) >= ? GROUP BY mailbox_` |
| 83 | `dashboard.py:3569` | `get_numbers` | SELECT | conversations | ?, datetime() | `SELECT mailbox_id, COUNT(*) AS n FROM conversations WHERE date(created_at, ?) >= ? GROUP BY mailbox_id` |
| 84 | `dashboard.py:3583` | `<module>` | SELECT | prospects | ?, datetime() | `SELECT id, first_name, last_name, title, company, email, email_status, created_at AS at FROM prospects WHERE d` |
| 85 | `dashboard.py:3585` | `<module>` | SELECT | outbox, prospects | ?, datetime() | `SELECT o.id, o.prospect_id, o.to_email, o.subject, o.step, o.sent_at AS at, p.first_name, p.last_name, p.compa` |
| 86 | `dashboard.py:3588` | `<module>` | SELECT | conversations, prospects | ?, datetime() | `SELECT c.id, c.prospect_id, c.stage, c.status, c.intent, c.created_at AS at, p.first_name, p.last_name, p.comp` |
| 87 | `dashboard.py:3592` | `<module>` | SELECT | meetings, prospects | ?, datetime() | `SELECT m.id, m.prospect_id, m.starts_at, m.created_at AS at, p.first_name, p.last_name, p.company, p.email FRO` |
| 88 | `dashboard.py:3636` | `get_calendar` | SELECT | outbox | ?, datetime() | `SELECT date(send_at, ?) AS d, status, COUNT(*) AS n, MIN(send_at) AS first FROM outbox WHERE status IN ('pendi` |
| 89 | `dashboard.py:3650` | `get_calendar` | SELECT | outbox | ?, datetime(), typage souple | `SELECT date(COALESCE(sent_at, send_at), ?) AS d, CAST(strftime('%H', COALESCE(sent_at, send_at), ?) AS INTEGER` |
| 90 | `dashboard.py:3664` | `get_calendar` | SELECT | outbox | ?, datetime() | `SELECT date(sent_at, ?) AS d, COUNT(*) AS n FROM outbox WHERE status = 'sent' AND date(sent_at, ?) BETWEEN ? A` |
| 91 | `dashboard.py:3669` | `get_calendar` | SELECT | conversations | ?, datetime() | `SELECT date(created_at, ?) AS d, COUNT(*) AS n FROM conversations WHERE date(created_at, ?) BETWEEN ? AND ? GR` |
| 92 | `dashboard.py:3676` | `get_calendar` | SELECT | meetings, prospects |  | `SELECT p.id, p.first_name, p.last_name, p.email, p.title, p.company, COALESCE(m.created_at, p.updated_at) AS u` |
| 93 | `dashboard.py:3692` | `get_calendar` | SELECT | settings |  | `SELECT value FROM settings WHERE key = 'sending_paused'` |
| 94 | `dashboard.py:3702` | `get_activity` | SELECT | actions |  | `SELECT * FROM actions ORDER BY created_at DESC LIMIT 100` |
| 95 | `dashboard.py:3963` | `get_live_status` | SELECT | companies |  | `SELECT COUNT(*) FROM companies` |
| 96 | `dashboard.py:3964` | `get_live_status` | SELECT | companies |  | `SELECT COUNT(*) FROM companies WHERE {…}` |
| 97 | `dashboard.py:3967` | `get_live_status` | SELECT | companies |  | `SELECT COUNT(*) FROM companies WHERE {…} AND profile_checked_at IS NOT NULL` |
| 98 | `dashboard.py:3969` | `get_live_status` | SELECT | companies |  | `SELECT COUNT(*) FROM companies WHERE {…} AND profile_checked_at IS NOT NULL AND prospects_checked_at IS NOT NU` |
| 99 | `dashboard.py:3972` | `get_live_status` | SELECT | prospects |  | `SELECT id, email, email_status, status FROM prospects` |
| 100 | `dashboard.py:3985` | `get_live_status` | SELECT | campaigns |  | `SELECT prospect_ids_json FROM campaigns` |
| 101 | `dashboard.py:3996` | `get_live_status` | SELECT | outbox |  | `SELECT COUNT(*) FROM outbox WHERE status = 'pending_review'` |
| 102 | `dashboard.py:4006` | `get_live_status` | SELECT | runs |  | `SELECT COALESCE(SUM(cost_usd), 0) AS c FROM runs` |
| 103 | `dashboard.py:4010` | `get_live_status` | SELECT | runs |  | `SELECT * FROM runs WHERE status = 'running' ORDER BY started_at` |
| 104 | `dashboard.py:4014` | `get_live_status` | SELECT | observations | ? | `SELECT MAX(observed_at) AS t FROM observations WHERE run_id = ?` |
| 105 | `dashboard.py:4023` | `get_live_status` | SELECT | companies | ? | `SELECT COUNT(*) FROM companies WHERE {…} AND profile_checked_at >= ?` |
| 106 | `dashboard.py:4031` | `get_live_status` | SELECT | companies |  | `SELECT MAX(prospects_checked_at) AS t FROM companies` |
| 107 | `dashboard.py:4141` | `get_today` | SELECT | conversations |  | `SELECT COUNT(*) AS n FROM conversations WHERE status = 'open'` |
| 108 | `dashboard.py:4145` | `get_today` | SELECT | conversations |  | `SELECT COUNT(*) AS n FROM conversations WHERE status = 'needs_human'` |
| 109 | `dashboard.py:4148` | `get_today` | SELECT | companies |  | `SELECT COUNT(*) AS n FROM companies` |
| 110 | `dashboard.py:4635` | `get_runs_api` | SELECT | observations | ? | `SELECT MAX(observed_at) AS t FROM observations WHERE run_id = ?` |
| 111 | `export.py:67` | `collect_prospects` | SELECT | prospects |  | `SELECT * FROM prospects` |
| 112 | `inbox_cli.py:196` | `_find_campaign` | SELECT | campaigns | ? | `SELECT id, name FROM campaigns WHERE id = ? OR name = ?` |
| 113 | `inbox_routes.py:124` | `list_inboxes` | SELECT | campaigns |  | `SELECT id, name, status FROM campaigns ORDER BY created_at DESC LIMIT 200` |
| 114 | `inbox_routes.py:215` | `set_campaign_inboxes` | SELECT | campaigns | ? | `SELECT 1 FROM campaigns WHERE id = ?` |
| 115 | `mailboxes.py:159` | `list_mailboxes` | SELECT | mailboxes |  | `SELECT * FROM mailboxes{…} ORDER BY created_at, address` |
| 116 | `mailboxes.py:162` | `get_mailbox` | SELECT | mailboxes | ? | `SELECT * FROM mailboxes WHERE id = ?` |
| 117 | `mailboxes.py:165` | `get_mailbox_by_address` | SELECT | mailboxes | ? | `SELECT * FROM mailboxes WHERE address = ?` |
| 118 | `mailboxes.py:179` | `add_mailbox` | UPDATE | mailboxes | ? | `UPDATE mailboxes SET state = 'active', provider = ?, connection = ?, display_name = ?, credential_ref = ?, set` |
| 119 | `mailboxes.py:192` | `add_mailbox` | INSERT | mailboxes | ? | `INSERT INTO mailboxes (id, address, display_name, provider, connection, credential_ref, settings_json, warmup_` |
| 120 | `mailboxes.py:207` | `set_pause` | UPDATE | mailboxes | ? | `UPDATE mailboxes SET paused_reason = ? WHERE id = ?` |
| 121 | `mailboxes.py:218` | `set_cap` | UPDATE | mailboxes | ? | `UPDATE mailboxes SET cap_override = ? WHERE id = ?` |
| 122 | `mailboxes.py:225` | `set_display_name` | UPDATE | mailboxes | ? | `UPDATE mailboxes SET display_name = ? WHERE id = ?` |
| 123 | `mailboxes.py:235` | `retire` | UPDATE | mailboxes | ? | `UPDATE mailboxes SET state = 'retired' WHERE id = ? AND state != 'retired'` |
| 124 | `mailboxes.py:237` | `retire` | DELETE | campaign_mailboxes | ? | `DELETE FROM campaign_mailboxes WHERE mailbox_id = ?` |
| 125 | `mailboxes.py:244` | `set_campaign_pool` | DELETE | campaign_mailboxes | ? | `DELETE FROM campaign_mailboxes WHERE campaign_id = ?` |
| 126 | `mailboxes.py:246` | `set_campaign_pool` | INSERT | campaign_mailboxes | ? | `INSERT INTO campaign_mailboxes (campaign_id, mailbox_id) VALUES (?, ?)` |
| 127 | `mailboxes.py:252` | `campaign_pool` | SELECT | campaign_mailboxes | ? | `SELECT mailbox_id FROM campaign_mailboxes WHERE campaign_id = ?` |
| 128 | `mailboxes.py:257` | `campaign_pools` | SELECT | campaign_mailboxes |  | `SELECT campaign_id, mailbox_id FROM campaign_mailboxes` |
| 129 | `mailboxes.py:265` | `sent_since` | SELECT | outbox | ? | `SELECT COUNT(*) FROM outbox WHERE COALESCE(mailbox_id, '') = ? AND status = 'sent' AND sent_at >= ?` |
| 130 | `mailboxes.py:278` | `queued_first_emails` | SELECT | outbox | booléen 0/1 | `SELECT COALESCE(mailbox_id, '') AS m, COUNT(*) AS n FROM outbox WHERE kind = 'sequence' AND step <= 1 AND stat` |
| 131 | `mailboxes.py:286` | `unsent_off_main` | SELECT | outbox |  | `SELECT 1 FROM outbox WHERE COALESCE(mailbox_id, '') != '' AND status IN ('pending_review', 'approved') LIMIT 1` |
| 132 | `mailboxes.py:295` | `thread_started` | SELECT | outbox | ? | `SELECT 1 FROM outbox WHERE COALESCE(campaign_id, '') = ? AND prospect_id = ? AND kind = 'sequence' AND status ` |
| 133 | `mailboxes.py:303` | `thread_mailbox` | SELECT | outbox | ? | `SELECT COALESCE(mailbox_id, '') AS m FROM outbox WHERE COALESCE(campaign_id, '') = ? AND prospect_id = ? AND k` |
| 134 | `mailboxes.py:313` | `set_thread_mailbox` | UPDATE | outbox | ? | `UPDATE outbox SET mailbox_id = ? WHERE COALESCE(campaign_id, '') = ? AND prospect_id = ? AND kind = 'sequence'` |
| 135 | `mailboxes.py:319` | `conversation_mailbox` | SELECT | conversations | ? | `SELECT COALESCE(mailbox_id, '') AS m FROM conversations WHERE id = ?` |
| 136 | `register.py:105` | `build_register` | SELECT | companies | booléen 0/1 | `SELECT * FROM companies WHERE 1=1{…} ORDER BY created_at` |
| 137 | `register.py:109` | `build_register` | SELECT | prospects | booléen 0/1 | `SELECT company_id, first_name, last_name, title, email, email_status, status FROM prospects WHERE 1=1{…}` |
| 138 | `register.py:112` | `build_register` | SELECT | outbox, prospects | booléen 0/1 | `SELECT p.company_id, o.status, o.send_at FROM outbox o JOIN prospects p ON p.id = o.prospect_id WHERE 1=1{…}` |
| 139 | `register.py:115` | `build_register` | SELECT | observations |  | `SELECT company_id, signal_code, value_text, value_num, observed_at FROM observations WHERE signal_code IN ('DE` |
| 140 | `state.py:154` | `<module>` | CREATE | actions, campaigns, companies, conversations, feedback, processed_replies, prospects, usage_log |  | `CREATE TABLE IF NOT EXISTS companies ( id TEXT PRIMARY KEY, name TEXT DEFAULT '', domain TEXT DEFAULT '', webs` |
| 141 | `state.py:259` | `<module>` | UPDATE | actions, companies, conversations, prospects | rowid | `UPDATE prospects SET email = LOWER(TRIM(email)) WHERE email != LOWER(TRIM(email)); UPDATE companies SET domain` |
| 142 | `state.py:293` | `<module>` | CREATE | usage_events | INSERT OR IGNORE | `CREATE TABLE IF NOT EXISTS usage_events ( id TEXT PRIMARY KEY, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,` |
| 143 | `state.py:322` | `<module>` | ALTER | email_patterns, prospects | booléen 0/1 | `ALTER TABLE prospects ADD COLUMN email_status TEXT DEFAULT ''; -- Backfill: the old email_verified flag over-r` |
| 144 | `state.py:346` | `<module>` | ALTER | companies |  | `ALTER TABLE companies ADD COLUMN tech_stack_json TEXT DEFAULT '[]'; ALTER TABLE companies ADD COLUMN signals_j` |
| 145 | `state.py:351` | `<module>` | CREATE | outbox, settings |  | `CREATE TABLE IF NOT EXISTS outbox ( id TEXT PRIMARY KEY, campaign_id TEXT DEFAULT '', prospect_id TEXT DEFAULT` |
| 146 | `state.py:394` | `<module>` | CREATE | observations, runs, signal_codes | PRAGMA | `CREATE TABLE IF NOT EXISTS signal_codes ( code TEXT PRIMARY KEY, label TEXT DEFAULT '', description TEXT DEFAU` |
| 147 | `state.py:466` | `<module>` | ALTER | companies |  | `ALTER TABLE companies ADD COLUMN external_id TEXT DEFAULT ''; ALTER TABLE companies ADD COLUMN phone TEXT DEFA` |
| 148 | `state.py:479` | `<module>` | ALTER | companies |  | `ALTER TABLE companies ADD COLUMN prospects_checked_at TIMESTAMP DEFAULT NULL;` |
| 149 | `state.py:488` | `<module>` | ALTER | companies, observations |  | `ALTER TABLE companies ADD COLUMN profile_checked_at TIMESTAMP DEFAULT NULL; UPDATE companies SET profile_check` |
| 150 | `state.py:507` | `<module>` | ALTER | usage_events, usage_log |  | `ALTER TABLE usage_events ADD COLUMN provider TEXT DEFAULT 'claude'; CREATE INDEX IF NOT EXISTS idx_usage_event` |
| 151 | `state.py:517` | `<module>` | CREATE | actions |  | `CREATE INDEX IF NOT EXISTS idx_actions_type_created ON actions(action_type, created_at);` |
| 152 | `state.py:522` | `<module>` | ALTER | outbox |  | `ALTER TABLE outbox ADD COLUMN approved_by TEXT DEFAULT ''; UPDATE outbox SET approved_by = 'earlier' WHERE sta` |
| 153 | `state.py:527` | `<module>` | ALTER | prospects |  | `ALTER TABLE prospects ADD COLUMN timezone TEXT DEFAULT '';` |
| 154 | `state.py:538` | `<module>` | CREATE | suppressions |  | `CREATE TABLE IF NOT EXISTS suppressions (id TEXT PRIMARY KEY, kind TEXT NOT NULL, value TEXT NOT NULL, reason ` |
| 155 | `state.py:552` | `<module>` | CREATE | campaign_mailboxes, conversations, mailboxes, outbox |  | `CREATE TABLE IF NOT EXISTS mailboxes (id TEXT PRIMARY KEY, address TEXT NOT NULL UNIQUE, display_name TEXT DEF` |
| 156 | `state.py:569` | `<module>` | ALTER | meetings, prospects, stage_events |  | `ALTER TABLE prospects ADD COLUMN stage TEXT DEFAULT 'new'; ALTER TABLE prospects ADD COLUMN stage_changed_at T` |
| 157 | `state.py:589` | `<module>` | CREATE | event_deliveries, events |  | `CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, type TEXT NOT NULL, payload_json TEXT DEFAULT '{}', cr` |
| 158 | `state.py:604` | `<module>` | CREATE | consents, phone_blocks, texts |  | `CREATE TABLE IF NOT EXISTS consents (id TEXT PRIMARY KEY, prospect_id TEXT DEFAULT '', phone TEXT NOT NULL, ch` |
| 159 | `state.py:624` | `<module>` | ALTER | agent_requests, prospects | AUTOINCREMENT | `ALTER TABLE prospects ADD COLUMN deal_value INTEGER DEFAULT 0; ALTER TABLE prospects ADD COLUMN next_step TEXT` |
| 160 | `state.py:638` | `<module>` | CREATE | leads |  | `CREATE TABLE IF NOT EXISTS leads (id TEXT PRIMARY KEY, prospect_id TEXT DEFAULT '', source TEXT DEFAULT 'form'` |
| 161 | `state.py:655` | `<module>` | CREATE | mention_watches, mentions | COLLATE NOCASE | `CREATE TABLE IF NOT EXISTS mention_watches (id TEXT PRIMARY KEY, term TEXT NOT NULL, kind TEXT DEFAULT 'brand'` |
| 162 | `state.py:673` | `<module>` | CREATE | social_playbooks, social_posts |  | `CREATE TABLE IF NOT EXISTS social_playbooks (key TEXT PRIMARY KEY, active INTEGER DEFAULT 0, updated_at TIMEST` |
| 163 | `state.py:748` | `init_db` | PRAGMA |  | PRAGMA | `PRAGMA journal_mode=WAL` |
| 164 | `state.py:749` | `init_db` | PRAGMA |  | PRAGMA | `PRAGMA synchronous=NORMAL` |
| 165 | `state.py:751` | `init_db` | PRAGMA |  | PRAGMA | `PRAGMA user_version` |
| 166 | `state.py:757` | `init_db` | PRAGMA |  | PRAGMA | `PRAGMA user_version = {…}` |
| 167 | `state.py:787` | `add_company` | INSERT | companies | ?, INSERT OR IGNORE | `INSERT OR IGNORE INTO companies (id, name, domain, website, description, industry, company_size, location, pho` |
| 168 | `state.py:811` | `add_company` | SELECT | companies | ? | `SELECT id FROM companies WHERE {…} = ?` |
| 169 | `state.py:833` | `update_company_signals` | SELECT | companies | ? | `SELECT tech_stack_json, signals_json FROM companies WHERE id = ?` |
| 170 | `state.py:863` | `update_company_signals` | UPDATE | companies | ? | `UPDATE companies SET tech_stack_json = ?, signals_json = ?, updated_at = ? WHERE id = ?` |
| 171 | `state.py:874` | `get_company` | SELECT | companies | ? | `SELECT * FROM companies WHERE id = ?` |
| 172 | `state.py:883` | `get_company_by_domain` | SELECT | companies | ? | `SELECT * FROM companies WHERE domain = ?` |
| 173 | `state.py:899` | `get_company_by_external_id` | SELECT | companies | ? | `SELECT * FROM companies WHERE external_id = ?` |
| 174 | `state.py:908` | `get_contacts_for_company` | SELECT | prospects | ? | `SELECT * FROM prospects WHERE company_id = ? ORDER BY score DESC` |
| 175 | `state.py:917` | `company_exists` | SELECT | companies | ? | `SELECT 1 FROM companies WHERE domain = ?` |
| 176 | `state.py:944` | `add_prospect` | INSERT | prospects | ?, INSERT OR IGNORE | `INSERT OR IGNORE INTO prospects (id, company_id, first_name, last_name, email, email_verified, email_status, p` |
| 177 | `state.py:969` | `add_prospect` | UPDATE | prospects | ? | `UPDATE prospects SET lead_source = ? WHERE id = ?` |
| 178 | `state.py:987` | `add_prospect` | SELECT | prospects | ? | `SELECT id FROM prospects WHERE {…} = ?` |
| 179 | `state.py:999` | `get_prospect` | SELECT | prospects | ? | `SELECT * FROM prospects WHERE id = ?` |
| 180 | `state.py:1008` | `get_prospects_by_status` | SELECT | prospects | ? | `SELECT * FROM prospects WHERE status = ? ORDER BY created_at DESC` |
| 181 | `state.py:1019` | `set_prospect_timezone` | UPDATE | prospects | ? | `UPDATE prospects SET timezone = ? WHERE id = ?` |
| 182 | `state.py:1028` | `update_prospect_status` | UPDATE | prospects | ? | `UPDATE prospects SET status = ?, updated_at = ? WHERE id = ? AND status IS NOT 'opted_out' AND NOT (status = '` |
| 183 | `state.py:1047` | `add_consent` | INSERT | consents | ? | `INSERT INTO consents (id, prospect_id, phone, channel, status, source, evidence, recorded_by, created_at) VALU` |
| 184 | `state.py:1059` | `current_consent` | SELECT | consents | ?, rowid | `SELECT * FROM consents WHERE phone = ? AND channel = ? ORDER BY created_at DESC, rowid DESC LIMIT 1` |
| 185 | `state.py:1069` | `get_consents` | SELECT | consents, prospects | ?, rowid | `SELECT c.*, p.first_name, p.last_name, p.company FROM consents c LEFT JOIN prospects p ON p.id = c.prospect_id` |
| 186 | `state.py:1077` | `block_phone` | INSERT | phone_blocks | ?, ON CONFLICT | `INSERT INTO phone_blocks (phone, reason, source, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(phone) DO NOTHING` |
| 187 | `state.py:1085` | `unblock_phone` | DELETE | phone_blocks | ? | `DELETE FROM phone_blocks WHERE phone = ? AND reason != 'opted_out'` |
| 188 | `state.py:1092` | `phone_blocked` | SELECT | phone_blocks | ? | `SELECT reason FROM phone_blocks WHERE phone = ?` |
| 189 | `state.py:1099` | `get_phone_blocks` | SELECT | phone_blocks | ? | `SELECT * FROM phone_blocks ORDER BY created_at DESC LIMIT ?` |
| 190 | `state.py:1109` | `prospect_id_for_phone` | SELECT | prospects |  | `SELECT id, phone FROM prospects WHERE phone != ''` |
| 191 | `state.py:1125` | `add_lead` | INSERT | leads | ?, INSERT OR IGNORE | `INSERT OR IGNORE INTO leads (id, prospect_id, source, via, form_name, email, phone, name, message, fields_json` |
| 192 | `state.py:1149` | `get_leads` | SELECT | leads, outbox, prospects | ?, rowid | `SELECT l.*, p.first_name, p.last_name, p.company, p.stage, o.status AS answer_status, o.sent_at AS answer_sent` |
| 193 | `state.py:1159` | `get_lead` | SELECT | leads | ? | `SELECT * FROM leads WHERE id = ?` |
| 194 | `state.py:1169` | `update_lead` | UPDATE | leads | ? | `UPDATE leads SET {…} WHERE id = ?` |
| 195 | `state.py:1178` | `leads_waiting_for_a_draft` | SELECT | leads | ?, rowid | `SELECT * FROM leads WHERE status = 'new' AND outbox_id = '' AND prospect_id != '' AND email != '' AND draft_tr` |
| 196 | `state.py:1186` | `count_lead_answers_since` | SELECT | leads | ? | `SELECT COUNT(*) FROM leads WHERE outbox_id != '' AND created_at >= ?` |
| 197 | `state.py:1194` | `count_leads_needing_you` | SELECT | leads |  | `SELECT COUNT(*) FROM leads WHERE status IN ('new', 'unreadable') AND outbox_id = ''` |
| 198 | `state.py:1206` | `add_mention_watch` | INSERT | mention_watches | ?, INSERT OR IGNORE | `INSERT OR IGNORE INTO mention_watches (id, term, kind, active, added_by, created_at) VALUES (?, ?, ?, ?, ?, ?)` |
| 199 | `state.py:1217` | `get_mention_watches` | SELECT | mention_watches, mentions | rowid | `SELECT w.*, (SELECT COUNT(*) FROM mentions m WHERE m.watch_id = w.id) AS found FROM mention_watches w {…} ORDE` |
| 200 | `state.py:1223` | `set_mention_watch_active` | UPDATE | mention_watches | ? | `UPDATE mention_watches SET active = ? WHERE id = ?` |
| 201 | `state.py:1231` | `remove_mention_watch` | DELETE | mention_watches | ? | `DELETE FROM mention_watches WHERE id = ?` |
| 202 | `state.py:1242` | `add_mention` | INSERT | mentions | ?, INSERT OR IGNORE | `INSERT OR IGNORE INTO mentions (id, watch_id, term, watch_kind, source, url, title, body, author, posted_at, h` |
| 203 | `state.py:1254` | `get_mentions` | SELECT | mentions | ?, rowid | `SELECT * FROM mentions {…} ORDER BY found_at DESC, rowid DESC LIMIT ?` |
| 204 | `state.py:1261` | `get_mention` | SELECT | mentions | ? | `SELECT * FROM mentions WHERE id = ?` |
| 205 | `state.py:1272` | `update_mention` | UPDATE | mentions | ? | `UPDATE mentions SET {…} WHERE id = ?` |
| 206 | `state.py:1279` | `count_mentions` | SELECT | mentions | ? | `SELECT COUNT(*) FROM mentions WHERE status = ?` |
| 207 | `state.py:1286` | `active_social_playbooks` | SELECT | social_playbooks | booléen 0/1 | `SELECT key FROM social_playbooks WHERE active = 1` |
| 208 | `state.py:1292` | `set_social_playbook` | INSERT | social_playbooks | ?, ON CONFLICT | `INSERT INTO social_playbooks (key, active, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET active ` |
| 209 | `state.py:1302` | `add_social_post` | INSERT | social_posts | ? | `INSERT INTO social_posts (id, playbook, platform, body, media_note, drafted_by, created_at) VALUES (?, ?, ?, ?` |
| 210 | `state.py:1313` | `get_social_posts` | SELECT | social_posts | ?, rowid | `SELECT * FROM social_posts {…} ORDER BY created_at DESC, rowid DESC LIMIT ?` |
| 211 | `state.py:1320` | `get_social_post` | SELECT | social_posts | ? | `SELECT * FROM social_posts WHERE id = ?` |
| 212 | `state.py:1334` | `move_social_post` | UPDATE | social_posts | ? | `UPDATE social_posts SET status = ?{…} WHERE id = ? AND status IN ({…})` |
| 213 | `state.py:1342` | `count_social_posts` | SELECT | social_posts | ? | `SELECT COUNT(*) FROM social_posts WHERE status = ?` |
| 214 | `state.py:1351` | `add_text` | INSERT | texts | ? | `INSERT INTO texts (id, prospect_id, phone, direction, body, status, drafted_by, provider_sid, created_at) VALU` |
| 215 | `state.py:1366` | `get_texts` | SELECT | prospects, texts | ? | `SELECT t.*, p.first_name, p.last_name, p.company FROM texts t LEFT JOIN prospects p ON p.id = t.prospect_id {…` |
| 216 | `state.py:1374` | `get_text` | SELECT | texts | ? | `SELECT * FROM texts WHERE id = ?` |
| 217 | `state.py:1384` | `update_text` | UPDATE | texts | ? | `UPDATE texts SET {…} WHERE id = ?` |
| 218 | `state.py:1393` | `set_text_status` | UPDATE | texts | ? | `UPDATE texts SET status = ?, error = '' WHERE id = ? AND direction = 'out' AND status IN ({…})` |
| 219 | `state.py:1405` | `has_texted` | SELECT | texts | ? | `SELECT 1 FROM texts WHERE phone = ? AND direction = 'out' AND status = 'sent' LIMIT 1` |
| 220 | `state.py:1411` | `text_exists` | SELECT | texts | ? | `SELECT 1 FROM texts WHERE provider_sid = ? LIMIT 1` |
| 221 | `state.py:1418` | `cancel_texts_for` | UPDATE | texts | ? | `UPDATE texts SET status = 'cancelled', error = ? WHERE phone = ? AND direction = 'out' AND status IN ('pending` |
| 222 | `state.py:1429` | `_insert_event` | INSERT | events | ? | `INSERT INTO events (id, type, payload_json, created_at) VALUES (?, ?, ?, ?)` |
| 223 | `state.py:1444` | `person_for_event` | SELECT | prospects | ? | `SELECT id, first_name, last_name, email, title, company, stage, lead_source FROM prospects WHERE id = ?` |
| 224 | `state.py:1459` | `get_events` | SELECT | events | ?, rowid | `SELECT * FROM events ORDER BY created_at DESC, rowid DESC LIMIT ?` |
| 225 | `state.py:1466` | `get_events` | SELECT | event_deliveries |  | `SELECT * FROM event_deliveries WHERE event_id IN ({…})` |
| 226 | `state.py:1493` | `events_due_for` | SELECT | event_deliveries, events | ?, rowid | `SELECT e.*, COALESCE(d.attempts, 0) AS attempts FROM events e LEFT JOIN event_deliveries d ON d.event_id = e.i` |
| 227 | `state.py:1506` | `record_delivery` | INSERT | event_deliveries | ?, ON CONFLICT | `INSERT INTO event_deliveries (event_id, endpoint, status, attempts, response_status, error, next_attempt_at, u` |
| 228 | `state.py:1531` | `set_stage` | SELECT | prospects | ? | `SELECT stage, email, first_name, last_name, company, lead_source FROM prospects WHERE id = ?` |
| 229 | `state.py:1543` | `set_stage` | UPDATE | prospects | ? | `UPDATE prospects SET stage = ?, stage_changed_at = ?, updated_at = ? WHERE id = ?` |
| 230 | `state.py:1546` | `set_stage` | INSERT | stage_events | ? | `INSERT INTO stage_events (id, prospect_id, from_stage, to_stage, changed_by, reason) VALUES (?, ?, ?, ?, ?, ?)` |
| 231 | `state.py:1550` | `set_stage` | INSERT | actions | ? | `INSERT INTO actions (id, action_type, agent, details_json) VALUES (?, ?, ?, ?)` |
| 232 | `state.py:1570` | `get_stage_events` | SELECT | stage_events | ?, rowid | `SELECT * FROM stage_events WHERE prospect_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?` |
| 233 | `state.py:1591` | `set_deal` | UPDATE | prospects | ? | `UPDATE prospects SET {…}, updated_at = ? WHERE id = ?` |
| 234 | `state.py:1594` | `set_deal` | SELECT | prospects | ? | `SELECT deal_value, next_step, deal_notes FROM prospects WHERE id = ?` |
| 235 | `state.py:1612` | `person_record` | SELECT | prospects | ? | `SELECT * FROM prospects WHERE id = ?` |
| 236 | `state.py:1617` | `person_record` | SELECT | outbox | ? | `SELECT id, campaign_id, step, kind, subject, body, status, send_at, sent_at, created_at FROM outbox WHERE pros` |
| 237 | `state.py:1621` | `person_record` | SELECT | conversations | ? | `SELECT id, campaign_id, thread_json, intent, stage, status, updated_at FROM conversations WHERE prospect_id = ` |
| 238 | `state.py:1625` | `person_record` | SELECT | texts | ?, rowid | `SELECT id, direction, body, status, error, created_at, sent_at FROM texts WHERE prospect_id = ? OR (phone != '` |
| 239 | `state.py:1629` | `person_record` | SELECT | consents | ?, rowid | `SELECT channel, status, source, evidence, recorded_by, created_at FROM consents WHERE prospect_id = ? OR (phon` |
| 240 | `state.py:1633` | `person_record` | SELECT | stage_events | ?, rowid | `SELECT * FROM stage_events WHERE prospect_id = ? ORDER BY created_at, rowid` |
| 241 | `state.py:1635` | `person_record` | SELECT | meetings | ? | `SELECT * FROM meetings WHERE prospect_id = ? ORDER BY created_at` |
| 242 | `state.py:1636` | `person_record` | SELECT | phone_blocks | ? | `SELECT reason FROM phone_blocks WHERE phone = ? AND phone != ''` |
| 243 | `state.py:1652` | `log_agent_request` | INSERT | agent_requests | ? | `INSERT INTO agent_requests (method, path, status) VALUES (?, ?, ?)` |
| 244 | `state.py:1655` | `log_agent_request` | DELETE | agent_requests | ? | `DELETE FROM agent_requests WHERE id <= (SELECT MAX(id) FROM agent_requests) - ?` |
| 245 | `state.py:1663` | `get_agent_requests` | SELECT | agent_requests | ? | `SELECT method, path, status, created_at FROM agent_requests ORDER BY id DESC LIMIT ?` |
| 246 | `state.py:1670` | `set_lead_source` | UPDATE | prospects | ? | `UPDATE prospects SET lead_source = ?, updated_at = ? WHERE id = ?` |
| 247 | `state.py:1686` | `record_booking` | SELECT | prospects | ? | `SELECT status FROM prospects WHERE id = ?` |
| 248 | `state.py:1694` | `record_booking` | INSERT | meetings | ? | `INSERT INTO meetings (id, prospect_id, starts_at, note, recorded_by) VALUES (?, ?, ?, ?, ?)` |
| 249 | `state.py:1700` | `record_booking` | UPDATE | prospects | ? | `UPDATE prospects SET status = 'meeting', updated_at = ? WHERE id = ?` |
| 250 | `state.py:1720` | `get_meetings` | SELECT | meetings, prospects | ?, rowid | `SELECT m.*, p.first_name, p.last_name, p.email, p.title, p.company FROM meetings m JOIN prospects p ON p.id = ` |
| 251 | `state.py:1730` | `count_by_stage_and_source` | SELECT | prospects |  | `SELECT COALESCE(NULLIF(stage, ''), 'new') AS stage, COALESCE(NULLIF(lead_source, ''), 'cold_email') AS source,` |
| 252 | `state.py:1754` | `undo_opt_out` | UPDATE | prospects | ? | `UPDATE prospects SET status = 'replied', updated_at = ? WHERE id = ? AND status = 'opted_out'` |
| 253 | `state.py:1761` | `undo_opt_out` | SELECT | prospects | ? | `SELECT email FROM prospects WHERE id = ?` |
| 254 | `state.py:1766` | `undo_opt_out` | DELETE | suppressions | ? | `DELETE FROM suppressions WHERE kind = 'address' AND value = ? AND reason = 'opted_out'` |
| 255 | `state.py:1769` | `undo_opt_out` | INSERT | settings | ?, ON CONFLICT | `INSERT INTO settings (key, value, updated_at) VALUES (?, '1', CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SE` |
| 256 | `state.py:1776` | `undo_opt_out` | INSERT | actions | ? | `INSERT INTO actions (id, action_type, agent, details_json) VALUES (?, ?, ?, ?)` |
| 257 | `state.py:1789` | `opt_out_history` | SELECT | actions | ?, rowid, json_extract | `SELECT action_type, details_json, created_at FROM actions WHERE action_type IN ('opt_out', 'opt_out_undone') A` |
| 258 | `state.py:1807` | `queue_prospect_if_unsent` | UPDATE | prospects | ? | `UPDATE prospects SET status = 'queued', updated_at = ? WHERE id = ? AND status IN ('new', 'queued')` |
| 259 | `state.py:1822` | `get_prospect_by_email` | SELECT | prospects | ? | `SELECT * FROM prospects WHERE email = ?` |
| 260 | `state.py:1833` | `update_prospect_email` | UPDATE | prospects | ? | `UPDATE prospects SET email = ?, email_status = ?, email_verified = ?, updated_at = ? WHERE id = ?` |
| 261 | `state.py:1850` | `get_email_pattern` | SELECT | email_patterns | ? | `SELECT * FROM email_patterns WHERE domain = ?` |
| 262 | `state.py:1874` | `save_email_pattern` | INSERT | email_patterns | ?, ON CONFLICT, min/max scalaire | `INSERT INTO email_patterns (domain, pattern, source, confidence, mx_type, is_catch_all, updated_at) VALUES (?,` |
| 263 | `state.py:1926` | `add_outbox_item` | INSERT | outbox | ?, INSERT OR IGNORE | `INSERT OR IGNORE INTO outbox (id, campaign_id, prospect_id, conversation_id, step, kind, to_email, subject, bo` |
| 264 | `state.py:1938` | `add_outbox_item` | UPDATE | outbox | ? | `UPDATE outbox SET approved_by = ? WHERE id = ?` |
| 265 | `state.py:1978` | `get_outbox` | SELECT | outbox |  | `SELECT * FROM outbox o` |
| 266 | `state.py:1996` | `get_texts_for_prospect` | SELECT | outbox | ? | `SELECT body FROM outbox WHERE prospect_id = ? ORDER BY created_at DESC LIMIT ?` |
| 267 | `state.py:2002` | `get_texts_for_prospect` | SELECT | campaigns | ?, LIKE (casse) | `SELECT sequence_json, prospect_ids_json FROM campaigns WHERE prospect_ids_json LIKE ? ORDER BY created_at DESC` |
| 268 | `state.py:2040` | `count_due_cold_outbox` | SELECT | outbox |  | `SELECT COUNT(*) FROM outbox o WHERE o.status = 'approved' AND o.kind = 'sequence' AND {…} AND NOT (o.step > 1 ` |
| 269 | `state.py:2063` | `count_due_cold_outbox` | SELECT |  |  | `SELECT COUNT(*)` |
| 270 | `state.py:2080` | `get_outbox_item` | SELECT | outbox | ? | `SELECT * FROM outbox WHERE id = ?` |
| 271 | `state.py:2097` | `update_outbox_item` | UPDATE | outbox | ? | `UPDATE outbox SET {…}, updated_at = ? WHERE id = ?` |
| 272 | `state.py:2112` | `claim_outbox_item` | UPDATE | outbox | ? | `UPDATE outbox SET status = 'sending', updated_at = ? WHERE id = ? AND status = 'approved' AND (send_at IS NULL` |
| 273 | `state.py:2131` | `fail_stale_sending_outbox` | UPDATE | outbox | ?, datetime() | `UPDATE outbox SET status = 'failed', error = ?, updated_at = ? WHERE status = 'sending' AND datetime(updated_a` |
| 274 | `state.py:2147` | `edit_outbox_draft` | UPDATE | outbox | ? | `UPDATE outbox SET subject = ?, body = ?, updated_at = ? WHERE id = ? AND status = 'pending_review'` |
| 275 | `state.py:2165` | `restore_hand_cancelled_outbox` | SELECT | outbox | ? | `SELECT id, send_at FROM outbox WHERE prospect_id = ? AND status = 'cancelled' AND error = ? ORDER BY send_at` |
| 276 | `state.py:2183` | `restore_hand_cancelled_outbox` | UPDATE | outbox | ? | `UPDATE outbox SET status = 'pending_review', error = '', send_at = ?, updated_at = ? WHERE id = ?` |
| 277 | `state.py:2196` | `reject_outbox_item` | UPDATE | outbox | ?, substr/instr | `UPDATE outbox SET status = 'rejected', updated_at = ?, error = CASE WHEN substr(COALESCE(error, ''), 1, ?) = ?` |
| 278 | `state.py:2215` | `approve_outbox` | UPDATE | outbox | ? | `UPDATE outbox SET status = 'approved', approved_by = 'you', error = '', updated_at = ? WHERE id = ? AND status` |
| 279 | `state.py:2223` | `approve_outbox` | UPDATE | outbox | ?, LIKE (casse) | `UPDATE outbox SET status = 'approved', approved_by = 'you', error = '', updated_at = ? WHERE status = 'pending` |
| 280 | `state.py:2262` | `requeue_autopilot_approved` | UPDATE | outbox | ? | `UPDATE outbox SET status = 'pending_review', approved_by = '', error = ?, updated_at = ? WHERE status = 'appro` |
| 281 | `state.py:2274` | `count_held_for_review` | SELECT | outbox | ?, LIKE (casse) | `SELECT COUNT(*) FROM outbox WHERE status = 'pending_review' AND error LIKE ?` |
| 282 | `state.py:2285` | `cancel_pending_outbox_for_prospect` | UPDATE | outbox | ? | `UPDATE outbox SET status = 'cancelled', error = ?, updated_at = ? WHERE prospect_id = ? AND status IN ('pendin` |
| 283 | `state.py:2299` | `stop_company` | SELECT | prospects | ? | `SELECT first_name, last_name, email FROM prospects WHERE id = ?` |
| 284 | `state.py:2307` | `stop_company` | INSERT | settings | ?, INSERT OR REPLACE | `INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)` |
| 285 | `state.py:2311` | `stop_company` | UPDATE | outbox, prospects | ? | `UPDATE outbox SET status = 'cancelled', error = ?, updated_at = ? WHERE kind = 'sequence' AND status IN ('pend` |
| 286 | `state.py:2352` | `add_suppression` | INSERT | suppressions | ?, INSERT OR IGNORE | `INSERT OR IGNORE INTO suppressions (id, kind, value, reason, source) VALUES (?, ?, ?, ?, ?)` |
| 287 | `state.py:2376` | `suppressed_among` | SELECT | suppressions |  | `SELECT kind, value, reason FROM suppressions WHERE {…}` |
| 288 | `state.py:2396` | `list_suppressions` | SELECT | suppressions | ? | `SELECT id, kind, value, reason, source, created_at FROM suppressions ORDER BY created_at DESC, id LIMIT ? OFFS` |
| 289 | `state.py:2402` | `remove_suppression` | DELETE | suppressions | ? | `DELETE FROM suppressions WHERE id = ?` |
| 290 | `state.py:2412` | `colleague_who_replied` | SELECT | prospects | ? | `SELECT s.value FROM prospects p, prospects c, settings s WHERE p.id = ? AND s.key = '{…}' \|\| c.id AND {…} LIMI` |
| 291 | `state.py:2423` | `count_outbox_sent` | SELECT | outbox |  | `SELECT COUNT(*) FROM outbox WHERE status = 'sent'` |
| 292 | `state.py:2434` | `count_outbox_sent_today` | SELECT | outbox | ? | `SELECT COUNT(*) FROM outbox WHERE status = 'sent' AND sent_at >= ?` |
| 293 | `state.py:2437` | `count_outbox_sent_today` | SELECT | outbox | datetime() | `SELECT COUNT(*) FROM outbox WHERE status = 'sent' AND date(sent_at) = date('now')` |
| 294 | `state.py:2455` | `get_step_delay_days` | SELECT | campaigns | ? | `SELECT sequence_json FROM campaigns WHERE id = ?` |
| 295 | `state.py:2472` | `get_previous_step` | SELECT | outbox | ? | `SELECT * FROM outbox WHERE prospect_id = ? AND campaign_id = ? AND kind = 'sequence' AND step = ? ORDER BY cre` |
| 296 | `state.py:2485` | `find_outbox_by_message_id` | SELECT | outbox | ? | `SELECT * FROM outbox WHERE message_id = ?` |
| 297 | `state.py:2510` | `upsert_signal_code` | INSERT | signal_codes | ?, ON CONFLICT | `INSERT INTO signal_codes (code, label, description, category, value_type, collector, cost_note, confidence_flo` |
| 298 | `state.py:2530` | `get_signal_codes` | SELECT | signal_codes |  | `SELECT * FROM signal_codes` |
| 299 | `state.py:2548` | `set_signal_status` | UPDATE | signal_codes | ? | `UPDATE signal_codes SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE code = ?` |
| 300 | `state.py:2579` | `add_observation` | INSERT | observations | ? | `INSERT INTO observations (id, company_id, prospect_id, signal_code, collector, value_num, value_text, confiden` |
| 301 | `state.py:2609` | `add_observations` | INSERT | observations | ? | `INSERT INTO observations (id, company_id, prospect_id, signal_code, collector, value_num, value_text, confiden` |
| 302 | `state.py:2680` | `get_observations` | SELECT | observations |  | `SELECT * FROM observations` |
| 303 | `state.py:2687` | `get_observations` | SELECT |  |  | `SELECT * FROM ({…} ORDER BY observed_at DESC) GROUP BY company_id, signal_code` |
| 304 | `state.py:2717` | `<module>` | WITH/? | latest, observations, ranked | rowid, booléen 0/1 | `WITH latest AS ( SELECT o.* FROM observations o JOIN (SELECT company_id, signal_code, MAX(observed_at) AS t FR` |
| 305 | `state.py:2887` | `companies_needing_profile` | SELECT | companies | ?, datetime() | `SELECT c.id, c.name, c.domain FROM companies c {…} WHERE c.domain != '' AND ({…} IS NULL OR {…} < datetime('no` |
| 306 | `state.py:2902` | `count_companies_needing_profile` | SELECT | companies | ?, datetime() | `SELECT COUNT(*) FROM companies c {…} WHERE c.domain != '' AND ({…} IS NULL OR {…} < datetime('now', ?))` |
| 307 | `state.py:2917` | `mark_company_profiled` | UPDATE | companies | ? | `UPDATE companies SET profile_checked_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?` |
| 308 | `state.py:2927` | `rename_company` | UPDATE | companies | ? | `UPDATE companies SET name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?` |
| 309 | `state.py:2931` | `rename_company` | UPDATE | prospects | ? | `UPDATE prospects SET company = ?, updated_at = CURRENT_TIMESTAMP WHERE company_id = ?` |
| 310 | `state.py:2956` | `companies_needing_prospects` | SELECT | companies, prospects | ?, datetime(), booléen 0/1 | `SELECT c.id, c.name, c.domain, c.industry FROM companies c LEFT JOIN prospects p ON p.company_id = c.id WHERE ` |
| 311 | `state.py:2975` | `mark_prospects_checked` | UPDATE | companies | ? | `UPDATE companies SET prospects_checked_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?` |
| 312 | `state.py:2989` | `start_run` | INSERT | runs | ? | `INSERT INTO runs (id, stage, provider, params_json, status) VALUES (?, ?, ?, ?, 'running')` |
| 313 | `state.py:3006` | `finish_run` | UPDATE | runs | ? | `UPDATE runs SET status = ?, records = ?, cost_usd = ?, error = ?, ended_at = CURRENT_TIMESTAMP WHERE id = ?` |
| 314 | `state.py:3016` | `sweep_stale_runs` | UPDATE | runs | ?, datetime() | `UPDATE runs SET status = 'stale', ended_at = CURRENT_TIMESTAMP WHERE status = 'running' AND started_at < datet` |
| 315 | `state.py:3028` | `get_runs` | SELECT | runs | ? | `SELECT * FROM runs ORDER BY started_at DESC LIMIT ?` |
| 316 | `state.py:3063` | `get_setting` | SELECT | settings | ? | `SELECT value FROM settings WHERE key = ?` |
| 317 | `state.py:3072` | `retry_write_failed` | UPDATE | prospects | ? | `UPDATE prospects SET status = 'new', updated_at = ? WHERE status = 'write_failed'` |
| 318 | `state.py:3084` | `retry_no_tip` | UPDATE | prospects | ? | `UPDATE prospects SET status = 'new', updated_at = ? WHERE status = 'no_tip'` |
| 319 | `state.py:3092` | `delete_setting` | DELETE | settings | ? | `DELETE FROM settings WHERE key = ?` |
| 320 | `state.py:3098` | `set_setting` | INSERT | settings | ?, ON CONFLICT | `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET ` |
| 321 | `state.py:3122` | `prospect_exists` | SELECT | prospects | ? | `SELECT 1 FROM prospects WHERE email = ?` |
| 322 | `state.py:3128` | `prospect_exists` | SELECT | prospects | ? | `SELECT 1 FROM prospects WHERE linkedin_url = ?` |
| 323 | `state.py:3136` | `prospect_exists` | SELECT | prospects | ? | `SELECT 1 FROM prospects WHERE LOWER(first_name) = ? AND LOWER(last_name) = ? AND LOWER(company) = ?` |
| 324 | `state.py:3150` | `count_writable_prospects` | SELECT | prospects |  | `SELECT COUNT(*) FROM prospects p WHERE status = 'new' AND email != '' AND email_status IN ({…}) AND NOT {…}` |
| 325 | `state.py:3163` | `count_recent_unusable_prospects` | SELECT | prospects | ?, datetime() | `SELECT COUNT(*) FROM prospects WHERE status = 'new' AND NOT (COALESCE(email, '') != '' AND COALESCE(email_stat` |
| 326 | `state.py:3175` | `count_prospects_by_status` | SELECT | prospects |  | `SELECT status, COUNT(*) FROM prospects GROUP BY status` |
| 327 | `state.py:3188` | `add_feedback` | INSERT | feedback | ? | `INSERT INTO feedback (id, entity_type, entity_id, comment) VALUES (?, ?, ?, ?)` |
| 328 | `state.py:3201` | `get_feedback` | SELECT | feedback | ? | `SELECT * FROM feedback WHERE entity_type = ? AND entity_id = ? ORDER BY created_at DESC` |
| 329 | `state.py:3213` | `get_all_feedback` | SELECT | feedback |  | `SELECT * FROM feedback ORDER BY created_at DESC LIMIT 100` |
| 330 | `state.py:3230` | `get_writing_feedback` | SELECT | campaigns, feedback | ? | `SELECT f.comment, f.created_at, c.name FROM feedback f LEFT JOIN campaigns c ON c.id = f.entity_id WHERE f.ent` |
| 331 | `state.py:3244` | `get_writing_feedback` | SELECT | feedback, prospects | ? | `SELECT f.comment, f.created_at, p.first_name, p.last_name FROM feedback f JOIN prospects p ON p.id = f.entity_` |
| 332 | `state.py:3266` | `is_reply_processed` | SELECT | processed_replies | ? | `SELECT 1 FROM processed_replies WHERE reply_id = ?` |
| 333 | `state.py:3276` | `mark_reply_processed` | INSERT | processed_replies | ?, INSERT OR IGNORE | `INSERT OR IGNORE INTO processed_replies (reply_id) VALUES (?)` |
| 334 | `state.py:3288` | `add_campaign` | INSERT | campaigns | ? | `INSERT INTO campaigns (id, name, channel, instantly_campaign_id, sequence_json, prospect_ids_json, status, cre` |
| 335 | `state.py:3306` | `get_campaigns_by_status` | SELECT | campaigns | ? | `SELECT * FROM campaigns WHERE status = ?` |
| 336 | `state.py:3327` | `update_campaign` | UPDATE | campaigns | ? | `UPDATE campaigns SET {…} WHERE id = ?` |
| 337 | `state.py:3339` | `add_conversation` | INSERT | conversations | ? | `INSERT INTO conversations (id, prospect_id, campaign_id, channel, thread_json, intent, stage, status, created_` |
| 338 | `state.py:3357` | `get_conversation` | SELECT | conversations | ? | `SELECT * FROM conversations WHERE id = ?` |
| 339 | `state.py:3370` | `get_conversations_by_status` | SELECT | conversations | ? | `SELECT * FROM conversations WHERE status = ?` |
| 340 | `state.py:3390` | `update_conversation` | UPDATE | conversations | ? | `UPDATE conversations SET {…}, updated_at = ? WHERE id = ?` |
| 341 | `state.py:3400` | `log_action` | INSERT | actions | ? | `INSERT INTO actions (id, action_type, agent, details_json) VALUES (?, ?, ?, ?)` |
| 342 | `state.py:3412` | `get_campaign_stats` | SELECT | campaigns, conversations |  | `SELECT c.id, c.name, c.status, c.prospect_ids_json, COUNT(v.id) as reply_count, SUM(CASE WHEN v.intent = 'inte` |
| 343 | `state.py:3442` | `get_intent_distribution` | SELECT | conversations |  | `SELECT intent, COUNT(*) FROM conversations WHERE intent != '' GROUP BY intent` |
| 344 | `state.py:3451` | `get_stage_distribution` | SELECT | conversations |  | `SELECT stage, COUNT(*) FROM conversations WHERE stage != '' GROUP BY stage` |
| 345 | `state.py:3464` | `get_usage_today` | SELECT | usage_log | ? | `SELECT {…} FROM usage_log WHERE date = ?` |
| 346 | `state.py:3474` | `increment_usage` | INSERT | usage_log | ?, ON CONFLICT | `INSERT INTO usage_log (id, date, {…}) VALUES (?, ?, 1) ON CONFLICT(date) DO UPDATE SET {…} = {…} + 1` |
| 347 | `state.py:3512` | `record_usage_event` | INSERT | usage_events | ?, INSERT OR IGNORE | `INSERT OR IGNORE INTO usage_events (id, created_at, agent, task, session_id, request_key, model, input_tokens,` |
| 348 | `state.py:3551` | `_usage_grouped` | SELECT | usage_events | ?, datetime() | `SELECT {…} AS {…}, {…} FROM usage_events WHERE created_at >= datetime('now', ?) GROUP BY {…} ORDER BY cost_usd` |
| 349 | `state.py:3581` | `usage_by_day` | SELECT | usage_events | ?, datetime() | `SELECT date(created_at) AS day, {…} FROM usage_events WHERE created_at >= datetime('now', ?) GROUP BY day ORDE` |
| 350 | `state.py:3602` | `usage_totals` | SELECT | usage_events |  | `SELECT {…} FROM usage_events WHERE {…}` |
| 351 | `state.py:3615` | `get_state_summary` | SELECT | campaigns |  | `SELECT SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END), SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) F` |
| 352 | `state.py:3624` | `get_state_summary` | SELECT | conversations |  | `SELECT COUNT(*) FROM conversations WHERE status = 'open'` |
| 353 | `state.py:3628` | `get_state_summary` | SELECT | conversations |  | `SELECT COUNT(*) FROM conversations WHERE status = 'needs_human' AND intent = 'ooo'` |
| 354 | `state.py:3632` | `get_state_summary` | SELECT | usage_log | ? | `SELECT claude_calls, codex_calls FROM usage_log WHERE date = ?` |

## Fragments de requêtes assemblées

| # | Fichier:ligne | Fonction | Tables | Constructions | Extrait |
|---|---|---|---|---|---|
| F1 | `dashboard.py:3449` | `get_trend` |  |  | `AND status = 'sent'` |
| F2 | `dashboard.py:3461` | `<module>` |  |  | `AND status = 'sent'` |
| F3 | `dashboard.py:3463` | `<module>` |  |  | `AND status = 'booked'` |
| F4 | `dashboard.py:3501` | `_campaign_filter` |  | ? | `AND {…} = ?` |
| F5 | `dashboard.py:3503` | `_campaign_filter` | campaigns | ?, json_extract | `AND {…} IN (SELECT j.value FROM campaigns c, json_each(c.prospect_ids_json) j WHERE c.id = ?)` |
| F6 | `export.py:57` | `collect_prospects` |  |  | `email != '' AND email_status IN ({…})` |
| F7 | `export.py:69` | `collect_prospects` |  |  | `WHERE {…}` |
| F8 | `export.py:70` | `collect_prospects` |  |  | `ORDER BY score DESC, created_at DESC` |
| F9 | `mailboxes.py:158` | `list_mailboxes` |  |  | `WHERE state != 'retired'` |
| F10 | `mailboxes.py:269` | `sent_since` |  | ? | `AND kind = ?` |
| F11 | `register.py:103` | `build_register` |  | ? | `AND {col} = ?` |
| F12 | `state.py:92` | `_colleagues` | companies |  | `(SELECT lower(co.domain) FROM companies co WHERE co.id = {x}.company_id)` |
| F13 | `state.py:94` | `_colleagues` |  | substr/instr | `{…}.id != {…}.id AND (({…}.company_id != '' AND {…}.company_id = {…}.company_id) OR (({…}.company_id = '' OR {` |
| F14 | `state.py:106` | `_company_answered` | prospects |  | `EXISTS (SELECT 1 FROM prospects c, settings s WHERE s.key = '{…}' \|\| c.id AND {…})` |
| F15 | `state.py:696` | `<module>` | observations |  | `LEFT JOIN ( SELECT company_id, MAX(observed_at) AS last_seen FROM observations WHERE collector = 'profile' GRO` |
| F16 | `state.py:702` | `<module>` |  |  | `(CASE WHEN p.last_seen IS NULL OR c.profile_checked_at > p.last_seen THEN c.profile_checked_at ELSE p.last_see` |
| F17 | `state.py:1213` | `get_mention_watches` |  | booléen 0/1 | `WHERE w.active = 1` |
| F18 | `state.py:1250` | `get_mentions` |  | ? | `WHERE status = ?` |
| F19 | `state.py:1309` | `get_social_posts` |  | ? | `WHERE status = ?` |
| F20 | `state.py:1360` | `get_texts` |  | rowid | `t.created_at DESC, t.rowid DESC` |
| F21 | `state.py:1362` | `get_texts` |  | ? | `WHERE t.status = ?` |
| F22 | `state.py:1964` | `get_outbox` |  | ? | `(send_at IS NULL OR send_at <= ?)` |
| F23 | `state.py:1967` | `get_outbox` |  | ? | `(kind IS NULL OR kind != ?)` |
| F24 | `state.py:1970` | `get_outbox` |  |  | `o.kind = 'sequence' AND o.step > 1` |
| F25 | `state.py:1973` | `get_outbox` | outbox |  | `NOT (o.kind = 'sequence' AND o.step > 1 AND EXISTS (SELECT 1 FROM outbox p WHERE p.prospect_id = o.prospect_id` |
| F26 | `state.py:1980` | `get_outbox` |  |  | `WHERE {…}` |
| F27 | `state.py:1981` | `get_outbox` |  | ? | `ORDER BY send_at ASC, created_at ASC LIMIT ?` |
| F28 | `state.py:2035` | `count_due_cold_outbox` |  | ? | `(o.send_at IS NULL OR o.send_at <= ?)` |
| F29 | `state.py:2038` | `count_due_cold_outbox` |  | ?, substr/instr | `({…} OR substr(COALESCE(o.error, ''), 1, ?) = ?)` |
| F30 | `state.py:2050` | `count_due_cold_outbox` | settings | ?, json_extract, julianday | `AND NOT EXISTS (SELECT 1 FROM settings s WHERE s.key = ? \|\| lower(trim(o.to_email)) AND CASE WHEN json_valid(s` |
| F31 | `state.py:2374` | `suppressed_among` |  | ? | `(kind = ? AND value = ?)` |
| F32 | `state.py:2441` | `count_outbox_sent_today` |  | ? | `AND kind = ?` |
| F33 | `state.py:2444` | `count_outbox_sent_today` |  | ? | `AND COALESCE(mailbox_id, '') = ?` |
| F34 | `state.py:2533` | `get_signal_codes` |  | ? | `WHERE status = ?` |
| F35 | `state.py:2535` | `get_signal_codes` |  |  | `ORDER BY category, code` |
| F36 | `state.py:2682` | `get_observations` |  |  | `WHERE {…}` |
| F37 | `state.py:2691` | `get_observations` |  |  | `ORDER BY observed_at DESC` |
| F38 | `state.py:2754` | `signal_counts` | positive, signal_codes |  | `{…} SELECT p.signal_code, COALESCE(sc.label, p.signal_code) AS label, sc.status AS status, COUNT(DISTINCT p.co` |
| F39 | `state.py:2782` | `cohort` | positive | ? | `{…}SELECT company_id FROM positive WHERE signal_code IN ({…}) AND company_id != '' AND confidence >= ? GROUP B` |
| F40 | `state.py:2792` | `cohort` | positive |  | `AND company_id NOT IN (SELECT company_id FROM positive WHERE signal_code IN ({…}))` |
| F41 | `state.py:2807` | `ranked_company_ids` | positive | ? | `{…} SELECT DISTINCT company_id FROM positive WHERE signal_code = ? AND value_text = ? AND company_id != ''` |
| F42 | `state.py:2831` | `cohort_companies` | positive | ?, booléen 0/1 | `id IN (SELECT company_id FROM positive WHERE company_id != '' AND signal_code IN ({…}) AND confidence >= 0 GRO` |
| F43 | `state.py:2837` | `cohort_companies` | positive |  | `id NOT IN (SELECT company_id FROM positive WHERE signal_code IN ({…}))` |
| F44 | `state.py:2842` | `cohort_companies` | positive | ?, booléen 0/1 | `id IN (SELECT company_id FROM positive WHERE signal_code = ? AND value_num IS NOT NULL AND confidence >= 0` |
| F45 | `state.py:2846` | `cohort_companies` |  | ? | `AND value_num >= ?` |
| F46 | `state.py:2849` | `cohort_companies` |  | ? | `AND value_num <= ?` |
| F47 | `state.py:2852` | `cohort_companies` | companies |  | `{…} SELECT {columns} FROM companies WHERE {…}` |
| F48 | `state.py:2860` | `cohort_companies` |  |  | `ORDER BY LOWER(COALESCE(name, '')), id` |
| F49 | `state.py:2863` | `cohort_companies` |  | ? | `LIMIT ? OFFSET ?` |
