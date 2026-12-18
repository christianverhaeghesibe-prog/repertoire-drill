-- MiracleWizard Chess: friends, private messaging, challenges and admin moderation.
create extension if not exists pgcrypto;

create table if not exists public.social_admins(
 email text primary key,
 created_at timestamptz not null default now(),
 constraint social_admin_email_format check(position('@' in email)>1)
);
create unique index if not exists social_admins_email_lower_idx on public.social_admins(lower(email));
alter table public.social_admins enable row level security;
revoke all on public.social_admins from anon,authenticated;

create table if not exists public.social_moderation(
 user_id uuid primary key references auth.users(id) on delete cascade,
 site_muted boolean not null default false,
 muted_until timestamptz,
 suspended_until timestamptz,
 banned boolean not null default false,
 reason text,
 updated_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now()
);
alter table public.social_moderation enable row level security;
revoke all on public.social_moderation from anon,authenticated;
grant select on public.social_moderation to authenticated;

create or replace function public.social_is_workspace_member() returns boolean
language sql stable security definer set search_path=public as $$
 select auth.uid() is not null and exists(select 1 from public.workspace_access wa where lower(wa.email)=lower(auth.jwt()->>'email'));
$$;
create or replace function public.social_is_admin() returns boolean
language sql stable security definer set search_path=public as $$
 select auth.uid() is not null and exists(select 1 from public.social_admins a where lower(a.email)=lower(auth.jwt()->>'email'));
$$;
create or replace function public.social_account_is_blocked(p_user uuid) returns boolean
language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.social_moderation m where m.user_id=p_user and (m.banned or (m.suspended_until is not null and m.suspended_until>now())));
$$;

drop policy if exists "Users and admins can read moderation status" on public.social_moderation;
create policy "Users and admins can read moderation status" on public.social_moderation for select to authenticated
using(public.social_is_admin() or (public.social_is_workspace_member() and auth.uid()=user_id));

create table if not exists public.social_profiles(
 user_id uuid primary key references auth.users(id) on delete cascade,
 handle text not null,
 display_name text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint social_handle_format check(handle ~ '^[a-z0-9_]{3,20}$'),
 constraint social_display_name_length check(char_length(display_name) between 1 and 32)
);
create unique index if not exists social_profiles_handle_lower_idx on public.social_profiles(lower(handle));
alter table public.social_profiles enable row level security;
drop policy if exists "Approved members can discover social profiles" on public.social_profiles;
create policy "Approved members can discover social profiles" on public.social_profiles for select to authenticated using(public.social_is_workspace_member() and (public.social_is_admin() or not public.social_account_is_blocked(user_id)));
revoke all on public.social_profiles from anon,authenticated;
grant select on public.social_profiles to authenticated;

create table if not exists public.social_friend_requests(
 id uuid primary key default gen_random_uuid(),
 requester_id uuid not null references auth.users(id) on delete cascade,
 recipient_id uuid not null references auth.users(id) on delete cascade,
 status text not null default 'pending' check(status in ('pending','accepted','declined','cancelled')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(requester_id<>recipient_id)
);
create unique index if not exists social_pending_request_unique on public.social_friend_requests(least(requester_id,recipient_id),greatest(requester_id,recipient_id)) where status='pending';
alter table public.social_friend_requests enable row level security;
drop policy if exists "Participants can read friend requests" on public.social_friend_requests;
create policy "Participants can read friend requests" on public.social_friend_requests for select to authenticated using(public.social_is_workspace_member() and (auth.uid()=requester_id or auth.uid()=recipient_id));
revoke all on public.social_friend_requests from anon,authenticated;
grant select on public.social_friend_requests to authenticated;

create table if not exists public.social_friendships(
 user_low uuid not null references auth.users(id) on delete cascade,
 user_high uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(user_low,user_high),
 check(user_low<user_high)
);
alter table public.social_friendships enable row level security;
drop policy if exists "Friends can read their friendship" on public.social_friendships;
create policy "Friends can read their friendship" on public.social_friendships for select to authenticated using(public.social_is_workspace_member() and auth.uid() in (user_low,user_high));
revoke all on public.social_friendships from anon,authenticated;
grant select on public.social_friendships to authenticated;

create table if not exists public.social_user_controls(
 user_id uuid not null references auth.users(id) on delete cascade,
 target_user_id uuid not null references auth.users(id) on delete cascade,
 blocked boolean not null default false,
 muted boolean not null default false,
 updated_at timestamptz not null default now(),
 primary key(user_id,target_user_id),
 check(user_id<>target_user_id)
);
alter table public.social_user_controls enable row level security;
drop policy if exists "Users can read their own social controls" on public.social_user_controls;
create policy "Users can read their own social controls" on public.social_user_controls for select to authenticated using(public.social_is_workspace_member() and auth.uid()=user_id);
revoke all on public.social_user_controls from anon,authenticated;
grant select on public.social_user_controls to authenticated;

create table if not exists public.social_messages(
 id uuid primary key default gen_random_uuid(),
 sender_id uuid not null references auth.users(id) on delete cascade,
 recipient_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(char_length(body) between 1 and 1000),
 created_at timestamptz not null default now(),
 check(sender_id<>recipient_id)
);
create index if not exists social_messages_pair_created_idx on public.social_messages(sender_id,recipient_id,created_at desc);
alter table public.social_messages enable row level security;
drop policy if exists "Friends can read private messages" on public.social_messages;
create policy "Friends can read private messages" on public.social_messages for select to authenticated using(
 public.social_is_workspace_member() and auth.uid() in(sender_id,recipient_id)
 and exists(select 1 from public.social_friendships f where f.user_low=least(sender_id,recipient_id) and f.user_high=greatest(sender_id,recipient_id))
 and not exists(select 1 from public.social_user_controls c where c.user_id=auth.uid() and c.target_user_id=case when auth.uid()=sender_id then recipient_id else sender_id end and c.blocked)
);
revoke all on public.social_messages from anon,authenticated;
grant select on public.social_messages to authenticated;

create table if not exists public.social_challenge_invites(
 id uuid primary key default gen_random_uuid(),
 sender_id uuid not null references auth.users(id) on delete cascade,
 recipient_id uuid not null references auth.users(id) on delete cascade,
 room_id uuid not null references public.challenge_rooms(id) on delete cascade,
 mode text not null check(mode in ('bullet','blitz','rapid')),
 status text not null default 'pending' check(status in ('pending','accepted','declined','cancelled')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(sender_id<>recipient_id)
);
create unique index if not exists social_pending_challenge_unique on public.social_challenge_invites(sender_id,recipient_id) where status='pending';
alter table public.social_challenge_invites enable row level security;
drop policy if exists "Challenge participants can read invites" on public.social_challenge_invites;
create policy "Challenge participants can read invites" on public.social_challenge_invites for select to authenticated using(public.social_is_workspace_member() and auth.uid() in(sender_id,recipient_id));
revoke all on public.social_challenge_invites from anon,authenticated;
grant select on public.social_challenge_invites to authenticated;

create table if not exists public.social_reports(
 id uuid primary key default gen_random_uuid(),
 reporter_id uuid not null references auth.users(id) on delete cascade,
 target_user_id uuid not null references auth.users(id) on delete cascade,
 reason text not null check(char_length(reason) between 3 and 1000),
 status text not null default 'open' check(status in ('open','reviewed','dismissed')),
 created_at timestamptz not null default now(),
 reviewed_by uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz,
 check(reporter_id<>target_user_id)
);
alter table public.social_reports enable row level security;
drop policy if exists "Only admins can read social reports" on public.social_reports;
create policy "Only admins can read social reports" on public.social_reports for select to authenticated using(public.social_is_admin());
revoke all on public.social_reports from anon,authenticated;
grant select on public.social_reports to authenticated;

create or replace function public.social_account_status() returns jsonb language plpgsql security definer set search_path=public as $$
declare v_m public.social_moderation%rowtype;
begin
 if auth.uid() is null or not public.social_is_workspace_member() then raise exception 'Approved workspace access is required'; end if;
 select * into v_m from public.social_moderation where user_id=auth.uid();
 return jsonb_build_object('is_admin',public.social_is_admin(),'banned',coalesce(v_m.banned,false),
 'suspended',coalesce(v_m.suspended_until>now(),false),'site_muted',coalesce(v_m.site_muted and (v_m.muted_until is null or v_m.muted_until>now()),false),
 'reason',v_m.reason);
end $$;

create or replace function public.social_register_profile(p_display_name text,p_handle text) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_handle text; v_name text; v_existing public.social_profiles%rowtype;
begin
 if auth.uid() is null or not public.social_is_workspace_member() then raise exception 'Approved workspace access is required'; end if;
 if public.social_account_is_blocked(auth.uid()) then raise exception 'Your account is restricted'; end if;
 v_name:=left(trim(coalesce(p_display_name,'')),32);
 v_handle:=left(lower(regexp_replace(coalesce(p_handle,''),'[^a-zA-Z0-9_]','','g')),20);
 if char_length(v_name)<1 then raise exception 'Display name is required'; end if;
 if char_length(v_handle)<3 then raise exception 'Username must be at least 3 characters'; end if;
 select * into v_existing from public.social_profiles where user_id=auth.uid();
 if exists(select 1 from public.social_profiles p where lower(p.handle)=lower(v_handle) and p.user_id<>auth.uid()) then raise exception 'That username is already taken'; end if;
 insert into public.social_profiles(user_id,handle,display_name) values(auth.uid(),v_handle,v_name)
 on conflict(user_id) do update set handle=excluded.handle,display_name=excluded.display_name,updated_at=now();
 return (select to_jsonb(p) from public.social_profiles p where p.user_id=auth.uid());
end $$;

create or replace function public.social_send_friend_request(p_target_user_id uuid) returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
 if auth.uid() is null or not public.social_is_workspace_member() then raise exception 'Approved workspace access is required'; end if;
 if public.social_account_is_blocked(auth.uid()) or public.social_account_is_blocked(p_target_user_id) then raise exception 'This account cannot receive social requests'; end if;
 if exists(select 1 from public.social_moderation where user_id=auth.uid() and site_muted and (muted_until is null or muted_until>now())) then raise exception 'Your social access is muted by the site administrator'; end if;
 if auth.uid()=p_target_user_id then raise exception 'You cannot add yourself'; end if;
 if not exists(select 1 from public.social_profiles where user_id=p_target_user_id) then raise exception 'Player not found'; end if;
 if exists(select 1 from public.social_user_controls c where c.blocked and ((c.user_id=auth.uid() and c.target_user_id=p_target_user_id) or (c.user_id=p_target_user_id and c.target_user_id=auth.uid()))) then raise exception 'This player is blocked'; end if;
 if exists(select 1 from public.social_friendships where user_low=least(auth.uid(),p_target_user_id) and user_high=greatest(auth.uid(),p_target_user_id)) then raise exception 'You are already friends'; end if;
 if exists(select 1 from public.social_friend_requests where status='pending' and ((requester_id=auth.uid() and recipient_id=p_target_user_id) or (requester_id=p_target_user_id and recipient_id=auth.uid()))) then raise exception 'A request is already pending'; end if;
 insert into public.social_friend_requests(requester_id,recipient_id) values(auth.uid(),p_target_user_id) returning id into v_id; return v_id;
end $$;

create or replace function public.social_respond_friend_request(p_request_id uuid,p_decision text) returns void language plpgsql security definer set search_path=public as $$
declare v_r public.social_friend_requests%rowtype;
begin
 if auth.uid() is null or not public.social_is_workspace_member() then raise exception 'Approved workspace access is required'; end if;
 if p_decision not in ('accepted','declined') then raise exception 'Invalid decision'; end if;
 select * into v_r from public.social_friend_requests where id=p_request_id for update;
 if not found or v_r.recipient_id<>auth.uid() or v_r.status<>'pending' then raise exception 'Request is no longer available'; end if;
 if public.social_account_is_blocked(v_r.requester_id) then raise exception 'This account is restricted'; end if;
 update public.social_friend_requests set status=p_decision,updated_at=now() where id=p_request_id;
 if p_decision='accepted' then insert into public.social_friendships(user_low,user_high) values(least(v_r.requester_id,v_r.recipient_id),greatest(v_r.requester_id,v_r.recipient_id)) on conflict do nothing; end if;
end $$;

create or replace function public.social_remove_friend(p_friend_user_id uuid) returns void language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null or not public.social_is_workspace_member() then raise exception 'Approved workspace access is required'; end if;
 delete from public.social_friendships where user_low=least(auth.uid(),p_friend_user_id) and user_high=greatest(auth.uid(),p_friend_user_id);
end $$;

create or replace function public.social_send_message(p_recipient_id uuid,p_body text) returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid; v_body text;
begin
 if auth.uid() is null or not public.social_is_workspace_member() then raise exception 'Approved workspace access is required'; end if;
 if public.social_account_is_blocked(auth.uid()) or public.social_account_is_blocked(p_recipient_id) then raise exception 'This account cannot send or receive messages'; end if;
 if exists(select 1 from public.social_moderation where user_id=auth.uid() and site_muted and (muted_until is null or muted_until>now())) then raise exception 'Your messaging access is muted by the site administrator'; end if;
 if exists(select 1 from public.social_user_controls where blocked and ((user_id=auth.uid() and target_user_id=p_recipient_id) or (user_id=p_recipient_id and target_user_id=auth.uid()))) then raise exception 'Messaging is unavailable'; end if;
 if not exists(select 1 from public.social_friendships where user_low=least(auth.uid(),p_recipient_id) and user_high=greatest(auth.uid(),p_recipient_id)) then raise exception 'You can only message friends'; end if;
 v_body:=trim(coalesce(p_body,'')); if char_length(v_body)<1 or char_length(v_body)>1000 then raise exception 'Messages must be between 1 and 1000 characters'; end if;
 if (select count(*) from public.social_messages where sender_id=auth.uid() and created_at>now()-interval '1 minute')>=15 then raise exception 'Please slow down before sending another message'; end if;
 insert into public.social_messages(sender_id,recipient_id,body) values(auth.uid(),p_recipient_id,v_body) returning id into v_id; return v_id;
end $$;

create or replace function public.social_send_challenge(p_recipient_id uuid,p_mode text) returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid; v_code text; v_ms integer; v_room uuid;
begin
 if auth.uid() is null or not public.social_is_workspace_member() then raise exception 'Approved workspace access is required'; end if;
 if p_mode not in ('bullet','blitz','rapid') then raise exception 'Invalid time control'; end if;
 if public.social_account_is_blocked(auth.uid()) or public.social_account_is_blocked(p_recipient_id) then raise exception 'This account cannot receive challenges'; end if;
 if exists(select 1 from public.social_moderation where user_id=auth.uid() and site_muted and (muted_until is null or muted_until>now())) then raise exception 'Your social access is muted by the site administrator'; end if;
 if exists(select 1 from public.social_user_controls where blocked and ((user_id=auth.uid() and target_user_id=p_recipient_id) or (user_id=p_recipient_id and target_user_id=auth.uid()))) then raise exception 'This player is blocked'; end if;
 if not exists(select 1 from public.social_friendships where user_low=least(auth.uid(),p_recipient_id) and user_high=greatest(auth.uid(),p_recipient_id)) then raise exception 'You can only challenge friends'; end if;
 if exists(select 1 from public.social_challenge_invites where status='pending' and ((sender_id=auth.uid() and recipient_id=p_recipient_id) or (sender_id=p_recipient_id and recipient_id=auth.uid()))) then raise exception 'A challenge is already pending'; end if;
 v_ms:=case p_mode when 'bullet' then 60000 when 'blitz' then 300000 else 600000 end;
 loop v_code:=upper(substr(encode(gen_random_bytes(6),'hex'),1,8)); exit when not exists(select 1 from public.challenge_rooms where code=v_code); end loop;
 insert into public.challenge_rooms(code,creator_id,white_player_id,mode,status,white_time_ms,black_time_ms) values(v_code,auth.uid(),auth.uid(),p_mode,'waiting',v_ms,v_ms) returning id into v_room;
 insert into public.social_challenge_invites(sender_id,recipient_id,room_id,mode) values(auth.uid(),p_recipient_id,v_room,p_mode) returning id into v_id; return v_id;
end $$;

create or replace function public.social_respond_challenge(p_invite_id uuid,p_decision text) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_i public.social_challenge_invites%rowtype; v_r public.challenge_rooms%rowtype;
begin
 if auth.uid() is null or not public.social_is_workspace_member() then raise exception 'Approved workspace access is required'; end if;
 if p_decision not in ('accepted','declined') then raise exception 'Invalid decision'; end if;
 select * into v_i from public.social_challenge_invites where id=p_invite_id for update;
 if not found or v_i.recipient_id<>auth.uid() or v_i.status<>'pending' then raise exception 'Challenge is no longer available'; end if;
 if p_decision='declined' then update public.social_challenge_invites set status='declined',updated_at=now() where id=p_invite_id; return jsonb_build_object('status','declined'); end if;
 if public.social_account_is_blocked(v_i.sender_id) or public.social_account_is_blocked(auth.uid()) then raise exception 'This account cannot join the challenge'; end if;
 select * into v_r from public.challenge_rooms where id=v_i.room_id for update;
 if not found or v_r.status<>'waiting' or v_r.black_player_id is not null then raise exception 'Challenge room is no longer available'; end if;
 update public.challenge_rooms set black_player_id=auth.uid(),status='playing',turn_started_at=now(),updated_at=now() where id=v_i.room_id returning * into v_r;
 update public.social_challenge_invites set status='accepted',updated_at=now() where id=p_invite_id;
 return jsonb_build_object('status','accepted','room_id',v_r.id,'room_code',v_r.code,'mode',v_r.mode);
end $$;

create or replace function public.social_set_user_control(p_target_user_id uuid,p_control text,p_enabled boolean) returns void language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null or not public.social_is_workspace_member() then raise exception 'Approved workspace access is required'; end if;
 if p_target_user_id=auth.uid() then raise exception 'You cannot apply controls to yourself'; end if;
 if p_control not in ('blocked','muted') then raise exception 'Invalid control'; end if;
 insert into public.social_user_controls(user_id,target_user_id,blocked,muted)
 values(auth.uid(),p_target_user_id,case when p_control='blocked' then p_enabled else false end,case when p_control='muted' then p_enabled else false end)
 on conflict(user_id,target_user_id) do update set blocked=case when p_control='blocked' then p_enabled else social_user_controls.blocked end,muted=case when p_control='muted' then p_enabled else social_user_controls.muted end,updated_at=now();
 if p_control='blocked' and p_enabled then
  delete from public.social_friendships where user_low=least(auth.uid(),p_target_user_id) and user_high=greatest(auth.uid(),p_target_user_id);
  update public.social_friend_requests set status='cancelled',updated_at=now() where status='pending' and ((requester_id=auth.uid() and recipient_id=p_target_user_id) or (requester_id=p_target_user_id and recipient_id=auth.uid()));
 end if;
end $$;

create or replace function public.social_submit_report(p_target_user_id uuid,p_reason text) returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid; v_reason text;
begin
 if auth.uid() is null or not public.social_is_workspace_member() then raise exception 'Approved workspace access is required'; end if;
 if p_target_user_id=auth.uid() then raise exception 'You cannot report yourself'; end if;
 v_reason:=trim(coalesce(p_reason,'')); if char_length(v_reason)<3 or char_length(v_reason)>1000 then raise exception 'Please provide a short description'; end if;
 insert into public.social_reports(reporter_id,target_user_id,reason) values(auth.uid(),p_target_user_id,v_reason) returning id into v_id; return v_id;
end $$;

create or replace function public.social_admin_list_users() returns jsonb language plpgsql security definer set search_path=public as $$
declare v_result jsonb;
begin
 if not public.social_is_admin() then raise exception 'Administrator access required'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('user_id',u.id,'handle',coalesce(p.handle,'unregistered'),'display_name',coalesce(p.display_name,'New player'),'site_muted',coalesce(m.site_muted and (m.muted_until is null or m.muted_until>now()),false),'suspended',coalesce(m.suspended_until>now(),false),'banned',coalesce(m.banned,false),'reason',m.reason) order by coalesce(p.handle,'unregistered')),'[]'::jsonb) into v_result
 from public.workspace_access wa join auth.users u on lower(u.email)=lower(wa.email)
 left join public.social_profiles p on p.user_id=u.id left join public.social_moderation m on m.user_id=u.id;
 return v_result;
end $$;

create or replace function public.social_admin_moderate_user(p_target_user_id uuid,p_action text,p_reason text default '',p_duration_hours integer default null) returns void language plpgsql security definer set search_path=public as $$
declare v_until timestamptz;
begin
 if not public.social_is_admin() then raise exception 'Administrator access required'; end if;
 if p_target_user_id=auth.uid() then raise exception 'You cannot moderate your own account'; end if;
 if exists(select 1 from auth.users u join public.social_admins a on lower(a.email)=lower(u.email) where u.id=p_target_user_id) then raise exception 'Administrator accounts cannot be moderated from this panel'; end if;
 if p_action not in ('site_mute','unmute','suspend','unsuspend','ban','unban') then raise exception 'Invalid moderation action'; end if;
 if p_duration_hours is not null and (p_duration_hours<1 or p_duration_hours>8760) then raise exception 'Duration must be between 1 hour and 1 year'; end if;
 v_until:=case when p_duration_hours is null then null else now()+make_interval(hours=>p_duration_hours) end;
 insert into public.social_moderation(user_id,updated_by,reason) values(p_target_user_id,auth.uid(),left(coalesce(p_reason,''),1000)) on conflict(user_id) do update set updated_by=auth.uid(),reason=left(coalesce(p_reason,''),1000),updated_at=now();
 if p_action='site_mute' then update public.social_moderation set site_muted=true,muted_until=v_until where user_id=p_target_user_id;
 elsif p_action='unmute' then update public.social_moderation set site_muted=false,muted_until=null where user_id=p_target_user_id;
 elsif p_action='suspend' then update public.social_moderation set suspended_until=coalesce(v_until,now()+interval '24 hours') where user_id=p_target_user_id;
 elsif p_action='unsuspend' then update public.social_moderation set suspended_until=null where user_id=p_target_user_id;
 elsif p_action='ban' then update public.social_moderation set banned=true where user_id=p_target_user_id;
 elsif p_action='unban' then update public.social_moderation set banned=false,suspended_until=null where user_id=p_target_user_id;
 end if;
end $$;

create or replace function public.social_admin_update_report(p_report_id uuid,p_status text) returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.social_is_admin() then raise exception 'Administrator access required'; end if;
 if p_status not in ('reviewed','dismissed') then raise exception 'Invalid report status'; end if;
 update public.social_reports set status=p_status,reviewed_by=auth.uid(),reviewed_at=now() where id=p_report_id;
 if not found then raise exception 'Report not found'; end if;
end $$;

revoke all on function public.social_is_workspace_member() from public;
revoke all on function public.social_is_admin() from public;
revoke all on function public.social_account_is_blocked(uuid) from public;
revoke all on function public.social_account_status() from public;
revoke all on function public.social_register_profile(text,text) from public;
revoke all on function public.social_send_friend_request(uuid) from public;
revoke all on function public.social_respond_friend_request(uuid,text) from public;
revoke all on function public.social_remove_friend(uuid) from public;
revoke all on function public.social_send_message(uuid,text) from public;
revoke all on function public.social_send_challenge(uuid,text) from public;
revoke all on function public.social_respond_challenge(uuid,text) from public;
revoke all on function public.social_set_user_control(uuid,text,boolean) from public;
revoke all on function public.social_submit_report(uuid,text) from public;
revoke all on function public.social_admin_list_users() from public;
revoke all on function public.social_admin_moderate_user(uuid,text,text,integer) from public;
revoke all on function public.social_admin_update_report(uuid,text) from public;
grant execute on function public.social_is_workspace_member() to authenticated;
grant execute on function public.social_is_admin() to authenticated;
grant execute on function public.social_account_is_blocked(uuid) to authenticated;
grant execute on function public.social_account_status() to authenticated;
grant execute on function public.social_register_profile(text,text) to authenticated;
grant execute on function public.social_send_friend_request(uuid) to authenticated;
grant execute on function public.social_respond_friend_request(uuid,text) to authenticated;
grant execute on function public.social_remove_friend(uuid) to authenticated;
grant execute on function public.social_send_message(uuid,text) to authenticated;
grant execute on function public.social_send_challenge(uuid,text) to authenticated;
grant execute on function public.social_respond_challenge(uuid,text) to authenticated;
grant execute on function public.social_set_user_control(uuid,text,boolean) to authenticated;
grant execute on function public.social_submit_report(uuid,text) to authenticated;
grant execute on function public.social_admin_list_users() to authenticated;
grant execute on function public.social_admin_moderate_user(uuid,text,text,integer) to authenticated;
grant execute on function public.social_admin_update_report(uuid,text) to authenticated;

-- One-time owner setup after this migration:
-- insert into public.social_admins(email) values ('YOUR_MIRACLEWIZARD_LOGIN_EMAIL');
-- Use the exact email address you sign in with. Never add ordinary members here.
do $$ begin
 alter publication supabase_realtime add table public.social_friend_requests;
 alter publication supabase_realtime add table public.social_friendships;
 alter publication supabase_realtime add table public.social_messages;
 alter publication supabase_realtime add table public.social_challenge_invites;
 alter publication supabase_realtime add table public.social_user_controls;
 alter publication supabase_realtime add table public.social_moderation;
exception when duplicate_object then null; when undefined_object then null; end $$;
