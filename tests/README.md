# Tests de NOWEL RH

| Où | Quoi | Commande |
|---|---|---|
| `engine/tests/` | Suite de non-régression du moteur (issue de Sellbird), sur SQLite | `cd engine && python -m pytest -q tests` |
| `engine/tests/` | La même suite sur Postgres local (banc de la phase 3) | `cd engine && NRH_BACKEND=pg python -m pytest -q tests` |
| `tests/schema/` | Schéma Supabase : migrations rejouables, RLS par rôle, journal, gardes de la file de validation, contraintes, contrôle d'intégrité | `python -m pytest -q tests/schema` (Postgres local, voir ci-dessous) |
| `tests/web/` | Cockpit : chargement sans erreur dans un navigateur automatisé | `node tests/web/test_chargement.js` |

Les tests du moteur restent dans `engine/tests/` : ils s'appuient sur des chemins relatifs à la racine du moteur (`prompts/`, `skills/`, `sellbird/web/`). Voir `docs/decisions/2026-11-30-structure-depot.md`.

Aucun test n'envoie de vrai e-mail ni n'appelle de service externe ou l'API Claude.

## Postgres local pour `tests/schema/`

Les tests créent puis suppriment leur propre base sur un PostgreSQL 16 local (`NRH_PG_DSN`, par défaut `host=localhost port=54329 user=postgres`) et y jouent `supabase/tests/compat_supabase.sql` puis `supabase/migrations/`. Sans serveur joignable, ils sont ignorés. Démarrage d'un serveur jetable (une fois) :

```bash
su postgres -s /bin/bash -c "/usr/lib/postgresql/16/bin/initdb -D /var/lib/postgresql/nrh-data -U postgres --auth=trust"
su postgres -s /bin/bash -c "/usr/lib/postgresql/16/bin/pg_ctl -D /var/lib/postgresql/nrh-data -o '-p 54329 -k /var/lib/postgresql' -l /var/lib/postgresql/nrh-log.txt start"
```

Dépendances : `pip install -r tests/requirements.txt`. Voir `docs/decisions/2026-12-01-postgres-local.md`.

## Banc Postgres du moteur (`NRH_BACKEND=pg`)

Même serveur que ci-dessus. Le banc crée un modèle migré au démarrage, puis une base par test, et les supprime à la fin. Les accès directs des tests à la base passent par `engine/tests/base_directe.py`. Les tests du tableau de bord Sellbird qui échouent par une lecture SQLite sont comptés comme « échecs attendus » (QA7) ; `NRH_QA7_STRICT=1` désactive ce classement pour voir la cause réelle. Les tests propres à SQLite sont ignorés. Voir `docs/decisions/2026-12-01-banc-postgres-des-tests.md` et `docs/phases/phase-3.md` § 5.
