-- NOWEL RH · Migration 0013 — La boîte principale peut faire partie des boîtes d'une campagne.
-- Le moteur désigne la boîte principale (celle de la configuration, qui n'est pas une ligne de
-- boites_envoi) par une référence vide. Dans campagnes_boites, 0003 exigeait une boîte
-- existante : choisir « boîte principale + une autre » pour une campagne était refusé.
-- Désormais, NULL désigne la boîte principale ; l'unicité porte sur (campagne, boîte).

begin;

alter table public.campagnes_boites drop constraint if exists campagnes_boites_pkey;
alter table public.campagnes_boites alter column mailbox_id drop not null;
create unique index if not exists campagnes_boites_uq
  on public.campagnes_boites (campaign_id, coalesce(mailbox_id, ''));

comment on column public.campagnes_boites.mailbox_id is 'NULL : la boîte principale (configuration du moteur)';

insert into public.parametres (cle, valeur) values ('schema_version', '13'::jsonb)
on conflict (cle) do update set valeur = excluded.valeur, updated_at = now()
  where (public.parametres.valeur)::int < (excluded.valeur)::int;

commit;
