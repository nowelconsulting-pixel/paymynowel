-- GRAFFAGNINO · Prospection — 008 : le SMS devient un type d'échange (relance par SMS avant l'appel).
-- Sans perte : seule la liste des types autorisés est élargie. Peut être relancé sans risque.
-- À exécuter dans Supabase : SQL Editor → New query → coller → Run.
begin;

alter table public.exchanges drop constraint if exists exchanges_type_check;
alter table public.exchanges add constraint exchanges_type_check
  check (type in ('appel','email','rdv','visite','note','proposition','sms'));

insert into public.parametres (cle, valeur) values ('schema_version', '8'::jsonb)
on conflict (cle) do update set valeur = '8'::jsonb, updated_at = now();

commit;

select valeur as schema_version from public.parametres where cle = 'schema_version';
