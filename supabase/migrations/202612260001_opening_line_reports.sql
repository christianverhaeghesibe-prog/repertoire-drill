-- Reports and moderation for Lichess master-game opening practice lines.
-- Public visitors may submit a report; only site admins can review or remove a line.

create table if not exists public.opening_line_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references auth.users(id) on delete set null,
  line_key text not null,
  source_game_id text not null,
  opening_id text not null,
  opening_name text not null,
  variation_key text not null,
  variation_name text not null,
  line_pgn text not null,
  reason text not null check (char_length(trim(reason)) between 1 and 500),
  status text not null default 'pending' check (status in ('pending','removed','dismissed')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists opening_line_reports_created_idx
  on public.opening_line_reports(created_at desc);
create index if not exists opening_line_reports_status_idx
  on public.opening_line_reports(status,created_at desc);
alter table public.opening_line_reports enable row level security;
revoke all on public.opening_line_reports from anon,authenticated;
grant insert on public.opening_line_reports to anon,authenticated;
grant select,update on public.opening_line_reports to authenticated;
drop policy if exists "Visitors can submit opening line reports" on public.opening_line_reports;
create policy "Visitors can submit opening line reports" on public.opening_line_reports
  for insert to anon,authenticated
  with check (status='pending' and reporter_id is not distinct from auth.uid());
drop policy if exists "Admins can read opening line reports" on public.opening_line_reports;
create policy "Admins can read opening line reports" on public.opening_line_reports
  for select to authenticated using (public.social_is_admin());
drop policy if exists "Admins can update opening line reports" on public.opening_line_reports;
create policy "Admins can update opening line reports" on public.opening_line_reports
  for update to authenticated using (public.social_is_admin()) with check (public.social_is_admin());

create table if not exists public.opening_line_blocks (
  line_key text primary key,
  source_game_id text not null,
  opening_id text not null,
  opening_name text not null,
  variation_key text not null,
  variation_name text not null,
  line_pgn text not null,
  removed_by uuid references auth.users(id) on delete set null,
  removed_at timestamptz not null default now()
);
alter table public.opening_line_blocks enable row level security;
revoke all on public.opening_line_blocks from anon,authenticated;
grant select on public.opening_line_blocks to anon,authenticated;
grant insert,delete on public.opening_line_blocks to authenticated;
drop policy if exists "Everyone can read removed opening line keys" on public.opening_line_blocks;
create policy "Everyone can read removed opening line keys" on public.opening_line_blocks
  for select to anon,authenticated using (true);
drop policy if exists "Admins can block opening lines" on public.opening_line_blocks;
create policy "Admins can block opening lines" on public.opening_line_blocks
  for insert to authenticated with check (public.social_is_admin());
drop policy if exists "Admins can restore opening lines" on public.opening_line_blocks;
create policy "Admins can restore opening lines" on public.opening_line_blocks
  for delete to authenticated using (public.social_is_admin());

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='opening_line_reports') then
    alter publication supabase_realtime add table public.opening_line_reports;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='opening_line_blocks') then
    alter publication supabase_realtime add table public.opening_line_blocks;
  end if;
end $$;
