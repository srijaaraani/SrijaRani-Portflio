-- =====================================================================
--  Portfolio database setup (Supabase)
--  This file matches what is live in the project (checked 2026-12-08).
--  Safe to run again: Supabase dashboard → SQL Editor → New query → Run.
--
--  Structure: one table per section of the site
--    profile         : name, tagline, about text, location, status, email, resume (Google Drive link)
--    marquee_items   : the scrolling skill chips
--    skills          : "What I do" cards
--    projects        : projects AND creative projects (column `category`)
--    certifications
--    education
--    connect_links   : link buttons in Connect + hero icons (GitHub, LinkedIn, …)
--    current_status  : the hero tag "Currently at: <date>" then <title> and <subtitle> (one row per stage)
--    admins          : which logged-in users may edit
--
--  Every content row has a `stage`:
--    'published' : what visitors see (written when you press Save)
--    'draft'     : your unsaved admin edits (only you and the Preview see them)
--  List items keep their order in `position` (0, 1, 2, …).
--
--  Adding a section later = one new table here + a few lines in
--  get_content / write_stage / clear_stage below + the admin panel form.
--
--  Who can do what
--    Visitors (not logged in)             : read 'published' rows only
--    Admin (logged in + listed in admins) : read/write everything
--    Anyone else                          : read 'published' only, change nothing
-- =====================================================================

-- 1. Admins + helpers ----------------------------------------------------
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

-- "Is the current user an admin?" Runs with the caller's own rights:
-- they can only see their own admins row.
create or replace function public.is_admin()
returns boolean
language sql stable security invoker
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

alter table public.admins enable row level security;
drop policy if exists "Admin sees own row" on public.admins;
create policy "Admin sees own row" on public.admins
  for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.admins from anon;
revoke insert, update, delete, truncate, references, trigger on public.admins from authenticated;
revoke execute on function public.is_admin() from anon, public;
grant  execute on function public.is_admin() to authenticated;

-- 2. Section tables -------------------------------------------------------
create table if not exists public.profile (
  stage       text primary key check (stage in ('draft','published')),
  first_name  text not null default '',
  last_name   text not null default '',
  initials    text not null default '',
  tagline     text not null default '',
  description text not null default '',
  location    text not null default '',
  status      text not null default '',
  email       text not null default '',
  resume      text not null default '',
  updated_at  timestamptz not null default now()
);
alter table public.profile add column if not exists resume text not null default ''; -- added 2026-12-08

create table if not exists public.marquee_items (
  id       uuid not null default gen_random_uuid(),
  stage    text not null check (stage in ('draft','published')),
  position int  not null,
  label    text not null,
  primary key (id, stage)
);

create table if not exists public.skills (
  id       uuid not null default gen_random_uuid(),
  stage    text not null check (stage in ('draft','published')),
  position int  not null,
  icon     text not null default 'spark',
  title    text not null,
  subtitle text not null default '',
  primary key (id, stage)
);

create table if not exists public.projects (
  id       uuid not null default gen_random_uuid(),
  stage    text not null check (stage in ('draft','published')),
  category text not null default 'project' check (category in ('project','creative')),
  position int  not null,
  title    text not null,
  subtitle text not null default '',
  tags     text[] not null default '{}',
  link     text not null default '',
  primary key (id, stage)
);

create table if not exists public.certifications (
  id       uuid not null default gen_random_uuid(),
  stage    text not null check (stage in ('draft','published')),
  position int  not null,
  title    text not null,
  subtitle text not null default '',
  link     text not null default '',
  primary key (id, stage)
);

create table if not exists public.education (
  id       uuid not null default gen_random_uuid(),
  stage    text not null check (stage in ('draft','published')),
  position int  not null,
  period   text not null default '',
  title    text not null,
  school   text not null default '',
  location text not null default '',
  note     text not null default '',
  primary key (id, stage)
);

create table if not exists public.connect_links (
  id       uuid not null default gen_random_uuid(),
  stage    text not null check (stage in ('draft','published')),
  position int  not null,
  title    text not null,
  link     text not null,
  icon     text not null default 'link',
  primary key (id, stage)
);

create table if not exists public.current_status (
  stage      text primary key check (stage in ('draft','published')),
  title      text not null default '',
  subtitle   text not null default '',
  date_label text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.current_status add column if not exists date_label text not null default '';

create index if not exists marquee_items_stage_pos  on public.marquee_items  (stage, position);
create index if not exists skills_stage_pos         on public.skills         (stage, position);
create index if not exists projects_stage_cat_pos   on public.projects       (stage, category, position);
create index if not exists certifications_stage_pos on public.certifications (stage, position);
create index if not exists education_stage_pos      on public.education      (stage, position);
create index if not exists connect_links_stage_pos  on public.connect_links  (stage, position);

drop trigger if exists profile_touch on public.profile;
create trigger profile_touch before update on public.profile
  for each row execute function public.touch_updated_at();
drop trigger if exists current_status_touch on public.current_status;
create trigger current_status_touch before update on public.current_status
  for each row execute function public.touch_updated_at();

-- 3. Security rules + live updates, the same for every section table -----
do $$
declare t text;
begin
  foreach t in array array['profile','marquee_items','skills','projects','certifications','education','connect_links','current_status'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "Visitors read published" on public.%I', t);
    execute format('create policy "Visitors read published" on public.%I for select to anon using (stage = ''published'')', t);
    execute format('drop policy if exists "Signed-in read" on public.%I', t);
    execute format('create policy "Signed-in read" on public.%I for select to authenticated using (stage = ''published'' or (select public.is_admin()))', t);
    execute format('drop policy if exists "Admin inserts" on public.%I', t);
    execute format('create policy "Admin inserts" on public.%I for insert to authenticated with check ((select public.is_admin()))', t);
    execute format('drop policy if exists "Admin updates" on public.%I', t);
    execute format('create policy "Admin updates" on public.%I for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t);
    execute format('drop policy if exists "Admin deletes" on public.%I', t);
    execute format('create policy "Admin deletes" on public.%I for delete to authenticated using ((select public.is_admin()))', t);
    -- permissions underneath the rules (second lock)
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select on public.%I to anon', t);
    execute format('revoke truncate, references, trigger on public.%I from authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    -- open tabs of the site refresh when you Save
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- 4. Read: the whole site as one JSON document (null if that stage doesn't exist)
create or replace function public.get_content(p_stage text default 'published')
returns jsonb language sql stable security invoker set search_path = public as $$
  select case when p.stage is null then null else jsonb_build_object(
    'profile', jsonb_build_object(
      'firstName', p.first_name, 'lastName', p.last_name, 'initials', p.initials,
      'tagline', p.tagline, 'description', p.description, 'location', p.location,
      'status', p.status, 'email', p.email, 'resume', p.resume),
    'marquee', jsonb_build_object(
      'stack', coalesce((select jsonb_agg(m.label order by m.position) from public.marquee_items m where m.stage = p_stage), '[]'::jsonb),
      'other', '[]'::jsonb),
    'skills', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'icon', s.icon, 'title', s.title, 'subtitle', s.subtitle) order by s.position)
                        from public.skills s where s.stage = p_stage), '[]'::jsonb),
    'projects', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'subtitle', x.subtitle, 'tags', to_jsonb(x.tags), 'link', x.link) order by x.position)
                          from public.projects x where x.stage = p_stage and x.category = 'project'), '[]'::jsonb),
    'creativeProjects', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'subtitle', x.subtitle, 'tags', to_jsonb(x.tags), 'link', x.link) order by x.position)
                                  from public.projects x where x.stage = p_stage and x.category = 'creative'), '[]'::jsonb),
    'certifications', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'subtitle', c.subtitle, 'link', c.link) order by c.position)
                                from public.certifications c where c.stage = p_stage), '[]'::jsonb),
    'education', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'period', e.period, 'title', e.title, 'school', e.school, 'location', e.location, 'note', e.note) order by e.position)
                           from public.education e where e.stage = p_stage), '[]'::jsonb),
    'links', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'title', l.title, 'link', l.link, 'icon', l.icon) order by l.position)
                       from public.connect_links l where l.stage = p_stage), '[]'::jsonb),
    'current', coalesce((select jsonb_build_object('title', cs.title, 'subtitle', cs.subtitle, 'date', cs.date_label)
                         from public.current_status cs where cs.stage = p_stage), jsonb_build_object('title', '', 'subtitle', '', 'date', ''))
  ) end
  from (select 1) one left join public.profile p on p.stage = p_stage;
$$;

-- 5. Write helpers (run as the caller, so the security rules above still apply)
create or replace function public.clear_stage(p_stage text)
returns void language plpgsql security invoker set search_path = public as $$
begin
  delete from public.marquee_items  where stage = p_stage;
  delete from public.skills         where stage = p_stage;
  delete from public.projects       where stage = p_stage;
  delete from public.certifications where stage = p_stage;
  delete from public.education      where stage = p_stage;
  delete from public.connect_links  where stage = p_stage;
  delete from public.current_status where stage = p_stage;
  delete from public.profile        where stage = p_stage;
end $$;

create or replace function public.write_stage(p_stage text, doc jsonb)
returns void language plpgsql security invoker set search_path = public as $$
declare
  uuid_re constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
begin
  if p_stage not in ('draft','published') then raise exception 'bad stage %', p_stage; end if;
  perform public.clear_stage(p_stage);

  insert into public.profile (stage, first_name, last_name, initials, tagline, description, location, status, email, resume)
  values (p_stage,
    coalesce(doc #>> '{profile,firstName}', ''), coalesce(doc #>> '{profile,lastName}', ''), coalesce(doc #>> '{profile,initials}', ''),
    coalesce(doc #>> '{profile,tagline}', ''), coalesce(doc #>> '{profile,description}', ''), coalesce(doc #>> '{profile,location}', ''),
    coalesce(doc #>> '{profile,status}', ''), coalesce(doc #>> '{profile,email}', ''), coalesce(doc #>> '{profile,resume}', ''));

  insert into public.marquee_items (stage, position, label)
  select p_stage, (i - 1)::int, v #>> '{}'
  from jsonb_array_elements(coalesce(doc #> '{marquee,stack}', '[]') || coalesce(doc #> '{marquee,other}', '[]')) with ordinality as a(v, i)
  where coalesce(v #>> '{}', '') <> '';

  insert into public.skills (id, stage, position, icon, title, subtitle)
  select case when v->>'id' ~ uuid_re then (v->>'id')::uuid else gen_random_uuid() end, p_stage, (i - 1)::int,
         coalesce(nullif(v->>'icon', ''), 'spark'), coalesce(v->>'title', ''), coalesce(v->>'subtitle', '')
  from jsonb_array_elements(coalesce(doc->'skills', '[]')) with ordinality as a(v, i);

  insert into public.projects (id, stage, category, position, title, subtitle, tags, link)
  select case when v->>'id' ~ uuid_re then (v->>'id')::uuid else gen_random_uuid() end, p_stage, cat, (i - 1)::int,
         coalesce(v->>'title', ''), coalesce(v->>'subtitle', ''),
         coalesce(array(select jsonb_array_elements_text(case when jsonb_typeof(v->'tags') = 'array' then v->'tags' else '[]'::jsonb end)), '{}'),
         coalesce(v->>'link', '')
  from (select 'project' as cat, doc->'projects' as arr union all select 'creative', doc->'creativeProjects') src,
       jsonb_array_elements(coalesce(src.arr, '[]')) with ordinality as a(v, i);

  insert into public.certifications (id, stage, position, title, subtitle, link)
  select case when v->>'id' ~ uuid_re then (v->>'id')::uuid else gen_random_uuid() end, p_stage, (i - 1)::int,
         coalesce(v->>'title', ''), coalesce(v->>'subtitle', ''), coalesce(v->>'link', '')
  from jsonb_array_elements(coalesce(doc->'certifications', '[]')) with ordinality as a(v, i);

  insert into public.education (id, stage, position, period, title, school, location, note)
  select case when v->>'id' ~ uuid_re then (v->>'id')::uuid else gen_random_uuid() end, p_stage, (i - 1)::int,
         coalesce(v->>'period', ''), coalesce(v->>'title', ''), coalesce(v->>'school', ''), coalesce(v->>'location', ''), coalesce(v->>'note', '')
  from jsonb_array_elements(coalesce(doc->'education', '[]')) with ordinality as a(v, i);

  insert into public.connect_links (id, stage, position, title, link, icon)
  select case when v->>'id' ~ uuid_re then (v->>'id')::uuid else gen_random_uuid() end, p_stage, (i - 1)::int,
         coalesce(v->>'title', ''), coalesce(v->>'link', ''), coalesce(nullif(v->>'icon', ''), 'link')
  from jsonb_array_elements(coalesce(doc->'links', '[]')) with ordinality as a(v, i)
  where coalesce(v->>'link', '') <> '';

  insert into public.current_status (stage, title, subtitle, date_label)
  values (p_stage, coalesce(doc #>> '{current,title}', ''), coalesce(doc #>> '{current,subtitle}', ''), coalesce(doc #>> '{current,date}', ''));
end $$;

-- 6. What the admin panel calls ----------------------------------------
create or replace function public.save_draft(doc jsonb)
returns void language plpgsql security invoker set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only the admin can edit' using errcode = '42501'; end if;
  perform public.write_stage('draft', doc);
end $$;

create or replace function public.discard_draft()
returns void language plpgsql security invoker set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only the admin can edit' using errcode = '42501'; end if;
  perform public.clear_stage('draft');
end $$;

-- Save button: everything goes live in one transaction, then the draft is cleared
create or replace function public.publish(doc jsonb)
returns void language plpgsql security invoker set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only the admin can edit' using errcode = '42501'; end if;
  perform public.write_stage('published', doc);
  perform public.clear_stage('draft');
end $$;

revoke execute on function public.get_content(text) from public;
grant  execute on function public.get_content(text) to anon, authenticated;
revoke execute on function public.clear_stage(text), public.write_stage(text, jsonb), public.save_draft(jsonb),
                           public.discard_draft(), public.publish(jsonb) from public, anon;
grant  execute on function public.clear_stage(text), public.write_stage(text, jsonb), public.save_draft(jsonb),
                           public.discard_draft(), public.publish(jsonb) to authenticated;

-- Supabase's own auto-RLS helper (if present) is fired by the system only
do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'rls_auto_enable') then
    revoke execute on function public.rls_auto_enable() from anon, authenticated, public;
  end if;
end $$;

-- 7. Older setups that are no longer used
drop table if exists public.site_content;             -- single JSON table (before 2026-12-05)
alter table public.profile drop column if exists github; -- now a row in connect_links (2026-12-08)

-- =====================================================================
--  8. AFTER you have created your admin user
--     (Authentication → Users → Add user), run this ONE line,
--     with your admin email in place of the placeholder:
--
--  insert into public.admins (user_id)
--  select id from auth.users where email = 'YOUR_ADMIN_EMAIL'
--  on conflict do nothing;
--
--  The site fills the tables with js/content.js the first time
--  you sign in to the admin panel.
-- =====================================================================
