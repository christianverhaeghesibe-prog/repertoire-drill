-- Allow the configured ZeroHeroChess site administrator to create a World Championship.
-- Existing workspace members retain their previous permission.
create or replace function public.create_world_championship(p_title text default 'World Championship')
returns uuid
language plpgsql
security definer
set search_path=public
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Please sign in before creating a tournament';
  end if;

  if not public.social_is_workspace_member() and not public.social_is_admin() then
    raise exception 'Administrator or approved workspace access is required';
  end if;

  if exists(select 1 from public.world_championships where status in ('registration','in_progress')) then
    raise exception 'A World Championship is already active. Finish it before creating another.';
  end if;

  insert into public.world_championships(title,created_by)
  values(coalesce(nullif(trim(p_title),''),'World Championship'),auth.uid())
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.create_world_championship(text) from public;
grant execute on function public.create_world_championship(text) to authenticated;
