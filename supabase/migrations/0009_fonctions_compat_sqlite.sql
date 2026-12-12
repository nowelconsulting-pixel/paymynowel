-- NOWEL RH · Migration 0009 — Fonctions de compatibilité pour les requêtes du moteur.
-- Le moteur, issu de Sellbird (SQLite), compare des dates à travers datetime() et lit quelques
-- valeurs JSON avec json_extract / json_valid. Ces fonctions reproduisent EXACTEMENT les formes
-- utilisées par le moteur (et rien d'autre), pour que chaque requête garde un seul texte SQL
-- sur les deux bases. Chacune est testée contre SQLite (tests/schema/test_compat_sqlite.py).
-- Voir docs/decisions/2026-12-01-architecture-portage-postgres.md (complément du 01/12/2026).

begin;

-- datetime(x) : la date-heure x (normalisation, comme SQLite).
create or replace function public.datetime(x timestamptz) returns timestamptz
language sql immutable as $$ select x $$;

-- datetime(base, modificateur) : « now » ou une date, décalée de « -7 days », « +30 minutes »…
create or replace function public.datetime(base text, modificateur text) returns timestamptz
language sql stable as $$
  select (case when lower(trim(base)) = 'now' then now() else base::timestamptz end)
         + coalesce(nullif(trim(modificateur), ''), '0 seconds')::interval
$$;

-- julianday(x) : jour julien (nombre de jours, fraction comprise), comme SQLite.
create or replace function public.julianday(x timestamptz) returns double precision
language sql immutable as $$ select extract(epoch from x) / 86400.0 + 2440587.5 $$;

-- json_valid(texte) : 1 si le texte est un JSON valide, sinon 0 (comme SQLite).
create or replace function public.json_valid(texte text) returns integer
language plpgsql immutable as $$
begin
  perform texte::jsonb;
  return 1;
exception when others then
  return 0;
end $$;

-- json_extract(texte, '$.cle') : valeur d'une clé de premier niveau (seule forme utilisée).
create or replace function public.json_extract(texte text, chemin text) returns text
language sql immutable as $$
  select case when chemin like '$.%' and public.json_valid(texte) = 1
              then (texte::jsonb) ->> substr(chemin, 3) end
$$;

-- Jamais de retour en arrière de la version.
insert into public.parametres (cle, valeur) values ('schema_version', '9'::jsonb)
on conflict (cle) do update set valeur = excluded.valeur, updated_at = now()
  where (public.parametres.valeur)::int < (excluded.valeur)::int;

commit;
