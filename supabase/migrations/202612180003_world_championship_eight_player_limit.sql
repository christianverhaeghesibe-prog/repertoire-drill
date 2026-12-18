-- Enforce the eight-player World Championship limit for existing installations.
create or replace function public.join_world_championship(p_tournament_id uuid,p_display_name text) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_event public.world_championships%rowtype; v_name text;
begin
 if auth.uid() is null or not exists(select 1 from public.workspace_access wa where lower(wa.email)=lower(auth.jwt()->>'email')) then raise exception 'Approved workspace access is required'; end if;
 select * into v_event from public.world_championships where id=p_tournament_id for update;
 if not found or v_event.status<>'registration' then raise exception 'Registration is closed'; end if;
 if exists(select 1 from jsonb_array_elements(v_event.entrants) e where e->>'user_id'=auth.uid()::text) then return to_jsonb(v_event); end if;
 if jsonb_array_length(v_event.entrants)>=8 then raise exception 'This championship is full (8 players maximum)'; end if;
 v_name:=left(coalesce(nullif(trim(p_display_name),''),'MiracleWizard player'),28);
 update public.world_championships set entrants=entrants||jsonb_build_array(jsonb_build_object('user_id',auth.uid(),'display_name',v_name,'joined_at',now())),updated_at=now() where id=p_tournament_id returning * into v_event; return to_jsonb(v_event);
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
