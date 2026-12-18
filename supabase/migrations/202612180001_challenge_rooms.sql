-- MiracleWizard private challenge rooms.
create extension if not exists pgcrypto;
create table if not exists public.challenge_rooms (
 id uuid primary key default gen_random_uuid(), code text not null unique,
 creator_id uuid not null references auth.users(id) on delete cascade,
 white_player_id uuid not null references auth.users(id) on delete cascade,
 black_player_id uuid references auth.users(id) on delete set null,
 mode text not null check(mode in ('bullet','blitz','rapid')),
 status text not null default 'waiting' check(status in ('waiting','playing','finished','abandoned')),
 fen text not null default 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
 moves jsonb not null default '[]'::jsonb, side_to_move text not null default 'w' check(side_to_move in ('w','b')),
 white_time_ms bigint not null, black_time_ms bigint not null, increment_ms integer not null default 0,
 turn_started_at timestamptz, result text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists challenge_rooms_code_idx on public.challenge_rooms(code);
alter table public.challenge_rooms enable row level security;
drop policy if exists "Room participants can read rooms" on public.challenge_rooms;
create policy "Room participants can read rooms" on public.challenge_rooms for select to authenticated using(auth.uid()=white_player_id or auth.uid()=black_player_id);
revoke all on public.challenge_rooms from anon,authenticated;
grant select on public.challenge_rooms to authenticated;
create or replace function public.create_challenge_room(p_mode text) returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid; v_code text; v_ms integer;
begin
 if auth.uid() is null then raise exception 'Sign in is required'; end if;
 if p_mode not in ('bullet','blitz','rapid') then raise exception 'Invalid time control'; end if;
 v_ms:=case p_mode when 'bullet' then 60000 when 'blitz' then 300000 else 600000 end;
 loop v_code:=upper(substr(encode(gen_random_bytes(6),'hex'),1,8)); exit when not exists(select 1 from public.challenge_rooms where code=v_code); end loop;
 insert into public.challenge_rooms(code,creator_id,white_player_id,mode,white_time_ms,black_time_ms) values(v_code,auth.uid(),auth.uid(),p_mode,v_ms,v_ms) returning id into v_id;
 return v_id;
end $$;
create or replace function public.join_challenge_room(p_code text) returns uuid language plpgsql security definer set search_path=public as $$
declare v_room public.challenge_rooms%rowtype;
begin
 if auth.uid() is null then raise exception 'Sign in is required'; end if;
 select * into v_room from public.challenge_rooms where code=upper(trim(p_code)) for update;
 if not found then raise exception 'Room code not found'; end if;
 if v_room.creator_id=auth.uid() then return v_room.id; end if;
 if v_room.black_player_id is not null then raise exception 'Room is already full'; end if;
 if v_room.status<>'waiting' then raise exception 'Room is no longer waiting'; end if;
 update public.challenge_rooms set black_player_id=auth.uid(),status='playing',turn_started_at=now(),updated_at=now() where id=v_room.id;
 return v_room.id;
end $$;
revoke all on function public.create_challenge_room(text) from public;
revoke all on function public.join_challenge_room(text) from public;
grant execute on function public.create_challenge_room(text) to authenticated;
grant execute on function public.join_challenge_room(text) to authenticated;
do $$ begin alter publication supabase_realtime add table public.challenge_rooms; exception when duplicate_object then null; when undefined_object then null; end $$;
