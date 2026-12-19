-- Set the competitive starting point to 200 for every time control.
-- Preserve established ratings; only reset unused placeholder rows.
alter table public.online_ratings
  alter column rating set default 200;

update public.online_ratings
set rating = 200, updated_at = now()
where games = 0;

-- Keep the existing 100-point database floor for legacy data compatibility.
-- The ranked calculation itself now has a 200-point floor.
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
