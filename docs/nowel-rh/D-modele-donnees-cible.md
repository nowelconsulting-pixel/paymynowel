# D — Modèle de données cible (Supabase / PostgreSQL)

Une seule base Postgres. Les tables du socle GRAFFAGNINO sont gardées et élargies, celles de Sellbird sont portées ou fusionnées, six tables nouvelles portent les évolutions métier. Les noms sont indicatifs : Claude Code les fixe en phase 2 et documente tout écart. Noms retenus et correspondance avec Sellbird : `docs/decisions/2026-12-01-conventions-schema.md` (colonnes Sellbird gardées en anglais, nouvelles colonnes en français, validé par Florian le 01/12/2026).

Règles communes : clé primaire UUID (ou texte si Sellbird l'exige, à justifier) ; `created_at` / `updated_at` en `timestamptz` ; RLS sur chaque table ; écritures du navigateur limitées aux tables métier éditables ; journal par triggers uniquement.

| Table | Vient de | Contenu principal | Contraintes clés |
|---|---|---|---|
| `profiles` | Socle | Utilisateurs, rôle (`admin`, `user`, `lecture`), actif | Dernier administrateur protégé (trigger du socle) |
| `parametres` | Socle (+ réglages Sellbird non secrets) | Clé / valeur JSON : `schema_version`, seuils, plafonds, plages d'envoi, réglages des agents | Écriture : administrateurs |
| `reglages_moteur` | Sellbird `settings` *(décision du 01/12/2026, validée par Florian)* | État technique du moteur, en clé / valeur texte : interrupteur d'envoi, état du cerveau, marqueurs par adresse, par compte ou par personne. Ce ne sont pas des réglages métier | Écriture : moteur seul ; lecture : utilisateurs actifs |
| `documents` (+ bucket) | Socle | Propositions, contrats, exports | Privé |
| `comptes` | Socle `prospects` + Sellbird `companies`, `register` | Raison sociale, SIREN (unique), SIRET siège, NAF, tranche et effectif, IDCC déclarée(s) et certitude, adresse, domaine, site, état de la relation (active, veille, sommeil, close), date de réveil, exclusion (client, refus, concurrent), responsable | SIREN unique ; un compte exclu ne peut recevoir aucun message |
| `personnes` | Socle `contacts` + Sellbird `prospects` | Nom, fonction, rôle dans l'achat (utilisateur, relais, prescripteur, évaluateur économique, porteur, décideur, opposant, expert-comptable), pouvoir, influence, engagement, intérêt, principal, e-mail, statut de vérification, téléphone, lien LinkedIn saisi à la main, statut (en poste, partie), source, certitude, désinscrite | Une adresse = une personne ; un seul principal par compte ; nom ou entreprise obligatoire |
| `relations` | Nouvelle | Personne A → personne B : hiérarchique, fonctionnelle, influence, opposition ; certitude ; source | Pas de doublon (A, B, type) |
| `observations` | Sellbird `observations`, `signal_codes` | Fait sourcé : sujet (compte ou personne), code, valeur, preuve (URL, extrait), collecteur, certitude, constaté le, expire le, remplacé par | Un fait contredit est remplacé, jamais écrasé |
| `signal_codes` | Sellbird | Catalogue des codes (11 gardés + signaux paie), libellé, niveau par défaut, durée de vie, coût, actif | — |
| `signaux` | Nouvelle | Événement commercial dérivé d'observations : compte, personne, code, niveau (faible, intermédiaire, fort, immédiat), date d'effet, fin de validité, action recommandée, urgence, intervention humaine requise, traité | Un signal immédiat crée une alerte (trigger ou moteur) |
| `email_patterns` | Sellbird | Format d'adresse par domaine | — |
| `opportunites` | Nouvelle (doc 09 § 5) | Compte, offre, maturité (inconnue, besoin probable, besoin exprimé, prêt), force de relation, grille (douleur, déclencheur, circuit, coût actuel, échéance), valeur estimée (bulletins, prix), étape post-transmission (rendez-vous, proposition, négociation, client, sans suite + motif), dates | Motif obligatoire pour « sans suite » ; plusieurs opportunités successives par compte |
| `campagnes` | Sellbird `campaigns` | Segment, séquence, playbook et version utilisés | — |
| `conversations` | Sellbird `conversations` | Compte, personne, canal, statut, intention, dernière activité | — |
| `messages` | Sellbird `conversations.thread_json` normalisé + `processed_replies` | Un message reçu ou envoyé : sens, date, sujet, corps, identifiant de boîte, identifiant de message externe | Identifiant externe unique (pas de double traitement) |
| `outbox` | Sellbird | Brouillon : compte, personne, étape, objet, corps, versions, justification (faits utilisés), statut (à valider, approuvé, rejeté, à corriger, envoyé, bloqué), validé par, validé le, motif de rejet, envoyé le | **Aucun passage à « envoyé » sans `valide_par` et `valide_le`** (contrainte + contrôle avant envoi) |
| `boites_envoi` | Sellbird `mailboxes`, `campaign_mailboxes` | Adresse, fournisseur, plafond, pause, état de préchauffage ; **jetons OAuth hors table** (Vault ou secret serveur) | — |
| `oppositions` | Sellbird `suppressions` + `do_not_contact` | Adresse ou domaine, motif, source, date | Vérifiée au moment de chaque envoi |
| `exchanges` | Socle | Appels, rendez-vous, notes, propositions (les e-mails sont dans `messages`) | Commentaire obligatoire |
| `rendez_vous` | Sellbird `meetings` | Opportunité, date, participants, objectif écrit, dossier de transmission, résultat (bon, moyen, mauvais + note) | — |
| `demandes_entrantes` | Sellbird `leads` | Formulaires du site et demandes spontanées | Crée un signal immédiat |
| `taches` | Socle `etudes` | File de travail des agents : type, compte, paramètres, statut, bail, essais, état de reprise, attente humaine | Un seul traitement actif par clé |
| `executions` | Sellbird `runs`, `actions` | Trace de chaque appel d'agent : agent, compte, entrée résumée, sortie, modèle, durée, coût, prédiction | Lecture seule pour le navigateur |
| `alertes` | Nouvelle | Niveau (immédiat, aujourd'hui, semaine), motif, compte, personne, signal, échéance, résolue par, résolue le | — |
| `playbooks` | Nouvelle (maquette Stratégie) | IDCC, rôle ciblé, axes à vérifier, arguments, problématiques, questions, instructions, prompt, modèles, séquence ; version ; actif | Une version active par (IDCC, rôle) ; versions antérieures restaurables |
| `experiences` | Nouvelle | Hypothèse, variante, segment, critère de succès, période, résultat, décision | — |
| `retours` | Sellbird `feedback` | Motif de rejet, correction, commentaire de Florian | — |
| `evenements` | Socle | Journal inaltérable (triggers) | Non modifiable par l'API |
| `evenements_sortants` | Sellbird `events`, `event_deliveries` | Notifications vers d'autres outils (webhooks) | — |
| `consommation` | Sellbird `usage_log`, `usage_events` | Appels au modèle et coûts par jour | — |

Tables Sellbird non reprises : `texts`, `consents`, `phone_blocks` (SMS retirés) ; `mentions`, `mention_watches`, `social_posts`, `social_playbooks` (reportés : à recréer si la fonction est réactivée) ; `agent_requests` (remplacée par les droits Supabase) . `settings` devient `reglages_moteur` (et non `parametres`, qui garde les réglages métier). `stage_events` (Q7) : l'historique des étapes est dans `evenements` (type « etape ») ; le schéma Postgres expose une vue `stage_events` sur ce journal pour le moteur.

## Contrôles d'intégrité attendus (script `supabase/checks/`)

- personnes sans compte, observations sans sujet, messages sans conversation, alertes sans compte ;
- doublons de SIREN, d'adresse e-mail, d'identifiant de message externe ;
- plus d'un contact principal par compte ;
- message envoyé sans validation enregistrée (**doit toujours être zéro**) ;
- message envoyé vers une opposition ou un compte exclu (**doit toujours être zéro**) ;
- opportunité « sans suite » sans motif ;
- signal immédiat sans alerte.
