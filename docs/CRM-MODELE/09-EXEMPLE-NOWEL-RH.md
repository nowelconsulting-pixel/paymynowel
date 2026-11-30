# 09 — Exemple d'adaptation : Nowel RH

Métier : prospection B2B de PME françaises, en priorité de 10 à 50 salariés, pour vendre l'externalisation de la paie.
Ce document montre comment le socle GRAFFAGNINO s'adapte, **sans développer l'application**. Chaque élément est classé :
**Existant** (présent dans GRAFFAGNINO, reprendre), **Configurable** (présent, à paramétrer), **À développer**.

## 1. Correspondance des concepts

| GRAFFAGNINO | Nowel RH | Statut |
|---|---|---|
| Dossier `prospects` = un emplacement | Dossier = une entreprise prospectée (identifiée par son SIREN) | **Configurable** (colonnes à ajouter) |
| Contacts : propriétaire, exploitant, gestionnaire… | Contacts : dirigeant, RAF, DRH, responsable paie, expert-comptable | **Configurable** |
| Pipeline jusqu'à « Installé » | Pipeline jusqu'à « Client » | **Configurable** |
| Conditions de l'accord (redevance, durée) | Conditions du contrat (prix par bulletin, nombre de bulletins, date de démarrage) | **Configurable** (réutiliser `modele_eco`, `montant`, `montant_unite`, `duree_mois` ou ajouter des colonnes) |
| Études d'implantation, exploration de zones | Recherche d'entreprises cibles par critères, enrichissement en masse | **Mécanisme existant, contenu à développer** |
| Score géographique (`moteur.js`) | Score d'opportunité paie | **À développer** |
| Carte, zones, foncier, concurrents, distributeurs | Sans objet | **Ne pas reprendre** |
| Visite terrain avec GPS | Rendez-vous sur place (facultatif) | **Existant** (`visite-view.js`, retirer la zone la plus proche) |

## 2. Entreprises prospects

| Information | Source | Statut |
|---|---|---|
| Raison sociale, adresse, commune | Saisie, ou API Recherche d'entreprises | **Existant** (`prospects.nom`, `adresse`, `commune`) |
| SIREN, SIRET du siège | API Recherche d'entreprises (`js/services/entreprises.js` l'utilise déjà) | **À développer** (colonne `siren`, unicité par entreprise) |
| Code NAF et libellé | Idem ; libellés de sections dans `GA.NAF_SECTIONS` | **Configurable** (colonne `naf`) |
| Tranche d'effectif salarié | Idem ; codes INSEE déjà décodés dans `GA.TRANCHES_EFFECTIF` (codes `11` = 10–19, `12` = 20–49 salariés) | **Configurable** (colonne `tranche_effectif`) |
| Convention collective (IDCC) | À vérifier : disponibilité dans l'API Recherche d'entreprises | **À développer** |
| Dirigeants publics | Idem (`sourcing.js`, `identifierActeurs`, montre comment les lire) | **Existant** (principe) |
| Effectif exact, nombre de bulletins mensuels | Déclaration du prospect | **À développer** (colonne `nb_bulletins`) |

Les colonnes `zone_id`, `lat`, `lon`, `typologie`, `analyse`, `terrain_*`, `electricite`, `emplacement_precis` sont inutiles.

## 3. Contacts

`GA.ROLES_CONTACT` et la contrainte `contacts.role` deviennent par exemple :
`dirigeant`, `raf` (responsable administratif et financier), `drh`, `responsable_paie`, `expert_comptable`, `assistant_direction`, `autre`.

Sont réutilisés tels quels : `pouvoir` (décideur, prescripteur — l'expert-comptable est souvent prescripteur —, sans pouvoir, à confirmer),
`interet`, contact principal unique, journal des modifications, mode appel (`appel.js`) et e-mail depuis la fiche. **Existant.**

## 4. Qualification du besoin et organisation de la paie

**À développer** : une section « Paie actuelle » dans la fiche (colonnes de `prospects`, ou table liée si l'historique compte).

| Champ proposé | Valeurs |
|---|---|
| `paie_organisation` | internalisée, expert-comptable, autre prestataire, inconnue |
| `paie_logiciel` | texte libre |
| `paie_prestataire` | texte libre |
| `paie_echeance_contrat` | date (fin d'engagement du prestataire actuel : moment idéal pour revenir) |
| `paie_irritants` | liste à choix multiples (retards, erreurs, coût, charge interne, réglementation) |
| `paie_complexite` | simple, moyenne, forte (temps partiel, primes, multi-conventions) |

La date d'échéance alimente naturellement `date_relance` et la mise en pause avec date de reprise (`bloque`, `reexamen_le`) : **Existant**.

## 5. Opportunités commerciales

Dans GRAFFAGNINO, un dossier porte une seule opportunité. Pour Nowel RH, une même entreprise peut redevenir prospect après une perte, ou
ajouter un service (paie, puis déclarations, puis RH). Deux options :

- **Simple (configurable)** : garder une opportunité par dossier ; à la perte, `abandonne` puis « rouvrir » plus tard (**Existant**).
- **Complète (à développer)** : table `opportunites` (`prospect_id`, `offre`, `statut`, `montant`, `date_signature`…), avec ses propres
  policies (calquées sur `contacts`) et son journal ; déplacer le pipeline de `prospects` vers `opportunites`. Plus lourd : toutes les vues
  du pipeline lisent aujourd'hui `prospects.statut`.

## 6. Pipeline adapté

| Ordre | Clé proposée | Libellé | Condition d'entrée proposée |
|---|---|---|---|
| 1 | `a_qualifier` | À qualifier | — |
| 2 | `cible` | Cible confirmée | effectif et secteur renseignés |
| 3 | `contact` | Interlocuteur identifié | un contact avec téléphone ou e-mail (**règle existante**) |
| 4 | `echange` | Premier échange | contact principal désigné (**règle existante**) |
| 5 | `rdv` | Rendez-vous de découverte | organisation actuelle de la paie renseignée |
| 6 | `proposition` | Proposition envoyée | un échange de type `proposition` (**type existant**) |
| 7 | `negociation` | Négociation | — |
| 8 | `client` | Client (gagné) | date de démarrage |
| 9 | `perdu` | Sans suite (motif obligatoire) | — |

Motifs de perte proposés (`GA.MOTIFS_ABANDON`) : satisfait du prestataire actuel, prix, engagement en cours, paie gardée en interne,
injoignable, hors cible, autre. Raisons de pause (`GA.RAISONS_BLOCAGE`) : engagement en cours jusqu'à une date, décision reportée,
interlocuteur absent, autre.

À modifier : `GA.STATUTS`, contrainte `prospects_statut_check`, `GA.pipe.manques()` (retirer « positionner l'emplacement »),
`GA.pipe.progression()` (jalons), trigger `prospect_v2_avant()` (dates de jalons liées à `accord` / `signe` / `installe` à renommer).

## 7. Relances et rendez-vous

| Besoin | Statut |
|---|---|
| Prochaine action + date de relance, écran « À faire », badge | **Existant** |
| Mode appel avec résultat en un geste (absent, à rappeler, intéressé, rendez-vous obtenu) | **Existant** (`appel.js`) |
| Rendez-vous noté comme échange `rdv`, avec date et heure dans le commentaire | **Existant** |
| Agenda des rendez-vous à venir, invitation calendrier | **À développer** |
| Séquences de relance (J+3, J+10) | **À développer** (les seuils `relance_jours` existent dans `parametres.seuils`) |

## 8. Historique commercial

Échanges, journal automatique (étapes, contacts, conditions, transmissions), documents (propositions, contrats signés) :
**Existant**, sans adaptation, sauf les catégories de documents (`photo`, `plan`, `convention`, `autre` → par exemple `proposition`,
`contrat`, `autre`).

## 9. Scoring et priorisation

**À développer**, en reprenant le principe du modèle : plusieurs dimensions séparées, chacune avec sa certitude, sans note unique.

| Dimension | Exemples de signaux | Source |
|---|---|---|
| Adéquation à la cible | tranche d'effectif 10–49, secteur, forme juridique | SIRENE (vérifié) |
| Complexité de la paie | convention collective, temps partiels, saisonnalité | déclaratif ou IDCC (probable) |
| Moment favorable | création récente, croissance d'effectif, échéance du contrat actuel, changement de dirigeant | SIRENE, saisie |
| Accès au décideur | dirigeant identifié, contact principal décideur | fiche (existant) |
| Qualité des informations | part des champs vérifiés | calcul (le modèle `information` de `exploration.js` peut servir d'exemple) |

Priorisation : `GA.pipe.rangSignature()` et l'action du moment (`elan.js`) restent valables ; remplacer `potentiel()` par le score d'adéquation.

## 10. Recherche de prospects

| Besoin | Statut |
|---|---|
| Recherche d'entreprises autour d'un point | **Existant** (`entreprises.js`, `near`) |
| Recherche par critères (NAF, tranche d'effectif, département) | **À développer** ; paramètres de l'API Recherche d'entreprises à vérifier dans sa documentation |
| Import d'une liste (CSV / Excel) | **À développer** |
| Recherche en masse en arrière-plan, reprise après interruption | **Mécanisme existant** (`etudes` + worker) ; nouveau `pas()` à écrire |
| Référentiel dédoublonné des cibles | **Existant** : table `lieux` avec `cle = 'siren:<numéro>'` ; rendre `lat` / `lon` facultatifs (aujourd'hui `not null`) |
| Décision humaine avant création du dossier | **Existant** (`etude_lieux.decision`, logique de `creerDossier` à adapter) |

## 11. Cockpit Nowel RH

Reprendre la structure (`dashboard-view.js`) et remplacer les quatre indicateurs : entreprises ciblées, interlocuteurs joints,
rendez-vous de découverte réalisés, propositions envoyées ; « dernière avancée » et carnet de route inchangés dans leur principe.
**Configurable.**

## 12. Synthèse

| Domaine | Existant | Configurable | À développer |
|---|---|---|---|
| Comptes, rôles, sécurité | oui | — | — |
| Dossiers et contacts | oui | rôles, champs | SIREN, NAF, effectif, IDCC |
| Pipeline | mécanisme | étapes, motifs, conditions | — |
| Paie actuelle | — | — | section complète |
| Opportunités multiples | — | — | table `opportunites` (facultatif) |
| Relances, appel, historique, documents | oui | catégories | agenda, séquences |
| Recherche de prospects | autour d'un point, file serveur | — | critères, import, moteur `pas()` |
| Scoring | principe | — | dimensions Nowel RH |
| Cockpit et motivation | oui | indicateurs | — |
