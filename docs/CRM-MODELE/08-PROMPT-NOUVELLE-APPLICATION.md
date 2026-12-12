# 08 — Prompt de démarrage pour un nouvel agent

Copier le bloc ci-dessous, remplacer les éléments entre crochets, et le transmettre à l'agent avec un accès en lecture au dépôt
GRAFFAGNINO (ou une copie du dossier `docs/CRM-MODELE/` et du code).

---

```text
MISSION : CONCEVOIR ET DÉVELOPPER UNE APPLICATION DE PROSPECTION B2B À PARTIR DU MODÈLE CRM GRAFFAGNINO

Contexte
- Application à créer : [NOM DE L'APPLICATION], pour [ENTREPRISE / ACTIVITÉ].
- Métier : [DESCRIPTION EN 3 À 5 LIGNES : offre, clients visés, taille, zone, cycle de vente].
- Utilisateurs : [NOMBRE, RÔLES, USAGE BUREAU / TÉLÉPHONE].
- Un modèle existe : l'application GRAFFAGNINO · Prospection. Son socle CRM est documenté dans docs/CRM-MODELE/.

Avant toute ligne de code
1. Lis dans l'ordre : docs/CRM-MODELE/07-GUIDE-AGENT-IA.md, 02-MODELE-CRM.md, 03-FONCTIONNALITES-REUTILISABLES.md,
   04-GUIDE-DUPLICATION.md, 06-SECURITE-ET-PERMISSIONS.md. Consulte 09-EXEMPLE-NOWEL-RH.md comme exemple d'adaptation.
2. Analyse le besoin métier. Pose-moi en une seule fois les questions indispensables, par exemple :
   cibles et critères de priorité, interlocuteurs et rôle de chacun, étapes réelles de la vente, motifs de perte,
   sources de données disponibles (et leurs conditions d'utilisation), indicateurs utiles, contraintes RGPD,
   volume de dossiers, usage mobile.
3. Rends-moi un document de conception court contenant :
   - le pipeline (étapes, conditions d'entrée, statut gagné, statut perdu, motifs) ;
   - les rôles d'interlocuteurs ;
   - les champs et tables propres au métier ;
   - les sources de prospection et la façon de les fiabiliser (vérifié / probable / estimé / inconnu) ;
   - le scoring en dimensions séparées, sans note unique artificielle ;
   - les écrans et indicateurs du cockpit ;
   - un tableau « besoin → composant du socle réutilisé / à configurer / à développer ».
   Attends ma validation.

Principes de conception
- Réutilise le socle : authentification, profils et rôles, dossiers, contacts, pipeline et ses règles, échanges, documents,
  journal automatique, relances, cockpit, briefing, mode appel, paramètres, file de traitements serveur avec reprise.
- Ne recopie pas aveuglément les spécificités de GRAFFAGNINO : carte verrouillée, zones, score géographique, études
  d'implantation, micro-emplacements, laboratoire, distributeurs, foncier, concurrents, fichiers data/.
  Reprends un mécanisme seulement s'il sert ce métier.
- Paramètre plutôt que coder en dur : listes dans js/config.js ET dans les contraintes SQL, seuils dans la table parametres.
- La qualification CRM reste une décision humaine : aucune recherche automatique ne crée de dossier sans validation.
- Les traitements longs (recherche, enrichissement en masse) passent par la table etudes et le worker serveur,
  jamais par une boucle dans le navigateur.
- Ne montre jamais de chiffre fictif. La motivation valorise des réalisations réelles, sans série quotidienne
  ni pénalité d'inactivité.

Sécurité et isolation (non négociable)
- Nouveau dépôt, nouveau projet Supabase, nouveau site Netlify, nouveaux secrets. Aucune donnée GRAFFAGNINO copiée.
- Aucune clé service_role, aucun mot de passe, aucun fichier .env dans le dépôt. Je poserai moi-même les secrets
  (SUPABASE_DB_URL dans GitHub, GITHUB_DISPATCH_TOKEN dans Netlify) : ne me les demande pas en clair.
- RLS activée sur chaque table, policies explicites, aucun droit pour anon. GA.ui.esc sur tout affichage.

Méthode de développement
1. Duplique le socle selon 04-GUIDE-DUPLICATION.md, supprime les modules spécifiques, extrais les fonctions génériques
   de la file d'études dans js/services/etudes.js, et fais tourner l'application vide avant d'écrire le métier.
2. Écris les migrations (socle propre, sans données GRAFFAGNINO, puis migration métier), rejouables, avec schema_version.
3. Développe le module métier par petites livraisons ; node --check sur chaque fichier modifié ; un commit par livraison.
4. Versionne des tests de parcours (navigateur et worker) : c'est une lacune connue du modèle d'origine.
5. Ne mets rien en production sans mon accord ; regroupe les mises en ligne (chaque mise en ligne Netlify coûte des crédits).

Recette attendue
Applique la checklist de recette de 07-GUIDE-AGENT-IA.md (comptes administrateur et utilisateur, ordinateur et téléphone),
puis rends-moi : ce qui est livré, les tests passés avec leurs résultats, les limites, et la liste des opérations de mise
en production à faire de mon côté.
```

---

## Conseils d'utilisation

- Remplir les crochets avec des faits, pas des intentions vagues : l'agent conçoit à partir de ce texte.
- Joindre, s'il existe, un exemple réel anonymisé de dossier client et la liste des sources de données déjà utilisées.
- Pour Nowel RH, le contexte et les premières réponses aux questions de l'étape 2 sont préparés dans `09-EXEMPLE-NOWEL-RH.md`.
