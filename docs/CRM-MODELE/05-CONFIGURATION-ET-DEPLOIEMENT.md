# 05 — Configuration et déploiement

Chaque application a **son propre** projet Supabase, son propre site Netlify, son propre dépôt GitHub et ses propres secrets.
Aucun secret n'est écrit dans le dépôt (`.gitignore` exclut `.env` et `.env.*`).

```mermaid
flowchart LR
  subgraph Depot["Dépôt GitHub (code seulement)"]
    CODE["index.html · js/ · css/ · supabase/*.sql · worker/ · netlify/"]
  end
  subgraph Secrets["Secrets (hors dépôt)"]
    S1["GitHub Actions : SUPABASE_DB_URL"]
    S2["Netlify : GITHUB_DISPATCH_TOKEN"]
  end
  Depot -->|"publication"| N["Site Netlify"]
  Depot -->|"workflow"| A["GitHub Actions"]
  S1 --> A
  S2 --> N
  N -->|"clé publishable + jeton utilisateur"| DB[("Projet Supabase dédié")]
  A -->|"connexion Postgres"| DB
```

## 1. Supabase

1. Créer un projet (région Europe pour des données françaises). Noter l'URL du projet.
2. **Clé publique** : Project Settings › API keys › clé « publishable » (`sb_publishable_…`). Elle va dans `js/config.js`
   (`supabaseKey`) et dans `netlify/functions/etudes-demarrer.mjs` (`SUPABASE_PUBLIC_KEY`). Elle est publique par nature :
   sans session, la RLS ne donne accès à rien (`revoke all … from anon` dans toutes les migrations).
3. **Ne jamais** utiliser ni copier la clé `secret` / `service_role`.
4. SQL Editor › New query : exécuter les migrations (voir `04-GUIDE-DUPLICATION.md`, étape 6). Chaque fichier se colle et
   s'exécute en entier ; 006 et 007 sont des transactions (`begin … commit`).
5. Vérifier : `select valeur from parametres where cle = 'schema_version';` doit renvoyer 8 (après `008_echange_sms.sql`). L'application refuse de démarrer
   en dessous de 6 (écran « Mise à jour de la base de données ») et refuse de lancer une étude en dessous de 7.
6. Authentication › Providers : e-mail / mot de passe (seul mode utilisé par `js/services/auth.js`). Désactiver l'inscription
   publique si elle n'est pas voulue (**Non vérifiable depuis le dépôt** : réglage actuel de GRAFFAGNINO).
7. Storage : le bucket privé `documents` est créé par `002_documents_visites.sql` (taille et types autorisés dans ce fichier).

## 2. Comptes

1. Authentication › Users › Add user (e-mail + mot de passe). Le profil `profiles` est créé par le trigger `on_auth_user_created`.
2. Premier administrateur :
   ```sql
   update public.profiles set role = 'admin' where email = 'adresse-de-l-administrateur@exemple.fr';
   ```
3. Les autres réglages de compte (nom, fonction, rôle, actif) se font ensuite dans Administration › Utilisateurs.
   Un compte désactivé (`actif = false`) ne voit plus rien (fonction `is_active()`).

## 3. GitHub Actions (worker)

1. Settings › Secrets and variables › Actions › New repository secret : `SUPABASE_DB_URL` = chaîne de connexion
   **Session pooler** (Supabase › Connect › Session pooler), mot de passe de la base inclus. Le mode « Session pooler » est nécessaire
   car les machines GitHub ne joignent pas l'adresse IPv6 directe.
2. `.github/workflows/etudes.yml` : déclenchement manuel (`workflow_dispatch`) et planifié (`*/5 * * * *`), un seul worker à la fois
   (`concurrency: worker-etudes`), `npm ci --prefix worker`, `WORKER_DUREE_MIN: '100'`, `timeout-minutes: 115`.
3. Vérification : Actions › « Études d'implantation » › Run workflow. Fin attendue du journal : « Aucune étude en attente. ».
   Sans secret : « SUPABASE_DB_URL absent : aucune base configurée, rien à faire. » (sortie propre).
4. Coût : gratuit pour un dépôt public ; pour un dépôt privé, le cron de 5 minutes consomme des minutes (réduire la fréquence si besoin).

## 4. Netlify

1. Nouveau site importé depuis le dépôt. Pas de commande de build nécessaire : publication de la racine.
   Dans GRAFFAGNINO, `netlify.toml` contient `command = "sha256sum -c carte/carte.sha256"` (verrou de la carte) : à remplacer ou
   retirer dans une application sans carte.
2. Fonctions : dossier `netlify/functions` (déclaré dans `netlify.toml`). La fonction `etudes-demarrer.mjs` répond sur
   `/api/etudes/demarrer` (`export const config = { path }`).
3. Site configuration › Environment variables : `GITHUB_DISPATCH_TOKEN` = jeton GitHub **à portée fine**, limité au dépôt de
   l'application, permission « Actions : Read and write ». Facultatif : sans lui, les études démarrent au passage planifié suivant.
4. **Crédits** : sur une offre à crédits, chaque mise en ligne de production en consomme (15 crédits dans la documentation Netlify
   citée pendant le projet). Regrouper les changements, et couper les mises en ligne automatiques une fois l'application stable
   (Build & deploy › Continuous deployment › Stop builds).

## 5. Variables et constantes à changer pour chaque application

| Où | Nom | Valeur |
|---|---|---|
| `js/config.js` | `appName` | Nom de l'application |
| `js/config.js` | `supabaseUrl`, `supabaseKey` | URL et clé publishable du nouveau projet |
| `js/config.js` | `sessionKey` | Nom unique (ex. `nrh.auth.v1`) |
| `netlify/functions/etudes-demarrer.mjs` | `SUPABASE_URL`, `SUPABASE_PUBLIC_KEY`, `DEPOT` | Nouveau projet et nouveau dépôt |
| `.github/workflows/etudes.yml` | `name`, `WORKER_DUREE_MIN`, cron | Selon le besoin |
| GitHub Actions | secret `SUPABASE_DB_URL` | Chaîne Session pooler du nouveau projet |
| Netlify | `GITHUB_DISPATCH_TOKEN` | Jeton limité au nouveau dépôt |

## 6. Environnements

Le dépôt GRAFFAGNINO n'a qu'un environnement (production). Pour une nouvelle application, recommandé : un **second projet Supabase
de recette** et un aperçu Netlify de branche, en changeant `supabaseUrl` / `supabaseKey` par branche. Ce mécanisme n'existe pas dans le
code actuel (**À développer** : par exemple, choisir la configuration selon le nom d'hôte dans `js/config.js`).

## 7. Première mise en production — liste de contrôle

1. Migrations exécutées, `schema_version` = 7, RLS active sur toutes les tables.
2. Premier administrateur nommé ; un compte utilisateur de test créé.
3. Secret `SUPABASE_DB_URL` posé ; « Run workflow » réussi.
4. Site Netlify créé ; `GITHUB_DISPATCH_TOKEN` posé ; `/api/etudes/demarrer` répond `{"ok":false,"raison":"non_connecte"}` à un POST
   sans jeton (preuve que la fonction est en ligne et protégée).
5. Parcours complet avec le compte utilisateur (voir la recette de `07-GUIDE-AGENT-IA.md`).
6. Vérification d'isolation : le compte de test ne voit aucune donnée d'une autre application ; aucune URL GRAFFAGNINO dans le code
   (`grep -rn "supabase.co" js netlify`).
