# GUIDE DE TRANSMISSION À UN AGENT IA — CRÉER UNE NOUVELLE APPLICATION CRM À PARTIR DU MODÈLE GRAFFAGNINO

Ce guide s'adresse à un agent qui n'a jamais travaillé sur GRAFFAGNINO. Il suffit, avec les autres fichiers de `docs/CRM-MODELE/`,
pour concevoir et livrer une nouvelle application de prospection B2B sans redécouvrir le projet d'origine.

## 1. Contexte technique

- GRAFFAGNINO · Prospection est une application interne de prospection commerciale : trouver des cibles, les qualifier, suivre la
  relation dans un pipeline jusqu'à la signature, piloter l'activité. Son métier : installer des distributeurs de pizzas sur des
  emplacements (parkings, stations…) autour d'un laboratoire.
- Le **socle CRM** (comptes, dossiers, contacts, pipeline, échanges, relances, journal, cockpit, traitements serveur) est indépendant
  de ce métier. C'est lui qu'on duplique.
- Technique : site statique (HTML, CSS, JavaScript sans framework ni compilation) hébergé sur Netlify ; Supabase pour la base Postgres,
  l'authentification et les fichiers ; un worker Node exécuté par GitHub Actions pour les traitements longs. Détails : `01-ARCHITECTURE-TECHNIQUE.md`.

## 2. Architecture de référence

```mermaid
flowchart TB
  subgraph Socle["Socle CRM (reprendre)"]
    A["Auth + profils + rôles"]
    B["Dossiers (prospects) + contacts"]
    C["Pipeline + règles d'étape"]
    D["Échanges + documents + journal"]
    E["Relances, cockpit, briefing, mode appel"]
    F["Paramètres + référentiels"]
    G["File de traitements serveur (etudes + worker)"]
  end
  subgraph Metier["Module métier (à concevoir)"]
    M1["Champs et tables propres"]
    M2["Sources de prospection"]
    M3["Qualification et scoring"]
    M4["Écrans et indicateurs propres"]
  end
  Metier -->|"s'appuie sur"| Socle
```

Couches du code : `js/config.js` (listes) → `GA.repo` (données) → `GA.svc`, `GA.pipe` et services métier (règles) →
écrans `js/ui/` → `js/app.js` (routes et cache `GA.store`). Le serveur : `worker/etudes.mjs` charge les mêmes fichiers `js/services/`.

## 3. Comment les données circulent

1. Un écran appelle un service (`GA.svc.changerEtape`, `GA.svc.addExchange`, `GA.svc.saveContact`…).
2. Le service vérifie les règles d'interface (`GA.perm`, `GA.pipe.manques`) puis appelle `GA.repo`.
3. `GA.repo` envoie la requête à Supabase avec le jeton de l'utilisateur ; Postgres applique la RLS, les triggers de garde, puis
   écrit le journal (`evenements`).
4. Le service ou l'écran appelle `GA.app.reload()` pour rafraîchir `GA.store` et les vues ouvertes.
5. Traitement long : l'écran insère une ligne `etudes` (`statut = 'en_attente'`), appelle `/api/etudes/demarrer` ; le worker exécute
   `pas()` étape par étape, enregistre l'état et les résultats ; l'écran relit la ligne toutes les 5 secondes.

## 4. Conventions de développement

| Sujet | Convention |
|---|---|
| Langue | Code, commentaires, libellés et messages en français ; vocabulaire positif, sans jargon technique pour l'utilisateur |
| Modules | Un fichier = `GA.<nom> = (function () { … return { … }; })();` ; ajouter la balise `<script>` dans `index.html` au bon rang |
| Données | Toujours passer par `GA.repo` ; méthodes génériques `lister`, `inserer`, `modifier`, `supprimer`, `upserter` pour les nouvelles tables |
| Listes métier | Dans `js/config.js` **et** dans la contrainte `check` SQL correspondante |
| Écrans | Rendu par `innerHTML` avec `GA.ui.esc` sur toute donnée ; actions via `GA.ui.run(fn, messageDeSucces)` ; fenêtres via `GA.ui.modal` / `GA.ui.confirmBox` |
| Style | Jetons `:root` de `css/app.css` ; mobile d'abord (`@media (max-width:760px)`) ; cibles tactiles d'au moins 40 px |
| SQL | Migrations numérotées et rejouables (`if not exists`, `drop policy if exists`), transaction `begin … commit` pour les grosses ; RLS sur chaque table ; `schema_version` incrémentée |
| Vérification | `node --check` sur chaque fichier JS modifié avant commit ; un commit par correction |
| Vérité des données | Ne jamais afficher de chiffres fictifs ; distinguer vérifié / probable / estimé / inconnu ; aucune décision CRM automatique |
| Motivation | Valoriser les réalisations réelles ; jamais de série quotidienne, de pénalité d'inactivité ou de mesure de présence |

## 5. Composants réutilisables (liste courte)

Inventaire complet : `03-FONCTIONNALITES-REUTILISABLES.md`. À reprendre en priorité :

- `GA.repo` (`js/data/`), `GA.auth`, `GA.perm`, `GA.ui` ;
- `GA.svc` : dossiers, étapes, abandon, pause, transmission, contacts, échanges, documents, utilisateurs ;
- `GA.pipe` : conditions d'entrée, avancement, relances, tri ;
- écrans : fiche latérale (`record-panel.js`), composants de pipeline (`pipeline-ui.js`), Kanban (`crm-view.js`),
  « À faire » (`relances-view.js`), cockpit (`dashboard-view.js`), briefing (`briefing.js`), mode appel (`appel.js`), élan et célébrations (`elan.js`) ;
- base : `profiles`, `prospects`, `contacts`, `exchanges`, `documents`, `evenements`, `parametres`, `secteurs`, `objectifs`,
  triggers de garde et de journal ;
- traitements serveur : `etudes` + `worker/etudes.mjs` + `etude-moteur.js` + fonction Netlify + workflow.

## 6. Créer un module métier

### a) Données

1. Nouvelle migration `supabase/00X_<metier>.sql` : colonnes ajoutées à `prospects` (si une valeur par dossier) ou nouvelle table
   liée par `prospect_id` (si plusieurs valeurs), avec RLS calquée sur `contacts` (lecture : actifs ; écriture : dossier modifiable).
2. Ajouter les nouvelles colonnes de `prospects` à `TEXTES` ou `NULLABLES` dans `js/data/supabase-repository.js`.
3. Incrémenter `parametres.schema_version` ; si l'application en dépend, relever le seuil dans `js/app.js` (`enter()`).

### b) Règles

1. Listes dans `js/config.js`.
2. Fonctions dans un nouveau service `js/services/<metier>.js` (`GA.<metier>`), jamais dans les écrans.
3. Conditions d'étape propres au métier : modifier `GA.pipe.manques()` ; jalons : `GA.pipe.progression()`.

### c) Écrans

1. Section dans la fiche : ajouter un bloc dans `js/ui/record-panel.js` (modèle : la section contacts de `pipeline-ui.js`).
2. Nouvel espace de menu : section `<section id="view-<route>" class="view page" hidden>` dans `index.html`, lien dans `.nav`,
   route dans `ROUTES` et `show()` de `js/app.js`, fichier `js/ui/<route>-view.js` exposant `render()`.
3. Indicateurs : `js/ui/dashboard-view.js`.

### d) Traitement long (recherche, enrichissement, scoring en masse)

1. Créer `js/services/<metier>-moteur.js` avec `pas(e)` (une étape courte, état dans `e.etat`, résultats écrits par `upsert`) et
   `progression(e, etape)` (valeurs réelles : `pct`, `etape`, compteurs).
2. Aiguiller dans `js/services/etude-moteur.js` : `if (e.params.type === '<metier>') return GA.<metier>Moteur.pas(e);` (idem pour
   `progression`).
3. Ajouter le fichier à la liste chargée par `worker/etudes.mjs` (ligne `for (const f of [...])`).
4. Lancement depuis l'interface : insérer dans `etudes` `{ statut: 'en_attente', params: { type: '<metier>', cle, … } }` puis
   appeler le déclencheur. Dans GRAFFAGNINO, ces fonctions (`demander`, `reveiller`, `pause`, `reprendre`, `listeEtudes`…) sont dans
   `js/services/sourcing.js` : les extraire dans un service générique `js/services/etudes.js` lors de la duplication
   (`04-GUIDE-DUPLICATION.md`, étape 2). Suivi : la liste des études de `js/ui/sourcing-view.js`.

## 7. Adapter les écrans et le pipeline

- Étapes : `GA.STATUTS` (clé, libellé, couleur, ordre, ouvert) + contrainte `prospects_statut_check`. Garder deux statuts terminaux :
  un gagné, un perdu avec motif obligatoire.
- Rôles de contact : `GA.ROLES_CONTACT` + contrainte de `contacts.role`.
- Motifs d'abandon et raisons de pause : `GA.MOTIFS_ABANDON`, `GA.RAISONS_BLOCAGE`.
- Types d'échange : `GA.TYPES_ECHANGE` + contrainte `exchanges_type_check`.
- Conversion en client : remplacer `GA.svc.installer` (création d'un site) par l'action du métier.

## 8. Préserver les mécanismes existants

- Ne pas contourner la RLS (pas de clé `service_role` dans le navigateur).
- Ne pas écrire dans `evenements` depuis l'API : le journal est alimenté par triggers.
- Ne pas lancer de traitement long dans le navigateur.
- Garder la décision humaine avant toute création de dossier issue d'une recherche automatique.
- Garder la séparation « potentiel » / « avancement commercial » : deux repères, jamais additionnés.

## 9. Contraintes de sécurité

Voir `06-SECURITE-ET-PERMISSIONS.md`. Points bloquants : projet Supabase, site Netlify et secrets **propres** à la nouvelle
application ; aucun secret dans le dépôt ; aucune donnée GRAFFAGNINO copiée ; RLS sur chaque table ; `GA.ui.esc` sur tout affichage.

## 10. Méthode de travail recommandée

1. **Comprendre le besoin** : métier, cibles, interlocuteurs, cycle de vente, sources de données, critères de priorité, utilisateurs.
2. **Cartographier** : pour chaque besoin, trouver le composant du socle qui le couvre (`03`), et lister seulement ce qui manque.
3. **Concevoir** : pipeline, rôles de contact, champs, sources, scoring, écrans — sur papier, validé avec le demandeur.
4. **Dupliquer** le socle (`04`), le nettoyer, le faire tourner **avant** d'écrire le module métier.
5. **Développer** le module par petites livraisons testées.
6. **Recetter** avec des comptes réels (administrateur et utilisateur), sur ordinateur et sur téléphone.
7. **Mettre en production** en regroupant les changements (`05`).

## 11. Checklist de conception

- [ ] Le besoin métier est écrit : cible, offre, cycle de vente, utilisateurs, volume de dossiers attendu.
- [ ] Le pipeline (étapes, conditions d'entrée, statut gagné, statut perdu, motifs) est validé.
- [ ] Les rôles d'interlocuteurs et le contact principal sont définis.
- [ ] Les champs propres au métier sont listés, avec leur type et leur source.
- [ ] Les sources de prospection sont identifiées, avec leur fiabilité, leur coût, leurs conditions d'utilisation.
- [ ] Le scoring est décrit en dimensions séparées, chacune avec sa certitude ; pas de note unique artificielle.
- [ ] Chaque besoin est classé : déjà couvert par le socle, configurable, à développer.
- [ ] Les données personnelles et leur durée de conservation sont prévues.
- [ ] Les indicateurs du cockpit valorisent des réalisations, pas l'activité.

## 12. Checklist de développement

- [ ] Nouveau dépôt, nouveau projet Supabase, nouveau site Netlify, nouveaux secrets.
- [ ] `js/config.js`, `netlify/functions/etudes-demarrer.mjs` et `js/app.js` ne contiennent plus aucune référence GRAFFAGNINO.
- [ ] Les modules spécifiques sont supprimés et `grep -rn "GA\.\(moteur\|sourcing\|mapView\|ZONES\)" js` ne renvoie rien (ou des usages assumés).
- [ ] Les migrations sont adaptées (aucune donnée GRAFFAGNINO insérée) et rejouables ; `schema_version` est à jour.
- [ ] Chaque nouvelle table a la RLS, des policies, `revoke … from anon`.
- [ ] Chaque liste existe dans `js/config.js` et dans la contrainte SQL.
- [ ] `TEXTES` / `NULLABLES` sont à jour.
- [ ] `node --check` passe sur tous les fichiers JS et MJS.
- [ ] Le fichier unique (si utilisé) est régénéré.

## 13. Checklist de recette

- [ ] Connexion, déconnexion, session expirée (retour à l'écran de connexion).
- [ ] Compte non administrateur : pas d'accès à l'Administration ; ne peut ni modifier ni supprimer le dossier d'un autre ; ne peut pas
      l'attribuer à quelqu'un d'autre (message d'erreur de la base).
- [ ] Création d'un dossier, ajout de deux contacts, désignation du contact principal.
- [ ] Changement d'étape bloqué tant qu'une condition manque, puis accepté ; prochaine action et date de relance demandées.
- [ ] Abandon sans motif refusé ; avec motif accepté ; réouverture.
- [ ] Pause avec date de reprise ; apparition dans « À faire » à la date prévue.
- [ ] Échange ajouté : visible dans l'historique et dans le cockpit (dernière avancée).
- [ ] Journal : chaque changement apparaît dans `evenements` et n'est pas modifiable.
- [ ] Documents : ajout, affichage par lien temporaire, suppression.
- [ ] Export Excel ouvert sans erreur.
- [ ] Traitement serveur : lancement, apparition « En attente », passage « En cours » ; fermeture du navigateur ; reprise après
      interruption du worker ; pause et reprise ; résultats partiels conservés ; aucun doublon.
- [ ] Téléphone (390 px de large) : menu bas, fiches lisibles, aucun débordement horizontal.
- [ ] Isolation : aucune donnée d'une autre application n'est visible.

## 14. Prompt de démarrage

Le prompt prêt à transmettre est dans `08-PROMPT-NOUVELLE-APPLICATION.md`.
