-- Allow public guest chat while retaining authenticated chat identities.
alter table public.watch_chat_messages
  alter column user_id drop not null,
  add column if not exists guest_id uuid;

create index if not exists watch_chat_messages_guest_created_idx
  on public.watch_chat_messages (guest_id, created_at desc);

create or replace function public.set_watch_chat_display_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  profile_name text;
  account_email text;
  latest_message timestamptz;
begin
  if new.user_id is not null then
    select
      nullif(trim(coalesce(u.raw_user_meta_data->>'username', u.raw_user_meta_data->>'display_name', '')), ''),
      u.email
    into profile_name, account_email
    from auth.users u
    where u.id = new.user_id;

    if not found then
      raise exception 'Invalid chat account';
    end if;
    new.display_name := left(coalesce(profile_name, nullif(split_part(coalesce(account_email, ''), '@', 1), ''), 'Player'), 32);
    new.guest_id := null;
  else
    if new.guest_id is null then
      raise exception 'Guest chat identity is required';
    end if;
    new.display_name := left(trim(coalesce(new.display_name, '')), 24);
    if char_length(new.display_name) < 1 then
      raise exception 'Choose a display name';
    end if;

    -- Enforce a server-side cooldown for each browser guest identity.
    perform pg_advisory_xact_lock(hashtext(new.guest_id::text));
    select max(m.created_at) into latest_message
    from public.watch_chat_messages m
    where m.guest_id = new.guest_id;
    if latest_message is not null and latest_message > now() - interval '2 seconds' then
      raise exception 'Please wait before sending another message';
    end if;
  end if;

  new.message := trim(new.message);
  if char_length(new.message) < 1 or char_length(new.message) > 400 then
    raise exception 'Message must be between 1 and 400 characters';
  end if;
  return new;
end;
$$;

drop policy if exists "Signed-in users can read watch chat" on public.watch_chat_messages;
drop policy if exists "Users can post as themselves in watch chat" on public.watch_chat_messages;
drop policy if exists "Everyone can read watch chat" on public.watch_chat_messages;
drop policy if exists "Guests and members can post in watch chat" on public.watch_chat_messages;

create policy "Everyone can read watch chat"
  on public.watch_chat_messages for select
  to anon, authenticated using (true);

create policy "Guests and members can post in watch chat"
  on public.watch_chat_messages for insert
  to anon, authenticated
  with check (
    (auth.uid() is null and user_id is null and guest_id is not null)
    or
    (auth.uid() is not null and user_id = auth.uid() and guest_id is null)
  );

grant select, insert on public.watch_chat_messages to anon, authenticated;
grant usage, select on sequence public.watch_chat_messages_id_seq to anon, authenticated;

do $$
begin
  alter publication supabase_realtime add table public.watch_chat_messages;
exception
  when duplicate_object then null;
  when undefined_object then null;
end;
$$;
