# Kit Claude Code — NOWEL RH

Ce kit contient le prompt maître à donner à Claude Code et les documents de référence dont il a besoin. Rien n'a été codé ni migré.

## Contenu

| Fichier | Rôle |
|---|---|
| `PROMPT_MAITRE.md` | Le prompt à copier dans Claude Code |
| `docs/nowel-rh/A-decisions-arbitrages.md` | Vos décisions, datées, et les questions ouvertes |
| `docs/nowel-rh/B-methode-commerciale.md` | Setter / closer, grille, signaux, cycles longs, axes IDCC |
| `docs/nowel-rh/C-inventaire-fusion.md` | Les 44 fonctions Sellbird et leur décision, le socle, la maquette, les recouvrements |
| `docs/nowel-rh/D-modele-donnees-cible.md` | Tables Supabase cibles et contrôles d'intégrité |
| `docs/nowel-rh/E-ux-cockpit.md` | Cockpit en quatre zones, écrans, alertes, parcours type |
| `docs/nowel-rh/F-juridique-licences.md` | AGPL en usage interne, question GRAFFAGNINO, RGPD |

## Préparer le dépôt (une fois, avant de lancer Claude Code)

1. Créez un **nouveau dépôt privé** GitHub, par exemple `nowelconsulting-pixel/nowel-rh`. Ne travaillez pas dans le dépôt GRAFFAGNINO.
2. Copiez-y :
   - le dossier `docs/nowel-rh/` de ce kit → `docs/nowel-rh/` ;
   - l'archive Sellbird 0.5.0 décompressée → `vendor/sellbird-0.5.0/` (avec `LICENSE` et `NOTICE`) ;
   - une copie du dépôt GRAFFAGNINO **sans** `.git`, sans `.env`, sans données → `reference/graffagnino/` ;
   - les documents `docs/CRM-MODELE/00` à `09` du dépôt GRAFFAGNINO → `docs/CRM-MODELE/` ;
   - la maquette décompressée (`nowel-rh-maquette.zip`) → `reference/maquette/`.
3. Vérifiez qu'aucun secret n'est copié (fichiers `.env`, clés, jetons).
4. Ne créez **pas** encore de projet Supabase : Claude Code le demandera en phase 2, après validation du schéma.

## Lancer Claude Code

1. Ouvrez Claude Code à la racine du dépôt `nowel-rh`.
2. Collez le contenu de `PROMPT_MAITRE.md` (ou demandez : « Lis `PROMPT_MAITRE.md` et applique-le »). Gardez le fichier dans le dépôt : Claude Code pourra y revenir à chaque session.
3. Claude Code commence par la **phase 0 (audit)** et s'arrête avec un rapport `docs/phases/phase-0-audit.md`.
4. À chaque fin de phase, relisez le compte rendu, répondez aux questions, puis dites « Phase validée, passe à la phase N+1 ».

## Conseils

- Une session de Claude Code par phase évite de saturer son contexte ; le compte rendu de phase fait le lien.
- Si Claude Code propose de rouvrir une décision, demandez-lui la preuve dans le code.
- Les envois réels n'arrivent qu'en phase 10, et chacun passe par vous.
