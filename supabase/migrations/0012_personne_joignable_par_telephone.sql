-- NOWEL RH · Migration 0012 — Une personne peut n'être connue que par son numéro.
-- Le moteur accepte une demande entrante avec seulement un numéro de téléphone (« une adresse
-- ou un numéro », test test_a_lead_needs_an_address_or_a_number). Le contrôle de 0002
-- exigeait un nom, une entreprise ou une adresse : il refusait ce cas. Le numéro est ajouté
-- aux identifiants suffisants.

begin;

alter table public.personnes drop constraint if exists personnes_check;
alter table public.personnes add constraint personnes_check
  check (first_name <> '' or last_name <> '' or company <> '' or company_id is not null
         or email is not null or phone <> '');

insert into public.parametres (cle, valeur) values ('schema_version', '12'::jsonb)
on conflict (cle) do update set valeur = excluded.valeur, updated_at = now()
  where (public.parametres.valeur)::int < (excluded.valeur)::int;

commit;
