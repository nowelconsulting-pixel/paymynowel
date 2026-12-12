# Migrations Supabase de NOWEL RH

Schéma unique de l'application (moteur compris), défini **uniquement ici** (PROMPT_MAITRE § 6.2). Les migrations SQLite de `engine/sellbird/state.py` ne s'exécutent jamais sur Postgres.

Règles : fichiers numérotés, rejouables sans effet, chacun dans une transaction ; RLS sur chaque table ; journal `evenements` alimenté uniquement par triggers ; version attendue dans `parametres.schema_version`. Créées en phase 2.
