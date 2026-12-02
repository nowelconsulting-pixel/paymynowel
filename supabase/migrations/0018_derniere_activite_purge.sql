-- NOWEL RH · Migration 0018 — Dernière activité d'une personne et purge des contacts inactifs.
-- La purge supprime les personnes sans activité depuis une durée paramétrable (24 mois par défaut,
-- engine/deploy/sellbird.nowel-rh.yaml) et ce qui les concerne. La liste d'opposition (oppositions)
-- n'est jamais purgée : elle n'est pas rattachée aux personnes.
-- Pendant une purge (réglage de transaction nrh.purge = 'on'), le journal note seulement la
-- suppression et l'identifiant, sans recopier les données personnelles supprimées.

begin;

alter table public.personnes add column if not exists derniere_activite timestamptz;
create index if not exists personnes_activite_idx on public.personnes (coalesce(derniere_activite, created_at));

create or replace function public.journaliser() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  avant jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) - 'updated_at' end;
  apres jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) - 'updated_at' end;
  cle   text := coalesce(apres->>'id', avant->>'id', apres->>'cle', avant->>'cle', '');
  type_ text;
begin
  if tg_op = 'UPDATE' and avant is not distinct from apres then
    return new;
  end if;
  type_ := tg_table_name || case tg_op when 'INSERT' then '_ajout' when 'UPDATE' then '_modif' else '_suppr' end;
  if tg_table_name = 'outbox' and tg_op = 'UPDATE' and (avant->>'status') is distinct from (apres->>'status') then
    type_ := 'outbox_' || (apres->>'status');
  end if;
  if tg_table_name = 'actions_moteur' then
    type_ := 'moteur_' || coalesce(nullif(apres->>'action_type', ''), 'action');
  end if;
  if tg_op = 'DELETE' and coalesce(current_setting('nrh.purge', true), '') = 'on' then
    -- Purge RGPD : l'identifiant seulement, jamais les données supprimées.
    perform public.journal(null, tg_table_name, cle, tg_table_name || '_purge', jsonb_build_object('id', cle), null);
    return old;
  end if;
  perform public.journal(public.compte_de(tg_table_name, coalesce(apres, avant)), tg_table_name, cle, type_, avant, apres);
  return coalesce(new, old);
end $$;
revoke execute on function public.journaliser() from public, anon, authenticated;

insert into public.parametres (cle, valeur) values ('schema_version', '18'::jsonb)
on conflict (cle) do update set valeur = excluded.valeur, updated_at = now()
  where (public.parametres.valeur)::int < (excluded.valeur)::int;

commit;
