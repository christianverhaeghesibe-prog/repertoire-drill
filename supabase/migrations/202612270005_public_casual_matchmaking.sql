-- Beta access: Casual matchmaking is open to every authenticated session,
-- including anonymous guests. Workspace approval and moderation restrictions
-- remain applicable to Ranked; user-to-user blocks are always respected.

create or replace function public.online_quick_match(
  p_mode text,
  p_initial_ms integer,
  p_increment_ms integer,
  p_rating integer,
  p_is_ranked boolean
)
returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
  v_me uuid := auth.uid();
  v_is_anonymous boolean := coalesce((auth.jwt()->>'is_anonymous')::boolean,false);
  v_other uuid;
  v_room uuid;
  v_code text;
  v_existing public.online_matchmaking_queue%rowtype;
  v_rank_min integer;
  v_rank_max integer;
begin
  if v_me is null then raise exception 'A guest or signed-in session is required'; end if;
  if p_is_ranked is null then raise exception 'Choose Casual or Ranked matchmaking'; end if;

  if p_is_ranked then
    if v_is_anonymous or not public.social_is_workspace_member() then
      raise exception 'Ranked matchmaking requires an approved signed-in account';
    end if;
  end if;

  if p_is_ranked and public.social_account_is_blocked(v_me) then raise exception 'Your account is restricted'; end if;
  if p_is_ranked and exists(select 1 from public.social_moderation where user_id=v_me and site_muted and (muted_until is null or muted_until>now())) then
    raise exception 'Your social access is muted';
  end if;
  if p_mode not in ('bullet','blitz','rapid')
     or p_initial_ms not between 30000 and 3600000
     or p_increment_ms not between 0 and 60000
     or p_rating not between 200 and 5000 then
    raise exception 'Invalid matchmaking settings';
  end if;

  if p_is_ranked then
    if p_rating < 800 then v_rank_min:=200; v_rank_max:=799;
    elsif p_rating < 1000 then v_rank_min:=800; v_rank_max:=999;
    elsif p_rating < 1200 then v_rank_min:=1000; v_rank_max:=1199;
    elsif p_rating < 1400 then v_rank_min:=1200; v_rank_max:=1399;
    elsif p_rating < 1600 then v_rank_min:=1400; v_rank_max:=1599;
    elsif p_rating < 1800 then v_rank_min:=1600; v_rank_max:=1799;
    elsif p_rating < 2000 then v_rank_min:=1800; v_rank_max:=1999;
    elsif p_rating < 3000 then v_rank_min:=2000; v_rank_max:=2999;
    else v_rank_min:=3000; v_rank_max:=5000;
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtext('zerohero-matchmaking-'||p_mode||'-'||p_initial_ms||'-'||p_increment_ms||'-'||p_is_ranked));
  delete from public.online_matchmaking_queue where status='waiting' and updated_at < now()-interval '60 seconds';

  select * into v_existing from public.online_matchmaking_queue where user_id=v_me for update;
  if found and v_existing.status='matched' and v_existing.room_id is not null
     and exists(select 1 from public.challenge_rooms r where r.id=v_existing.room_id and r.status='playing') then
    return jsonb_build_object('status','matched','room_id',v_existing.room_id);
  end if;
  if found then delete from public.online_matchmaking_queue where user_id=v_me; end if;

  select q.user_id into v_other
  from public.online_matchmaking_queue q
  where q.user_id<>v_me
    and q.status='waiting'
    and q.updated_at>now()-interval '60 seconds'
    and q.mode=p_mode
    and q.initial_ms=p_initial_ms
    and q.increment_ms=p_increment_ms
    and q.is_ranked=p_is_ranked
    and (not p_is_ranked or (
      q.rating between v_rank_min and v_rank_max
      and abs(q.rating-p_rating)<=case
        when q.created_at>now()-interval '10 seconds' then 200
        when q.created_at>now()-interval '20 seconds' then 350
        when q.created_at>now()-interval '35 seconds' then 600
        else 1000 end
    ))
    and (not p_is_ranked or not public.social_account_is_blocked(q.user_id))
    and (not p_is_ranked or not exists(select 1 from public.social_moderation m where m.user_id=q.user_id and m.site_muted and (m.muted_until is null or m.muted_until>now())))
    and not exists(select 1 from public.social_user_controls c where c.blocked and ((c.user_id=v_me and c.target_user_id=q.user_id) or (c.user_id=q.user_id and c.target_user_id=v_me)))
  order by case when p_is_ranked then abs(q.rating-p_rating) else 0 end,q.created_at
  limit 1 for update skip locked;

  if v_other is not null then
    loop
      v_code:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
      exit when not exists(select 1 from public.challenge_rooms where code=v_code);
    end loop;
    insert into public.challenge_rooms(
      code,creator_id,white_player_id,black_player_id,mode,status,
      white_time_ms,black_time_ms,increment_ms,turn_started_at,is_ranked
    )
    values(v_code,v_other,v_other,v_me,p_mode,'playing',p_initial_ms,p_initial_ms,p_increment_ms,now(),p_is_ranked)
    returning id into v_room;

    update public.online_matchmaking_queue
      set status='matched',room_id=v_room,updated_at=now()
      where user_id=v_other;
    return jsonb_build_object('status','matched','room_id',v_room);
  end if;

  insert into public.online_matchmaking_queue(
    user_id,mode,initial_ms,increment_ms,rating,is_ranked,status,room_id,created_at,updated_at
  )
  values(v_me,p_mode,p_initial_ms,p_increment_ms,p_rating,p_is_ranked,'waiting',null,now(),now())
  on conflict(user_id) do update set
    mode=excluded.mode,initial_ms=excluded.initial_ms,increment_ms=excluded.increment_ms,
    rating=excluded.rating,is_ranked=excluded.is_ranked,status='waiting',
    room_id=null,created_at=now(),updated_at=now();

  return jsonb_build_object('status','waiting');
end $$;

revoke all on function public.online_quick_match(text,integer,integer,integer,boolean) from public,anon;
grant execute on function public.online_quick_match(text,integer,integer,integer,boolean) to authenticated;
