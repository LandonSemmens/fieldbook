# Backend setup (Landon does this; about 20 minutes)

Both services are free with no card. Neither asks for one on these plans; if either ever does, stop and tell Claude.

## 1. Supabase (database, sign-in, photo storage)

1. Go to supabase.com, **Sign in with GitHub** (or email). Plan: **Free**.
2. **New project**: name `fieldbook`, region **East US (North Virginia)**, make up a strong database password and keep it in your password manager. Don't send it to Claude.
3. When it's ready, open **SQL Editor > New query**, paste all of `backend/supabase/migrations/20261221000000_foundations.sql`, and **Run**. It should end with "Success. No rows returned". Then do the same with `backend/supabase/migrations/20261222000000_knock_sales_facts.sql` (doors, sales, facts, messages), `20261223000000_sheet_reader.sql` and `20261224000000_do_not_call.sql` in the same folder. The order matters.
4. Same place, new query: paste `backend/setup/powersync_role.sql`, replace `CHANGE_ME` with a second long password (also keep it in your password manager), **Run**. Don't save that edit in the repo.
5. **Authentication > Sign In / Providers > Email**: keep Email on, turn **off** "Allow new users to sign up" (the app never creates accounts), and **off** "Confirm email".
6. **Authentication > Email Templates > Magic Link**: subject `Your Fieldbook code`, body = the contents of `backend/supabase/templates/sign-in-code.html` (it sends a 6-digit code instead of a link).
7. **Authentication > Users > Add user > Create new user**: your email, any password, tick **Auto Confirm User**.
8. **Project Settings > API Keys**: copy the **Project URL** and the **publishable key** (starts `sb_publishable_`, or the legacy `anon` key). These two are safe to share with Claude. **Never** copy the `secret` / `service_role` key anywhere.

## 2. PowerSync (keeps a copy on each device, works offline)

1. Go to powersync.com, sign up. Plan: **Free**.
2. **Create instance**: name `fieldbook`, same US region.
3. **Database connection**: choose Supabase. Host, port and database name are in Supabase under **Connect > Session pooler / direct connection**. User `powersync_role`, password = the one from step 1.4. Save; it should say connected.
4. **Client auth**: turn on **Use Supabase Auth** (paste the Supabase project URL if it asks; leave the JWT secret empty if it offers the JWKS option).
5. **Sync Rules**: replace the example with all of `backend/powersync/sync-rules.yaml`, **Validate**, **Deploy**.
6. Copy the **instance URL** (ends in `.powersync.journeyapps.com`). Safe to share.

## 3. Send Claude three things

- Supabase **Project URL**
- Supabase **publishable key**
- PowerSync **instance URL**

Claude puts them in `.env.local` (not in git) and, once the GitHub repo exists and you OK it, in the repo's Actions **variables** `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `POWERSYNC_URL`.

## Good to know

- Free projects pause after about a week with no use. Your data stays on your phone and PC; open the Supabase dashboard and press **Restore** to wake it.
- Row-level security: every table only shows rows whose owner is the signed-in user. Signed-out visitors get nothing.
