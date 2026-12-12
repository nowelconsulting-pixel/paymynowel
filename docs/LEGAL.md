# Licences et propriété intellectuelle de NOWEL RH

Établi le 30/11/2026 (phase 1) à partir de `docs/nowel-rh/F-juridique-licences.md`. **Ce document recense des obligations et des questions ; il ne constitue pas un avis juridique.** Contexte arrêté par Florian : NOWEL RH est une application à **usage strictement interne**, ni commercialisée ni distribuée. Ces points ne bloquent pas le développement ; Florian les revoit (avec un conseil s'il le souhaite) avant la mise en service (phase 10).

## 1. Composants

| Composant | Origine | Licence | Version | Où dans le dépôt |
|---|---|---|---|---|
| Moteur (issu de Sellbird) | Voyage Studios LLC, https://github.com/ethanplusai/sellbird | **GNU AGPL-3.0-only** (`engine/LICENSE`, `engine/NOTICE`) | 0.5.0 | `engine/` (provenance : `engine/PROVENANCE.md`) |
| Socle CRM GRAFFAGNINO | Écrit par Florian dans le cadre de sa mission pour DISTRIBUTEUR GRAFFAGNINO | **À déterminer** (voir § 3) | dépôt `nowelconsulting-pixel/graffagnino` au 30/11/2026 | `reference/graffagnino/` (référence, sans éléments géographiques), parties génériques dans `web/` |
| Maquette NOWEL RH | NOWEL RH | Propriété de NOWEL RH | 30/11/2026 | `reference/maquette/` |
| supabase-js | Supabase | MIT | 2.118.0 | `web/js/vendor/supabase-js-2.118.0.js` (non modifié) |

## 2. Obligations de l'AGPL-3.0 et comment elles sont respectées

| Obligation | Application dans NOWEL RH |
|---|---|
| Conserver la licence, la notice et les mentions de droits d'auteur | `engine/LICENSE`, `engine/NOTICE`, `engine/CLA.md` et les en-têtes d'origine sont conservés tels quels |
| Marquer les versions modifiées (§ 5 a) | Chaque fichier Sellbird modifié porte en tête « Modifié par NOWEL RH, AAAA-MM-JJ » ; chaque modification est listée et datée dans `engine/CHANGELOG-NOWEL-RH.md` ; les fichiers créés portent « Créé par NOWEL RH » |
| Code source accessible aux utilisateurs à distance (§ 13) | Usage interne : Florian (et ses éventuels collaborateurs) ont accès au dépôt privé, qui contient le code source complet. À revoir si un tiers (prestataire, client) accédait à l'interface |
| Mentions légales affichées par l'interface d'origine (§ 5 d) | L'interface Sellbird (`engine/sellbird/web/`) sera retirée en phase 8 ; le cockpit aura alors une page « À propos / licences » équivalente (à faire en phase 8) |
| Marque | Le produit s'appelle NOWEL RH ; « Sellbird » ne reste que comme identifiant technique interne (nom du paquet Python, décision `docs/decisions/2026-11-30-structure-depot.md`) |

## 3. Question GRAFFAGNINO (en attente de Florian)

Le code du socle a été écrit dans le cadre de la mission de développement commercial de Florian pour DISTRIBUTEUR GRAFFAGNINO. **À vérifier : à qui appartiennent les droits sur ce code (contrat de mission, clause de cession ou de propriété intellectuelle) ?**

Approche appliquée en attendant : seul le **modèle générique** est repris (structure, composants non spécifiques) ; **aucune donnée**, aucun contenu métier ni élément géographique de GRAFFAGNINO (liste : `reference/GEOGRAPHIQUE-RETIRE.md`) ; aucune connexion au projet Supabase de GRAFFAGNINO (son adresse et sa clé publique ne figurent pas dans `web/`).

## 4. Licences des dépendances

### Python (moteur, `engine/requirements.txt`)

Relevé avec `pip-licenses` le 30/11/2026 (versions installées pour les tests).

| Paquet | Version | Licence |
|---|---|---|
| PyYAML | 6.0.3 | MIT |
| python-dotenv | 1.2.3 | BSD-3-Clause |
| httpx | 0.29.0 | BSD-3-Clause |
| playwright | 1.65.2 | Apache-2.0 |
| beautifulsoup4 | 4.15.0 | MIT |
| dnspython | 2.9.2 | ISC |
| aiosmtplib | 5.1.3 | MIT |
| aiosqlite | 0.22.1 | MIT |
| keyring | 25.7.0 | MIT |
| pydantic | 2.13.5 | MIT |
| pytz | 2026.6 | MIT |
| fastapi | 0.165.0 | MIT |
| uvicorn | 0.54.0 | BSD-3-Clause |
| mcp | 2.3.0 | MIT |

Développement uniquement : pytest (MIT), pytest-asyncio (Apache-2.0). Aucune dépendance n'est sous une licence incompatible avec un usage interne de l'AGPL. Les dépendances de bureau `pystray` et `Pillow` ont été retirées avec l'application de bureau (inventaire n° 40).

### JavaScript (cockpit, `web/`)

| Bibliothèque | Version | Licence |
|---|---|---|
| supabase-js | 2.118.0 | MIT |

Leaflet (BSD-2-Clause) n'est plus utilisé (fonctions cartographiques retirées).

## 5. Données et services

- API Recherche d'entreprises, SIRENE, BODACC : données publiques (Licence ouverte Etalab) ; la source est citée dans chaque fait enregistré (phase 5).
- API Offres d'emploi de France Travail : conditions d'utilisation et stockage autorisé à vérifier avant intégration (phase 5).
- Vérification d'adresses : Reoon, offre gratuite (décision Q5) ; conditions à relire en phase 5.
- API Claude : compte de crédits prépayés dans un workspace dédié (décision Q10) ; aucun appel réel avant la phase 10.

## 6. RGPD (prospection B2B)

Base légale : intérêt légitime ; information au premier message (mention en pied) ; opposition simple et immédiate (désinscription, liste `oppositions`) ; durée de conservation des contacts inactifs **à définir par Florian** (question A-6) ; registre de traitement tenu par NOWEL RH. À faire relire avant la mise en service.
