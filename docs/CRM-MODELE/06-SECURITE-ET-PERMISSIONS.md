# 06 — Sécurité et permissions

Principe : **la base de données est la seule vraie protection**. Les contrôles du navigateur (`js/services/permissions.js`,
`GA.svc`) servent au confort de l'interface ; toutes les règles sont reprises en SQL (Row Level Security et triggers).

## 1. Rôles

| Rôle | Où | Droits |
|---|---|---|
| Visiteur non connecté (`anon`) | — | Rien : `revoke all … from anon` sur toutes les tables, fonctions `is_admin` / `is_active` non exécutables |
| Utilisateur actif (`profiles.role = 'user'`, `actif`) | `schema.sql`, 005, 006 | Voit tout ; crée des dossiers (il en devient responsable) ; modifie ses dossiers et les dossiers non attribués ; supprime ses dossiers ; ajoute des échanges et contacts sur ses dossiers ; travail commun sur le sourcing |
| Administrateur (`role = 'admin'`, `actif`) | idem | Tout, dont utilisateurs, attribution, référentiels, réglages, suppression |
| Compte désactivé (`actif = false`) | `is_active()` | Ne voit plus rien |

Miroir côté interface : `GA.perm` (`isAdmin`, `canAccessAdmin`, `canCreateProspect`, `canEditProspect`, `canDeleteProspect`,
`canAssignOthers`, `canDeleteExchange`). L'onglet Administration est masqué et refusé aux non-administrateurs (`js/app.js`, `show()`).

## 2. Policies par table (résumé)

| Table | Lecture | Écriture |
|---|---|---|
| `profiles` | soi-même ; tous les actifs | mise à jour : administrateurs |
| `prospects` | actifs | insertion : actifs ; modification : admin, ou responsable, ou dossier non attribué ; suppression : admin ou responsable |
| `exchanges` | actifs | insertion / suppression : admin, ou auteur sur un dossier qu'il peut modifier |
| `contacts` | actifs | insertion / modification : admin ou dossier modifiable ; suppression : admin ou responsable |
| `documents` + fichiers | actifs | ajout : actifs ; suppression : admin, auteur du fichier, ou responsable du dossier |
| `evenements` | actifs | **aucune** par l'API (écrit uniquement par triggers `security definer`) |
| `parametres`, `secteurs`, `objectifs` | actifs | administrateurs |
| `lieux`, `etudes`, `etude_lieux`, `acteurs`, `lieu_acteurs`, `concurrents` | actifs | actifs (travail commun) ; suppression d'une étude : admin ou créateur |
| `sites` | actifs | admin, ou responsable du dossier lié |

## 3. Triggers de garde

- `guard_prospect()` : un non-administrateur devient responsable de ce qu'il crée ; seul le responsable (ou un administrateur) peut
  transmettre un dossier, et seulement à un utilisateur actif.
- `guard_last_admin()` : impossible de retirer le dernier administrateur actif.
- Contrainte `prospects_abandon_motif` : un dossier « Sans suite » a toujours un motif.

## 4. Secrets

| Secret | Où il vit | Jamais |
|---|---|---|
| Mot de passe de la base (dans `SUPABASE_DB_URL`) | Secret GitHub Actions | Dans le dépôt, un message, un document |
| `GITHUB_DISPATCH_TOKEN` | Variable d'environnement Netlify | Dans le dépôt |
| Clé `service_role` Supabase | Nulle part : **non utilisée** | Dans le code, même temporairement |
| Mots de passe des utilisateurs | Supabase Auth | Dans des notes ou documents |

La clé **publishable** et l'URL du projet sont publiques par nature (présentes dans `js/config.js`) : leur exposition est sans risque
tant que la RLS est active et que `anon` n'a aucun droit.

La fonction Netlify `etudes-demarrer.mjs` refuse toute requête sans jeton Supabase valide (vérifié auprès de `/auth/v1/user`) :
le jeton GitHub ne peut pas être utilisé par un inconnu.

Le worker se connecte à Postgres directement : il **contourne la RLS** (droits du propriétaire de la base). Il ne doit donc exécuter
que le code du dépôt, et n'écrire que dans les tables prévues. Il vérifie le format des noms de tables et de colonnes
(`ident()` dans `worker/etudes.mjs` : minuscules, chiffres et `_` uniquement) et passe toutes les valeurs en paramètres SQL.

## 5. Isolation des données entre applications

- Un projet Supabase par application, une clé publishable par application, une `sessionKey` différente.
- Aucune donnée commerciale dans le dépôt : les fichiers `data/` de GRAFFAGNINO sont des **données publiques** (INSEE, SNCF, DGFiP
  personnes morales, OpenStreetMap…) et sont spécifiques au métier ; ils ne doivent pas être copiés dans une autre application.
- Un dépôt public expose le code et les listes métier de `js/config.js` : rien de confidentiel ne doit y figurer.
- Ne jamais exporter la base GRAFFAGNINO pour « amorcer » une autre application.

## 6. Données personnelles

L'application stocke des données de contacts professionnels (nom, fonction, téléphone, e-mail) et peut afficher des dirigeants publics
issus de SIRENE. Pour une nouvelle application, prévoir (**À développer**, absent du dépôt) : mention d'information des personnes
prospectées, durée de conservation, procédure de suppression sur demande, registre des traitements.

## 7. Points de vigilance pour un agent qui modifie le code

- Échapper toute donnée affichée avec `GA.ui.esc` (rendu par `innerHTML`).
- Chaque nouvelle table : `enable row level security`, policies explicites, `revoke all … from anon`, `grant` à `authenticated`.
- Chaque nouvelle valeur de liste : à ajouter **à la fois** dans `js/config.js` et dans la contrainte `check` SQL.
- Les fonctions `security definer` doivent fixer `set search_path = ''` (modèle suivi par toutes les fonctions du dépôt).
