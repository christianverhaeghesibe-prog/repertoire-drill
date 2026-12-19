-- Set the competitive starting point to 200 for every time control.
-- Preserve established ratings; only reset unused placeholder rows.
alter table public.online_ratings
  alter column rating set default 200;

update public.online_ratings
set rating = 200, updated_at = now()
where games = 0;

-- Keep the floor aligned with the new starting rating.
alter table public.online_ratings
  drop constraint if exists online_ratings_rating_check;
alter table public.online_ratings
  add constraint online_ratings_rating_check check (rating between 200 and 5000);

-- New rows created by the rating trigger now inherit 200.
