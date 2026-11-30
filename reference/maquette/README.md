# NOWEL RH · Prospection — maquette interactive du cockpit commercial IA

Maquette **frontend** de démonstration. Données fictives, aucun appel réseau, aucun e-mail envoyé, aucune clé, aucune migration.

## Ouvrir la maquette

- **Fichier unique** : ouvrir `nowel-rh-maquette.html` dans un navigateur (double-clic).
- **Version sources** : ouvrir `index.html` (mêmes fichiers, séparés comme dans le dépôt GRAFFAGNINO).
- Régénérer le fichier unique après modification : `python3 -I tools/bundle.py .`
- Les actions faites dans la maquette sont gardées le temps de l'onglet (sessionStorage). Administration › Paramètres › « Réinitialiser les données de démonstration ».

## Diagnostic (avant conception)

Sources lues : `docs/CRM-MODELE/00` à `09` (10 documents) et l'arborescence du dépôt `nowelconsulting-pixel/graffagnino`.
La capture du site NOWEL RH a été fournie en cours de travail ; aucune documentation de l'application NOWEL RH n'était présente dans le projet.

**Architecture existante.** Site statique HTML / CSS / JavaScript « vanilla », sans framework ni compilation. Espace de noms global
`window.GA`, un fichier = un module IIFE. Couches : `js/config.js` (référentiels) → `GA.repo` (seul accès aux données) → `GA.svc` / `GA.pipe`
(règles) → `js/ui/*` (écrans en `innerHTML` + `GA.ui.esc`) → `js/app.js` (routes par fragment d'URL, cache). Supabase (RLS, triggers de garde
et de journal `evenements`), Netlify, worker Node via GitHub Actions pour les traitements longs (file `etudes` avec bail, reprise, pause).

**Repris (socle CRM).** Pipeline à étapes et conditions d'entrée (`manques`), motif obligatoire pour « Sans suite », contacts multiples
(rôle, pouvoir, intérêt, contact principal unique), échanges, journal automatique, prochaine action / relances, cockpit + briefing,
Kanban / tableau, fiche avec navigation entre fiches, file de traitements serveur (→ supervision des agents et recherches Sellbird),
décision humaine avant le pipeline, niveaux de certitude (vérifié / probable / hypothèse), paramètres configurables.

**Exclu.** Carte verrouillée et tout ce qui en dépend (zones, `map-view`, `carte-*`), moteur de score géographique, études d'implantation,
exploration de micro-emplacements, foncier, concurrents, réseau de distributeurs, dossier `data/`.

**Contraintes respectées.** Même pile et mêmes conventions (`GA.*`, IIFE, `GA.ui.esc`, jetons `:root`, ordre de chargement des scripts,
`node --check`). Pipeline et listes NOWEL RH du doc 09. Le dépôt GRAFFAGNINO n'est pas modifié.

## Structure

```
index.html                    coquille : menu latéral 01→09, barre supérieure, ordre des scripts
css/app.css                   design system (jetons :root aux couleurs du site NOWEL RH)
js/config.js                  référentiels NOWEL RH : pipeline, rôles, motifs, IDCC, certitudes, dimensions de score
js/data/demo-data.js          16 entreprises fictives (IDCC 1486 et 3043), contacts, e-mails, conversations, agents, règles
js/data/demo-repository.js    GA.repo de démonstration en mémoire — mêmes noms de méthodes que supabase-repository.js
js/services/prospects.js      GA.pipe (conditions d'étape, priorité) et GA.svc (étapes, échanges, validation des e-mails)
js/services/agents.js         simulation des agents (progression, journal, pause, relance, nouvelle recherche)
js/ui/*-view.js               un écran par rubrique
tools/bundle.py               construit nowel-rh-maquette.html
```

## Écrans

| Rubrique | Contenu interactif |
|---|---|
| 01 Cockpit | 8 indicateurs cliquables, briefing de Claude, actions requises, workflow en 12 étapes, meilleures opportunités, « Pendant votre absence » (journal en direct), découvertes, objectifs, alertes |
| 02 Sourcing | Filtres (effectif, IDCC, département, secteur, forme, site, décideur), sélection multiple + décision (confirmer / analyser / écarter), recherches en cours avec progression, reprise, nouvelle recherche, paramètres de ciblage |
| 03 Prospects | Base des entreprises triable et filtrable, base des contacts |
| Fiche entreprise | 6 onglets (Identité, Analyse IA, Contacts, Paie actuelle, Commercial, Historique), barre d'étapes cliquable avec conditions, prochaine action, ajout d'échange / contact, préparation d'un e-mail par Claude, fiches précédente / suivante (← →) |
| 04 Pipeline | Kanban en glisser-déposer (conditions et motif appliqués), tableau avec valeur annuelle, rendez-vous, relances (Fait / +3 j) |
| 05 Validation | 3 colonnes (entreprise / intelligence / e-mail), file, clavier : J K A R E P Ctrl S ?, motif de rejet, versions, aperçu, correction par Claude, historique des décisions |
| 06 Conversations | Boîte centralisée, filtres par qualification, lecture de Claude, réponse proposée modifiable et validée, RDV, requalification, relances à préparer |
| 07 Agents IA | Schéma Claude → Sellbird / Agents → CRM → Cockpit, cartes Claude et Sellbird (pause / reprise), interventions, tableau des agents, tâches en direct, journal filtrable relié aux fiches, historique des exécutions |
| 08 Stratégie | Règles 1486 et 3043 éditables (axes, arguments, problématiques, questions, instructions, prompt testable, modèles, séquence), pondérations de scoring avec effet en direct, critères de qualification |
| 09 Administration | Utilisateurs et rôles, matrice de permissions, paramètres, état des intégrations, historique technique |

## Ce que la maquette ne fait pas

Aucune connexion à Sellbird, à Claude, à une messagerie ou à Supabase. Les colonnes NOWEL RH (SIREN, IDCC, paie actuelle, score…)
sont représentées comme des extensions du dossier `prospects` sans présumer de leur implémentation : elles relèvent de la phase de développement.
