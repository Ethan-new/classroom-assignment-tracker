-- The email's domain decides a user's institution, and only at sign-up. Supabase Auth has no setting to turn email changes
-- off, so block them here: email_change holds a requested new address, email the confirmed one.
create function public.block_email_change() returns trigger
  language plpgsql set search_path = ''
as $$ begin
    if new.email is distinct from old.email then
      raise exception 'Email addresses cannot be changed' using errcode = '42501';
    end if;
    -- Drop a request without an error: Auth has already sent its emails, and a rollback would reset the resend cooldown.
    new.email_change := '';
    return new;
  end $$;
create trigger block_email_change before update on auth.users for each row
  when (new.email is distinct from old.email or (new.email_change <> '' and new.email_change is distinct from old.email_change))
  execute function public.block_email_change();
revoke execute on function public.block_email_change() from public, anon, authenticated;
