# Setup: everything Landon does, in order

Do the steps from top to bottom. The order matters: skipping ahead can let a stranger in, or lock you out. Steps 1 to 6 take about an hour and a half. Every service here is free and none of them asks for a card on these plans. If one ever does, stop and tell Claude.

**Never send Claude a password or a secret key.** You type those yourself, only into the website that asks.

| | What | When |
|---|---|---|
| 1 | Supabase: the database and sign-in | First |
| 2 | A free mail sender, so the 6-digit codes reach people | Before anyone signs in |
| 3 | Make yourself the admin | Before anyone signs in |
| 4 | PowerSync: a copy on every device | After 3 |
| 5 | Send Claude three addresses, then the first real run | After 4 |
| 6 | Put the web version online | After 5 |
| 7 | Let Claude and Gemini in | After 6 |
| 8 | Invite your team | After 7 |
| 9 | Real driving times (optional) | Any time after 6 |
| 10 | When Claude gives you a new version | Whenever it happens |

## 1. Supabase (database, sign-in, photos)

1. Go to supabase.com and sign in with GitHub or email. Plan: **Free**.
2. **New project**: name `fieldbook`, region **East US (North Virginia)**. Make up a strong database password and keep it in your password manager.
3. Open **SQL Editor > New query**. Paste all of the first file below and press **Run**. It should say "Success. No rows returned". Then do the next one, in this exact order. They are in `backend/supabase/migrations`. There are 14 files in all. Never edit one that has been run, and never run one twice: a new change always comes as a new file with a higher number.
   1. `20261221000000_foundations.sql`
   2. `20261222000000_knock_sales_facts.sql`
   3. `20261223000000_sheet_reader.sql`
   4. `20261224000000_do_not_call.sql`
   5. `20261225000000_ai_changes.sql`
   6. `20261226000000_chatgpt.sql`
   7. `20261226000100_settings.sql`
   8. `20261227000000_team.sql`

   **Added later.** Run these too, after the eight above, in this order. If you did the eight on an earlier day, you only need the ones you haven't run yet.

   9. `20261228000000_sync.sql` (changes from your devices go in all or nothing, and the later edit wins)
   10. `20261230000000_field.sql` (routes, forms and what each visit led to)
   11. `20261232000000_call_reviews.sql` (your calls and transcripts, without the audio)
   12. `20261233000000_knock_history.sql` (each knock on a door is remembered, doors and apartments can be taken off the list, and "not the same person" is remembered)
   13. `20261234000000_called_before.sql` (every number you call is remembered, also people who never booked; private to you)
   14. `20261235000000_team_where.sql` (the admin's team switches and starter pack save on Supabase)
   15. `20261236000000_texts.sql` (texts to send: which are approved and which went, first draft dates, and the private link for the iPhone Shortcut)
4. New query: paste `backend/setup/powersync_role.sql`, replace `CHANGE_ME` with a second long password (keep it in your password manager too), and **Run**. Don't save that change in the project folder.
5. **Authentication > Auth Hooks**. Add the **Before User Created** hook, type **Postgres**, schema `public`, function `hook_only_invited`. Turn it on.
6. **Authentication > Sign In / Providers**: turn **on** "Allow new users to sign up". This is safe because of steps 3 and 5: an email that wasn't invited is refused, and the database refuses it a second time even if the hook is ever off.
7. Same page, **Email**: keep it on, and turn **on** "Confirm email". Set the code to **6** digits and to run out after **600** seconds.
8. **Authentication > Email Templates**. Do the same thing to **two** of them, **Confirm sign up** and **Magic link**: subject `Your Fieldbook code`, and the body is everything in `backend/supabase/templates/sign-in-code.html`. A new person gets the first one and everyone else gets the second.

## 2. The mail sender

Supabase's own email only reaches you, and only 2 an hour, so codes need a sender of their own.

**If you don't own a web address (like yourname.com): a new Gmail account.** Make one just for this, not your own, because its password goes into Supabase.

1. Make the Gmail account, for example one with "fieldbook" in it.
2. In its Google Account, open **Security** and turn on **2-Step Verification**.
3. Search the account settings for **App passwords** and make one called `Supabase`. Google shows 16 letters, once.
4. In Supabase: **Authentication > Emails > SMTP Settings**, turn on custom SMTP. Sender email: the new address. Sender name: `Fieldbook`. Host `smtp.gmail.com`, port `587`, username: the new address, password: the 16 letters without spaces. Save.

**If you own a web address: Resend** (resend.com). Free: 100 emails a day, 3,000 a month (checked December 2026). Add your address there, copy the records it shows to wherever you bought it, wait for **Verified**, make an API key that can only send, and put the SMTP details Resend shows into the same Supabase page.

Brevo (300 a day, free) also works without a web address, but it changes the "from" address when the sender is a Gmail one, and those land in spam more often. Use it only if Google won't give you an app password.

5. **Authentication > Rate Limits**: emails are held to 30 an hour once your own sender is on. That is plenty for 20 people.
6. Codes in spam on the first try is normal with a new address. Tell people to look there and mark it "not spam".

## 3. Make yourself the admin

1. **SQL Editor > New query**. Paste `backend/setup/first_admin.sql`, put your own email and name in, and **Run**. It answers "Sign in to Fieldbook with that email and you are the admin."
2. That is good for 14 days. If you take longer, run it again.
3. Don't add yourself or anyone else by hand under **Authentication > Users**. Invites come from the app.

## 4. PowerSync (a copy on every device, so it works with no signal)

1. Go to powersync.com and sign up. Plan: **Free**.
2. **Create instance**: name `fieldbook`, same US region.
3. **Database connection**: choose Supabase. The host, port and database name are in Supabase under **Connect**. User `powersync_role`, password: the one from step 1.4. Save. It should say connected.
4. **Client auth**: turn on **Use Supabase Auth**. Paste the Supabase project address if it asks. Leave the JWT secret empty if it offers JWKS.
5. **Sync Rules**: replace the example with all of `backend/powersync/sync-rules.yaml`, press **Validate**, then **Deploy**.

## 5. Send Claude three things

- Supabase **Project URL** (Project Settings > API Keys)
- Supabase **publishable key** (starts `sb_publishable_`)
- PowerSync **instance URL** (ends in `.powersync.journeyapps.com`)

These three are made to be public. The `secret` or `service_role` key is not. Fieldbook never needs it, so never copy it anywhere.

Claude puts them in the apps and builds them again. From then on Fieldbook opens on a sign-in page, with no made-up people in it. Without all three it stays on made-up people, says **Practice people** at the top, and forgets changes when it closes.

### The first real run (about 20 minutes)

Sync is built and tested against pretend accounts on this PC. Only yours can prove the real thing, so do this before you put a real client in or invite anyone. Use a made-up person, like "Test Person", with the number 251-555-0100.

1. Open Fieldbook on the PC and sign in with your email. The code should come within a minute or two. Look in spam.
2. Go through the first steps. The pill at the top should end on **Saved**.
3. **Calls > New call**: type Test Person and the number, and set a callback for next week. In Supabase, open **Table Editor > leads**: they should be there.
4. Sign in on your phone with the same email. Test Person should show up within a minute.
5. Put the phone in airplane mode and change their address. The pill says **Offline, 1 waiting**. Close the app all the way and open it again: the change should still be there.
6. Turn the signal back on. It should say **Saved**, and the PC should show the new address.
7. Add a day sheet photo on the phone. It should show on the PC.
8. In **More > Sync and account**, sign out on the phone. It should go back to the sign-in page with nobody on it. Sign in again: everything comes back.
9. Finish Test Person's callback. If you want them off your lists, ask Claude Code to hide Test Person. Now it is ready for real clients.

If a step does something else, stop there and tell Claude which one and what the screen said.

**What only the real accounts can show:** that the emails arrive, that PowerSync takes the rules and connects to Supabase, how fast changes travel, how the iPhone app keeps its copy (it has never been on a real iPhone), and what a paused account really answers.

## 6. The web version

It is a folder of plain files. Cloudflare Pages hosts it free, with no limit on visits, and its terms allow business use (checked December 2026; their agreement changes on January 15, 2027, so ask Claude to look again if you do this after that).

1. Ask Claude to run `npm run build:web`. It makes the folder `apps/web/dist`. No client data is ever in it.
2. Go to dash.cloudflare.com and make a free account. You don't need to buy or move a web address.
3. **Workers & Pages > Create > Pages > Upload assets** (it may say "Drag and drop your files"). Pick a name. The address becomes `that-name.pages.dev` and can't be changed later, so pick one you like. Leave your company's name out of it.
4. Drag in the `dist` folder and press **Deploy**.
5. Open the address on your phone. Later versions go in the same way: the project, then **Create deployment**.

Anyone who finds the address sees only a sign-in or the made-up people. They can't get an account.

## 7. Let Claude and Gemini in

Claude Code on this PC doesn't need any of this: see the end of this page.

**Turn on sign-in for AI apps, in Supabase**

1. **Project Settings > JWT Keys**. The key in use should say **ES256** or RS256. If it says HS256 or "legacy", follow the page's own steps to move to the new keys first.
2. **Authentication > URL Configuration**. Set **Site URL** to your web version's address from part 6, like `https://that-name.pages.dev`, and save. The page that asks "Let Claude into your Fieldbook?" lives there, so every agent can use it from any device. (Without a web version, use `http://localhost:5186`. Then it only works on a PC while the Fieldbook Windows app is open.)
3. **Authentication > OAuth Server**. Turn it on. Set the **authorization path** to `/oauth/consent`. Turn on **dynamic client registration**. Save.

**Put the connector online**

4. **Edge Functions > Deploy a new function > Via Editor**. Name it exactly `fieldbook`. Delete the example, paste all of `backend/supabase/functions/fieldbook/index.ts`, and press **Deploy function**.
5. Open its settings and turn **off** the switch that verifies the JWT ("Verify JWT" or "Enforce JWT verification"). This is safe: the connector checks every sign-in itself. With the switch on, Claude never finds out where to sign in.
6. The connector's address is your Project URL with `/functions/v1/fieldbook` on the end.

**Add it to Claude** (each agent does this for themselves; Claude's free plan allows one custom connector)

7. Go to `claude.ai/customize/connectors`. Press **+ Add**, then **Add custom connector**. Paste the address from step 6 and press **Continue**.
8. Name it `Fieldbook`. Sign-in method: **OAuth**. Press **Add**, then **Connect** if it asks.
9. The Fieldbook page opens. Type your email, then the 6-digit code. Check that it says **Claude** and **claude.ai**, then press **Allow Claude**.
10. Try it: ask "Who is on my board in Fieldbook?" It works in the Claude phone app too.

**Add it to Gemini**

Google allows this only for people 18 or older, in the US, in English, on a personal account with **Keep Activity** on. It may not show up on a free Gemini plan. If you can't find it, nothing is broken: keep using copy and paste.

11. Go to `gemini.google.com`, then **Settings > Connected Apps > Custom apps**, and press **Add a custom app** (or **+ Custom**).
12. Paste the address from step 6, press **Next**, and sign in the same way. Check that it says **Gemini**, then press **Allow Gemini**.
13. If the page says **Fieldbook doesn't know this app**, press **Don't allow** and tell Claude the address it shows. Google doesn't publish it, so ours could be wrong.

An AI app only ever sees the clients of the person who let it in. It can't touch the team, invites, roles, hand-offs, settings, or anything about locks and backups.

**To cut one off:** remove it in Claude or Gemini. Signing out your other devices (More, Lock and devices) cuts it off too.

## 8. Invite your team

1. In Fieldbook, sign in with the email from part 3. **More > Admin** is there now. Only you have it.
2. Open **Starter pack** and press **Use my own**, or write one. New agents get their own copy of it.
3. **Invite an agent**: name and email. Fieldbook doesn't send anything. It writes the message, with your web address in it, and you send it yourself.
4. They open the address, sign in with that email, and get a short walkthrough. The invite lasts 14 days.
5. For the iPhone app, they install the `.ipa` with SideStore on their own Apple ID. Most people will be happier with the web version, because SideStore has to be renewed every 7 days.

**When someone leaves:** remove them on the Admin page. Their access stops right away. Their clients are kept, and you can hand them to another agent by number, without seeing who they are, or take them over yourself. Then they are your clients and you see everything on them. Either one can be taken back within 30 days, and it goes in your Admin history. **Never delete a person under Authentication > Users in Supabase.** It refuses while they still have clients, but without any, everything else of theirs would go for good.

## 9. Real driving times (optional)

Without this, the day shows "rough" drive times worked out from distance, and everything else works. To turn real times on (free, no card), follow `docs/FIELD-SETUP.md`: it is one free key from openrouteservice and one more function in Supabase, named `route`.

## 9b. Sending texts all at once (optional)

Without this, each text is one tap in Messages, and everything else works. To let an iPhone Shortcut send the ones you approved, from your own number and free:

1. Run `20261236000000_texts.sql` and update the sync rules (part 10, steps 1 and 2).
2. **Edge Functions > Deploy a new function > Via Editor**. Name it exactly `texts`. Paste all of `backend/supabase/functions/texts/index.ts` and press **Deploy function**.
3. Turn **off** "Verify JWT" for it. A Shortcut can't sign in. The long private link each agent makes is what lets it in, it only gives out texts they approved, and a new link ends the old one.
4. In Fieldbook: **More > Texts > Send them all at once: set it up**. It gives you the link and the steps for the Shortcut. Try it on your own number first.

## 10. When Claude gives you a new version

Each time a new version comes with changes under `backend/`, do these three things, in this order, and skip the ones the message doesn't mention:

1. **New migration files** (a file in `backend/supabase/migrations` with a number higher than the last one you ran): run them in SQL Editor, in number order, once each. Add them to the list in part 1.
2. **Sync rules** changed (`backend/powersync/sync-rules.yaml`): in PowerSync, replace the rules with the new file, press **Validate**, then **Deploy**.
3. **Functions changed** (`fieldbook/index.ts`, `route/index.ts` or `texts/index.ts` in `backend/supabase/functions`): in Supabase, open **Edge Functions**, open the function, paste the whole new file over the old one and **Deploy**. "Verify JWT" must stay **off** for all of them.

Then put up the new web version (part 6). The iPhone app updates itself when only the screens changed: it downloads the new version while open and switches the next time it is opened (More > This device > App updates shows where it is). A new `.ipa` is needed only when Claude says the phone part changed.

## Good to know

- **Who can see what.** In Fieldbook nobody sees another agent's clients, you included, while that agent is on the team. Once you remove someone you can take over their clients, and the invite message tells people so. You also own the Supabase project, and whoever owns it can open the database on Supabase's own website and read everything in it. Fieldbook can't prevent that, and your team should hear it from you. Protect that login with 2-factor.
- **The free database holds 500 MB** and has no backups, so each agent's own device makes them. The Windows app does it every night it is on, into **Fieldbook Backups** in your user folder, not in OneDrive. The iPhone app does it on the days it is opened. The web version only does it when you press the button.
- **A backup file is not locked.** Anyone who can open that PC can read it. Keep a Windows password on it.
- **Someone you removed** can't reach the account any more. Their phone drops its copy the next time it has a signal, and any backup or spreadsheet they saved earlier is still theirs.
- **Free projects pause after about a week with no use.** Nothing is lost. Fieldbook keeps working on each device, says **The account is paused**, and holds your changes. Open supabase.com, open the project and press **Restore**. If PowerSync says its instance is asleep, wake it at dashboard.powersync.com. The devices carry on by themselves.
- **Day sheet photos** go to your account's private photo storage. 90 days after you add the people on a sheet, its photo is deleted there and on every device. That happens when one of that agent's devices is opened, so a removed agent's photos stay until you delete them in Supabase under **Storage > sheet-photos**.
- **The same person changed on two devices with no signal:** both changes are kept. If it was the same detail, the later one wins. If two people end up in one seat, both stay on that day at their time, and one of them shows without a seat and a note about it.
- **A change the account turns down** isn't lost. It waits in **More > Sync and account** with the reason, and you pick **Try again** or **Let it go**. The rest carries on without it.

## Claude Code on this PC (works now, no accounts)

The `claude` command isn't installed on this PC, so the easy way is to tell Claude Code: **"Connect Claude Code to Fieldbook."** It adds this to `mcpServers` in `.claude.json` in your user folder:

```json
"fieldbook": {
  "type": "stdio",
  "command": "node",
  "args": ["C:\\Users\\lando\\OneDrive\\Desktop\\Claude\\fieldbook\\apps\\desktop\\connector\\fieldbook-connector.mjs"]
}
```

Then open Fieldbook and start a new Claude Code session. It only works while Fieldbook is open and unlocked. To remove it, ask Claude Code to take that entry out.
