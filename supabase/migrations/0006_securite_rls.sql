-- NOWEL RH · Migration 0006 — Sécurité : RLS sur chaque table et droits par rôle.
--
-- Navigateur (rôle authenticated, avec la session Supabase de l'utilisateur) :
--   * lecture de toutes les tables métier pour un utilisateur actif ;
--   * écriture seulement dans les tables métier éditables, pour un administrateur ou un
--     utilisateur actif ; le rôle « lecture » n'écrit rien ;
--   * tables écrites par le moteur seul et journal : lecture seule.
-- anon : aucun accès. Moteur : rôle de service (contourne la RLS, applique lui-même les règles ;
-- les triggers de garde de 0005 s'appliquent quand même).

begin;

do $$
declare
  t text;
  toutes text[] := array[
    'profiles', 'parametres', 'evenements', 'documents', 'comptes', 'personnes', 'relations', 'signal_codes',
    'observations', 'signaux', 'email_patterns', 'opportunites', 'boites_envoi', 'campagnes', 'campagnes_boites',
    'conversations', 'outbox', 'messages', 'reponses_traitees', 'oppositions', 'exchanges', 'rendez_vous',
    'demandes_entrantes', 'retours', 'taches', 'executions', 'actions_moteur', 'consommation', 'consommation_jour',
    'alertes', 'playbooks', 'experiences', 'evenements_sortants', 'livraisons_evenements'];
begin
  foreach t in array toutes loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    -- Lecture par les utilisateurs actifs (profiles a ses propres règles ci-dessous).
    if t <> 'profiles' then
      execute format('drop policy if exists %I on public.%I', t || '_lecture', t);
      execute format('create policy %I on public.%I for select to authenticated using (public.is_active())', t || '_lecture', t);
    end if;
  end loop;
end $$;

-- Écritures du navigateur : tables métier éditables.
do $$
declare
  r record;
begin
  for r in select * from (values
      -- table,            insert, update, delete (admin seulement = 'admin')
      ('comptes',            true,  true,  'admin'),
      ('personnes',          true,  true,  'admin'),
      ('relations',          true,  true,  'ecrire'),
      ('opportunites',       true,  true,  'admin'),
      ('outbox',             false, true,  'aucun'),
      ('rendez_vous',        true,  true,  'admin'),
      ('alertes',            false, true,  'aucun'),
      ('playbooks',          true,  true,  'aucun'),
      ('retours',            true,  false, 'aucun'),
      ('oppositions',        true,  false, 'admin'),
      ('experiences',        true,  true,  'admin'),
      ('taches',             true,  true,  'aucun'),
      ('documents',          true,  false, 'ecrire')
    ) as v(tab, ins, upd, del)
  loop
    if r.ins then
      execute format('grant insert on public.%I to authenticated', r.tab);
      execute format('drop policy if exists %I on public.%I', r.tab || '_ajout', r.tab);
      execute format('create policy %I on public.%I for insert to authenticated with check (public.can_write())', r.tab || '_ajout', r.tab);
    end if;
    if r.upd then
      execute format('grant update on public.%I to authenticated', r.tab);
      execute format('drop policy if exists %I on public.%I', r.tab || '_modif', r.tab);
      execute format('create policy %I on public.%I for update to authenticated using (public.can_write()) with check (public.can_write())',
                     r.tab || '_modif', r.tab);
    end if;
    if r.del <> 'aucun' then
      execute format('grant delete on public.%I to authenticated', r.tab);
      execute format('drop policy if exists %I on public.%I', r.tab || '_suppr', r.tab);
      execute format('create policy %I on public.%I for delete to authenticated using (%s)', r.tab || '_suppr', r.tab,
                     case r.del when 'admin' then 'public.is_admin()' else 'public.can_write()' end);
    end if;
  end loop;
end $$;

-- Échanges : chacun ajoute les siens ; on supprime les siens, l'administrateur tout.
grant insert, delete on public.exchanges to authenticated;
drop policy if exists exchanges_ajout on public.exchanges;
create policy exchanges_ajout on public.exchanges for insert to authenticated
  with check (public.can_write() and auteur_id = auth.uid());
drop policy if exists exchanges_suppr on public.exchanges;
create policy exchanges_suppr on public.exchanges for delete to authenticated
  using (public.is_admin() or (public.can_write() and auteur_id = auth.uid()));

-- Réglages réservés aux administrateurs : paramètres, codes de signaux, boîtes d'envoi.
grant insert, update, delete on public.parametres to authenticated;
drop policy if exists parametres_ecriture on public.parametres;
create policy parametres_ecriture on public.parametres for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
grant update on public.signal_codes, public.boites_envoi to authenticated;
drop policy if exists signal_codes_modif on public.signal_codes;
create policy signal_codes_modif on public.signal_codes for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists boites_envoi_modif on public.boites_envoi;
create policy boites_envoi_modif on public.boites_envoi for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Profils : chacun voit le sien ; les actifs voient l'équipe ; l'administrateur les modifie.
grant update on public.profiles to authenticated;
drop policy if exists profiles_self on public.profiles;
create policy profiles_self on public.profiles for select to authenticated using (id = auth.uid());
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (public.is_active());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Fonctions : utilisables par le navigateur connecté, jamais par anon.
revoke execute on function public.is_admin(), public.is_active(), public.can_write() from public, anon;
grant execute on function public.is_admin(), public.is_active(), public.can_write() to authenticated, service_role;
grant usage on schema public to authenticated, service_role;
revoke all on schema public from anon;

-- Fichiers des documents (bucket privé « documents »).
drop policy if exists documents_fichiers_lecture on storage.objects;
create policy documents_fichiers_lecture on storage.objects for select to authenticated
  using (bucket_id = 'documents' and public.is_active());
drop policy if exists documents_fichiers_ajout on storage.objects;
create policy documents_fichiers_ajout on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.can_write());
drop policy if exists documents_fichiers_suppression on storage.objects;
create policy documents_fichiers_suppression on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and public.can_write());

commit;
