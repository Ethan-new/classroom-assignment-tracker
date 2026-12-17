# I Hate eClass

Shared assignment calendar for YorkU courses. vinext (Next.js-style) on Cloudflare Workers, with Supabase for auth, data and files.

## Develop

1. `npm install`
2. `supabase start`, then copy `.env.example` to `.env.development.local` and fill in the local URL and publishable key it prints, plus the Turnstile test key named there.
3. `npm run dev`

`supabase db reset` wipes the local database and reloads `supabase/seed.sql`. Local emails arrive at http://127.0.0.1:54324.

Test accounts (local only), all with password `password123`:

| Email | Role |
| --- | --- |
| `prof.smith@yorku.ca` | Creator, owns 3 courses |
| `prof.lee@yorku.ca` | Creator, owns 3 courses |
| `student@yorku.ca` | Student, enrolled in 4 courses, some assignments done |

`npm test` runs the unit, save and database security tests. It needs `supabase start` and the seeded accounts above.

## Release

1. `npm test` (nothing runs the tests for you on push)
2. Push to `master`. Cloudflare builds the site, then runs `npm run deploy:ci`: new migrations go to the live database, then the site deploys. If a migration fails, the site isn't deployed.

The old site keeps running for a short time after a migration applies, so adding things is safe. To remove or rename a column, push the code that stops using it first, then the migration. Rolling back the site in Cloudflare doesn't undo a migration.

The build settings (Cloudflare dashboard > the Worker > Settings > Build) hold the variables from `.env.example` and the secret `SUPABASE_ACCESS_TOKEN`, a Supabase access token limited to this project. Deploys fail once it expires; replace it there.

To release by hand, with the production values in `.env.local`: `supabase db push --remote` (without `--remote` it targets the local database), then `npm run deploy`.

Don't run `supabase config push`: `config.toml` holds localhost URLs and a CAPTCHA test secret that lets everyone through, and would overwrite the live auth settings.

## Hosted auth settings (Supabase dashboard)

- "Confirm email" must stay on: it is what proves someone owns their YorkU address.
- CAPTCHA protection must stay on, with Turnstile and the widget's secret key: it stops scripts from sending sign-up and reset emails. Turn it on only after deploying a version that sends the token, or nobody can sign in.
- Email codes must stay at 8 digits and expire after 600 seconds: checking a code needs no CAPTCHA, so short or long-lived ones can be guessed.
- Site URL and redirect list: `https://ihateeclass.com`.
- The "Reset password" email template must include `{{ .Token }}`; the app asks for that code.
- The "Confirm signup" email template must include `{{ .Token }}` and no link: school mail scanners open links, which would confirm the account without its owner. Change it together with the deploy that asks for the code, or new users can't confirm.

## Add a school

Sign-ups are accepted only from listed email domains. To add one, run this in the Supabase SQL editor (the domain in lowercase):

```sql
insert into public.institution_domains (domain, institution) values ('example.edu', 'example');
```

## Approve a course creator

After they sign up and confirm their email, run this in the Supabase SQL editor:

```sql
insert into public.creators (user_id, name)
select id, 'Name shown on courses' from auth.users where email = 'person@yorku.ca' and email_confirmed_at is not null;
```

If it inserts 0 rows, they haven't confirmed their email yet.
