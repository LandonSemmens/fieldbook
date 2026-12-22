# Backend setup (Landon does this; about 20 minutes, then about 15 more for Claude and Gemini)

Both services are free with no card. Neither asks for one on these plans; if either ever does, stop and tell Claude.

## 1. Supabase (database, sign-in, photo storage)

1. Go to supabase.com, **Sign in with GitHub** (or email). Plan: **Free**.
2. **New project**: name `fieldbook`, region **East US (North Virginia)**, make up a strong database password and keep it in your password manager. Don't send it to Claude.
3. When it's ready, open **SQL Editor > New query**, paste all of `backend/supabase/migrations/20261221000000_foundations.sql`, and **Run**. It should end with "Success. No rows returned". Then do the same with `backend/supabase/migrations/20261222000000_knock_sales_facts.sql` (doors, sales, facts, messages), `20261223000000_sheet_reader.sql`, `20261224000000_do_not_call.sql` and `20261225000000_ai_changes.sql` in the same folder. The order matters.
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

## 4. Let Claude and Gemini in (after parts 1 to 3 work)

Do this at the PC. Claude Code on this PC doesn't need any of it: see part 5.

**Turn on sign-in for AI apps, in Supabase**

1. **Project Settings > JWT Keys**. The key in use should say **ES256** (or RS256). If it says HS256 or "legacy", follow the page's own steps to move to the new signing keys first. AI sign-in doesn't work with the old kind.
2. **Authentication > URL Configuration**. Set **Site URL** to `http://localhost:5186` and save.
3. **Authentication > OAuth Server**. Turn it on. Set the **authorization path** to `/oauth/consent`. Turn on **dynamic client registration** (it lets Claude and Gemini introduce themselves). Save.

**Put the connector online**

4. **Edge Functions > Deploy a new function > Via Editor**. Name it exactly `fieldbook`. Delete the example, paste all of `backend/supabase/functions/fieldbook/index.ts`, and press **Deploy function**.
5. Open the new function's settings and turn **off** the switch that verifies the JWT (it may be called "Verify JWT" or "Enforce JWT verification"). This is safe: the connector checks every sign-in itself. With the switch on, Claude never finds out where to sign in.
6. Your connector's address is your Project URL with `/functions/v1/fieldbook` on the end, like `https://abcdefgh.supabase.co/functions/v1/fieldbook`.

**Get the PC ready**

7. Tell Claude Code parts 1 to 6 are done. It rebuilds the Windows app with your three public values. Open Fieldbook and leave it open: the "Let Claude into your Fieldbook?" page only works on this PC, while Fieldbook is open. You need it once for each app.

**Add it to Claude** (the free plan allows one custom connector, so this would be the one)

8. On this PC, go to `claude.ai/customize/connectors`. Press **+ Add**, then **Add custom connector**. Paste the address from step 6 and press **Continue**.
9. Name it `Fieldbook`. Sign-in method: **OAuth**. Press **Add**, then **Connect** if it asks.
10. The Fieldbook page opens. Type your email, then the 6-digit code from the email. Check that it says **Claude** and **claude.ai**, then press **Allow Claude**.
11. Try it: ask Claude "Who is on my board in Fieldbook?" It now works in the Claude phone app too.

**Add it to Gemini**

Google allows this only for people 18 or older, in the US, in English, on a personal Google account with **Keep Activity** on. It may not show up on a free Gemini plan. If you can't find it, nothing is broken: keep using copy and paste for sheets.

12. On this PC, go to `gemini.google.com`, then **Settings > Connected Apps > Custom apps**, and press **Add a custom app** (or **+ Custom**).
13. Paste the address from step 6, press **Next**, and sign in the same way. Check that it says **Gemini**, then press **Allow Gemini**.
14. Gemini asks you to confirm each change it makes. It can't use Fieldbook in a Temporary Chat.
15. If the page says **Fieldbook doesn't know this app**, press **Don't allow**, and tell Claude Code the address it shows. Google doesn't publish the address it uses, so ours could be wrong.

**To cut one off:** remove it in Claude or Gemini, and also delete it in Supabase under **Authentication > OAuth Apps**.

## 5. Claude Code on this PC (works now, no accounts)

The `claude` command isn't installed on this PC, so the easy way is to tell Claude Code: **"Connect Claude Code to Fieldbook."** It adds this entry to `mcpServers` in `.claude.json` in your user folder:

```json
"fieldbook": {
  "type": "stdio",
  "command": "node",
  "args": ["C:\\Users\\lando\\OneDrive\\Desktop\\Claude\\fieldbook\\apps\\desktop\\connector\\fieldbook-connector.mjs"]
}
```

Then open Fieldbook and start a new Claude Code session. It only works while Fieldbook is open. Until sync is set up, the app shows made-up people and forgets every change when it closes.

To remove it, ask Claude Code to take that entry out.

## Good to know

- Free projects pause after about a week with no use. Your data stays on your phone and PC; open the Supabase dashboard and press **Restore** to wake it.
- Row-level security: every table only shows rows whose owner is the signed-in user. Signed-out visitors get nothing.
