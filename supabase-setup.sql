-- ================================================================
-- Cafe POS — Supabase setup
-- Paste this whole file into Supabase → SQL Editor → New query → Run.
-- Safe to run more than once.
-- ================================================================

-- One table holds everything: orders, expenses, menu items, staff, settings.
-- kind = 'order' | 'expense' | 'menu' | 'staff' | 'settings'
create table if not exists public.records (
  kind       text        not null,
  id         text        not null,
  data       jsonb       not null default '{}'::jsonb,
  deleted    boolean     not null default false,   -- soft delete, so other devices hear about it
  updated_at timestamptz not null default now(),
  primary key (kind, id)
);

create index if not exists records_updated_at_idx on public.records (updated_at);

-- The server stamps the time on every save (so device clocks don't matter).
create or replace function public.records_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists records_touch on public.records;
create trigger records_touch
  before insert or update on public.records
  for each row execute function public.records_touch();

-- Lock it down: only signed-in cafe devices can read/write. Nobody can hard-delete.
alter table public.records enable row level security;

drop policy if exists "cafe devices read"   on public.records;
drop policy if exists "cafe devices insert" on public.records;
drop policy if exists "cafe devices update" on public.records;

create policy "cafe devices read"   on public.records for select to authenticated using (true);
create policy "cafe devices insert" on public.records for insert to authenticated with check (true);
create policy "cafe devices update" on public.records for update to authenticated using (true) with check (true);

-- Live updates between devices.
do $$
begin
  alter publication supabase_realtime add table public.records;
exception when duplicate_object then null;
end $$;
