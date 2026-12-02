-- NOWEL RH · Migration 0020 — Pause globale des envois depuis le cockpit (écran Agents).
-- Le moteur lit déjà reglages_moteur.sending_paused (interrupteur de Sender). Le navigateur n'écrit pas
-- dans reglages_moteur : un administrateur passe par cette fonction, qui journalise qui, quand et pourquoi.
-- Reprendre les envois ne contourne aucune garde : chaque message garde son accord humain (0016/0017).

begin;

create or replace function public.pause_envois(p_pause boolean, p_motif text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  avant text;
begin
  if not public.is_admin() then
    raise exception 'Seul un administrateur met les envois en pause ou les reprend.';
  end if;
  select value into avant from public.reglages_moteur where key = 'sending_paused';
  insert into public.reglages_moteur (key, value)
  values ('sending_paused', case when p_pause then coalesce(nullif(trim(p_motif), ''), 'pause manuelle') else '' end)
  on conflict (key) do update set value = excluded.value, updated_at = now();
  perform public.journal(null, 'reglages_moteur', 'sending_paused',
                         case when p_pause then 'envois_pause' else 'envois_repris' end,
                         jsonb_build_object('pause', coalesce(avant, '') <> ''),
                         jsonb_build_object('pause', p_pause), coalesce(p_motif, ''));
end $$;
revoke execute on function public.pause_envois(boolean, text) from public, anon;
grant execute on function public.pause_envois(boolean, text) to authenticated, service_role;

insert into public.parametres (cle, valeur) values ('schema_version', '20'::jsonb)
on conflict (cle) do update set valeur = excluded.valeur, updated_at = now()
  where (public.parametres.valeur)::int < (excluded.valeur)::int;

commit;
