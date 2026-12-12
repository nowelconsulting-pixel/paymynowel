# 2026-11-30 — Contenu de `web/` en phase 1

**Contexte.** PROMPT_MAITRE § 11 (phase 1) : « `web/` (cockpit, à partir du socle GRAFFAGNINO nettoyé selon 04-GUIDE-DUPLICATION.md) ». L'audit (§ 6.2) montre que les écrans métier du socle (`dashboard-view`, `briefing`, `crm-view`, `record-panel`, `relances-view`, `pipeline-ui`, `admin-view`, `appel`, `elan`, `documents-view`, `entreprises-view`) et les services `prospects.js` / `pipeline.js` dépendent du modèle GRAFFAGNINO (emplacement, `zone_id`, typologies de sites, moteur de score géographique) : environ 230 références à retirer ou réécrire.

**Options.**
1. Copier tous ces écrans dans `web/` et les « nettoyer » maintenant : travail important sur un modèle (emplacements) qui sera remplacé en phase 2 (`comptes`, `personnes`) et des écrans remplacés en phase 8 (cockpit à quatre zones) — double travail, risque d'écrans à moitié fonctionnels.
2. Mettre dans `web/` uniquement les couches génériques, sans référence géographique, et reprendre les écrans métier en phase 8 à partir de `reference/graffagnino/` (nettoyée de ses fichiers géographiques).

**Choix.** Option 2, la plus prudente et la plus facile à annuler. `web/` contient : accès aux données (`GA.repo`, adapté pour ne pas planter sans projet Supabase), authentification (`GA.auth`), permissions (`GA.perm`), images, écrivain Excel générique (`GA.xlsx`, sans l'export CRM GRAFFAGNINO), utilitaires d'interface (`GA.ui`, sans `zoneChip` / `zoneOptions` / `km`), page de connexion, styles du socle, une coquille d'application et une configuration NOWEL RH sans aucune adresse ni clé du projet GRAFFAGNINO (`sessionKey: 'nrh.auth.v1'`). Le pipeline du socle est configuré pour l'après-transmission (rendez-vous, proposition, négociation, client, sans suite).

**Conséquences.** Le worker Node (`worker/etudes.mjs`), la fonction Netlify et le workflow `etudes.yml` ne sont pas repris (décision 3 : le moteur Python les remplace). Les écrans métier restent disponibles dans `reference/graffagnino/` pour la phase 8. Question non bloquante ajoutée à `docs/phases/questions-en-attente.md`.
