-- NOWEL RH · Migration 0016 — Corrections du schéma demandées par Florian (01/12/2026).
-- 1. Accord humain par règle positive (remplace la liste noire de 0015) : seul un utilisateur
--    authentifié, actif, de rôle admin ou user, approuve ; approved_by et valide_le sont posés
--    ici. Le moteur n'approuve jamais. Transitions d'envoi contrôlées.
-- 2. Playbooks : seule une personne active une version ; valide_par et valide_le posés ici.
-- 3. Journal : TRUNCATE impossible, pour tous les rôles.
-- 4. Fonctions de compatibilité SQLite : exécutables par service_role seulement.

begin;

-- ── 1. File de validation ──
create or replace function public.garde_outbox() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  utilisateur uuid := auth.uid();
  humain      boolean := public.can_write();   -- authentifié, actif, admin ou user
  envoi       boolean := new.status in ('approved', 'sending', 'sent');
  change      boolean := tg_op = 'INSERT' or new.status is distinct from old.status;
  compte      public.comptes%rowtype;
  personne    public.personnes%rowtype;
  adresse     text := lower(trim(new.to_email));
begin
  if tg_op = 'INSERT' then
    if new.status in ('sending', 'sent', 'failed') then
      raise exception 'Un message ne peut pas être créé au statut « % ».', new.status;
    end if;
    if new.status = 'approved' then
      if not humain then
        raise exception 'Seul un utilisateur authentifié approuve un message.';
      end if;
      new.approved_by := utilisateur::text;
      new.valide_le := now();
    else
      new.approved_by := '';
      new.valide_le := null;
    end if;
  else
    if utilisateur is not null and old.status in ('sending', 'sent') then
      raise exception 'Un message en cours d''envoi ou envoyé ne se modifie plus.';
    end if;
    -- En cours d'envoi ou envoyé : le contenu ne change plus, pour personne. Seule exception :
    -- au passage à « envoyé », le moteur enregistre le texte réellement parti, c'est-à-dire le
    -- texte approuvé suivi des mentions ajoutées en bas (adresse, ligne d'opposition).
    if old.status in ('sending', 'sent')
       and (new.subject, new.body, new.to_email) is distinct from (old.subject, old.body, old.to_email)
       and not (old.status = 'sending' and new.status = 'sent'
                and (new.subject, new.to_email) is not distinct from (old.subject, old.to_email)
                and left(new.body, length(old.body)) = old.body) then
      raise exception 'Un message en cours d''envoi ou envoyé ne change plus de contenu.';
    end if;
    if change then
      if utilisateur is not null and new.status in ('sending', 'sent', 'failed') then
        raise exception 'Seul le moteur envoie un message.';
      end if;
      if new.status = 'approved' and old.status = 'sending' then
        -- Remise en file par le moteur après un envoi qui n'a pas eu lieu : l'accord reste.
        new.approved_by := old.approved_by;
        new.valide_le := old.valide_le;
      elsif new.status = 'approved' then
        if not humain then
          raise exception 'Seul un utilisateur authentifié approuve un message.';
        end if;
        new.approved_by := utilisateur::text;
        new.valide_le := now();
      elsif new.status = 'sending' and old.status <> 'approved' then
        raise exception 'Un message ne passe « en cours d''envoi » que depuis « approuvé ».';
      elsif new.status in ('sent', 'failed') and old.status <> 'sending' then
        raise exception 'Un message ne devient « % » que depuis « en cours d''envoi ».', new.status;
      elsif new.status in ('sending', 'sent', 'failed') then
        new.approved_by := old.approved_by;
        new.valide_le := old.valide_le;
      end if;
    elsif new.status = 'approved' then
      if (new.subject, new.body) is distinct from (old.subject, old.body) and not humain then
        -- Le moteur réécrit un message approuvé : il retourne à la validation.
        new.status := 'pending_review';
        new.approved_by := '';
        new.valide_le := null;
      elsif (new.subject, new.body) is distinct from (old.subject, old.body) then
        new.approved_by := utilisateur::text;   -- corrigé et approuvé de nouveau par cette personne
        new.valide_le := now();
      else
        new.approved_by := old.approved_by;     -- l'accord ne se réécrit pas
        new.valide_le := old.valide_le;
      end if;
    elsif new.status in ('sending', 'sent') then
      new.approved_by := old.approved_by;
      new.valide_le := old.valide_le;
    end if;
    if new.status in ('pending_review', 'a_corriger') then
      new.approved_by := '';
      new.valide_le := null;
    end if;
  end if;

  if utilisateur is not null then
    if new.status = 'rejected' and length(trim(new.motif_rejet)) = 0 then
      raise exception 'Un rejet demande un motif.';
    end if;
    if tg_op = 'UPDATE' and (new.subject, new.body) is distinct from (old.subject, old.body) then
      new.versions := coalesce(old.versions, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
        'subject', old.subject, 'body', old.body, 'remplace_le', now(), 'par', utilisateur));
    end if;
  end if;

  -- Pour tous, moteur compris : jamais d'accord ni d'envoi vers une opposition, une personne
  -- désinscrite ou un compte exclu (client, refus, concurrent).
  if envoi and new.status in ('approved', 'sending', 'sent') and change then
    if adresse <> '' and exists (
        select 1 from public.oppositions o
        where (o.kind = 'address' and lower(o.value) = adresse)
           or (o.kind = 'domain' and lower(o.value) = split_part(adresse, '@', 2))) then
      raise exception 'Envoi refusé : % est sur la liste d''opposition.', adresse;
    end if;
    if new.prospect_id is not null then
      select * into personne from public.personnes where id = new.prospect_id;
      if found and personne.desinscrite then
        raise exception 'Envoi refusé : la personne s''est désinscrite.';
      end if;
      if found and personne.company_id is not null then
        select * into compte from public.comptes where id = personne.company_id;
        if found and compte.exclusion is not null then
          raise exception 'Envoi refusé : le compte est exclu (%).', compte.exclusion;
        end if;
      end if;
    end if;
  end if;
  return new;
end $$;

-- La contrainte outbox_accord_humain de 0015 reste en place (défense supplémentaire).
comment on column public.outbox.approved_by is
  'Identifiant (uuid) de l''utilisateur authentifié qui a donné l''accord, posé par garde_outbox. Le moteur n''approuve jamais.';

-- ── 2. Playbooks ──
create or replace function public.garde_playbook() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.actif and (tg_op = 'INSERT' or not old.actif) then
    if not public.can_write() then
      raise exception 'Seul un utilisateur authentifié active une version de playbook.';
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
drop trigger if exists playbooks_garde on public.playbooks;
create trigger playbooks_garde before insert or update on public.playbooks
  for each row execute function public.garde_playbook();

-- ── 3. Journal : pas de TRUNCATE ──
revoke truncate on public.evenements from public, anon, authenticated, service_role;
create or replace function public.evenements_pas_de_vidage() returns trigger
language plpgsql as $$
begin
  raise exception 'Le journal (evenements) est inaltérable.';
end $$;
drop trigger if exists evenements_pas_de_vidage on public.evenements;
create trigger evenements_pas_de_vidage before truncate on public.evenements
  for each statement execute function public.evenements_pas_de_vidage();

-- ── 4. Fonctions de compatibilité : moteur seulement ──
do $$
declare f text;
begin
  foreach f in array array['public.datetime(timestamptz)', 'public.datetime(text, text)',
                           'public.julianday(timestamptz)', 'public.json_valid(text)',
                           'public.json_extract(text, text)', 'public.instr(text, text)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

insert into public.parametres (cle, valeur) values ('schema_version', '16'::jsonb)
on conflict (cle) do update set valeur = excluded.valeur, updated_at = now()
  where (public.parametres.valeur)::int < (excluded.valeur)::int;

commit;
