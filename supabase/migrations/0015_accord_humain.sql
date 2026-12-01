-- NOWEL RH · Migration 0015 — Un accord est toujours celui d'un humain nommé (phase 4).
-- Le pilote automatique de Sellbird est retiré du code (inventaire n° 21, décision
-- docs/decisions/2026-12-01-controle-humain.md). La base refuse donc, pour un message approuvé,
-- en cours d'envoi ou envoyé, les étiquettes qui ne nomment pas un humain : « autopilot » et
-- « earlier » (accord dont l'auteur n'est pas connu). 0003 exigeait déjà un auteur non vide
-- et une date d'accord.
-- Complétée par 0016 : règle positive (seul un utilisateur authentifié approuve ; approved_by
-- et valide_le posés par garde_outbox). Cette liste noire reste une défense supplémentaire.

begin;

alter table public.outbox drop constraint if exists outbox_accord_humain;
alter table public.outbox add constraint outbox_accord_humain
  check (status not in ('approved', 'sending', 'sent') or approved_by not in ('autopilot', 'earlier'));

comment on column public.outbox.approved_by is
  'Qui a donné l''accord (voir 0016 : uuid de l''utilisateur authentifié). Jamais « autopilot » ni « earlier ».';

insert into public.parametres (cle, valeur) values ('schema_version', '15'::jsonb)
on conflict (cle) do update set valeur = excluded.valeur, updated_at = now()
  where (public.parametres.valeur)::int < (excluded.valeur)::int;

commit;
