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
