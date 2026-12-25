# Fieldbook

Landon's life insurance sales app: Today, Calls, Knock, People and Call Review, on iPhone (Capacitor, installed with SideStore), Windows (Electron) and the web, for a team of 1 to 20 agents who each see only their own clients, synced through Supabase + PowerSync. The plan is [PLAN.md](PLAN.md); the look is [design/DESIGN.md](design/DESIGN.md). Agents who just want to use it: [docs/HOW-TO-USE-FIELDBOOK.md](docs/HOW-TO-USE-FIELDBOOK.md).

**Package manager: npm** (workspaces). Node 22 or newer. Run everything from this folder.

```
packages/core     types, Drizzle schema, rules, seed data, PowerSync schema + Supabase connector (tested)
packages/connector the tools Claude, Gemini and Claude Code use, and both connectors (tested)
packages/ui       design tokens (CSS variables), base components, phone + desktop layouts
apps/ios          Capacitor 9 iPhone shell; plugins/foundation-models is a tiny local Swift plugin;
                  ios/App/FieldbookWidgets is the widget and live card, fed by ios/App/Shared
apps/desktop      Electron shell, with Call Review built in
apps/web          the web version: plain files for a free static host, works offline
backend/          Supabase migrations (row rules by owner), the online connector, PowerSync sync rules, setup steps
```

## Everyday commands

| What | Command |
|---|---|
| Install | `npm install` |
| All tests (rules, and light and dark contrast) | `npm test` |
| Type check everything | `npm run typecheck` |
| iPhone layout in a browser (port 5183) | `npm run dev:phone`, then open `http://localhost:5183/?frame` at 402 x 874 (add `&at=15:12` to hold the clock) |
| Windows layout in a browser (port 5184) | `npm run dev:desktop` |
| Web version | `npm run build:web` makes `apps/web/dist` (`npm run dev:web` for port 5185, without offline) |
| Look as someone else in the made-up team | add `?as=admin`, `?as=agent` or `?as=new` to the address |
| Windows app | `npm run build:desktop`, then `npm run desktop` |
| Try the apps signed in, on pretend accounts | `npm run stand-in`, then put the three lines it prints in `.env.local` and build. Take them out after |
| Rebuild both connectors (after changing `packages/connector` or `packages/core`; a test fails if you forget) | `npm run build:connector` |
| Sheet reading test (real sheets, this PC only) | `npm run build:desktop`, then `npm run lab -w @fieldbook/desktop` (add `-- --score` for numbers only) |
| Windows screenshot check | `npm run build:desktop`, then `npm run snapshot -w @fieldbook/desktop -- out.png` |

The iPhone app itself is built only on GitHub Actions (`.github/workflows/ios.yml`, macOS runner): it makes an unsigned `Fieldbook.ipa` and publishes it on the release named **latest**. `npx cap sync ios` fails on Windows at the symlink step (needs Developer Mode); CI runs it on the Mac, so that is fine.

## Rules for this repo

- **$0 to run.** Free tiers only, no card on file.
- **Prospect data never goes in git.** Seed data is fictional (made-up names, 251-555-01xx). Real sheet photos stay in `C:\Users\lando\FieldbookData`.
- **No secret keys anywhere in the repo or the app.** The app only gets the Supabase project URL and the publishable (anon) key, from `.env.local` (ignored) or GitHub repository *variables*. Never the secret/service_role key or a database password.
- **Ask Landon before** creating any account, the GitHub repo, every push, and any deploy.
- The repo is public for now (free Mac build minutes). Going private is **not done yet**: iPhone installs and over-the-air updates read the public release, so they have to move first. The steps, in order, are in [docs/GO-PRIVATE.md](docs/GO-PRIVATE.md). Don't flip the switch before them.

## Setup still waiting on Landon

- Accounts, sign-in emails, hosting and invites, in order (every migration is listed there): [backend/SETUP.md](backend/SETUP.md).
- Real driving times, optional: [docs/FIELD-SETUP.md](docs/FIELD-SETUP.md).
- Phone test (install, reminders, Apple's model, widgets, live card, who's calling, light and dark, the last polish): [docs/PHONE-TEST.md](docs/PHONE-TEST.md).
- Making the repo private later: [docs/GO-PRIVATE.md](docs/GO-PRIVATE.md).
