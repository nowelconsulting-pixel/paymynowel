# Décision — Le banc Postgres des tests du moteur

Date : 01/12/2026 · Phase 3 · Consigne de Florian du 01/12/2026 (« adapte les tests qui ouvrent SQLite directement pour qu'ils passent par StateManager, afin que le banc Postgres mesure réellement le moteur »).

## Contexte

La suite du moteur (environ 2 900 tests) a été écrite pour SQLite. Sur le banc Postgres (`NRH_BACKEND=pg`), chaque base de test devient une base Postgres créée depuis un modèle migré (`engine/tests/conftest.py`). Trente fichiers de test ouvraient le fichier SQLite eux-mêmes : sur le banc, ils lisaient et écrivaient un fichier vide, à côté de la base du moteur.

## Décision

1. **Un seul point d'accès direct** : `engine/tests/base_directe.py`. `connexion(chemin)` remplace `sqlite3.connect(chemin)`, `connexion_async(chemin)` remplace `aiosqlite.connect(chemin)`. L'emplacement est résolu par `StateManager`, exactement comme pour le moteur : SQLite reste SQLite (comportement inchangé), Postgres est servi avec les mêmes lignes que le moteur.
2. **Écritures directes des tests complétées, jamais celles du moteur.** Beaucoup de tests écrivent en SQL brut un état « historique » que SQLite accepte et que le schéma cible refuse à raison : message déjà envoyé sans accord enregistré, personne ou campagne fictive référencée sans exister. Pour ces seules écritures, repérées par le réglage de session `nrh.banc_direct` (posé uniquement par les connexions de `base_directe`), un trigger de banc (`nrh_banc_completer`, installé dans le modèle de test, jamais dans `supabase/migrations`) complète la ligne avant les contrôles :
   - références vides mises à `NULL` ;
   - campagne manquante créée au statut `completed` (inerte : le moteur ne la déploie pas) ;
   - personne manquante créée au statut `banc` (inconnu du moteur : elle ne compte nulle part) ;
   - accord humain daté sur un message approuvé ou envoyé (`earlier` jusqu’à la phase 3, `you` depuis la phase 4, car la migration 0015 refuse `earlier`), date d’envoi sur un message envoyé.
   Les écritures du moteur restent soumises à toutes les règles du schéma : c'est ce que le banc mesure.
3. **Deux aides du banc pour les appels du moteur faits par les tests** (`conftest.py`) : `add_outbox_item` et `add_conversation`, appelés par des tests avec une campagne ou une personne fictive, créent d'abord la ligne manquante (mêmes statuts inertes). Le moteur n'est pas modifié.
4. **Tests sans équivalent sur Postgres**, marqués et comptés à part :
   - `sqlite_seulement` (ignorés sur le banc) : tests des migrations SQLite elles-mêmes, de données SQLite d'avant une migration, de l'emplacement du fichier SQLite, ou de l'absence de ce fichier ;
   - `tableau_de_bord` (échec attendu sur le banc, QA7) : tests du tableau de bord Sellbird qui portent sur ce qui n'existe pas dans le schéma cible (fichier SQLite, table `agent_requests`, compteur Codex, publications sociales) ;
   - et, automatiquement, tout test qui échoue après une lecture SQLite du tableau de bord (QA7).
   La liste complète est dans `docs/phases/phase-3.md`.

## Conséquences

- Le banc a révélé des défauts réels du moteur sur Postgres, corrigés en phase 3 (requêtes à `GROUP BY` propre à SQLite, `MAX` à deux arguments, colonne ambiguë dans un `ON CONFLICT`, boîte principale écrite `''`) et quatre corrections du schéma ([décision](2026-12-01-corrections-schema-phase-3.md)).
- Le trigger de banc et `base_directe.py` sont du code de test. Ils disparaîtront avec les tests SQLite quand le moteur ne tournera plus que sur Postgres.
