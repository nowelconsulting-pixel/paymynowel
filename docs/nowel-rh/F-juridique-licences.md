# F — Licences et propriété intellectuelle (à documenter, non bloquant)

> Ce document recense des obligations et des questions. Il ne constitue pas un avis juridique. Contexte arrêté par Florian : NOWEL RH est une application à **usage strictement interne**, ni commercialisée ni distribuée.

## 1. Sellbird

- Versions 0.4.0 et suivantes (dont 0.5.0, base du projet) : **GNU AGPL-3.0-only**, droits de Voyage Studios LLC (fichiers `LICENSE` et `NOTICE` de l'archive). Les versions antérieures (nom « Harvey », 0.3.x) étaient sous licence MIT.
- Usage interne sans distribution : l'AGPL n'impose pas de publier le code. Restent à respecter :
  - **Conserver** `LICENSE`, `NOTICE` et les mentions de droits d'auteur existantes.
  - **Marquer les fichiers modifiés** (version modifiée : mention visible des modifications et de leur date — AGPL § 5 a). En pratique : un en-tête « Modifié par NOWEL RH, AAAA-MM-JJ » dans chaque fichier Sellbird modifié, plus un `CHANGELOG-NOWEL-RH.md`.
  - **Utilisateurs à distance (§ 13)** : les personnes qui utilisent le logiciel modifié à travers un réseau doivent pouvoir obtenir son code source. Pour un usage interne, l'accès des utilisateurs (Florian, éventuels collaborateurs) au dépôt privé suffit ; à vérifier si un tiers (prestataire, client) venait à accéder à l'interface.
  - **Mentions légales de l'interface (§ 5 d)** : si l'interface d'origine affiche des mentions légales (licence, absence de garantie), le cockpit conserve une page « À propos / licences » équivalente.
  - **Marque** : ne pas utiliser « Sellbird » comme nom du produit.
- Dépendances : produire en phase 1 la liste des licences des dépendances Python et JavaScript (`pip-licenses` ou équivalent), à joindre à `docs/LEGAL.md`.

## 2. Socle GRAFFAGNINO

- Le code du socle a été écrit dans le cadre de la mission de développement commercial de Florian pour DISTRIBUTEUR GRAFFAGNINO. **Question à vérifier** : à qui appartiennent les droits sur ce code (contrat de mission, clause de cession ou de propriété intellectuelle) ?
- Approche retenue : documenter la question dans `docs/LEGAL.md` ; ne reprendre que le **modèle générique** (structure, patterns, composants non spécifiques) ; ne reprendre **aucune donnée**, aucun contenu métier ni élément géographique de GRAFFAGNINO ; ne jamais se connecter au projet Supabase de GRAFFAGNINO.
- Non bloquant pour le développement ; à trancher par Florian avant la mise en service.

## 3. Données et services

- API Recherche d'entreprises, SIRENE, BODACC : données publiques (Licence ouverte Etalab) ; citer la source dans les faits enregistrés.
- API Offres d'emploi France Travail : vérifier les conditions d'utilisation et le stockage autorisé avant intégration (phase 5).
- RGPD (prospection B2B) : base légale intérêt légitime, information au premier message, opposition simple et immédiate, durée de conservation définie, registre de traitement à tenir par NOWEL RH. À faire relire.

## 4. À produire dans `docs/LEGAL.md` (phase 1)

1. Tableau des composants : origine, licence, version, fichiers concernés.
2. Liste des obligations AGPL et comment chacune est respectée.
3. Question GRAFFAGNINO : état, décision attendue.
4. Licences des dépendances.
5. Points RGPD et liens vers le registre.
