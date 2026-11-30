# Tests de NOWEL RH

| Où | Quoi | Commande |
|---|---|---|
| `engine/tests/` | Suite de non-régression du moteur (issue de Sellbird) | `cd engine && python -m pytest -q tests` |
| `tests/` | Tests transverses : schéma Supabase, policies RLS, intégrité, parcours de bout en bout (à partir de la phase 2) | voir chaque sous-dossier |

Les tests du moteur restent dans `engine/tests/` : ils s'appuient sur des chemins relatifs à la racine du moteur (`prompts/`, `skills/`, `sellbird/web/`). Voir `docs/decisions/2026-11-30-structure-depot.md`.

Aucun test n'envoie de vrai e-mail ni n'appelle de service externe ou l'API Claude.
