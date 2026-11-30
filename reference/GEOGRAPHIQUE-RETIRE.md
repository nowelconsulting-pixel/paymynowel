# Éléments géographiques retirés de la copie de référence GRAFFAGNINO

Décision 5 de PROMPT_MAITRE (aucune fonctionnalité géographique ou cartographique) et guide `docs/CRM-MODELE/04-GUIDE-DUPLICATION.md` (« Fichiers à supprimer »). Retirés le 30/11/2026 en phase 1 de la copie `reference/graffagnino/` ; le dépôt GRAFFAGNINO lui-même n'est pas modifié. Le dossier `data/` (125 fichiers) n'a jamais été copié (phase 0).

| Élément | Nature |
|---|---|
| `carte/` (`carte.html`, `carte.sha256`) | Carte verrouillée |
| `tools/make_*.py` (8 scripts : antennes, BPE, carreaux, gares, parcelles, parkings, TMJA, zones) | Préparation des données géographiques |
| `graffagnino-prospection.html` | Application en un seul fichier (contient la carte et les données) |
| `img/` | Icônes de la marque GRAFFAGNINO |
| `.github/workflows/verrou-carte.yml` | Vérification de la carte verrouillée |
| `js/data/zones.js` | Zones géographiques |
| `js/services/moteur.js`, `exploration.js`, `exploration-moteur.js`, `sourcing.js`, `etude-moteur.js` | Moteur de score géographique, exploration, études d'implantation |
| `js/ui/map-view.js`, `carte-ajouts.js`, `carte-crm.js`, `score-view.js`, `opportunites-view.js`, `foncier-view.js`, `exploration-view.js`, `radar.js`, `visite-view.js`, `sourcing-view.js` | Écrans géographiques |
| `js/vendor/leaflet-1.9.4/` | Bibliothèque de cartographie |

Les fichiers restants de `reference/graffagnino/` (écrans métier, services, migrations SQL, worker) servent de référence pour les phases 2 (schéma) et 8 (cockpit). Certains contiennent encore des appels aux modules retirés (`GA.moteur`, `GA.mapView`, `zone_id`…) : ils ne sont pas exécutés tels quels ; le cockpit `web/` est reconstruit à partir de leurs parties génériques.
