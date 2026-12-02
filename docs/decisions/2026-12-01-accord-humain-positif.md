# Décision — Accord humain par règle positive (migration 0016)

Date : 01/12/2026 · Demande de Florian (A.1 à A.5) · Le schéma est validé une fois 0016 jouée.

## Ce que fait 0016

1. **Accord** (`garde_outbox`) : passer un message à « approved » (création ou changement de statut) n'est permis qu'à un utilisateur authentifié, actif, de rôle admin ou user (`can_write()`). `approved_by` (son uuid) et `valide_le` (`now()`) sont posés par le trigger, quoi que l'appelant écrive. Le moteur (service_role, sans utilisateur) n'approuve jamais.
2. **Transitions** :
   - pas de création à « sending », « sent » ou « failed » ;
   - « sending » seulement depuis « approved » ;
   - « sent » et « failed » seulement depuis « sending » ;
   - « sending » → « approved » permis : le moteur remet en file un envoi qui n'a pas eu lieu, l'accord reste.
3. **Contenu figé** : un message en cours d'envoi ou envoyé ne change plus de sujet, de corps ni de destinataire. Une seule exception : au passage à « envoyé », le moteur enregistre le texte réellement parti, qui commence par le texte approuvé et se termine par les mentions ajoutées en bas.
4. **Réécriture par le moteur** d'un message approuvé : retour à « pending_review », accord effacé. Réécrit par une personne : nouvel accord à son nom.
5. **Playbooks** (`garde_playbook`) : activer une version est réservé à un utilisateur authentifié ; `valide_par` et `valide_le` sont posés par le trigger ; une version proposée par l'agent reste inactive.
6. **Journal** : TRUNCATE révoqué pour tous les rôles, et un trigger le refuse même au propriétaire.
7. **Fonctions de compatibilité** (`datetime`, `julianday`, `json_valid`, `json_extract`, `instr`) : exécutables par `service_role` seulement.
8. **Intégrité** : contrôle critique n° 14, « accord qui ne correspond à aucun profil ».
9. **Commentaires** de 0001 (réglages du moteur dans `reglages_moteur`) et de 0015 (complétée par 0016) mis à jour. La contrainte de 0015 reste en place.

## Conséquences pour le moteur

- **Refus avant tout envoi** (garde, adresse, prospect manquant) : « failed » n'est plus possible depuis « approved ». Le message devient « a_corriger » ; « annulé » s'il manque le prospect ou si Precleared refuse. Après la prise en main (« sending »), un refus reste « failed ».
- **`approve_outbox` du moteur** (opérateur local « you ») ne fonctionne que sur SQLite. Sur Postgres, l'accord vient du cockpit (écran de validation, C.3).
- **Banc Postgres des tests** :
  - un utilisateur authentifié de banc (`request.jwt.claims`) rejoue chaque accord affirmé par un test : `approve_outbox`, `add_outbox_item` approuvé, envoyé ou en échec ;
  - un test qui marque « envoyé » un message approuvé passe d'abord par « sending », et seulement pour un appel venu d'un fichier de test ;
  - les écritures directes des tests passent en mode `replica` (hors gardes), avec le trigger de banc et la datation d'exclusion en `ENABLE ALWAYS`.
- **Couche de compatibilité Supabase** : `auth.uid()` lit aussi `request.jwt.claims` (sub), comme Supabase.

## Plus tard (après mise en service)

Dernière activité sur `personnes` et purge des contacts inactifs (A.6).
