-- The whole schema in one migration (squashed 2026-12-11, while every table was empty).
--
-- Every account belongs to an institution, assigned at sign-up from its email domain; sign-ups from unknown domains
-- (and anonymous sign-ins, which have no email) are rejected. Users see only their institution's courses.
-- Only accounts listed in `creators` can write. Rows there are added by the project owner in the dashboard/SQL; there
-- is deliberately no insert policy, so the app can't grant itself access. Creators own courses; assignments,
-- resources and notes belong to a course. Each user keeps their own course list (enrollments) and done assignments
-- (progress).

-- Institutions ----------------------------------------------------------------------------------------------------

-- Add a school: insert into institution_domains (domain, institution) values ('example.edu', 'example');
create table public.institution_domains (
  domain text primary key check (domain = lower(domain)),
  institution text not null
);
insert into public.institution_domains (domain, institution) values ('yorku.ca', 'yorku'), ('my.yorku.ca', 'yorku');

create table public.members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  institution text not null
);

create function public.assign_institution() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
  declare inst text;
  begin
    select institution into inst from public.institution_domains where domain = lower(split_part(new.email, '@', 2));
    if inst is null then
      raise exception 'Sign up with your school email' using errcode = '42501';
    end if;
    insert into public.members (user_id, institution) values (new.id, inst);
    return new;
  end $$;
create trigger assign_institution after insert on auth.users for each row execute function public.assign_institution();

create function public.my_institution() returns text
  language sql stable security definer set search_path = ''
  as $$ select institution from public.members where user_id = (select auth.uid()) $$;

-- Tables ----------------------------------------------------------------------------------------------------------

-- The owner sets `name` when approving: insert into creators (user_id, name) values (...).
-- Names are shown on courses, so students can tell sections with the same code apart.
create table public.creators (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  name text
);

-- Checked on every write, so removing someone from creators revokes access immediately.
create function public.is_creator() returns boolean
  language sql stable security invoker set search_path = ''
  as $$ select exists (select 1 from public.creators where user_id = (select auth.uid())) $$;

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  institution text not null default public.my_institution(),
  name text not null check (length(trim(name)) > 0),
  code text not null constraint courses_code_not_blank check (length(trim(code)) > 0), -- courses are found by code
  instructor text,
  created_at timestamptz not null default now()
);
create index on public.courses (owner_id);
create index on public.courses (institution);

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  title text not null,
  due timestamptz not null,
  description text
);
create index on public.assignments (course_id);

create table public.resources (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  kind text not null check (kind in ('syllabus', 'reading')),
  title text not null,
  url text not null check (url ~* '^https?://\S+$'),
  file_name text,
  week int check (week between 1 and 52),
  storage_path text -- uploaded files only: path in the bucket, so deletes don't parse the URL
);
create index on public.resources (course_id);
create index on public.resources (storage_path);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  text text not null,
  course_id uuid not null references public.courses (id) on delete cascade
);
create index on public.notes (course_id);

-- Courses a user added to their calendar.
create table public.enrollments (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  primary key (user_id, course_id)
);
create index on public.enrollments (course_id);

-- Assignments a user marked done.
create table public.progress (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  primary key (user_id, assignment_id)
);
create index on public.progress (assignment_id);

-- Grants ----------------------------------------------------------------------------------------------------------

alter table public.institution_domains enable row level security;
alter table public.members enable row level security;
alter table public.creators enable row level security;
alter table public.courses enable row level security;
alter table public.assignments enable row level security;
alter table public.resources enable row level security;
alter table public.notes enable row level security;
alter table public.enrollments enable row level security;
alter table public.progress enable row level security;

-- Hosted Supabase auto-grants ALL (incl. TRUNCATE, which ignores RLS) on new public tables to anon and authenticated,
-- so reset to exactly what the app needs; RLS still decides rows. Signed-out visitors get nothing.
-- institution_domains and members aren't reachable through the API at all; only the definer functions read them.
revoke all on public.institution_domains, public.members, public.creators, public.courses, public.assignments,
  public.resources, public.notes, public.enrollments, public.progress from anon, authenticated;
grant select on public.creators to authenticated;
grant select, insert, update, delete on public.courses, public.assignments, public.resources, public.notes to authenticated;
grant select, insert, delete on public.enrollments, public.progress to authenticated;

-- Policies --------------------------------------------------------------------------------------------------------
-- Reads and writes are separate policies (not "for all"), so reads only evaluate the read rule.

-- Creator names are visible only within an institution: to the creator themselves (loadAll reads its own row to
-- tell whether the user is a creator) and to users who can see one of their courses.
create policy "institution reads creators" on public.creators for select to authenticated
  using (user_id = (select auth.uid()) or exists (select 1 from public.courses c where c.owner_id = creators.user_id));

-- A course can't be created at, or moved to, another institution.
create policy "institution reads courses" on public.courses for select to authenticated
  using (institution = (select public.my_institution()));
create policy "owner inserts courses" on public.courses for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select public.is_creator()) and institution = (select public.my_institution()));
create policy "owner updates courses" on public.courses for update to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_creator()))
  with check (owner_id = (select auth.uid()) and (select public.is_creator()) and institution = (select public.my_institution()));
create policy "owner deletes courses" on public.courses for delete to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_creator()));

-- Course content follows its course: the courses subquery is itself filtered by RLS to the user's institution.
create policy "institution reads assignments" on public.assignments for select to authenticated
  using (exists (select 1 from public.courses c where c.id = course_id));
create policy "course owner inserts assignments" on public.assignments for insert to authenticated
  with check ((select public.is_creator()) and exists (select 1 from public.courses c where c.id = course_id and c.owner_id = (select auth.uid())));
create policy "course owner updates assignments" on public.assignments for update to authenticated
  using ((select public.is_creator()) and exists (select 1 from public.courses c where c.id = course_id and c.owner_id = (select auth.uid())))
  with check ((select public.is_creator()) and exists (select 1 from public.courses c where c.id = course_id and c.owner_id = (select auth.uid())));
create policy "course owner deletes assignments" on public.assignments for delete to authenticated
  using ((select public.is_creator()) and exists (select 1 from public.courses c where c.id = course_id and c.owner_id = (select auth.uid())));

create policy "institution reads resources" on public.resources for select to authenticated
  using (exists (select 1 from public.courses c where c.id = course_id));
create policy "course owner inserts resources" on public.resources for insert to authenticated
  with check ((select public.is_creator()) and exists (select 1 from public.courses c where c.id = course_id and c.owner_id = (select auth.uid())));
create policy "course owner updates resources" on public.resources for update to authenticated
  using ((select public.is_creator()) and exists (select 1 from public.courses c where c.id = course_id and c.owner_id = (select auth.uid())))
  with check ((select public.is_creator()) and exists (select 1 from public.courses c where c.id = course_id and c.owner_id = (select auth.uid())));
create policy "course owner deletes resources" on public.resources for delete to authenticated
  using ((select public.is_creator()) and exists (select 1 from public.courses c where c.id = course_id and c.owner_id = (select auth.uid())));

create policy "institution reads notes" on public.notes for select to authenticated
  using (exists (select 1 from public.courses c where c.id = course_id));
create policy "course owner inserts notes" on public.notes for insert to authenticated
  with check ((select public.is_creator()) and exists (select 1 from public.courses c where c.id = course_id and c.owner_id = (select auth.uid())));
create policy "course owner updates notes" on public.notes for update to authenticated
  using ((select public.is_creator()) and exists (select 1 from public.courses c where c.id = course_id and c.owner_id = (select auth.uid())))
  with check ((select public.is_creator()) and exists (select 1 from public.courses c where c.id = course_id and c.owner_id = (select auth.uid())));
create policy "course owner deletes notes" on public.notes for delete to authenticated
  using ((select public.is_creator()) and exists (select 1 from public.courses c where c.id = course_id and c.owner_id = (select auth.uid())));

-- Enroll only in courses you can see; otherwise loadAll would get a null course for the enrollment.
create policy "users read own enrollments" on public.enrollments for select to authenticated using (user_id = (select auth.uid()));
create policy "users add own enrollments" on public.enrollments for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.courses c where c.id = course_id));
create policy "users remove own enrollments" on public.enrollments for delete to authenticated using (user_id = (select auth.uid()));

create policy "users read own progress" on public.progress for select to authenticated using (user_id = (select auth.uid()));
create policy "users add own progress" on public.progress for insert to authenticated with check (user_id = (select auth.uid()));
create policy "users remove own progress" on public.progress for delete to authenticated using (user_id = (select auth.uid()));

-- Storage ---------------------------------------------------------------------------------------------------------

-- Uploaded syllabi/readings. Private bucket: the app hands out short-lived signed URLs.
-- Creators write only under their own <uid>/ folder. Keep allowed_mime_types in step with UPLOAD_EXTS in lib/tracker.ts.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('resources', 'resources', false, 20971520, array[
  'application/pdf', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain', 'text/markdown', 'image/png', 'image/jpeg', 'image/gif', 'image/webp'
]);

create policy "creators manage own files" on storage.objects for all to authenticated
  using (bucket_id = 'resources' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.is_creator()))
  with check (bucket_id = 'resources' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.is_creator()));

-- A file is readable only through a resource (RLS limits those to the user's institution) in a course owned by the
-- file's folder owner. Otherwise a creator at another institution could add a resource pointing at someone else's
-- storage_path and read their file.
create policy "institution reads resource files" on storage.objects for select to authenticated
  using (bucket_id = 'resources' and exists (
    select 1 from public.resources r join public.courses c on c.id = r.course_id
    where r.storage_path = objects.name and c.owner_id::text = (storage.foldername(objects.name))[1] -- qualified: courses has a name column too
  ));

-- Triggers --------------------------------------------------------------------------------------------------------

-- A creator's new course shows up in their own calendar. Runs as the creator, so the enrollments policy applies.
create function public.enroll_owner() returns trigger
  language plpgsql security invoker set search_path = ''
  as $$ begin
    insert into public.enrollments (user_id, course_id) values (new.owner_id, new.id);
    return new;
  end $$;
create trigger enroll_owner after insert on public.courses for each row execute function public.enroll_owner();

-- Functions are executable by PUBLIC by default; only signed-in users' policies and triggers use these.
revoke execute on function public.is_creator(), public.enroll_owner(), public.assign_institution(), public.my_institution()
  from public, anon, authenticated;
grant execute on function public.is_creator(), public.enroll_owner(), public.my_institution() to authenticated;

-- Supabase's auto-enable-RLS event trigger function; event triggers don't need EXECUTE, so the API roles don't either.
-- Only hosted projects have it, so skip on a local `supabase db reset`.
do $$ begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
