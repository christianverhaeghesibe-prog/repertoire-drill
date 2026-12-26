-- World Championship tournament storage and admin/player actions.
-- Run this migration in the Supabase project connected to ZeroHeroChess.

create table if not exists public.world_championships (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'World Championship',
  status text not null default 'registration'
    check (status in ('registration','in_progress','completed')),
  created_by uuid not null references auth.users(id) on delete restrict,
  entrants jsonb not null default '[]'::jsonb
    check (jsonb_typeof(entrants) = 'array'),
  bracket jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists world_championships_created_at_idx
  on public.world_championships(created_at desc);

alter table public.world_championships enable row level security;
revoke all on public.world_championships from anon, authenticated;
grant select on public.world_championships to authenticated;

drop policy if exists "Signed-in players can view championships" on public.world_championships;
create policy "Signed-in players can view championships"
  on public.world_championships for select to authenticated using (true);

-- Remove any older function definitions whose return types may differ.
drop function if exists public.create_world_championship(text);
drop function if exists public.join_world_championship(uuid, text);
drop function if exists public.leave_world_championship(uuid);
drop function if exists public.start_world_championship(uuid, jsonb);
drop function if exists public.report_world_championship_result(uuid, integer, integer, uuid, text);

create or replace function public.create_world_championship(p_title text default 'World Championship')
returns public.world_championships
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_event public.world_championships;
begin
  if v_user_id is null or not coalesce(public.social_is_admin(), false) then
    raise exception 'Only the site administrator can create a World Championship.';
  end if;

  if exists (
    select 1 from public.world_championships
    where status in ('registration','in_progress')
  ) then
    raise exception 'A World Championship is already open or in progress.';
  end if;

  insert into public.world_championships(title, created_by)
  values (coalesce(nullif(trim(p_title), ''), 'World Championship'), v_user_id)
  returning * into v_event;

  return v_event;
end;
$$;

create or replace function public.join_world_championship(
  p_tournament_id uuid,
  p_display_name text
)
returns public.world_championships
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_event public.world_championships;
  v_entrants jsonb;
begin
  if v_user_id is null then raise exception 'Sign in before joining a tournament.'; end if;
  select * into v_event from public.world_championships
    where id = p_tournament_id for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_event.status <> 'registration' then raise exception 'Registration is closed.'; end if;

  v_entrants := v_event.entrants;
  if exists (select 1 from jsonb_array_elements(v_entrants) e where e->>'user_id' = v_user_id::text) then
    return v_event;
  end if;
  if jsonb_array_length(v_entrants) >= 8 then raise exception 'This tournament is full.'; end if;

  update public.world_championships
    set entrants = v_entrants || jsonb_build_array(jsonb_build_object(
      'user_id', v_user_id,
      'display_name', left(coalesce(nullif(trim(p_display_name), ''), 'Player'), 28)
    )),
    updated_at = now()
    where id = p_tournament_id
    returning * into v_event;
  return v_event;
end;
$$;

create or replace function public.leave_world_championship(p_tournament_id uuid)
returns public.world_championships
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_event public.world_championships;
begin
  if v_user_id is null then raise exception 'Sign in before changing tournament registration.'; end if;
  select * into v_event from public.world_championships
    where id = p_tournament_id for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_event.status <> 'registration' then raise exception 'You cannot leave after the tournament has started.'; end if;
  update public.world_championships
    set entrants = coalesce((
      select jsonb_agg(e) from jsonb_array_elements(v_event.entrants) e
      where e->>'user_id' <> v_user_id::text
    ), '[]'::jsonb),
    updated_at = now()
    where id = p_tournament_id
    returning * into v_event;
  return v_event;
end;
$$;

create or replace function public.start_world_championship(
  p_tournament_id uuid,
  p_bracket jsonb
)
returns public.world_championships
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_event public.world_championships;
begin
  if v_user_id is null or not coalesce(public.social_is_admin(), false) then
    raise exception 'Only the site administrator can start the tournament.';
  end if;
  select * into v_event from public.world_championships
    where id = p_tournament_id for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_event.created_by <> v_user_id then raise exception 'Only the tournament organiser can start it.'; end if;
  if v_event.status <> 'registration' then raise exception 'This tournament has already started.'; end if;
  if jsonb_array_length(v_event.entrants) < 2 then raise exception 'At least two players must register.'; end if;
  if jsonb_typeof(p_bracket->'rounds') <> 'array' then raise exception 'The tournament bracket is invalid.'; end if;

  update public.world_championships
    set bracket = p_bracket, status = 'in_progress', updated_at = now()
    where id = p_tournament_id
    returning * into v_event;
  return v_event;
end;
$$;

create or replace function public.report_world_championship_result(
  p_tournament_id uuid,
  p_round integer,
  p_match integer,
  p_winner uuid,
  p_score text default ''
)
returns public.world_championships
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_event public.world_championships;
  v_rounds jsonb;
  v_matches jsonb;
  v_match jsonb;
  v_next_matches jsonb;
  v_next_match jsonb;
  v_round_count integer;
  v_match_count integer;
  v_next_round integer;
  v_next_index integer;
  v_side text;
begin
  if v_user_id is null or not coalesce(public.social_is_admin(), false) then
    raise exception 'Only the site administrator can record tournament results.';
  end if;
  select * into v_event from public.world_championships
    where id = p_tournament_id for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_event.created_by <> v_user_id then raise exception 'Only the tournament organiser can record results.'; end if;
  if v_event.status <> 'in_progress' then raise exception 'This tournament is not in progress.'; end if;

  v_rounds := v_event.bracket->'rounds';
  v_round_count := jsonb_array_length(v_rounds);
  if p_round < 0 or p_round >= v_round_count then raise exception 'Invalid tournament round.'; end if;
  v_matches := v_rounds->p_round;
  v_match_count := jsonb_array_length(v_matches);
  if p_match < 0 or p_match >= v_match_count then raise exception 'Invalid match.'; end if;
  v_match := v_matches->p_match;
  if (v_match->>'a') is null or (v_match->>'b') is null then raise exception 'This match does not have two players.'; end if;
  if p_winner::text not in (v_match->>'a', v_match->>'b') then raise exception 'The selected winner is not in this match.'; end if;
  if v_match ? 'winner' and v_match->>'winner' is not null then raise exception 'This match already has a winner.'; end if;

  v_match := v_match || jsonb_build_object('winner', p_winner, 'score', coalesce(p_score, ''));
  v_matches := jsonb_set(v_matches, array[p_match::text], v_match, false);
  v_rounds := jsonb_set(v_rounds, array[p_round::text], v_matches, false);

  if p_round + 1 < v_round_count then
    v_next_round := p_round + 1;
    v_next_index := floor(p_match / 2.0)::integer;
    v_side := case when mod(p_match, 2) = 0 then 'a' else 'b' end;
    v_next_matches := v_rounds->v_next_round;
    if v_next_index < jsonb_array_length(v_next_matches) then
      v_next_match := v_next_matches->v_next_index;
      v_next_match := jsonb_set(v_next_match, array[v_side], to_jsonb(p_winner::text), true);
      v_next_matches := jsonb_set(v_next_matches, array[v_next_index::text], v_next_match, false);
      v_rounds := jsonb_set(v_rounds, array[v_next_round::text], v_next_matches, false);
    end if;
  end if;

  update public.world_championships
    set bracket = jsonb_set(v_event.bracket, '{rounds}', v_rounds, false),
        status = case
          when p_round = coalesce((v_event.bracket->>'finalRound')::integer, v_round_count - 1) then 'completed'
          else status
        end,
        updated_at = now()
    where id = p_tournament_id
    returning * into v_event;
  return v_event;
end;
$$;

revoke all on function public.create_world_championship(text) from public, anon;
revoke all on function public.join_world_championship(uuid,text) from public, anon;
revoke all on function public.leave_world_championship(uuid) from public, anon;
revoke all on function public.start_world_championship(uuid,jsonb) from public, anon;
revoke all on function public.report_world_championship_result(uuid,integer,integer,uuid,text) from public, anon;
grant execute on function public.create_world_championship(text) to authenticated;
grant execute on function public.join_world_championship(uuid,text) to authenticated;
grant execute on function public.leave_world_championship(uuid) to authenticated;
grant execute on function public.start_world_championship(uuid,jsonb) to authenticated;
grant execute on function public.report_world_championship_result(uuid,integer,integer,uuid,text) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'world_championships'
     ) then
    alter publication supabase_realtime add table public.world_championships;
  end if;
end $$;
