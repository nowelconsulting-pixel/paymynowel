-- NOWEL RH · Migration 0003 — Campagnes, boîtes d'envoi, conversations, messages, file de
-- validation (outbox), oppositions, échanges, rendez-vous, demandes entrantes, retours.

begin;

-- Boîtes d'envoi (Sellbird mailboxes). Jetons OAuth et mots de passe : JAMAIS ici, mais dans
-- Supabase Vault (décision Q9) ; credential_ref est le nom du secret dans le Vault.
create table if not exists public.boites_envoi (
  id                 text primary key default gen_random_uuid()::text,
  address            text not null unique,
  display_name       text not null default '',
  provider           text not null,          -- google, microsoft ou smtp (vérifié par le moteur : mailboxes.PROVIDERS)
  connection         text not null default '',
  state              text not null default 'active',
  paused_reason      text not null default '',
  cap_override       integer check (cap_override is null or cap_override >= 0),
  credential_ref     text not null default '',
  settings_json      jsonb not null default '{}',
  warmup_started_at  timestamptz,
  created_at         timestamptz not null default now()
);

-- Campagnes (Sellbird campaigns) : segment, séquence, playbook et version utilisés.
create table if not exists public.campagnes (
  id                 text primary key default gen_random_uuid()::text,
  name               text not null default '',
  channel            text not null default 'email',
  sequence_json      jsonb not null default '[]',
  prospect_ids_json  jsonb not null default '[]',
  status             text not null default 'draft',
  -- NOWEL RH
  playbook_id        text,
  playbook_version   integer,
  created_at         timestamptz not null default now()
);
create index if not exists campagnes_status_idx on public.campagnes (status);

create table if not exists public.campagnes_boites (
  campaign_id  text not null references public.campagnes(id) on delete cascade,
  mailbox_id   text not null references public.boites_envoi(id) on delete cascade,
  primary key (campaign_id, mailbox_id)
);

-- Conversations. thread_json est gardé pendant la transition (le moteur s'en sert) ;
-- les messages normalisés vont dans « messages ».
create table if not exists public.conversations (
  id           text primary key default gen_random_uuid()::text,
  prospect_id  text references public.personnes(id) on delete cascade,
  campaign_id  text references public.campagnes(id) on delete set null,
  channel      text not null default 'email',
  thread_json  jsonb not null default '[]',
  intent       text not null default '',
  stage        text not null default 'initial_outreach',
  status       text not null default 'open',
  mailbox_id   text references public.boites_envoi(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists conversations_personne_idx on public.conversations (prospect_id);
create index if not exists conversations_status_idx on public.conversations (status);

-- File de validation : chaque message sortant passe par ici.
-- Aucun message approuvé, en cours d'envoi ou envoyé sans accord enregistré (qui, quand).
create table if not exists public.outbox (
  id               text primary key default gen_random_uuid()::text,
  campaign_id      text references public.campagnes(id) on delete set null,
  prospect_id      text references public.personnes(id) on delete set null,
  conversation_id  text references public.conversations(id) on delete set null,
  step             integer not null default 1,
  kind             text not null default 'sequence',
  to_email         text not null default '',
  subject          text not null default '',
  body             text not null default '',
  status           text not null default 'pending_review' check (status in (
                     'pending_review', 'approved', 'sending', 'sent', 'rejected', 'failed', 'cancelled',
                     'a_corriger', 'bloque')),
  send_at          timestamptz,
  sent_at          timestamptz,
  provider         text not null default '',
  message_id       text not null default '',
  thread_ref       text not null default '',
  in_reply_to      text not null default '',
  error            text not null default '',
  approved_by      text not null default '',
  mailbox_id       text references public.boites_envoi(id) on delete set null,
  -- NOWEL RH
  valide_le        timestamptz,
  motif_rejet      text not null default '',
  justification    jsonb not null default '[]',
  versions         jsonb not null default '[]',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (status not in ('approved', 'sending', 'sent') or (approved_by <> '' and valide_le is not null)),
  check (status <> 'sent' or sent_at is not null)
);
create unique index if not exists outbox_campagne_etape_uq on public.outbox (campaign_id, prospect_id, step)
  where campaign_id is not null and kind = 'sequence';
create index if not exists outbox_status_envoi_idx on public.outbox (status, send_at);
create index if not exists outbox_personne_idx on public.outbox (prospect_id);
create index if not exists outbox_boite_idx on public.outbox (mailbox_id, status, sent_at);

-- Messages reçus ou envoyés, un par ligne ; l'identifiant externe empêche tout double traitement.
create table if not exists public.messages (
  id                  text primary key default gen_random_uuid()::text,
  conversation_id     text not null references public.conversations(id) on delete cascade,
  sens                text not null check (sens in ('recu', 'envoye')),
  date_message        timestamptz not null default now(),
  sujet               text not null default '',
  corps               text not null default '',
  mailbox_id          text references public.boites_envoi(id) on delete set null,
  message_id_externe  text,
  outbox_id           text references public.outbox(id) on delete set null,
  created_at          timestamptz not null default now()
);
create unique index if not exists messages_externe_uq on public.messages (message_id_externe) where message_id_externe is not null;
create index if not exists messages_conversation_idx on public.messages (conversation_id, date_message);

-- Réponses déjà traitées (Sellbird processed_replies) : gardée pendant la transition.
create table if not exists public.reponses_traitees (
  reply_id      text primary key,
  processed_at  timestamptz not null default now()
);

-- Oppositions (Sellbird suppressions + compliance.do_not_contact) : vérifiées à chaque envoi.
create table if not exists public.oppositions (
  id          text primary key default gen_random_uuid()::text,
  kind        text not null check (kind in ('address', 'domain')),
  value       text not null check (length(trim(value)) > 0),
  reason      text not null default 'manual',
  source      text not null default '',
  created_at  timestamptz not null default now()
);
create unique index if not exists oppositions_valeur_uq on public.oppositions (kind, lower(value));

-- Échanges du socle : appels, rendez-vous, notes, propositions (les e-mails sont dans messages).
create table if not exists public.exchanges (
  id           text primary key default gen_random_uuid()::text,
  compte_id    text not null references public.comptes(id) on delete cascade,
  personne_id  text references public.personnes(id) on delete set null,
  date         date not null default current_date,
  type         text not null check (type in ('appel', 'rdv', 'visio', 'note', 'proposition', 'linkedin')),
  commentaire  text not null check (length(trim(commentaire)) > 0),
  auteur_id    uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now()
);
create index if not exists exchanges_compte_idx on public.exchanges (compte_id, date);

-- Rendez-vous (Sellbird meetings) + dossier de transmission + résultat saisi en un geste.
create table if not exists public.rendez_vous (
  id                    text primary key default gen_random_uuid()::text,
  prospect_id           text not null references public.personnes(id) on delete cascade,
  starts_at             timestamptz,
  note                  text not null default '',
  recorded_by           text not null default 'you',
  status                text not null default 'booked',
  -- NOWEL RH
  opportunite_id        text references public.opportunites(id) on delete set null,
  objectif              text not null default '',
  dossier_transmission  jsonb,
  dossier_genere_le     timestamptz,
  resultat              text check (resultat is null or resultat in ('bon', 'moyen', 'mauvais')),
  resultat_note         text not null default '',
  resultat_le           timestamptz,
  created_at            timestamptz not null default now(),
  check (resultat is null or resultat_le is not null)
);
create index if not exists rendez_vous_personne_idx on public.rendez_vous (prospect_id);
create index if not exists rendez_vous_date_idx on public.rendez_vous (starts_at);

-- Demandes entrantes (Sellbird leads) : formulaires du site NOWEL RH = signaux immédiats.
create table if not exists public.demandes_entrantes (
  id               text primary key default gen_random_uuid()::text,
  prospect_id      text references public.personnes(id) on delete set null,
  source           text not null default 'form',
  via              text not null default '',
  form_name        text not null default '',
  email            text not null default '',
  phone            text not null default '',
  name             text not null default '',
  message          text not null default '',
  fields_json      jsonb not null default '{}',
  status           text not null default 'new',
  note             text not null default '',
  outbox_id        text references public.outbox(id) on delete set null,
  conversation_id  text references public.conversations(id) on delete set null,
  mailbox_id       text references public.boites_envoi(id) on delete set null,
  draft_tries      integer not null default 0,
  dedup_key        text,
  -- NOWEL RH
  signal_id        text references public.signaux(id) on delete set null,
  created_at       timestamptz not null default now()
);
create unique index if not exists demandes_dedup_uq on public.demandes_entrantes (dedup_key) where dedup_key is not null;

-- Retours (Sellbird feedback) : motifs de rejet, corrections et commentaires de Florian.
create table if not exists public.retours (
  id           text primary key default gen_random_uuid()::text,
  entity_type  text not null default '',
  entity_id    text not null default '',
  comment      text not null default '',
  -- NOWEL RH
  motif        text not null default '',
  correction   text not null default '',
  auteur_id    uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now()
);
create index if not exists retours_entite_idx on public.retours (entity_type, entity_id);

commit;
