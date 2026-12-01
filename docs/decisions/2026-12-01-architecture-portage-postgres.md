# 2026-12-01 — Architecture du portage du moteur sur Postgres (phase 3)

## Contexte

PROMPT_MAITRE § 6.2 impose :
- le mécanisme de backends de `storage.py` ;
- des requêtes **réécrites** en SQL compatible Postgres, plutôt qu'un traducteur automatique au moment de l'exécution ;
- des signatures de `StateManager` inchangées et aucun agent modifié ;
- une suite de tests qui tourne sur SQLite **et** sur Postgres pendant toute la phase ;
- un SQLite qui reste opérationnel tant que l'équivalent Postgres n'est pas validé (§ 4.8).

L'inventaire de la phase 0 recense 354 requêtes et 49 fragments.

## Choix

1. **Bibliothèque : psycopg 3, en mode asynchrone.** Elle remplit trois besoins :
   - le pooler Supabase en mode transaction exige de désactiver les requêtes préparées en cache (`prepare_threshold=None`) ;
   - les chaînes Python sont envoyées avec un type « inconnu », donc Postgres les convertit seul en `timestamptz` ou en `jsonb` (vérifié) ;
   - la même bibliothèque sert aux tests du schéma.

   asyncpg demanderait de typer chaque paramètre.
2. **Mêmes noms de tables dans les deux bases.** Une migration SQLite (v24) renomme les tables Sellbird avec les noms français du schéma Postgres (`companies` → `comptes`…, voir les conventions du schéma). Les colonnes ont déjà les mêmes noms des deux côtés. Les requêtes ne diffèrent donc plus par les noms.
3. **Un seul SQL par requête, écrit pour fonctionner sur les deux bases** :
   - `ON CONFLICT … DO NOTHING / DO UPDATE` au lieu de `INSERT OR IGNORE / OR REPLACE` ;
   - `COALESCE` ;
   - `IS TRUE` ;
   - un tri par date puis identifiant au lieu de `rowid` ;
   - les calculs de dates faits en Python et passés en paramètre, au lieu de `datetime('now', …)` ou `julianday`.

   Les très rares constructions sans équivalent commun (lecture d'une liste JSON : `json_each` / `jsonb_array_elements`) passent par une petite fonction de dialecte, isolée et testée (`sellbird/sql_dialecte.py`). Ce n'est pas un traducteur : chaque requête est réécrite à la main ; seul le fragment JSON est choisi selon la base.
4. **Adaptateur de connexion (`sellbird/storage_pg.py`)**, de la même forme qu'aiosqlite (`execute`, `executemany`, `commit`, `rollback`, `close`, `row_factory`, `fetchone`, `fetchall`, `rowcount`). Il fait uniquement des **adaptations de forme**, sans toucher au SQL :
   - marqueurs `?` → `%s` (hors chaînes littérales) ;
   - lignes lues accessibles par nom et par position, comme `aiosqlite.Row` ;
   - dates renvoyées en texte ISO (UTC) et JSON renvoyé en texte, comme SQLite les rend au moteur ;
   - booléens Python transmis tels quels ;
   - violation de contrainte → `storage.IntegrityError` (déjà prévu par Sellbird).
5. **Valeurs vides (Q8).** Le moteur écrit `NULL` au lieu de `''` pour les références (`company_id`, `campaign_id`, `mailbox_id`…), dans les deux bases. Il lit `COALESCE(x, '')`, et les modèles Pydantic ramènent `None` à `''` pour ces champs : le reste du code ne voit aucune différence.
6. **Verrou « un seul moteur »** : `pg_try_advisory_lock` sur Postgres. Le fichier PID reste pour SQLite tant que SQLite reste le chemin de production.
7. **Tests sur les deux bases.** Avec `NRH_BACKEND=pg`, un fichier `conftest.py` redirige chaque base de test vers une base Postgres vierge, préparée par les migrations Supabase. Les tests qui ouvrent SQLite directement (37 fichiers) sont adaptés un par un : ils passent par `StateManager`, ou sont marqués « SQLite seulement » avec leur raison.
8. **Tableau de bord Sellbird** (`dashboard.py`, 114 requêtes) : il est retiré en phase 8, après la liste de parité. Ses requêtes ne sont **pas** portées ; il reste lié à SQLite pendant la transition, et ses tests tournent sur SQLite seulement. Écart au critère « 100 % de la suite sur Postgres », signalé à Florian (question QA7).

## Conséquences

- Le portage avance table par table, et la suite reste verte sur SQLite à chaque commit.
- Une requête est « portée » quand elle tourne sur les deux bases et qu'un test la couvre.
- La phase 3 est la plus longue du projet (3 à 4 semaines selon PROMPT_MAITRE) : son avancement est suivi dans `docs/phases/phase-3.md`, table par table.

## Complément (01/12/2026, au portage) : fonctions de date et JSON

En portant les requêtes, une limite du point 3 est apparue. SQLite garde les dates **en texte, sous deux formats mélangés** : `2026-12-01 10:00:00` (valeur par défaut `CURRENT_TIMESTAMP`) et `2026-12-01T10:00:00` (écrites par Python). C'est pourquoi Sellbird compare toujours au travers de `datetime()`. Remplacer ces appels par des dates calculées en Python fausserait les comparaisons côté SQLite (`' '` se trie avant `'T'`).

Choix : côté Postgres, la migration `0009_fonctions_compat_sqlite.sql` ajoute des fonctions SQL au comportement identique à SQLite, pour les **seules formes utilisées par le moteur** :
- `datetime(x)` ;
- `datetime('now' | date, '-7 days')` ;
- `julianday(x)` ;
- `json_valid(texte)` ;
- `json_extract(texte, '$.cle')`.

`date(x)` et `date('now')` existent déjà nativement dans Postgres (sessions du moteur en UTC). Ce ne sont pas des traductions de texte SQL à l'exécution : ce sont des fonctions de base déterministes, testées une à une contre SQLite (`tests/schema/test_compat_sqlite.py`). Toute requête qui utilise une autre forme est réécrite à la main.
