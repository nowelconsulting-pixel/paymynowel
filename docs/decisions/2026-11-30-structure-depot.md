# 2026-11-30 — Structure du dépôt et nom du paquet du moteur

**Contexte.** PROMPT_MAITRE § 11 (phase 1) demande `engine/`, `web/`, `supabase/migrations/`, `docs/`, `tests/`. Le code Sellbird contient ses tests (`tests/`, 135 fichiers) qui s'appuient sur des chemins relatifs à la racine du projet Sellbird, et un paquet Python nommé `sellbird`.

**Options.**
1. Déplacer les tests Sellbird dans `tests/` à la racine : demande de réécrire les chemins de dizaines de tests et de `paths.py` (détection d'une copie de travail par `pyproject.toml` voisin de `sellbird/`).
2. Garder le projet Sellbird entier dans `engine/` (avec `engine/tests/`) ; `tests/` à la racine accueille les tests transverses (schéma, RLS, parcours).
3. Renommer le paquet `sellbird` : touche tous les imports, l'entrée de commande, la configuration et les tests.

**Choix.** Option 2, et le paquet garde le nom `sellbird` : c'est un identifiant technique existant (PROMPT_MAITRE § 3.11 : « les identifiants techniques existants de Sellbird restent en anglais »). Le **produit** s'appelle NOWEL RH (F-juridique § 1 : ne pas utiliser « Sellbird » comme nom du produit) : l'interface, les messages et la documentation ne disent jamais « Sellbird ». Le déplacement `vendor/sellbird-0.5.0/` → `engine/` est un renommage git (historique conservé) ; la provenance est décrite dans `engine/PROVENANCE.md`.

**Conséquences.** Commande des tests du moteur : `cd engine && python -m pytest -q tests`. Le dossier `engine/.github/` (intégration continue de Sellbird) est inactif à cet emplacement ; l'intégration continue de NOWEL RH sera créée à la racine quand elle sera utile. Un renommage du paquet reste possible plus tard si Florian le souhaite (question non bloquante).
