# Décision — Contrôle humain renforcé (phase 4)

Date : 01/12/2026 · Phase 4 · PROMPT_MAITRE § 2 (règle 6) et § 11 (phase 4) · Inventaire n° 21 (`sending_mode.py`, « Retirer »).

## Inventaire (avant retrait)

Un seul chemin envoie vraiment : `Sender._drain_due` → `provider.send_email`. Les messages y arrivent par quatre producteurs (rédaction d'une campagne par `writer`, mise en file d'une campagne par `sender`, réponse rédigée par `handler`, première réponse à une demande entrante par `leads`) et deux voies d'accord humain (`sellbird outbox --approve` et la route d'accord du tableau de bord, qui appellent `StateManager.approve_outbox`).

Le pilote automatique touchait : `sending_mode.py` (bascule à chaud), `config.py` (`channels.email.require_approval`, écriture et relecture du fichier), les quatre producteurs (statut `approved` et `approved_by = 'autopilot'` quand l'accord n'était pas exigé), `gate.autopilot_review` (relecture des messages accordés par personne) et ses réglages, `state.requeue_autopilot_approved`, les routes `GET/POST /api/sending-mode` et les textes du tableau de bord (`dashboard.py`, `web/app.js`), `sellbird status`.

## Décisions

1. **Plus de pilote automatique, ni réglage, ni bascule.** Les producteurs créent toujours un message « à valider » (`pending_review`). `sending_mode.py` est supprimé ; ce qu'il contenait d'autre (le texte « envoi retenu », sans lien avec le pilote) passe dans `sellbird/send_hold.py`. Un fichier de configuration qui contient encore `require_approval` est lu sans erreur et la clé est ignorée : la valeur ne change plus rien (aucune voie vers l'envoi sans accord).
2. **Accord humain enregistré = qui et quand.** Un message n'est envoyé que si `approved_by` nomme un humain (ni vide, ni `autopilot`, ni `earlier`, l'étiquette « accord sans auteur connu ») et si `valide_le` est daté. Le moteur n'a qu'une identité humaine locale, `you` (l'opérateur de `sellbird outbox --approve` et du tableau de bord) ; le cockpit (phase 8) enregistrera l'utilisateur Supabase, par le trigger de 0005. `StateManager.add_outbox_item` refuse désormais de créer un message approuvé, en cours d'envoi ou envoyé sans auteur humain.
3. **La garde avant envoi refuse** (`gate.human_control_problems`, appelée par `Sender._blocked` après les contrôles existants) :
   - sans accord humain enregistré → le message revient « à valider » ;
   - sans mention d'information : un message de prospection (`sequence`) dont le corps envoyé ne contient pas la ligne d'opposition (`compliance.opt_out_line`) ;
   - vers une opposition (adresse ou domaine) : contrôle existant, gardé ;
   - vers un compte exclu (`comptes.exclusion` : client, refus, concurrent) ;
   - vers un compte dont la convention déclarée n'est pas vérifiée (`comptes.idcc` non vide et `idcc_certitude` ≠ `verifie`) : le message serait fondé sur une convention non confirmée.
4. **Chaque refus est journalisé** : une action `envoi_bloque` (agent `sender`) avec l'identifiant du message, le destinataire et le motif, en plus du statut et du motif écrits sur le message. Sur Postgres, le changement de statut est aussi tracé par le journal `evenements` (triggers de 0005).
5. **Relecture automatique retirée.** `gate.autopilot_review` relisait les messages que personne n'avait validés (liens vers un autre domaine, numéro de téléphone, demande d'argent, citation des consignes) ; avec un accord humain obligatoire, elle n'a plus d'objet et part avec le pilote, ainsi que ses réglages `channels.email.link_domains` et `phone_numbers`, et `inbound.answers_wait_for_approval`. Le code reste dans l'historique git (QA14 : la réutiliser comme avertissement au relecteur dans le cockpit ?). Le fencing des textes extérieurs (`untrusted.py`) est gardé.
6. **Base de données** : migration Supabase `0015` qui refuse `approved_by` = `autopilot` ou `earlier` sur un message approuvé, en cours d'envoi ou envoyé. SQLite v28 ajoute à `comptes` les colonnes `exclusion`, `idcc` et `idcc_certitude` du schéma cible, pour que la garde lise la même chose sur les deux bases.

## Choix prudents à confirmer (questions-en-attente)

- QA12 : un compte **sans** convention déclarée n'est pas bloqué (le message n'est pas « fondé sur une convention »). Plus strict possible : n'écrire qu'aux comptes dont l'IDCC est vérifiée.
- QA13 : la « mention d'information » est, pour l'instant, la ligne d'opposition ajoutée sous chaque message de prospection. Le texte RGPD définitif (qui écrit, pourquoi, droit d'opposition) est à rédiger et à faire relire (F-juridique) avant la mise en service.
- QA14 : la détection des liens, adresses et numéros « plantés » (ancienne relecture automatique) pourrait aider le relecteur humain, comme avertissement dans le cockpit (phase 8). À reprendre ?
