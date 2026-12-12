# 02 — Modèle CRM : fonctionnel et données

Sources : `supabase/schema.sql`, `002_documents_visites.sql`, `003_position_fiches.sql`, `004_moteur.sql`, `005_suppression_fiches.sql`,
`006_v2_crm_sourcing.sql`, `007_etudes_serveur.sql`, `js/config.js`, `js/services/prospects.js`, `js/services/pipeline.js`.

## 1. Vue d'ensemble des entités

```mermaid
erDiagram
  profiles ||--o{ prospects : "responsable_id"
  prospects ||--o{ contacts : "prospect_id"
  prospects ||--o{ exchanges : "prospect_id"
  prospects ||--o{ documents : "prospect_id"
  exchanges ||--o{ documents : "exchange_id"
  prospects ||--o{ evenements : "journal (trigger)"
  secteurs ||--o{ objectifs : ""
  secteurs ||--o{ prospects : "secteur_id"
  objectifs ||--o{ prospects : "objectif_id"
  prospects ||--o| sites : "dossier gagné → site du réseau"
  lieux ||--o{ prospects : "lieu_id (origine)"
  etudes ||--o{ etude_lieux : ""
  lieux ||--o{ etude_lieux : ""
  lieux ||--o{ lieu_acteurs : ""
  acteurs ||--o{ lieu_acteurs : ""
  acteurs ||--o{ contacts : "acteur_id"
```

Légende de réutilisation : **G** générique · **C** générique configurable · **S** spécifique GRAFFAGNINO · **R** à reconstruire selon le métier.

| Table | Rôle | Statut | Migration |
|---|---|---|---|
| `profiles` | Utilisateurs de l'application (lié à `auth.users`), rôle `admin` / `user`, actif | **G** | `schema.sql` |
| `prospects` | Le **dossier commercial** (organisation prospectée + opportunité) | **C** (colonnes génériques + colonnes métier) | `schema.sql`, 003, 004, 006 |
| `contacts` | Interlocuteurs multiples d'un dossier, rôle, pouvoir, intérêt, contact principal | **C** | 006 |
| `exchanges` | Historique des interactions (appel, email, rdv, visite, note, proposition), géolocalisation facultative | **G** | `schema.sql`, 002, 006 |
| `evenements` | Journal automatique, inaltérable par l'API | **G** | 006 |
| `documents` + bucket `documents` | Fichiers privés d'un dossier, rattachables à un échange | **G** | 002, 005 |
| `parametres` | Réglages clé / valeur JSON : `schema_version`, `seuils`, `moteur` | **G** | 004, 006, 007 |
| `secteurs`, `objectifs` | Territoires commerciaux et objectifs chiffrés | **C** | 006 |
| `sites` | Réseau installé (laboratoires, distributeurs) | **S** | 006 |
| `lieux`, `etudes`, `etude_lieux` | Référentiel des cibles détectées, études (file serveur), évaluation par étude | **C** pour le mécanisme, **R** pour le contenu | 006, 007 |
| `acteurs`, `lieu_acteurs` | Sociétés / collectivités liées à une cible, avec rôle et **certitude** | **C** | 006 |
| `concurrents` | Concurrents géolocalisés | **S** | 006 |

Aucune **vue** SQL n'est définie dans le dépôt. Les fonctions et triggers sont décrits en section 5.

## 2. Le dossier commercial (`prospects`)

Un dossier = une organisation (ici, un emplacement) suivie dans le pipeline. Colonnes regroupées par usage :

| Groupe | Colonnes | Statut |
|---|---|---|
| Identité | `id`, `nom` (obligatoire), `adresse`, `commune`, `lat`, `lon`, `notes` | **G** |
| Pipeline | `statut`, `statut_depuis`, `statut_avant_abandon`, `statut_v1` (historique de migration) | **C** |
| Suivi | `responsable_id`, `prochaine_action`, `date_relance` | **G** |
| Pause | `bloque`, `blocage_raison`, `blocage_precision`, `reexamen_le` | **G** |
| Abandon | `motif_abandon` (obligatoire si `abandonne`, contrainte `prospects_abandon_motif`), `motif_abandon_precision` | **G** (motifs configurables) |
| Jalons | `date_accord`, `date_accord_estimee`, `date_signature`, `date_installation` (remplis automatiquement par trigger) | **C** |
| Conditions de l'accord | `modele_eco`, `montant`, `montant_unite`, `duree_mois`, `conditions_particulieres` | **C** |
| Rattachements | `secteur_id`, `objectif_id`, `zone_id` (zone de la carte), `lieu_id` (cible d'origine), `typologie` | **C** / `zone_id` **S** |
| Métier GRAFFAGNINO | `electricite`, `emplacement_precis`, `analyse`, `analyse_entree`, `terrain_acces`, `terrain_visibilite`, `terrain_attractivite` | **S** |
| Hérités de la V1 (non affichés comme source principale) | `proprietaire_nom`, `proprietaire_type`, `decideur_nom`, `decideur_fonction`, `telephone`, `email` | À ne pas reprendre (remplacés par `contacts`) |

Normalisation côté navigateur : `js/data/supabase-repository.js` convertit les textes nuls en `''` (liste `TEXTES`) et les valeurs vides
en `null` pour les dates, identifiants et nombres (liste `NULLABLES`). **À mettre à jour à chaque nouvelle colonne.**

## 3. Pipeline commercial

Défini dans `js/config.js` (`GA.STATUTS`) **et** dans la contrainte `prospects_statut_check` (`006_v2_crm_sourcing.sql`).
Les deux doivent rester identiques.

| Ordre | Clé | Libellé | Ouvert |
|---|---|---|---|
| 1 | `repere` | À découvrir | oui |
| 2 | `qualifie` | Qualifié | oui |
| 3 | `interlocuteur` | Contact identifié | oui |
| 4 | `discussion` | Échange en cours | oui |
| 5 | `negociation` | Négociation ouverte | oui |
| 6 | `accord` | Accord obtenu | oui |
| 7 | `signe` | Signé | oui |
| 8 | `installe` | Installé (gagné, terminal) | non |
| 9 | `abandonne` | Sans suite (perdu, motif obligatoire) | non |

```mermaid
stateDiagram-v2
  [*] --> repere
  repere --> qualifie
  qualifie --> interlocuteur
  interlocuteur --> discussion
  discussion --> negociation
  negociation --> accord
  accord --> signe
  signe --> installe
  installe --> [*]
  repere --> abandonne
  qualifie --> abandonne
  interlocuteur --> abandonne
  discussion --> abandonne
  negociation --> abandonne
  accord --> abandonne
  signe --> abandonne
  abandonne --> repere : rouvrir (motif effacé)
```

Règles (fichier `js/services/pipeline.js`, `manques()` ; appliquées par `GA.svc.changerEtape`) :

- étape 2 et au-delà : le dossier est positionné (coordonnées) ou rattaché à une zone — **S**, à remplacer par la règle du métier ;
- étape 3 et au-delà : au moins un contact avec téléphone ou e-mail — **G** ;
- étape 4 et au-delà : un contact principal désigné — **G** ;
- `abandonne` : aucune condition, mais motif obligatoire (contrainte SQL + fenêtre d'abandon).

Actions sur un dossier (`js/services/prospects.js`) : `changerEtape`, `abandonner(p, motif, precision)`, `rouvrir`,
`bloquer(p, raison, precision, reexamen)`, `debloquer`, `transmettre(p, userId, note)` (note obligatoire, tracée en échange),
`installer(p, site)` (passage à gagné + création d'un site : **S**).

Repères d'aide à la décision (jamais additionnés, `pipeline.js`) :

- `avancement(p)` : dossier « avancé » si échange en cours ou plus, contact principal intéressé, avec pouvoir, et pas en pause ; sinon,
  liste de la **prochaine chose à obtenir** ;
- `categorie(p)` : `belle` (Belle opportunité), `developper` (À développer), `decouvrir` (À découvrir) ;
- `progression(p)` : 8 jalons réels (Repéré, Décideur trouvé, Premier échange, Intérêt exprimé, Négociation…), qui avancent dès qu'un
  fait est acquis ;
- `potentiel(p)` / `potentielInfo(p)` : score géographique du moteur — **S** ; un potentiel non mesuré n'est jamais présenté comme faible ;
- `rangSignature(p)` : tri « le plus proche de la signature » (étape, pause, intérêt du contact principal, potentiel).

Relances (`pipeline.js`) : `sansAction` (aucune prochaine action), `enRetard` (date de relance passée, hors pause),
`aReexaminer` (date de reprise atteinte), `immobile` (dossier ouvert sans mise à jour depuis `seuils.immobile_jours`).

## 4. Contacts (`contacts`)

| Champ | Valeurs (`js/config.js`) | Statut |
|---|---|---|
| `role` | `decideur`, `proprietaire`, `exploitant`, `gestionnaire`, `directeur`, `immobilier`, `collectivite`, `autre` | **C** (liste à adapter au métier ; aussi dans la contrainte SQL) |
| `pouvoir` | `decideur`, `prescripteur`, `sans_pouvoir`, `a_confirmer` | **G** |
| `interet` | `non_exprime`, `reserve`, `interesse`, `tres_interesse` | **G** |
| `principal` | un seul par dossier (index unique `contacts_un_principal`) | **G** |
| `source`, `acteur_id` | origine de l'information (saisie, sourcing…) et lien vers la société identifiée | **G** |

Un contact doit avoir un nom **ou** une entreprise (contrainte). Toute création, modification ou suppression est journalisée.

## 5. Fonctions et triggers

| Objet | Rôle | Fichier |
|---|---|---|
| `is_admin()`, `is_active()` | Fonctions `security definer` utilisées par toutes les policies | `schema.sql` |
| `handle_new_user()` + trigger `on_auth_user_created` | Crée le profil à la création d'un compte Supabase Auth | `schema.sql` |
| `touch_prospect()` | Met à jour `prospects.updated_at` (aussi lors d'un nouvel échange) | `schema.sql` |
| `guard_prospect()` | Un non-administrateur devient responsable de ce qu'il crée ; seul le responsable ou un administrateur peut transmettre, à un utilisateur actif | `schema.sql`, redéfini en 006 |
| `guard_last_admin()` | Interdit de retirer le dernier administrateur actif | `schema.sql` |
| `prospect_v2_avant()` | `statut_depuis`, `statut_avant_abandon`, effacement du motif à la réouverture, dates de jalons, nettoyage de la pause | 006 |
| `journal()` | Écriture dans `evenements` (non exécutable par l'API) | 006 |
| `prospect_v2_journal()`, `contact_v2_journal()`, `exchange_v2_journal()` | Journal : création, statut, responsable, pause, conditions, rattachement, jalons, contacts, propositions | 006 |

Types d'événements écrits : `creation`, `statut`, `responsable`, `blocage`, `deblocage`, `conditions`, `rattachement`, `jalons`,
`contact_ajout`, `contact_modif`, `contact_suppr`, `proposition`, `migration`.

## 6. Interactions (`exchanges`)

Types : `sms`, `appel`, `email`, `rdv`, `visite`, `note`, `proposition` (contrainte `exchanges_type_check`, liste `GA.TYPES_ECHANGE`).
Le type `sms` est ajouté par `supabase/008_echange_sms.sql` ; tant que `schema_version` est inférieure à 8, `js/app.js` le retire de
la liste proposée (l'interface ne propose jamais une valeur que la base refuserait).
Champs : `date`, `commentaire` (obligatoire), `auteur_id`, position GPS facultative (`lat`, `lon`, `precision_m`, saisie par la visite terrain).
Un échange met à jour `prospects.updated_at` ; une proposition est journalisée.

## 7. Paramètres (`parametres`)

| Clé | Contenu | Écrit par |
|---|---|---|
| `schema_version` | Version du schéma (8 après la migration 008) ; l'application exige au moins 6, les études au moins 7, le SMS au moins 8 | migrations |
| `seuils` | `potentiel_eleve`, `immobile_jours`, `relance_jours`, `reexamen_jours` | Administration › Réglages |
| `moteur` | Réglages du moteur de score géographique (`js/services/moteur.js`, `setReglages`) | Administration › Réglages (`js/ui/admin-view.js`) (**S**) |

Lecture par tous les comptes actifs, écriture par les administrateurs.

## 8. Ciblage et sourcing (mécanisme générique, contenu spécifique)

- `lieux` : référentiel dédoublonné des **cibles** détectées (clé unique `cle` = source + identifiant), niveau de preuve A à D,
  `sources` (JSON), `infos` (JSON).
- `etudes` : une recherche ou un enrichissement, exécuté par le worker ; `params` (JSON libre), `statut`
  (`en_attente`, `en_cours`, `terminee`, `pause`, `echec`), `progression`, `etat` (point de reprise), `synthese`, bail et essais.
- `etude_lieux` : évaluation d'une cible dans une étude, `prescore`, `evaluation` (JSON libre), **décision humaine**
  (`retenu`, `attente`, `ecarte` + motif).
- `acteurs` / `lieu_acteurs` : sociétés liées à une cible, avec rôle et **certitude** (`verifie`, `probable`, `hypothese`) et source.
- Passage au CRM : **toujours une décision de l'utilisateur** (`GA.sourcing.creerDossier`, `js/services/sourcing.js`) qui crée le
  dossier, rattache `lieu_id`, copie l'évaluation dans `analyse_entree` et crée les contacts à partir des acteurs identifiés.

Pour un autre métier, ce schéma s'utilise tel quel : une « cible » peut être une entreprise (clé = SIREN) plutôt qu'un lieu.
Les colonnes `lat` / `lon` de `lieux` sont cependant **obligatoires** : à rendre facultatives si les cibles ne sont pas géolocalisées
(voir `09-EXEMPLE-NOWEL-RH.md`).
