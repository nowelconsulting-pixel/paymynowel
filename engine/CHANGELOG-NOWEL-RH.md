# Modifications apportées par NOWEL RH au code de Sellbird 0.5.0

Exigence de l'AGPL-3.0 (§ 5 a) : les versions modifiées portent une mention visible des modifications et de leur date. Chaque fichier modifié porte aussi l'en-tête « Modifié par NOWEL RH, AAAA-MM-JJ ».

| Date | Phase | Modification | Référence |
|---|---|---|---|
| 2026-11-30 | 1 | Retrait de `legacy.py`, du paquet `harvey/`, de la commande `harvey`, de la reprise des variables `HARVEY_*` et de l'avis « Harvey is now Sellbird » | Inventaire n° 42 (Retirer) |
| 2026-11-30 | 1 | Retrait de `desktop/` (icône de barre de menus, démarrage à la connexion), `desktop_cli.py`, des commandes `tray` et `autostart` et des dépendances `pystray` et `Pillow` | Inventaire n° 40 (Retirer) |
| 2026-11-30 | 1 | Retrait de `recommended.py`, de la commande `recommended`, de la route `/api/recommended` et des encarts du tableau de bord ; liens directs sans affiliation pour TrulyInbox et DataForSEO (`trulyinbox.SIGNUP_URL`) | Inventaire n° 46 (Retirer, audit phase 0) |
| 2026-11-30 | 1 | Retrait de `codex.py` et de la branche Codex du cerveau (`brain.py`), de la configuration (`reasoning_effort`), de l'assistant d'installation, de la CLI et du tableau de bord ; Claude seul fournisseur. Banc d'essai Claude des tests Gmail extrait dans `tests/heartbeat_harness.py` | Inventaire n° 3 (Retirer) |
| 2026-11-30 | 1 | Retrait de `integrations/instantly.py` et des chemins Instantly de l'envoi, de la lecture des réponses, de la configuration (fournisseur par défaut `gmail`, valeur `instantly` refusée), de l'envoi « retenu », de l'assistant d'installation et du tableau de bord | Inventaire n° 24 (Retirer) |
| 2026-11-30 | 1 | Retrait de `texting.py`, `consent.py`, `integrations/twilio.py`, des routes SMS, consentements et numéros bloqués, des méthodes correspondantes de `StateManager` et de `TextingConfig` ; normalisation des numéros extraite dans `phones.py` pour `leads.py` | Inventaire n° 35 (Retirer) |
| 2026-11-30 | 1 | Retrait de `startups.py`, de la détection YC / accélérateurs / levées de fonds dans `collectors/profile.py`, des préréglages `yc`, `accelerator`, `funding`, du guide `skills/selling_to_startups.md`, des méthodes correspondantes de `StateManager` et des signaux `YC_BACKED`, `ACCELERATOR`, `FUNDING_ROUND` | Inventaire n° 12 (Retirer) ; 3 des 18 signaux marketing retirés (les 15 autres en phase 5) |
| 2026-11-30 | 1 | Retrait de `integrations/linkedin.py`, des stratégies LinkedIn et recherche de profils du Scout, du canal `channels.linkedin`, des identifiants `LINKEDIN_EMAIL` / `LINKEDIN_PASSWORD` et des écrans correspondants | Inventaire n° 34 (Retirer) ; décision 7 de PROMPT_MAITRE (Q1) |
| 2026-11-30 | 1 | `agents/scout.py` : retrait de `_search_duckduckgo`, `_search_bing`, `_search_google` ; recherche web par Serper seul, TinyFish gardé désactivé | Inventaire n° 8 et 13 (Transformer), décisions Q1 et Q4 du 30/11/2026 |
