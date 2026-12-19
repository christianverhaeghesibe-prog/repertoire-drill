-- Five-game placement status is tracked per exact time control in online_ratings.games.
-- Fair-play reports are tied to an actual game and reviewed by moderators.
create table if not exists public.online_fair_play_reports (
  id bigint generated always as identity primary key,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reported_player_id uuid not null references auth.users(id) on delete cascade,
  game_id uuid not null references public.challenge_rooms(id) on delete cascade,
  reason text not null check (reason in ('suspected_smurfing','intentional_throwing','cheating','abuse','other')),
  details text,
  status text not null default 'pending' check (status in ('pending','reviewing','actioned','dismissed')),
  created_at timestamptz not null default now(),
  unique(reporter_id,game_id),
  check (reporter_id <> reported_player_id),
  check (details is null or char_length(details) <= 1000)
);
alter table public.online_fair_play_reports enable row level security;
revoke all on public.online_fair_play_reports from anon, authenticated;
grant select on public.online_fair_play_reports to authenticated;
drop policy if exists "Moderators can review fair play reports" on public.online_fair_play_reports;
create policy "Moderators can review fair play reports"
on public.online_fair_play_reports for select to authenticated
using (public.social_is_admin());

create or replace function public.report_online_player(
  p_target_id uuid,
  p_game_id uuid,
  p_reason text,
  p_details text default null
) returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
  v_reporter uuid := auth.uid();
  v_room public.challenge_rooms%rowtype;
  v_count integer;
begin
  if v_reporter is null then raise exception 'Sign in to submit a report.'; end if;
  if p_reason not in ('suspected_smurfing','intentional_throwing','cheating','abuse','other') then
    raise exception 'Choose a valid report reason.';
  end if;
  if p_details is not null and char_length(p_details) > 1000 then
    raise exception 'Report details must be 1000 characters or fewer.';
  end if;
  select * into v_room from public.challenge_rooms where id=p_game_id;
  if not found or v_room.status <> 'finished' then
    raise exception 'Reports can only be submitted for a completed game.';
  end if;
  if v_room.white_player_id = v_reporter and v_room.black_player_id = p_target_id then
    null;
  elsif v_room.black_player_id = v_reporter and v_room.white_player_id = p_target_id then
    null;
  else
    raise exception 'You can only report the opponent from your own game.';
  end if;
  select count(*) into v_count from public.online_fair_play_reports
   where reporter_id=v_reporter and created_at > now()-interval '24 hours';
  if v_count >= 5 then raise exception 'Report limit reached. Try again later.'; end if;
  insert into public.online_fair_play_reports(reporter_id,reported_player_id,game_id,reason,details)
  values(v_reporter,p_target_id,p_game_id,p_reason,nullif(trim(p_details),''));
  return jsonb_build_object('status','submitted');
exception
  when unique_violation then raise exception 'You have already submitted a report for this game.';
end;
$$;
revoke all on function public.report_online_player(uuid,uuid,text,text) from public, anon;
grant execute on function public.report_online_player(uuid,uuid,text,text) to authenticated;
