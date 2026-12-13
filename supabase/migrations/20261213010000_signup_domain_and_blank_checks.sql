-- Use the text after the LAST "@": a quoted local part such as "a@yorku.ca@"@evil.com must not pass as YorkU.
create or replace function public.assign_institution() returns trigger
  language plpgsql security definer set search_path = ''
as $$
  declare inst text;
  begin
    select institution into inst from public.institution_domains where domain = lower(split_part(new.email, '@', -1));
    if inst is null then
      raise exception 'Sign up with your school email' using errcode = '42501';
    end if;
    insert into public.members (user_id, institution) values (new.id, inst);
    return new;
  end $$;

-- A blank one would be an unlabelled item on the calendar.
alter table public.assignments add check (length(trim(title)) > 0);
alter table public.notes add check (length(trim(text)) > 0);
