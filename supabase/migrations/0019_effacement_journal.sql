-- NOWEL RH · Migration 0019 — Effacement des données personnelles d'une personne purgée dans le journal (QA18).
-- Le journal (evenements) reste inaltérable. Seule exception : public.effacer_personne_du_journal,
-- exécutable par le moteur seul, retire des colonnes avant/apres les données personnelles
-- (nom, adresse, téléphone, objet et corps des messages…) des entrées qui concernent la personne.
-- L'événement, son type et sa date restent. La fonction journalise elle-même son passage.

begin;

-- Clés retirées des données journalisées (avant/apres).
create or replace function public.cles_personnelles() returns text[]
language sql immutable set search_path = '' as $$
  select array['first_name', 'last_name', 'name', 'nom', 'prenom', 'email', 'to_email', 'from_email',
               'phone', 'linkedin_url', 'personalization_notes', 'subject', 'sujet', 'body', 'corps',
               'message', 'thread_json', 'fields_json', 'motif', 'note', 'details_json', 'extrait',
               'dossier_transmission', 'resultat_note']
$$;

-- Inaltérable, sauf pendant un effacement : avant/apres seulement, et uniquement en retirant des clés.
create or replace function public.evenements_inalterables() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and coalesce(current_setting('nrh.effacement', true), '') = 'on'
     and (to_jsonb(new) - 'avant' - 'apres') = (to_jsonb(old) - 'avant' - 'apres')
     and coalesce(new.avant - 'donnees_effacees', '{}') <@ coalesce(old.avant, '{}')
     and coalesce(new.apres - 'donnees_effacees', '{}') <@ coalesce(old.apres, '{}') then
    return new;
  end if;
  raise exception 'Le journal (evenements) est inaltérable.';
end $$;

create or replace function public.effacer_personne_du_journal(p_personne text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  if auth.uid() is not null then
    raise exception 'Seul le moteur efface les données personnelles du journal.';
  end if;
  perform set_config('nrh.effacement', 'on', true);
  with conversations as (
    select entite_id from public.evenements
    where entite = 'conversations' and p_personne in (avant->>'prospect_id', apres->>'prospect_id')
  )
  update public.evenements e
  set avant = case when e.avant is null then null
                   else (e.avant - public.cles_personnelles()) || '{"donnees_effacees": true}' end,
      apres = case when e.apres is null then null
                   else (e.apres - public.cles_personnelles()) || '{"donnees_effacees": true}' end
  where (e.entite = 'personnes' and e.entite_id = p_personne)
     or p_personne in (e.avant->>'prospect_id', e.apres->>'prospect_id', e.avant->>'personne_id',
                       e.apres->>'personne_id', e.avant->>'personne_a', e.apres->>'personne_a',
                       e.avant->>'personne_b', e.apres->>'personne_b')
     or (e.entite = 'messages' and coalesce(e.avant->>'conversation_id', e.apres->>'conversation_id')
                                   in (select entite_id from conversations));
  get diagnostics n = row_count;
  perform set_config('nrh.effacement', 'off', true);
  perform public.journal(null, 'personnes', p_personne, 'personnes_effacement_journal', null,
                         jsonb_build_object('entrees', n));
  return n;
end $$;
revoke execute on function public.effacer_personne_du_journal(text) from public, anon, authenticated;

insert into public.parametres (cle, valeur) values ('schema_version', '19'::jsonb)
on conflict (cle) do update set valeur = excluded.valeur, updated_at = now()
  where (public.parametres.valeur)::int < (excluded.valeur)::int;

commit;
