-- Shared, prebuilt ZeroHeroChess practice-line catalogue.
-- Run after 202612180004_friends_social_messaging_moderation.sql.
create table if not exists public.opening_practice_lines (
  id uuid primary key default gen_random_uuid(),
  opening_id text not null,
  variation_key text not null,
  rating_band text not null default '1800',
  lines jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  unique(opening_id, variation_key, rating_band),
  constraint opening_practice_lines_array check(jsonb_typeof(lines) = 'array')
);

alter table public.opening_practice_lines enable row level security;
revoke all on public.opening_practice_lines from anon, authenticated;
grant select on public.opening_practice_lines to anon, authenticated;
grant insert, update on public.opening_practice_lines to authenticated;

drop policy if exists "Anyone can read published practice lines" on public.opening_practice_lines;
create policy "Anyone can read published practice lines"
on public.opening_practice_lines for select to anon, authenticated
using (true);

drop policy if exists "Only admins can publish practice lines" on public.opening_practice_lines;
create policy "Only admins can publish practice lines"
on public.opening_practice_lines for insert to authenticated
with check (public.social_is_admin());

drop policy if exists "Only admins can update practice lines" on public.opening_practice_lines;
create policy "Only admins can update practice lines"
on public.opening_practice_lines for update to authenticated
using (public.social_is_admin())
with check (public.social_is_admin());
