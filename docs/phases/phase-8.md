# Phase 8 réduite — cockpit du pilote (Maintenant, fiche compte, Budget)

Date : 01/12/2026 (passe de nuit) · Branche : `phase-8` (part de `phase-7`) · Dans `web/` : pile du socle, design de la maquette, Supabase.

## Fait

- **Navigation** : Maintenant, Validation, Comptes, Budget (adresses `#maintenant`, `#validation`, `#comptes`, `#compte/<id>`, `#budget`).
- **Maintenant** (`web/js/ui/maintenant.js`) : les interventions de Florian, **une à la fois**, de la plus urgente à la moins urgente :
  1. alertes immédiates ;
  2. messages à valider ;
  3. rendez-vous des 48 prochaines heures, avec l'état du dossier de transmission ;
  4. autres alertes.

  Actions : « Traitée », « Ouvrir le compte », « Suivant ». Rien ne s'y approuve ni ne s'y envoie.
- **Comptes et fiche compte** (`web/js/ui/fiche.js`) : recherche par nom ou SIREN. La fiche montre :
  - la synthèse : SIREN, convention et sa certitude, effectif, lieu, état de la relation, lien de vérification ;
  - le parcours (maturité, force de la relation, étape) ;
  - la **grille de qualification éditable** (QA17), dont le nombre de bulletins. La maturité est recalculée par le moteur au cycle suivant ;
  - les personnes et leurs rôles d'achat, les personnes parties signalées ;
  - les faits sourcés avec leur lien ;
  - l'historique : journal, messages, rendez-vous.
- **Budget** (`web/js/ui/budget.js`) :
  - consommation du mois (en euros si le paramètre `taux_usd_eur` est renseigné, sinon en dollars), jauge, répartition par agent ;
  - budget du mois et reconduction oui ou non, modifiables par un administrateur seulement ;
  - recharge : lien vers la console Anthropic.
- **Accès aux données** (`web/js/data/supabase-repository.js`) : lectures et écritures limitées à ces écrans ; les règles d'accès de la base (0006) s'appliquent.
- **Parité du tableau de bord Sellbird** : [parite-tableau-de-bord.md](parite-tableau-de-bord.md), 115 routes classées. Rien n'est supprimé.

| Verdict | Routes |
|---|---|
| Repris | 8 |
| Repris en partie | 13 |
| À reprendre | 40 |
| Reporté | 12 |
| Abandonné | 42 |

## Tests

| Test | Résultat |
|---|---|
| `tests/web/test_chargement.js` | OK |
| `tests/web/test_validation.js` | OK |
| `tests/web/test_cockpit_pilote.js` (Maintenant, fiche et grille, Budget ; dépôt simulé, sans réseau) | OK |

Le moteur n'a pas changé depuis la phase 7 : ses suites (SQLite 2 848 / 0, Postgres 2 761 / 0) restent celles de la phase 7.

Limite : les requêtes Supabase réelles (jointures `personnes!inner`, `upsert` des paramètres) ne seront vérifiées qu'avec le projet Supabase, à la mise en service.
