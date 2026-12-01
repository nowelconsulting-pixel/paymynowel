# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Sourcing français (phase 5 resserrée) : entreprises IDCC 1486 de 10 à 49 salariés.

- ``recherche_entreprises`` : API publique Recherche d'entreprises (sans clé), réseau réel ;
- ``bodacc`` : annonces BODACC (sans clé), réseau réel ;
- ``france_travail`` : offres d'emploi paie, prêt à brancher (clé à venir), simulé en test ;
- ``enrichissement`` : site, dirigeant ou RAF, adresse vérifiée (Reoon), prêt à brancher ;
- ``pipeline`` : enregistre comptes, personnes et faits sourcés (source, certitude, lien).

Chaque appel réseau passe par ``limiteur`` : 7 appels par seconde au plus, toutes API confondues.
"""
