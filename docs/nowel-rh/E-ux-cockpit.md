# E — Ergonomie et cockpit

## Principes (faible charge cognitive)

1. Une seule priorité visible à la fois ; la prochaine action est un bouton, pas une liste.
2. Toute action courante se fait sans changer d'écran (valider, corriger, reporter, appeler, noter).
3. Navigation prévisible : mêmes zones au même endroit sur chaque écran ; raccourcis clavier affichés ; `Ctrl K` pour tout retrouver.
4. Divulgation progressive : synthèse d'abord ; faits sourcés, carte relationnelle, historique complet à la demande (panneau, onglet secondaire).
5. Mémoire externalisée : l'application rappelle le contexte (dernier échange, ce qui a été promis, prochaine étape) en tête de chaque compte ; Florian corrige plutôt qu'il ne saisit.
6. Pas de tableau de bord chargé : pas plus de quatre indicateurs visibles en même temps.
7. Fin de file explicite : « C'est tout pour aujourd'hui ».
8. Accessibilité : contrastes suffisants, focus clavier visible, pas d'information portée uniquement par la couleur.

## Cockpit en quatre zones

| Zone | Contenu | Règle |
|---|---|---|
| 1. Maintenant | Interventions de Florian, une carte à la fois : alerte immédiate, messages à valider, rappel à passer, dossier à relire | Triée par urgence puis valeur ; compteur discret du reste |
| 2. Rendez-vous et transmis | Rendez-vous des 7 prochains jours avec dossier d'une page ; résultats à saisir | Saisie du résultat en un geste (bon, moyen, mauvais + note) |
| 3. À surveiller | Au plus 5 comptes dont la maturité ou la relation progresse | Une ligne par compte : pourquoi il monte |
| 4. En arrière-plan | Une ligne : « Les agents ont analysé 42 entreprises, trouvé 6 signaux, préparé 9 messages » | Clic → journal des agents |

## Écrans

- **Maintenant** (accueil) : zones 1 à 4.
- **Validation** : trois colonnes (file, message, contexte et justification) ; touches A approuver, R rejeter avec motif, E modifier, ↑↓ naviguer ; repris de la maquette.
- **Compte** : en-tête (nom, IDCC, effectif, état de relation, maturité × relation) ; bloc « Où on en est » (3 lignes) et « Prochaine action » ; à la demande : personnes et carte relationnelle, faits sourcés avec certitude, signaux, échanges, opportunités, documents.
- **Transmission** : dossier d'une page (qui, douleur dans ses mots, contexte, circuit de décision, coût actuel, échéance, objectif du rendez-vous, points de vigilance).
- **File LinkedIn** : 5 à 10 personnes par jour, raison, message préparé, bouton « fait ».
- **Agents** : état, tâches, erreurs, coûts du jour et du mois, pause globale et par agent.
- **Playbook** : par IDCC et rôle ciblé, versions, propositions d'amélioration à valider (au plus trois par semaine).
- **Administration** : utilisateurs, boîtes d'envoi et délivrabilité, plafonds, oppositions, réglages.

## Hiérarchie des alertes

| Niveau | Canal | Exemple |
|---|---|---|
| Immédiat | Notification (navigateur ; e-mail interne ou autre canal à décider) + tête de « Maintenant » | Demande de devis, insatisfaction exprimée |
| Aujourd'hui | File « Maintenant » | Réponse positive, message à valider |
| Cette semaine | Revue du lundi | Compte qui se réchauffe, réveil programmé |
| Information | Journal | Fait ajouté, recherche terminée |

## Parcours type d'une journée

1. Florian ouvre le cockpit : une alerte immédiate en tête (réponse « on n'est pas satisfaits de notre cabinet »). Il lit le résumé de trois lignes, ouvre la réponse préparée, l'ajuste, valide.
2. Il passe à la validation : 9 messages, au clavier, en dix minutes.
3. Il ouvre le dossier du rendez-vous de demain, le relit.
4. File LinkedIn : 6 personnes, il envoie depuis son téléphone et coche.
5. « C'est tout pour aujourd'hui. »

Référence visuelle : `reference/maquette/` (design system, écran Validation). Les écrans « cockpit à huit indicateurs » et « Kanban » de la maquette sont remplacés par ce qui précède.
