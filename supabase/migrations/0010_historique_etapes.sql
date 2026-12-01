-- NOWEL RH · Migration 0010 — Ordre d'insertion (rowid) et historique des étapes dans le journal.
-- La table stage_events de Sellbird n'est pas reprise : l'historique des étapes va dans le journal
-- inaltérable (evenements, type « etape »). Pour que le moteur garde le même SQL, stage_events est
-- une VUE sur ce journal ; y insérer une ligne écrit l'entrée de journal correspondante.

begin;

-- Ordre d'insertion. Le moteur départage les lignes de même date par « rowid » (l'ordre
-- d'insertion de SQLite). Ces tables reçoivent une colonne rowid : un numéro croissant attribué
-- à l'insertion, de même sens. Le SQL du moteur reste identique sur les deux bases.
do $$ declare t text; begin
  foreach t in array array['demandes_entrantes', 'evenements_sortants', 'rendez_vous', 'actions_moteur',
                           'observations', 'evenements'] loop
    if not exists (select 1 from information_schema.columns
                   where table_schema = 'public' and table_name = t and column_name = 'rowid') then
      execute format('alter table public.%I add column rowid bigint generated always as identity', t);
      execute format('create index if not exists %I on public.%I (rowid)', t || '_rowid_idx', t);
    end if;
  end loop;
end $$;

-- Historique des étapes d'une personne dans le journal (décision Q7).
create or replace view public.stage_events with (security_invoker = true) as
  select e.id,
         e.entite_id                          as prospect_id,
         coalesce(e.avant->>'stage', '')       as from_stage,
         coalesce(e.apres->>'stage', '')       as to_stage,
         coalesce(e.apres->>'changed_by', '')  as changed_by,
         e.commentaire                         as reason,
         e.created_at,
         e.rowid
  from public.evenements e
  where e.entite = 'personnes' and e.type = 'etape';

create or replace function public.journaliser_etape() returns trigger
language plpgsql security definer set search_path = '' as $$
declare compte text;
begin
  select company_id into compte from public.personnes where id = new.prospect_id;
  perform public.journal(compte, 'personnes', new.prospect_id, 'etape',
                         jsonb_build_object('stage', coalesce(new.from_stage, '')),
                         jsonb_build_object('stage', new.to_stage, 'changed_by', coalesce(new.changed_by, 'sellbird')),
                         coalesce(new.reason, ''));
  return new;
end $$;
revoke execute on function public.journaliser_etape() from public, anon, authenticated;
drop trigger if exists stage_events_journal on public.stage_events;
create trigger stage_events_journal instead of insert on public.stage_events
  for each row execute function public.journaliser_etape();

revoke all on public.stage_events from anon, authenticated;
grant select on public.stage_events to authenticated;
grant select, insert on public.stage_events to service_role;

insert into public.parametres (cle, valeur) values ('schema_version', '10'::jsonb)
on conflict (cle) do update set valeur = excluded.valeur, updated_at = now()
  where (public.parametres.valeur)::int < (excluded.valeur)::int;

commit;
