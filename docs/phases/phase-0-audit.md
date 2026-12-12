# Phase 0 — Audit (aucune modification de code)

Date : 30/11/2026 · Branche : `claude/quirky-johnson-muik54` · Référence : `PROMPT_MAITRE.md` § 5.

## En bref

- **Base de non-régression Sellbird : 4 011 tests réussis, 40 ignorés, 0 échec, en 4 min 01 s** (Python 3.13, Linux). La suite est saine : c'est l'étalon pour toutes les phases suivantes.
- **Inventaire `C-inventaire-fusion.md` : les 44 fonctions sont confirmées** (fichiers présents, nombres de lignes exacts, 29 signaux = 18 retirés + 11 gardés). **Mais 22 fichiers n'y figurent pas**, dont trois majeurs : `agents/scout.py` (2 236 lignes, l'agent de prospection), `state.py` (3 660) et `storage.py`. Et plusieurs modules à **Retirer** sont importés par des modules à **Conserver** (dépendances cachées, § 3.3).
- **Inventaire SQL : 354 requêtes et 49 fragments**, dans 9 fichiers. 253 utilisent `?`, 29 des fonctions de date SQLite, 18 `rowid`. **`dashboard.py` contient 114 requêtes SQL brutes** qui passent par une fonction supposant un fichier SQLite : il ne fonctionnera pas sur Postgres sans réécriture (ce qui conforte son remplacement prévu en phase 8).
- **État hors base** : 17 éléments recensés (jetons OAuth, jetons du tableau de bord, fichier PID, `analytics.json`, `.env` et `sellbird.yaml` **réécrits par l'application**, guides `skills/` réécrits par `trainer.py`, cookies LinkedIn…), avec une décision proposée pour chacun (§ 5).
- **Socle GRAFFAGNINO** : 16 tables, 34 déclarations de policies, 10 triggers, 59 fichiers JS dont `node --check` passe sur 100 %. Séparation générique / géographique faite (§ 6).
- **14 questions pour Florian** (§ 8). Trois sont bloquantes pour la phase 1 : Q1 (sort de `scout.py`), Q2 (le module MCP dépend du tableau de bord) et Q3 (pilote automatique).

---

## 1. Ce qui a été fait

1. Récupération de la maquette (`nowel-rh-maquette.zip`, ajoutée sur `main`) et mise en place de l'arborescence attendue par le prompt, sans toucher au contenu (commit `88b28eb`) :

   | Emplacement | Contenu | Remarque |
   |---|---|---|
   | `vendor/sellbird-0.5.0/` | `sellbird-main.zip` | Version confirmée : `pyproject.toml` → `version = "0.5.0"`, `LICENSE` et `NOTICE` présents |
   | `reference/graffagnino/` | `graffagnino-main.zip` | **Sans `data/`** (25 Mo, 125 fichiers géographiques : exclus par le guide du kit « sans données ») ; pas de `.git`, pas de `.env` |
   | `reference/maquette/` | `nowel-rh-maquette.zip` | 29 fichiers |
   | `docs/nowel-rh/` | documents A à F du kit | |
   | `docs/CRM-MODELE/` | documents 00 à 09 du socle | |
   | racine | `PROMPT_MAITRE.md`, `00-LISEZMOI.md` | |

2. Recherche de secrets avant copie : aucun. Seules la clé **publishable** (publique par nature) et l'URL du projet Supabase de GRAFFAGNINO figurent dans `reference/graffagnino/js/config.js` et `graffagnino-prospection.html`. **Elles ne doivent jamais être reprises** (voir Q12).
3. Exécution de la suite de tests Sellbird dans une **copie** du dossier, hors du dépôt (pour que les fichiers créés par les tests n'y entrent pas), dans un environnement virtuel jetable.
4. Analyse du code par deux scripts rejouables, versionnés dans `docs/phases/outils/` :
   - `imports.py` : graphe des imports internes, pour trouver les dépendances cachées ;
   - `sqlscan.py` : inventaire SQL par analyse syntaxique (résultat dans l'annexe A).
5. `node --check` sur tous les fichiers JavaScript du socle et de la maquette.

**Aucun fichier de code n'a été modifié.** Seuls ont été ajoutés : les sources décompressées (sans modification), ce rapport, son annexe et les deux scripts d'analyse.

### Fichiers lus

- **Kit** : `PROMPT_MAITRE.md`, `00-LISEZMOI.md`, `docs/nowel-rh/A`, `C`, `D`, `E`, `F` (lus en entier) ; `B` (non nécessaire à l'audit, sera lu en phase 5).
- **Socle** : `docs/CRM-MODELE/04-GUIDE-DUPLICATION.md` (en partie) ; `supabase/*.sql` (structure : tables, fonctions, triggers, policies, colonnes géographiques).
- **Maquette** : `reference/maquette/README.md`, jetons de `css/app.css`.
- **Sellbird**, lus en partie :
  - `storage.py` (en entier) ;
  - en tête et structure : `state.py` (migrations, `_connect`), `main.py`, `brain.py`, `claude_runtime.py`, `sending_mode.py`, `signals.py`, `agents/scout.py`, `paths.py`, `workspace_home.py`, `integrations/calendar.py`, `dashboard.py` (`query_db`, routes `/api/outbox`), `mcp_server.py`, `__init__.py` ;
  - endroits précis repérés par recherche : `collectors/discover.py` (fournisseurs), `collectors/people.py`, `register.py`, `email_finder.py`, `trainer.py`, `offer.py`, `config.py`, `setup.py`.
- **Le reste de Sellbird** a été analysé par les deux scripts (imports, SQL) et par recherche ciblée, **sans lecture intégrale**. Ce n'est pas nécessaire pour l'audit, mais à signaler : la lecture complète de chaque module se fera au début de la phase qui le touche (méthode § 4.1).

---

## 2. Arborescence des sources et base de non-régression

### 2.1 Sellbird 0.5.0 (`vendor/sellbird-0.5.0/`)

| Élément | Contenu |
|---|---|
| `sellbird/` | **97 modules Python** (45 945 lignes) : 64 à la racine, `agents/` (6), `collectors/` (5), `integrations/` (14), `models/` (5), `desktop/` (3). L'inventaire dit « 91 modules » : l'écart vient surtout des `__init__.py` et de `models/` (§ 3.2) |
| `harvey/` | 3 modules : ancien nom, commande `harvey` conservée |
| `sellbird/web/` | Interface : `index.html`, `app.js`, `app.css`, `auth.js`, `card.html`, polices, logos (9 536 lignes hors polices) |
| `prompts/` | `system.md`, `scout.md`, `writer.md`, `handler.md` |
| `skills/` | 17 guides + `README.md` (l'inventaire dit « 18 guides » : 18 fichiers, README compris) |
| `tests/` | 135 fichiers (dont `conftest.py` et `fake_codex.py`) |
| autres | `Dockerfile`, `docker-compose.yml`, `sellbird.yaml`, `.env.example`, `scripts/`, `docs/`, `LICENSE` (AGPL-3.0-only), `NOTICE`, `CLA.md`, `CHANGELOG.md`, `CLAUDE.md` (guide d'installation destiné aux utilisateurs de Sellbird : sans objet pour NOWEL RH) |

### 2.2 Base de non-régression

Commande : `python -m pytest -q tests`, avec les dépendances de `requirements.txt` plus `pytest 8.4.2` et `pytest-asyncio 0.26.0`.

| Mesure | Valeur |
|---|---|
| Tests réussis | **4 011** |
| Tests ignorés | **40** |
| Échecs | **0** |
| Durée | **4 min 01 s** (241,5 s) |
| Avertissements | 46 (dépréciations Python 3.13, dont `datetime.utcnow()`) |

Motifs des tests ignorés, tous liés à l'environnement et non à un défaut :

| Tests | Motif |
|---|---|
| `test_codex_cli_surface.py` (21) | Exige `SELLBIRD_CODEX_CLI_TESTS=1` et le CLI Codex (module à retirer) |
| `test_card_host.py` (13) | Chromium de Playwright non installé pour Python ici |
| `test_claude_cli_isolation.py` (3) | Exige `SELLBIRD_CLAUDE_CLI_TESTS=1` et le CLI Claude installé |
| `test_packaging.py` (1), `test_pidfile.py` (1), `test_login_item.py` (1) | Empaquetage ; vrais appels Windows |

Une seconde exécution complète a donné exactement le même résultat (4 011 / 40 / 0, 240,7 s) : la base est reproductible.

**Point d'attention pour le portage** :
- 37 fichiers de test ouvrent SQLite directement (`sqlite3` ou `aiosqlite`). Ils ne tourneront pas tels quels sur Postgres : il faudra les adapter en phase 3.
- 49 fichiers de test touchent le tableau de bord. Ils disparaîtront ou seront remplacés en phase 8 (liste de parité).

### 2.3 Socle GRAFFAGNINO (`reference/graffagnino/`)

`index.html`, `graffagnino-prospection.html` (version en un seul fichier), `css/app.css`, `js/config.js`, `js/app.js`, `js/data/` (3), `js/services/` (12), `js/ui/` (23), `js/vendor/` (supabase-js 2.118.0, Leaflet 1.9.4), `supabase/` (9 fichiers SQL), `worker/etudes.mjs`, `netlify/functions/etudes-demarrer.mjs`, `.github/workflows/` (`etudes.yml`, `verrou-carte.yml`), `carte/`, `tools/` (`bundle.py` + 8 `make_*.py`), `img/`, `CLAUDE.md`, `README.md`, `netlify.toml`. Détail au § 6.

### 2.4 Maquette (`reference/maquette/`)

`index.html` (version sources), `nowel-rh-maquette.html` (fichier unique), `css/app.css` (design system), `js/config.js`, `js/app.js`, `js/data/` (données fictives et `GA.repo` de démonstration), `js/services/` (`prospects.js`, `agents.js`), `js/ui/` (11 écrans), `tools/bundle.py`, `README.md`. Même pile que le socle (`GA.*`, IIFE, `GA.ui.esc`, jetons `:root`).

Jetons de couleur relevés :
- `--navy:#0e2f6b` (bleu nuit) ;
- `--orange:#f7801e` (action) ;
- `--green:#2eb886` (réussite).

### 2.5 JavaScript

`node --check` (Node 22) sur les **59** fichiers `.js` / `.mjs` du socle et de la maquette, bibliothèques exclues : **59 OK, 0 échec**.

---

## 3. Vérification de l'inventaire (`C-inventaire-fusion.md`)

### 3.1 Résultat global

- **Nombres de lignes** : les 39 fichiers dont l'inventaire donne la taille ont exactement la taille annoncée.
- **Signaux** : `signals.py` définit bien 29 codes. Les 18 « retirés » et les 11 « gardés » existent tous, sans code inconnu ni oublié.
- **Bilan 14 / 17 / 3 / 2 / 8** : cohérent avec les 44 lignes.

### 3.2 Fichiers absents de l'inventaire

| Fichier | Lignes | Rôle constaté | Proposition (à valider) |
|---|---|---|---|
| **`agents/scout.py`** | **2 236** | **Agent de prospection** lancé par la boucle (`main.py:309`). Il contient : la recherche web (Serper → TinyFish → DuckDuckGo → Bing → Google, ces trois derniers en lisant les pages de résultats) ; la prospection via Hunter, LinkedIn, offres d'emploi et annuaires ; la résolution d'adresses ; la notation des contacts ; **la limite `MAX_CONTACTS_PER_COMPANY = 2` (ligne 84)** | **Q1** : à rattacher à la fonction 8 et à la fonction 13 (Transformer) |
| **`state.py`** | **3 660** | Toute la couche de données : 23 migrations, 176 méthodes asynchrones (chiffre du prompt confirmé), 253 requêtes et fragments | Cœur de la phase 3 (§ 6.2 du prompt) |
| **`storage.py`** | 122 | Routage `<préfixe>:<nom>` vers un backend, `IntegrityError` | Base du backend `pg:` (phase 3) |
| `models/` (`company`, `prospect`, `campaign`, `conversation`, `__init__`) | 227 | Modèles Pydantic `Company`, `Prospect`… | Conserver (attributs anglais, § 6.2.4) |
| `recommended.py` | 128 | Liens recommandés vers des services payants (dont liens d'affiliation) | Rattacher à la fonction 39 ; proposer **Retirer** (sans objet en interne) |
| `inbox_cli.py` | 282 | Commandes de gestion des boîtes d'envoi | Rattacher à la fonction 22 (Conserver) |
| `dashboard_instance.py` | 62 | Fichier `dashboard.json` (port, PID du tableau de bord), lu par `mcp_server.py` et le menu de bureau | Suit les fonctions 37 et 38 |
| `textio.py` | 48 | Lecture et écriture de texte UTF-8 (utilisé par 10 modules) | Conserver (utilitaire) |
| `desktop/tray.py`, `desktop/login_item.py` | 982 | Détail de « `desktop/` » (fonction 40) | Couvert |
| `__init__.py` et `__main__.py` (×8), `harvey/*` | — | Paquets | `harvey/` suit la fonction 42 (Retirer) |

### 3.3 Dépendances cachées

Chaque module à **Retirer**, **Remplacer** ou **Reporter** est importé par d'autres modules. Ces imports devront être retirés proprement, ce qui touche des modules à Conserver ou Transformer. Dans la liste, « (diff.) » signale un import fait à l'intérieur d'une fonction plutôt qu'en tête de fichier.

| # | Module (décision) | Importé par | Conséquence |
|---|---|---|---|
| 3 | `codex.py` (Retirer) | `brain`, `cli` (diff.), `dashboard` (diff.), `setup` (diff.) | Le cerveau doit perdre sa branche Codex. Colonne `usage_log.codex_calls`. 13 fichiers de test |
| 12 | `startups.py` (Retirer) | `agents.writer`, `agents.handler`, `collectors.profile`, **`state`** | Touche 4 modules à Transformer ou Conserver, dont `state.py`. Aussi des préréglages `yc`, `accelerator` et `funding` dans `discover.py` |
| 15 | `fit.py` (Remplacer) | `register` | `register.py` (fonction 8) calcule la note d'adéquation |
| 21 | `sending_mode.py` (Retirer) | `agents.writer`, `agents.sender`, `agents.handler`, `main`, `cli`, `dashboard` | Le réglage `require_approval` apparaît 51 fois dans `sellbird/` (dont `config.py`, `leads.py`, `web/app.js`) et dans 23 fichiers de test. Méthode `state.requeue_autopilot_approved` |
| 24 | `integrations/instantly.py` (Retirer) | **`agents.sender`, `agents.handler`** (Conserver, Transformer) | Branches Instantly dans l'envoi et la lecture des réponses. Colonne `campaigns.instantly_campaign_id` lue par `dashboard.py` |
| 25 | `integrations/precleared.py` (Reporter) | `agents.sender`, `setup`, `cli`, `dashboard` | « Désactivé » veut dire : réglage `compliance.precleared.enabled` à faux, tests marqués ignorés (10 fichiers) |
| 28 | `deals.py` (Remplacer) | **`state`**, `leads` (Conserver), `dashboard` | `leads.py` fixe une étape via `deals.py` |
| 34 | `integrations/linkedin.py` (Retirer) | **`agents.scout`** (`_prospect_via_linkedin`) | Dépend de Q1. Cookies `linkedin_cookies.json` |
| 35 | `consent.py` (Retirer) | **`leads`** (Conserver), `texting`, `dashboard` | `leads.py` utilise `consent.py` : à découpler avant retrait |
| 36 | `mentions.py`, `social.py` (Reporter) | `main` (boucle), `cli`, `dashboard` | La boucle appelle `mentions.tick()` : désactivation par réglage |
| 37 | `dashboard.py` (Remplacer) | `cli`, `inbox_routes`. Et **`mcp_server.py` (fonction 38, Transformer) parle au tableau de bord en HTTP** (`dashboard_instance`, jeton `agent-token`) | **Q2** : le module MCP n'a pas de sens sans le tableau de bord tant qu'il n'est pas « branché sur Supabase » |
| 40 | `desktop/`, `desktop_cli.py` (Retirer) | `cli` uniquement | Sans difficulté |
| 42 | `legacy.py` (Retirer) | **`sellbird/__init__.py`** (au chargement du paquet), `cli`, `dashboard` | Le paquet appelle `adopt_legacy_env()` dès l'import : retrait simple, mais il touche l'initialisation |

### 3.4 Vérification fonction par fonction

« Conforme » = fichiers présents, tailles exactes, comportement décrit retrouvé dans le code.

| # | Fonction | Décision | Vérification | Écarts et précisions |
|---|---|---|---|---|
| 1 | Boucle du moteur | Transformer | Conforme : `main.heartbeat()`, `decide_next_action()` (règles fixes), `config.usage.heartbeat_interval_minutes = 15`, `pidfile.py` (`sellbird.pid`, `sellbird.lock`) | La boucle lance aussi `texting.tick()` et `mentions.tick()` (lignes 474 à 488) ; l'analyste tourne sans appel au modèle |
| 2 | Appel au modèle | Transformer | Conforme : `Brain.think()`, `claude_runtime.py` lance le CLI `claude` sans outils, `--safe-mode`, dossier vide, prompt sur l'entrée standard | **Aucun mode clé d'API n'existe aujourd'hui** : fournisseurs `claude` (CLI sur abonnement) et `codex` seulement. À créer (§ 6.4) |
| 3 | Modèle Codex | Retirer | Conforme | Voir § 3.3 |
| 4 | Budget et quotas | Conserver | Conforme : `integrations/quota.py`, `usage.py` (27 lignes, utilisé uniquement par `quota.py`) | Le quota lit le fichier d'identifiants du CLI Claude (`~/.claude/.credentials.json`) pour la jauge d'abonnement : **sans objet avec une clé d'API**. Le coût en euros (`runs.cost_usd`) devra être calculé autrement |
| 5 | Apprentissage d'un produit | Transformer | Conforme : `trainer.py` | **Il réécrit `sellbird.yaml` et crée `skills/product_knowledge.md` et `skills/competitive_intel.md`** (lignes 412 à 446 et 895 à 951) : à rediriger vers `playbooks` |
| 6 | Analyse des performances | Transformer | Conforme : `agents/analyst.py` | Écrit `data/analytics.json` |
| 7 | Extensions | Conserver | Conforme : `extensions.py`, `send_hooks.py` (appelé par `sender`) | — |
| 8 | Recherche d'entreprises | Transformer | Conforme : `collectors/discover.py`, classe `DiscoveryProvider`, 8 sources (`dataforseo_listings`, `dataforseo_serp`, `dataforseo_maps`, `serper`, `tinyfish`, `osm`, `scavio_maps`, `scavio_search`) ; `pipeline.py`, `register.py` | Tout le modèle est orienté commerces locaux (« service + ville », coordonnées, rang Maps). Retirer OSM et Google Maps veut dire retirer `osm`, `dataforseo_maps`, `scavio_maps`, et sans doute `dataforseo_listings` (annuaire local Google) : **Q4**. L'essentiel de la prospection réelle est dans `scout.py` (Q1) |
| 9 | Lecture des sites | Conserver | Conforme : `profile.py`, `tech_detect.py`, `site_facts.py`, `public_http.py` | — |
| 10 | Offres d'emploi | Transformer | Conforme : `ats.py` lit les flux publics Greenhouse, Lever, Ashby et Workable | Ces logiciels sont peu utilisés par les PME françaises de 10 à 49 salariés : l'apport viendra surtout de France Travail (phase 5) |
| 11 | Catalogue de signaux | Transformer | Conforme (§ 3.1) | Table `observations` avec trigger `trg_observations_signal_known` (code inconnu refusé) : à porter en Postgres |
| 12 | Startups | Retirer | Conforme ; « playbook associé » = `skills/selling_to_startups.md` | Voir § 3.3 (importé par `state.py`) |
| 13 | Personnes | Transformer | Conforme pour `people.py` | **La limite de 2 personnes n'est pas dans `people.py` mais dans `agents/scout.py:84`** (`MAX_CONTACTS_PER_COMPANY`, utilisée ligne 1673) |
| 14 | Adresses e-mail | Conserver | Conforme : `email_finder.py`, table `email_patterns` | **Il dépend de services externes de vérification** (Reoon, ZeroBounce, Hunter). Sans clé, une adresse reste « devinée » et **n'est jamais envoyée** : **Q5** |
| 15 | Score d'adéquation | Remplacer | Conforme : `fit.py`, appelé par `register.py` | — |
| 16 | Import et export | Conserver | Conforme : `importer.py`, `export.py` (1 requête SQL directe) | — |
| 17 | Rédaction | Transformer | Conforme : `agents/writer.py`, `email_style.py`, `humanize.py`, `prompts/writer.md` | 17 guides et un README (pas 18 guides) |
| 18 | Offre et rendez-vous | Transformer | Conforme : `offer.py`, `booking.py` | **`offer.py` réécrit le fichier de configuration** (`yaml.safe_dump`, lignes 159 et 256) |
| 19 | Contrôle avant envoi | Conserver | Conforme : `gate.py`, sans appel au modèle | Utilisé par 9 modules. La colonne `outbox.approved_by` existe (migration 13), **mais pas de date d'accord** : à ajouter (`valide_le`) |
| 20 | File de validation | Conserver | Conforme : table `outbox`, routes `GET /api/outbox`, `approve-all`, `{id}/approve`, `{id}/edit`, `{id}/reject` (`dashboard.py`, lignes 2769 à 3143) | **Une route `approve-all` existe** (tout approuver d'un coup) : à confirmer, voir **Q3** |
| 21 | Pilote automatique | Retirer | Conforme | Voir § 3.3 : retrait plus large que `sending_mode.py` (prévu en phase 4) |
| 22 | Envoi | Conserver | Conforme : `sender.py`, `mail_provider.py`, `gmail.py`, `microsoft.py`, `smtp_mail.py`, `mailboxes.py` (21 requêtes et 2 fragments SQL directs), `send_window.py`, `signature.py` | Fuseaux par pays avec `pytz` ; aucune valeur par défaut française n'est écrite dans la table des fuseaux (`send_window.py`) : Europe/Paris à fixer dans la configuration |
| 23 | Délivrabilité | Conserver | Conforme : `deliverability.py`, `trulyinbox.py` | TrulyInbox est un service payant (environ 22 $ par mois) : **Q6** |
| 24 | Instantly | Retirer | Conforme | Voir § 3.3 |
| 25 | Vérification juridique | Reporter | Conforme | Voir § 3.3 |
| 26 | Lecture des réponses | Transformer | Conforme : `agents/handler.py`, `prompts/handler.md` | Les formulations françaises de désinscription sont présentes (« retirez-moi », « supprimez »… : `handler.py`, lignes 21 à 29 et 263 à 266) |
| 27 | Désinscription et opposition | Conserver | Conforme pour la table `suppressions` | **`compliance.do_not_contact` n'est pas un module** : c'est le champ `do_not_contact` de `ComplianceConfig` (`config.py`), testé par `gate.do_not_contact_match()`. La liste vit **dans le fichier de configuration**, pas en base : à migrer vers `oppositions` |
| 28 | Étapes du contact | Remplacer | Conforme : `deals.py` (6 étapes), table `stage_events` | `stage_events` n'apparaît pas dans `D-modele-donnees-cible.md` (ni reprise ni abandonnée) : **Q7** |
| 29 | Rendez-vous | Transformer | Conforme : table `meetings`, `integrations/calendar.py` | `calendar.py` est un squelette **qu'aucun module n'importe** (code mort) |
| 30 | Passage à la livraison | Transformer | Conforme : `handoff.py` (appel d'un outil MCP externe), appelé par `handler` | — |
| 31 | Demandes entrantes | Conserver | Conforme : `leads.py`, `form_mail.py` | **`leads.py` importe `consent.py` (Retirer) et `deals.py` (Remplacer)** : « Conserver » ne sera pas « tel quel » |
| 32 | Événements sortants | Conserver | Conforme : `events.py`, tables `events` et `event_deliveries` | — |
| 33 | Retours utilisateur | Conserver | Conforme : table `feedback` | **`dashboard.py:1070` crée lui-même la table `feedback`** (`CREATE TABLE IF NOT EXISTS`) en plus de la migration 1 : à supprimer au portage |
| 34 | LinkedIn automatisé | Retirer | Conforme | Voir § 3.3 (`scout.py`) |
| 35 | SMS et consentements | Retirer | Conforme : `texting.py`, `consent.py`, `twilio.py`, tables `texts`, `consents`, `phone_blocks` (migration 19) | Voir § 3.3 (`leads.py`) |
| 36 | Mentions et réseaux sociaux | Reporter | Conforme | Voir § 3.3 |
| 37 | Tableau de bord | Remplacer | Conforme : **121 routes** dans `dashboard.py` et 11 dans `inbox_routes.py` (« environ 120 » confirmé) ; `dashboard_auth.py`, `agent_policy.py` (table `agent_requests`), `web/` | Les routes de gestion des boîtes d'envoi sont dans `inbox_routes.py` : à reporter dans la liste de parité |
| 38 | Assistant Claude (MCP) | Transformer | Conforme : `mcp_server.py`, `mcp_cards.py`, `mcp_install.py`, `connect.py` | Il dépend du tableau de bord (HTTP) : **Q2** |
| 39 | Ligne de commande et installation | Transformer | Conforme : `cli.py` (commandes `install`, `setup`, `run`, `train`, `dashboard`, `status`, `gmail`, `microsoft`, `outbox`, `discover`, `sending`, `usage`, `import`, `leads`, `mentions`, `social`, `recommended`, `suppressions`…), `setup.py` | `setup.py` écrit `.env` et `sellbird.yaml` |
| 40 | Application de bureau | Retirer | Conforme | — |
| 41 | Secrets | Transformer | Conforme : `secrets.py` (trousseau du système via `keyring`), `logsafety.py` | Les identifiants SMTP et d'API sont aussi écrits en clair dans `.env` par `dashboard.py` (fonction d'écriture, ligne 208) et `setup.py` (ligne 863) |
| 42 | Héritage Harvey | Retirer | Conforme | Voir § 3.3 ; inclut `harvey/` |
| 43 | Configuration | Transformer | Conforme : `config.py`, `sellbird.yaml` | **La configuration est réécrite à l'exécution** par `config.py` (autopilote), `offer.py`, `trainer.py` et `setup.py`, avec une copie `.bak` : tout cela va dans `parametres` |
| 44 | Tests | Conserver | Conforme : 135 fichiers | Voir § 2.2 |

---

## 4. Inventaire SQL de Sellbird

Détail complet, une ligne par requête : **[annexe A](phase-0-annexe-sql.md)**.

### 4.1 Où se trouve le SQL

| Fichier | Requêtes | Fragments | Exécution |
|---|---|---|---|
| `state.py` | 206 | 47 | `StateManager._connect()` → `storage.connect()` ; 23 migrations par `executescript`, version dans `PRAGMA user_version` |
| `dashboard.py` | 109 | 5 | **`query_db()` (84 appels)**, plus `_scalar()` et `_first()`. Ouvre la base directement, **teste `DB_PATH.exists()` et force `aiosqlite.Row`** : renverrait une liste vide sur un locator `pg:` |
| `mailboxes.py` | 21 | 2 | Connexion passée par `StateManager` |
| `register.py` | 4 | 1 | `storage.connect()` direct |
| `export.py` | 1 | 3 | `storage.connect()` direct |
| `inbox_routes.py` | 2 | 0 | Par `dashboard.query_db` |
| `inbox_cli.py` | 1 | 0 | — |
| `agents/sender.py` | 1 | 0 | **`storage.connect()` direct (ligne 577)** : un agent touche la base sans passer par `StateManager` |
| **Total** | **354** | **49** | |

Par opération : 233 SELECT, 48 UPDATE, 37 INSERT, 8 DELETE, 13 CREATE et 10 ALTER (dont les 23 migrations, une ligne chacune), 4 PRAGMA, 1 WITH.

`setup.py`, `cli.py` (hors sous-modules) et `agents/handler.py` **ne contiennent pas de SQL direct**, contrairement à ce que suggérait le prompt. Ils passent par `StateManager`.

### 4.2 Constructions propres à SQLite (requêtes et fragments)

| Construction | Occurrences | Correspondance Postgres |
|---|---|---|
| `?` | 253 | `$1…$n` |
| `datetime()`, `date()`, `strftime()` | 29 | `now()`, `interval`, `::date`, `to_char`, `AT TIME ZONE` |
| `rowid` | 18 | clé ou date explicite |
| comparaison `= 0 / = 1` sur des booléens | 12 | `boolean` |
| `INSERT OR IGNORE` | 10 | `ON CONFLICT DO NOTHING` |
| `ON CONFLICT` (déjà présent) | 8 | compatible, cible à vérifier |
| `substr` / `instr` | 5 | `strpos` |
| `PRAGMA` (`journal_mode=WAL`, `synchronous`, `user_version`) | 5 | supprimé ; `parametres.schema_version` |
| JSON (`json_extract`, `json_each`, `json_valid`) | 4 | `jsonb` |
| `LIKE` (insensible à la casse en SQLite, sensible en Postgres) | 4 | `ILIKE` si besoin |
| `AUTOINCREMENT` (migration 20, `agent_requests`) | 1 | `identity` (table non reprise) |
| `COLLATE NOCASE` | 1 | `citext` ou `lower()` |
| `julianday` | 1 | différence de `timestamptz` |
| `MAX(a, b)` scalaire | 1 | `GREATEST` |
| `INSERT OR REPLACE` | 1 | `ON CONFLICT … DO UPDATE` |
| `CAST` (typage souple) | 1 | types stricts |

### 4.3 Constats structurants pour la phase 3

1. **Les dates sont stockées en texte** (`TIMESTAMP DEFAULT CURRENT_TIMESTAMP`, comparaisons `datetime(x) >= datetime(?)`, chaînes ISO produites par Python). En Postgres (`timestamptz`), il faut fixer **un seul format et un seul fuseau** et vérifier chaque comparaison de chaîne.
2. **Identifiants en texte** (`id TEXT PRIMARY KEY`, valeurs générées par Python) et **valeurs vides `''` au lieu de `NULL`** pour les clés étrangères (`campaign_id TEXT DEFAULT ''`, requêtes `COALESCE(mailbox_id, '') = ?`). C'est incompatible avec des clés étrangères Postgres strictes : **Q8**.
3. **Listes JSON en colonne** : `campaigns.prospect_ids_json`, interrogée avec `json_each`.
4. **Un trigger SQLite** (`trg_observations_signal_known`) et **un réglage en clé et valeur** (`settings`) utilisé comme stockage générique : par exemple, l'opposition par adresse est testée avec `s.key = ? || lower(trim(o.to_email))`.
5. **31 tables** créées par les 23 migrations :
   - `actions`, `agent_requests`, `campaign_mailboxes`, `campaigns`, `companies`, `consents`, `conversations`, `email_patterns` ;
   - `event_deliveries`, `events`, `feedback`, `leads`, `mailboxes`, `meetings`, `mention_watches`, `mentions` ;
   - `observations`, `outbox`, `phone_blocks`, `processed_replies`, `prospects`, `runs`, `settings`, `signal_codes` ;
   - `social_playbooks`, `social_posts`, `stage_events`, `suppressions`, `texts`, `usage_events`, `usage_log`.

   Toutes sont couvertes par `D-modele-donnees-cible.md`, sauf `stage_events` (Q7).

---

## 5. État hors base

| Élément | Où (dans le code) | Décision proposée |
|---|---|---|
| `data/sellbird.db` | `workspace_home.Home.for_root` | Remplacé par Supabase (phase 3) |
| `data/gmail_token.json`, `data/m365_token.json` | `workspace_home`, `gmail.py`, `microsoft.py` | Jetons OAuth : Supabase Vault **ou** secret du serveur, choix en phase 3 (**Q9**) |
| Trousseau du système (`keyring`) | `secrets.py`, utilisé par `mailboxes.py`, `inbox_*` (`credential_ref`) | Inutilisable dans un conteneur (pas de trousseau) : même destination que les jetons OAuth |
| `.env` (clés d'API, SMTP) **réécrit par l'application** | `dashboard.py:208`, `setup.py:863` | Variables d'environnement du serveur, **en lecture seule**. Aucune écriture depuis l'interface |
| `sellbird.yaml` / `sellbird.local.yaml` (+ `.bak`) **réécrits** | `config.py`, `offer.py`, `trainer.py`, `setup.py` | Réglages métier → `parametres` ; fichier réduit à des valeurs par défaut versionnées |
| `skills/product_knowledge.md`, `skills/competitive_intel.md` **générés** | `trainer.py` | Table `playbooks` ; `skills/` et `prompts/` restent versionnés et surchargeables (§ 6.3) |
| `data/dashboard-token`, `data/agent-token` | `dashboard_auth.py`, `mcp_server.py` | Supprimés avec le tableau de bord : authentification Supabase (phase 8) |
| `data/dashboard.json` | `dashboard_instance.py` | Supprimé avec le tableau de bord |
| `sellbird.pid`, `sellbird.lock` | `pidfile.py` | Verrou consultatif Postgres (`pg_try_advisory_lock`) |
| `data/sellbird.log` | `dashboard.py:47`, `:1140` | Sortie standard du conteneur |
| `data/analytics.json` | `agents/analyst.py` | Table (`executions` ou vue) ; l'analyste devient la revue hebdomadaire |
| `data/exports/*.csv`, `prospects.csv`, `cohort.csv`, `company-register.csv`, `sellbird-never-email.csv` | `cli.py:442`, `export.py`, `dashboard.py` | Supabase Storage (§ 6.3) |
| `linkedin_cookies.json`, `linkedin_activity.json` | `integrations/linkedin.py` | Retirés avec le module (fonction 34) |
| `auth.json`, `text-models.json` (Codex) | `codex.py` | Retirés (fonction 3) |
| `tray.json`, `tray.lock`, `tray.log`, `dashboard-start.log` | `desktop/` | Retirés (fonction 40) |
| `~/.claude.json`, `claude_desktop_config.json` | `mcp_install.py` | Écrit dans la configuration de l'utilisateur local : sans objet sur serveur (lié à Q2) |
| `~/.claude/.credentials.json` (lecture) | `integrations/quota.py` | Sans objet avec une clé d'API (fonction 4) |

Les fichiers temporaires du cerveau (dossier vide par appel, `claude_runtime.py`) ne posent pas de problème : ils sont créés puis supprimés à chaque appel.

---

## 6. Socle GRAFFAGNINO à reprendre

### 6.1 Base de données (`reference/graffagnino/supabase/`)

| Fichier | Contenu | Générique ou géographique |
|---|---|---|
| `schema.sql` | Tables `profiles`, `prospects`, `exchanges`. Fonctions `is_active()`, `is_admin()`, `handle_new_user()`, `guard_last_admin()`, `guard_prospect()`, `touch_prospect()`. Triggers `on_auth_user_created`, `profiles_last_admin`, `prospects_guard`, `prospects_touch`, `exchanges_touch`. 10 policies | **Générique** ; colonnes `zone_id`, `commune` de `prospects` géographiques |
| `002_documents_visites.sql` | Table `documents`, bucket de stockage, 6 policies ; `lat` / `lng` | `documents` générique ; visites et coordonnées géographiques |
| `003_position_fiches.sql` | Coordonnées des fiches | Géographique |
| `004_moteur.sql` | Table `parametres`, 2 policies | Générique (contenu : réglages du moteur géographique) |
| `005_suppression_fiches.sql` | 2 policies de suppression | Générique |
| `006_retour_arriere.sql` | Annulation de la 006 V2 | Sans objet sur une base neuve |
| `006_v2_crm_sourcing.sql` (519 lignes) | Fonction `journal()` (exécution retirée aux rôles de l'API), triggers `prospects_v2_avant` / `_journal`, `contacts_journal_avant` / `_apres`, `exchanges_v2_journal`, `guard_prospect` revue. Tables `contacts`, **`evenements`**, `etudes`, `etude_lieux`, `secteurs`, `objectifs`, `sites`, `lieux`, `acteurs`, `lieu_acteurs`, `concurrents`. 14 policies (dont des boucles `format()`). Schéma `sauvegarde_v1`. **Insertions de données GRAFFAGNINO** (laboratoire, secteur, objectif) | Génériques : `contacts`, `evenements`, `etudes`, triggers de journal et de garde. **Géographiques** : `secteurs`, `objectifs`, `sites`, `lieux`, `etude_lieux`, `acteurs`, `lieu_acteurs`, `concurrents`. À ne pas reprendre : sauvegarde, insertions |
| `007_etudes_serveur.sql` | Colonnes de file sur `etudes` : `progression`, `etat` (reprise), `lance_le`, `demarre_le`, `activite_le`, `termine_le`, `erreur`, `tentatives`, **`verrou_jusqu`** (bail), `worker` | **Générique** → modèle de `taches` |
| `008_echange_sms.sql` | Type d'échange « SMS » | Générique, mais les SMS sont hors périmètre : à ne pas reprendre |

À noter :
- **Il existe deux migrations « 006 »**, `006_retour_arriere.sql` et `006_v2_crm_sourcing.sql`. Quand le prompt dit « migration 006 », il s'agit de `006_v2_crm_sourcing.sql`.
- Les motifs `etude_lieux.decision` et `lieu_acteurs.certitude`, cités par l'inventaire, sont dans des tables géographiques : **seul le principe est repris** (décision humaine, certitude vérifié / probable / hypothèse), pas les tables.

### 6.2 Services et écrans JS

Couches : `js/config.js` → `GA.repo` (`js/data/repository.js` + `supabase-repository.js`) → services → `js/ui/*` → `js/app.js`.

| Module | Espace de noms | Classement |
|---|---|---|
| `data/repository.js`, `data/supabase-repository.js` | `GA.repo`, `GA.createSupabaseRepository` | Générique |
| `services/auth.js`, `permissions.js`, `images.js` | `GA.auth`, `GA.perm`, `GA.images` | Générique |
| `services/prospects.js` | `GA.svc` (+ `GA.store`) | Générique, champ `zone` à retirer |
| `services/pipeline.js` | `GA.pipe` | Générique ; `potentiel()` dépend du score géographique |
| `services/export-xlsx.js` | `GA.xlsx`, `GA.exportCrm` | Générique (colonnes à adapter) |
| `services/entreprises.js` | `GA.entreprises` | Générique : API Recherche d'entreprises (utile à la phase 5, mais côté moteur) |
| `services/etude-moteur.js` | `GA.etudeMoteur` | Mécanisme générique, étapes géographiques |
| `services/sourcing.js` | `GA.sourcing` | Géographique, mais contient les fonctions génériques de file (`demander`, `reveiller`, `pause`, `reprendre`…) à extraire (guide 04) |
| `services/moteur.js`, `exploration.js`, `exploration-moteur.js` ; `data/zones.js` | `GA.moteur`, `GA.exploration`, `GA.exploMoteur`, `GA.ZONES` | **Géographique : exclu** |
| `ui/dom.js` | `GA.ui` (dont `esc`) | Générique ; `zoneChip` et `zoneOptions` à retirer |
| `ui/record-panel.js`, `pipeline-ui.js`, `relances-view.js`, `documents-view.js`, `appel.js`, `briefing.js`, `elan.js`, `dashboard-view.js`, `crm-view.js`, `admin-view.js`, `login.js`, `entreprises-view.js` | `GA.panel`, `GA.pipeUI`… | Génériques, avec des renvois géographiques à retirer (liste du guide 04, étape 2) |
| `ui/sourcing-view.js` | `GA.sourcingView` | Liste des traitements générique ; assistant de lancement géographique |
| `ui/map-view.js`, `carte-ajouts.js`, `carte-crm.js`, `score-view.js`, `opportunites-view.js`, `foncier-view.js`, `exploration-view.js`, `radar.js`, `visite-view.js` | — | **Géographique : exclu** |
| `worker/etudes.mjs`, `netlify/functions/etudes-demarrer.mjs`, `.github/workflows/etudes.yml` | — | Remplacés par le moteur Python (décision 3) |
| `carte/`, `tools/make_*.py`, `.github/workflows/verrou-carte.yml`, `js/vendor/leaflet-1.9.4/`, `data/` (non copié) | — | **Exclu** |

Les noms `GA.repo`, `GA.svc`, `GA.pipe` et `GA.ui` cités par le prompt existent bien (respectivement 80, 113, 218 et 78 usages).

---

## 7. Écarts entre le prompt et le dépôt

1. **Nom du dépôt** : le prompt parle de `nowel-rh`, le travail se fait dans `nowelconsulting-pixel/paymynowel` (**Q13**).
2. **Archives `.zip` à la racine** (environ 16 Mo dans l'historique git) : laissées en place pour l'instant (Q13).
3. **`vendor/sellbird-0.5.0/CLAUDE.md` et `reference/graffagnino/CLAUDE.md`** sont des consignes destinées à d'autres projets. Pendant cet audit, elles ont été lues comme de la documentation, pas comme des instructions. Il faudra les neutraliser en phase 1 (renommage, ou avertissement en tête) pour qu'une future session de Claude Code ne les suive pas par erreur.

---

## 8. Questions pour Florian

Questions qui bloquent la phase 1 :

1. **`agents/scout.py` (2 236 lignes) n'est pas dans l'inventaire.** C'est l'agent qui cherche les entreprises et les personnes. Proposition : le rattacher aux fonctions 8 et 13 (**Transformer**). Il garderait la résolution d'adresses et la lecture des équipes. Partiraient : la stratégie LinkedIn, la recherche par lecture des pages de résultats DuckDuckGo, Bing et Google (dont les conditions d'utilisation l'interdisent), et la limite à 2 contacts. D'accord ?
2. **Le module MCP (fonction 38, Transformer) ne fonctionne qu'à travers le tableau de bord (fonction 37, Remplacer).** Proposition : le **Reporter** (désactivé, tests ignorés) jusqu'au cockpit, puis le rebrancher sur Supabase. D'accord ?
3. **Validation en lot** : il existe une commande « tout approuver » (route `approve-all`, `sellbird outbox --approve-all`). Elle reste compatible avec la règle « chaque message validé », puisque c'est un humain qui clique, mais elle affaiblit le contrôle. La garder (avec confirmation), ou l'interdire ?

Questions pour les phases suivantes :

4. **Sources de découverte à retirer** : retirer `osm`, `dataforseo_maps` et `scavio_maps` (Google Maps), plus `dataforseo_listings` (annuaire local Google) ? Garder `serper`, `tinyfish`, `dataforseo_serp` et `scavio_search` uniquement pour **trouver le site d'un SIREN** ?
5. **Vérification des adresses e-mail** : sans clé Reoon, ZeroBounce ou Hunter, aucune adresse n'est envoyable. Quel service et quel budget ? Reoon a une offre gratuite de 600 vérifications par mois.
6. **Préchauffage** : TrulyInbox (payant, environ 22 $ par mois) ou un autre service ?
7. **`stage_events`** (historique des étapes) : à reprendre dans `evenements`, ou à abandonner avec `deals.py` ?
8. **Identifiants** : le modèle cible demande des UUID. Sellbird génère des identifiants texte et utilise `''` comme valeur vide. Proposition : garder des clés **texte** pour les tables issues de Sellbird pendant le portage (moindre risque, § 6.2.4), avec une décision écrite en phase 2. D'accord ?
9. **Jetons OAuth** : Supabase Vault ou secret du serveur ? (proposition : Vault, pour que la connexion d'une boîte depuis le cockpit fonctionne sans accès au serveur)
10. **Coût des appels au modèle** : avec une clé d'API, chaque appel est facturé (aujourd'hui Sellbird tourne sur un abonnement, sans coût par appel). Quels plafonds journalier et mensuel en euros ?
11. **Offres d'emploi** : les ATS lus par Sellbird (Greenhouse, Lever…) sont rares dans les PME ciblées. Faut-il en faire une priorité de France Travail en phase 5 ?
12. **Projet Supabase** : confirmez-vous qu'un **nouveau** projet sera créé en phase 2 ? (Aucune connexion au projet GRAFFAGNINO dont l'URL est dans `reference/`.)

Organisation :

13. **Dépôt** : on continue dans `paymynowel`, ou on crée `nowel-rh` comme le prévoit le kit ? Les archives `.zip` à la racine peuvent-elles être supprimées en phase 1 (le contenu est désormais décompressé) ?
14. **Données existantes** (question A-5) : avez-vous une base Sellbird (`data/sellbird.db`) déjà remplie à migrer ? Sans réponse, la phase 3 ne prévoit pas d'import.

Les sept questions ouvertes de `A-decisions-arbitrages.md` restent valables. Q14 les recoupe sur l'import de données. Aucune n'est bloquante pour la phase 1.

---

## 9. Critères d'acceptation

| Critère | État | Preuve |
|---|---|---|
| Le rapport existe | ✅ | ce fichier |
| La base de non-régression est chiffrée | ✅ | § 2.2 : 4 011 réussis, 40 ignorés, 0 échec, 241 s |
| Chaque fonction de l'inventaire est confirmée ou signalée | ✅ | § 3.4 : 44 lignes ; fichiers hors inventaire au § 3.2 |
| L'inventaire SQL est complet (une ligne par requête) | ✅ | annexe A : 354 requêtes et 49 fragments, produits par analyse syntaxique rejouable |
| Aucun fichier de code n'a été modifié | ✅ | Le commit `88b28eb` ne fait qu'ajouter les sources décompressées ; le commit d'audit n'ajoute que des fichiers sous `docs/phases/` |

## 10. Ce que la phase 1 exige

- Réponses à **Q1, Q2 et Q3** (et, si possible, Q13 pour l'organisation du dépôt).
- Ensuite : structure `engine/`, `web/`, `supabase/migrations/`, `tests/` ; retrait des modules **Retirer** (pilote automatique laissé à la phase 4), un commit par ligne d'inventaire, en défaisant d'abord les dépendances du § 3.3 ; modules **Reporter** désactivés ; nettoyage géographique du socle selon `docs/CRM-MODELE/04` ; `docs/LEGAL.md` ; suite de tests au vert, hors tests listés des modules retirés.
