-- Live social presence is handled by Supabase Realtime Presence.
-- Persist message read state so unread counts survive navigation and refreshes.
alter table public.social_messages add column if not exists read_at timestamptz;
create index if not exists social_messages_unread_idx on public.social_messages(recipient_id,sender_id,read_at) where read_at is null;

create or replace function public.social_mark_messages_read(p_sender_id uuid) returns integer
language plpgsql security definer set search_path=public as $$
declare v_count integer;
begin
 if auth.uid() is null or not public.social_is_workspace_member() then raise exception 'Approved workspace access is required'; end if;
 if not exists(select 1 from public.social_friendships where user_low=least(auth.uid(),p_sender_id) and user_high=greatest(auth.uid(),p_sender_id)) then raise exception 'You can only read messages from friends'; end if;
 update public.social_messages set read_at=now()
 where sender_id=p_sender_id and recipient_id=auth.uid() and read_at is null;
 get diagnostics v_count=row_count;
 return v_count;
end $$;
revoke all on function public.social_mark_messages_read(uuid) from public;
grant execute on function public.social_mark_messages_read(uuid) to authenticated;

-- Friends of either player may read live and just-finished games, but the existing
-- move RPCs still restrict move submission to the two actual players.
drop policy if exists "Friends can spectate live games" on public.challenge_rooms;
create policy "Friends can spectate live games" on public.challenge_rooms
for select to authenticated
using (
 status in ('playing','finished')
 and public.social_is_workspace_member()
 and exists (
  select 1 from public.social_friendships f
  where (f.user_low=auth.uid() and f.user_high in (white_player_id,black_player_id))
     or (f.user_high=auth.uid() and f.user_low in (white_player_id,black_player_id))
 )
);
