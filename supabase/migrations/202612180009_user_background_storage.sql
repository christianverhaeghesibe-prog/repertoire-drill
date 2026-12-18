-- Store each user's custom page background privately in Supabase Storage.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('user-backgrounds', 'user-backgrounds', false, 10485760, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 10485760, allowed_mime_types = array['image/jpeg'];

drop policy if exists "Users can upload their own page background" on storage.objects;
drop policy if exists "Users can read their own page background" on storage.objects;
drop policy if exists "Users can replace their own page background" on storage.objects;
drop policy if exists "Users can delete their own page background" on storage.objects;

create policy "Users can upload their own page background"
on storage.objects for insert to authenticated
with check (bucket_id = 'user-backgrounds' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "Users can read their own page background"
on storage.objects for select to authenticated
using (bucket_id = 'user-backgrounds' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "Users can replace their own page background"
on storage.objects for update to authenticated
using (bucket_id = 'user-backgrounds' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'user-backgrounds' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "Users can delete their own page background"
on storage.objects for delete to authenticated
using (bucket_id = 'user-backgrounds' and (storage.foldername(name))[1] = (select auth.uid())::text);
