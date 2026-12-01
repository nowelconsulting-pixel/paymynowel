-- NOWEL RH · Migration 0007 — Paramètres initiaux et version du schéma.
-- Rejouable : une valeur déjà présente (modifiée par Florian) n'est jamais écrasée, sauf
-- schema_version, qui suit toujours la dernière migration jouée.

begin;

insert into public.parametres (cle, valeur) values
  -- Budget de l'API Claude (décision Q10 du 30/11/2026).
  ('budget_mois_eur', '20'::jsonb),
  ('budget_reconduction', 'true'::jsonb),
  ('budget_plafond_jour_eur', 'null'::jsonb),        -- null = calculé : budget restant / jours restants
  ('budget_seuil_priorite_reponses', '0.8'::jsonb),  -- au-delà de 80 % du plafond du jour : réponses d'abord
  -- Tarifs en vigueur (euros par million de jetons, par modèle), à renseigner avant les premiers
  -- appels réels (phase 10) ; aucun appel réel avant.
  ('tarifs_modeles', '{}'::jsonb),
  ('modeles_par_tache', '{"analyse": "leger", "extraction": "leger", "classement": "leger", "redaction": "intermediaire"}'::jsonb),
  -- Envoi
  ('fuseau_horaire', '"Europe/Paris"'::jsonb),
  ('envoi_pause', 'false'::jsonb)
on conflict (cle) do nothing;

insert into public.parametres (cle, valeur) values ('schema_version', '7'::jsonb)
on conflict (cle) do update set valeur = excluded.valeur, updated_at = now();

commit;
