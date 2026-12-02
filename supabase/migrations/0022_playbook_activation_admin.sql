-- NOWEL RH · Migration 0022 — Seule Florian (administrateur) active une version de playbook.
-- Avant : tout utilisateur qui écrit pouvait l'activer (0016). Désormais : administrateur authentifié seulement,
-- par public.activer_playbook (désactive l'ancienne version et active la nouvelle d'un seul geste ; l'index
-- « une seule version active par IDCC et rôle » reste la dernière garde). Journalisé par le trigger des playbooks.

begin;

create or replace function public.garde_playbook() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.actif and (tg_op = 'INSERT' or not old.actif) then
    if not public.is_admin() then
      raise exception 'Seul un administrateur authentifié active une version de playbook.';
    end if;
    new.valide_par := auth.uid();
    new.valide_le := now();
  elsif tg_op = 'INSERT' then
    new.valide_par := null;
    new.valide_le := null;
  else
    new.valide_par := old.valide_par;
    new.valide_le := old.valide_le;
  end if;
  return new;
end $$;

create or replace function public.activer_playbook(p_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.playbooks%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Seul un administrateur authentifié active une version de playbook.';
  end if;
  select * into v from public.playbooks where id = p_id;
  if not found then
    raise exception 'Version de playbook introuvable.';
  end if;
  update public.playbooks set actif = false where idcc = v.idcc and role_cible = v.role_cible and actif and id <> p_id;
  update public.playbooks set actif = true where id = p_id and not actif;
end $$;
revoke execute on function public.activer_playbook(text) from public, anon;
grant execute on function public.activer_playbook(text) to authenticated;

insert into public.parametres (cle, valeur) values ('schema_version', '22'::jsonb)
on conflict (cle) do update set valeur = excluded.valeur, updated_at = now()
  where (public.parametres.valeur)::int < (excluded.valeur)::int;

commit;
