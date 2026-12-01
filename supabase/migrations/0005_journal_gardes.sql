-- NOWEL RH · Migration 0005 — Journal automatique et gardes.
-- Le journal (evenements) est alimenté uniquement ici, par triggers. Les gardes de la file de
-- validation s'appliquent à tous, moteur compris (la connexion de service contourne la RLS,
-- pas les triggers) : défense en profondeur du contrôle avant envoi.

begin;

-- ── Horodatage updated_at ──
create or replace function public.toucher_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['comptes', 'personnes', 'conversations', 'outbox', 'opportunites'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.toucher_updated_at()',
                   t || '_updated_at', t);
  end loop;
end $$;

-- ── Date d'exclusion d'un compte, posée automatiquement ──
create or replace function public.dater_exclusion() returns trigger
language plpgsql as $$
begin
  if new.exclusion is null then
    new.exclusion_le := null;
  elsif tg_op = 'INSERT' or new.exclusion is distinct from old.exclusion then
    new.exclusion_le := now();
  end if;
  return new;
end $$;
drop trigger if exists comptes_exclusion on public.comptes;
create trigger comptes_exclusion before insert or update on public.comptes
  for each row execute function public.dater_exclusion();

-- ── Journal ──
-- Compte concerné par une ligne de chaque table journalisée.
create or replace function public.compte_de(p_table text, p_ligne jsonb) returns text
language plpgsql stable security definer set search_path = '' as $$
declare r text;
begin
  case p_table
    when 'comptes' then return p_ligne->>'id';
    when 'personnes' then return p_ligne->>'company_id';
    when 'opportunites', 'exchanges', 'alertes', 'signaux', 'actions_moteur', 'documents' then return p_ligne->>'compte_id';
    when 'outbox', 'rendez_vous', 'demandes_entrantes' then
      select company_id into r from public.personnes where id = p_ligne->>'prospect_id';
      return r;
    when 'relations' then
      select company_id into r from public.personnes where id = p_ligne->>'personne_a';
      return r;
    else return null;
  end case;
end $$;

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
  perform public.journal(public.compte_de(tg_table_name, coalesce(apres, avant)), tg_table_name, cle, type_, avant, apres);
  return coalesce(new, old);
end $$;
revoke execute on function public.journaliser() from public, anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['comptes', 'personnes', 'relations', 'opportunites', 'outbox', 'exchanges',
                           'rendez_vous', 'alertes', 'playbooks', 'oppositions', 'parametres', 'signaux',
                           'demandes_entrantes', 'actions_moteur', 'profiles', 'documents', 'boites_envoi',
                           'signal_codes', 'experiences'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_journal', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.journaliser()',
                   t || '_journal', t);
  end loop;
end $$;

-- ── Gardes de la file de validation (outbox) ──
create or replace function public.garde_outbox() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  utilisateur uuid := auth.uid();
  envoi       boolean := new.status in ('approved', 'sending', 'sent');
  compte      public.comptes%rowtype;
  personne    public.personnes%rowtype;
  adresse     text := lower(trim(new.to_email));
begin
  -- Une personne connectée (navigateur) : seuls l'accord, le rejet, la correction et la
  -- modification d'un brouillon lui sont permis ; l'envoi est l'affaire du moteur.
  if utilisateur is not null then
    if tg_op = 'UPDATE' and old.status in ('sending', 'sent') then
      raise exception 'Un message en cours d''envoi ou envoyé ne se modifie plus.';
    end if;
    if new.status in ('sending', 'sent', 'failed') and (tg_op = 'INSERT' or new.status is distinct from old.status) then
      raise exception 'Seul le moteur envoie un message.';
    end if;
    if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
      new.approved_by := utilisateur::text;
      new.valide_le := now();
    end if;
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
  if envoi and (tg_op = 'INSERT' or new.status is distinct from old.status) then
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
drop trigger if exists outbox_garde on public.outbox;
create trigger outbox_garde before insert or update on public.outbox
  for each row execute function public.garde_outbox();

-- ── Un signal immédiat crée une alerte, sans attendre le moteur ──
create or replace function public.alerte_signal_immediat() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.niveau = 'immediat' then
    insert into public.alertes (niveau, motif, compte_id, personne_id, signal_id, echeance)
    values ('immediat', coalesce(nullif(new.action_recommandee, ''), 'Signal immédiat : ' || new.code),
            new.compte_id, new.personne_id, new.id, now());
  end if;
  return new;
end $$;
drop trigger if exists signaux_alerte_immediate on public.signaux;
create trigger signaux_alerte_immediate after insert on public.signaux
  for each row execute function public.alerte_signal_immediat();

commit;
