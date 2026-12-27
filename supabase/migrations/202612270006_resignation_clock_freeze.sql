-- Freeze the active player's remaining clock at the exact moment of resignation.
-- This prevents a finished game from retaining a stale running turn timestamp.
create or replace function public.finish_challenge_game(p_room_id uuid,p_result text)
returns void
language plpgsql
security definer
set search_path=public
as $$
declare
  v_room public.challenge_rooms%rowtype;
  v_now timestamptz := clock_timestamp();
  v_elapsed_ms integer;
begin
  if auth.uid() is null or p_result not in ('1-0','0-1') then
    raise exception 'Invalid request';
  end if;
  select * into v_room from public.challenge_rooms where id=p_room_id for update;
  if not found or v_room.status<>'playing' or auth.uid() not in (v_room.white_player_id,v_room.black_player_id) then
    raise exception 'Game unavailable';
  end if;
  if (p_result='1-0' and auth.uid()<>v_room.black_player_id) or (p_result='0-1' and auth.uid()<>v_room.white_player_id) then
    raise exception 'Invalid resignation';
  end if;
  v_elapsed_ms := greatest(0, floor(extract(epoch from (v_now-coalesce(v_room.turn_started_at,v_now)))*1000)::integer);
  update public.challenge_rooms
  set white_time_ms = greatest(0, v_room.white_time_ms - case when v_room.side_to_move='w' then least(v_room.white_time_ms,v_elapsed_ms) else 0 end),
      black_time_ms = greatest(0, v_room.black_time_ms - case when v_room.side_to_move='b' then least(v_room.black_time_ms,v_elapsed_ms) else 0 end),
      turn_started_at = v_now,
      status='finished',
      result=p_result,
      updated_at=v_now
  where id=p_room_id;
end;
$$;
revoke all on function public.finish_challenge_game(uuid,text) from public,anon;
grant execute on function public.finish_challenge_game(uuid,text) to authenticated;
