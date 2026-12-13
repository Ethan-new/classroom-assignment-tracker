-- Optional term (e.g. "Fall 2026"), so students can tell offerings of the same course apart.
alter table public.courses add column term text;
