-- NOWEL RH · Contrôle d'intégrité des données (D-modele-donnees-cible.md).
-- Exécutable à tout moment, en lecture seule : une ligne par contrôle, avec le nombre de cas
-- trouvés. Tous les nombres doivent valoir 0. Les contrôles marqués « critique » ne doivent
-- JAMAIS être différents de 0 (envoi sans accord, envoi vers une opposition ou un compte exclu).
-- Usage : psql "$DSN" -f supabase/checks/integrite.sql   (en fin de phase, puis chaque jour en production)

select controle, critique, nombre from (
  select 1 as ordre, 'personnes rattachées à aucun compte' as controle, false as critique,
         (select count(*) from public.personnes where company_id is null) as nombre
  union all select 2, 'observations sans sujet', false,
         (select count(*) from public.observations where company_id is null and prospect_id is null)
  union all select 3, 'messages sans conversation', false,
         (select count(*) from public.messages m where not exists (select 1 from public.conversations c where c.id = m.conversation_id))
  union all select 4, 'alertes sans compte', false,
         (select count(*) from public.alertes where compte_id is null)
  union all select 5, 'doublons de SIREN', false,
         (select count(*) from (select siren from public.comptes where siren is not null group by siren having count(*) > 1) d)
  union all select 6, 'doublons d''adresse e-mail', false,
         (select count(*) from (select lower(email) from public.personnes where email is not null group by lower(email) having count(*) > 1) d)
  union all select 7, 'doublons d''identifiant de message externe', false,
         (select count(*) from (select message_id_externe from public.messages where message_id_externe is not null
                                group by message_id_externe having count(*) > 1) d)
  union all select 8, 'plus d''un contact principal par compte', false,
         (select count(*) from (select company_id from public.personnes where principal and company_id is not null
                                group by company_id having count(*) > 1) d)
  union all select 9, 'message approuvé ou envoyé sans accord enregistré', true,
         (select count(*) from public.outbox where status in ('approved', 'sending', 'sent')
                                              and (approved_by = '' or valide_le is null))
  union all select 10, 'message envoyé vers une opposition', true,
         (select count(*) from public.outbox o where o.status = 'sent' and exists (
            select 1 from public.oppositions x
            where ((x.kind = 'address' and lower(x.value) = lower(trim(o.to_email)))
                or (x.kind = 'domain' and lower(x.value) = split_part(lower(trim(o.to_email)), '@', 2)))
              and x.created_at <= o.sent_at))
  union all select 11, 'message envoyé vers un compte exclu', true,
         (select count(*) from public.outbox o
            join public.personnes p on p.id = o.prospect_id
            join public.comptes c on c.id = p.company_id
          where o.status = 'sent' and c.exclusion is not null and c.exclusion_le <= o.sent_at)
  union all select 12, 'opportunité « sans suite » sans motif', false,
         (select count(*) from public.opportunites where etape = 'sans_suite' and length(trim(motif_sans_suite)) = 0)
  union all select 13, 'signal immédiat sans alerte', false,
         (select count(*) from public.signaux s where s.niveau = 'immediat'
            and not exists (select 1 from public.alertes a where a.signal_id = s.id))
  union all select 14, 'accord qui ne correspond à aucun profil', true,
         (select count(*) from public.outbox o where o.status in ('approved', 'sending', 'sent')
            and not exists (select 1 from public.profiles p where p.id::text = o.approved_by))
) controles
order by ordre;
