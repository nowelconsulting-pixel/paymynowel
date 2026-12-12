-- NOWEL RH · Migration 0017 — Ce qui s'ajoute à un message au moment de l'envoi, exactement.
-- Demande de Florian (01/12/2026) : au passage à « envoyé », le moteur enregistre le texte
-- réellement parti. Seul ajout permis : EXACTEMENT le pied de message configuré (mention
-- d'information et coordonnées), enregistré dans parametres.pied_de_message, séparé du texte
-- approuvé par une ligne vide. Aucun pied configuré : aucun ajout permis.
-- Aussi : la prise en main (approved → sending) ne change ni le sujet, ni le corps, ni le destinataire.

begin;

create or replace function public.pied_de_message_permis(avant text, apres text) returns boolean
language sql stable security definer set search_path = '' as $$
  select apres = avant
      or exists (select 1 from public.parametres p
                 where p.cle = 'pied_de_message' and jsonb_typeof(p.valeur) = 'string'
                   and length(p.valeur #>> '{}') > 0
                   and apres = rtrim(avant, E' \t\r\n') || E'\n\n' || (p.valeur #>> '{}'))
$$;
revoke execute on function public.pied_de_message_permis(text, text) from public, anon, authenticated;

create or replace function public.garde_contenu_a_l_envoi() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'sending' and old.status = 'approved'
       and (new.subject, new.body, new.to_email) is distinct from (old.subject, old.body, old.to_email) then
      raise exception 'La prise en main d''un message n''en change pas le contenu.';
    end if;
    if new.status = 'sent' and old.status = 'sending'
       and not public.pied_de_message_permis(old.body, new.body) then
      raise exception 'À l''envoi, seul le pied de message configuré peut s''ajouter au texte approuvé.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists outbox_garde_contenu on public.outbox;
-- Nommé pour passer après outbox_garde (ordre alphabétique des triggers).
create trigger outbox_garde_contenu before update on public.outbox
  for each row execute function public.garde_contenu_a_l_envoi();

-- Le pied de message est fixé par un administrateur authentifié, jamais par le moteur.
create or replace function public.garde_pied_de_message() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (case when tg_op = 'DELETE' then old.cle else new.cle end) = 'pied_de_message' and not public.is_admin() then
    raise exception 'Seul un administrateur authentifié fixe le pied de message.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists parametres_pied_de_message on public.parametres;
create trigger parametres_pied_de_message before insert or update or delete on public.parametres
  for each row execute function public.garde_pied_de_message();

insert into public.parametres (cle, valeur) values ('schema_version', '17'::jsonb)
on conflict (cle) do update set valeur = excluded.valeur, updated_at = now()
  where (public.parametres.valeur)::int < (excluded.valeur)::int;

commit;
