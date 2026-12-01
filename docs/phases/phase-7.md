# Phase 7 — Rédaction, réponses, alertes, playbooks (en code, tests simulés)

Date : 01/12/2026 (passe de nuit) · Branche : `phase-7` (part de `phase-6`) · Aucun appel à l'API Claude : le modèle est simulé dans les tests.

## Fait

- **QA16** : « prête pour le closer » = douleur formulée + circuit de décision connu + porteur ou dirigeant engagé + au moins 10 bulletins par mois s'il est connu. Un nombre inconnu ne bloque pas ; le dossier de transmission le signale. La transmission (rendez-vous) exige l'objectif écrit accepté.
- **Lecteur de réponses** (`engine/sellbird/lecteur.py`, consigne `engine/prompts/lecteur.md`) :
  - à chaque réponse d'un contact (sauf désinscription, menace ou absence), il remplit la grille : douleur, déclencheur, circuit de décision, coût actuel, échéance, nombre de bulletins ;
  - il classe les signaux d'une liste fermée : demande de devis, question de prix, insatisfaction envers le prestataire, projet d'externalisation, échéance du contrat ;
  - chaque signal porte un extrait copié mot pour mot. Un extrait absent de la réponse est écarté (garde contre l'invention) ;
  - un signal immédiat crée une alerte dans le même cycle ;
  - une lecture en échec n'empêche jamais le traitement de la réponse.
- **Playbook IDCC 1486 versionné en base** (`playbooks.py`, SQLite v32) :
  - il est amorcé par `trainer.amorcer_playbook` depuis le texte fourni `engine/deploy/playbook-1486.md`, sans réseau ni modèle ;
  - chaque version est proposée inactive ; seule une personne l'active (sur Postgres, le moteur est refusé par la base) ;
  - les axes conventionnels sont formulés comme des questions.
- **Dossier de transmission d'une page** (`dossier.py`), généré la veille de chaque rendez-vous, au cycle du moteur. Il contient :
  - le compte et ses liens de vérification ;
  - le rendez-vous et son objectif ;
  - la maturité et la force de la relation ;
  - la grille de qualification, les personnes et leurs rôles, les relations ;
  - les faits sourcés et les questions du playbook ;
  - les avertissements.

  Il est enregistré dans `rendez_vous.dossier_transmission`, et une alerte prévient Florian.
- **Consignes et guides en français** pour la paie Syntec :
  - consignes `engine/prompts/fr/` : `system`, `handler`, `writer` ;
  - guides `engine/skills/fr/` : offre, objections, méthode, qualification, signaux ;
  - réglage `brain.langue: fr`, activé dans `engine/deploy/sellbird.nowel-rh.yaml` ; repli sur le texte d'origine quand une version française manque ;
  - les guides des fonctions reportées (réseaux sociaux, LinkedIn, mentions) ne sont pas traduits.

## Critères d'acceptation (PROMPT_MAITRE § 11, phase 7)

| Critère | État |
|---|---|
| 30 brouillons relus par Florian, au moins 80 % envoyables | ⏳ À la mise en service (exige le vrai modèle) |
| Jeu de 20 réponses de référence classé à au moins 90 % | ⏳ Jeu prêt (`engine/tests/donnees/reponses_reference.json`) ; mesure à la mise en service, avec le vrai modèle |
| Chaque signal immédiat du jeu de test produit une alerte en moins d'un cycle | ✅ `test_une_reponse_remplit_la_grille_classe_les_signaux_et_alerte_dans_le_meme_cycle` (modèle simulé) |

## Tests (fin de phase)

| Suite | Résultat |
|---|---|
| Moteur SQLite | 2 848 réussis, 0 échec |
| Moteur Postgres | 2 761 réussis, 0 échec (81 attendus, tableau de bord) |

Note : le lecteur est appelé après le classement de l'intention, jamais pour une désinscription ou une menace. Ces réponses restent traitées sans le modèle (48 tests de `test_compliance_footer.py` le vérifient).
