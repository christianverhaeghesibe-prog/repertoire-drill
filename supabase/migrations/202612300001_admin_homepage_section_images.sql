-- Shared homepage card images managed by authenticated administrators.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('homepage-section-images', 'homepage-section-images', true, 10485760, array['image/jpeg'])
on conflict (id) do update
set public = true, file_size_limit = 10485760, allowed_mime_types = array['image/jpeg'];

create table if not exists public.homepage_section_images (
  section_id text primary key,
  public_url text not null,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint homepage_section_images_section_id_length check (char_length(section_id) between 1 and 80),
  constraint homepage_section_images_public_url_https check (public_url like 'https://%')
);

alter table public.homepage_section_images enable row level security;

drop policy if exists "Anyone can read homepage section images" on public.homepage_section_images;
create policy "Anyone can read homepage section images"
on public.homepage_section_images for select to anon, authenticated
using (true);

drop policy if exists "Admins can insert homepage section images" on public.homepage_section_images;
create policy "Admins can insert homepage section images"
on public.homepage_section_images for insert to authenticated
with check (public.social_is_admin() and updated_by = (select auth.uid()));

drop policy if exists "Admins can update homepage section images" on public.homepage_section_images;
create policy "Admins can update homepage section images"
on public.homepage_section_images for update to authenticated
using (public.social_is_admin())
with check (public.social_is_admin() and updated_by = (select auth.uid()));

drop policy if exists "Admins can delete homepage section images" on public.homepage_section_images;
create policy "Admins can delete homepage section images"
on public.homepage_section_images for delete to authenticated
using (public.social_is_admin());

drop policy if exists "Anyone can view homepage section image files" on storage.objects;
create policy "Anyone can view homepage section image files"
on storage.objects for select to anon, authenticated
using (bucket_id = 'homepage-section-images');

drop policy if exists "Admins can upload homepage section image files" on storage.objects;
create policy "Admins can upload homepage section image files"
on storage.objects for insert to authenticated
with check (bucket_id = 'homepage-section-images' and public.social_is_admin());

drop policy if exists "Admins can replace homepage section image files" on storage.objects;
create policy "Admins can replace homepage section image files"
on storage.objects for update to authenticated
using (bucket_id = 'homepage-section-images' and public.social_is_admin())
with check (bucket_id = 'homepage-section-images' and public.social_is_admin());

drop policy if exists "Admins can delete homepage section image files" on storage.objects;
create policy "Admins can delete homepage section image files"
on storage.objects for delete to authenticated
using (bucket_id = 'homepage-section-images' and public.social_is_admin());

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'homepage_section_images'
  ) then
    alter publication supabase_realtime add table public.homepage_section_images;
  end if;
end $$;

grant select on public.homepage_section_images to anon, authenticated;
grant insert, update, delete on public.homepage_section_images to authenticated;
