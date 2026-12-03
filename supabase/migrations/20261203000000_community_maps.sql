-- Community maps are public through the application API after their author publishes them.
create table if not exists public.riskit_public_maps (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  author text not null check (char_length(author) between 1 and 30),
  name text not null check (char_length(name) between 1 and 100),
  description text not null check (char_length(description) <= 1000),
  map jsonb not null check (jsonb_typeof(map) = 'object'),
  published_at timestamptz not null default now(),
  unique (author_id, name)
);
create index if not exists riskit_public_maps_recent_idx
  on public.riskit_public_maps (published_at desc, id desc);

alter table public.riskit_public_maps enable row level security;
revoke all on table public.riskit_public_maps from public, anon, authenticated;
grant select, insert, update, delete on table public.riskit_public_maps to service_role;
