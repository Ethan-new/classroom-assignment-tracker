-- Local dev data only: loaded by `supabase db reset`. All accounts use password "password123".
--   prof.smith@yorku.ca  creator, owns 3 courses
--   prof.lee@yorku.ca    creator, owns 3 courses
--   student@yorku.ca     student, enrolled in 4 courses, some assignments done

-- Users (the assign_institution trigger adds members rows from the yorku.ca domain).
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', id::uuid, 'authenticated', 'authenticated', email,
  extensions.crypt('password123', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from (values
  ('11111111-1111-1111-1111-111111111111', 'prof.smith@yorku.ca'),
  ('22222222-2222-2222-2222-222222222222', 'prof.lee@yorku.ca'),
  ('33333333-3333-3333-3333-333333333333', 'student@yorku.ca')
) u (id, email);

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, id::text, 'email',
  jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true), now(), now(), now()
from auth.users;

insert into public.creators (user_id, name) values
  ('11111111-1111-1111-1111-111111111111', 'Prof. Smith'),
  ('22222222-2222-2222-2222-222222222222', 'Prof. Lee');

-- Courses (the enroll_owner trigger enrolls each owner).
insert into public.courses (id, owner_id, institution, code, name, instructor, term) values
  ('c0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'yorku', 'EECS 2030', 'Advanced Object Oriented Programming', 'Dr. Smith', 'Fall 2026'),
  ('c0000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'yorku', 'EECS 3101', 'Design and Analysis of Algorithms', 'Dr. Smith', 'Winter 2027'),
  ('c0000000-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'yorku', 'MATH 1025', 'Applied Linear Algebra', null, null),
  ('c0000000-0000-0000-0000-000000000004', '22222222-2222-2222-2222-222222222222', 'yorku', 'PSYC 1010', 'Introduction to Psychology', 'Dr. Lee', 'Fall 2026'),
  ('c0000000-0000-0000-0000-000000000005', '22222222-2222-2222-2222-222222222222', 'yorku', 'EECS 2030', 'Advanced Object Oriented Programming', 'Dr. Lee', 'Winter 2027'),
  ('c0000000-0000-0000-0000-000000000006', '22222222-2222-2222-2222-222222222222', 'yorku', 'ECON 1000', 'Introduction to Microeconomics', 'Dr. Lee', 'Fall 2026');

insert into public.enrollments (user_id, course_id)
select '33333333-3333-3333-3333-333333333333', id from public.courses where id in (
  'c0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002',
  'c0000000-0000-0000-0000-000000000004', 'c0000000-0000-0000-0000-000000000006');

-- ~8 assignments per course, due between 45 days ago and 60 days ahead, at 23:59 local-ish.
insert into public.assignments (course_id, title, due, description)
select c.id,
  (array['Lab', 'Quiz', 'Problem Set', 'Reading Response', 'Project Milestone', 'Midterm', 'Essay', 'Tutorial'])[1 + (n - 1) % 8] || ' ' || n,
  date_trunc('day', now()) + make_interval(days => -45 + (random() * 105)::int) + interval '23 hours 59 minutes',
  case when random() < 0.6 then 'Submit on eClass. ' || (array['Show all work.', 'Groups of 2 allowed.', 'Late penalty 10%/day.', 'Covers chapters 1-4.'])[1 + (random() * 3)::int] end
from public.courses c, generate_series(1, 8) n;

insert into public.resources (course_id, kind, title, url, week)
select id, 'syllabus', code || ' Syllabus', 'https://example.com/' || replace(lower(code), ' ', '') || '/syllabus.pdf', null from public.courses
union all
select c.id, 'reading', 'Week ' || w || ' reading', 'https://example.com/' || replace(lower(c.code), ' ', '') || '/week' || w || '.pdf', w
from public.courses c, generate_series(1, 6) w;

insert into public.notes (course_id, date, text)
select c.id, current_date + (random() * 60 - 30)::int,
  (array['No class: reading week.', 'Office hours moved to Thursday.', 'Bring a laptop to lecture.', 'Guest lecture today.', 'Review session before the midterm.'])[1 + (random() * 4)::int]
from public.courses c, generate_series(1, 3);

-- Student marked most past-due assignments done.
insert into public.progress (user_id, assignment_id)
select '33333333-3333-3333-3333-333333333333', a.id
from public.assignments a join public.enrollments e on e.course_id = a.course_id
where e.user_id = '33333333-3333-3333-3333-333333333333' and a.due < now() and random() < 0.75;
