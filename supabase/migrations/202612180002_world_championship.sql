-- World Championship: private shared single-elimination bracket for approved workspace members.
create table if not exists public.world_championships (
 id uuid primary key default gen_random_uuid(),
 title text not null default 'World Championship',
 created_by uuid not null references auth.users(id) on delete cascade,
 status text not null default 'registration' check(status in ('registration','in_progress','completed')),
 entrants jsonb not null default '[]'::jsonb check(jsonb_typeof(entrants)='array' and jsonb_array_length(entrants)<=8),
 bracket jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists world_championships_created_idx on public.world_championships(created_at desc);
create unique index if not exists world_championships_one_active_idx on public.world_championships ((true)) where status in ('registration','in_progress');
alter table public.world_championships enable row level security;
drop policy if exists "Approved workspace members can view championships" on public.world_championships;
create policy "Approved workspace members can view championships" on public.world_championships for select to authenticated
using(exists(select 1 from public.workspace_access wa where lower(wa.email)=lower(auth.jwt()->>'email')));
revoke all on public.world_championships from anon,authenticated;
grant select on public.world_championships to authenticated;

create or replace function public.create_world_championship(p_title text default 'World Championship') returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
 if auth.uid() is null or not exists(select 1 from public.workspace_access wa where lower(wa.email)=lower(auth.jwt()->>'email')) then raise exception 'Approved workspace access is required'; end if;
 if exists(select 1 from public.world_championships where status in ('registration','in_progress')) then raise exception 'A World Championship is already active'; end if;
 insert into public.world_championships(title,created_by) values(coalesce(nullif(trim(p_title),''),'World Championship'),auth.uid()) returning id into v_id; return v_id;
end $$;

create or replace function public.join_world_championship(p_tournament_id uuid,p_display_name text) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_event public.world_championships%rowtype; v_name text;
begin
 if auth.uid() is null or not exists(select 1 from public.workspace_access wa where lower(wa.email)=lower(auth.jwt()->>'email')) then raise exception 'Approved workspace access is required'; end if;
 select * into v_event from public.world_championships where id=p_tournament_id for update;
 if not found or v_event.status<>'registration' then raise exception 'Registration is closed'; end if;
 if exists(select 1 from jsonb_array_elements(v_event.entrants) e where e->>'user_id'=auth.uid()::text) then return to_jsonb(v_event); end if;
 if jsonb_array_length(v_event.entrants)>=8 then raise exception 'This championship is full'; end if;
 v_name:=left(coalesce(nullif(trim(p_display_name),''),'MiracleWizard player'),28);
 update public.world_championships set entrants=entrants||jsonb_build_array(jsonb_build_object('user_id',auth.uid(),'display_name',v_name,'joined_at',now())),updated_at=now() where id=p_tournament_id returning * into v_event; return to_jsonb(v_event);
end $$;

create or replace function public.leave_world_championship(p_tournament_id uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_event public.world_championships%rowtype; v_entries jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.workspace_access wa where lower(wa.email)=lower(auth.jwt()->>'email')) then raise exception 'Approved workspace access is required'; end if;
 select * into v_event from public.world_championships where id=p_tournament_id for update;
 if not found or v_event.status<>'registration' then raise exception 'You can only leave before the tournament starts'; end if;
 select coalesce(jsonb_agg(e order by ordinality),'[]'::jsonb) into v_entries from jsonb_array_elements(v_event.entrants) with ordinality as x(e,ordinality) where e->>'user_id'<>auth.uid()::text;
 update public.world_championships set entrants=v_entries,updated_at=now() where id=p_tournament_id returning * into v_event; return to_jsonb(v_event);
end $$;

create or replace function public.start_world_championship(p_tournament_id uuid,p_bracket jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_event public.world_championships%rowtype; v_count integer; v_ids integer; v_bad boolean;
begin
 if auth.uid() is null or not exists(select 1 from public.workspace_access wa where lower(wa.email)=lower(auth.jwt()->>'email')) then raise exception 'Approved workspace access is required'; end if;
 select * into v_event from public.world_championships where id=p_tournament_id for update;
 if not found or v_event.created_by<>auth.uid() then raise exception 'Only the organiser can start this championship'; end if;
 if v_event.status<>'registration' then raise exception 'This championship has already started'; end if;
 v_count:=jsonb_array_length(v_event.entrants); if v_count<2 or v_count>8 then raise exception 'A championship needs between 2 and 8 players'; end if;
 if jsonb_typeof(p_bracket->'rounds')<>'array' or jsonb_array_length(p_bracket->'rounds')<>4 then raise exception 'Invalid bracket format'; end if;
 select count(distinct value) into v_ids from jsonb_array_elements_text(p_bracket->'playerIds');
 if v_ids<>v_count then raise exception 'Bracket players do not match the registration list'; end if;
 select exists(select 1 from jsonb_array_elements_text(p_bracket->'playerIds') p where not exists(select 1 from jsonb_array_elements(v_event.entrants) e where e->>'user_id'=p.value)) into v_bad;
 if v_bad then raise exception 'Bracket contains an unregistered player'; end if;
 update public.world_championships set bracket=p_bracket,status='in_progress',updated_at=now() where id=p_tournament_id returning * into v_event; return to_jsonb(v_event);
end $$;

create or replace function public.world_championship_branch_empty(p_bracket jsonb,p_round integer,p_match integer) returns boolean language plpgsql immutable set search_path=public as $$
declare v_game jsonb;
begin
 if p_round<0 or p_match<0 then return true; end if;
 v_game:=p_bracket->'rounds'->p_round->p_match;
 if v_game is null then return true; end if;
 if v_game->>'a' is not null or v_game->>'b' is not null or v_game->>'winner' is not null then return false; end if;
 if p_round<=1 then return true; end if;
 return public.world_championship_branch_empty(p_bracket,p_round-1,p_match*2)
    and public.world_championship_branch_empty(p_bracket,p_round-1,p_match*2+1);
end $$;
revoke all on function public.world_championship_branch_empty(jsonb,integer,integer) from public;

create or replace function public.world_championship_branch_empty(p_bracket jsonb,p_round integer,p_match integer) returns boolean language plpgsql immutable set search_path=public as $$
declare v_game jsonb;
begin
 if p_round<0 or p_match<0 then return true; end if;
 v_game:=p_bracket->'rounds'->p_round->p_match;
 if v_game is null then return true; end if;
 if v_game->>'a' is not null or v_game->>'b' is not null or v_game->>'winner' is not null then return false; end if;
 if p_round<=1 then return true; end if;
 return public.world_championship_branch_empty(p_bracket,p_round-1,p_match*2)
    and public.world_championship_branch_empty(p_bracket,p_round-1,p_match*2+1);
end $$;
revoke all on function public.world_championship_branch_empty(jsonb,integer,integer) from public;

create or replace function public.report_world_championship_result(p_tournament_id uuid,p_round integer,p_match integer,p_winner uuid,p_score text default '') returns jsonb language plpgsql security definer set search_path=public as $$
declare v_event public.world_championships%rowtype; v_bracket jsonb; v_rounds jsonb; v_game jsonb; v_a text; v_b text; v_r integer; v_m integer; v_winner text; v_side text; v_final_round integer;
begin
 if auth.uid() is null or not exists(select 1 from public.workspace_access wa where lower(wa.email)=lower(auth.jwt()->>'email')) then raise exception 'Approved workspace access is required'; end if;
 select * into v_event from public.world_championships where id=p_tournament_id for update;
 if not found or v_event.created_by<>auth.uid() then raise exception 'Only the organiser can record results'; end if;
 if v_event.status<>'in_progress' or p_round<0 or p_round>3 or p_match<0 then raise exception 'Invalid tournament or match'; end if;
 v_bracket:=v_event.bracket; v_rounds:=v_bracket->'rounds'; v_final_round:=coalesce((v_bracket->>'finalRound')::integer,3);
 if p_round>v_final_round then raise exception 'Invalid tournament round'; end if;
 if p_match>=jsonb_array_length(v_rounds->p_round) then raise exception 'Match not found'; end if;
 v_game:=v_rounds->p_round->p_match; v_a:=v_game->>'a'; v_b:=v_game->>'b';
 if v_a is null or v_b is null then raise exception 'Both players must be assigned before a result can be recorded'; end if;
 if v_game->>'winner' is not null then raise exception 'This match already has a result'; end if;
 if p_winner::text not in (v_a,v_b) then raise exception 'Winner must be one of the two players'; end if;
 v_bracket:=jsonb_set(v_bracket,array['rounds',p_round::text,p_match::text,'winner'],to_jsonb(p_winner::text),true);
 v_bracket:=jsonb_set(v_bracket,array['rounds',p_round::text,p_match::text,'score'],to_jsonb(left(coalesce(p_score,''),24)),true);
 if p_round=v_final_round then update public.world_championships set bracket=v_bracket,status='completed',updated_at=now() where id=p_tournament_id returning * into v_event; return to_jsonb(v_event); end if;
 v_r:=p_round+1; v_m:=p_match/2; v_side:=case when p_match%2=0 then 'a' else 'b' end;
 v_bracket:=jsonb_set(v_bracket,array['rounds',v_r::text,v_m::text,v_side],to_jsonb(p_winner::text),true);
 loop
  v_game:=v_bracket->'rounds'->v_r->v_m;
  if v_game->>'winner' is not null then exit; end if;
  v_a:=v_game->>'a'; v_b:=v_game->>'b';
  if (v_a is null and v_b is null) or (v_a is not null and v_b is not null) then exit; end if;
  if v_a is not null and v_b is null then
   if not public.world_championship_branch_empty(v_bracket,v_r-1,v_m*2+1) then exit; end if;
  elsif v_b is not null and v_a is null then
   if not public.world_championship_branch_empty(v_bracket,v_r-1,v_m*2) then exit; end if;
  end if;
  v_winner:=coalesce(v_a,v_b);
  v_bracket:=jsonb_set(v_bracket,array['rounds',v_r::text,v_m::text,'winner'],to_jsonb(v_winner),true);
  if v_r=v_final_round then update public.world_championships set bracket=v_bracket,status='completed',updated_at=now() where id=p_tournament_id returning * into v_event; return to_jsonb(v_event); end if;
  v_side:=case when v_m%2=0 then 'a' else 'b' end; v_m:=v_m/2; v_r:=v_r+1;
  v_bracket:=jsonb_set(v_bracket,array['rounds',v_r::text,v_m::text,v_side],to_jsonb(v_winner),true);
 end loop;
 update public.world_championships set bracket=v_bracket,updated_at=now() where id=p_tournament_id returning * into v_event; return to_jsonb(v_event);
end $$;

revoke all on function public.create_world_championship(text) from public;
revoke all on function public.join_world_championship(uuid,text) from public;
revoke all on function public.leave_world_championship(uuid) from public;
revoke all on function public.start_world_championship(uuid,jsonb) from public;
revoke all on function public.report_world_championship_result(uuid,integer,integer,uuid,text) from public;
grant execute on function public.create_world_championship(text) to authenticated;
grant execute on function public.join_world_championship(uuid,text) to authenticated;
grant execute on function public.leave_world_championship(uuid) to authenticated;
grant execute on function public.start_world_championship(uuid,jsonb) to authenticated;
grant execute on function public.report_world_championship_result(uuid,integer,integer,uuid,text) to authenticated;
do $$ begin alter publication supabase_realtime add table public.world_championships; exception when duplicate_object then null; when undefined_object then null; end $$;
