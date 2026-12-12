-- NOWEL RH · Migration 0004 — Travail des agents : file de tâches (bail et reprise), exécutions,
-- actions du moteur, consommation et coûts, alertes, playbooks versionnés, expériences,
-- événements sortants (webhooks).

begin;

-- File de travail des agents (modèle de la table etudes du socle : bail, essais, reprise).
-- Un seul traitement actif par clé.
create table if not exists public.taches (
  id            text primary key default gen_random_uuid()::text,
  type          text not null,
  cle           text not null default '',
  compte_id     text references public.comptes(id) on delete cascade,
  parametres    jsonb not null default '{}',
  statut        text not null default 'en_attente' check (statut in (
                  'en_attente', 'en_cours', 'en_pause', 'attente_humaine', 'terminee', 'erreur', 'annulee')),
  progression   jsonb not null default '{}',
  etat          jsonb not null default '{}',
  verrou_jusqu  timestamptz,
  worker        text not null default '',
  tentatives    integer not null default 0 check (tentatives >= 0),
  erreur        text not null default '',
  demande_par   uuid references public.profiles(id) on delete set null,
  lance_le      timestamptz not null default now(),
  demarre_le    timestamptz,
  activite_le   timestamptz,
  termine_le    timestamptz,
  created_at    timestamptz not null default now()
);
create unique index if not exists taches_une_active_par_cle_uq on public.taches (cle)
  where cle <> '' and statut in ('en_attente', 'en_cours', 'en_pause', 'attente_humaine');
create index if not exists taches_statut_idx on public.taches (statut, verrou_jusqu);

-- Exécutions : chaque traitement et chaque appel d'agent (Sellbird runs + trace par appel).
create table if not exists public.executions (
  id             text primary key default gen_random_uuid()::text,
  stage          text not null default '',
  status         text not null default 'running',
  provider       text not null default '',
  records        integer not null default 0,
  cost_usd       double precision not null default 0,
  params_json    jsonb not null default '{}',
  error          text not null default '',
  started_at     timestamptz not null default now(),
  ended_at       timestamptz,
  -- NOWEL RH
  agent          text not null default '',
  compte_id      text references public.comptes(id) on delete set null,
  entree_resume  text not null default '',
  sortie_resume  text not null default '',
  modele         text not null default '',
  duree_ms       integer,
  cout_eur       numeric(12, 6),
  prediction     jsonb
);
create index if not exists executions_stage_idx on public.executions (stage, started_at);
create index if not exists executions_agent_idx on public.executions (agent, started_at);

-- Actions du moteur (Sellbird actions) : recopiées dans le journal par trigger (0005).
create table if not exists public.actions_moteur (
  id            text primary key default gen_random_uuid()::text,
  action_type   text not null default '',
  agent         text not null default '',
  details_json  jsonb not null default '{}',
  compte_id     text references public.comptes(id) on delete set null,
  created_at    timestamptz not null default now()
);
create index if not exists actions_moteur_type_idx on public.actions_moteur (action_type, created_at);

-- Consommation du modèle, appel par appel (Sellbird usage_events). Le coût en euros est
-- calculé avec les tarifs en vigueur stockés dans parametres (décision Q10).
create table if not exists public.consommation (
  id                     text primary key default gen_random_uuid()::text,
  created_at             timestamptz not null default now(),
  agent                  text not null default '',
  task                   text not null default '',
  session_id             text not null default '',
  request_key            text,
  model                  text not null default '',
  input_tokens           integer not null default 0,
  output_tokens          integer not null default 0,
  cache_read_tokens      integer not null default 0,
  cache_creation_tokens  integer not null default 0,
  cost_usd               double precision not null default 0,
  duration_ms            integer not null default 0,
  num_turns              integer not null default 0,
  is_error               boolean not null default false,
  source                 text not null default 'result_json',
  provider               text not null default 'claude',
  -- NOWEL RH
  cout_eur               numeric(12, 6),
  compte_id              text references public.comptes(id) on delete set null
);
create unique index if not exists consommation_requete_uq on public.consommation (request_key) where request_key is not null;
create index if not exists consommation_date_idx on public.consommation (created_at);
create index if not exists consommation_agent_idx on public.consommation (agent, created_at);

-- Compteur d'appels par jour (Sellbird usage_log, sans la colonne Codex retirée).
create table if not exists public.consommation_jour (
  id             text primary key default gen_random_uuid()::text,
  date           date not null unique,
  claude_calls   integer not null default 0,
  usage_percent  real not null default 0,
  created_at     timestamptz not null default now()
);

-- Signaux traités par Florian : alertes hiérarchisées.
create table if not exists public.alertes (
  id           text primary key default gen_random_uuid()::text,
  niveau       text not null check (niveau in ('immediat', 'aujourdhui', 'semaine', 'information')),
  motif        text not null check (length(trim(motif)) > 0),
  compte_id    text references public.comptes(id) on delete cascade,
  personne_id  text references public.personnes(id) on delete set null,
  signal_id    text references public.signaux(id) on delete set null,
  echeance     timestamptz,
  resolue_par  uuid references public.profiles(id) on delete set null,
  resolue_le   timestamptz,
  created_at   timestamptz not null default now(),
  -- Résolue par une personne (resolue_par) ou par le moteur (resolue_le seul).
  check (resolue_par is null or resolue_le is not null)
);
create index if not exists alertes_ouvertes_idx on public.alertes (niveau, created_at) where resolue_le is null;

-- Playbooks par convention collective (IDCC) et rôle ciblé, versionnés ; une version active
-- par (IDCC, rôle) ; les versions antérieures restent restaurables.
create table if not exists public.playbooks (
  id              text primary key default gen_random_uuid()::text,
  idcc            text not null check (idcc ~ '^[0-9]{4}$'),
  role_cible      text not null default 'dirigeant',
  version         integer not null check (version > 0),
  actif           boolean not null default false,
  axes            jsonb not null default '[]',
  arguments       jsonb not null default '[]',
  problematiques  jsonb not null default '[]',
  questions       jsonb not null default '[]',
  instructions    text not null default '',
  prompt          text not null default '',
  modeles         jsonb not null default '[]',
  sequence        jsonb not null default '[]',
  propose_par     text not null default 'florian' check (propose_par in ('florian', 'agent')),
  justification   text not null default '',
  valide_par      uuid references public.profiles(id) on delete set null,
  valide_le       timestamptz,
  created_at      timestamptz not null default now(),
  unique (idcc, role_cible, version),
  check (not actif or valide_le is not null)
);
create unique index if not exists playbooks_un_actif_uq on public.playbooks (idcc, role_cible) where actif;

-- Expériences (apprentissage contrôlé).
create table if not exists public.experiences (
  id              text primary key default gen_random_uuid()::text,
  hypothese       text not null check (length(trim(hypothese)) > 0),
  variante        text not null default '',
  segment         text not null default '',
  critere_succes  text not null default '',
  debut           date,
  fin             date,
  resultat        text not null default '',
  decision        text not null default '',
  created_at      timestamptz not null default now(),
  check (fin is null or debut is null or fin >= debut)
);

-- Événements sortants vers d'autres outils (Sellbird events, event_deliveries).
create table if not exists public.evenements_sortants (
  id            text primary key default gen_random_uuid()::text,
  type          text not null,
  payload_json  jsonb not null default '{}',
  created_at    timestamptz not null default now()
);
create index if not exists evenements_sortants_date_idx on public.evenements_sortants (created_at);
create table if not exists public.livraisons_evenements (
  event_id         text not null references public.evenements_sortants(id) on delete cascade,
  endpoint         text not null,
  status           text not null default 'retrying',
  attempts         integer not null default 0,
  response_status  integer not null default 0,
  error            text not null default '',
  next_attempt_at  timestamptz,
  updated_at       timestamptz not null default now(),
  primary key (event_id, endpoint)
);

commit;
