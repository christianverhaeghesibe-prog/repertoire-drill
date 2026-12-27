-- Guest Casual matchmaking uses Supabase anonymous auth sessions.
-- Ranked remains restricted to approved, non-anonymous accounts.
alter table public.challenge_rooms
  add column if not exists is_ranked boolean not null default false;
-- New challenge rooms are Casual unless matchmaking explicitly marks them Ranked.

-- Some existing production databases have the matchmaking queue but not the
-- competitive-rating migration. Create its required schema here as well.
alter table public.challenge_rooms add column if not exists initial_ms integer;
update public.challenge_rooms
set initial_ms=coalesce(initial_ms,white_time_ms,300000)
where initial_ms is null;
alter table public.challenge_rooms alter column initial_ms drop default;

create or replace function public.set_challenge_initial_time()
returns trigger language plpgsql set search_path=public as $guest$
begin
  if new.initial_ms is null or new.initial_ms < 1 then
    new.initial_ms := greatest(1, coalesce(new.white_time_ms,300000));
  end if;
  return new;
end $guest$;
drop trigger if exists challenge_rooms_initial_time on public.challenge_rooms;
create trigger challenge_rooms_initial_time before insert on public.challenge_rooms
for each row execute function public.set_challenge_initial_time();

create table if not exists public.online_ratings (
  user_id uuid not null references auth.users(id) on delete cascade,
  time_control text not null check(time_control in ('1+0','2+1','3+0','5+0','5+3','10+0','15+10')),
  rating integer not null default 200 check(rating between 100 and 5000),
  games integer not null default 0,
  wins integer not null default 0,
  draws integer not null default 0,
  losses integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key(user_id,time_control)
);
alter table public.online_ratings alter column rating set default 200;
update public.online_ratings set rating=200,updated_at=now() where games=0;
alter table public.online_ratings enable row level security;
revoke all on public.online_ratings from anon,authenticated;
grant select on public.online_ratings to authenticated;

create table if not exists public.online_rating_history (
  id bigint generated always as identity primary key,
  game_id uuid not null references public.challenge_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  opponent_id uuid not null references auth.users(id) on delete cascade,
  time_control text not null,
  old_rating integer not null,
  new_rating integer not null,
  rating_change integer not null,
  score numeric(2,1) not null check(score in (0,0.5,1)),
  created_at timestamptz not null default now(),
  unique(game_id,user_id)
);
alter table public.online_rating_history enable row level security;
drop policy if exists "Players can read their rating history" on public.online_rating_history;
create policy "Players can read their rating history"
  on public.online_rating_history for select to authenticated using(auth.uid()=user_id);
revoke all on public.online_rating_history from anon,authenticated;
grant select on public.online_rating_history to authenticated;
create index if not exists online_rating_history_user_time_idx
  on public.online_rating_history(user_id,time_control,created_at desc);

alter table public.online_matchmaking_queue
  add column if not exists is_ranked boolean not null default true;

-- Match the queue constraint to the existing Immortality rating ceiling.
alter table public.online_matchmaking_queue
  drop constraint if exists online_matchmaking_queue_rating_check;
alter table public.online_matchmaking_queue
  add constraint online_matchmaking_queue_rating_check check(rating between 100 and 5000);

-- Anonymous guests must not be able to inspect competitive rating tables.
drop policy if exists "Players can read competitive ratings" on public.online_ratings;
create policy "Players can read competitive ratings"
  on public.online_ratings for select to authenticated
  using(coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);

-- Preserve existing competitive games and active ranked matches.
update public.challenge_rooms r
set is_ranked=true
where exists(select 1 from public.online_rating_history h where h.game_id=r.id)
   or exists(select 1 from public.online_matchmaking_queue q where q.room_id=r.id and q.is_ranked=true and q.status='matched');

create index if not exists online_matchmaking_type_waiting_idx
  on public.online_matchmaking_queue(is_ranked,mode,initial_ms,increment_ms,updated_at,created_at)
  where status='waiting';

drop function if exists public.online_quick_match(text,integer,integer,integer);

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
  elsif not v_is_anonymous and not public.social_is_workspace_member() then
    raise exception 'Approved workspace access is required';
  end if;

  if public.social_account_is_blocked(v_me) then raise exception 'Your account is restricted'; end if;
  if exists(select 1 from public.social_moderation where user_id=v_me and site_muted and (muted_until is null or muted_until>now())) then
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
    and not public.social_account_is_blocked(q.user_id)
    and not exists(select 1 from public.social_moderation m where m.user_id=q.user_id and m.site_muted and (m.muted_until is null or m.muted_until>now()))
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

-- Casual games must never affect competitive ratings.
create or replace function public.apply_online_game_ratings()
returns trigger language plpgsql security definer set search_path=public as $$
declare
  v_control text;
  v_white_old integer;
  v_black_old integer;
  v_white_new integer;
  v_black_new integer;
  v_white_score numeric(2,1);
  v_black_score numeric(2,1);
  v_white_expected numeric;
  v_black_expected numeric;
begin
  if new.status <> 'finished' or old.status = 'finished'
     or new.result not in ('1-0','0-1','1/2-1/2')
     or new.black_player_id is null or new.white_player_id = new.black_player_id
     or not coalesce(new.is_ranked,true) then
    return new;
  end if;

  v_control := (greatest(1,coalesce(new.initial_ms,300000)) / 60000)::integer::text
    || '+' || (greatest(0,new.increment_ms) / 1000)::integer::text;

  insert into public.online_ratings(user_id,time_control) values
    (new.white_player_id,v_control),(new.black_player_id,v_control)
  on conflict(user_id,time_control) do nothing;

  perform 1 from public.online_ratings
   where time_control=v_control and user_id in(new.white_player_id,new.black_player_id)
   order by user_id for update;

  select rating into v_white_old from public.online_ratings
   where user_id=new.white_player_id and time_control=v_control;
  select rating into v_black_old from public.online_ratings
   where user_id=new.black_player_id and time_control=v_control;

  v_white_score := case new.result when '1-0' then 1 when '0-1' then 0 else 0.5 end;
  v_black_score := 1-v_white_score;
  v_white_expected := 1/(1+power(10::numeric,(v_black_old-v_white_old)/400.0));
  v_black_expected := 1-v_white_expected;
  v_white_new := greatest(200,round(v_white_old+32*(v_white_score-v_white_expected))::integer);
  v_black_new := greatest(200,round(v_black_old+32*(v_black_score-v_black_expected))::integer);

  update public.online_ratings set rating=v_white_new,games=games+1,
    wins=wins+(case when v_white_score=1 then 1 else 0 end),
    draws=draws+(case when v_white_score=0.5 then 1 else 0 end),
    losses=losses+(case when v_white_score=0 then 1 else 0 end),updated_at=now()
    where user_id=new.white_player_id and time_control=v_control;
  update public.online_ratings set rating=v_black_new,games=games+1,
    wins=wins+(case when v_black_score=1 then 1 else 0 end),
    draws=draws+(case when v_black_score=0.5 then 1 else 0 end),
    losses=losses+(case when v_black_score=0 then 1 else 0 end),updated_at=now()
    where user_id=new.black_player_id and time_control=v_control;

  insert into public.online_rating_history(game_id,user_id,opponent_id,time_control,old_rating,new_rating,rating_change,score)
  values
   (new.id,new.white_player_id,new.black_player_id,v_control,v_white_old,v_white_new,v_white_new-v_white_old,v_white_score),
   (new.id,new.black_player_id,new.white_player_id,v_control,v_black_old,v_black_new,v_black_new-v_black_old,v_black_score)
  on conflict(game_id,user_id) do nothing;
  return new;
end $$;

revoke all on function public.apply_online_game_ratings() from public,anon,authenticated;

drop trigger if exists challenge_room_apply_ratings on public.challenge_rooms;
create trigger challenge_room_apply_ratings
  after update of status on public.challenge_rooms
  for each row execute function public.apply_online_game_ratings();
