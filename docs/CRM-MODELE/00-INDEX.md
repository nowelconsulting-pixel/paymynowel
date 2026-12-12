# Modèle CRM GRAFFAGNINO — dossier de duplication

Ce dossier extrait de l'application GRAFFAGNINO · Prospection un **modèle CRM de prospection B2B réutilisable**,
et explique comment créer une nouvelle application à partir de lui (exemple traité : Nowel RH, externalisation de la paie).

Il a été rédigé à partir du code présent dans ce dépôt (branche `claude/nice-ptolemy-u0vldz`, fin novembre 2026),
pas à partir de souvenirs de conception. Chaque affirmation renvoie à un fichier. Ce qui n'a pas pu être vérifié est signalé
par la mention **« Non vérifiable depuis le dépôt »**.

## Par où commencer

| Vous êtes… | Lisez dans cet ordre |
|---|---|
| Un agent IA qui doit créer une nouvelle application | `07-GUIDE-AGENT-IA.md`, puis `08-PROMPT-NOUVELLE-APPLICATION.md`, puis les autres au besoin |
| Un développeur qui duplique le code | `01`, `04`, `05`, `06` |
| Un responsable métier qui veut savoir ce qui est réutilisable | `02`, `03`, `09` |

## Documents

| Fichier | Contenu |
|---|---|
| [01-ARCHITECTURE-TECHNIQUE.md](01-ARCHITECTURE-TECHNIQUE.md) | Pile technique, arborescence, chargement, couches (données, services, écrans), traitements serveur, déploiement, tests |
| [02-MODELE-CRM.md](02-MODELE-CRM.md) | Modèle fonctionnel et modèle de données : tables, relations, triggers, journal, pipeline, règles métier |
| [03-FONCTIONNALITES-REUTILISABLES.md](03-FONCTIONNALITES-REUTILISABLES.md) | Inventaire fichier par fichier : générique, configurable, spécifique, à reconstruire |
| [04-GUIDE-DUPLICATION.md](04-GUIDE-DUPLICATION.md) | Procédure pas à pas pour créer une nouvelle application : copier, adapter, supprimer, ne pas reprendre |
| [05-CONFIGURATION-ET-DEPLOIEMENT.md](05-CONFIGURATION-ET-DEPLOIEMENT.md) | Supabase, GitHub Actions, Netlify, variables et secrets, première mise en production |
| [06-SECURITE-ET-PERMISSIONS.md](06-SECURITE-ET-PERMISSIONS.md) | Rôles, RLS, triggers de garde, secrets, isolation des données entre applications |
| [07-GUIDE-AGENT-IA.md](07-GUIDE-AGENT-IA.md) | **Guide de transmission à un agent IA** : contexte, architecture, conventions, checklists |
| [08-PROMPT-NOUVELLE-APPLICATION.md](08-PROMPT-NOUVELLE-APPLICATION.md) | Prompt de démarrage prêt à transmettre |
| [09-EXEMPLE-NOWEL-RH.md](09-EXEMPLE-NOWEL-RH.md) | Adaptation du socle à la prospection de PME pour l'externalisation de la paie |

## Le modèle en une page

```mermaid
flowchart LR
  subgraph Navigateur["Navigateur (site statique Netlify)"]
    UI["Écrans js/ui/*"] --> SVC["Services métier js/services/*"]
    SVC --> REPO["GA.repo<br/>js/data/supabase-repository.js"]
  end
  REPO -->|"clé publishable + session utilisateur"| SB[("Supabase<br/>Auth · Postgres + RLS · Storage")]
  SVC -->|"API publiques sans clé"| API["APIs ouvertes<br/>(SIRENE, IGN, OSM…)"]
  UI -->|"POST /api/etudes/demarrer"| FN["Fonction Netlify"]
  FN -->|"workflow_dispatch"| GH["GitHub Actions<br/>worker/etudes.mjs"]
  GH -->|"connexion Postgres (secret)"| SB
  GH --> API
```

- **Socle CRM générique** : comptes et rôles, dossiers (« prospects »), contacts multiples avec rôle / pouvoir / intérêt, pipeline
  à étapes avec conditions d'entrée, motifs d'abandon, mise en pause, transmission, historique des échanges, journal automatique
  inaltérable, relances, cockpit, briefing, mode appel, visite terrain, documents, export Excel, paramètres, file de traitements
  serveur avec reprise.
- **Modules GRAFFAGNINO** (à ne pas reprendre tels quels) : carte verrouillée des 57 zones, moteur de score géographique,
  études d'implantation, exploration de micro-emplacements, réseau de distributeurs, foncier, concurrents pizza, fichiers `data/`.

## Statut des informations

- **Existant** : présent et fonctionnel dans le code de ce dépôt.
- **Configurable** : présent, mais ses valeurs (listes, seuils, libellés) se changent sans réécrire la logique.
- **À développer** : absent du dépôt ; doit être construit pour le nouveau métier.

## Règles du dépôt à connaître

Elles figurent dans `CLAUDE.md` (à adapter dans chaque nouvelle application) : carte verrouillée par empreinte, `node --check` avant
chaque commit, aucune clé `service_role` ni mot de passe ni `.env` dans le dépôt, études exécutées sur le serveur et jamais dans une
boucle du navigateur.
