-- Run: supabase test db (needs `supabase start`). Everything rolls back.
-- The write rules live only in RLS, so this is the test that fails if a migration loosens them.
begin;
create extension if not exists pgtap with schema extensions;
select plan(60);
-- Start empty: seed data would clash with the ids and exact counts below. Cascades to all app rows; rolled back at the end.
delete from auth.users;

insert into public.institution_domains (domain, institution) values ('test.edu', 'other');
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'creator@yorku.ca'),
  ('22222222-2222-2222-2222-222222222222', 'student@my.yorku.ca'),
  ('33333333-3333-3333-3333-333333333333', 'other-creator@yorku.ca'),
  ('44444444-4444-4444-4444-444444444444', 'outsider@test.edu'),
  ('55555555-5555-5555-5555-555555555555', 'outside-creator@test.edu');
insert into public.creators (user_id) values ('11111111-1111-1111-1111-111111111111'), ('33333333-3333-3333-3333-333333333333'),
  ('55555555-5555-5555-5555-555555555555');

-- Sign-up: institution comes from the email domain; unknown domains and anonymous users are rejected
select is((select institution from public.members where user_id = '22222222-2222-2222-2222-222222222222'), 'yorku', 'my.yorku.ca student is assigned yorku');
select throws_ok($$ insert into auth.users (id, email) values (gen_random_uuid(), 'someone@gmail.com') $$, '42501', null,
  'non-YorkU email cannot sign up');
select throws_ok($$ insert into auth.users (id, is_anonymous) values (gen_random_uuid(), true) $$, '42501', null,
  'anonymous users cannot sign up');
select throws_ok($$ insert into auth.users (id, email) values (gen_random_uuid(), '"a@yorku.ca@"@evil.com') $$, '42501', null,
  'a yorku.ca in the local part does not count as a YorkU email');

-- The institution is set once, so the email it came from must not change
select throws_ok($$ update auth.users set email = 'student@evil.com' where id = '22222222-2222-2222-2222-222222222222' $$, '42501', null,
  'an email cannot be changed');
with u as (update auth.users set email_change = 'student@evil.com', email_change_sent_at = now() where id = '22222222-2222-2222-2222-222222222222' returning *)
  select ok(email_change = '' and email_change_sent_at is not null, 'a requested email change is dropped, but its resend cooldown is kept') from u;
select lives_ok($$ update auth.users set email_confirmed_at = now(), email_change = '', encrypted_password = 'x' where id = '22222222-2222-2222-2222-222222222222' $$,
  'other account updates still work');

-- Approved creator
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
select lives_ok($$ insert into public.courses (id, name, code) values ('aaaaaaaa-0000-0000-0000-000000000000', 'Writing', 'ENGL 201') $$,
  'creator creates a course');
select is((select count(*)::int from public.enrollments), 1, 'creator is enrolled in their new course');
with u as (update public.courses set name = 'Writing II', term = 'Fall 2026' returning 1) select is(count(*)::int, 1, 'creator edits their course') from u;
select lives_ok($$ insert into public.assignments (id, course_id, title, due) values ('bbbbbbbb-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000000', 'Essay', now()) $$,
  'creator adds an assignment');
select lives_ok($$ insert into public.notes (course_id, date, text) values ('aaaaaaaa-0000-0000-0000-000000000000', current_date, 'No class') $$,
  'creator adds a note');
select throws_ok($$ insert into public.assignments (course_id, title, due) values ('aaaaaaaa-0000-0000-0000-000000000000', ' ', now()) $$, '23514', null,
  'assignment title cannot be blank');
select throws_ok($$ insert into public.notes (course_id, date, text) values ('aaaaaaaa-0000-0000-0000-000000000000', current_date, '') $$, '23514', null,
  'note cannot be blank');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('resources', '11111111-1111-1111-1111-111111111111/r.pdf') $$,
  'creator uploads a file');
select lives_ok($$ insert into public.resources (course_id, kind, title, url, storage_path) values ('aaaaaaaa-0000-0000-0000-000000000000', 'syllabus', 'Syllabus', 'https://x.test/r.pdf', '11111111-1111-1111-1111-111111111111/r.pdf') $$,
  'creator adds the file as a resource');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('resources', '11111111-1111-1111-1111-111111111111/a.pdf'), ('resources', '11111111-1111-1111-1111-111111111111/unattached.pdf') $$,
  'creator uploads an assignment PDF, and one that nothing refers to');
with u as (update public.assignments set file_name = 'a.pdf', storage_path = '11111111-1111-1111-1111-111111111111/a.pdf' returning 1) select is(count(*)::int, 1, 'creator attaches the PDF to their assignment') from u;

-- Another approved creator: being a creator must not reach someone else's course
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';
select throws_ok($$ insert into public.assignments (course_id, title, due) values ('aaaaaaaa-0000-0000-0000-000000000000', 'Fake', now()) $$, '42501', null,
  'other creator cannot add to someone else''s course');
select throws_ok($$ insert into public.notes (course_id, date, text) values ('aaaaaaaa-0000-0000-0000-000000000000', current_date, 'Fake') $$, '42501', null,
  'other creator cannot add a note to someone else''s course');
select throws_ok($$ insert into public.resources (course_id, kind, title, url) values ('aaaaaaaa-0000-0000-0000-000000000000', 'reading', 'Fake', 'https://x.test') $$, '42501', null,
  'other creator cannot add a resource to someone else''s course');
with u as (update public.assignments set title = 'hacked' returning 1) select is(count(*)::int, 0, 'other creator update changes nothing') from u;
with d as (delete from public.assignments returning 1) select is(count(*)::int, 0, 'other creator cannot delete assignments') from d;
with u as (update public.notes set text = 'hacked' returning 1) select is(count(*)::int, 0, 'other creator cannot edit notes') from u;
with d as (delete from public.notes returning 1) select is(count(*)::int, 0, 'other creator cannot delete notes') from d;
with u as (update public.resources set title = 'hacked' returning 1) select is(count(*)::int, 0, 'other creator cannot edit resources') from u;
with d as (delete from public.resources returning 1) select is(count(*)::int, 0, 'other creator cannot delete resources') from d;
with u as (update public.courses set name = 'hacked' returning 1) select is(count(*)::int, 0, 'other creator cannot edit someone else''s course') from u;
with d as (delete from public.courses returning 1) select is(count(*)::int, 0, 'other creator delete changes nothing') from d;
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('resources', '11111111-1111-1111-1111-111111111111/x.pdf') $$, '42501', null,
  'other creator cannot upload into someone else''s folder');
select is((select count(*)::int from public.creators where user_id = auth.uid()), 1, 'a creator can see their own creators row');

-- Signed-in user who is not a creator
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';
select throws_ok($$ insert into public.courses (name, code) values ('Fake', 'FAKE 1') $$, '42501', null,
  'non-creator cannot create a course');
select throws_ok($$ insert into public.assignments (course_id, title, due) values ('aaaaaaaa-0000-0000-0000-000000000000', 'Fake', now()) $$, '42501', null,
  'non-creator cannot add to someone else''s course');
with u as (update public.assignments set title = 'hacked' returning 1) select is(count(*)::int, 0, 'non-creator update changes nothing') from u;
with u as (update public.courses set name = 'hacked' returning 1) select is(count(*)::int, 0, 'non-creator cannot edit a course') from u;
with d as (delete from public.courses returning 1) select is(count(*)::int, 0, 'non-creator delete changes nothing') from d;
select throws_ok($$ insert into public.creators (user_id) values (auth.uid()) $$, '42501', null,
  'nobody can make themselves a creator');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('resources', '22222222-2222-2222-2222-222222222222/x.pdf') $$, '42501', null,
  'non-creator cannot upload files');
select lives_ok($$ insert into public.progress (assignment_id) values ('bbbbbbbb-0000-0000-0000-000000000000') $$,
  'student marks an assignment done');
select is((select count(*)::int from public.enrollments), 0, 'users cannot see other users'' enrollments');
select is((select count(*)::int from public.courses), 1, 'student sees their institution''s course');
select is((select count(*)::int from storage.objects), 2, 'student can read their institution''s resource and assignment files, but not the unattached one');
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';
select is((select count(*)::int from public.progress), 0, 'users cannot see what others marked done');

-- Another institution
set local request.jwt.claims = '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}';
select is((select count(*)::int from public.courses), 0, 'other institution sees no YorkU courses');
select is((select count(*)::int from public.assignments), 0, 'other institution sees no YorkU assignments');
select is((select count(*)::int from public.notes), 0, 'other institution sees no YorkU notes');
select is((select count(*)::int from public.resources), 0, 'other institution sees no YorkU resources');
select is((select count(*)::int from storage.objects), 0, 'other institution cannot read YorkU files');
select throws_ok($$ insert into public.enrollments (course_id) values ('aaaaaaaa-0000-0000-0000-000000000000') $$, '42501', null,
  'other institution cannot enroll in a YorkU course');
set local request.jwt.claims = '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}';
select lives_ok($$ insert into public.courses (id, name, code) values ('cccccccc-0000-0000-0000-000000000000', 'Other', 'OTH 1') $$,
  'other-institution creator creates their own course');
select lives_ok($$ insert into public.resources (course_id, kind, title, url, storage_path) values ('cccccccc-0000-0000-0000-000000000000', 'syllabus', 'Stolen', 'https://x.test/r.pdf', '11111111-1111-1111-1111-111111111111/r.pdf') $$,
  'a resource row can name someone else''s file path');
select lives_ok($$ insert into public.assignments (course_id, title, due, storage_path) values ('cccccccc-0000-0000-0000-000000000000', 'Stolen', now(), '11111111-1111-1111-1111-111111111111/a.pdf') $$,
  'so can an assignment');
select is((select count(*)::int from storage.objects), 0, 'but that does not make the other creator''s file readable');
select throws_ok($$ insert into public.courses (name, code, institution) values ('Fake', 'FAKE 2', 'yorku') $$, '42501', null,
  'creator cannot create a course at another institution');
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';
select is((select array_agg(user_id::text) from public.creators), array['11111111-1111-1111-1111-111111111111'],
  'student sees only creators at their institution');
set local request.jwt.claims = '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}';
select is((select array_agg(user_id::text) from public.creators), array['55555555-5555-5555-5555-555555555555'],
  'other institution sees only its own creators');

-- Signed out
set local role anon;
select throws_ok($$ select count(*) from public.courses $$, '42501', null, 'signed-out visitors cannot read courses');
select throws_ok($$ insert into public.progress (assignment_id) values ('bbbbbbbb-0000-0000-0000-000000000000') $$, '42501', null,
  'signed-out visitors cannot write');

-- A creator removed from creators loses write access at once, even to the course they own
reset role;
delete from public.creators;
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
select throws_ok($$ insert into public.assignments (course_id, title, due) values ('aaaaaaaa-0000-0000-0000-000000000000', 'Late', now()) $$, '42501', null,
  'removed creator cannot add to their own course');
with u as (update public.courses set name = 'Late' returning 1) select is(count(*)::int, 0, 'removed creator cannot edit their own course') from u;

select * from finish();
rollback;
