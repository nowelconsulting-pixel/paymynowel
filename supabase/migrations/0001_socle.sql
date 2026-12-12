-- NOWEL RH · Migration 0001 — Socle : utilisateurs, rôles, paramètres, journal, documents.
-- Repris du socle GRAFFAGNINO (schema.sql, 002, 004, 006) sans aucun élément géographique ni donnée.
-- Rejouable : chaque objet est créé « si absent » ou remplacé ; tout est dans une transaction.
-- Conventions : docs/decisions/2026-12-01-conventions-schema.md.

begin;

create extension if not exists pgcrypto;

-- Utilisateurs (un profil par compte Supabase Auth). Rôles : admin, user, lecture (D-modele).
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text not null unique,
  nom         text not null,
  fonction    text not null default '',
  telephone   text not null default '',
  role        text not null default 'user' check (role in ('admin', 'user', 'lecture')),
  actif       boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Fonctions de droits (security definer : lisent profiles sans dépendre de la RLS).
create or replace function public.is_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and actif)
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and actif)
$$;
-- Peut écrire dans les tables métier éditables : administrateur ou utilisateur actif (pas « lecture »).
create or replace function public.can_write() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('admin', 'user') and actif)
$$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, nom)
  values (new.id, lower(new.email), split_part(new.email, '@', 1))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.guard_last_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'admin' and old.actif and not (new.role = 'admin' and new.actif)
     and not exists (select 1 from public.profiles where id <> old.id and role = 'admin' and actif) then
    raise exception 'Il doit rester au moins un administrateur actif.';
  end if;
  return new;
end $$;
drop trigger if exists profiles_last_admin on public.profiles;
create trigger profiles_last_admin before update on public.profiles
  for each row execute function public.guard_last_admin();

-- Paramètres (clé / valeur JSON) : schema_version, seuils, plafonds, budget, réglages des agents.
-- Réglages métier seulement : les états techniques du moteur (ex-table settings de Sellbird)
-- sont dans reglages_moteur (migration 0008, décision QA8).
create table if not exists public.parametres (
  cle         text primary key,
  valeur      jsonb not null,
  updated_at  timestamptz not null default now()
);

-- Journal inaltérable. Alimenté UNIQUEMENT par triggers (fonction public.journal, non appelable
-- par l'API). Aucun rôle ne peut le modifier ni le supprimer.
create table if not exists public.evenements (
  id          text primary key default gen_random_uuid()::text,
  compte_id   text,
  entite      text not null default '',
  entite_id   text not null default '',
  type        text not null,
  auteur_id   uuid,
  acteur      text not null default '',
  avant       jsonb,
  apres       jsonb,
  commentaire text not null default '',
  created_at  timestamptz not null default now()
);
create index if not exists evenements_compte_idx on public.evenements (compte_id, created_at);
create index if not exists evenements_type_idx on public.evenements (type, created_at);
create index if not exists evenements_entite_idx on public.evenements (entite, entite_id, created_at);

create or replace function public.journal(p_compte text, p_entite text, p_entite_id text, p_type text,
                                          p_avant jsonb, p_apres jsonb, p_commentaire text default '')
returns void language sql security definer set search_path = '' as $$
  insert into public.evenements (compte_id, entite, entite_id, type, auteur_id, acteur, avant, apres, commentaire)
  values (p_compte, coalesce(p_entite, ''), coalesce(p_entite_id, ''), p_type, auth.uid(),
          case when auth.uid() is not null then 'utilisateur' else 'moteur' end,
          p_avant, p_apres, coalesce(p_commentaire, ''));
$$;
revoke execute on function public.journal(text, text, text, text, jsonb, jsonb, text) from public, anon, authenticated;

create or replace function public.evenements_inalterables() returns trigger
language plpgsql as $$
begin
  raise exception 'Le journal (evenements) est inaltérable.';
end $$;
drop trigger if exists evenements_inalterables on public.evenements;
create trigger evenements_inalterables before update or delete on public.evenements
  for each row execute function public.evenements_inalterables();

-- Documents (propositions, contrats, exports) et leur espace de stockage privé.
create table if not exists public.documents (
  id          text primary key default gen_random_uuid()::text,
  compte_id   text,
  nom         text not null check (length(trim(nom)) > 0),
  chemin      text not null unique,
  type_mime   text not null default '',
  taille      bigint not null default 0,
  auteur_id   uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);
insert into storage.buckets (id, name, public) values ('documents', 'documents', false)
  on conflict (id) do nothing;

commit;
