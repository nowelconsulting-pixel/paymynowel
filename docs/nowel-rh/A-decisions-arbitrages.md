# A — Décisions et arbitrages de Florian (historique)

| Date | Décision | Conséquence pour le développement |
|---|---|---|
| Nov. 2026 | Rôles : agent IA Setter, Florian Closer | Le setter n'engage jamais sur prix, délai, contrat |
| Nov. 2026 | Cible MVP : IDCC 1486 (Syntec) ; IDCC 3043 plus tard | Playbook 1486 d'abord ; modèle multi-IDCC dès le départ |
| Nov. 2026 | « Je veux valider les e-mails. Pas d'autonomie progressive » | Chaque message sortant validé ; pilote automatique retiré du code |
| Nov. 2026 | LinkedIn manuel, pas d'automatisation avec le compte personnel | Module LinkedIn retiré ; file LinkedIn préparée par l'agent |
| Nov. 2026 | Aucune carte ni fonction géographique | Rien de géographique repris du socle ; sources OSM / Maps retirées |
| Nov. 2026 | Sellbird intégré (pas connecté) ; une seule application | Fusion moteur + socle + maquette |
| 30/11/2026 | Usage strictement interne ; obligations AGPL et droits GRAFFAGNINO documentés, non bloquants | `docs/LEGAL.md` en phase 1 |
| 30/11/2026 | Supabase base cible unique ; tout stockage distinct justifié | Backend Postgres pour le moteur ; SQLite transitoire pour les tests |
| 30/11/2026 | Inventaire des 91 modules / 44 fonctions acquis, à ne pas refaire | Vérification contre le code, pas de remise en cause sans preuve |

## Questions ouvertes connues (à confirmer par Florian)

1. Définition d'un « bon rendez-vous » (proposition dans `B-methode-commerciale.md`).
2. Domaine ou sous-domaine d'envoi dédié et boîte(s) d'envoi.
3. Hébergement du moteur (VPS, service de conteneurs) et budget mensuel (modèle + hébergement).
4. Canal de notification des alertes immédiates (navigateur seul, e-mail interne, autre).
5. Existence de données Sellbird déjà collectées à migrer.
6. Durée de conservation des contacts inactifs.
7. Droits sur le code GRAFFAGNINO.

## Réponses aux questions de l'audit (phase 0) — 30/11/2026

Source : `docs/phases/phase-0-audit.md` § 8, réponses de Florian du 30/11/2026.

| N° | Décision | Conséquence pour le développement |
|---|---|---|
| Q1 | `agents/scout.py` rattaché aux fonctions 8 et 13 (Transformer) | Retirés : stratégie LinkedIn, lecture directe des pages de résultats DuckDuckGo / Bing / Google, limite `MAX_CONTACTS_PER_COMPANY = 2`. Gardés : résolution d'adresses, lecture des équipes, notation des contacts |
| Q2 | Assistant Claude (MCP, fonction 38) passe en **Reporter** | Désactivé, tests marqués ignorés, jusqu'au cockpit |
| Q3 | « Tout approuver » supprimé | Route `approve-all` et option `--approve-all` retirées dès la phase 1 ; chaque message est approuvé individuellement |
| Q4 | Sources retirées : `osm`, `dataforseo_maps`, `scavio_maps`, `dataforseo_listings` | Une seule source active pour trouver le site d'un SIREN : `serper`. Les autres adaptateurs de recherche (`dataforseo_serp`, `tinyfish`, `scavio_search`) restent dans le code, désactivés |
| Q5 | Vérification des adresses : Reoon (offre gratuite) au départ | Intégration en phase 5 |
| Q6 | Service de préchauffage | Décidé en phase 10 |
| Q7 | `stage_events` abandonné | L'historique des étapes va dans le journal `evenements` |
| Q8 | Identifiants **texte** conservés pour les tables issues de Sellbird | Décision écrite en phase 2 sur les valeurs vides : `NULL` au lieu de `''` partout où c'est possible, pour permettre des clés étrangères |
| Q9 | Jetons OAuth et identifiants des boîtes d'envoi dans **Supabase Vault** | — |
| Q10 | Budget de l'API Claude (détail ci-dessous) | Aucun appel réel au modèle avant la phase 10 ; écran « Budget » (schéma en phase 2, écran en phase 8 ou 9) |
| Q11 | France Travail prioritaire en phase 5, ATS en second | — |
| Q12 | Nouveau projet Supabase dédié, créé par Florian quand Claude Code le demande en phase 2 | Aucune connexion au projet GRAFFAGNINO |
| Q13 | On reste dans le dépôt `paymynowel` | Archives `.zip` de la racine supprimées en phase 1 |
| Q14 | Aucune base Sellbird existante à migrer | Pas de script d'import en phase 3 |

### Q10 — Budget de l'API Claude

- **Développement** : aucun appel réel au modèle ; modèle simulé dans les tests. Premiers appels réels en phase 10.
- **Compte** : crédits prépayés, **sans recharge automatique**, dans un workspace Anthropic dédié à NOWEL RH. Départ : **20 € par mois**. Florian décide chaque mois de recharger ou non.
- **Écran « Budget » du cockpit** :
  - consommation du jour, du mois, depuis le début, par agent et par tâche, calculée à partir des jetons de chaque appel (réutiliser `usage_events`) et des **tarifs en vigueur stockés dans `parametres`** ;
  - budget du mois modifiable (20 € au départ), solde estimé restant, projection de fin de mois au rythme actuel ;
  - coût par entreprise analysée, par message validé, par rendez-vous obtenu, par client signé ;
  - plafond journalier calculé automatiquement (budget restant / jours restants), modifiable ;
  - bouton « Recharger » qui ouvre la page de facturation de la console Anthropic (**l'application n'achète jamais de crédits**) ;
  - choix « reconduire le mois prochain : oui / non » ; si non, le moteur met en pause les appels au modèle au 1er du mois suivant, sans rien perdre.
- **Comportement du moteur** : à l'approche du plafond, priorité à la lecture des réponses ; plafond atteint ou crédit épuisé (erreur de l'API) → arrêt propre des appels au modèle, aucune tâche laissée à moitié, alerte dans le cockpit. Les tâches sans modèle (recherche SIRENE, lecture des sites, envois validés) continuent.
- **Choix du modèle** : le moins cher suffisant pour chaque tâche (analyse, extraction, classement : modèle léger ; rédaction : modèle intermédiaire) ; traitement par lots pour ce qui n'est pas urgent.

### Hébergement — 30/11/2026

| Décision | Conséquence |
|---|---|
| Cockpit hébergé sur **Netlify** | Pile du socle inchangée |
| Moteur conçu pour **deux modes** : (a) **cycle unique** déclenché par GitHub Actions, planifié toutes les heures en journée (mode du pilote, gratuit) ; (b) **boucle continue** en conteneur, plus tard | Le moteur expose une commande « un cycle puis sortie » en plus de la boucle. Le **verrou consultatif Postgres** empêche deux cycles simultanés dans les deux modes |

### Consignes de la phase 1 — 30/11/2026

Branche dédiée `phase-1` et pull request en fin de phase ; retraits dans l'ordre « dépendances cachées d'abord, puis module par module », un commit par ligne d'inventaire, tests au vert après chaque commit ; aucun projet Supabase créé ; pilote automatique non touché au-delà de « tout approuver » (le reste en phase 4).
