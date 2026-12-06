# Parité du tableau de bord Sellbird

Date : 01/12/2026 (mise à jour le 06/12/2026 après les écrans Agents, Administration et Playbook) · Liste générée depuis les routes de `engine/sellbird/dashboard.py` et `engine/sellbird/inbox_routes.py`, puis classée à la main. **Rien n'est supprimé** : le tableau de bord Sellbird reste dans le dépôt jusqu'à la décision de son retrait (phase 8 complète).

| Verdict | Routes |
|---|---|
| Repris | 9 |
| Repris en partie | 26 |
| À reprendre | 26 |
| Reporté | 12 |
| Abandonné | 42 |

Signification :
- **Repris** : le cockpit NOWEL RH couvre déjà ce besoin.
- **Repris en partie** : couvert pour l'essentiel ; ce qui manque est dit.
- **À reprendre** : utile à NOWEL RH, pas encore fait (cockpit complet).
- **Reporté** : fonction mise de côté (inventaire), à réactiver plus tard.
- **Abandonné** : sans objet pour NOWEL RH, motif donné.

## Par domaine

| Verdict | Domaine | Équivalent NOWEL RH ou motif | Routes |
|---|---|---|---|
| Repris | company | Fiche compte | 2 |
| Repris | outbox | Écran Validation (`web/js/ui/validation.js`) ; accord posé par la base (0016) | 4 |
| Repris | today | Écran Maintenant (alertes, messages à valider, rendez-vous) | 1 |
| Repris | usage | Écran Budget (consommation du mois) | 1 |
| Repris en partie | activity | Historique dans la fiche compte (journal evenements) | 1 |
| Repris en partie | companies | Comptes et fiche compte ; registre CSV à reprendre si utile | 3 |
| Repris en partie | prospects | Personnes dans la fiche compte ; édition et import à reprendre | 9 |
| Repris en partie | calendar | Maintenant (rendez-vous des 48 h) et Transmission ; pas de calendrier jour par jour | 1 |
| À reprendre | campaigns | Suivi de la campagne « recrutement paie » (lecture seule) | 3 |
| À reprendre | conversations | Fil des échanges dans la fiche compte (aujourd'hui : historique) | 2 |
| À reprendre | email-records | Vérification SPF, DKIM, DMARC : procédure manuelle dans mise-en-service.md ; écran utile ensuite | 1 |
| À reprendre | export | Exports Excel du socle (export-xlsx.js) à brancher sur comptes et personnes | 3 |
| Repris en partie | inboxes | Administration : plafond et pause par boîte ; connexion d'une boîte par la commande du moteur | 10 |
| À reprendre | leads | Demandes entrantes : alertes immédiates déjà ; liste dédiée à faire | 4 |
| Repris en partie | limits | Administration : plafond et pause par boîte ; fenêtres et règles d'envoi restent dans la configuration du moteur | 1 |
| Repris en partie | live-status | Écran Agents et ligne « En arrière-plan » de Maintenant ; pas de progression en direct | 1 |
| À reprendre | numbers | Idem | 1 |
| À reprendre | pipeline | Pipeline du socle après transmission seulement (opportunites.etape), phase 8 complète | 1 |
| Repris en partie | runs | Écran Agents : dernières exécutions, erreurs, dernière réussie ; coûts et produits par collecteur à voir dans Budget | 1 |
| Repris | sending | Écran Agents : pause et reprise des envois, administrateur, journalisées (0020) | 1 |
| Repris en partie | settings | Administration : mention d'information ; budget dans Budget ; les secrets ne passent jamais par le cockpit (voulu) | 2 |
| À reprendre | signals | Catalogue des signaux et niveaux (écran Playbook, phase 8 complète) | 2 |
| À reprendre | stat | Idem | 1 |
| À reprendre | stats | Indicateurs : zone « Maintenant » enrichie ou écran dédié | 1 |
| Repris en partie | suppressions | Administration : liste, ajout, retrait par un administrateur ; export CSV non repris | 3 |
| À reprendre | trend | Idem | 1 |
| Reporté | mentions | Mentions de marque : fonction reportée (inventaire n° 36) | 7 |
| Reporté | social | Publications sociales : fonction reportée (inventaire n° 36) | 5 |
| Abandonné | (racine) | Page et fichiers du tableau de bord Sellbird | 2 |
| Abandonné | agent | API et volet « agent » du poste local Sellbird ; sans objet dans un cockpit hébergé | 3 |
| Abandonné | agents | Idem | 2 |
| Abandonné | cohort | Cohortes par signaux marketing ; non utilisé par le circuit paie | 1 |
| Abandonné | cohort.csv | Idem | 1 |
| Abandonné | discover | Découverte par moteur de recherche et cartes ; remplacée par le sourcing SIRENE (`sourcing_fr`) | 4 |
| Abandonné | events | Webhooks sortants vers d'autres outils ; non utilisés par le pilote | 2 |
| Abandonné | feedback | Retours produit Sellbird | 2 |
| Abandonné | finding-choice | Choix d'accroche Sellbird ; la séquence est un gabarit fixe validé par Florian | 1 |
| Abandonné | instance | Gestion de l'instance locale Sellbird ; le moteur tourne dans GitHub Actions | 1 |
| Abandonné | navigate | Idem | 4 |
| Abandonné | offer | L'offre est fixe (diagnostic paie de 30 minutes) et le playbook est versionné en base | 6 |
| Abandonné | offers | Idem : offre fixe, playbook en base | 1 |
| Abandonné | pane | Volet de navigateur de l'agent local ; sans objet | 3 |
| Abandonné | profile | Profil de site marketing Sellbird ; faits sourcés SIRENE et BODACC à la place | 1 |
| Abandonné | sellbird | Démarrage et arrêt du moteur local ; remplacé par le workflow cycle-moteur | 4 |
| Abandonné | setup-status | Assistant d'installation Sellbird ; remplacé par mise-en-service.md | 1 |
| Abandonné | suite | Inventaire des fonctions Sellbird ; sans objet | 1 |
| Abandonné | trulyinbox | Service de chauffe tiers non retenu (chauffe : phase 10) | 2 |

## Détail des routes

| Verdict | Méthode et chemin | Rôle (docstring) |
|---|---|---|
| Repris | `GET /api/company` | Your company: everything Sellbird writes from, and any offer your agent proposed. |
| Repris | `POST /api/company` | Save one edited section of Your company to the config file. |
| Repris | `GET /api/outbox` | Outbox queue + kill-switch state for the Outbox tab. |
| Repris | `POST /api/outbox/{item_id}/approve` |  |
| Repris | `POST /api/outbox/{item_id}/edit` | Rewrite a draft awaiting review. Never approves it. |
| Repris | `POST /api/outbox/{item_id}/reject` |  |
| Repris | `GET /api/today` | What needs a human, right now. |
| Repris | `GET /api/usage` | Token/cost accounting + live subscription quota for the Usage tab. |
| Repris en partie | `GET /api/activity` |  |
| Repris en partie | `GET /api/companies` | Companies with contact counts, fit score and register status, best fit first. |
| Repris en partie | `GET /api/companies/{company_id}/contacts` | Get all contacts for a specific company. |
| Repris en partie | `GET /api/companies/{company_id}/profile` | One company's facts for its detail card: the register row plus what |
| Repris en partie | `GET /api/prospects` |  |
| Repris en partie | `GET /api/prospects/{prospect_id}` | One person: who they are, the deal, every email, reply and text, their |
| Repris en partie | `POST /api/prospects/{prospect_id}/deal` | Change the deal on a person. Any of {"value": 4000, "next_step": "...", |
| Repris en partie | `POST /api/prospects/{prospect_id}/meeting` | A meeting was booked with this person: {"starts_at": "2026-03-10T15:00", "note": "..."}, |
| Repris en partie | `GET /api/prospects/{prospect_id}/opt-out` | Why this person is opted out: the rule, the words and their message. |
| Repris en partie | `POST /api/prospects/{prospect_id}/opt-out/undo` | The owner says this opt-out was a mistake. Needs {"confirm": true}. |
| Repris en partie | `POST /api/prospects/{prospect_id}/sent` | The user sent this email by hand (e.g. from Gmail): record it, or undo it. |
| Repris en partie | `GET /api/prospects/{prospect_id}/stage` | One person's stage, source and every stage change, newest first. |
| Repris en partie | `POST /api/prospects/{prospect_id}/stage` | Move one person to a stage: {"stage": "proposal", "reason": "sent the quote"}. |
| Repris en partie | `GET /api/calendar` | What goes out, day by day, for the Calendar place. |
| À reprendre | `GET /api/campaigns` |  |
| À reprendre | `POST /api/campaigns/{campaign_id}/inboxes` |  |
| À reprendre | `GET /api/campaigns/{campaign_id}/report` | One campaign in numbers: people in it, emails sent and waiting, replies |
| À reprendre | `GET /api/conversations` |  |
| À reprendre | `POST /api/conversations/{convo_id}/status` | Close a conversation, or hand one Sellbird escalated back to it. |
| À reprendre | `GET /api/email-records` | MX, SPF, DKIM and DMARC for each domain Sellbird sends from, read from |
| À reprendre | `GET /api/export/companies.csv` | The company register: every company, why it fits, why it wasn't contacted. |
| À reprendre | `GET /api/export/prospects.csv` | Sequencer-ready CSV download of the prospect list. |
| À reprendre | `GET /api/export/suppressions.csv` |  |
| Repris en partie | `GET /api/inboxes` |  |
| À reprendre | `GET /api/inboxes/connect/status` |  |
| À reprendre | `POST /api/inboxes/connect/{kind}` |  |
| À reprendre | `POST /api/inboxes/main/connect` | Sign the main mailbox in from the dashboard: the same browser sign-in |
| Repris en partie | `POST /api/inboxes/{mailbox_id}/cap` |  |
| Repris en partie | `POST /api/inboxes/{mailbox_id}/name` |  |
| Repris en partie | `POST /api/inboxes/{mailbox_id}/pause` |  |
| À reprendre | `POST /api/inboxes/{mailbox_id}/remove` |  |
| Repris en partie | `POST /api/inboxes/{mailbox_id}/resume` |  |
| À reprendre | `POST /api/inboxes/{mailbox_id}/test` |  |
| À reprendre | `GET /api/leads` | Every lead, newest first, with what they sent and how the answer |
| À reprendre | `POST /api/leads` | Add one lead: {"email" and/or "phone", "name", "company", "title", |
| À reprendre | `POST /api/leads/{lead_id}/answer` | Draft the first answer to a lead: {"body": ..., "subject": ...}. It |
| À reprendre | `POST /api/leads/{lead_id}/dismiss` | Set a lead aside: no answer will be drafted for it. A draft already |
| Repris en partie | `GET /api/limits` | Every limit on what goes out and every rule that lets something send |
| Repris en partie | `GET /api/live-status` | Plain-language progress: each pipeline step, what is running, how long is left. |
| À reprendre | `GET /api/numbers` | The Numbers place: four daily series over one range (and the same |
| À reprendre | `GET /api/pipeline` | People by stage and by source, the stage and source names, and how |
| Repris en partie | `GET /api/runs` | The collector run log — what ran, when, what it produced and cost. |
| Repris | `POST /api/sending/{action}` |  |
| Repris en partie | `GET /api/settings` | Get current settings — presence flags only for secrets, never raw values. |
| À reprendre | `POST /api/settings/env` | Save environment variables to .env file. |
| À reprendre | `GET /api/signals` | The signal vocabulary, grouped for review, with live cohort sizes. |
| À reprendre | `POST /api/signals/status` | Confirm or reject one signal, or a whole category at once. |
| À reprendre | `GET /api/stat/{metric}` | One stat's page: its daily series, the period before, and the records |
| À reprendre | `GET /api/stats` | Pipeline overview stats. |
| Repris en partie | `GET /api/suppressions` | Everyone Sellbird will never email, and why: opted out, bounced, |
| Repris en partie | `POST /api/suppressions` | Never email this address, or anyone at this domain: {"value": "..."}. |
| Repris en partie | `POST /api/suppressions/{suppression_id}/remove` | Let Sellbird email them again. Yours alone: the agent can never call this. |
| À reprendre | `GET /api/trend` | Daily counts for the last `days` days in the viewer's time zone |
| Reporté | `GET /api/mentions` | What is watched, what was found, where Sellbird looks and whether each |
| Reporté | `POST /api/mentions/check` |  |
| Reporté | `POST /api/mentions/watches` | Watch a term: {"term": ..., "kind": "brand"/"competitor"/"topic"}. |
| Reporté | `POST /api/mentions/watches/{watch_id}` | Turn one watched term on or off, or remove it: {"active": true/false} |
| Reporté | `POST /api/mentions/{mention_id}` | Sort a mention, note it, or draft its reply: any of {"kind", "note", |
| Reporté | `POST /api/mentions/{mention_id}/lead` | Add the person behind a mention to People, with the source Mention. |
| Reporté | `POST /api/mentions/{mention_id}/status` | Say what you did: {"status": "replied"/"skipped"/"noted"/"new"}. |
| Reporté | `GET /api/social` | The playbooks and which are on, posts waiting for you, approved posts |
| Reporté | `GET /api/social/playbooks/{key}` | One playbook in full, for whoever is about to write from it. |
| Reporté | `POST /api/social/playbooks/{key}` | Turn a playbook on or off: {"active": true/false}. |
| Reporté | `POST /api/social/posts` |  |
| Reporté | `POST /api/social/posts/{post_id}/{action}` | approve (optionally {"body": your edit}), edit ({"body": ...}), skip, |
| Abandonné | `GET /` |  |
| Abandonné | `GET /static/{path:path}` | Serve the dashboard's own assets from disk. |
| Abandonné | `GET /api/agent` | Whether your coding agent may reach Sellbird, what it is allowed to |
| Abandonné | `POST /api/agent/access` | Cut the agent off, or let it back in: {"access": "off"} or {"access": "on"}. |
| Abandonné | `GET /api/agent/report` | What the agent did and where things stand, for the answer line, the |
| Abandonné | `GET /api/agents/connect` | The agents found on this machine and whether Sellbird is in each. |
| Abandonné | `POST /api/agents/connect` |  |
| Abandonné | `POST /api/cohort` | How many companies carry ALL these signals and none of those. |
| Abandonné | `GET /api/cohort.csv` | The whole cohort as a CSV download — every match, not just one page. |
| Abandonné | `POST /api/discover/estimate` | Projected spend and the exact query list, before anything is called. |
| Abandonné | `GET /api/discover/providers` | What each source does, what it costs, and whether it's ready to use. |
| Abandonné | `POST /api/discover/run` | Kick off a run in the background and hand back immediately. |
| Abandonné | `POST /api/discover/stop` | Kill switch. Read between batches, so an in-flight run stops cleanly. |
| Abandonné | `GET /api/events` | The event types, the endpoints that hear them (never a secret), and |
| Abandonné | `POST /api/events/test` | Send one signed test.ping to every endpoint, now, and say how each |
| Abandonné | `POST /api/feedback` | Add a comment/feedback on any entity. |
| Abandonné | `GET /api/feedback/{entity_type}/{entity_id}` | Get feedback for an entity. |
| Abandonné | `POST /api/finding-choice` | You chose the free way to find businesses and people: Today stops suggesting it. |
| Abandonné | `GET /api/instance` |  |
| Abandonné | `POST /api/navigate` | Show `page` in every open dashboard tab. Answers whether one switched. |
| Abandonné | `POST /api/navigate/ack` | A tab says it switched to page `seq`. |
| Abandonné | `GET /api/navigate/next` | For a dashboard tab: wait for the next page to go to. `after` is the |
| Abandonné | `POST /api/navigate/pass` | A pass for a card: it can only switch the page of open dashboard tabs. |
| Abandonné | `GET /api/offer` |  |
| Abandonné | `POST /api/offer` | Save the offer to product.offer.entry. The Writer reads it on its next run. |
| Abandonné | `POST /api/offer/preview` | One real first email written with this offer. Nothing is saved or sent. |
| Abandonné | `POST /api/offer/propose` | Your agent's proposed offer, waiting for you to use or dismiss it on |
| Abandonné | `DELETE /api/offer/propose` |  |
| Abandonné | `POST /api/offer/suggest` | A few offers that fit your product. One model call; nothing is saved. |
| Abandonné | `GET /api/offers/accepted` | People who said yes to your offer, newest first, with what the handoff |
| Abandonné | `POST /api/pane/code` | A sign-in code for the agent's browser pane: one use, two minutes. |
| Abandonné | `GET /api/pane/sessions` | Browser panes signed in with a link your agent made. |
| Abandonné | `POST /api/pane/sign-out` | Sign every agent browser pane out. Their open links stop working too. |
| Abandonné | `POST /api/profile/run` | Read the websites of everything discovered but not yet looked at. |
| Abandonné | `GET /api/sellbird/logs` | Get recent log lines. |
| Abandonné | `POST /api/sellbird/start` | Start Sellbird's heartbeat loop as a subprocess. |
| Abandonné | `GET /api/sellbird/status` | Check if Sellbird is currently running. |
| Abandonné | `POST /api/sellbird/stop` | Stop the Sellbird subprocess. |
| Abandonné | `GET /api/setup-status` | Check what's configured and what still needs setup. |
| Abandonné | `GET /api/suite` | Everything Sellbird does, each part with its state (on, needs setting |
| Abandonné | `POST /api/trulyinbox/connect` | Check a TrulyInbox key against the sending mailbox, then save it to .env. |
| Abandonné | `POST /api/trulyinbox/other` | The user warms their mailbox with another service: stop recommending one. |
