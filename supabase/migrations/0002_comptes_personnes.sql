-- NOWEL RH · Migration 0002 — Comptes, personnes, relations, faits sourcés, signaux, opportunités.
-- Tables issues de Sellbird : colonnes d'origine gardées en anglais (identifiants techniques
-- existants, PROMPT_MAITRE § 3.11) ; colonnes nouvelles en français. Références : NULL quand
-- absentes (jamais ''). Voir docs/decisions/2026-12-01-conventions-schema.md.

begin;

-- Comptes (entreprises) : Sellbird companies + socle prospects + register.
create table if not exists public.comptes (
  id                    text primary key default gen_random_uuid()::text,
  name                  text not null default '',
  domain                text,
  website               text not null default '',
  description           text not null default '',
  industry              text not null default '',
  company_size          text not null default '',
  location              text not null default '',
  source                text not null default '',
  source_url            text not null default '',
  notes                 text not null default '',
  tech_stack_json       jsonb not null default '[]',
  signals_json          jsonb not null default '[]',
  external_id           text,
  phone                 text not null default '',
  prospects_checked_at  timestamptz,
  profile_checked_at    timestamptz,
  -- NOWEL RH
  siren                 text check (siren is null or siren ~ '^[0-9]{9}$'),
  siret_siege           text check (siret_siege is null or siret_siege ~ '^[0-9]{14}$'),
  code_naf              text not null default '',
  tranche_effectif      text not null default '',
  effectif              integer check (effectif is null or effectif >= 0),
  idcc                  text[] not null default '{}',
  idcc_certitude        text not null default 'hypothese' check (idcc_certitude in ('verifie', 'probable', 'hypothese')),
  adresse               text not null default '',
  code_postal           text not null default '',
  commune               text not null default '',
  etat_relation         text not null default 'active' check (etat_relation in ('active', 'veille', 'sommeil', 'close')),
  date_reveil           date,
  exclusion             text check (exclusion is null or exclusion in ('client', 'refus', 'concurrent')),
  exclusion_motif       text not null default '',
  exclusion_le          timestamptz,
  responsable_id        uuid references public.profiles(id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (etat_relation <> 'sommeil' or date_reveil is not null),
  check (exclusion is null or exclusion_le is not null)
);
create unique index if not exists comptes_siren_uq on public.comptes (siren) where siren is not null;
create unique index if not exists comptes_domain_uq on public.comptes (domain) where domain is not null;
create unique index if not exists comptes_external_uq on public.comptes (external_id) where external_id is not null;
create index if not exists comptes_etat_idx on public.comptes (etat_relation, date_reveil);

-- Personnes : Sellbird prospects + socle contacts.
create table if not exists public.personnes (
  id                     text primary key default gen_random_uuid()::text,
  company_id             text references public.comptes(id) on delete set null,
  first_name             text not null default '',
  last_name              text not null default '',
  email                  text,
  email_verified         boolean not null default false,
  phone                  text not null default '',
  phone_verified         boolean not null default false,
  linkedin_url           text,
  title                  text not null default '',
  seniority              text not null default '',
  department             text not null default '',
  source                 text not null default '',
  source_url             text not null default '',
  status                 text not null default 'new',
  score                  integer not null default 0,
  personalization_notes  text not null default '',
  company                text not null default '',
  industry               text not null default '',
  company_size           text not null default '',
  email_status           text not null default '',
  timezone               text not null default '',
  stage                  text not null default 'new',
  stage_changed_at       timestamptz,
  lead_source            text not null default 'cold_email',
  deal_value             integer not null default 0,
  next_step              text not null default '',
  deal_notes             text not null default '',
  -- NOWEL RH
  role_achat             text check (role_achat is null or role_achat in ('utilisateur', 'relais', 'prescripteur',
                           'evaluateur_economique', 'porteur', 'decideur', 'opposant', 'expert_comptable')),
  pouvoir                smallint check (pouvoir is null or pouvoir between 0 and 3),
  influence              smallint check (influence is null or influence between 0 and 3),
  engagement             smallint check (engagement is null or engagement between 0 and 3),
  interet                smallint check (interet is null or interet between 0 and 3),
  principal              boolean not null default false,
  statut_poste           text not null default 'en_poste' check (statut_poste in ('en_poste', 'partie')),
  certitude              text not null default 'hypothese' check (certitude in ('verifie', 'probable', 'hypothese')),
  desinscrite            boolean not null default false,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  -- Une personne a un nom, une entreprise ou au moins une adresse (demande entrante réduite à un e-mail).
  check (first_name <> '' or last_name <> '' or company <> '' or company_id is not null or email is not null)
);
create unique index if not exists personnes_email_uq on public.personnes (lower(email)) where email is not null;
create unique index if not exists personnes_linkedin_uq on public.personnes (linkedin_url) where linkedin_url is not null;
create unique index if not exists personnes_un_principal_uq on public.personnes (company_id) where principal and company_id is not null;
create index if not exists personnes_compte_idx on public.personnes (company_id);
create index if not exists personnes_status_idx on public.personnes (status, updated_at);
create index if not exists personnes_nom_idx on public.personnes (lower(first_name), lower(last_name), lower(company));

-- Carte relationnelle : qui influence qui (le circuit réel peut différer de l'organigramme).
create table if not exists public.relations (
  id           text primary key default gen_random_uuid()::text,
  personne_a   text not null references public.personnes(id) on delete cascade,
  personne_b   text not null references public.personnes(id) on delete cascade,
  type         text not null check (type in ('hierarchique', 'fonctionnelle', 'influence', 'opposition')),
  certitude    text not null default 'hypothese' check (certitude in ('verifie', 'probable', 'hypothese')),
  source       text not null default '',
  created_at   timestamptz not null default now(),
  check (personne_a <> personne_b),
  unique (personne_a, personne_b, type)
);

-- Catalogue des codes de signaux (vocabulaire gouverné).
create table if not exists public.signal_codes (
  code              text primary key,
  label             text not null default '',
  description       text not null default '',
  category          text not null default '',
  value_type        text not null default 'text',
  collector         text not null default '',
  cost_note         text not null default '',
  status            text not null default 'proposed' check (status in ('proposed', 'confirmed', 'rejected')),
  confidence_floor  real not null default 0,
  -- NOWEL RH
  niveau_defaut     text not null default 'faible' check (niveau_defaut in ('faible', 'intermediaire', 'fort', 'immediat')),
  duree_vie_jours   integer check (duree_vie_jours is null or duree_vie_jours > 0),
  actif             boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- Faits sourcés : un fait contredit est remplacé (remplace_par), jamais écrasé.
create table if not exists public.observations (
  id            text primary key default gen_random_uuid()::text,
  company_id    text references public.comptes(id) on delete cascade,
  prospect_id   text references public.personnes(id) on delete cascade,
  signal_code   text not null references public.signal_codes(code),
  collector     text not null default '',
  value_num     double precision,
  value_text    text not null default '',
  confidence    real not null default 1,
  evidence_url  text not null default '',
  observed_at   timestamptz not null default now(),
  run_id        text,
  -- NOWEL RH
  extrait       text not null default '',
  certitude     text not null default 'probable' check (certitude in ('verifie', 'probable', 'hypothese')),
  date_effet    date,
  expire_le     timestamptz,
  remplace_par  text references public.observations(id) on delete set null,
  check (company_id is not null or prospect_id is not null)
);
create index if not exists observations_compte_signal_idx on public.observations (company_id, signal_code, observed_at);
create index if not exists observations_signal_idx on public.observations (signal_code);
create index if not exists observations_run_idx on public.observations (run_id);

-- Signaux commerciaux dérivés des observations.
create table if not exists public.signaux (
  id                    text primary key default gen_random_uuid()::text,
  compte_id             text not null references public.comptes(id) on delete cascade,
  personne_id           text references public.personnes(id) on delete set null,
  code                  text not null references public.signal_codes(code),
  niveau                text not null check (niveau in ('faible', 'intermediaire', 'fort', 'immediat')),
  observation_ids       text[] not null default '{}',
  preuve                text not null default '',
  certitude             text not null default 'probable' check (certitude in ('verifie', 'probable', 'hypothese')),
  date_effet            date,
  fin_validite          timestamptz,
  action_recommandee    text not null default '',
  urgence               smallint not null default 0 check (urgence between 0 and 3),
  intervention_humaine  boolean not null default false,
  traite                boolean not null default false,
  traite_le             timestamptz,
  created_at            timestamptz not null default now()
);
create index if not exists signaux_compte_idx on public.signaux (compte_id, created_at);
create index if not exists signaux_ouverts_idx on public.signaux (niveau, traite);

-- Formats d'adresse appris par domaine.
create table if not exists public.email_patterns (
  domain        text primary key,
  pattern       text not null default '',
  source        text not null default '',
  confidence    real not null default 0,
  mx_type       text not null default '',
  is_catch_all  smallint not null default -1 check (is_catch_all in (-1, 0, 1)),
  updated_at    timestamptz not null default now()
);

-- Opportunités : plusieurs, successives, pour un même compte. Avant la transmission, la
-- progression est calculée (maturité × force de la relation) ; le pipeline du socle
-- (etape) ne s'applique qu'après.
create table if not exists public.opportunites (
  id                text primary key default gen_random_uuid()::text,
  compte_id         text not null references public.comptes(id) on delete cascade,
  offre             text not null default 'diagnostic_paie_30min',
  maturite          text not null default 'inconnue' check (maturite in ('inconnue', 'besoin_probable', 'besoin_exprime', 'pret')),
  force_relation    text not null default 'aucun_contact' check (force_relation in ('aucun_contact', 'contact_secondaire', 'porteur_engage', 'decideur_engage')),
  douleur           text not null default '',
  declencheur       text not null default '',
  circuit_decision  text not null default '',
  cout_actuel       text not null default '',
  echeance          text not null default '',
  echeance_date     date,
  nb_bulletins      integer check (nb_bulletins is null or nb_bulletins >= 0),
  prix_mensuel      numeric(12, 2) check (prix_mensuel is null or prix_mensuel >= 0),
  transmise_le      timestamptz,
  etape             text check (etape is null or etape in ('rendez_vous', 'proposition', 'negociation', 'client', 'sans_suite')),
  motif_sans_suite  text not null default '',
  close_le          timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (etape is distinct from 'sans_suite' or length(trim(motif_sans_suite)) > 0),
  check (etape is null or transmise_le is not null)
);
create index if not exists opportunites_compte_idx on public.opportunites (compte_id, created_at);

commit;
