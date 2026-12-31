create table if not exists public.lichess_puzzles (
  id text primary key,
  fen text not null,
  side_to_move text not null check (side_to_move in ('w','b')),
  solution text[] not null check (cardinality(solution) > 0),
  rating integer not null check (rating > 0),
  rating_deviation integer not null default 0,
  popularity integer not null default 0,
  nb_plays bigint not null default 0,
  themes text[] not null default '{}',
  endgame_types text[] not null default '{}',
  game_url text,
  opening_tags text[] not null default '{}',
  selection_key double precision not null default random(),
  imported_at timestamptz not null default now()
);
create index if not exists lichess_puzzles_selection_idx on public.lichess_puzzles (selection_key);
create index if not exists lichess_puzzles_rating_idx on public.lichess_puzzles (rating);
create index if not exists lichess_puzzles_themes_idx on public.lichess_puzzles using gin (themes);
create index if not exists lichess_puzzles_endgame_types_idx on public.lichess_puzzles using gin (endgame_types);
alter table public.lichess_puzzles enable row level security;
revoke all on public.lichess_puzzles from anon, authenticated;

create or replace function public.select_lichess_puzzle_batch(
  p_theme text default 'mix',
  p_limit integer default 24,
  p_excluded_ids text[] default '{}',
  p_min_rating integer default 0,
  p_max_rating integer default 4000
)
returns table (
  id text, fen text, side_to_move text, solution text[], rating integer,
  rating_deviation integer, popularity integer, nb_plays bigint,
  themes text[], endgame_types text[], game_url text, opening_tags text[]
)
language sql
security definer
set search_path = public
volatile
as $function$
  with pivot as (select random() as value),
  first_batch as materialized (
    select p.id, p.fen, p.side_to_move, p.solution, p.rating,
           p.rating_deviation, p.popularity, p.nb_plays,
           p.themes, p.endgame_types, p.game_url, p.opening_tags, p.selection_key
    from public.lichess_puzzles p, pivot
    where p.selection_key >= pivot.value
      and p.rating between greatest(0, p_min_rating) and least(4000, p_max_rating)
      and (p_theme = 'mix' or p.themes @> array[p_theme] or p.endgame_types @> array[p_theme])
      and not (p.id = any(coalesce(p_excluded_ids, '{}'::text[])))
    order by p.selection_key
    limit greatest(1, least(coalesce(p_limit, 24), 50))
  ),
  wrapped_batch as (
    select p.id, p.fen, p.side_to_move, p.solution, p.rating,
           p.rating_deviation, p.popularity, p.nb_plays,
           p.themes, p.endgame_types, p.game_url, p.opening_tags, p.selection_key
    from public.lichess_puzzles p, pivot
    where p.selection_key < pivot.value
      and p.rating between greatest(0, p_min_rating) and least(4000, p_max_rating)
      and (p_theme = 'mix' or p.themes @> array[p_theme] or p.endgame_types @> array[p_theme])
      and not (p.id = any(coalesce(p_excluded_ids, '{}'::text[])))
      and not exists (select 1 from first_batch f where f.id = p.id)
    order by p.selection_key
    limit greatest(1, least(coalesce(p_limit, 24), 50))
  )
  select q.id, q.fen, q.side_to_move, q.solution, q.rating,
         q.rating_deviation, q.popularity, q.nb_plays,
         q.themes, q.endgame_types, q.game_url, q.opening_tags
  from (select * from first_batch union all select * from wrapped_batch) q
  limit greatest(1, least(coalesce(p_limit, 24), 50));
$function$;
revoke all on function public.select_lichess_puzzle_batch(text,integer,text[],integer,integer) from public, anon, authenticated;
grant execute on function public.select_lichess_puzzle_batch(text,integer,text[],integer,integer) to service_role;

create table if not exists public.lichess_puzzle_imports (
  dataset_version text primary key,
  imported_rows bigint not null default 0,
  rejected_rows bigint not null default 0,
  completed_at timestamptz not null default now()
);
