# 03 — Inventaire des fonctionnalités et composants

Légende : **G** générique, reprendre tel quel · **C** générique mais configurable (listes, libellés, seuils) ·
**S** spécifique à GRAFFAGNINO (ne pas reprendre, ou seulement comme exemple) · **R** à reconstruire selon le métier.

## 1. Inventaire fichier par fichier

### Socle (à reprendre)

| Fichier | Fonction | Statut | Ce qu'il faut adapter |
|---|---|---|---|
| `index.html` | Coquille : connexion, menu, 6 sections, panneau, modales, ordre des scripts | **C** | Titre, libellés du menu, sections et scripts des modules métier |
| `css/app.css` | Tout le style, jetons de design `:root` (couleurs, rayons, ombres, polices), mobile | **C** | Jetons de couleur et polices ; retirer les styles des modules supprimés |
| `js/config.js` | Configuration et référentiels | **C** | Tout le contenu métier (voir section 3) |
| `js/data/supabase-repository.js` | Accès aux données, auth, documents, méthodes génériques | **G** | Listes `TEXTES` et `NULLABLES` (colonnes du dossier) |
| `js/data/repository.js` | Création du client Supabase | **G** | Rien |
| `js/app.js` | Démarrage, routes, `GA.store`, rechargement | **C** | Routes, tables chargées dans `reload()`, lien de l'écran de mise à jour |
| `js/services/auth.js` | Connexion e-mail / mot de passe | **G** | Rien |
| `js/services/permissions.js` | Droits côté interface (miroir de la RLS) | **G** | Rien, sauf nouveaux droits |
| `js/services/prospects.js` (`GA.svc`) | Dossiers, étapes, abandon, pause, transmission, contacts, échanges, documents, utilisateurs, référentiels | **C** | `createProspect` (champs par défaut), `installer` (**S**, à remplacer par la conversion du métier) |
| `js/services/pipeline.js` (`GA.pipe`) | Conditions d'entrée, avancement, catégories, progression, relances, tri | **C** | Règle « positionner l'emplacement » (**S**), jalons de `progression`, `potentiel` (**S**) |
| `js/services/export-xlsx.js` | Export Excel sans bibliothèque | **C** | Colonnes exportées |
| `js/services/images.js` | Réduction des photos avant envoi | **G** | Rien |
| `js/services/entreprises.js` | Recherche d'entreprises SIRENE autour d'un point (`near`), conversion en dossier | **C** | Recherche par critères (NAF, effectif, département) à ajouter si besoin |
| `js/ui/dom.js` (`GA.ui`) | Échappement, formats, notifications, `run`, `modal`, `confirmBox` | **G** | `zoneChip`, `zoneOptions` (**S**) |
| `js/ui/login.js` | Page de connexion | **C** | Nom et logo |
| `js/ui/record-panel.js` | Fiche latérale : enregistrement automatique, échanges, navigation entre fiches | **C** | Champs affichés |
| `js/ui/pipeline-ui.js` | Barre d'étapes, contacts, conditions, jalons, journal, fenêtres d'action | **C** | Libellés des conditions et jalons |
| `js/ui/crm-view.js` | Pipeline en tableau ou Kanban, filtres, création rapide | **C** | Colonnes et filtres métier (zone, typologie) |
| `js/ui/relances-view.js` | « À faire » : en retard, aujourd'hui, 7 jours, sans relance ; Fait / Reporter | **G** | Rien |
| `js/ui/dashboard-view.js` | Cockpit : objectif, action du moment, opportunités, « Le réseau prend forme », carnet de route | **C** | Indicateurs (`emplacements`, `visites`…), objectif |
| `js/ui/briefing.js` | Briefing du jour en 3 à 5 cartes, à partir des données réelles | **C** | Textes |
| `js/ui/appel.js` | Mode appel : préparer, appeler, noter le résultat en un geste, enchaîner | **G** | Script d'e-mail proposé (texte GRAFFAGNINO) |
| `js/ui/elan.js` | Action du moment, victoires, célébrations, reprise de la tâche interrompue | **C** | Libellés des victoires |
| `js/ui/visite-view.js` | Visite terrain mobile : GPS, fiche la plus proche, compte rendu, photos | **C** | Utile si le métier se déplace (rendez-vous chez le client) |
| `js/ui/documents-view.js` | Photos et documents privés d'une fiche | **G** | Catégories (`photo`, `plan`, `convention`, `autre`) |
| `js/ui/admin-view.js` | Utilisateurs, réseau, objectifs, concurrents, réglages | **C** | Retirer « réseau » et « concurrents » (**S**) |
| `js/ui/entreprises-view.js` | Fenêtre « Entreprises de la zone » (SIRENE) → création de fiche pré-remplie | **C** | Point de départ : zone de la carte (**S**) |

### Mécanismes génériques à contenu spécifique (reprendre le mécanisme, réécrire le contenu)

| Fichier | Mécanisme réutilisable | Contenu spécifique |
|---|---|---|
| `worker/etudes.mjs` | File d'attente, bail, essais, pause, reprise, chargement du code applicatif dans Node | Liste des fichiers chargés |
| `js/services/etude-moteur.js` | `pas(e)` / `progression(e)` : une étape courte et reprenable | Étapes OSM, carburants, pré-score (**S**) |
| `js/services/exploration-moteur.js` | Découpage en cellules, découverte mesurée, nouvel essai des blocs indisponibles | Recherche de micro-emplacements (**S**) |
| `netlify/functions/etudes-demarrer.mjs` | Vérification du jeton utilisateur puis déclenchement du worker | Constantes URL, clé publishable, dépôt |
| `.github/workflows/etudes.yml` | Exécution planifiée + manuelle, concurrence, secret | Rien |
| `js/ui/sourcing-view.js` | Liste des études avec statut, progression réelle, pause, reprise, suivi en direct | Assistant de lancement (typologies, rayon) (**S**) |
| `js/ui/exploration-view.js` | Liste classée par dimension, fiche « faits + certitude + prochaines vérifications », paliers de découverte | Carte, natures, dimensions (**S**) |
| `js/ui/radar.js` | Décider vite, une cible à la fois (garder, voir, passer) | Photo de rue, vocabulaire d'emplacement (**S**) |
| `js/services/sourcing.js` | Décision humaine sur une cible, identification d'acteurs avec certitude, `creerDossier` | Détection géographique, NAF d'exploitant (**S**) |

### Spécifique GRAFFAGNINO (ne pas reprendre)

| Fichier / dossier | Raison |
|---|---|
| `carte/carte.html`, `carte/carte.sha256`, `.github/workflows/verrou-carte.yml` | Carte d'étude des 57 zones (25/11/2026) et son verrou |
| `js/ui/map-view.js`, `js/ui/carte-ajouts.js`, `js/ui/carte-crm.js` | Dialogue avec la carte verrouillée (reprendre seulement l'idée d'un calque « mes dossiers » si le métier a une carte) |
| `js/data/zones.js`, `data/zones-v2.json` | Zones de la carte |
| `js/services/moteur.js`, `js/ui/score-view.js`, `js/ui/opportunites-view.js` | Barème de score d'emplacement (habitants, flux, soirée…) |
| `js/services/exploration.js` | Micro-emplacements (parkings, enseignes, PLU, parcelles) |
| `js/ui/foncier-view.js` | Propriétaires fonciers (cadastre) |
| `data/` (sauf idée), `tools/make_*.py` | Données publiques géographiques préparées pour le Val-d'Oise |
| `graffagnino-prospection.html` | Fichier généré (à régénérer, jamais à copier) |

## 2. Fonctionnalités, par domaine

### Gestion commerciale

| Fonctionnalité | Où | Statut |
|---|---|---|
| Organisations prospectées | `prospects` (un dossier = une organisation + une opportunité) | **C** — voir note ci-dessous |
| Contacts multiples par organisation, contact principal | `contacts`, `pipeline-ui.js` | **G** |
| Fonctions et rôles des interlocuteurs | `contacts.role`, `contacts.fonction`, `GA.ROLES_CONTACT` | **C** |
| Pouvoir de décision, intérêt exprimé | `contacts.pouvoir`, `contacts.interet` | **G** |
| Qualification | Étape `qualifie`, `avancement()`, `categorie()` | **C** |
| Pipeline configurable | `GA.STATUTS` + contrainte SQL | **C** (deux endroits à garder alignés) |
| Conditions d'entrée d'étape | `GA.pipe.manques()` | **C** |
| Historique des interactions | `exchanges`, `record-panel.js` | **G** |
| Comptes rendus et notes | `exchanges.type = 'note'`, `prospects.notes` | **G** |
| Prochaine action et relance | `prochaine_action`, `date_relance`, `relances-view.js` | **G** |
| Mise en pause avec date de reprise | `bloque`, `reexamen_le`, `GA.RAISONS_BLOCAGE` | **C** |
| Motifs d'abandon obligatoires | `motif_abandon`, `GA.MOTIFS_ABANDON` | **C** |
| Transmission d'un dossier | `GA.svc.transmettre` + trigger de garde | **G** |
| Conversion en affaire gagnée | Étapes `signe` / `installe`, `GA.svc.installer` | **R** (installer un distributeur est spécifique) |
| Conditions de l'accord | `modele_eco`, `montant`, `montant_unite`, `duree_mois` | **C** |
| Documents et photos | `documents`, bucket privé, liens temporaires | **G** |
| Journal inaltérable | `evenements` + triggers | **G** |
| Export Excel | `export-xlsx.js` | **C** |

Note : le modèle confond **organisation** et **opportunité** dans une seule table (`prospects`). C'est suffisant tant qu'une
organisation n'a qu'une affaire à la fois. Pour un métier où une même entreprise peut avoir plusieurs affaires successives,
il faut ajouter une table `opportunites` (**R**, voir `09-EXEMPLE-NOWEL-RH.md`).

### Pilotage commercial

| Fonctionnalité | Où | Statut |
|---|---|---|
| Cockpit | `dashboard-view.js` | **C** |
| Indicateurs cumulés non culpabilisants | « Le réseau prend forme » (`dashboard-view.js`, `reseauChiffres`) | **C** |
| Dernière avancée | `dashboard-view.js`, `derniereAvancee` | **C** |
| Briefing commercial | `briefing.js` | **C** |
| Action du moment / priorisation | `elan.js`, `meilleuresActions` ; `pipeline.js`, `rangSignature` | **C** |
| Suivi des opportunités | Kanban et tableau (`crm-view.js`), carte « Opportunités CRM » (**S**) | **C** |
| Historique des avancées | Carnet de route (`dashboard-view.js`, `premieresFois`) | **C** |
| Tâches | Pas de table de tâches : la « tâche » est la prochaine action + date de relance du dossier | **R** si plusieurs tâches par dossier |
| Objectifs et secteurs | `objectifs`, `secteurs`, Administration | **C** |

### Recherche et prospection

| Fonctionnalité | Où | Statut |
|---|---|---|
| Import de données (fichier CSV / Excel) | Absent | **R** |
| Recherche d'entreprises (SIRENE) | `entreprises.js`, `entreprises-view.js` (autour d'un point) | **C** |
| Enrichissement (dirigeants, NAF, effectif) | `entreprises.js`, `sourcing.js` (`identifierActeurs`) | **C** |
| Détection de signaux | `sourcing.js`, `exploration.js` (géographiques) | **R** |
| Qualification automatisée / scoring | `moteur.js` (géographique), `sourcing.js` (`prescore`) | **R** (le principe « dimensions séparées + certitude » est **G**) |
| Sources et fiabilité | `lieux.niveau_preuve`, `lieu_acteurs.certitude`, faits « vérifié / probable / estimé / inconnu » | **G** (principe et colonnes) |
| Traitements asynchrones | Worker + file `etudes` | **G** (mécanisme) |
| Sauvegarde progressive et reprise | `etudes.etat`, bail, `upsert` | **G** |
| Décision humaine avant CRM | `etude_lieux.decision`, `creerDossier` | **G** |

### Expérience utilisateur

| Fonctionnalité | Où | Statut |
|---|---|---|
| Menus : Cockpit, Carte, Trouver, Pipeline, À faire, Administration | `index.html`, `app.js` | **C** |
| Fiche latérale avec enregistrement automatique | `record-panel.js` | **G** |
| Recherche et filtres | `crm-view.js` | **C** |
| Mobile (barre basse, fiches compactes, visite terrain) | `css/app.css` (`@media (max-width:760px)`), `visite-view.js` | **G** |
| Notifications | `GA.ui.toast`, badge « À faire » (`relancesView.badge`) | **G** |
| Célébrations et paliers | `elan.js` (`levelup`, `celebrer`), paliers de découverte (`exploration-view.js`) | **C** |
| Mode appel | `appel.js` | **G** |

## 3. Ce qu'il faut paramétrer plutôt que coder en dur

Déjà paramétré (dans `js/config.js` ou `parametres`) :
`GA.STATUTS`, `GA.MOTIFS_ABANDON`, `GA.RAISONS_BLOCAGE`, `GA.ROLES_CONTACT`, `GA.POUVOIRS`, `GA.INTERETS`, `GA.MODELES_ECO`,
`GA.UNITES_MONTANT`, `GA.TYPES_ECHANGE`, `GA.ROLES`, `GA.TRANCHES_EFFECTIF`, `GA.NAF_SECTIONS`, `parametres.seuils`.

Encore codé en dur (à extraire dans une nouvelle application) :

| Élément | Où |
|---|---|
| Nom de l'application, « GRAFFAGNINO » dans l'écran de mise à jour et le logo | `index.html`, `js/app.js`, `js/ui/login.js` |
| Conditions d'entrée d'étape | `js/services/pipeline.js`, `manques()` |
| Jalons de progression d'un dossier | `js/services/pipeline.js`, `progression()` |
| Valeurs autorisées en base (`statut`, `role`, `type` d'échange, `categorie` de document) | contraintes `check` des migrations — à garder alignées avec `config.js` |
| Libellés des indicateurs du cockpit | `js/ui/dashboard-view.js` |
| Textes du mode appel (e-mail proposé) | `js/ui/appel.js` |
| Colonnes de l'export Excel | `js/services/export-xlsx.js` |
| Données initiales (laboratoire, secteur « Val-d'Oise », objectif) | `supabase/006_v2_crm_sourcing.sql`, section réseau |
