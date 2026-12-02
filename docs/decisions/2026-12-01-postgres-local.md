# 2026-12-01 — Base Postgres locale pour les phases 2 et 3

**Contexte.** PROMPT_MAITRE (phase 2) et les consignes de nuit de Florian : le schéma est joué et testé uniquement sur une base Postgres locale (`supabase start` ou un conteneur), jamais sur un projet distant. L'environnement de développement a les binaires PostgreSQL 16 mais pas de démon Docker : `supabase start` est impossible.

**Options.** (1) Attendre un environnement avec Docker ; (2) PostgreSQL 16 local avec une petite couche qui reproduit ce que Supabase fournit d'office.

**Choix.** Option 2. `supabase/tests/compat_supabase.sql` crée les rôles `anon`, `authenticated`, `service_role` (ce dernier contourne la RLS, comme sur Supabase), le schéma `auth` (`auth.users`, `auth.uid()` lu dans le réglage de session `request.jwt.claim.sub`, comme le fait PostgREST) et le minimum du schéma `storage`. Ce fichier n'est **jamais** joué sur Supabase. Le serveur de test écoute sur `localhost:54329` (variable `NRH_PG_DSN` pour en changer) ; ses données sont hors du dépôt.

**Conséquences.** Les migrations n'utilisent que ce que Supabase fournit réellement (mêmes noms de rôles et de fonctions). Une vérification sur `supabase start` (ou sur le projet dédié, après validation du schéma par Florian) reste à faire : elle est listée dans les critères en attente de la phase 2.
