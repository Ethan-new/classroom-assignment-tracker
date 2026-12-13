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

Builds read the production Supabase URL and key and the Turnstile site key from `.env.local`.

1. `npm test`
2. `supabase db push --remote` applies new migrations to the live database (without `--remote` it targets the local one).
3. `npm run deploy`

Don't run `supabase config push`: `config.toml` holds localhost URLs and a CAPTCHA test secret that lets everyone through, and would overwrite the live auth settings.

## Hosted auth settings (Supabase dashboard)

- "Confirm email" must stay on: it is what proves someone owns their YorkU address.
- CAPTCHA protection must stay on, with Turnstile and the widget's secret key: it stops scripts from sending sign-up and reset emails. Turn it on only after deploying a version that sends the token, or nobody can sign in.
- Site URL and redirect list: `https://ihateeclass.com`.
- The "Reset password" email template must include `{{ .Token }}`; the app asks for that code.
- The "Confirm signup" email template must include `{{ .Token }}` and no link: school mail scanners open links, which would confirm the account without its owner. Change it together with the deploy that asks for the code, or new users can't confirm.

## Approve a course creator

After they sign up and confirm their email, run this in the Supabase SQL editor:

```sql
insert into public.creators (user_id, name)
select id, 'Name shown on courses' from auth.users where email = 'person@yorku.ca' and email_confirmed_at is not null;
```

If it inserts 0 rows, they haven't confirmed their email yet.
