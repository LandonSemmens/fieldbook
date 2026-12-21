# Fieldbook

Landon's life insurance sales app: Call Clinic, Field mode and Call Review, on iPhone (Capacitor, sideloaded into LiveContainer) and Windows (Electron), synced through Supabase + PowerSync. The plan is [PLAN.md](PLAN.md); the look is [design/DESIGN.md](design/DESIGN.md).

**Package manager: npm** (workspaces). Node 22 or newer. Run everything from this folder.

```
packages/core     types, Drizzle schema, rules, seed data, PowerSync schema + Supabase connector (tested)
packages/ui       design tokens (CSS variables), base components, phone + desktop layouts
apps/ios          Capacitor 9 iPhone shell; plugins/foundation-models is a tiny local Swift plugin
apps/desktop      Electron shell (Call Review joins in Phase 7)
backend/          Supabase migration (row rules by owner), PowerSync sync rules, setup steps
```

## Everyday commands

| What | Command |
|---|---|
| Install | `npm install` |
| Core tests | `npm test` |
| Type check everything | `npm run typecheck` |
| iPhone layout in a browser (port 5183) | `npm run dev:phone`, then open `http://localhost:5183/?frame` at 402 x 874 |
| Windows layout in a browser (port 5184) | `npm run dev:desktop` |
| Windows app | `npm run build:desktop`, then `npm run desktop` |
| Windows screenshot check | `npm run build:desktop`, then `npm run snapshot -w @fieldbook/desktop -- out.png` |

The iPhone app itself is built only on GitHub Actions (`.github/workflows/ios.yml`, macOS runner): it makes an unsigned `Fieldbook.ipa` and publishes it on the release named **latest**. `npx cap sync ios` fails on Windows at the symlink step (needs Developer Mode); CI runs it on the Mac, so that is fine.

## Rules for this repo

- **$0 to run.** Free tiers only, no card on file.
- **Prospect data never goes in git.** Seed data is fictional (made-up names, 251-555-01xx). Real sheet photos stay in `C:\Users\lando\FieldbookData`.
- **No secret keys anywhere in the repo or the app.** The app only gets the Supabase project URL and the publishable (anon) key, from `.env.local` (ignored) or GitHub repository *variables*. Never the secret/service_role key or a database password.
- **Ask Landon before** creating any account, the GitHub repo, every push, and any deploy.
- The repo is public during the build phases (free Mac minutes) and goes private after Phase 8. Over-the-air updates read the public release, so they move somewhere else before that.

## Setup still waiting on Landon

- Supabase + PowerSync accounts: [backend/SETUP.md](backend/SETUP.md).
- Phone test inside LiveContainer: [docs/LIVECONTAINER-TEST.md](docs/LIVECONTAINER-TEST.md).
