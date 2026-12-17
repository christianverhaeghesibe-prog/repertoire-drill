-- Global MiracleWizard puzzle leaderboard.
-- Apply this migration in the Supabase SQL Editor before enabling public rankings.
create table if not exists public.puzzle_leaderboard (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'MiracleWizard player',
  puzzle_elo integer not null default 1200 check (puzzle_elo between 400 and 3000),
  puzzles_solved integer not null default 0 check (puzzles_solved >= 0),
  updated_at timestamptz not null default now()
);

alter table public.puzzle_leaderboard enable row level security;

drop policy if exists "Leaderboard is publicly readable" on public.puzzle_leaderboard;
create policy "Leaderboard is publicly readable"
  on public.puzzle_leaderboard for select
  using (true);

drop policy if exists "Players can create their own leaderboard row" on public.puzzle_leaderboard;
create policy "Players can create their own leaderboard row"
  on public.puzzle_leaderboard for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Players can update their own leaderboard row" on public.puzzle_leaderboard;
create policy "Players can update their own leaderboard row"
  on public.puzzle_leaderboard for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select on public.puzzle_leaderboard to anon, authenticated;
grant insert, update on public.puzzle_leaderboard to authenticated;
