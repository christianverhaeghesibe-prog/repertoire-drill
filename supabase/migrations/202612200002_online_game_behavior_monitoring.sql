-- Per-player fair-play telemetry. Each player can write only their own measurements for a game they played.
create table if not exists public.online_game_behavior (
  id bigint generated always as identity primary key,
  game_id uuid not null references public.challenge_rooms(id) on delete cascade,
  player_id uuid not null references auth.users(id) on delete cascade,
  tab_departures integer not null default 0 check (tab_departures between 0 and 10000),
  total_away_seconds integer not null default 0 check (total_away_seconds between 0 and 86400),
  longest_away_seconds integer not null default 0 check (longest_away_seconds between 0 and 86400),
  tracked_game_seconds integer not null default 0 check (tracked_game_seconds between 0 and 86400),
  move_count integer not null default 0 check (move_count between 0 and 500),
  engine_accuracy numeric(5,2),
  accuracy_sample_size integer not null default 0 check (accuracy_sample_size between 0 and 50),
  engine_depth integer,
  updated_at timestamptz not null default now(),
  unique(game_id, player_id),
  check (engine_accuracy is null or engine_accuracy between 0 and 100),
  check (longest_away_seconds <= total_away_seconds or total_away_seconds = 0)
);
alter table public.online_game_behavior enable row level security;
revoke all on public.online_game_behavior from anon, authenticated;
grant select on public.online_game_behavior to authenticated;
drop policy if exists "Admins can review game behavior" on public.online_game_behavior;
create policy "Admins can review game behavior"
on public.online_game_behavior for select to authenticated
using (public.social_is_admin());

create or replace function public.record_online_game_behavior(
  p_game_id uuid,
  p_tab_departures integer,
  p_total_away_seconds integer,
  p_longest_away_seconds integer,
  p_tracked_game_seconds integer,
  p_move_count integer,
  p_engine_accuracy numeric default null,
  p_accuracy_sample_size integer default 0,
  p_engine_depth integer default null
) returns jsonb
language plpgsql security definer set search_path=public as $$
declare v_uid uuid := auth.uid(); v_room public.challenge_rooms%rowtype;
begin
  if v_uid is null then raise exception 'Sign in is required'; end if;
  select * into v_room from public.challenge_rooms where id=p_game_id;
  if not found or v_uid not in (v_room.white_player_id,v_room.black_player_id) then
    raise exception 'You can only submit measurements for your own game.';
  end if;
  if v_room.status not in ('playing','finished') then raise exception 'This game is not active.'; end if;
  if p_tab_departures not between 0 and 10000
    or p_total_away_seconds not between 0 and 86400
    or p_longest_away_seconds not between 0 and 86400
    or p_tracked_game_seconds not between 0 and 86400
    or p_move_count not between 0 and 500
    or p_accuracy_sample_size not between 0 and 50
    or (p_engine_accuracy is not null and p_engine_accuracy not between 0 and 100)
    or (p_engine_depth is not null and p_engine_depth not between 1 and 30) then
    raise exception 'Invalid behaviour measurements.';
  end if;
  insert into public.online_game_behavior(
    game_id,player_id,tab_departures,total_away_seconds,longest_away_seconds,
    tracked_game_seconds,move_count,engine_accuracy,accuracy_sample_size,engine_depth,updated_at
  ) values (
    p_game_id,v_uid,p_tab_departures,p_total_away_seconds,p_longest_away_seconds,
    p_tracked_game_seconds,p_move_count,p_engine_accuracy,p_accuracy_sample_size,p_engine_depth,now()
  )
  on conflict(game_id,player_id) do update set
    tab_departures=greatest(online_game_behavior.tab_departures,excluded.tab_departures),
    total_away_seconds=greatest(online_game_behavior.total_away_seconds,excluded.total_away_seconds),
    longest_away_seconds=greatest(online_game_behavior.longest_away_seconds,excluded.longest_away_seconds),
    tracked_game_seconds=greatest(online_game_behavior.tracked_game_seconds,excluded.tracked_game_seconds),
    move_count=greatest(online_game_behavior.move_count,excluded.move_count),
    engine_accuracy=coalesce(excluded.engine_accuracy,online_game_behavior.engine_accuracy),
    accuracy_sample_size=greatest(online_game_behavior.accuracy_sample_size,excluded.accuracy_sample_size),
    engine_depth=coalesce(excluded.engine_depth,online_game_behavior.engine_depth),
    updated_at=now();
  return jsonb_build_object('status','saved');
end $$;
revoke all on function public.record_online_game_behavior(uuid,integer,integer,integer,integer,integer,numeric,integer,integer) from public,anon;
grant execute on function public.record_online_game_behavior(uuid,integer,integer,integer,integer,integer,numeric,integer,integer) to authenticated;

create or replace function public.update_online_fair_play_report_status(p_report_id bigint,p_status text)
returns jsonb language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null or not public.social_is_admin() then raise exception 'Administrator access is required.'; end if;
  if p_status not in ('pending','reviewing','actioned','dismissed') then raise exception 'Invalid report status.'; end if;
  update public.online_fair_play_reports set status=p_status where id=p_report_id;
  if not found then raise exception 'Report not found.'; end if;
  return jsonb_build_object('status','updated');
end $$;
revoke all on function public.update_online_fair_play_report_status(bigint,text) from public,anon;
grant execute on function public.update_online_fair_play_report_status(bigint,text) to authenticated;

do $$ begin alter publication supabase_realtime add table public.online_game_behavior; exception when duplicate_object then null; when undefined_object then null; end $$;
