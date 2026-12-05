-- =====================================================================
--  Portfolio database setup (Supabase)
--  This file matches what is live in the project (checked 2026-12-04,
--  including the hardening from Supabase's security/performance advisors).
--  Safe to run again: Supabase dashboard → SQL Editor → New query → Run.
--
--  What it creates
--    site_content : two rows of JSON, "published" (what visitors see)
--                   and "draft" (unsaved admin edits)
--    admins       : which logged-in users may edit
--
--  Who can do what
--    Visitors (not logged in) : read the "published" row only
--    Admin (logged in + listed in admins) : read/write both rows
--    Anyone else              : read "published" only, change nothing
-- =====================================================================

-- 1. Tables -----------------------------------------------------------
create table if not exists public.site_content (
  id         text primary key check (id in ('published', 'draft')),
  data       jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

-- keep updated_at current
create or replace function public.touch_updated_at()
returns trigger language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists site_content_touch on public.site_content;
create trigger site_content_touch
  before update on public.site_content
  for each row execute function public.touch_updated_at();

-- 2. "Is the current user an admin?" ------------------------------------
--    Runs with the caller's own rights: they can only see their own admins row.
create or replace function public.is_admin()
returns boolean
language sql stable security invoker
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- 3. Row Level Security -------------------------------------------------
alter table public.site_content enable row level security;
alter table public.admins       enable row level security;

-- (older policy names, replaced below)
drop policy if exists "Admin reads everything" on public.site_content;

drop policy if exists "Visitors read published" on public.site_content;
create policy "Visitors read published" on public.site_content
  for select to anon using (id = 'published');

drop policy if exists "Signed-in read" on public.site_content;
create policy "Signed-in read" on public.site_content
  for select to authenticated using (id = 'published' or (select public.is_admin()));

drop policy if exists "Admin inserts" on public.site_content;
create policy "Admin inserts" on public.site_content
  for insert to authenticated with check (public.is_admin());

drop policy if exists "Admin updates" on public.site_content;
create policy "Admin updates" on public.site_content
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admin deletes" on public.site_content;
create policy "Admin deletes" on public.site_content
  for delete to authenticated using (public.is_admin());

drop policy if exists "Admin sees own row" on public.admins;
create policy "Admin sees own row" on public.admins
  for select to authenticated using (user_id = (select auth.uid()));

-- 4. Permissions underneath the rules (second lock) ---------------------
revoke insert, update, delete, truncate, references, trigger on public.site_content from anon;
revoke all on public.admins from anon;
revoke truncate, references, trigger on public.site_content from authenticated;
revoke insert, update, delete, truncate, references, trigger on public.admins from authenticated;

revoke execute on function public.is_admin() from anon, public;
grant  execute on function public.is_admin() to authenticated;

-- Supabase's own auto-RLS helper (if present) is fired by the system only
do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'rls_auto_enable') then
    revoke execute on function public.rls_auto_enable() from anon, authenticated, public;
  end if;
end $$;

-- 5. Live updates (open tabs of the site refresh when you Save) ---------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'site_content'
  ) then
    alter publication supabase_realtime add table public.site_content;
  end if;
end $$;

-- =====================================================================
--  6. AFTER you have created your admin user
--     (Authentication → Users → Add user), run this ONE line,
--     with your admin email in place of the placeholder:
--
--  insert into public.admins (user_id)
--  select id from auth.users where email = 'YOUR_ADMIN_EMAIL'
--  on conflict do nothing;
-- =====================================================================
