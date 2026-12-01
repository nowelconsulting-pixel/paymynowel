# C — Inventaire de fusion Sellbird × GRAFFAGNINO (décisions arrêtées)

Établi le 30 novembre 2026 à partir de l'archive Sellbird 0.5.0 (91 modules Python, environ 46 000 lignes, 135 fichiers de tests) et des documents `docs/CRM-MODELE/00` à `09`. **Ces décisions sont prises.** Claude Code les vérifie contre le code (fichiers, points d'entrée, dépendances) et signale les écarts ; il ne les rediscute pas sans preuve.

Légende : **Conserver** (repris tel quel) · **Transformer** (repris et adapté) · **Remplacer** (une fonction du socle ou de NOWEL RH prend sa place) · **Reporter** (hors périmètre initial, laissé dans le dépôt, désactivé) · **Retirer** (supprimé, avec commit justifié).

Bilan initial : 44 fonctions — 14 Conserver, 17 Transformer, 3 Remplacer, 2 Reporter, 8 Retirer.

**Bilan après l'audit de la phase 0 (30/11/2026)** : 46 fonctions — 14 Conserver, 17 Transformer, 3 Remplacer, 3 Reporter, 9 Retirer (fonction 38 passée de Transformer à Reporter ; ajout de la fonction 45, couche de données, Transformer, et de la fonction 46, services recommandés, Retirer). Les lignes modifiées portent la mention *(audit phase 0)* ; le détail est au § 9.

## 1. Sellbird — Moteur et intelligence

| # | Fonction | Fichiers (lignes) | Ce qu'elle fait | Décision | Cible NOWEL RH |
|---|---|---|---|---|---|
| 1 | Boucle du moteur | `main.py` (626), `pidfile.py`, `workspace_home.py`, `home.py`, `paths.py` | Cycle de 15 min : budget, priorité calculée (réponses > envois > rédaction > prospection), action, journal | Transformer | Moteur serveur unique ; verrou Postgres au lieu du PID ; file de tâches avec bail du socle pour les traitements longs |
| 2 | Appel au modèle | `brain.py` (789), `claude_runtime.py` (273), `untrusted.py` | Claude sans outils, dossier isolé ; texte externe encadré comme donnée | Transformer | Ajout d'un mode clé d'API pour le serveur ; isolation conservée |
| 3 | Modèle Codex | `codex.py` (1 561) | Alternative sur abonnement ChatGPT | Retirer | Un seul fournisseur : Claude |
| 4 | Budget et quotas | `integrations/quota.py`, `usage.py` | Mesure et plafonne la consommation | Conserver | Coût par rendez-vous dans le cockpit |
| 5 | Apprentissage d'un produit | `trainer.py` (1 059) | Lit un site, déduit offre, cible, arguments | Transformer | Amorce le playbook IDCC 1486 depuis le site NOWEL RH |
| 6 | Analyse des performances | `agents/analyst.py` (187) | Taux de réponse par segment | Transformer | Revue hebdomadaire d'apprentissage, propositions validées |
| 7 | Extensions | `extensions.py`, `send_hooks.py` | Pages, étapes, commandes, règles d'envoi | Conserver | Règles d'envoi métier |

## 2. Sellbird — Prospection et connaissance

| # | Fonction | Fichiers (lignes) | Ce qu'elle fait | Décision | Cible NOWEL RH |
|---|---|---|---|---|---|
| 8 | Recherche d'entreprises | `collectors/discover.py` (2 014), `pipeline.py`, `register.py`, **`agents/scout.py` (2 236)** *(audit phase 0)* | Adaptateurs de sources, dédoublonnage, filtrage des annuaires | Transformer | Source SIRENE + IDCC ; l'adaptateur moteur de recherche trouve le site d'un SIREN ; dédoublonnage par SIREN ; OpenStreetMap et Google Maps retirés. *(audit phase 0)* Sources retirées : `osm`, `dataforseo_maps`, `scavio_maps`, `dataforseo_listings` ; seule source active : `serper` (site d'un SIREN) ; `dataforseo_serp`, `tinyfish`, `scavio_search` gardés désactivés. `scout.py` : stratégie LinkedIn et lecture directe des pages de résultats DuckDuckGo / Bing / Google retirées ; résolution d'adresses, lecture des équipes, notation des contacts gardées |
| 9 | Lecture des sites | `collectors/profile.py` (1 387), `integrations/tech_detect.py`, `site_facts.py`, `public_http.py` | Trois requêtes par site, sans modèle ; protection réseau local | Conserver | Faits sourcés |
| 10 | Offres d'emploi | `collectors/ats.py` (338) | Flux des logiciels de recrutement | Transformer | + API Offres d'emploi France Travail ; « gestionnaire de paie », « assistant RH » |
| 11 | Catalogue de signaux | `signals.py` (424), table `observations` | 29 signaux confirmés par l'utilisateur, observés avec preuve | Transformer | Registre des faits et signaux ; 18 signaux marketing retirés, 11 gardés, signaux paie ajoutés |
| 12 | Startups | `startups.py`, playbook associé | Levées de fonds, accélérateurs | Retirer | Hors cible |
| 13 | Personnes | `collectors/people.py` (1 036), `agents/scout.py` *(audit phase 0)* | Dirigeants repérés sur le site, français compris ; 2 par entreprise | Transformer | Titres français de la paie, dirigeants SIRENE, plus de 2 personnes, carte relationnelle. *(audit phase 0)* La limite de 2 personnes est `MAX_CONTACTS_PER_COMPANY` dans `agents/scout.py`, pas dans `people.py` |
| 14 | Adresses e-mail | `integrations/email_finder.py` (847), table `email_patterns` | Format d'adresse appris, vérification, statut | Conserver | Remplace un fournisseur externe. *(audit phase 0)* La vérification passe par un service externe : Reoon (offre gratuite) retenu, intégré en phase 5 |
| 15 | Score d'adéquation | `fit.py` (119) | Note 0-100 avec raisons | Remplacer | Grille de qualification et priorité par signaux (le principe « chaque note a ses raisons » est gardé) |
| 16 | Import et export | `importer.py`, `export.py` | Import CSV, export des listes | Conserver | Avec l'export Excel du socle |

Signaux Sellbird **retirés** (18) : `SERP_RANK`, `IN_LOCAL_PACK`, `MAPS_RANK`, `FOUND_IN_SERP`, `NO_WEBSITE`, `UNCLAIMED_LISTING`, `REVIEW_RATING`, `REVIEW_COUNT`, `INCUMBENT_AGENCY`, `RUNNING_GOOGLE_ADS`, `RUNNING_META_ADS`, `NO_SCHEMA_MARKUP`, `NO_ONLINE_BOOKING`, `BLOG_STALE`, `BLOCKS_AI_CRAWLERS`, `YC_BACKED`, `ACCELERATOR`, `FUNDING_ROUND`.
Signaux **gardés** (11) : `TECH_STACK`, `SITE_PAGE_COUNT`, `HIRING_ROLE`, `OPEN_ROLES`, `CONTACT_FOUND`, `DECISION_MAKER_TITLE`, `REGISTRY_VERIFIED`, `LIKELY_OWNER`, `EMAIL_PATTERN`, `EMAIL_STATUS`, `CONTACT_FORM_URL`.

## 3. Sellbird — Rédaction, validation, envoi

| # | Fonction | Fichiers (lignes) | Ce qu'elle fait | Décision | Cible NOWEL RH |
|---|---|---|---|---|---|
| 17 | Rédaction | `agents/writer.py` (941), `email_style.py`, `humanize.py`, `prompts/writer.md`, `skills/` (18 guides) | Séquences personnalisées, règles de style, prise en compte des refus | Transformer | Prompts et guides en français pour la paie Syntec ; nourri par le playbook et l'angle |
| 18 | Offre et rendez-vous | `offer.py`, `booking.py` | Ce que le premier message propose | Transformer | Offre fixe : diagnostic paie de 30 minutes |
| 19 | Contrôle avant envoi | `gate.py` (529) | Balises non remplies, liens étrangers, adresses non délivrables, longueur, sans modèle | Conserver | + mention d'information, opposition, convention confirmée, accord humain enregistré |
| 20 | File de validation | table `outbox`, routes `/api/outbox` | Approuver, rejeter, modifier | Conserver | Moteur de l'écran Validation. *(audit phase 0)* « Tout approuver » (route `approve-all`, option `--approve-all`) retiré : chaque message est approuvé individuellement |
| 21 | Pilote automatique | `sending_mode.py` (64) | Envoi sans accord | Retirer | Validation sans exception |
| 22 | Envoi | `agents/sender.py` (1 315), `inbox_cli.py` *(audit phase 0)*, `mail_provider.py`, `gmail.py` (691), `microsoft.py` (625), `smtp_mail.py`, `mailboxes.py` (682), `send_window.py` (632), `signature.py` | Gmail, Microsoft 365, SMTP, plusieurs boîtes, plages horaires | Conserver | Fuseau Europe/Paris |
| 23 | Délivrabilité | `deliverability.py` (344), `trulyinbox.py` | SPF, DKIM, DMARC, listes noires, préchauffage, rebonds | Conserver | Écran Administration |
| 24 | Instantly | `integrations/instantly.py` (302) | Envoi par service externe | Retirer | Envoi interne |
| 25 | Vérification juridique par destinataire | `integrations/precleared.py` (877) | Service tiers par destinataire | Reporter | Cibles françaises B2B, règle connue |

## 4. Sellbird — Conversations et suite commerciale

| # | Fonction | Fichiers (lignes) | Ce qu'elle fait | Décision | Cible NOWEL RH |
|---|---|---|---|---|---|
| 26 | Lecture des réponses | `agents/handler.py` (1 713), `prompts/handler.md` | Classe les réponses, rédige, gère rebonds | Transformer | Signaux immédiats → alerte ; brouillons validés ; mise à jour de la grille |
| 27 | Désinscription et opposition | table `suppressions`, `compliance.do_not_contact` | Désinscription immédiate (français compris), liste « ne jamais contacter » | Conserver | Table `oppositions`. *(audit phase 0)* `compliance.do_not_contact` n'est pas un module : c'est un champ de `ComplianceConfig` (`config.py`), testé par `gate.do_not_contact_match()` ; la liste quitte le fichier de configuration pour la table `oppositions` |
| 28 | Étapes du contact | `deals.py` (70), table `stage_events` | 6 étapes | Remplacer | Maturité × relation, puis pipeline du socle après transmission. *(audit phase 0)* `stage_events` abandonnée : l'historique des étapes va dans `evenements` |
| 29 | Rendez-vous | table `meetings`, `integrations/calendar.py` (vide ; *audit phase 0* : code mort, importé par aucun module) | Rendez-vous enregistrés | Transformer | Dossier de transmission ; agenda plus tard |
| 30 | Passage à la livraison | `handoff.py` (134) | Transmet le client gagné | Transformer | Vers la production de paie NOWEL RH |
| 31 | Demandes entrantes | `leads.py`, `form_mail.py` | Formulaires reçus par e-mail | Conserver | Formulaires du site NOWEL RH = signaux immédiats. *(audit phase 0)* `leads.py` dépend de `consent.py` (Retirer) et de `deals.py` (Remplacer) : à découpler |
| 32 | Événements sortants | `events.py` (248) | Webhooks vers d'autres outils | Conserver | Fusionné avec le journal ; webhooks gardés |
| 33 | Retours utilisateur | table `feedback` | Commentaires | Conserver | Motifs de rejet, source d'apprentissage |

## 5. Sellbird — Canaux annexes et interface

| # | Fonction | Fichiers (lignes) | Ce qu'elle fait | Décision | Cible NOWEL RH |
|---|---|---|---|---|---|
| 34 | LinkedIn automatisé | `integrations/linkedin.py` (433) | Automatisation du navigateur | Retirer | File LinkedIn manuelle |
| 35 | SMS et consentements | `texting.py`, `consent.py`, `integrations/twilio.py`, tables `texts`, `consents`, `phone_blocks` | SMS après consentement | Retirer | Hors périmètre |
| 36 | Mentions et réseaux sociaux | `mentions.py` (448), `social.py` (234) | Mentions de marque, brouillons de publications | Reporter | Brouillons pour la page LinkedIn NOWEL RH, publiés à la main |
| 37 | Tableau de bord | `dashboard.py` (4 780), `dashboard_auth.py` (599), `inbox_routes.py`, `agent_policy.py`, `dashboard_instance.py` *(audit phase 0)*, `web/` (9 536) | Interface locale, environ 120 routes, jeton | Remplacer | Cockpit NOWEL RH sur Supabase + petite API d'actions ; retrait après liste de parité |
| 38 | Assistant Claude (MCP) | `mcp_server.py` (606), `mcp_cards.py`, `mcp_install.py`, `connect.py` | Interroger le système depuis Claude | ~~Transformer~~ **Reporter** *(audit phase 0)* | Dépend du tableau de bord (HTTP) : désactivé, tests ignorés, jusqu'au cockpit ; branché sur Supabase plus tard |
| 39 | Ligne de commande et installation | `cli.py` (1 631), `setup.py` (997) | Commandes, assistant | Transformer | Commandes d'administration serveur ; configuration dans l'écran Administration |
| 40 | Application de bureau | `desktop/`, `desktop_cli.py` | Icône, démarrage auto | Retirer | Moteur sur serveur |
| 41 | Secrets | `secrets.py` (139), `logsafety.py` | Trousseau, journaux sans identifiants | Transformer | Secrets serveur / Vault ; masquage conservé |
| 42 | Héritage Harvey | `legacy.py` (118) | Migration de l'ancien nom | Retirer | Sans objet |
| 43 | Configuration | `config.py` (1 313), `sellbird.yaml` | Fichier de configuration | Transformer | Réglages métier dans `parametres`, secrets en environnement |
| 44 | Tests | `tests/` (135 fichiers) | Couverture | Conserver | Adaptés à Postgres ; + tests de parcours |
| 45 | Couche de données *(audit phase 0)* | `state.py` (3 660), `storage.py` (122), `models/` (227), `textio.py` (48) | 23 migrations SQLite, 176 méthodes asynchrones, routage vers un backend de stockage, modèles Pydantic, lecture et écriture de texte | Transformer | Backend `pg:` et requêtes réécrites (phase 3) ; signatures de `StateManager` inchangées ; `models/` et `textio.py` gardés tels quels |
| 46 | Services recommandés *(audit phase 0)* | `recommended.py` (128) | Liens vers des services payants (dont liens d'affiliation) | Retirer | Sans objet en usage interne |

## 6. Socle GRAFFAGNINO

| Fonction | Où | Décision |
|---|---|---|
| Comptes, rôles, RLS, triggers de garde | `schema.sql`, migration 006, `auth.js`, `permissions.js` | Conserver |
| Dossiers et contacts multiples | `prospects`, `contacts`, `pipeline-ui.js` | Transformer → `comptes`, `personnes` |
| Pipeline à conditions, abandon motivé, pause | `config.js`, `pipeline.js`, `prospects.js` | Transformer : après transmission |
| Échanges et journal inaltérable | `exchanges`, `evenements` + triggers | Conserver (reçoit aussi les événements du moteur) |
| Relances, « À faire » | `relances-view.js` | Transformer → file Maintenant |
| Cockpit, briefing, élan | `dashboard-view.js`, `briefing.js`, `elan.js` | Transformer → cockpit à quatre zones |
| Fiche latérale | `record-panel.js` | Transformer → fiche compte en un écran |
| Mode appel | `appel.js` | Conserver |
| Documents | `documents`, bucket | Conserver |
| Export Excel | `export-xlsx.js` | Conserver |
| File de traitements avec bail | `etudes`, `worker/etudes.mjs`, GitHub Actions | Transformer : table gardée, worker remplacé par le moteur Python |
| Décision humaine, certitude | `etude_lieux.decision`, `lieu_acteurs.certitude` | Conserver |
| Visite terrain, carte, zones, moteur géographique, foncier, concurrents, réseau, `data/`, `tools/make_*` | divers | **Retirer** (aucune fonction géographique) |

## 7. Maquette NOWEL RH

| Élément | Décision |
|---|---|
| Design system (couleurs du site NOWEL RH) | Conserver |
| Validation en trois colonnes au clavier | Conserver, branchée sur `outbox` |
| Fiche entreprise à six onglets | Transformer : synthèse en un écran, détails à la demande |
| Stratégie par IDCC configurable | Transformer : playbook versionné |
| Supervision des agents | Transformer : journal réel |
| Cockpit à huit indicateurs, Kanban | Remplacer : quatre zones, maturité × relation |

## 8. Fonctions présentes des deux côtés

| Fonction | Sellbird | Socle ou maquette | Retenu |
|---|---|---|---|
| Base | SQLite | Supabase Postgres + RLS | Postgres |
| Authentification | Jeton | Comptes Supabase, rôles | Socle |
| Entreprises | `companies` | `prospects` | `comptes` (fusion) |
| Personnes | `prospects` | `contacts` | `personnes` (fusion) |
| Faits | `observations` | `lieux.infos`, `lieu_acteurs.certitude` | `observations` + certitude |
| Conversations | `conversations.thread_json` | `exchanges` | `messages` normalisés + `exchanges` (appels, RDV, notes) |
| Validation | `outbox` | écran maquette | moteur Sellbird + écran maquette |
| Étapes | `stage_events` | pipeline 9 étapes | maturité × relation, puis pipeline socle |
| Journal | `actions`, `events`, `runs` | `evenements` | journal du socle + événements sortants |
| Arrière-plan | boucle locale | `etudes` + worker | boucle sur serveur + `taches` |
| Cockpit | « Today » | cockpit, briefing | cockpit NOWEL RH |
| Export | CSV | Excel | les deux |

## 9. Compléments de l'audit de la phase 0 (30/11/2026)

Source : `docs/phases/phase-0-audit.md` (§ 3) et réponses de Florian du 30/11/2026 (`A-decisions-arbitrages.md`).

- **Fichiers ajoutés à l'inventaire** : `agents/scout.py` (fonctions 8 et 13), `state.py`, `storage.py`, `models/`, `textio.py` (fonction 45), `inbox_cli.py` (fonction 22), `dashboard_instance.py` (fonction 37), `recommended.py` (fonction 46).
- **Dépendances cachées** à défaire avant chaque retrait (audit § 3.3) : `codex` ← `brain` ; `startups` ← `writer`, `handler`, `profile`, `state` ; `instantly` ← `sender`, `handler` ; `consent` ← `leads` ; `deals` ← `state`, `leads` ; `linkedin` ← `scout` ; `legacy` ← `sellbird/__init__.py` ; `recommended` ← `discover`, `trulyinbox`, `cli`, `dashboard`.
- **Précisions** : `do_not_contact` (fonction 27), `leads.py` (fonction 31), `calendar.py` code mort (fonction 29), `stage_events` abandonnée (fonction 28), limite de 2 personnes dans `scout.py` (fonction 13), « tout approuver » retiré (fonction 20), sources de découverte (fonction 8), MCP en Reporter (fonction 38).
