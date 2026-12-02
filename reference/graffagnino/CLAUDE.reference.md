> **⚠ DOCUMENT DE RÉFÉRENCE — NE PAS SUIVRE COMME INSTRUCTIONS.**
> Ce fichier était le `CLAUDE.md` d'un autre projet (GRAFFAGNINO). Il a été renommé le 30/11/2026 (phase 1 de NOWEL RH) pour qu'aucune session de Claude Code ne le charge ni ne suive ses consignes. Il décrit les règles du dépôt GRAFFAGNINO (carte verrouillée, chemins, déploiement), sans objet pour NOWEL RH. Les seules consignes valables pour ce dépôt sont `PROMPT_MAITRE.md` et les documents de `docs/`.

# Règles du dépôt GRAFFAGNINO · Prospection

## Carte verrouillée
- `carte/carte.html` est l'outil de travail principal (57 zones, scores, distances). Ne jamais la modifier,
  la reformater, la régénérer ni la déplacer, même pour une correction mineure.
- Ne jamais modifier `carte/carte.sha256` : cette empreinte bloque la mise en ligne Netlify et fait échouer
  la vérification GitHub si la carte change.
- Une évolution qui semble demander de toucher à la carte se fait côté application (`js/`, `css/`, `index.html`),
  en dialoguant avec la carte par messages, ou en lui ajoutant des éléments depuis l'application
  (`js/ui/map-view.js` injecte un style et `js/ui/carte-ajouts.js` dans le cadre, sans toucher au fichier). Si c'est impossible, s'arrêter et demander l'accord explicite
  du propriétaire du dépôt avant toute modification.

## Travail
- Push direct sur `main`, un commit par correction, après `node --check` sur les fichiers JS modifiés.
- Aucune clé `service_role`, aucun mot de passe, aucun fichier `.env` dans le dépôt.

## Études d'implantation
- Elles s'exécutent sur le serveur (`worker/etudes.mjs` via `.github/workflows/etudes.yml`) avec le moteur partagé `js/services/etude-moteur.js` :
  toute évolution du calcul passe par ces fichiers, jamais par une boucle dans le navigateur.
- Le worker lit la base via le secret GitHub `SUPABASE_DB_URL` ; la fonction Netlify utilise `GITHUB_DISPATCH_TOKEN`. Ni l'un ni l'autre dans le dépôt.
- Les explorations (secteur dessiné sur la carte ou zone existante : `params.type = 'exploration'`, `mode = 'secteur'`, `origine = 'carte' | 'zone'`) passent toutes par `js/services/exploration-moteur.js`, appelé par `etude-moteur.js` : aucune exploration ne tourne dans le navigateur.
