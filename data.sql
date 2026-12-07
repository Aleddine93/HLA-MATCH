-- =====================================================================================
-- Football Organisation — COMPLETE DATABASE (Supabase / PostgreSQL)
-- One file replaces the 9 old supabase_*.sql files.
--
-- HOW TO USE
--   1) Supabase dashboard -> Authentication -> Users -> Add user -> Create new user
--      with the admin email below + the admin password, tick "Auto Confirm User".
--      (Do this BEFORE publishing the site so nobody else can register that email.)
--   2) Supabase dashboard -> SQL Editor -> New query -> paste this whole file -> Run.
--   3) Deploy the "send-push" edge function (see README.md).
--
-- Safe to run again on an existing database: nothing is deleted, everything is
-- "create if not exists" / "create or replace". Admin rights follow the account ID,
-- so the admin email can be changed later (Dashboard -> Users) without touching this file.
-- =====================================================================================

-- ===== 0. EXTENSIONS ================================================================
create extension if not exists pgcrypto with schema extensions;   -- password hashing (admin_set_password)

-- ===== 1. TABLES ====================================================================
create table if not exists public.players (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid unique references auth.users(id) on delete set null,  -- null = guest / not signed up yet
  name             text not null,
  guest            boolean not null default false,
  base             jsonb,                                   -- starting ratings 1-99 (null for guests)
  votes            jsonb not null default '{}'::jsonb,
  photo            text,                                    -- small resized JPEG (data URL)
  preferred_position text,
  shirt_number    smallint check (shirt_number between 1 and 99),
  bio             text,
  rating_override  jsonb,                                   -- rating set by the administrator only
  added_by         uuid references auth.users(id) on delete set null,
  created_at       timestamptz not null default now()
);
alter table public.players add column if not exists photo           text;    -- for databases created before these columns existed
alter table public.players add column if not exists preferred_position text;
alter table public.players add column if not exists shirt_number    smallint check (shirt_number between 1 and 99);
alter table public.players add column if not exists bio             text;
alter table public.players add column if not exists rating_override jsonb;

create table if not exists public.weeks (                   -- generated teams for each match date
  match_date  date primary key,
  teams       jsonb,
  updated_at  timestamptz not null default now()
);

create table if not exists public.availability (            -- who is in for a given match date
  match_date  date not null,
  player_id   uuid not null references public.players(id) on delete cascade,
  primary key (match_date, player_id)
);

create table if not exists public.matches (                 -- saved lineups = match history
  id          uuid primary key default gen_random_uuid(),
  match_date  date not null,
  teams       jsonb not null,
  score_a     integer check (score_a >= 0),
  score_b     integer check (score_b >= 0),
  created_at  timestamptz not null default now()
);

create table if not exists public.match_ratings (            -- end-of-match marks, 1-10
  match_id    uuid not null references public.matches(id) on delete cascade,
  voter_id    uuid not null references public.players(id) on delete cascade,
  target_id   uuid not null references public.players(id) on delete cascade,
  rating      smallint not null check (rating between 1 and 10),
  created_at  timestamptz not null default now(),
  primary key (match_id, voter_id, target_id),
  check (voter_id <> target_id)
);

-- Every signed-in player rates every OTHER player (1-99 per skill).
-- The overall rating is computed in the app: Passing 25%, Dribbling 20%, Defence 20%,
-- Physical 15%, Pace 10%, Shooting 10%.
create table if not exists public.player_ratings (
  voter_id    uuid not null references public.players(id) on delete cascade,
  target_id   uuid not null references public.players(id) on delete cascade,
  speed       smallint not null check (speed     between 1 and 99),
  defence     smallint not null check (defence   between 1 and 99),
  shooting    smallint not null check (shooting  between 1 and 99),
  physical    smallint not null check (physical  between 1 and 99),
  dribbling   smallint not null check (dribbling between 1 and 99),
  passing     smallint not null check (passing   between 1 and 99),
  updated_at  timestamptz not null default now(),
  primary key (voter_id, target_id),
  check (voter_id <> target_id)                              -- nobody rates themselves
);

-- Match schedule (single row): everyone signed in can read it, only the admin can change it.
create table if not exists public.settings (
  id          int primary key default 1 check (id = 1),
  match_day   smallint not null default 3 check (match_day between 0 and 6),    -- 0 = Sunday ... 6 = Saturday
  match_time  text not null default '19:00' check (match_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  match_date  date,                                                              -- one-off date; null = weekly schedule
  overall_balance_weight  smallint not null default 70 check (overall_balance_weight between 0 and 100),
  skill_balance_weight    smallint not null default 30 check (skill_balance_weight between 0 and 100),
  guest_rating            smallint not null default 50 check (guest_rating between 1 and 99),
  match_duration_minutes  smallint not null default 90 check (match_duration_minutes between 10 and 300),
  rating_window_hours     smallint not null default 48 check (rating_window_hours between 1 and 168),
  updated_at  timestamptz not null default now()
);
alter table public.settings add column if not exists overall_balance_weight smallint not null default 70 check (overall_balance_weight between 0 and 100);
alter table public.settings add column if not exists skill_balance_weight smallint not null default 30 check (skill_balance_weight between 0 and 100);
alter table public.settings add column if not exists guest_rating smallint not null default 50 check (guest_rating between 1 and 99);
alter table public.settings add column if not exists match_duration_minutes smallint not null default 90 check (match_duration_minutes between 10 and 300);
alter table public.settings add column if not exists rating_window_hours smallint not null default 48 check (rating_window_hours between 1 and 168);
insert into public.settings (id) values (1) on conflict (id) do nothing;

-- The administrator, recognised by account ID (single row). Invisible through the API.
create table if not exists public.admin_user (
  id       int primary key default 1 check (id = 1),
  user_id  uuid not null references auth.users(id) on delete cascade
);

-- Background push notifications (never readable from the app).
create table if not exists public.push_subscriptions (
  endpoint    text primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  p256dh      text not null,
  auth_key    text not null,
  created_at  timestamptz not null default now()
);
create table if not exists public.push_sent (                -- so each reminder is sent only once per person
  key      text primary key,
  sent_at  timestamptz not null default now()
);

-- ===== 2. ADMIN ACCOUNT + is_admin() ================================================
-- >>> The admin login email. Change it here only if you created the admin user with another address.
do $$
declare
  admin_email text := 'hleague@hla-admin.com';
  uid uuid;
begin
  select id into uid from auth.users where lower(email) = lower(admin_email);
  if uid is null then
    raise warning 'Admin account % not found: create it in Authentication -> Users, then run this file again. No admin is set for now.', admin_email;
  else
    insert into public.admin_user (id, user_id) values (1, uid)
    on conflict (id) do update set user_id = excluded.user_id;
  end if;
end $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admin_user a where a.user_id = auth.uid())
$$;

-- ===== 3. ANONYMOUS AVERAGES (views) ================================================
-- Players read only THEIR OWN raw marks; everyone reads the averages through these views.
create or replace view public.match_rating_stats as
  select match_id, target_id, round(avg(rating)::numeric, 2) as avg_rating, count(*)::int as votes
  from public.match_ratings group by match_id, target_id;

create or replace view public.match_voter_counts as
  select match_id, count(distinct voter_id)::int as voters
  from public.match_ratings group by match_id;

create or replace view public.player_skill_stats as
  select target_id, count(*)::int as votes,
         round(avg(speed),1)     as speed,    round(avg(defence),1)   as defence,
         round(avg(shooting),1)  as shooting, round(avg(physical),1)  as physical,
         round(avg(dribbling),1) as dribbling, round(avg(passing),1)  as passing
  from public.player_ratings group by target_id;

-- ===== 4. ROW LEVEL SECURITY ========================================================
alter table public.players            enable row level security;
alter table public.weeks              enable row level security;
alter table public.availability       enable row level security;
alter table public.matches            enable row level security;
alter table public.match_ratings      enable row level security;
alter table public.player_ratings     enable row level security;
alter table public.settings           enable row level security;
alter table public.admin_user         enable row level security;   -- no policy = invisible through the API
alter table public.push_subscriptions enable row level security;   -- no policy = invisible through the API
alter table public.push_sent          enable row level security;   -- no policy = invisible through the API

-- Signed-in members can read and manage players, availability and teams. Signed-out visitors get nothing.
do $$
declare t text;
begin
  foreach t in array array['players','weeks','availability'] loop
    execute format('drop policy if exists "members read"  on public.%I', t);
    execute format('drop policy if exists "members write" on public.%I', t);
    execute format('create policy "members read"  on public.%I for select to authenticated using (true)', t);
    execute format('create policy "members write" on public.%I for all    to authenticated using (true) with check (true)', t);
  end loop;
end $$;

-- Matches: members read and SAVE a lineup; only the administrator enters scores or deletes.
drop policy if exists "members read"   on public.matches;
drop policy if exists "members write"  on public.matches;
drop policy if exists "members insert" on public.matches;
drop policy if exists "admin update"   on public.matches;
drop policy if exists "admin delete"   on public.matches;
create policy "members read"   on public.matches for select to authenticated using (true);
create policy "members insert" on public.matches for insert to authenticated with check (true);
create policy "admin update"   on public.matches for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin delete"   on public.matches for delete to authenticated using (public.is_admin());

-- Ratings: you can only read / write marks given by YOUR player.
drop policy if exists "own ratings read"  on public.match_ratings;
drop policy if exists "own ratings write" on public.match_ratings;
create policy "own ratings read" on public.match_ratings for select to authenticated
  using (exists (select 1 from public.players p where p.id = voter_id and p.user_id = auth.uid()));
create policy "own ratings write" on public.match_ratings for all to authenticated
  using      (exists (select 1 from public.players p where p.id = voter_id and p.user_id = auth.uid()))
  with check (exists (select 1 from public.players p where p.id = voter_id and p.user_id = auth.uid()));

drop policy if exists "own player ratings" on public.player_ratings;
create policy "own player ratings" on public.player_ratings for all to authenticated
  using      (exists (select 1 from public.players p where p.id = voter_id and p.user_id = auth.uid()))
  with check (exists (select 1 from public.players p where p.id = voter_id and p.user_id = auth.uid()));

-- Settings: everyone signed in reads, only the administrator changes.
drop policy if exists "settings read"  on public.settings;
drop policy if exists "settings admin" on public.settings;
create policy "settings read"  on public.settings for select to authenticated using (true);
create policy "settings admin" on public.settings for all    to authenticated using (public.is_admin()) with check (public.is_admin());

-- ===== 5. TRIGGERS (protection rules on players) ====================================
-- 5a) Starting ratings can no longer be edited by anyone: ratings only come from other players.
drop trigger  if exists protect_own_stats on public.players;      -- legacy
drop function if exists public.protect_own_stats();
create or replace function public.lock_player_base() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.base is not null and (new.base is distinct from old.base or new.votes is distinct from old.votes) then
    raise exception 'Ratings are given by the other players and cannot be edited directly';
  end if;
  return new;
end $$;
drop trigger if exists lock_player_base on public.players;
create trigger lock_player_base before update on public.players
  for each row execute function public.lock_player_base();

-- 5b) No profile hijacking: a member can only create a profile linked to their OWN account,
--     or claim an UNCLAIMED profile for themselves. The administrator and the SQL editor can do anything.
create or replace function public.guard_player_user_id() returns trigger
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or public.is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    if new.user_id is not null and new.user_id <> me then
      raise exception 'You can only create a profile linked to your own account';
    end if;
  elsif new.user_id is distinct from old.user_id then
    if not (old.user_id is null and new.user_id = me) then
      raise exception 'A profile can only be claimed for yourself, and only while it is unclaimed';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_player_user_id on public.players;
create trigger guard_player_user_id before insert or update on public.players
  for each row execute function public.guard_player_user_id();

-- 5c) Only the administrator may set or change rating_override.
create or replace function public.guard_rating_override() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.rating_override is not null and not public.is_admin() then new.rating_override := null; end if;
  elsif new.rating_override is distinct from old.rating_override and not public.is_admin() then
    raise exception 'Only the administrator can change ratings';
  end if;
  return new;
end $$;
drop trigger if exists guard_rating_override on public.players;
create trigger guard_rating_override before insert or update on public.players
  for each row execute function public.guard_rating_override();

-- Members can change only their own profile details. Guest creators can edit their guest.
create or replace function public.guard_player_profile() returns trigger
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or public.is_admin() then return new; end if;
  if new.photo is distinct from old.photo
     or new.preferred_position is distinct from old.preferred_position
     or new.shirt_number is distinct from old.shirt_number
     or new.bio is distinct from old.bio then
    if old.user_id is distinct from me then
      raise exception 'You can only change your own profile';
    end if;
  end if;
  if new.name is distinct from old.name then
    if old.user_id is distinct from me and not (old.guest and old.added_by = me) then
      raise exception 'You can only change your own profile or a guest you added';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_player_profile on public.players;
create trigger guard_player_profile before update on public.players
  for each row execute function public.guard_player_profile();

-- ===== 6. FUNCTIONS CALLED BY THE APP (rpc) =========================================
-- Admin: delete a profile for real (ratings, availability AND the login account).
create or replace function public.admin_delete_player(pid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if not public.is_admin() then raise exception 'Not allowed'; end if;
  select user_id into uid from public.players where id = pid;
  update public.weeks set teams = null
    where match_date >= current_date and teams::text like '%' || pid::text || '%';
  delete from public.players where id = pid;
  if uid is not null and uid <> auth.uid() then delete from auth.users where id = uid; end if;
end $$;

-- Admin: member emails + last sign-in.
create or replace function public.admin_list_members()
returns table(player_id uuid, email text, last_sign_in_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Not allowed'; end if;
  return query
    select p.id, u.email::text, u.last_sign_in_at
    from public.players p join auth.users u on u.id = p.user_id;
end $$;

-- Admin: set a new password for a member (passwords can never be read back).
create or replace function public.admin_set_password(pid uuid, new_password text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid;
begin
  if not public.is_admin() then raise exception 'Not allowed'; end if;
  if length(coalesce(new_password, '')) < 6 then raise exception 'Password must be at least 6 characters'; end if;
  select user_id into uid from public.players where id = pid;
  if uid is null then raise exception 'This profile has no login account'; end if;
  update auth.users set encrypted_password = crypt(new_password, gen_salt('bf')), updated_at = now() where id = uid;
end $$;

-- Push notifications: the app saves / removes its own phone through these two functions.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth_key)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth_key = excluded.auth_key;
end $$;

create or replace function public.delete_push_subscription(p_endpoint text)
returns void language sql security definer set search_path = public as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

-- ===== 7. PERMISSIONS ===============================================================
-- Row Level Security above decides who sees / changes which rows. Signed-out visitors (anon) get nothing.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.players, public.weeks, public.availability, public.matches,
  public.match_ratings, public.player_ratings, public.settings
to authenticated;
grant select on public.match_rating_stats, public.match_voter_counts, public.player_skill_stats to authenticated;

revoke all on public.match_rating_stats, public.match_voter_counts, public.player_skill_stats from anon;
revoke all on public.admin_user, public.push_subscriptions, public.push_sent from anon, authenticated;

revoke all on function public.is_admin()                                  from public, anon;
revoke all on function public.admin_delete_player(uuid)                   from public, anon;
revoke all on function public.admin_list_members()                        from public, anon;
revoke all on function public.admin_set_password(uuid, text)              from public, anon;
revoke all on function public.save_push_subscription(text, text, text)    from public, anon;
revoke all on function public.delete_push_subscription(text)              from public, anon;
grant execute on function public.is_admin()                               to authenticated;
grant execute on function public.admin_delete_player(uuid)                to authenticated;
grant execute on function public.admin_list_members()                     to authenticated;
grant execute on function public.admin_set_password(uuid, text)           to authenticated;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;
grant execute on function public.delete_push_subscription(text)           to authenticated;

-- ===== 8. SCHEDULED REMINDERS (every 5 minutes) =====================================
-- Needs the "send-push" edge function deployed (see README.md).
-- If this section fails, enable "pg_cron" and "pg_net" in Database -> Extensions, then run it again.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'hf-send-push',
  '*/5 * * * *',
  $cron$
  select net.http_post(
    url     := 'https://mzhayosufqcxxianuodx.supabase.co/functions/v1/send-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im16aGF5b3N1ZnFjeHhpYW51b2R4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU0MjgzNTAsImV4cCI6MjExMTAwNDM1MH0.8LVKIGTaVawAnIFkT8b2hM1QptI3sU-XUFP-_AppOC0'),
    body    := '{}'::jsonb
  );
  $cron$
);

-- ===== 9. CHECK =====================================================================
select 'tables (expect 10)'        as check_name, count(*)::int as value from information_schema.tables
  where table_schema = 'public' and table_name in ('players','weeks','availability','matches','match_ratings','player_ratings','settings','admin_user','push_subscriptions','push_sent')
union all select 'admin_user row (expect 1)',         count(*)::int from public.admin_user
union all select 'player triggers (expect 4)',        count(*)::int from pg_trigger where tgname in ('lock_player_base','guard_player_user_id','guard_rating_override','guard_player_profile')
union all select 'rpc functions (expect 6)',          count(*)::int from information_schema.routines
  where routine_schema = 'public' and routine_name in ('is_admin','admin_delete_player','admin_list_members','admin_set_password','save_push_subscription','delete_push_subscription')
union all select 'cron job (expect 1)',               count(*)::int from cron.job where jobname = 'hf-send-push';
