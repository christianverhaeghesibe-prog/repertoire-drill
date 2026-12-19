-- Community feedback, suggestions and bug reports with a private admin inbox.
create table if not exists public.community_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('bug','suggestion','feedback')),
  title text not null check (char_length(trim(title)) between 3 and 100),
  description text not null check (char_length(trim(description)) between 3 and 4000),
  area text not null default 'General' check (char_length(area) <= 60),
  status text not null default 'new' check (status in ('new','reviewing','planned','in_progress','resolved','declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists community_submissions_created_idx on public.community_submissions(created_at desc);
create index if not exists community_submissions_user_idx on public.community_submissions(user_id,created_at desc);
alter table public.community_submissions enable row level security;
revoke all on public.community_submissions from anon;
grant select,insert,update on public.community_submissions to authenticated;
drop policy if exists "Members can submit community feedback" on public.community_submissions;
create policy "Members can submit community feedback" on public.community_submissions
for insert to authenticated with check (user_id=auth.uid() and status='new');
drop policy if exists "Members and admins can read community submissions" on public.community_submissions;
create policy "Members and admins can read community submissions" on public.community_submissions
for select to authenticated using (user_id=auth.uid() or public.social_is_admin());
drop policy if exists "Admins can update community submissions" on public.community_submissions;
create policy "Admins can update community submissions" on public.community_submissions
for update to authenticated using (public.social_is_admin()) with check (public.social_is_admin());

-- Keep internal admin notes in a separate table so submitters can never read them.
create table if not exists public.community_submission_notes (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.community_submissions(id) on delete cascade,
  admin_id uuid not null references auth.users(id) on delete cascade,
  note text not null check (char_length(trim(note)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists community_submission_notes_submission_idx on public.community_submission_notes(submission_id,created_at desc);
alter table public.community_submission_notes enable row level security;
revoke all on public.community_submission_notes from anon;
grant select,insert on public.community_submission_notes to authenticated;
drop policy if exists "Admins can read community submission notes" on public.community_submission_notes;
create policy "Admins can read community submission notes" on public.community_submission_notes
for select to authenticated using (public.social_is_admin());
drop policy if exists "Admins can add community submission notes" on public.community_submission_notes;
create policy "Admins can add community submission notes" on public.community_submission_notes
for insert to authenticated with check (admin_id=auth.uid() and public.social_is_admin());

-- Enable realtime updates for the admin inbox and each user's own submission list.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname='supabase_realtime' and schemaname='public' and tablename='community_submissions'
  ) then
    alter publication supabase_realtime add table public.community_submissions;
  end if;
end $$;