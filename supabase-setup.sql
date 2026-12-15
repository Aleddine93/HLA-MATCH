-- Run this once in Supabase Dashboard > SQL Editor.
-- Create your Admin user first in Authentication > Users, then run the
-- final INSERT below with that user's email address.

create table if not exists public.dam_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.dam_admins enable row level security;
revoke all on public.dam_admins from anon, authenticated;
grant select on public.dam_admins to authenticated;
drop policy if exists "Admins can read their own admin record" on public.dam_admins;
create policy "Admins can read their own admin record"
  on public.dam_admins for select to authenticated
  using (user_id = (select auth.uid()));

create table if not exists public.dam_site_content (
  id text primary key check (id = 'main'),
  content jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.dam_site_content enable row level security;
grant select on public.dam_site_content to anon, authenticated;
grant insert, update on public.dam_site_content to authenticated;
drop policy if exists "Public can read DAM site content" on public.dam_site_content;
create policy "Public can read DAM site content"
  on public.dam_site_content for select to anon, authenticated using (true);
drop policy if exists "DAM admins can insert site content" on public.dam_site_content;
create policy "DAM admins can insert site content"
  on public.dam_site_content for insert to authenticated
  with check (id = 'main' and exists (select 1 from public.dam_admins where user_id = (select auth.uid())));
drop policy if exists "DAM admins can update site content" on public.dam_site_content;
create policy "DAM admins can update site content"
  on public.dam_site_content for update to authenticated
  using (exists (select 1 from public.dam_admins where user_id = (select auth.uid())))
  with check (id = 'main' and exists (select 1 from public.dam_admins where user_id = (select auth.uid())));

create table if not exists public.dam_brandbooks (
  brand_id text primary key check (brand_id in ('pharmalys', 'hochdorf')),
  name text not null,
  public_url text not null,
  updated_at timestamptz not null default now()
);
alter table public.dam_brandbooks enable row level security;
grant select on public.dam_brandbooks to anon, authenticated;
grant insert, update on public.dam_brandbooks to authenticated;
drop policy if exists "Public can read brandbook links" on public.dam_brandbooks;
create policy "Public can read brandbook links"
  on public.dam_brandbooks for select to anon, authenticated using (true);
drop policy if exists "DAM admins can insert brandbooks" on public.dam_brandbooks;
create policy "DAM admins can insert brandbooks"
  on public.dam_brandbooks for insert to authenticated
  with check (exists (select 1 from public.dam_admins where user_id = (select auth.uid())));
drop policy if exists "DAM admins can update brandbooks" on public.dam_brandbooks;
create policy "DAM admins can update brandbooks"
  on public.dam_brandbooks for update to authenticated
  using (exists (select 1 from public.dam_admins where user_id = (select auth.uid())))
  with check (exists (select 1 from public.dam_admins where user_id = (select auth.uid())));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'dam_site_content'
    ) then
      alter publication supabase_realtime add table public.dam_site_content;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'dam_brandbooks'
    ) then
      alter publication supabase_realtime add table public.dam_brandbooks;
    end if;
  end if;
end $$;

insert into storage.buckets (id, name, public, file_size_limit)
values ('dam-assets', 'dam-assets', true, 52428800)
on conflict (id) do update set public = true, file_size_limit = 52428800;

drop policy if exists "DAM admins can upload assets" on storage.objects;
create policy "DAM admins can upload assets" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'dam-assets' and exists (select 1 from public.dam_admins where user_id = (select auth.uid()))
  );
drop policy if exists "DAM admins can update assets" on storage.objects;
create policy "DAM admins can update assets" on storage.objects
  for update to authenticated using (
    bucket_id = 'dam-assets' and exists (select 1 from public.dam_admins where user_id = (select auth.uid()))
  ) with check (
    bucket_id = 'dam-assets' and exists (select 1 from public.dam_admins where user_id = (select auth.uid()))
  );
drop policy if exists "DAM admins can delete assets" on storage.objects;
create policy "DAM admins can delete assets" on storage.objects
  for delete to authenticated using (
    bucket_id = 'dam-assets' and exists (select 1 from public.dam_admins where user_id = (select auth.uid()))
  );

-- Create the Auth user for alaeddine.gritli@hochdorf.com before running this script.
do $$
declare
  admin_user_id uuid;
begin
  select id into admin_user_id
  from auth.users
  where lower(email) = lower('alaeddine.gritli@hochdorf.com')
  limit 1;

  if admin_user_id is null then
    raise exception 'Create the Supabase Auth user alaeddine.gritli@hochdorf.com before running this setup.';
  end if;

  insert into public.dam_admins (user_id)
  values (admin_user_id)
  on conflict (user_id) do nothing;
end $$;
