# Mise en service pilote — circuit étroit

État : **prêt à brancher**, en attente de ce que Florian fournit (§ 1). Rien n'a été créé ni contacté à distance.

## Le circuit

Chaque heure en journée, en semaine, GitHub Actions lance un cycle du moteur (`cycle-moteur`) :

1. **Sourcing** (premier cycle de la journée) :
   - entreprises IDCC 1486 de 10 à 49 salariés ;
   - BODACC : une entreprise en procédure collective est écartée ;
   - offres d'emploi paie (France Travail et Adzuna) ;
   - dirigeant ou RAF, avec son adresse vérifiée (Reoon).
2. **Campagne « recrutement paie »** pour les contacts éligibles :
   - IDCC vérifiée ;
   - offre d'emploi paie publiée ;
   - adresse vérifiée.

   Chaque message est créé **à valider**.
3. **Lecture des réponses et des formulaires du site.** Chacun crée une **alerte immédiate** ; la réponse rédigée attend aussi un accord.
4. **Envoi** des seuls messages que Florian a approuvés dans l'écran de validation. La base enregistre qui a approuvé et quand.

Le moteur n'approuve jamais rien : la base le refuse (migration 0016). À l'envoi, seul le pied de message enregistré par Florian s'ajoute au texte approuvé (migration 0017).

## 1. Ce que Florian fournit

| Élément | Où il va | Secret ? |
|---|---|---|
| Projet Supabase NOWEL RH (région UE), créé par Florian | — | — |
| Chaîne de connexion à la base, sans `dbname`. Forme : `host=aws-0-eu-west-3.pooler.supabase.com port=6543 user=postgres.<ref> password=<mot de passe> sslmode=require` | secret GitHub `NRH_PG_DSN` | **oui** |
| URL du projet et clé **publishable** (jamais la clé `service_role`) | `web/js/config.js` (`supabaseUrl`, `supabaseKey`) | non |
| Compte utilisateur de Florian (Authentication → Users → Add user) | Supabase | mot de passe : à Florian seul |
| Clé d'API Anthropic. Fixer une limite de dépense de 20 € par mois dans la console Anthropic | secret `ANTHROPIC_API_KEY` | **oui** |
| Boîte d'envoi : un Gmail gratuit (`smtp.gmail.com` port 587, `imap.gmail.com` port 993). Mot de passe : un **mot de passe d'application** (validation en deux étapes requise), pas le mot de passe du compte | secrets `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `IMAP_HOST`, `IMAP_PORT`, `IMAP_USERNAME`, `IMAP_PASSWORD` | **oui** (mots de passe) |
| Clé Reoon (vérification des adresses), facultative | secret `REOON_API_KEY` | **oui** |
| Identifiants France Travail (API Offres d'emploi v2), facultatifs | secrets `FRANCE_TRAVAIL_CLIENT_ID`, `FRANCE_TRAVAIL_CLIENT_SECRET` | **oui** |
| Identifiants Adzuna (offres d'emploi France, second capteur), facultatifs | secrets `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` | **oui** |
| Textes (QA13, QA15) : nom et fonction de l'expéditeur, adresse postale, mention d'information RGPD définitive, relecture des 3 messages, adresse d'expédition des formulaires du site | `engine/deploy/sellbird.nowel-rh.yaml`, `engine/sellbird/sequences_fr.py` | non |

Sans clé Reoon, une adresse n'est pas vérifiée. Le moteur n'écrit qu'aux adresses vérifiées : la campagne ne contiendra donc aucun contact. Sans France Travail ni Adzuna, aucun signal « recrutement paie » n'est trouvé, et la campagne reste vide elle aussi. **Reoon et au moins un des deux capteurs d'offres sont donc nécessaires au circuit.**

## 2. Procédure pas à pas

1. **Branche par défaut.** GitHub ne planifie un workflow et n'affiche le bouton « Run workflow » que pour les workflows présents sur la branche par défaut. Pour la mise en service, Florian décide :
   - soit de fusionner les pull requests des phases 1 à 5 dans `main` (je ne fusionne jamais) ;
   - soit de faire de `phase-5` la branche par défaut (Settings → General → Default branch).
2. **Secrets.** Settings → Secrets and variables → Actions → *New repository secret* : les secrets du § 1.
3. **Schéma.** Actions → `migrations-supabase` → *Run workflow*. Il joue les migrations 0001 à 0022 dans l'ordre, puis le contrôle d'intégrité.

   Résultat attendu :
   - `schema_version` = 22 ;
   - tous les contrôles d'intégrité à 0.
4. **Compte de Florian administrateur.** Dans le *SQL Editor* de Supabase :
   ```sql
   update public.profiles set role = 'admin', nom = 'Florian …' where email = '<adresse de Florian>';
   ```
5. **Configuration du moteur.** Dans `engine/deploy/sellbird.nowel-rh.yaml`, remplacer chaque « À RENSEIGNER » : expéditeur, adresse postale, mention d'information définitive, adresse des formulaires du site. Puis commit.
6. **Pied de message.** Il doit être identique au texte que le moteur ajoute : l'adresse postale, un saut de ligne, puis la mention d'information (`compliance.postal_address` et `compliance.opt_out_line`). Seul un administrateur authentifié peut l'enregistrer. Dans le *SQL Editor*, en une seule exécution :
   ```sql
   begin;
   select set_config('request.jwt.claims',
     json_build_object('sub', (select id from public.profiles where email = '<adresse de Florian>'), 'role', 'authenticated')::text, true);
   insert into public.parametres (cle, valeur)
   values ('pied_de_message', to_jsonb('<adresse postale>' || chr(10) || '<mention d''information>'::text))
   on conflict (cle) do update set valeur = excluded.valeur;
   commit;
   ```
   S'il diffère du texte du moteur, rien ne part : les messages restent « à corriger ».
7. **Cockpit.** Renseigner `supabaseUrl` et `supabaseKey` (clé publishable) dans `web/js/config.js`, puis publier le dossier `web/` sur Netlify (dossier publié : `web`, pas de commande de build). Ouvrir le cockpit et se connecter : l'écran de validation et les alertes s'affichent.
8. **Montée en charge.** Gmail gratuit : pas de domaine, donc pas de contrôle DNS de délivrabilité (§ 3). Renseigner `channels.email.warmup.start_date` (date du jour) dans `engine/deploy/sellbird.nowel-rh.yaml` : 7 jours sans envoi à froid, puis 5 envois par jour, +1 par jour, jusqu'au plafond de 20.
9. **Premier cycle, à blanc.** Créer la variable de dépôt `NRH_MISE_EN_SERVICE` = `oui` (Settings → Secrets and variables → Actions → *Variables*). Lancer `cycle-moteur` à la main. Contrôles attendus :
   - le journal montre le sourcing et le cycle ;
   - dans le cockpit, des messages « à valider », aucun envoyé.
10. **Premier envoi.** Approuver un seul message dans le cockpit. Il part au cycle suivant, dans la fenêtre d'envoi. Vérifier sa réception, son pied de message, et que la réponse crée une alerte.
11. **Régime pilote.** Le planning (chaque heure, 7 h à 18 h, en semaine) s'applique dès que la branche du § 2.1 est la branche par défaut.

**Arrêt d'urgence**, deux voies (à essayer une fois à blanc avant le premier envoi) :

- **Pause des envois, depuis le cockpit** (écran Agents, administrateur) : « Mettre tous les envois en pause », avec un motif journalisé. Les cycles continuent (sourcing, brouillons, alertes), mais plus rien ne part. « Reprendre les envois » les relance ; chaque message garde son accord humain.
- **Arrêt complet** : mettre `NRH_MISE_EN_SERVICE` à `non`. Aucun cycle ne démarre plus. Les messages approuvés restent en attente.

## 3. Délivrabilité (Gmail gratuit)

Pas de domaine propre : aucun enregistrement SPF, DKIM ni DMARC à poser, donc aucun contrôle DNS de délivrabilité. Gmail signe lui-même les messages.

- Plafond de départ bas (5 par jour), montée de 1 par jour, plafond final de 20 (`warmup` du § 2.8). Ne pas le relever sans regarder les rebonds et les plaintes.
- Contrôle : envoyer un message de test à une adresse personnelle, vérifier qu'il arrive en boîte de réception et non en courrier indésirable.

## 4. Ce qui reste hors du circuit

Reportés après la mise en service, dans cet ordre :
- phase 6 (relationnel) ;
- cockpit complet (phase 8) ;
- phase 9.

Également reportés :
- retrait des fonctions de compatibilité (QA10).


## 4. Après la mise en service

- **Contrôle quotidien** : le workflow `integrite-quotidienne` rejoue `supabase/checks/integrite.sql` chaque matin (même variable `NRH_MISE_EN_SERVICE`). En cas de problème, il échoue et GitHub prévient par e-mail.
- **Sauvegardes Supabase** : vérifier une fois, dans le tableau de bord Supabase (Database, Backups), que les sauvegardes quotidiennes sont actives (offre Pro) ; sinon, planifier une exportation (`pg_dump` avec la chaîne `NRH_PG_DSN`) hors de GitHub. À faire par Florian : je n'ai aucun accès au projet.
- **File LinkedIn** : chaque jour, le cycle prépare 5 à 10 personnes (écran LinkedIn). Rien ne part de là : vous écrivez à la main, puis vous cochez « fait ».
- **Revue du lundi** : une alerte « cette semaine » résume les sept derniers jours et le coût par rendez-vous.
- **Administration** : utilisateurs, plafond et pause de chaque boîte d'envoi, oppositions, mention d'information.
- **Cockpit sur Netlify** : `netlify.toml` publie `web/` avec des en-têtes de sécurité (le cockpit ne parle qu'à Supabase). Si l'écran reste blanc, regarder la console du navigateur : une adresse bloquée par la politique `connect-src` s'y affiche.
