-- ZeroHeroChess public matchmaking and direct player challenges.
create table if not exists public.online_matchmaking_queue(
 user_id uuid primary key references auth.users(id) on delete cascade,
 mode text not null check(mode in ('bullet','blitz','rapid')),
 initial_ms integer not null check(initial_ms between 30000 and 3600000),
 increment_ms integer not null default 0 check(increment_ms between 0 and 60000),
 rating integer not null default 1200 check(rating between 100 and 4000),
 status text not null default 'waiting' check(status in ('waiting','matched')),
 room_id uuid references public.challenge_rooms(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists online_matchmaking_waiting_idx on public.online_matchmaking_queue(mode,initial_ms,increment_ms,rating,created_at) where status='waiting';
alter table public.online_matchmaking_queue enable row level security;
drop policy if exists "Players can read their own matchmaking status" on public.online_matchmaking_queue;
create policy "Players can read their own matchmaking status" on public.online_matchmaking_queue for select to authenticated using(auth.uid()=user_id);
revoke all on public.online_matchmaking_queue from anon,authenticated;
grant select on public.online_matchmaking_queue to authenticated;

create or replace function public.online_quick_match(p_mode text,p_initial_ms integer,p_increment_ms integer,p_rating integer)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_me uuid:=auth.uid(); v_other uuid; v_room uuid; v_code text; v_existing public.online_matchmaking_queue%rowtype;
begin
 if v_me is null or not public.social_is_workspace_member() then raise exception 'Approved workspace access is required'; end if;
 if public.social_account_is_blocked(v_me) then raise exception 'Your account is restricted'; end if;
 if exists(select 1 from public.social_moderation where user_id=v_me and site_muted and (muted_until is null or muted_until>now())) then raise exception 'Your social access is muted'; end if;
 if p_mode not in ('bullet','blitz','rapid') or p_initial_ms not between 30000 and 3600000 or p_increment_ms not between 0 and 60000 or p_rating not between 100 and 4000 then raise exception 'Invalid matchmaking settings'; end if;
 if exists(select 1 from public.social_moderation where user_id=v_me and site_muted and (muted_until is null or muted_until>now())) then raise exception 'Your social access is muted'; end if;
 perform pg_advisory_xact_lock(hashtext('zerohero-matchmaking-'||p_mode||'-'||p_initial_ms||'-'||p_increment_ms));
 select * into v_existing from public.online_matchmaking_queue where user_id=v_me for update;
 if found and v_existing.status='matched' and v_existing.room_id is not null
    and exists(select 1 from public.challenge_rooms r where r.id=v_existing.room_id and r.status='playing') then
   return jsonb_build_object('status','matched','room_id',v_existing.room_id);
 end if;
 if found and v_existing.status='matched' then
   delete from public.online_matchmaking_queue where user_id=v_me;
 end if;
 select q.user_id into v_other
 from public.online_matchmaking_queue q
 where q.user_id<>v_me and q.status='waiting' and q.mode=p_mode
   and q.initial_ms=p_initial_ms and q.increment_ms=p_increment_ms
   and abs(q.rating-p_rating)<=200
   and not public.social_account_is_blocked(q.user_id)
   and not exists(select 1 from public.social_moderation m where m.user_id=q.user_id and m.site_muted and (m.muted_until is null or m.muted_until>now()))
   and not exists(select 1 from public.social_user_controls c where c.blocked and ((c.user_id=v_me and c.target_user_id=q.user_id) or (c.user_id=q.user_id and c.target_user_id=v_me)))
 order by abs(q.rating-p_rating),q.created_at
 limit 1 for update skip locked;
 if v_other is not null then
   loop v_code:=upper(substr(encode(gen_random_bytes(6),'hex'),1,8)); exit when not exists(select 1 from public.challenge_rooms where code=v_code); end loop;
   insert into public.challenge_rooms(code,creator_id,white_player_id,black_player_id,mode,status,white_time_ms,black_time_ms,increment_ms,turn_started_at)
   values(v_code,v_other,v_other,v_me,p_mode,'playing',p_initial_ms,p_initial_ms,p_increment_ms,now()) returning id into v_room;
   update public.online_matchmaking_queue set status='matched',room_id=v_room,updated_at=now() where user_id in(v_me,v_other);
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
 select * into q from public.online_matchmaking_queue where user_id=auth.uid();
 if not found then return jsonb_build_object('status','idle'); end if;
 return jsonb_build_object('status',q.status,'room_id',q.room_id);
end $$;

create or replace function public.online_leave_matchmaking()
returns void language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null then raise exception 'Sign in is required'; end if;
 delete from public.online_matchmaking_queue where user_id=auth.uid() and status='waiting';
end $$;

create or replace function public.online_send_challenge(p_recipient_id uuid,p_mode text,p_initial_ms integer,p_increment_ms integer)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid; v_room uuid; v_code text;
begin
 if auth.uid() is null or not public.social_is_workspace_member() then raise exception 'Approved workspace access is required'; end if;
 if p_recipient_id=auth.uid() then raise exception 'You cannot challenge yourself'; end if;
 if p_mode not in ('bullet','blitz','rapid') or p_initial_ms not between 30000 and 3600000 or p_increment_ms not between 0 and 60000 then raise exception 'Invalid time control'; end if;
 if public.social_account_is_blocked(auth.uid()) or public.social_account_is_blocked(p_recipient_id) then raise exception 'This account cannot receive challenges'; end if;
 if exists(select 1 from public.social_moderation where user_id=auth.uid() and site_muted and (muted_until is null or muted_until>now())) then raise exception 'Your social access is muted'; end if;
 if not exists(select 1 from public.social_profiles where user_id=p_recipient_id) then raise exception 'Player not found'; end if;
 if exists(select 1 from public.social_user_controls where blocked and ((user_id=auth.uid() and target_user_id=p_recipient_id) or (user_id=p_recipient_id and target_user_id=auth.uid()))) then raise exception 'This player is blocked'; end if;
 if exists(select 1 from public.social_challenge_invites where status='pending' and ((sender_id=auth.uid() and recipient_id=p_recipient_id) or (sender_id=p_recipient_id and recipient_id=auth.uid()))) then raise exception 'A challenge is already pending'; end if;
 loop v_code:=upper(substr(encode(gen_random_bytes(6),'hex'),1,8)); exit when not exists(select 1 from public.challenge_rooms where code=v_code); end loop;
 insert into public.challenge_rooms(code,creator_id,white_player_id,mode,status,white_time_ms,black_time_ms,increment_ms)
 values(v_code,auth.uid(),auth.uid(),p_mode,'waiting',p_initial_ms,p_initial_ms,p_increment_ms) returning id into v_room;
 insert into public.social_challenge_invites(sender_id,recipient_id,room_id,mode) values(auth.uid(),p_recipient_id,v_room,p_mode) returning id into v_id;
 return v_id;
end $$;

revoke all on function public.online_quick_match(text,integer,integer,integer) from public,anon;
revoke all on function public.online_matchmaking_status() from public,anon;
revoke all on function public.online_leave_matchmaking() from public,anon;
revoke all on function public.online_send_challenge(uuid,text,integer,integer) from public,anon;
grant execute on function public.online_quick_match(text,integer,integer,integer) to authenticated;
grant execute on function public.online_matchmaking_status() to authenticated;
grant execute on function public.online_leave_matchmaking() to authenticated;
grant execute on function public.online_send_challenge(uuid,text,integer,integer) to authenticated;
do $$ begin alter publication supabase_realtime add table public.online_matchmaking_queue; exception when duplicate_object then null; when undefined_object then null; end $$;
