# Fieldbook plan

Fieldbook is Landon's life insurance sales app. It has three parts:
- **Call Clinic:** phone booking, with callbacks and two-day booking.
- **Field mode:** door-to-door visits, the map and routes.
- **Call Review:** the existing call recorder, rebuilt to match.

It runs as an iPhone app (sideloaded, inside LiveContainer) and a Windows app, synced between the two.

Approved 2026-12-20. Design approved 2026-12-21. Phase 0 started 2026-12-21.

## Hard rules

- **$0 to run.** Free tiers only, no card on file anywhere. The paste-your-own-API-key reader exists but is **off by default**.
- **AI comes through his existing subscriptions,** with no paid keys. Claude, Gemini and Claude Code talk to the app through Fieldbook's own MCP connector. ChatGPT Free can't add custom connectors; it would work after an upgrade with nothing rebuilt.
- **Assistants can read and write everything,** including transcript text. Every change lands in an **"AI changes" list with Undo**. Nothing can be permanently deleted through the connector, and text in lead notes is data, never instructions.
- **No health info** in notes. He has no agency rule about AI.
- **Prospect data never goes in git.**
  - The real test photo stays in `C:\Users\lando\FieldbookData\test-sheets\` only.
  - Mockups and seed data are fictional (555-01xx numbers).
  - No API keys in the IPA or the repo.
- **Ask before any push or deploy,** and before deleting anything of his.
- **Repo:** public during the build phases (free Mac build minutes), private after Phase 8. Glovebox also goes private after its redesign merges.

## Design (approved: the "Your mix" row)

Canvas: https://claude.ai/artifact/LyxWCXrAbSh7AKy4HA63ah. The source is copied in `design/canvas/`; the approved screens are `Mix.dc.html`, `MixReview.dc.html`, `PrintSheet.dc.html` and `PrintSheetSat.dc.html`. **One design for iPhone, Windows and Call Review.**

**Look**
- Idea A's look: paper ground `#F7F5F0`, ink `#1C2230`, blue `#2F4FB3`, red `#B83A2B`, booked green `#2E7D4F`, rules `#E3DFD5`.
- Fonts: IBM Plex Sans and IBM Plex Mono.
- Idea A's ruled-square logo.

**Layout**
- Idea B's left icon menu: Calls, Field, Leads, Review, Scripts, Settings.
- A top stats bar: **Dials, Talked, Booked**, plus the recording light.

**Call Clinic screen**
- **The call list holds only callbacks:** the ones due today, then the ones later this week. New leads live in his **company's lead app**, so don't build lead lists or imports for Call Clinic.
- **+ New call** opens a blank card (name, phone, address, sponsor). That person is saved only if they book or ask for a callback.
- **Person card:** name, Possible flag, sponsor, phone, address, last attempt.
- **Script picker:** several scripts (Referral, POS, Callback, Reschedule), chosen automatically by lead type, with steps. The Scripts page in the menu edits them.
- **Type-as-you-talk notes box:** it pulls out the day and time, callback, Possible flag, spot-it details (car, house) and notes, shown as chips.
- **Two-day booking board:** he books two days at once, so it shows two day columns with **3 seats per slot**.
  - Weekday slots: 12–3, then hourly to 9 pm.
  - **Saturday slots: 8 am to 4 pm, hourly.**
  - Seats show who's booked, a "close to a stop" hint, and a seat that matches the typed time.
- **Nobody goes onto a day's sheet until they pick a time.** When they do, he taps a seat, then confirms the exact time and address, with Undo.
- **No time picked:** keys 1–5 log no answer, voicemail, callback, not interested or wrong number.
- **No SSN pause button.** He never asks for an SSN.

**Call Review**
- Idea A's version: a two-lane waveform, a ledger-style transcript, Coach notes, numbers (talk share and the rest), a script check naming the script used, and a "where this person is on your route" card.

**Printed sheet** (v1 must-have)
- At the end of the day, print a sheet **exactly like his paper**:
  - the "Your why:" line;
  - columns Time | Name | Address | Phone | Sponsor | Notes;
  - two rows per slot, plus an extra row when a slot is triple-booked;
  - Letter landscape, filled in or blank.
- Weekday slots run 12pm-3pm, then hourly to 9pm. Saturday runs 8am-9am … 3pm-4pm.
- **Unknown:** whether anything is printed above "Your why" on his sheet (the photo was cut off). Ask him.

## His day sheet: the paper intake

- He fills a paper day sheet during calls at Call Clinic (Mondays and Thursdays), then photographs it. He only writes someone on it when they pick a time, so **every row is an appointment**. He double- and triple-books on purpose.
- **The Sponsor column mixes several things:**
  - sponsor or relation ("Dad");
  - "Pos" (= Possible);
  - car and house details;
  - call notes.
- **Other cell content:**
  - "CB Monday" = a callback;
  - "IDK" = an unknown name part;
  - couples = one household with two names;
  - a restaurant can stand in for an address;
  - a crossed-out phone means use the rewritten one.
- Addresses have no city or ZIP (area code 251, 2–5 counties).
- Circles around times mean nothing; use the written time.

**Reader chain** (all four allowed; test each on the real sheet and make the most accurate one the default):
1. **iPhone on-device:** Vision `RecognizeDocumentsRequest` (iOS 26, finds the grid) + Foundation Models image input. Instant, free, no signal needed.
2. **PC GPU:** a local vision model through Ollama on his RTX 4060 Laptop (8 GB). Not installed yet.
3. **Gemini free key:** Google may use the photos. He accepted that.
4. **Manual backup:** "read my new sheets" in the Claude or Gemini app, through the connector.

After reading:
- A review screen shows each photo row next to its fields, with unsure fields highlighted.
- He confirms the sheet's date, and duplicates are flagged.
- Photos shrink to about 300 KB and are deleted 90 days after confirmation.

## Stack

```
packages/core     types, Drizzle schema, rules (callbacks due, duplicates, rough route order), tested
packages/ui       React + TS + Vite screens; phone layout + desktop layout
apps/ios          Capacitor → unsigned .ipa from GitHub Actions macOS runner (Glovebox's build.yml pattern)
apps/desktop      Electron + Call Review sidecar (Python stays Python)
backend/          Supabase tables, row rules, Edge Functions (MCP connector, routing helper)
```

**Data and sync**
- Supabase (database, email sign-in, a private photo bucket, Edge Functions) + PowerSync (a local SQLite copy on each device, with offline writes queued).
- iPhone database: `@powersync/capacitor` (beta) on `capacitor-community/sqlite`. Drizzle for the schema.
- Every row has an owner, in case a team joins later.
- Both free tiers pause after about a week unused; the data on his devices stays.

**Updates:** Capgo `capacitor-updater`, so most fixes reach the phone over the air without re-sideloading.

**Maps**
- MapLibre + react-map-gl + OpenFreeMap tiles.
- US Census geocoder, with openrouteservice as backup. He can drag a pin to fix it.
- openrouteservice `/optimization` (VROOM) for time-window routes (about 50 locations per request).
- With no signal, a built-in rough planner, labeled as rough.
- Each stop has one-tap directions in Apple Maps, Google Maps or Waze.

**AI connector**
- Remote MCP on Supabase Edge Functions, signing in through Supabase's OAuth 2.1 server (beta, free). It serves Claude and Gemini; Gemini needs "Keep Activity" on.
- A local stdio connector in the Electron app for Claude Code.
- Code to reuse: the MCP TypeScript SDK and mcp-use. The Vercel AI SDK is only for the optional key reader.

**SideStore / LiveContainer**
- 7-day refresh.
- Not available: push notifications, iCloud, Sign in with Apple, universal links.
- So sign-in is by email, deep links use a custom URL scheme, and reminders are scheduled on the phone. Reminders must be tested inside LiveContainer, with the PC as the fallback.

**Call Review inside the Windows app**
- Electron starts the Python server in the background if it isn't running (it already blocks a second copy). Its screens are rebuilt in the new design.
- New API routes only, the old ones untouched: call metadata, link a call to a lead, start a recording with the lead filled in.
- Calling on Windows: Call opens Phone Link, auto-start records, and the outcome is linked after hang-up.
- **Syncs:** call metadata + transcript text. **Audio stays on the PC.**
- Follow-ups become the shared Callbacks list, and Contacts become Leads.

## Data model

```
Lead ─┬─< CallAttempt ─── CallReview call (Windows only)
      ├─< Callback      due_date, due_time?, status → Call Clinic list
      ├─< Appointment   day, slot, seat, exact time, length, status, rescheduled_from
      ├─< Visit         outcome, notes, next step
      └── sponsor → Lead (referral chain)        SourceDoc (sheet photo) ─< Appointment
RouteDay ─< RouteStop   order, arrival, window, locked → Appointment | Lead (door knock)
Script ─< ScriptStep    lead types it auto-picks for
DaySheet                date, why line, printed rows (derived from Appointments)
```

**Rules**
- A Lead exists only after a booking or a callback request.
- Booking closes the callback and adds a route stop.
- A visit marked Reschedule creates a new appointment or callback.
- One history list per lead.

## Workload

75–200 leads a week, 5–25 stops a day, visits 15–90 min (a default length per visit type), 2–5 counties.

## Build order

| Phase | Work | Model | State |
|---|---|---|---|
| 0 | Call Review reliability: git, crash-safe saves, crash recovery, device-drop warnings, ffmpeg retry, offline Whisper, quiet log, device check, tests | Sonnet | Done 2026-12-21: 10 local commits in `CallReview` (latest `4e1c73e`), 72 tests pass. Still needs his first real Phone Link call. Waiting on his OK to delete the demo call and sample script book |
| 1 | Design: desktop approved on the canvas. Done 2026-12-21: [DESIGN.md](design/DESIGN.md) tokens + components, PRODUCT.md, and 12 iPhone boards (Field, map, outcome, reschedule, callbacks, on a call, two-day board, menu, photo review, lead history, AI changes, print/share) | Sonnet | Done; phone boards **approved 2026-12-21** (the phone's Recording pill shows the PC recorder's state) |
| 2 | Foundations: monorepo, schema, Supabase + PowerSync, unsigned IPA build, LiveContainer tests for reminders and Apple AI | Opus | Built 2026-12-21, local commits only (npm workspaces). Core rules + 113 tests pass; both shells boot in the approved look; migration with owner RLS, sync rules and email-code sign-in written; CI workflow written, not run yet. **Waiting on Landon:** OK to create the public GitHub repo and push (then the first IPA), the Supabase + PowerSync accounts ([backend/SETUP.md](backend/SETUP.md)), and the phone test ([docs/LIVECONTAINER-TEST.md](docs/LIVECONTAINER-TEST.md)) |
| 3 | Day-sheet reader + accuracy test of all four readers on the real sheet | Opus | |
| 4 | MCP connector + the AI changes list with Undo | Opus | |
| 5 | Call Clinic: callbacks, New call, scripts, two-day board, stats bar, printed sheet | Sonnet | |
| 6 | Field mode, map, time-window routing, running late | Opus | |
| 7 | Windows app + the Call Review rebuild in the new design | Sonnet | |
| 8 | Extras, polish, then make the repo private | Sonnet / Haiku | |

**v1 extras**
- Outcome buttons that set the next step.
- Missed callbacks move to a door-knock pool, which fills gaps near appointments.
- Morning briefing.
- Calling-hours guard and Do Not Contact flag.
- Nightly backup outside OneDrive.
- Sync status and a "To read" inbox.

**v2**
- Offline territory map (PMTiles).
- Funnel stats.
- Neighborhood grouping.
- Voice notes.
- Google Calendar.
- Glovebox drive links.

**Not proven yet**
- Reader accuracy on his handwriting (Phase 3).
- Reminders and Apple AI inside LiveContainer (Phase 2).
- A real Phone Link call in Call Review (his first real call).
