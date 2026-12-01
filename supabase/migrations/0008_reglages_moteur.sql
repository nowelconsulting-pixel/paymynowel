-- NOWEL RH · Migration 0008 — Réglages techniques du moteur et fonction de compatibilité.
-- Voir docs/decisions/2026-12-01-reglages-moteur.md.

begin;

-- États techniques du moteur (ex-table settings de Sellbird) : interrupteur d'envoi, état du
-- cerveau, marqueurs par adresse ou par compte… Ce ne sont pas des réglages métier (ceux-là
-- sont dans parametres, en JSON, modifiables par Florian). Colonnes de Sellbird gardées.
create table if not exists public.reglages_moteur (
  key         text primary key,
  value       text not null default '',
  updated_at  timestamptz not null default now()
);
alter table public.reglages_moteur enable row level security;
revoke all on public.reglages_moteur from anon, authenticated;
grant select on public.reglages_moteur to authenticated;
grant all on public.reglages_moteur to service_role;
drop policy if exists reglages_moteur_lecture on public.reglages_moteur;
create policy reglages_moteur_lecture on public.reglages_moteur for select to authenticated
  using (public.is_active());

-- instr(texte, motif) : position du motif (1 = début, 0 = absent), comme la fonction SQLite
-- utilisée par quelques requêtes du moteur (domaine d'une adresse e-mail).
create or replace function public.instr(texte text, motif text) returns integer
language sql immutable as $$ select strpos(texte, motif) $$;

-- Jamais de retour en arrière : rejouer une migration plus ancienne ne baisse pas la version.
insert into public.parametres (cle, valeur) values ('schema_version', '8'::jsonb)
on conflict (cle) do update set valeur = excluded.valeur, updated_at = now()
  where (public.parametres.valeur)::int < (excluded.valeur)::int;

commit;
