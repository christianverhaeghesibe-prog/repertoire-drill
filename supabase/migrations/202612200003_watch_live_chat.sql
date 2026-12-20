create table if not exists public.watch_chat_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null default 'Player',
  message text not null check (char_length(message) between 1 and 400),
  created_at timestamptz not null default now()
);

create index if not exists watch_chat_messages_created_at_idx
  on public.watch_chat_messages (created_at desc);

create or replace function public.set_watch_chat_display_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  profile_name text;
  account_email text;
begin
  select
    nullif(trim(coalesce(u.raw_user_meta_data->>'username', u.raw_user_meta_data->>'display_name', '')), ''),
    u.email
  into profile_name, account_email
  from auth.users u
  where u.id = new.user_id;

  new.display_name := left(coalesce(profile_name, nullif(split_part(coalesce(account_email, ''), '@', 1), ''), 'Player'), 32);
  return new;
end;
$$;

drop trigger if exists set_watch_chat_display_name on public.watch_chat_messages;
create trigger set_watch_chat_display_name
before insert on public.watch_chat_messages
for each row execute function public.set_watch_chat_display_name();

alter table public.watch_chat_messages enable row level security;

drop policy if exists "Signed-in users can read watch chat" on public.watch_chat_messages;
create policy "Signed-in users can read watch chat"
  on public.watch_chat_messages for select
  to authenticated using (true);

drop policy if exists "Users can post as themselves in watch chat" on public.watch_chat_messages;
create policy "Users can post as themselves in watch chat"
  on public.watch_chat_messages for insert
  to authenticated with check (auth.uid() = user_id and char_length(trim(message)) between 1 and 400);

grant select, insert on public.watch_chat_messages to authenticated;
grant usage, select on sequence public.watch_chat_messages_id_seq to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.watch_chat_messages;
exception
  when duplicate_object then null;
  when undefined_object then null;
end;
$$;
