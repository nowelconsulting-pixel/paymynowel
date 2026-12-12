-- NOWEL RH · Migration 0014 — La date de début de chauffe d'une boîte est une date, pas un instant.
-- Le moteur l'enregistre et la relit au jour près (« 2026-11-01 ») pour calculer le plafond
-- d'envoi de la boîte pendant sa montée en charge. En timestamptz (0003), elle revenait sous
-- la forme « 2026-11-01T00:00:00 », que le moteur ne lit pas comme une date.

begin;

alter table public.boites_envoi
  alter column warmup_started_at type date using warmup_started_at::date;

insert into public.parametres (cle, valeur) values ('schema_version', '14'::jsonb)
on conflict (cle) do update set valeur = excluded.valeur, updated_at = now()
  where (public.parametres.valeur)::int < (excluded.valeur)::int;

commit;
