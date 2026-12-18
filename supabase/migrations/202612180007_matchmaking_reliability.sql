-- Make public matchmaking resilient to abandoned browser sessions and widen rating range gradually.
create index if not exists online_matchmaking_fresh_waiting_idx
 on public.online_matchmaking_queue(mode,initial_ms,increment_ms,updated_at,created_at)
 where status='waiting';

create or replace function public.online_quick_match(p_mode text,p_initial_ms integer,p_increment_ms integer,p_rating integer)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
 v_me uuid:=auth.uid();
 v_other uuid;
 v_room uuid;
 v_code text;
 v_existing public.online_matchmaking_queue%rowtype;
begin
 if v_me is null or not public.social_is_workspace_member() then raise exception 'Approved workspace access is required'; end if;
 if public.social_account_is_blocked(v_me) then raise exception 'Your account is restricted'; end if;
 if exists(select 1 from public.social_moderation where user_id=v_me and site_muted and (muted_until is null or muted_until>now())) then raise exception 'Your social access is muted'; end if;
 if p_mode not in ('bullet','blitz','rapid') or p_initial_ms not between 30000 and 3600000 or p_increment_ms not between 0 and 60000 or p_rating not between 100 and 4000 then raise exception 'Invalid matchmaking settings'; end if;

 perform pg_advisory_xact_lock(hashtext('zerohero-matchmaking-'||p_mode||'-'||p_initial_ms||'-'||p_increment_ms));
 delete from public.online_matchmaking_queue where status='waiting' and updated_at < now()-interval '60 seconds';

 select * into v_existing from public.online_matchmaking_queue where user_id=v_me for update;
 if found and v_existing.status='matched' and v_existing.room_id is not null
    and exists(select 1 from public.challenge_rooms r where r.id=v_existing.room_id and r.status='playing') then
  return jsonb_build_object('status','matched','room_id',v_existing.room_id);
 end if;
 if found then delete from public.online_matchmaking_queue where user_id=v_me; end if;

 select q.user_id into v_other
 from public.online_matchmaking_queue q
 where q.user_id<>v_me and q.status='waiting'
   and q.updated_at > now()-interval '60 seconds'
   and q.mode=p_mode and q.initial_ms=p_initial_ms and q.increment_ms=p_increment_ms
   and abs(q.rating-p_rating) <= case
      when q.created_at > now()-interval '10 seconds' then 200
      when q.created_at > now()-interval '20 seconds' then 350
      when q.created_at > now()-interval '35 seconds' then 600
      else 1000 end
   and not public.social_account_is_blocked(q.user_id)
   and not exists(select 1 from public.social_moderation m where m.user_id=q.user_id and m.site_muted and (m.muted_until is null or m.muted_until>now()))
   and not exists(select 1 from public.social_user_controls c where c.blocked and ((c.user_id=v_me and c.target_user_id=q.user_id) or (c.user_id=q.user_id and c.target_user_id=v_me)))
 order by abs(q.rating-p_rating),q.created_at
 limit 1 for update skip locked;

 if v_other is not null then
  loop v_code:=upper(substr(encode(gen_random_bytes(6),'hex'),1,8)); exit when not exists(select 1 from public.challenge_rooms where code=v_code); end loop;
  insert into public.challenge_rooms(code,creator_id,white_player_id,black_player_id,mode,status,white_time_ms,black_time_ms,increment_ms,turn_started_at)
  values(v_code,v_other,v_other,v_me,p_mode,'playing',p_initial_ms,p_initial_ms,p_increment_ms,now()) returning id into v_room;
  update public.online_matchmaking_queue set status='matched',room_id=v_room,updated_at=now() where user_id=v_other;
  return jsonb_build_object('status','matched','room_id',v_room);
 end if;

 insert into public.online_matchmaking_queue(user_id,mode,initial_ms,increment_ms,rating,status,room_id,created_at,updated_at)
 values(v_me,p_mode,p_initial_ms,p_increment_ms,p_rating,'waiting',null,now(),now())
 on conflict(user_id) do update set mode=excluded.mode,initial_ms=excluded.initial_ms,increment_ms=excluded.increment_ms,rating=excluded.rating,status='waiting',room_id=null,created_at=now(),updated_at=now();
 return jsonb_build_object('status','waiting');
end $$;

create or replace function public.online_matchmaking_status()
returns jsonb language plpgsql security definer set search_path=public as $$
declare q public.online_matchmaking_queue%rowtype;
begin
 if auth.uid() is null then raise exception 'Sign in is required'; end if;
 select * into q from public.online_matchmaking_queue where user_id=auth.uid() for update;
 if not found then return jsonb_build_object('status','idle'); end if;
 if q.status='waiting' then
  if q.updated_at < now()-interval '60 seconds' then delete from public.online_matchmaking_queue where user_id=auth.uid(); return jsonb_build_object('status','idle'); end if;
  update public.online_matchmaking_queue set updated_at=now() where user_id=auth.uid();
  return jsonb_build_object('status','waiting');
 end if;
 if q.room_id is not null and exists(select 1 from public.challenge_rooms where id=q.room_id and status='playing') then return jsonb_build_object('status','matched','room_id',q.room_id); end if;
 delete from public.online_matchmaking_queue where user_id=auth.uid();
 return jsonb_build_object('status','idle');
end $$;

revoke all on function public.online_quick_match(text,integer,integer,integer) from public,anon;
revoke all on function public.online_matchmaking_status() from public,anon;
grant execute on function public.online_quick_match(text,integer,integer,integer) to authenticated;
grant execute on function public.online_matchmaking_status() to authenticated;
