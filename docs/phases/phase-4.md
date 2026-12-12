# Phase 4 — Contrôle humain renforcé

Date : 01/12/2026 · Branche : `phase-4` (part de `phase-3`) · Référence : PROMPT_MAITRE § 2 (règle 6) et § 11 (phase 4) · Inventaire n° 21.

## En bref

- **Le pilote automatique est retiré du code et de l'interface**, pas seulement désactivé. Il n'existe plus qu'un mode : chaque message, premier contact, relance ou réponse, attend l'accord d'une personne.
- **La garde avant envoi refuse** un message :
  - sans accord humain enregistré (qui et quand) ;
  - sans mention d'information ;
  - vers une opposition ;
  - vers un compte exclu (client, refus, concurrent) ;
  - fondé sur une convention collective non vérifiée.
- **Chaque refus est journalisé** (action `envoi_bloque`, avec le message, le destinataire et le motif).
- **La base elle-même refuse** un accord attribué au pilote automatique ou sans auteur connu (migration Supabase `0015`).
- **Un test par chemin** tente d'envoyer un message non validé : agents, API, commande, écriture directe en base (`engine/tests/test_controle_humain.py`, 30 tests).

| Suite | Fin de phase 3 | Fin de phase 4 |
|---|---|---|
| Moteur sur SQLite | 2 876 réussis, 481 ignorés, 0 échec | **2 817 réussis, 481 ignorés, 0 échec** |
| Moteur sur Postgres | 2 787 réussis, 0 échec, 81 attendus (tableau de bord) | **2 728 réussis, 0 échec**, 81 attendus (tableau de bord, QA7), 489 ignorés |
| Schéma | 49 | **51 réussis** |

La baisse du nombre de tests SQLite est voulue : **85 cas de test** portaient sur ce qui est retiré (la bascule du mode, `test_sending_mode.py` supprimé ; la relecture automatique, 17 fonctions de `test_prompt_injection.py` avec leurs paramètres) ; **30 tests** sont ajoutés.

## 1. Inventaire avant retrait

Un seul chemin envoie vraiment : `Sender._drain_due` → `provider.send_email`. Les messages y arrivent par quatre producteurs et deux voies d'accord humain.

| Élément | Rôle du pilote automatique | Sort |
|---|---|---|
| `sellbird/sending_mode.py` | Bascule à chaud entre accord et pilote | Supprimé. Le texte « envoi retenu » (sans lien avec le pilote) passe dans `send_hold.py` |
| `config.py` | `channels.email.require_approval`, son écriture dans le fichier et sa relecture à chaud ; `link_domains`, `phone_numbers` (relecture automatique) ; `inbound.answers_wait_for_approval` | Retirés. Une clé encore présente dans un fichier est ignorée sans erreur et ne change rien |
| `agents/writer.py`, `agents/sender.py`, `agents/handler.py`, `leads.py` | Créaient un message `approved` / `approved_by = 'autopilot'` sans accord | Toujours `pending_review` |
| `gate.autopilot_review` | Relisait les messages que personne n'avait validés | Retiré (QA14) |
| `state.requeue_autopilot_approved`, `AUTOPILOT_OFF_REASON` | Remettait en attente ce que le pilote avait approuvé | Retirés |
| `dashboard.py` | Routes `GET/POST /api/sending-mode`, textes « Autopilot » | Routes et textes retirés |
| `web/app.js`, `app.css` | Bandeau, carte de réglage, bouton « Turn on autopilot », écran des limites | Remplacés par un seul message : tout attend un accord |
| `agent_policy.py`, `mcp_server.py` | Lecture du mode par l'agent | Retirées |
| `trainer.py`, `sellbird.yaml`, `docs/*.md`, `README.md` | Réglages et explications du pilote | Mis à jour |

Le mot « autopilot » ne subsiste que comme **valeur refusée** : dans `gate.NOT_A_HUMAN` et dans la migration `0015`. Un test le vérifie (`test_no_autopilot_is_left_in_the_code_or_the_interface`).

## 2. Décisions

[Contrôle humain renforcé](../decisions/2026-12-01-controle-humain.md) :

1. **Accord humain enregistré** = `approved_by` nomme un humain et `valide_le` est daté. Sont refusés : vide, `autopilot`, `earlier` (accord dont l'auteur n'est pas connu). Le moteur n'a qu'une identité humaine locale, `you` (opérateur de `sellbird outbox --approve` et du tableau de bord) ; le cockpit enregistrera l'utilisateur Supabase (trigger de 0005).
2. **Ordre de la garde** (`Sender._blocked`) :
   1. accord humain, en premier ;
   2. contrôles existants (opposition, arrêt sur réponse, liste « ne jamais contacter », contrôles de contenu) ;
   3. puis `gate.human_control_problems` : mention d'information, compte exclu, convention non vérifiée ;
   4. enfin les règles des extensions.
3. **Statut après refus** :
   - compte exclu ou opposition : annulé ;
   - accord manquant, mention absente ou convention non vérifiée : le message revient « à valider ».
4. **Mention d'information** : pour l'instant, la ligne d'opposition (`compliance.opt_out_line`) dans le corps envoyé d'un message de prospection (QA13).
5. **Convention non confirmée** : un compte à convention déclarée dont la certitude n'est pas `verifie`. Un compte sans convention déclarée n'est pas bloqué (QA12).
6. **SQLite v28** ajoute à `comptes` les colonnes du schéma cible (`exclusion`, `idcc`, `idcc_certitude`), pour que la garde lise la même chose sur les deux bases.
7. **Banc Postgres** : les écritures directes des tests reçoivent l'accord humain `you` (au lieu de `earlier`, que 0015 refuse).

## 3. Critères d'acceptation

| Critère (PROMPT_MAITRE § 11, phase 4) | État | Preuve |
|---|---|---|
| Retrait du code du pilote automatique (`sending_mode.py`, `require_approval`, routes et commandes) | ✅ | § 1 ; `sending_mode.py` supprimé ; `test_no_autopilot_is_left_in_the_code_or_the_interface` ; `test_there_is_no_sending_mode_to_switch` |
| La garde refuse sans accord humain enregistré (qui, quand) | ✅ | `test_an_email_without_a_named_human_is_never_sent` (vide, `autopilot`, `earlier`) ; `test_an_approval_without_its_date_is_not_an_approval` ; `test_a_human_approval_is_sent` |
| … sans mention d'information | ✅ | `test_the_gate_names_every_human_control_problem` ; `test_compliance_footer.py::test_without_the_opt_out_line_cold_email_is_refused` |
| … vers une opposition | ✅ | `test_an_email_to_an_opposition_is_never_sent_even_approved` |
| … vers un compte exclu ou client | ✅ | `test_an_email_to_an_excluded_account_is_cancelled` (client, refus, concurrent) ; sur Postgres, la base refuse déjà l'accord (garde 0005) |
| … fondé sur une convention non confirmée | ✅ | `test_an_email_founded_on_an_unconfirmed_convention_waits` (hypothèse, probable) ; `test_a_verified_convention_lets_an_approved_email_go` |
| Envoi non validé tenté par chaque chemin connu, bloqué et journalisé | ✅ | **Agent** : campagne mise en file, réponse rédigée, première réponse à une demande entrante, et lecture du code (aucun `add_outbox_item` approuvé). **API** : l'agent ne peut pas approuver (403), plus de route de mode. **Commande** : `sellbird outbox` sans `--approve` n'approuve rien ; un cycle `sellbird run --un-cycle` n'envoie rien de non validé. **Base** : `StateManager` refuse un accord sans humain (9 cas) ; Postgres refuse `autopilot`/`earlier` (0015, `tests/schema`). Journal : chaque test de refus vérifie l'entrée `envoi_bloque` |
| Plus aucune occurrence du pilote automatique dans le code ni dans l'interface | ✅ | Test ci-dessus ; seules restent les valeurs refusées (`gate.NOT_A_HUMAN`, migration 0015) |

## 4. Tests

- SQLite : `cd engine && python -m pytest -q tests` → 2 817 réussis, 481 ignorés, 0 échec.
- Postgres : `cd engine && NRH_BACKEND=pg python -m pytest -q tests` → 2 728 réussis, 0 échec, 81 échecs attendus (tableau de bord, QA7), 489 ignorés (dont 10 propres à SQLite).
- Schéma : `python -m pytest -q tests/schema` → 51 réussis (dont `test_aucun_accord_attribue_au_pilote_automatique_ni_sans_auteur`, 2 cas).
- Cockpit : `node --check` sur `engine/sellbird/web/app.js` sans erreur.

Tests adaptés :
- tests qui supposaient le pilote automatique pour envoyer d'un coup : la personne approuve désormais un à un ce qui attend (`approve_waiting`), puis le cycle envoie (`test_mailboxes.py`, `test_outbox_native.py`, `test_send_window.py`, `test_suppressions.py`) ;
- tests qui créaient un message « approuvé » sans auteur : `approved_by="you"` (35 appels).

## 5. Questions pour Florian

- **QA12** : faut-il n'écrire qu'aux comptes dont la convention est vérifiée (plus strict) ?
- **QA13** : texte RGPD définitif de la mention d'information, à rédiger et faire relire avant la mise en service.
- **QA14** : réutiliser l'ancienne détection des liens et numéros « plantés » comme avertissement au relecteur dans le cockpit (phase 8) ?
