# 2026-12-01 — Réglages techniques du moteur : table `reglages_moteur`

**Contexte.** `D-modele-donnees-cible.md` prévoit que la table `settings` de Sellbird soit absorbée par `parametres`. Au portage (phase 3), on constate que `settings` sert au moteur de magasin d'états techniques : interrupteur d'envoi, état du cerveau, marqueurs par adresse (« attend votre relecture »), par compte (« quelqu'un a répondu ») ou par personne. Ce sont des centaines de clés, en texte libre, lues par des jointures (`s.key = 'prefixe' || c.id`). `parametres` stocke des réglages métier en JSON, modifiables par Florian depuis le cockpit.

**Options.**
1. Tout mettre dans `parametres` : il faudrait encoder chaque valeur en JSON et réécrire toutes les jointures ; les marqueurs techniques encombreraient l'écran des réglages.
2. Une table distincte `reglages_moteur (key, value, updated_at)`, aux colonnes identiques à `settings`.

**Choix.** Option 2. C'est le moindre risque : les requêtes ne changent que de nom de table, comme pour les autres tables. Côté SQLite, `settings` est renommée `reglages_moteur` (migration v26). La table est en lecture pour les utilisateurs actifs ; l'écriture est réservée au moteur. `parametres` garde les réglages métier (budget, seuils, fuseau…). Migration Supabase `0008_reglages_moteur.sql`.

**Aussi dans 0008.** Une fonction `instr(texte, motif)`, l'équivalent exact de la fonction SQLite du même nom (via `strpos`). Quelques requêtes du moteur l'utilisent pour isoler le domaine d'une adresse e-mail. Une fonction de base triviale et documentée vaut mieux que deux versions de ces requêtes.

**À valider par Florian** (question QA8) : écart au modèle cible (`settings` n'est pas absorbée par `parametres`).
