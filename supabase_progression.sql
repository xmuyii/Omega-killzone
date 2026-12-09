-- Oyeku Killzone 0 — progression persistence. Safe to re-run.
alter table public.player_profiles add column if not exists progression jsonb default '{}'::jsonb;
alter table public.player_profiles add column if not exists xp integer default 0;
alter table public.player_profiles add column if not exists level integer default 1;
alter table public.player_profiles add column if not exists rank_tier text default 'omo_ogun';
create index if not exists player_profiles_xp_idx on public.player_profiles (xp desc);
