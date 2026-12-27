-- Allow any registered ZeroHeroChess player to use their private cloud workspace.
-- Social discovery and messaging remain behind the existing workspace approval checks.

create or replace function public.social_account_status()
returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare v_m public.social_moderation%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Sign-in is required';
  end if;
  select * into v_m from public.social_moderation where user_id=auth.uid();
  return jsonb_build_object(
    'is_admin', public.social_is_admin(),
    'banned', coalesce(v_m.banned,false),
    'suspended', coalesce(v_m.suspended_until>now(),false),
    'site_muted', coalesce(v_m.site_muted and (v_m.muted_until is null or v_m.muted_until>now()),false),
    'reason', v_m.reason
  );
end
$$;

revoke all on function public.social_account_status() from public, anon;
grant execute on function public.social_account_status() to authenticated;

-- Let a player create/update their own profile even when social discovery
-- is still invite/approval restricted.
create or replace function public.social_register_profile(p_display_name text,p_handle text)
returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare v_handle text; v_name text;
begin
  if auth.uid() is null then raise exception 'Sign-in is required'; end if;
  if public.social_account_is_blocked(auth.uid()) then raise exception 'Your account is restricted'; end if;
  v_name:=left(trim(coalesce(p_display_name,'')),32);
  v_handle:=left(lower(regexp_replace(coalesce(p_handle,''),'[^a-zA-Z0-9_]','','g')),20);
  if char_length(v_name)<1 then raise exception 'Display name is required'; end if;
  if char_length(v_handle)<3 then raise exception 'Username must be at least 3 characters'; end if;
  if exists(select 1 from public.social_profiles p where lower(p.handle)=lower(v_handle) and p.user_id<>auth.uid()) then
    raise exception 'That username is already taken';
  end if;
  insert into public.social_profiles(user_id,handle,display_name)
  values(auth.uid(),v_handle,v_name)
  on conflict(user_id) do update
  set handle=excluded.handle,display_name=excluded.display_name,updated_at=now();
  return (select to_jsonb(p) from public.social_profiles p where p.user_id=auth.uid());
end
$$;

revoke all on function public.social_register_profile(text,text) from public, anon;
grant execute on function public.social_register_profile(text,text) to authenticated;

drop policy if exists "Players can read their own profile" on public.social_profiles;
create policy "Players can read their own profile"
  on public.social_profiles for select to authenticated
  using (auth.uid()=user_id);
