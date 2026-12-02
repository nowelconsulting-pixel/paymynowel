# Napkin Runbook

## Curation Rules
- Re-prioritize on every read.
- Keep recurring, high-value notes only.
- Max 10 items per category.
- Each item includes date + "Do instead".

## Execution & Validation (Highest Priority)
1. **[2026-12-02] Postgres local s'arrête entre deux sessions**
   Do instead: `pg_isready -h localhost -p 54329 -q || su postgres -s /bin/bash -c "/usr/lib/postgresql/16/bin/pg_ctl -D /var/lib/postgresql/nrh-data -o '-p 54329 -k /var/lib/postgresql -c listen_addresses=localhost' -l /var/lib/postgresql/nrh-log.txt -w start"`.
2. **[2026-12-02] Tests ciblés pendant le travail, suites complètes en fin de bloc**
   Do instead: `cd engine && $VENV/bin/python -m pytest -q -x --tb=short tests/<fichier>.py` puis la même chose avec `NRH_BACKEND=pg`. Suites complètes : SQLite (~3 min) et Postgres (~6 min) en parallèle, sortie dans un fichier.
3. **[2026-12-02] Schéma et cockpit ont leurs propres tests**
   Do instead: `python -m pytest -q tests/schema` (racine) ; `NODE_PATH=$(npm root -g) node tests/web/<test>.js` pour chaque test navigateur.
4. **[2026-12-02] Le banc Postgres simule l'humain**
   Do instead: un accord sur Postgres passe par `_approuver_comme_humain` (conftest) ; une écriture directe de test passe par `tests/base_directe.py` (mode replica) ; ne jamais faire approuver le moteur.
5. **[2026-12-02] `engine/analytics.json` est modifié par les tests**
   Do instead: `git checkout -q engine/analytics.json` avant chaque commit.

## Shell & Command Reliability
1. **[2026-12-02] `git add -A` peut être refusé par le filtre du mode auto**
   Do instead: `git add` avec la liste explicite des fichiers ; `git status --short` avant ; ne jamais committer `engine/analytics.json`.
2. **[2026-12-02] Le venv vit dans le scratchpad**
   Do instead: `VENV=/tmp/claude-0/-home-user-paymynowel/d464c452-de5e-5f42-af81-90336b6862bf/scratchpad/venv` ; s'il manque, le recréer (requirements + pytest<9 + pytest-asyncio<1 + psycopg[binary]).
3. **[2026-12-02] Le proxy de sortie coupe souvent les API publiques**
   Do instead: réessayer avec attente ; seuls hôtes permis : recherche-entreprises.api.gouv.fr, bodacc-datadila.opendatasoft.com (environnement « paymynowel »), Nager.Date à faire ajouter si besoin.
4. **[2026-12-02] `gh pr` refusé**
   Do instead: `gh api repos/nowelconsulting-pixel/paymynowel/pulls -f title=… -f head=… -f base=… -F body=@fichier`.

## Domain Behavior Guardrails
1. **[2026-12-02] Aucun envoi sans accord humain ; gardes 0016/0017 en base**
   Do instead: toute nouvelle voie d'envoi passe par `Sender._blocked` ; tester sur SQLite ET Postgres.
2. **[2026-12-02] Chaque fichier Sellbird modifié : en-tête AGPL + ligne CHANGELOG**
   Do instead: `python $SCRATCH/marque.py <fichiers>` et une ligne dans `engine/CHANGELOG-NOWEL-RH.md`.
3. **[2026-12-02] Nouvelle table liée à une personne : l'ajouter à `StateManager._PURGE`**
   Do instead: sinon la purge des inactifs laisse des données personnelles (ou échoue sur une clé étrangère) ; étendre `test_purge.py`.
4. **[2026-12-02] Migrations Supabase jamais modifiées une fois en revue**
   Do instead: nouvelle migration numérotée + `storage_pg.SCHEMA_VERSION` + migration SQLite miroir dans `state.py`.

## User Directives
1. **[2026-12-02] Mode économe, une branche et une PR par phase, rien fusionné dans main**
   Do instead: REPRISE.md à jour après chaque commit ; RESUME.md en fin de session ; PR via `gh api`.
2. **[2026-12-02] Interdits : e-mail réel, API Claude, GRAFFAGNINO, secrets, services externes non listés**
   Do instead: adaptateurs « prêts à brancher » testés avec transport simulé.
