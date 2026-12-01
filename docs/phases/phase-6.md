# Phase 6 — Modèle relationnel et parcours (version pilote)

Date : 01/12/2026 (passe de nuit) · Branche : `phase-6` (part de `phase-5`) · Sans écran, comme demandé.

## Fait

`engine/sellbird/parcours.py` remplace `deals.py` pour la progression commerciale ([décision](../decisions/2026-12-01-parcours-remplace-deals.md)) :

- **Personnes multiples par compte**, chacune avec :
  - un rôle d'achat (utilisateur, relais, prescripteur, évaluateur économique, porteur, décideur, opposant, expert-comptable), déduit de la fonction publiée, ou donné ;
  - un pouvoir et une influence (0 à 3), un engagement, une certitude.
- **Relations** déduites des faits : lien hiérarchique vers le décideur ; l'expert-comptable a un lien d'influence. Pas de doublon ; source et certitude notées.
- **Deux axes calculés**, jamais déplacés à la main : maturité × force de la relation. Une réponse engage la personne (Handler) et déclenche le recalcul.
- **Opportunités successives** par compte, avec la grille de qualification (douleur, déclencheur, circuit, coût actuel, échéance).
- **Transmission** seulement si l'opportunité est « prête ». Le pipeline du socle vient après ; « sans suite » exige un motif.
- **États de relation** : active, veille, sommeil (date de réveil obligatoire), close.
  - Une échéance met le compte en sommeil jusqu'à 3 mois avant elle.
  - Le réveil, par la date ou par un nouveau signal, crée une alerte. Un compte clos ne se réveille pas.
- **Départ d'un interlocuteur** :
  - il passe « partie » ;
  - son successeur reprend son rôle et ses relations ;
  - les messages qui lui étaient destinés et pas encore partis sont annulés ;
  - l'historique va au journal, et une alerte prévient Florian.
- **Branchements** :
  - Handler : engagement et recalcul à chaque réponse ;
  - sourcing : rôle déduit du dirigeant publié, relations, réveil sur le signal « recrutement paie ».
- **SQLite v31** reprend les tables et colonnes Postgres de 0002 ; aucune nouvelle migration Supabase.

## Critères d'acceptation (PROMPT_MAITRE § 11, phase 6)

| Scénario | Test (`engine/tests/test_parcours.py`, SQLite et Postgres) |
|---|---|
| Relation qui commence par une assistante puis atteint le dirigeant | `test_scenario_de_l_assistante_au_dirigeant`. Les deux axes passent dans l'ordre par : « inconnue / aucun contact », « besoin probable » (signal), « contact secondaire » (réponse de l'assistante), « besoin exprimé » (douleur formulée), « prêt / décideur engagé » (réponse du dirigeant, circuit connu). Puis transmission et pipeline |
| Compte en sommeil réveillé par une échéance | `test_scenario_du_compte_en_sommeil_reveille_par_une_echeance` ; aussi `test_un_nouveau_signal_reveille_un_compte_en_veille_mais_pas_un_compte_clos` |
| Interlocuteur parti remplacé | `test_scenario_de_l_interlocuteur_parti_remplace` |
| Aucune étape modifiable à la main avant transmission | `test_aucune_etape_avant_la_transmission` ; en base, contrainte de 0002 (`tests/schema`) |

## Tests (fin de phase)

| Suite | Résultat |
|---|---|
| Moteur SQLite | 2 841 réussis, 0 échec |
| Moteur Postgres | 2 754 réussis, 0 échec (81 attendus, tableau de bord) |
| Schéma | 62 réussis |
| Cockpit | chargement et écran de validation OK |

## Questions pour Florian

- **QA16** : règle « prêt pour le closer » = douleur formulée + circuit de décision connu + porteur ou décideur engagé. Faut-il ajouter « objectif écrit accepté » et le seuil de 10 bulletins par mois (« bon rendez-vous », B-methode) comme conditions bloquantes ?
- **QA17** : la grille (douleur, circuit…) est saisie par l'outil `noter_grille`. Le lecteur de réponses la remplira en phase 7 complète ; jusque-là, Florian la renseigne (pas d'écran à ce stade).
