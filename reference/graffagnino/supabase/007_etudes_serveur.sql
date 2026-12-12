-- GRAFFAGNINO · Prospection — 007 : exécution des études d'implantation côté serveur.
-- À exécuter UNE fois, après 006 : SQL Editor → New query → coller → Run. Peut être relancé sans risque.
--
-- Une étude n'est plus calculée dans le navigateur : l'application l'enregistre « en attente », un worker serveur
-- (GitHub Actions, voir worker/etudes.mjs) la prend en charge, l'exécute par étapes et enregistre au fur et à mesure.
-- Aucune donnée existante n'est supprimée.

begin;

-- 1. Suivi d'exécution
alter table public.etudes add column if not exists progression  jsonb       not null default '{}';  -- pct, étape, zones, emplacements…
alter table public.etudes add column if not exists etat         jsonb       not null default '{}';  -- point de reprise (étapes faites, données intermédiaires)
alter table public.etudes add column if not exists lance_le     timestamptz;
alter table public.etudes add column if not exists demarre_le   timestamptz;
alter table public.etudes add column if not exists activite_le  timestamptz;
alter table public.etudes add column if not exists termine_le   timestamptz;
alter table public.etudes add column if not exists erreur       text        not null default '';
alter table public.etudes add column if not exists tentatives   integer     not null default 0;
alter table public.etudes add column if not exists verrou_jusqu timestamptz;                         -- bail du worker : expiré = reprise possible
alter table public.etudes add column if not exists worker       text        not null default '';

-- 2. Statuts : en attente, en cours, terminée, en pause, échec.
alter table public.etudes drop constraint if exists etudes_statut_check;
-- Les études lancées avec l'ancienne version (calcul dans le navigateur) restées « en cours » ont été interrompues.
update public.etudes set statut = 'echec',
       erreur = 'Étude lancée avant l’exécution sur serveur : interrompue à la fermeture de la page. Relancez-la.'
 where statut = 'en_cours';
update public.etudes set statut = 'echec', erreur = coalesce(nullif(synthese->>'erreur', ''), 'Erreur pendant l’étude')
 where statut = 'erreur';
update public.etudes set lance_le = coalesce(lance_le, created_at), termine_le = coalesce(termine_le, case when statut = 'terminee' then updated_at end);
alter table public.etudes add constraint etudes_statut_check check (statut in ('en_attente', 'en_cours', 'terminee', 'pause', 'echec'));
alter table public.etudes alter column statut set default 'en_attente';

-- 3. Pas deux fois la même étude active en même temps (même centre, rayon, typologies).
create unique index if not exists etudes_une_active
  on public.etudes ((params->>'cle')) where statut in ('en_attente', 'en_cours') and params ? 'cle';
create index if not exists etudes_file_idx on public.etudes (statut, lance_le);

-- 4. Version du schéma
insert into public.parametres (cle, valeur) values ('schema_version', '7'::jsonb)
on conflict (cle) do update set valeur = '7'::jsonb;

commit;

-- Contrôle : toutes les études ont un statut valide.
select statut, count(*) from public.etudes group by statut order by statut;
