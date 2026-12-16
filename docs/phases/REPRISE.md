# Reprise — où en est le travail

Travail autonome (consignes de Florian du 30/11 et du 01/12/2026 : phases dans l'ordre, une branche et une pull request par phase, chacune partant de la précédente ; aucune fusion dans `main` ; aucun projet Supabase distant, aucun appel externe, aucun envoi réel ; `RESUME.md` mis à jour à chaque fin de session).

## Mode économe (consigne de Florian du 01/12/2026, toutes les sessions)

1. Reprendre d'ici ; ne relire PROMPT_MAITRE.md et les annexes que par sections utiles.
2. Lire les fichiers par extraits (recherche ciblée, plages de lignes).
3. Pendant le travail : seulement les tests concernés (`pytest -q -x --tb=short`). Suites complètes SQLite + Postgres en fin de phase, sortie dans un fichier, ne rapporter que le résumé et les échecs.
4. Messages courts ; compte rendu seulement en fin de phase.
5. Pas d'exploration « au cas où » : information manquante → question consignée, on continue.
6. Mettre à jour ce fichier (où on en est, prochaine étape exacte) après chaque commit.
7. Contexte plein → /compact plutôt que relire.

## État

| Phase | Branche | État | Compte rendu |
|---|---|---|---|
| 0 | `claude/quirky-johnson-muik54` | Validée par Florian | `phase-0-audit.md` |
| 1 | `phase-1` | Terminée, pull request ouverte | `phase-1.md` |
| 2 | `phase-2` (part de `phase-1`) | Terminée, pull request ouverte (validation du schéma en attente) | `phase-2.md` |
| 3 | `phase-3` (part de `phase-2`) | Terminée, pull request ouverte | `phase-3.md` |
| 4 | `phase-4` (part de `phase-3`) | Terminée, pull request ouverte | `phase-4.md` |
| 5 à 8 | `phase-5` à `phase-8` | Terminées, pull requests ouvertes (#6, #7, #8, #10) | `phase-5.md` à `phase-8.md` |
| 9 et exploitation | `exploitation` (PR #11) | Fait, voir `phase-9.md` ; fusion à décider par Florian | `phase-9.md` |

## Prochaine étape exacte

Session du 06/12/2026 (fenêtre de 5 h, hors mode économe : consigne de Florian). Branche `exploitation` (PR #11). Napkin : `.claude/napkin.md`. Compte rendu : `phase-9.md`.

- FAIT (02/12) : jours fériés, supervision, purge des inactifs, Adzuna, journée complète, QA18/QA19, écrans Transmission, Agents (pause globale), File LinkedIn, Playbook ; test Postgres du résultat de rendez-vous.
- FAIT (06/12) : le moteur remplit la file LinkedIn chaque jour (`file_linkedin.py`, SQLite v34, jour de Paris) ; 11 tests du tableau de bord réparés (jeton `engine/data/agent-token` retiré du suivi git) ; Maintenant (À surveiller, En arrière-plan, fin de file) ; recherche `Ctrl K` ; écran Administration ; revue du lundi et coût par rendez-vous ; restauration d'une version de playbook ; contrôle d'intégrité quotidien (workflow) ; `netlify.toml` avec en-têtes de sécurité (CSP vérifiée) ; guide de mise en service à jour (migrations 0001 à 0022) ; parité du tableau de bord mise à jour (9 repris, 26 en partie, 26 à reprendre).
- Reste (par ordre) : (1) **Florian** : fournir les éléments de `mise-en-service.md` § 1 (projet Supabase, secrets, DNS, textes QA13 et QA15), décider des fusions (#6, #7, #8, #10, #11 : aucune faite) ; (2) alertes immédiates par notification (canal à décider) ; (3) propositions d'amélioration du playbook et expériences (demandent le vrai modèle, à la mise en service) ; (4) liste de parité : 26 routes « à reprendre » (campagnes, conversations, exports CSV, demandes entrantes, pipeline, stats) avant le retrait du tableau de bord Sellbird ; (5) premiers envois réels, un par un.
- Aucune fusion dans `main`, aucun projet Supabase distant, aucun appel externe, aucun envoi réel.

## Comment travailler

- Tests du moteur : `cd engine && python -m pytest -q tests` (environnement virtuel : `requirements.txt` + `pytest<9` + `pytest-asyncio<1`). 06/12 (fin de la passe) : SQLite 2 876 réussis, 483 ignorés, 0 échec ; Postgres 2 788 réussis, 490 ignorés, 81 échecs attendus (xfail), 0 échec ; schéma 68 réussis ; 10 tests navigateur OK.
- Banc Postgres : `cd engine && NRH_BACKEND=pg python -m pytest -q tests` (Postgres local démarré, voir `tests/README.md`) ; `NRH_QA7_STRICT=1` pour voir la vraie cause des échecs attendus du tableau de bord.
- Test du cockpit : `node tests/web/test_chargement.js` (Playwright préinstallé ; `NODE_PATH=$(npm root -g)`).
- Chaque fichier Sellbird modifié reçoit l'en-tête « Modifié par NOWEL RH, AAAA-MM-JJ » et une ligne dans `engine/CHANGELOG-NOWEL-RH.md`.
- Questions non bloquantes : `docs/phases/questions-en-attente.md` + décision dans `docs/decisions/`.

## Boîte d'envoi (décision de Florian du 12/12/2026)

La boîte d'envoi sera un **Gmail gratuit** : SMTP `smtp.gmail.com:587`, IMAP `imap.gmail.com:993`, mot de passe d'application. Pas de contrôle DNS de délivrabilité (pas de domaine propre). Plafond de départ bas, montée progressive (`warmup` dans `engine/deploy/sellbird.nowel-rh.yaml` ; `start_date` à renseigner à la mise en service). `mise-en-service.md` adapté (§ 1, § 2.8, § 3).

## Mise en service — état au 16/12/2026

Liste de suivi pour Florian (page publiée) : https://claude.ai/artifact/PtMVdRsJpVD6TLq6dPfaED

- FAIT : projet Supabase NOWEL RH sur un second compte gratuit (choix de Florian, risque de suspension accepté ; pas de sauvegarde quotidienne) ; cockpit configuré (PR #13 fusionnée) ; compte utilisateur de Florian ; secrets GitHub `ANTHROPIC_API_KEY` (expire le 31/01/2027 : la renouveler avant), `SMTP_*` et `IMAP_*` (Gmail `nowelrh.paie@gmail.com`), `REOON_API_KEY` (20 vérifications par jour), `FRANCE_TRAVAIL_CLIENT_ID/SECRET`, `ADZUNA_APP_ID/KEY`. Textes : les 3 messages gardés tels quels (à optimiser plus tard) ; expéditeur Florian HABSIGER, Business developer, NOWEL RH, 12 rue des Chauffours, 95000 Cergy.
- Configuration de l'expéditeur fusionnée (PR #14). Secret `NRH_PG_DSN` enregistré (pooler `aws-1-eu-west-1.pooler.supabase.com`, port 6543, avec `dbname=postgres`).
- Tâche 9 faite le 16/12/2026 : `migrations-supabase` vert, `schema_version` = 22, contrôles d'intégrité à 0.
- Tâche 10 faite : profil de Florian créé en admin (le compte existait avant les migrations, d'où l'insert), pied de message enregistré.
- Tâche 11 faite : cockpit publié sur Netlify : https://paymynowel.netlify.app, aux couleurs du site NOWEL RH (bleu marine, bleu, orange, vert). Tâche 12 : `warmup.start_date` = 2026-12-16 (PR #15 fusionnée) : aucun envoi à froid avant le 23/12. Florian veut d'ici là faire tourner le moteur pour préparer la liste de prospection.
- Tâche 13 en cours (16/12/2026 au soir) : variable `NRH_MISE_EN_SERVICE` = `oui`. Le premier `cycle-moteur` a échoué sur France Travail (HTTP 400 : l'application n'a aucune API autorisée, « Offres d'emploi v2 » absente du catalogue de Florian). PR #18 : une source d'offres en panne n'arrête plus le cycle. Second cycle (exécution 49929390603) vert en 6 min : 25 entreprises Syntec enregistrées, 16 contacts, 1 écartée (procédure collective), Adzuna 158 offres paie lues mais 0 entreprise rattachée à une offre ; `campagne-paie` : « Aucun contact éligible », donc aucun brouillon. France Travail : `invalid_client` (identifiant ou clé secrète faux : renouveler la clé dans francetravail.io puis le secret GitHub).
- PR #19 : Netlify ne republie que si `web/` ou `netlify.toml` change (crédits Netlify).
- 17/12 (PR « métropole, page suivante, interface ») : outre-mer exclu (codes postaux 97/98, au sourcing et dans `prospects_recrutement_paie`, décision de Florian ; les 2 comptes DOM déjà en base restent visibles mais ne sont jamais contactés) ; le sourcing lit la page suivante à chaque fois (`parametres.sourcing_page`, Postgres) au lieu de toujours la page 1 ; cockpit : champs, tableaux, en-tête et écran Comptes harmonisés.
- Cause de « Aucun contact éligible » : la campagne exige un fait `OFFRE_EMPLOI_PAIE`, or une page de 25 entreprises Syntec prises au hasard ne croise presque jamais les ~150 offres Adzuna. Fait (PR « sourcing à partir des offres », validé par Florian) : `recherche_entreprises.par_nom` retrouve l'employeur de chaque offre dans la cible (IDCC 1486, 10-49, métropole) ; ces entreprises passent en tête et sont les seules vérifiées par Reoon. Second blocage trouvé et corrigé : aucun domaine n'était cherché (`trouver_site` absent), donc aucune adresse e-mail ; `enrichissement.trouver_domaine` devine nom.fr / nom.com / avec tirets et garde le premier qui a un MX (DNS, sans service externe ; le DNS de cet environnement de travail ne répond pas, vérifié seulement sur GitHub Actions). Limite à garder en tête : Reoon gratuit = 20 vérifications par jour.
- À faire : facultatif : demander au support francetravail.io l'accès à « Offres d'emploi v2 ». Puis tâche 14 (premier envoi, pas avant le 23/12).

### Point du 17/12/2026
- Tâches 1 à 13 faites. Florian a fusionné jusqu'à la PR #22 (rapport du sourcing : sites trouvés, verdicts de Reoon).
- Dernier cycle : 6 entreprises retrouvées depuis une offre, 5 qui recrutent en paie, mais aucune adresse vérifiée, donc aucun brouillon. Florian a lancé la requête SQL de contrôle (comptes avec `OFFRE_EMPLOI_PAIE` et leurs contacts) : résultat à regarder à la reprise.
- Plan de Florian : affiner le sourcing au fil des cycles jusqu'au 23/12, puis premier envoi réel (tâche 14) le 23/12.
- France Travail (facultatif) : renouveler la clé secrète (`invalid_client`) et demander au support l'accès à « Offres d'emploi v2 ».
