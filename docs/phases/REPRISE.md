# Reprise — où en est le travail

Mis à jour à chaque étape importante. Mode autonome de nuit du 30/11/2026 (consignes de Florian : phases 1 → 4 puis phase 5 simulée ; une branche et une pull request par phase ; aucune fusion dans `main`).

## État

- **Phase 1** — en cours sur la branche `phase-1`.
  - Fait (commits sur `phase-1`) : docs (A, C, PROMPT_MAITRE), CLAUDE.md neutralisés, archives supprimées, moteur dans `engine/`, `__pycache__` sortis du suivi, retraits n° 42 Harvey, n° 40 bureau, n° 46 recommended, n° 3 Codex, n° 24 Instantly, n° 35 SMS/consentements. Suite : 3 685 réussis, 18 ignorés.
  - Reste, dans l'ordre : n° 12 startups (importé par writer, handler, profile, state ; préréglages yc/accelerator/funding de discover.py), n° 34 LinkedIn + lecture des pages de résultats DuckDuckGo/Bing/Google dans `scout.py` (Q1), sources de découverte (Q4 : retirer osm, dataforseo_maps, scavio_maps, dataforseo_listings ; seule active serper), « tout approuver » (Q3) ; Reporter : precleared, mentions/social, MCP ; `web/` (socle nettoyé) ; `docs/LEGAL.md` ; compte rendu `phase-1.md` ; PR.
  - Outils de travail (dans le bloc-notes de session, à recréer si besoin) : `retire_def.py` (retire une définition par l'arbre syntaxique), `marque.py` (en-tête AGPL), `commit.sh` (ligne de CHANGELOG + commit).

## Comment travailler

- Tests du moteur : `cd engine && python -m pytest -q tests` (environnement virtuel avec `requirements.txt` + `pytest<9` + `pytest-asyncio<1`). Base phase 0 : 4 011 réussis, 40 ignorés.
- Chaque fichier Sellbird modifié reçoit l'en-tête « Modifié par NOWEL RH, AAAA-MM-JJ » et une ligne dans `engine/CHANGELOG-NOWEL-RH.md`.
- Un commit par ligne d'inventaire, suite complète au vert avant chaque commit.
