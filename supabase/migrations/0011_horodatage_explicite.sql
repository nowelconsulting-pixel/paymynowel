-- NOWEL RH · Migration 0011 — Horodatage updated_at : une date donnée explicitement est gardée.
-- La 0005 remplaçait toujours updated_at par now(). Or le moteur écrit lui-même cette date
-- (« updated_at = ? »), à partir de son horloge : par exemple pour compter les envois du jour
-- dans le fuseau de l'expéditeur. Écraser sa valeur changeait son comportement par rapport à
-- SQLite. Désormais : si la mise à jour ne touche pas updated_at (cas du navigateur), la date
-- est posée à now() comme avant ; si elle en donne une, elle est gardée.

begin;

create or replace function public.toucher_updated_at() returns trigger
language plpgsql as $$
begin
  if new.updated_at is not distinct from old.updated_at then
    new.updated_at = now();
  end if;
  return new;
end $$;

insert into public.parametres (cle, valeur) values ('schema_version', '11'::jsonb)
on conflict (cle) do update set valeur = excluded.valeur, updated_at = now()
  where (public.parametres.valeur)::int < (excluded.valeur)::int;

commit;
