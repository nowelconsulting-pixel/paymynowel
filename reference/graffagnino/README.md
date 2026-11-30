# GRAFFAGNINO · Prospection

Outil de développement commercial des distributeurs GRAFFAGNINO : trouver les meilleurs emplacements (études de sourcing,
carte historique des 57 zones, moteur de score), identifier les interlocuteurs, organiser les actions et piloter les négociations
jusqu'à la signature puis l'installation.

- **En ligne :** https://grafftothemoon.netlify.app (Netlify, mise en ligne automatique à chaque push sur `main`).
- **Données et comptes :** Supabase (base PostgreSQL, Supabase Auth, règles de sécurité par ligne).
- **Code :** HTML, CSS et JavaScript, sans compilation. supabase-js est inclus dans `js/vendor/`.

## Réutiliser ce modèle pour une autre application

Le socle CRM (comptes, dossiers, contacts, pipeline, échanges, relances, journal, cockpit, traitements serveur) et la procédure pour
créer une nouvelle application à partir de lui sont documentés dans [`docs/CRM-MODELE/`](docs/CRM-MODELE/00-INDEX.md),
avec un guide et un prompt destinés à un agent IA, et l'exemple de Nowel RH.

## Comptes

Les comptes se créent dans Supabase : **Authentication → Users → Add user → Create new user**, avec **Auto Confirm User**.
Un profil « Utilisateur » est créé automatiquement ; un administrateur règle ensuite nom, fonction et rôle dans l'écran Administration.
L'inscription libre est désactivée dans Supabase.

## Installation de la base (une seule fois)

Dans Supabase, **SQL Editor → New query**, coller le contenu de `supabase/schema.sql`, puis **Run**.
Puis exécuter de la même façon `supabase/002_documents_visites.sql` (photos, documents, position GPS des visites)
`supabase/003_position_fiches.sql` (position des fiches sur la carte) et `supabase/004_moteur.sql` (score des emplacements, réglages du moteur) et `supabase/005_suppression_fiches.sql` (suppression par le responsable de la fiche),
puis `supabase/006_v2_crm_sourcing.sql` (V2 : pipeline commercial, interlocuteurs, journal, réseau, objectifs, sourcing).
006 sauvegarde d'abord les tables existantes dans le schéma `sauvegarde_v1`, convertit les anciens statuts sans perte et vérifie le résultat ;
il peut être relancé sans risque. Retour arrière : `supabase/006_retour_arriere.sql` (les nouvelles tables sont conservées).
Puis `supabase/007_etudes_serveur.sql` (exécution des études d'implantation sur le serveur ; voir « Études exécutées sur le serveur »),
puis `supabase/008_echange_sms.sql` (le SMS devient un type d'échange : « C'est fait » propose alors « SMS », avant l'appel).
Tant que 006 n'est pas exécuté, l'application affiche un écran « Mise à jour de la base nécessaire ».
Nommer ensuite le premier administrateur :

```sql
update public.profiles set role = 'admin' where email = 'email-de-l-administrateur@exemple.fr';
```

## Structure

```
index.html                    coquille de l'application (connexion + espaces)
carte/carte.html              carte verrouillée (empreinte dans carte/carte.sha256, vérifiée par Netlify et GitHub)
css/app.css                   style
js/config.js                  adresse et clé publique Supabase, référentiels : statuts, types, rôles, activités
js/data/zones.js              57 zones extraites de la carte (généré, lecture seule)
js/data/supabase-repository.js  accès aux données et à l'authentification Supabase
js/data/repository.js         création du client Supabase (GA.repo)
js/vendor/                    supabase-js 2.118.0 (MIT) et Leaflet 1.9.4 (BSD-2), copies des paquets npm officiels
data/parcelles-pm/            propriétaires personnes morales par commune (DGFiP, généré)
data/gares.json               gares SNCF et fréquentation (généré)
data/tmja.json                trafic du réseau routier national (généré)
data/carreaux/                population INSEE par carreau de 200 m, par département (généré)
data/bpe/                     équipements INSEE qui attirent du monde, par département (généré)
data/parkings.json            parkings publics (généré)
data/antennes-4g.json         antennes 4G / 5G des opérateurs (généré)
data/zones-v2.json            les 57 zones calculées avec le moteur v2 (généré)
js/services/auth.js           connexion (Supabase Auth)
js/services/permissions.js    droits administrateur / utilisateur
js/services/prospects.js      logique métier : dossiers, étapes, interlocuteurs, échanges, réseau, référentiels
js/services/pipeline.js       règles du pipeline : conditions d'étape, avancement, potentiel, matrice, alertes
js/services/sourcing.js       moteur de sourcing : détection, fusion, pré-score, dimensions, acteurs, passage au CRM
js/services/entreprises.js    entreprises autour d'une zone (API Recherche d'entreprises)
js/services/export-xlsx.js    export Excel (.xlsx) sans bibliothèque
js/services/images.js         réduction des photos avant envoi
js/ui/*.js                    écrans : connexion, carte, CRM, fiche, relances, tableau de bord, administration
js/ui/carte-ajouts.js         recherche, emplacements et fiches sur la carte (chargé dans le cadre de la carte)
js/app.js                     démarrage et navigation
supabase/schema.sql           tables, déclencheurs et règles de sécurité de la base
supabase/002_documents_visites.sql  documents, stockage privé, position GPS des échanges
supabase/003_position_fiches.sql    position des fiches
supabase/004_moteur.sql             score des fiches, évaluation terrain, réglages du moteur
supabase/006_v2_crm_sourcing.sql    V2 (sauvegarde, migration des statuts, contacts, journal, réseau, objectifs, sourcing)
supabase/006_retour_arriere.sql     retour aux statuts V1 si nécessaire
tools/make_zones.py           régénère js/data/zones.js depuis la carte
tools/bundle.py               produit la version en un seul fichier
tools/make_parcelles.py       régénère data/parcelles-pm/ depuis le fichier DGFiP
tools/make_carreaux.py, make_bpe.py, make_parkings.py, make_antennes.py, make_gares.py, make_tmja.py   données du moteur
```

L'interface n'accède aux données que par `GA.repo`. La clé publique Supabase de `js/config.js` est faite pour être visible : sans compte connecté et actif, les règles de sécurité de la base ne donnent accès à rien. La clé secrète (service_role) ne doit jamais apparaître dans le dépôt.

## Briefing et mode appel

- **Briefing** (en tête du Cockpit) : 3 à 5 cartes construites uniquement à partir des données réelles : relances dont c'est le jour
  (avec le dernier échange), dossiers en pause dont la reprise est arrivée, avancées des collègues depuis la dernière visite (journal),
  lieu d'étude pas encore examiné (« absent de l'étude précédente » seulement si c'est vrai, potentiel et qualité de l'information affichés),
  dossier avancé sans prochaine étape. Une décision par carte ; « Plus tard » retire la carte pour la journée.
  « Trouver qui décide » interroge SIRENE, le cadastre et la DGFiP et affiche chaque acteur avec son niveau de certitude.
- **Mode appel** (Cockpit, briefing, fiche, À faire) : contact et fiabilité de l'information, gros bouton d'appel (numéro copiable),
  SMS ou email préremplis, objectif de l'appel, accroche construite à partir du dossier (aucun chiffre inventé), objections fréquentes,
  derniers échanges. Résultat en un geste : pas de réponse (nouvel essai dans 2 jours, tentatives comptées), à rappeler, intéressé
  (intérêt noté sur le contact), rendez-vous obtenu (date, heure, lieu, fichier agenda, fiche de préparation). Tout s'écrit dans les
  échanges, les interlocuteurs et le dossier ; l'étape avance seulement si ses conditions sont remplies.
- **Série d'appels** : une proposition de 3 appels, les plus utiles d'abord (un dossier planifié plus tard n'est pas proposé avant sa date) ;
  on peut s'arrêter, choisir un autre contact ou reprendre plus tard.
- **Téléphone** : plein écran, gros boutons. **Ordinateur** : panneau à deux colonnes, préparation et résultat visibles ensemble.

## Carte : mode « Opportunités CRM »

- En haut de la carte, **Vue complète / Opportunités CRM**. Le mode CRM masque réellement les zones, les études, le réseau, le pilote et le panneau
  des zones (plans Leaflet masqués le temps du mode, rien n'est supprimé) ; seuls les dossiers CRM géolocalisés restent, dans leurs propres plans.
- **Filtres combinables** (comptes à jour) : action commerciale (à contacter, à relancer, rendez-vous, négociation, pause, sans prochaine action),
  étape, repère, potentiel (fort ≥ seuil, intermédiaire ≥ 45, faible, à mesurer — un potentiel non mesuré n'est jamais « faible »), typologie
  (celles présentes dans les données), responsable et non attribués.
- **Marqueurs** : couleur de l'étape, ★ signé, ✓ installé, anneau doré pour une belle opportunité, point tomate « à relancer », atténué « sans suite » ;
  regroupement des marqueurs proches (cliquer pour zoomer). Légende dans le panneau.
- **Fiche synthétique** au clic, tirée du CRM : ouvrir le dossier, itinéraire (Google Maps, Plans sur iPhone), ajouter à la tournée.
- **Tournée** : sélection, tracé, ordre estimé à vol d'oiseau depuis le laboratoire (plus proche voisin + 2-opt), itinéraire Google Maps (10 étapes),
  fiches ouvertes une à une. Les dossiers sans coordonnées sont listés à part. Aucune donnée n'est modifiée par les filtres.

## Radar de territoire, prochaine marche, Carnet de route

- **Radar** (Trouver › une étude › « Explorer en mode radar ») : un lieu à la fois, avec photo de rue Panoramax (ou vue aérienne IGN, signalée comme telle),
  3 faits du pré-score, potentiel, niveau de preuve. Garder (→), passer avec un motif facultatif (←), à voir sur place (↑) ; glisser la carte sur téléphone.
  Garder révèle qui décide (SIRENE, cadastre, DGFiP, commune), chaque acteur avec son niveau de certitude, puis « Créer le dossier ».
  Les décisions sont enregistrées dans l'étude ; la fin liste les lieux gardés et la tournée sur place avec itinéraires.
- **Prochaine marche** (fiche) : la mission du jalon suivant et son bouton (chercher le propriétaire, appeler, noter la proposition, signer, installer).
- **Carnet de route** (Cockpit) : avancées des 3 dernières semaines et grandes étapes datées du réseau, toutes tirées des données.
- **Signature** : une mini-carte place le nouveau site parmi les sites en service, à leurs positions réelles.

## Direction artistique « Four à bois » et moteur de motivation

- **Identité** : lumineuse et chaleureuse, comme une pizzeria artisanale soignée : fonds farine, vert basilic de la marque pour agir et avancer,
  croûte dorée pour la progression et les victoires, tomate en accent rare (à faire, fête) ; titres en Fraunces, texte en Inter.

- **Animations** courtes (apparition des vues, cartes, barres), désactivées si le système demande moins d'animations.
- **Progression par dossier** : 8 jalons réels (repéré, décideur trouvé, premier échange, intérêt exprimé, négociation, accord, signé, installé).
  Chaque fait acquis fait avancer la barre, animée depuis la dernière valeur vue (« +1 »).
- **Récompenses proportionnées** : notification pour un échange, bandeau « niveau franchi » pour un rendez-vous, une proposition ou une étape,
  écran de fête pour une signature ou une installation. **Jalons du réseau** (première action, premier décideur, premier rendez-vous, 10/50/100 actions,
  première signature, 2e distributeur…) : acquis pour toujours, jamais remis à zéro.
- **Reprise sans culpabilité** : après 3 jours sans visite, « Content de vous revoir » et la prochaine action utile ; aucune série perdue, aucun classement.
- **Appel → compte rendu** : un appel lancé depuis le Kanban ou la fiche ouvre, au retour dans l'application, le mode appel sur le résultat.
- **Découverte** : « À explorer » dans le Cockpit et « pépites » en tête de chaque étude (meilleurs lieux non explorés), « Trouver son décideur ».
- **Raccourcis** (ordinateur) : `/` chercher, `N` nouvelle fiche, `V` visite, `F` « c'est fait » sur la fiche ouverte.

## Expérience « cockpit de conquête »

- **Cockpit** (écran d'accueil) : mon objectif (signatures / cible, chemin vers la signature, prochaine étape importante), **mon action du moment**
  (la meilleure action à mener maintenant, calculée depuis le CRM, avec « C'est fait » et « Autre idée »), mes opportunités, mes victoires
  (avancées réelles des 3 dernières semaines), ma progression (actions utiles par jour, objectif hebdomadaire réglable, jours actifs sans pénalité),
  reprise du dernier dossier ouvert. La vue d'équipe détaillée est repliée en bas.
- **Actions utiles** comptées : appels, emails, rendez-vous, visites, propositions, étapes franchies, interlocuteurs ajoutés. Jamais le temps passé.
- **Vocabulaire** orienté action : À découvrir, Contact identifié, Échange en cours, Négociation ouverte, Accord obtenu, À relancer, En pause,
  Sans suite. Les informations délicates restent visibles, toujours avec une action possible.
- **Repère d'action** (trois niveaux) : Belle opportunité, À développer, À découvrir. Le potentiel géographique est affiché à part ;
  un potentiel non mesuré s'affiche « à mesurer », jamais comme un mauvais potentiel.
- **Célébrations** sobres : message d'encouragement à chaque étape franchie, écran de fête à la signature et à l'installation.
- **Design system** : Plus Jakarta Sans, vert forêt GRAFFAGNINO pour l'action, doré pour la progression ; barre d'onglets en bas sur téléphone.

## Pipeline commercial (V2)

Étapes : Repéré → Qualifié → Interlocuteur identifié → En discussion → Négociation → Accord → Signé → Installé, et Abandonné.
Signé et Installé sont distincts : un site ne rejoint le réseau (et ne pénalise ses voisins) qu'une fois installé.

- **Changer d'étape** passe par une fenêtre qui exige la prochaine action et propose une date de relance (modifiable).
  Conditions d'entrée : position ou zone dès « Qualifié », un contact joignable dès « Interlocuteur identifié », un contact principal dès « En discussion ».
- **Interlocuteurs :** plusieurs par dossier (fonction, entreprise, coordonnées, rôle, pouvoir de décision, intérêt), un seul principal.
- **Blocage :** raison + date de réexamen ; le dossier revient dans les relances à cette date. **Abandon :** motif obligatoire, dossier réouvrable.
- **Conditions :** modèle économique, montant, durée, électricité, emplacement précis ; échange de type « Proposition ». **Jalons :** accord, signature, installation.
- **Journal automatique** (base de données, non modifiable) distinct des échanges saisis : création, étapes, responsable, blocages, contacts, conditions.
- **Matrice de priorisation :** potentiel de l'emplacement (seuil 60 réglable) × avancement du dossier (en discussion ou au-delà, contact principal intéressé,
  avec pouvoir de décision, sans blocage) → À signer en priorité, Opportunité à saisir, À débloquer, En réserve. Les deux mesures ne sont jamais additionnées
  et l'application ne calcule aucune probabilité de signature.

## Tableau de bord, relances, export

- **Tableau de bord :** objectif commercial (signatures / cible, date repère informative), actions du jour (retards, blocages à réexaminer,
  dossiers sans prochaine action, immobiles, sans interlocuteur), matrice, pipeline par étape et motifs d'abandon, activité par responsable, zones, réseau.
- **Relances :** en retard, aujourd'hui, blocages à réexaminer, dossiers sans prochaine action, 7 prochains jours, sans date.
- **Export Excel :** dossiers, interlocuteurs, échanges, réseau et utilisateurs dans un classeur .xlsx, qui sert aussi de sauvegarde.

## Études d'implantation (Trouver)

Vocabulaire : un **emplacement** est un lieu géographique identifié par une étude, susceptible d'accueillir un distributeur ;
une **opportunité** est un dossier CRM, créé seulement quand une démarche commerciale est engagée (« Créer l'opportunité CRM »).
Un emplacement retenu dans une étude est dit « sélectionné ».

Une étude part d'un laboratoire (ou d'une adresse) et d'un rayon, et recherche les lieux candidats par typologie : supermarchés, stations-service,
gares, centres commerciaux, parkings, loisirs, hôtels.

1. **Détection :** OpenStreetMap (Overpass), prix des carburants (data.economie.gouv.fr, source officielle), gares SNCF et parkings BNLS (fichiers `data/`).
2. **Fusion** des doublons et **niveau de preuve** : A source officielle, B OpenStreetMap nommé, C OpenStreetMap sans nom, D hypothèse.
3. **Pré-score local** (habitants à 800 m 35, flux propre au lieu 30, commerces et services à 400 m 20, concurrence pizza à 1 km 15, puis malus réseau).
4. **Analyse complète** (moteur v2, distance par la route) des N meilleurs lieux livrables.
5. **Cinq dimensions séparées :** potentiel géographique, faisabilité logistique, technique, commerciale, qualité de l'information.

Chaque lieu peut être retenu, mis en attente ou écarté (motif), comparé à d'autres, affiché sur la carte. « Identifier les acteurs » cherche
l'exploitant (SIRENE), le propriétaire de la parcelle (cadastre + DGFiP personnes morales) et la commune, avec un niveau de certitude.
« Retenir et créer le dossier CRM » crée le dossier positionné, avec son analyse d'entrée et les acteurs comme interlocuteurs « à confirmer ».
Les études sont conservées : une nouvelle étude du même territoire signale les lieux nouveaux.

### Études exécutées sur le serveur

Une étude ne tourne plus dans le navigateur : « Lancer l'étude » l'enregistre **en attente**, et un worker serveur
(`worker/etudes.mjs`, exécuté par GitHub Actions, workflow `.github/workflows/etudes.yml`) la prend en charge. On peut fermer la page,
le navigateur ou le téléphone : l'étude continue jusqu'à son terme.

- **Statuts :** En attente, En cours, Terminée, En pause, Échec. La liste affiche le pourcentage réel, l'étape, les zones analysées (x / y),
  les emplacements détectés, l'heure de lancement et la dernière activité. Elle se rafraîchit toute seule toutes les 5 s, et au retour sur la page.
- **Étapes reprenables** (`js/services/etude-moteur.js`, même code de calcul que l'application) : recherche OpenStreetMap par carrés de 5 km,
  sources officielles, fusion des doublons, pré-score par lots de 50, puis analyse complète d'un emplacement à la fois.
  Après chaque étape, l'état de reprise, la progression et les résultats sont enregistrés en base.
- **Reprise :** un worker interrompu perd son bail au bout de 5 minutes, et le passage suivant reprend à l'étape suivante, sans doublon
  (clés uniques `lieux.cle` et `etude_lieux (etude_id, lieu_id)`).
- **Fiabilité :** une étude identique ne peut pas être lancée deux fois en même temps. Un carré OpenStreetMap indisponible est noté
  « indisponible » sans arrêter l'étude ; c'est distinct d'un carré interrogé sans résultat. Une erreur technique est réessayée 3 fois
  avant le statut Échec. Les résultats déjà obtenus sont toujours conservés, et « Reprendre » relance depuis le point d'arrêt.
- **Pause :** prise en compte à la fin de l'étape en cours.

Configuration (une seule fois, par le propriétaire du dépôt) :
1. Exécuter `supabase/007_etudes_serveur.sql`.
2. GitHub › Settings › Secrets and variables › Actions › **New repository secret** `SUPABASE_DB_URL` : la chaîne de connexion
   Supabase « Session pooler » (Connect › Session pooler), mot de passe de la base inclus. Elle n'est jamais écrite dans le dépôt.
3. Facultatif, pour un démarrage immédiat : Netlify › Site configuration › Environment variables › `GITHUB_DISPATCH_TOKEN`,
   un jeton GitHub à portée fine (dépôt graffagnino uniquement, permission « Actions : Read and write »).
   La fonction `netlify/functions/etudes-demarrer.mjs` (`/api/etudes/demarrer`) vérifie que l'appelant est connecté,
   puis déclenche le worker. Sans ce jeton, l'étude démarre au prochain passage planifié (toutes les 5 min ; GitHub peut le retarder de 5 à 15 min).

## Explorer une zone : les micro-emplacements

« Explorer cette zone » se lance depuis la fiche d'une zone sur la carte, depuis l'onglet Zones de Trouver, ou depuis la liste des études.
Comme un secteur dessiné sur la carte, l'exploration d'une zone est une étude exécutée sur le serveur (même moteur, mêmes règles,
même sauvegarde progressive, même reprise) : un carré de 1,4 km de côté couvrant le rayon de 700 m de la zone. Elle continue après un changement
de menu, la fermeture du navigateur ou une déconnexion. Une exploration de la zone en cours, ou de moins de 30 jours, est rouverte plutôt que relancée ;
« Relancer l'exploration » en crée une nouvelle et conserve la précédente. Les explorations faites avant le passage au serveur restent consultables.
Le moteur (`js/services/exploration.js`, exécuté par `js/services/exploration-moteur.js`) cherche les espaces physiques où poser un distributeur :
parkings (surface et places estimées), abords des enseignes génératrices de fréquentation, stations-service, giratoires d'accès,
bornes de recharge et stations de lavage (typologies à tester), gares.

- **Lecture progressive :** une requête OpenStreetMap par bloc de cellules, puis, piste par piste, l'itinéraire IGN jusqu'au laboratoire,
  le zonage PLU (Géoportail de l'urbanisme) et la parcelle avec son propriétaire personne morale (cadastre et DGFiP).
  Chaque résultat est enregistré dès qu'il est obtenu.
- **Six dimensions séparées, sans note globale :** potentiel commercial, qualité physique, faisabilité logistique,
  faisabilité technique et réglementaire, accès au décideur, qualité des informations. Le potentiel commercial donne le plus de poids
  aux lieux ouverts après 20 h (70 % des pizzas de Baillet sont vendues après 18 h), sans exclure les autres profils.
- **Certitude :** chaque fait est marqué Vérifié, Probable, Estimé ou Inconnu, avec sa source. Disponibilité de l'espace, autorisation
  et conformité au PLU ne sont jamais présentées comme acquises.
- **Fiche :** faits, prochaines vérifications, interlocuteurs potentiels, et « Identifier les acteurs » (SIRENE, cadastre, commune).
  Les décisions possibles sont : garder, écarter, créer l'opportunité CRM. Rien n'entre au CRM automatiquement.
- **Qualité des pistes :** un parking est nommé d'après l'enseigne qui le borde (distance mesurée au contour, pas au centre) ;
  il devient « Parking de X » seulement quand le propriétaire de la parcelle (DGFiP) correspond à cette enseigne. Une proximité n'est jamais
  présentée comme une gestion, et le propriétaire n'est pas présenté comme le décideur. Les barrières de hauteur et les parcelles traversées
  par le contour sont signalées. Un giratoire n'est plus une piste (aucun arrêt possible) : il compte comme point de passage pour la visibilité.
- **Réutilisation :** une exploration de moins de 30 jours est rouverte sans nouvelle requête ; seules les vérifications manquantes sont complétées.
  Elle est enregistrée comme une étude (`params.type = 'exploration'`), dans les tables existantes, sans migration.

### Explorer un secteur dessiné sur la carte

Sur la carte, « ▭ Explorer un secteur » : faites glisser pour dessiner un rectangle (2 ha à 4 km²), ajustez ses coins, nommez-le,
puis « Explorer cette zone ». Une étude est créée dans Trouver (statuts En attente, En cours, Terminée, En pause, En erreur) et
exécutée sur le serveur (`js/services/exploration-moteur.js`, par le même worker que les études) : on peut quitter la carte,
changer de menu ou fermer le navigateur. Les pistes sont enregistrées au fil de l'exploration ; pause et reprise repartent de l'étape en cours.

- **Découverte mesurée :** le secteur est découpé en cellules d'environ 250 m, interrogées par blocs de 2 × 2 cellules (une requête OpenStreetMap
  par bloc, avec 250 m de marge de contexte). Une cellule vaut 0 tant qu'elle n'est pas explorée, ½ quand elle est explorée, 1 quand toutes ses
  pistes sont vérifiées (itinéraire, PLU, parcelle). « Zone découverte » est la moyenne des cellules ; la richesse des informations
  (part des faits vérifiés ou probables) est mesurée à part. Un bloc resté sans réponse est réessayé une fois, puis reste non découvert.
- **Écran de découverte :** brouillard sur les cellules inexplorées, qui se lève au fil de l'exploration ; signaux et micro-emplacements
  qui apparaissent ; paliers (premier secteur, enseigne stratégique, 10 micro-emplacements, 25/50/75/100 %, emplacement à fort potentiel,
  première opportunité qualifiable, première piste gardée), toujours liés à une découverte réelle, jamais au temps passé.
- La qualification CRM reste une action volontaire depuis la fiche de chaque piste.

## Administration

Utilisateurs · **Réseau** (laboratoires avec distance maximale de livraison, distributeurs en service / suspendus / retirés / projets) ·
**Secteurs et objectifs** (cible de signatures, date repère facultative) · **Concurrents** relevés · **Réglages** (seuils du pipeline, malus de proximité).

## Moteur de score (barème v2) et onglet Opportunités

Le moteur (`js/services/moteur.js`) note en direct n'importe quel point de France sur 100 :

| Critère | Points | Mesure | Source |
|---|---|---|---|
| Habitants à 800 m | 15 | habitants, ménages, âges, niveau de vie | INSEE Filosofi 2019, carreaux de 200 m (`data/carreaux/`) |
| Population à 10 min | 10 | habitants dans l'isochrone voiture de 10 min | IGN isochrone × carreaux INSEE (communes en secours) |
| Activité du soir et lieux de vie | 15 | lieux ouverts après 21 h, bars, cinémas, salles de sport ; collèges, lycées, sup, hôpitaux, gares, piscines… | OpenStreetMap (horaires) + INSEE BPE 2025 (`data/bpe/`) |
| Facilité d'arrêt | 10 | places de stationnement à 200 m, station-service | OpenStreetMap + base nationale du stationnement (`data/parkings.json`) |
| Flux de passage | 15 | trafic des routes nationales, gare et fréquentation, lignes de bus | DGITM (`data/tmja.json`), SNCF (`data/gares.json`), OpenStreetMap |
| Environnement commercial | 15 | commerces et restaurants à 500 m, grandes surfaces | SIRENE |
| Concurrence | 15 | pizzerias à 1 km (dont ouvertes après 22 h), distributeurs de pizzas | SIRENE + OpenStreetMap + réglages |
| Emplois à 500 m | 5 | emplois salariés estimés | SIRENE |

Indicateurs sans points, affichés avec le détail : **réseau mobile** (antennes 4G/5G des 4 opérateurs à 1,5 km, ANFR, `data/antennes-4g.json`),
**zone d'urbanisme** (Géoportail de l'urbanisme via API Carto ; zone A ou N signalée), **photo de rue** la plus proche (Panoramax).

Puis : malus de proximité d'un de nos distributeurs (réglable, jamais une exclusion) et bonus / malus terrain de la fiche (accès, visibilité, attractivité).
Score = points obtenus ÷ points mesurables × 100 (fourchette si une donnée manque). P1 ≥ 60, P2 45–59, P3 < 45.

- **Opportunités :** classement unique des 57 zones (calculées avec le moteur v2, `data/zones-v2.json`) et des emplacements repérés ;
  « Recalculer » relance une zone ou une fiche avec les données du jour ; « Analyser une adresse… » note n'importe quelle adresse.
- **Réglages du moteur** (administrateurs) : sites (laboratoires, distributeurs), distance maximale, malus de proximité.
- Les données INSEE (carreaux, équipements) sont préparées pour l'Île-de-France, l'Oise, le Nord et le Pas-de-Calais.
  Pour un autre département : `tools/make_carreaux.py` et `tools/make_bpe.py` avec son numéro, puis ajouter ce numéro à `DEPS_CARREAUX` dans `js/services/moteur.js`.
  Sans ces fichiers, la population passe par les communes et les lieux de vie par OpenStreetMap seul.
- Limites : les routes départementales n'ont pas de comptage public dans le Val-d'Oise ; les horaires d'ouverture d'OpenStreetMap sont incomplets ;
  les pizzerias et distributeurs concurrents peuvent être sous-comptés. Une analyse prend une à deux minutes.

## Recherche et emplacements sur la carte

Sur l'onglet Carte : barre de recherche d'adresse (géocodeur IGN) et bouton « + Emplacement » (clic sur la carte → nom → fiche créée,
avec adresse, commune, position et zone la plus proche à moins de 1,5 km). Toutes les fiches positionnées apparaissent en marqueurs
de la couleur de leur statut ; clic → ouvrir la fiche. Une fiche se positionne aussi depuis son adresse (« Localiser depuis l'adresse »)
ou lors d'une visite terrain.

Ces ajouts sont chargés depuis l'application dans le cadre de la carte (`js/ui/carte-ajouts.js`) : `carte/carte.html` n'est pas modifiée.

## Photos, documents et visites terrain

- **Photos et documents** (section de la fiche) : photos, plans d'implantation, conventions, PDF et fichiers bureautiques (20 Mo maximum).
  Stockage privé Supabase : les fichiers ne s'ouvrent que par des liens temporaires, pour les comptes actifs. Les photos sont réduites à 2000 px avant l'envoi.
- **Visite terrain** (bouton « + Visite », en bas à droite sur téléphone) : position GPS, fiche la plus proche présélectionnée, compte rendu,
  photos prises sur place, statut et prochaine relance. L'échange garde la position (lien « 📍 position » dans l'historique).

## Propriétaire foncier

Bouton « Propriétaire » de la fiche : plan IGN (photo aérienne ou plan) avec les parcelles cadastrales, centré sur l'adresse de la fiche ou sa zone.
Un clic sur une parcelle donne sa référence, sa surface et, quand c'est une personne morale (société, SCI, commune, État, bailleur social…), le propriétaire et son SIREN.
« Utiliser comme propriétaire de la fiche » remplit le propriétaire, son type et ajoute la parcelle aux notes.

- Parcelles : API Carto de l'IGN (apicarto.ign.fr) ; fonds de plan : Géoplateforme IGN (data.geopf.fr) ; adresses : géocodeur IGN.
- Propriétaires : fichier DGFiP des parcelles des personnes morales (situation 2026, Licence Ouverte), préparé par `tools/make_parcelles.py`
  dans `data/parcelles-pm/` pour les 94 communes du Val-d'Oise autour des zones. Les propriétaires particuliers ne sont pas publiés.
- Mise à jour annuelle : télécharger le nouveau fichier sur data.economie.gouv.fr (« Fichiers des locaux et des parcelles des personnes morales »)
  et relancer le script.

## Entreprises de la zone

Le bouton « Entreprises » (fiche, CRM filtré sur une zone, ou formulaire de nouvelle fiche) liste les établissements situés autour du point de la zone : nom, enseigne, SIREN, SIRET, activité, effectif, dirigeant, distance.
Filtres : rayon (200 m à 2 km), secteur d'activité, texte, établissements fermés. « + Fiche » crée une fiche CRM pré-remplie (SIREN et source dans les notes).
Source : API publique [Recherche d'entreprises](https://recherche-entreprises.api.gouv.fr/docs/) (data.gouv.fr), gratuite et sans clé. La carte n'est pas modifiée.

## Droits

- **Administrateur :** tous les espaces, gestion des utilisateurs, toutes les fiches (modification, attribution, suppression).
- **Utilisateur :** carte, sourcing et CRM. Il voit toutes les fiches. Il modifie celles dont il est responsable et celles qui ne sont pas attribuées. Il crée des fiches, dont il devient responsable, et supprime les fiches dont il est responsable.
