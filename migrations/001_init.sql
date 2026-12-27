create table if not exists players (
  id text primary key,
  slug text not null unique,
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists app_state (
  key text primary key,
  value text not null
);

create table if not exists presets (
  id text primary key,
  name text not null,
  owner_player_id text,
  config_json text not null,
  is_builtin boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists custom_pools (
  id text primary key,
  name text not null,
  source_label text not null,
  hands_parsed integer not null default 0,
  stats_json text not null,
  created_at timestamptz not null default now()
);

create table if not exists population_uploads (
  id text primary key,
  pool_id text not null,
  filename text not null,
  hands_parsed integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists hands (
  id text primary key,
  player_id text not null,
  source text not null,
  is_example boolean not null default false,
  room text,
  format text not null,
  icm_stage text,
  stack_bb double precision,
  hero_seat text,
  hero_cards text,
  villain_seat text,
  villain_arch text,
  open_size text,
  street_log text,
  result text,
  mental_state text,
  spot_type text,
  hero_action text,
  recommended_action text,
  gto_action text,
  ev_loss_bb double precision not null default 0,
  grade_json text,
  raw_text text,
  created_at timestamptz not null default now()
);

create table if not exists leitner_cards (
  id text primary key,
  player_id text not null,
  spot_key text not null,
  box integer not null default 1,
  due_at timestamptz not null default now(),
  mistakes integer not null default 0,
  attempts integer not null default 0,
  last_result text,
  unique (player_id, spot_key)
);

create table if not exists drill_attempts (
  id text primary key,
  player_id text not null,
  spot_key text not null,
  hero_action text not null,
  correct boolean not null,
  ev_loss_bb double precision not null default 0,
  format text,
  mental_state text,
  created_at timestamptz not null default now()
);

create index if not exists hands_player_idx on hands (player_id, created_at desc);
create index if not exists leitner_player_idx on leitner_cards (player_id, due_at);
