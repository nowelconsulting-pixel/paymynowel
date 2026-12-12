-- NOWEL RH · Migration 0021 — File LinkedIn manuelle : 5 à 10 personnes par jour, la raison, le message préparé.
-- Rien ne part de là : Florian ouvre le profil, envoie à la main sur LinkedIn, puis coche « fait ».
-- Jamais d'automatisation LinkedIn (interdit). Le moteur remplit la file (service_role) ; le navigateur
-- ne peut que cocher ou décocher « fait » (droit de colonne), et un utilisateur « lecture » ne coche rien.

begin;

create table if not exists public.file_linkedin (
  id           text primary key default gen_random_uuid()::text,
  jour         date not null,                     -- jour de Paris, écrit par le moteur (pas la date UTC de la base)
  personne_id  text not null references public.personnes(id) on delete cascade,
  raison       text not null check (btrim(raison) <> ''),
  message      text not null default '',
  fait         boolean not null default false,
  fait_le      timestamptz,
  fait_par     uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (jour, personne_id),
  check (fait = (fait_le is not null))
);
create index if not exists file_linkedin_jour_idx on public.file_linkedin (jour);

alter table public.file_linkedin enable row level security;
revoke all on public.file_linkedin from anon, authenticated;
grant select on public.file_linkedin to authenticated;
grant update (fait, fait_le, fait_par) on public.file_linkedin to authenticated;
grant all on public.file_linkedin to service_role;
drop policy if exists file_linkedin_lecture on public.file_linkedin;
create policy file_linkedin_lecture on public.file_linkedin for select to authenticated using (public.is_active());
drop policy if exists file_linkedin_modif on public.file_linkedin;
create policy file_linkedin_modif on public.file_linkedin for update to authenticated
  using (public.can_write()) with check (public.can_write() and (fait_par is null or fait_par = auth.uid()));

-- Dix par jour au plus (la limite est celle de la base, pas seulement du moteur).
create or replace function public.garde_file_linkedin() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.file_linkedin where jour = new.jour) >= 10 then
    raise exception 'La file LinkedIn est limitée à 10 personnes par jour.';
  end if;
  return new;
end $$;
drop trigger if exists file_linkedin_limite on public.file_linkedin;
create trigger file_linkedin_limite before insert on public.file_linkedin
  for each row execute function public.garde_file_linkedin();

insert into public.parametres (cle, valeur) values ('schema_version', '21'::jsonb)
on conflict (cle) do update set valeur = excluded.valeur, updated_at = now()
  where (public.parametres.valeur)::int < (excluded.valeur)::int;

commit;
