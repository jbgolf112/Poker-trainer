create table if not exists rate_limit_hits (
  id bigserial primary key,
  key text not null,
  hit_at timestamptz not null default now()
);

create index if not exists rate_limit_hits_key_idx on rate_limit_hits (key, hit_at);
