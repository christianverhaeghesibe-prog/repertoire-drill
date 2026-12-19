-- Independent Elo ratings and rank progression for every exact time control.
alter table public.challenge_rooms add column if not exists initial_ms integer;
update public.challenge_rooms set initial_ms=coalesce(initial_ms,white_time_ms,300000) where initial_ms is null;
alter table public.challenge_rooms alter column initial_ms set default 300000;

create or replace function public.set_challenge_initial_time()
returns trigger language plpgsql set search_path=public as $$
begin
  if new.initial_ms is null or new.initial_ms < 1 then
    new.initial_ms := greatest(1, coalesce(new.white_time_ms,300000));
  end if;
  return new;
end $$;
drop trigger if exists challenge_rooms_initial_time on public.challenge_rooms;
create trigger challenge_rooms_initial_time before insert on public.challenge_rooms
for each row execute function public.set_challenge_initial_time();

create table if not exists public.online_ratings (
  user_id uuid not null references auth.users(id) on delete cascade,
  time_control text not null check(time_control in ('1+0','2+1','3+0','5+0','5+3','10+0','15+10')),
  rating integer not null default 1200 check(rating between 100 and 5000),
  games integer not null default 0,
  wins integer not null default 0,
  draws integer not null default 0,
  losses integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key(user_id,time_control)
);
alter table public.online_ratings enable row level security;
drop policy if exists "Players can read competitive ratings" on public.online_ratings;
create policy "Players can read competitive ratings" on public.online_ratings
for select to authenticated using(true);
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
create policy "Players can read their rating history" on public.online_rating_history
for select to authenticated using(auth.uid()=user_id);
revoke all on public.online_rating_history from anon,authenticated;
grant select on public.online_rating_history to authenticated;
create index if not exists online_rating_history_user_time_idx
on public.online_rating_history(user_id,time_control,created_at desc);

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
  if new.status <> 'finished' or old.status = 'finished' or new.result not in ('1-0','0-1','1/2-1/2')
     or new.black_player_id is null or new.white_player_id = new.black_player_id then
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
  v_white_new := greatest(100,round(v_white_old+32*(v_white_score-v_white_expected))::integer);
  v_black_new := greatest(100,round(v_black_old+32*(v_black_score-v_black_expected))::integer);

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

drop trigger if exists challenge_room_apply_ratings on public.challenge_rooms;
create trigger challenge_room_apply_ratings
after update of status on public.challenge_rooms
for each row execute function public.apply_online_game_ratings();

revoke all on function public.apply_online_game_ratings() from public,anon,authenticated;
