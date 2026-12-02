# Décision — Le parcours relationnel remplace `deals.py` (phase 6, version pilote)

Date : 01/12/2026 · Consigne de Florian (passe de nuit) : phase 6 utile au pilote, sans écran.

## Décision

1. `engine/sellbird/parcours.py` porte désormais la progression commerciale. Avant la transmission au closer, il n'y a aucune étape. La progression est **calculée** à partir des faits et des échanges, sur deux axes :
   - **maturité** : inconnue, besoin probable, besoin exprimé, prêt ;
   - **force de la relation** : aucun contact, contact secondaire, porteur engagé, décideur engagé.
2. **Règles de calcul** (B-methode-commerciale.md) :
   - force : le plus haut rôle engagé (engagement ≥ 2, soit une réponse). Le décideur donne « décideur engagé » ; le porteur ou l'évaluateur économique (RAF, DAF) donne « porteur engagé » ; toute autre personne engagée donne « contact secondaire » ;
   - maturité « prêt » : douleur formulée, circuit de décision connu, porteur ou décideur engagé ;
   - maturité « besoin exprimé » : douleur formulée ;
   - maturité « besoin probable » : signal « recrutement paie » ou déclencheur connu.
3. **Transmission et pipeline.** La transmission n'est possible que pour une opportunité « prête ». Le pipeline du socle (rendez-vous, proposition, négociation, client, sans suite avec motif) ne s'applique qu'ensuite. Une étape avant transmission est refusée par le moteur et par la base (contrainte de 0002).
4. **Rôle d'achat.** Il est déduit de la fonction publiée (certitude « probable » au plus) ; une personne peut le corriger. L'expert-comptable a son rôle, `expert_comptable`, et une relation d'influence vers le décideur.
5. **Relations.** Elles sont déduites des rôles : chacun est relié au décideur par un lien hiérarchique « probable », dont la source est notée.
6. **Cycles longs.** États : active, veille, sommeil (date de réveil obligatoire), close. Une échéance connue met le compte en sommeil jusqu'à 3 mois avant elle. Le réveil, par la date ou par un nouveau signal, crée une alerte ; un compte clos ne se réveille jamais.
7. **Départ d'un interlocuteur.** Il passe « partie » ; son successeur reprend son rôle et ses relations ; les messages qui lui étaient destinés et pas encore partis sont annulés ; l'historique va au journal et Florian est alerté.
8. **`deals.py` n'est pas supprimé.** Il ne sert plus qu'au tableau de bord Sellbird (étapes manuelles, libellés de source), retiré en phase 8 avec lui.
9. **Schéma.** Aucune nouvelle migration Supabase : les tables et colonnes existent déjà (0002). SQLite v31 les reprend.
