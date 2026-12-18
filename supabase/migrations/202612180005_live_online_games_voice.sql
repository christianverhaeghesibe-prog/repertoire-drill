-- Live online chess moves and private, opt-in voice signalling.
create or replace function public.submit_challenge_move(
 p_room_id uuid,p_expected_fen text,p_next_fen text,p_move jsonb,p_result text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_room public.challenge_rooms%rowtype; v_elapsed bigint; v_white bigint; v_black bigint; v_result text:=p_result;
begin
 if auth.uid() is null then raise exception 'Sign in is required'; end if;
 if public.social_account_is_blocked(auth.uid()) then raise exception 'Your account cannot play online games'; end if;
 if p_result is not null and p_result not in ('1-0','0-1','1/2-1/2') then raise exception 'Invalid game result'; end if;
 if p_next_fen is null or char_length(p_next_fen)>200 or p_expected_fen is null or p_move is null then raise exception 'Invalid move data'; end if;
 select * into v_room from public.challenge_rooms where id=p_room_id for update;
 if not found or v_room.status<>'playing' then raise exception 'This game is not active'; end if;
 if auth.uid()<>v_room.white_player_id and auth.uid()<>v_room.black_player_id then raise exception 'You are not a player in this game'; end if;
 if public.social_account_is_blocked(v_room.white_player_id) or public.social_account_is_blocked(v_room.black_player_id) then raise exception 'A player account is restricted'; end if;
 if exists(select 1 from public.social_user_controls c where c.blocked and ((c.user_id=v_room.white_player_id and c.target_user_id=v_room.black_player_id) or (c.user_id=v_room.black_player_id and c.target_user_id=v_room.white_player_id))) then raise exception 'This game is unavailable because a player is blocked'; end if;
 if v_room.fen<>p_expected_fen then raise exception 'The board changed. Refresh and try again.'; end if;
 if (v_room.side_to_move='w' and auth.uid()<>v_room.white_player_id) or (v_room.side_to_move='b' and auth.uid()<>v_room.black_player_id) then raise exception 'It is not your turn'; end if;
 v_elapsed:=greatest(0,(extract(epoch from (now()-coalesce(v_room.turn_started_at,now())))*1000)::bigint);
 v_white:=v_room.white_time_ms; v_black:=v_room.black_time_ms;
 if v_room.side_to_move='w' then v_white:=greatest(0,v_white-v_elapsed); if v_white=0 then update public.challenge_rooms set white_time_ms=0,black_time_ms=v_black,status='finished',result='0-1',updated_at=now() where id=p_room_id; return jsonb_build_object('status','timeout'); end if; v_white:=v_white+v_room.increment_ms;
 else v_black:=greatest(0,v_black-v_elapsed); if v_black=0 then update public.challenge_rooms set black_time_ms=0,white_time_ms=v_white,status='finished',result='1-0',updated_at=now() where id=p_room_id; return jsonb_build_object('status','timeout'); end if; v_black:=v_black+v_room.increment_ms; end if;
 update public.challenge_rooms set fen=p_next_fen,moves=moves||jsonb_build_array(p_move),side_to_move=case when side_to_move='w' then 'b' else 'w' end,white_time_ms=v_white,black_time_ms=v_black,turn_started_at=now(),status=case when v_result is null then 'playing' else 'finished' end,result=v_result,updated_at=now() where id=p_room_id;
 return jsonb_build_object('status','ok');
end $$;
create or replace function public.finish_challenge_game(p_room_id uuid,p_result text) returns void language plpgsql security definer set search_path=public as $$
declare v_room public.challenge_rooms%rowtype;
begin
 if auth.uid() is null or p_result not in ('1-0','0-1') then raise exception 'Invalid request'; end if;
 select * into v_room from public.challenge_rooms where id=p_room_id for update;
 if not found or v_room.status<>'playing' or auth.uid() not in(v_room.white_player_id,v_room.black_player_id) then raise exception 'Game unavailable'; end if;
 if (p_result='1-0' and auth.uid()<>v_room.black_player_id) or (p_result='0-1' and auth.uid()<>v_room.white_player_id) then raise exception 'Invalid resignation'; end if;
 update public.challenge_rooms set status='finished',result=p_result,updated_at=now() where id=p_room_id;
end $$;
revoke all on function public.submit_challenge_move(uuid,text,text,jsonb,text) from public,anon;
revoke all on function public.finish_challenge_game(uuid,text) from public,anon;
grant execute on function public.submit_challenge_move(uuid,text,text,jsonb,text) to authenticated;
grant execute on function public.finish_challenge_game(uuid,text) to authenticated;

create table if not exists public.challenge_voice_signals(
 id uuid primary key default gen_random_uuid(),
 room_id uuid not null references public.challenge_rooms(id) on delete cascade,
 sender_id uuid not null references auth.users(id) on delete cascade,
 recipient_id uuid not null references auth.users(id) on delete cascade,
 payload jsonb not null check(octet_length(payload::text)<=12000),
 created_at timestamptz not null default now(),
 check(sender_id<>recipient_id),
 check(payload->>'type' in ('offer','answer','candidate','hangup'))
);
create index if not exists challenge_voice_signals_room_idx on public.challenge_voice_signals(room_id,created_at);
alter table public.challenge_voice_signals enable row level security;
drop policy if exists "Players can read their voice signals" on public.challenge_voice_signals;
create policy "Players can read their voice signals" on public.challenge_voice_signals for select to authenticated using(auth.uid() in(sender_id,recipient_id) and exists(select 1 from public.challenge_rooms r where r.id=room_id and auth.uid() in(r.white_player_id,r.black_player_id) and not public.social_account_is_blocked(auth.uid())));
drop policy if exists "Players can send voice signals to opponent" on public.challenge_voice_signals;
create policy "Players can send voice signals to opponent" on public.challenge_voice_signals for insert to authenticated with check(sender_id=auth.uid() and exists(select 1 from public.challenge_rooms r where r.id=room_id and r.status='playing' and auth.uid() in(r.white_player_id,r.black_player_id) and recipient_id=case when auth.uid()=r.white_player_id then r.black_player_id else r.white_player_id end and not public.social_account_is_blocked(auth.uid()) and not public.social_account_is_blocked(recipient_id) and not exists(select 1 from public.social_user_controls c where c.blocked and ((c.user_id=auth.uid() and c.target_user_id=recipient_id) or (c.user_id=recipient_id and c.target_user_id=auth.uid())))));
revoke all on public.challenge_voice_signals from anon,authenticated;
grant select,insert on public.challenge_voice_signals to authenticated;
do $$ begin alter publication supabase_realtime add table public.challenge_voice_signals; exception when duplicate_object then null; when undefined_object then null; end $$;

create or replace function public.expire_challenge_clock(p_room_id uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_room public.challenge_rooms%rowtype; v_elapsed bigint;
begin
 if auth.uid() is null then raise exception 'Sign in is required'; end if;
 select * into v_room from public.challenge_rooms where id=p_room_id for update;
 if not found or auth.uid() not in(v_room.white_player_id,v_room.black_player_id) then raise exception 'Game unavailable'; end if;
 if v_room.status<>'playing' then return jsonb_build_object('status',v_room.status); end if;
 v_elapsed:=greatest(0,(extract(epoch from(now()-coalesce(v_room.turn_started_at,now())))*1000)::bigint);
 if v_room.side_to_move='w' and v_elapsed>=v_room.white_time_ms then
  update public.challenge_rooms set white_time_ms=0,status='finished',result='0-1',updated_at=now() where id=p_room_id;
  return jsonb_build_object('status','timeout','result','0-1');
 elsif v_room.side_to_move='b' and v_elapsed>=v_room.black_time_ms then
  update public.challenge_rooms set black_time_ms=0,status='finished',result='1-0',updated_at=now() where id=p_room_id;
  return jsonb_build_object('status','timeout','result','1-0');
 end if;
 return jsonb_build_object('status','playing');
end $$;
revoke all on function public.expire_challenge_clock(uuid) from public,anon;
grant execute on function public.expire_challenge_clock(uuid) to authenticated;
