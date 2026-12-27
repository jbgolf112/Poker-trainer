alter table players add column if not exists owner_sub text;
alter table custom_pools add column if not exists owner_sub text;
alter table presets add column if not exists owner_sub text;
alter table population_uploads add column if not exists owner_sub text;

alter table players drop constraint if exists players_slug_key;

create unique index if not exists players_owner_slug_uidx on players (owner_sub, slug);
create index if not exists players_owner_idx on players (owner_sub);
create index if not exists custom_pools_owner_idx on custom_pools (owner_sub);
create index if not exists presets_owner_idx on presets (owner_sub);
