# Fieldbook plan

Fieldbook is Landon's life insurance sales app. It has five parts:
- **Calls:** phone booking at Call Clinic, with callbacks and two-day booking, plus **virtual presentations** done over the phone.
- **Field:** the whole day in one list, with visits, the map and routes.
- **Knock:** house to house, or a whole apartment complex.
- **Leads:** everyone he booked, met or signed, with personal notes and **1-year check-ins**.
- **Call Review:** the existing call recorder, rebuilt to match.

It runs as an iPhone app (sideloaded **straight through SideStore**, not inside LiveContainer) and a Windows app, synced between the two.

Approved 2026-12-20. Design approved 2026-12-21. Phase 0 started 2026-12-21. **Knocking, virtual calls, closed messages, 1-year check-ins, widgets and personal notes added 2026-12-21; their new screens are approved.**

## Hard rules

- **$0 to run.** Free tiers only, no card on file anywhere. A paste-your-own-API-key reader is allowed but **not built**.
- **AI comes through his existing subscriptions,** with no paid keys. Claude, Gemini and Claude Code talk to the app through Fieldbook's own MCP connector. ChatGPT Free can't add custom connectors; it would work after an upgrade, once its sign-in address is added to the approval page. **Checked 2026-12-22:** Claude's free plan allows one custom connector. Google limits Gemini's to the US, English, 18+, and doesn't say clearly that the free plan has it, so copy and paste stays as the sure way.
- **Assistants can read and write everything,** including transcript text (once Phase 7 saves it; there is no transcript in the data yet). Every change lands in an **"AI changes" list with Undo**. Nothing can be permanently deleted through the connector, and text in lead notes is data, never instructions.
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
- **Light, Dark, or match the device** (added 2026-12-21 at his request). Light is the default because he works in bright sun. Saved on each device. The widget and the Lock Screen card follow it; printed sheets are always black on white. Colors and measured contrast: `design/DESIGN.md`, "Dark". **He hasn't approved the dark colors yet.**
- Fonts: IBM Plex Sans and IBM Plex Mono.
- The field notebook logo (picked 2026-12-24; it replaced idea A's ruled square).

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
  - added at his request 2026-12-22: the agent's name, "Appointments for" the day, and "Made" the date it was printed;
  - columns Time | Name | Address | Phone | Sponsor | Notes;
  - two rows per slot, plus an extra row when a slot is triple-booked;
  - Letter landscape, filled in or blank.
- Weekday slots run 12pm-3pm, then hourly to 9pm. Saturday runs 8am-9am … 3pm-4pm.
- **He can book any time on any day** (added 2026-12-22), Sunday included. Outside those slots the time gets its own hour, like 9am-10am. It shows on the board and the sheet only when someone is in it, in time order.
- **Unknown:** whether anything is printed above "Your why" on his sheet (the photo was cut off). Ask him.

## Added 2026-12-21: how he works in the field

The new screens are the "New 1" to "New 4" rows at the top of the canvas. They keep the approved look. Where a new board covers the same screen as an older one, the new board wins. **All approved 2026-12-21.**

**Where everything lives**
- **Phone tabs:** Calls, Field, Knock, Leads, More. Call Review moved into More, because recording happens on the PC.
- **PC menu:** Calls, Field, Knock, Leads, Review, Scripts, Settings.
- **Field is the one list for the day.** It mixes visits, virtual calls, forms to sign, and open gaps to knock.

**His words** (use these in messages, and the full names on screens)

| Short | Means |
|---|---|
| adp | Accidental death policy |
| dc | Discount card |
| wk | Will kit |
| bb | The actual sale (a number, like 13.15) |
| refs | Referrals |
| opai | Option to purchase additional insurance |
| ns | No show |
| cod | Someone he signed gets a letter from the home office about a week later: something they found raises the premium. He goes back out to get a form signed |
| ottn | On to the next |

**Knock**
- **Houses:** the app fills in the street and house number from his location, and + and - fix it. Name and phone are optional.
- **Apartments:** add a complex once (name, address, buildings, unit numbers). Tap an apartment, write the name and number, tap what happened. It jumps to the next apartment.
- **At each door:** Not home, Come back, Not interested, Don't knock, **Book another day** (opens the two-day board), or **Sit down now** (starts the visit there and then). Come back makes a callback only when he has typed a name and a day; without them the note stays on the door.
- **A door is not a lead.** It becomes one when they book, ask for a callback, or he sits down with them. Until then the name and number stay on the door.
- "Don't knock" follows the address, so it never comes back as a door to try.
- Not-home doors and no-shows go in one try-again list, which also fills gaps near his next stop. This replaces the "door-knock pool".

**Closed, and the message**
- Outcomes after any visit or virtual: **Closed, No show, Thinking, Reschedule, COD signed, OPAI signed.**
- **Closed** asks for the counts (adp, dc, wk, refs) and the bb, and the message is already written as he goes. He can type each amount (referrals can run high) or use − and +. One button copies it. He can edit it first.
- Format: one item per line, zeros left out. Referrals can be marked **Paper**, and the line then reads "5 paper referrals" (Phase 6 saves that with the sale). Optional line: ottn. No buttons for the time slot or virt (he took them off 2026-12-21).
  ```
  1 adp
  1 dc
  5 refs
  13.15 bb
  ottn
  ```
- The other outcomes get a short message the same way ("4-5 ns", "COD signed" with "+50bb" under it, "Opai signed"), each with its own Copy button. He picks the time slot, the callback day or the amount first. The wording is editable in Scripts and messages.
- The app only copies. He pastes it into the group himself.
- **COD letter came** on a client adds "COD form to sign" to a day, until he taps COD signed.
- The counts feed the day and week totals.

**1-year check-in**
- One year after he last **met** someone, in person or on a virtual, the app reminds him and lists them under Leads > 1 year. Phone calls don't count as meeting, and no-shows don't either.
- It starts over every time they meet. Later pushes it back. Don't-contact people are skipped.
- The list also shows the next 30 days.

**Virtual calls**
- A section inside Calls: the next one with a Call button, then what's coming up.
- Booked on the same two-day board with a Visit / Virtual switch, so they take a seat and show on the day's list with no driving. "Start one now" covers on-the-spot ones.
- Reminders 10 minutes before and at the time. On the printed sheet, the address says "Virtual".
- The presentation is a script like the others.

**Good to know** (personal details)
- After a call, Call Review looks for family, pets, work, hobbies and dates, and **saves them by itself** to that person. Each one keeps the time in the call it came from, and has Undo. Undone ones aren't added again.
- Shown as "Ask about…" on the visit, the call card, the virtual card and the 1-year list.
- He can type his own.
- **Still no health info.** The finder skips anything about health, money trouble or legal trouble, plus ID and bank numbers.
- Who does the finding, free: his Claude or Gemini app, through the connector. No local model and no paid key.

**Widgets: 24**
- **Home Screen, small (8):** next stop, callbacks due, virtual calls, knocking today, 1-year check-ins, Call Clinic numbers, forms to sign, SideStore days left.
- **Home Screen, medium (4):** next three stops, quick buttons, signed today, before you knock (what to ask about).
- **Home Screen, large (2):** whole day, your week.
- **Lock Screen (6):** stops left, callbacks, next stop, next virtual, knocking, one line over the clock.
- **Control Center and Action button (4):** start knocking, new call, copy last message.

**Live card (Live Activity) and Dynamic Island**
- Three kinds: **my route** (countdown to when he must leave), **knocking** (doors, booked, time left), **virtual call** (countdown).
- More > Widgets and live card turns them off at any time, or for just one kind.
- **iPhone doesn't let an app turn off only the island.** The live card and the island go on and off together, so it's one switch.
- "Hide names when locked" is on to start.
- Limits: without push, a card can only start while the app is open or from one of its buttons. The countdown runs by itself, but other numbers change only when he uses the app or a button. iPhone ends a card after about 8 hours.

**What this changes in setup**
- **Fieldbook installs straight through SideStore.** LiveContainer can't run widgets, the live card or the island for apps inside it. This replaces the earlier LiveContainer choice.
- A free Apple ID allows 3 sideloaded apps at once: LiveContainer with SideStore built in (1), Glovebox (2), Fieldbook (3). That's full. If SideStore and LiveContainer are installed separately, switch to the combined one first.
- All widgets live in one extension, so Fieldbook uses 2 of the 10 App IDs a week.
- Widgets and the live card are Swift, so changes to them need a new .ipa. Everything else still updates over the air.
- iPhone allows 64 waiting reminders per app, so the app schedules the nearest ones and refills each time it opens.

## Added 2026-12-22: his changes, and a team of 1 to 20

He tried the app on the PC and asked for these. **All approved 2026-12-22.** Phase 5b builds "His changes" and "Settings", Phase 5c builds "Team".

**His changes**
- **Field shows any day** that has appointments, not just today.
- **Knock:** "Add an apartment complex" (phone) and "+ Add a complex or street" (PC) open their own form. Today they only jump to the search box.
- **Leads:** tapping someone opens their page, and everything on it can be edited.
- **GroupMe page:** the group messages get their own page called GroupMe, because the team posts them in a GroupMe chat after every client meeting. Call scripts stay on their own Scripts page. Same split in the phone's More.
  - **On the iPhone, Copy also opens GroupMe,** so he only has to paste and send. If GroupMe isn't on the phone it still copies and says so. The PC and web versions only copy.
- **Every AI change can be undone, no exceptions.** Undo keeps anything he changed afterwards and says so; he can then choose **Undo anyway**. A day sheet the AI read can be taken back after he has checked and added it, everyone on it at once.
- **ChatGPT** is a choice next to Claude and Gemini. Day sheets by copy and paste first. Then **Ask AI** for other changes: he says what he wants, Fieldbook copies the question with only the client info it needs and opens the AI, he pastes the answer back, sees old next to new, and taps Save. It lands in AI changes with Undo. Works on every layout. ChatGPT Free can't connect directly. Say to turn off "Improve the model for everyone" in ChatGPT.
- Done with Phase 5: any time on any day, the PC's Print sheet button, and name + "Appointments for" + "Made" on the sheet.

**Settings** ("highly customizable"; list approved as is)
- **Schedule:** working days, time slots, seats per slot, usual visit length.
- **GroupMe messages:** wording, line order, shorthand, whether "ottn" is added.
- **Reminders:** how early, which kinds are on, when the yearly check-in comes up.
- **Look:** light or dark, text size, accent color, compact or roomy lists.
- **Menus:** tab order, which ones show, which opens first.
- **Lists and stats:** which columns and numbers show.
- **Outcomes:** rename, add or hide the after-visit buttons.
- **Driving:** map app, starting address, extra time between stops.
- **Printed sheet:** name, "Your why", number of blank rows.

**Team** (1 to 20 agents)
- **Each agent sees only their own clients.** Nobody else can, the admin included. Once an agent is removed, the admin can take over their clients (his call, 2026-12-24).
- **Landon is the admin.** An Admin page only he sees: invite an agent by email, remove one, turn the shared do-not-call list on or off, edit the starter pack.
- **Web version and .ipa for everyone.** The web version goes on the home screen of any phone, with no widgets, live card or full reminders. Same account and clients on both.
- **Sign-in emails:** Supabase's built-in email only reaches the project's own team, 2 an hour, so a free mail sender is connected.
- **Backups:** the free plan has none, so the app makes its own every night.
- **Lost phone:** Face ID or a PIN, and signing a phone out from another one.
- **Starter pack:** new agents get his scripts, GroupMe wording and schedule, then change their own copy. No name is written into a script; each agent's own name goes in.
- **First-time walkthrough.**
- **Double-knock warning:** a teammate already worked this door. Never says who the client is.
- **Client hand-off** when someone leaves.
- **Team numbers:** dials, booked and signed, only for agents who opt in.
- **Export:** each agent can download their own clients.
- **Confirmation texts:** the night before, tomorrow's visits with a text ready for each; he taps to send from his own phone. Each agent has an on/off switch.
- **Best times:** which days and slots end in sales, and which in no-shows.
- **Shared do-not-call list:** matches the phone number only, never whose client it is. The admin can turn it off.
- **Weekly goals** and a scoreboard, both optional.
- **Call recording starts off** for a new agent, with a warning for Florida numbers (everyone on the call has to agree there).
- Not wanted: policy tracker, missed payments, birthdays, referral tracking.

## Added 2026-12-24: called before, and who's calling

**Called before** (approved 2026-12-24, phase 6d)
- **Calling a number again brings up the person.** As he types, pastes or taps a number, a card says "You've called this number before" with who it was, how many calls, how the last one ended, and his note. It shows before he goes on with the call.
- **Every number called through Fieldbook is remembered,** also people who didn't answer or said no. Before this they were thrown away and weren't counted. They now count as Dials.
- **They do not become leads.** Leads stays for people who booked or asked for a callback. The history is a small list of its own, private to the agent.
- **Who can come up:**
  - a lead or client, with their page, past calls, notes and what to ask about;
  - someone called but never saved, with each call and how it ended;
  - someone at a door he knocked;
  - everyone sharing the number, to pick from;
  - a number he marked wrong;
  - Do not call or Do not contact, in red, before he calls.
- **"Someone else has this number now"** keeps the old history with the old person and starts fresh.
- **Script:** someone called before gets the Callback script suggested instead of Referral.
- Any way of typing a number matches. Works with no signal, and on every device through sync.
- **Settings:** clear one number, and forget never-booked numbers after a time (one year to start). Do not call marks are never forgotten.
- Teammates never see it. They get only the do-not-call warning they already have.
- **Limits:** calls dialed outside Fieldbook don't come up, because an iPhone doesn't let apps see them. On the PC the recorder knows a call started, not the number; reading it from Phone Link is not built. It starts from the day it's installed, plus everyone already saved.

**Who's calling** (approved 2026-12-24, with 6c)
- When someone in Fieldbook calls his iPhone, it shows their name and a short word such as Client, Lead or Do not call (Apple's Call Directory feature). It never shows notes or addresses and never blocks a call.
- Its own switch in Fieldbook, off to start, plus the iPhone's own switch he turns on in Settings. With a PIN on it says "Fieldbook contact" unless he chooses names. Cleared on sign out.
- His own Contacts name comes first when he has one.
- It takes one more App ID, so Fieldbook uses 3 of the 10 a week. **Not proven until his phone:** that SideStore with a free Apple ID can carry it. If it can't, it comes out and the rest stays.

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
  - "DNC" = do not call: the visit stays, but no calls, callbacks or phone presentations;
  - couples = one household with two names;
  - a restaurant can stand in for an address;
  - a crossed-out phone means use the rewritten one.
- Addresses have no city or ZIP (area code 251, 2–5 counties).
- Circles around times mean nothing; use the written time.

**Who reads the photo** (changed 2026-12-21: he doesn't want a local model):
1. **His Claude or Gemini app or website, by copy and paste.** Fieldbook copies a ready-made question and hands over the photo; he pastes the answer back. Free, from his own account.
2. **"Read my new sheets" through the connector** (Phase 4), using the same answer format.
- On hold: reading on the iPhone itself. Not built: an API key reader, and any model on his PC.
- An answer that misses a row still shows it: the app finds the ruled lines in the photo, sees writing there, and adds an empty row to fill in.

After reading:
- A review screen shows each photo row next to its fields, with unsure fields highlighted.
- He confirms the sheet's date, and duplicates are flagged.
- Photos shrink to about 300 KB and are deleted 90 days after confirmation.

## Stack

```
packages/core     types, Drizzle schema, rules (callbacks due, duplicates, rough route order), tested
packages/ui       React + TS + Vite screens; phone layout + desktop layout
apps/ios          Capacitor → unsigned .ipa from GitHub Actions macOS runner (Glovebox's build.yml pattern)
                  + a SwiftUI widget extension (widgets, live card, island), fed by a small file in a shared App Group
apps/desktop      Electron + Call Review sidecar (Python stays Python)
backend/          Supabase tables, row rules, Edge Functions (MCP connector, routing helper)
```

**Data and sync**
- Supabase (database, email sign-in, a private photo bucket, Edge Functions) + PowerSync (a local SQLite copy on each device, with offline writes queued).
- Database on each device: `@powersync/web` in all three apps. The iPhone was going to use `@powersync/capacitor`, but it isn't ready for Capacitor 9 (changed 2026-12-24). Drizzle for the schema.
- Every row has an owner, in case a team joins later.
- Both free tiers pause after about a week unused; the data on his devices stays.

**Updates:** Capgo `capacitor-updater`, so most fixes reach the phone over the air without re-sideloading.

**Maps**
- MapLibre + react-map-gl + OpenFreeMap tiles.
- US Census geocoder, with openrouteservice as backup. He can drag a pin to fix it.
- Finding a new street or complex (Knock): Photon, an OpenStreetMap search. Free, no key, no account. Only when he taps **Look online**, and the house number, people's names and phone numbers are never sent. It can be slow or missing a small complex, so he can also save a place by hand.
- openrouteservice `/optimization` (VROOM) for time-window routes (about 50 locations per request).
- With no signal, a built-in rough planner, labeled as rough.
- Each stop has one-tap directions in Apple Maps, Google Maps or Waze.

**AI connector**
- Remote MCP on Supabase Edge Functions, signing in through Supabase's OAuth 2.1 server (beta, free). It serves Claude and Gemini; Gemini needs "Keep Activity" on.
- Supabase doesn't supply the "let this app in?" page. The Windows app serves it at `http://localhost:5186` while it's open, so adding Claude or Gemini is done once, at the PC.
- It never uses the service key. The database itself makes AI apps write through one door that also writes the change log, and stops them deleting anything or taking off Do not call.
- It can only see sheet photos that are online. Until photo upload exists, a photo taken on the phone is attached in the chat instead.
- A local stdio connector in the Electron app for Claude Code.
- Code to reuse: the MCP TypeScript SDK and mcp-use. mcp-use wasn't needed. The Vercel AI SDK is only for a key reader, if he ever asks for one.

**SideStore** (installed directly, not in LiveContainer)
- 7-day refresh.
- Not available: push notifications, iCloud, Sign in with Apple, universal links.
- So sign-in is by email, deep links use a custom URL scheme, and reminders are scheduled on the phone. Reminders must be tested on the phone, with the PC as the fallback.

**Call Review inside the Windows app**
- Electron starts the Python server in the background if it isn't running (it already blocks a second copy). Its screens are rebuilt in the new design.
- New API routes only, the old ones untouched: call metadata, link a call to a lead, start a recording with the lead filled in.
- Calling on Windows: Call opens Phone Link, auto-start records, and the outcome is linked after hang-up.
- **Syncs:** call metadata + transcript text. **Audio stays on the PC.**
- Follow-ups become the shared Callbacks list, and Contacts become Leads.

## Data model

```
Place ─< Door   place: complex or street; door: unit or number, name, phone, status, try_again → Lead once booked

Lead ─┬─< CallAttempt ─── CallReview call (Windows only)
      ├─< Callback      due_date, due_time?, status → Call Clinic list
      ├─< Appointment   kind (visit, virtual, cod, opai), day, slot, seat, exact time, length, status, rescheduled_from
      ├─< Visit         outcome, met yes/no, notes, next step
      ├─< Sale          adp, dc, wk, refs, bb, kind (new, cod, opai), virtual
      ├─< Fact          family, pet, work, hobby, date; text, call + time it came from, undone
      ├── last_met_at   → 1-year check-in
      └── sponsor → Lead (referral chain)        SourceDoc (sheet photo) ─< Appointment
RouteDay ─< RouteStop   order, arrival, window, locked → Appointment | Lead (door knock)
Script ─< ScriptStep    lead types it auto-picks for
DaySheet                date, why line, printed rows (derived from Appointments)
MessageTemplate         outcome → lines, in his order
```

**Rules**
- A Lead exists only after a booking, a callback request, or sitting down with them at the door. A knocked door with a name is still just a Door.
- `last_met_at` moves only on a visit or virtual where they met. The 1-year date is always worked out from it, never typed.
- Once undone, a Fact is never added again. Health facts are never saved.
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
| 2 | Foundations: monorepo, schema, Supabase + PowerSync, unsigned IPA build, phone tests for reminders and Apple AI | Opus | Built 2026-12-21 (npm workspaces). Pushed to the public GitHub repo. Core rules + 113 tests pass; both shells boot in the approved look; migration with owner RLS, sync rules and email-code sign-in written; The first IPA built 2026-12-22 on GitHub's Intel Mac (`macos-26-intel`); the newer Macs never picked it up. **Waiting on Landon:** the Supabase + PowerSync accounts ([backend/SETUP.md](backend/SETUP.md)), and the phone test ([docs/PHONE-TEST.md](docs/PHONE-TEST.md)) |
| 2b | Foundations update for the 2026-12-21 additions: new tables and rules with tests (doors, sales, facts, virtual, 1-year), the 5 new tabs, message maker, dark mode, the widget extension with one test widget and one test live card, direct SideStore install | Opus | **Built 2026-12-21, local commits only.** Done and tested on the PC: tables, rules and message maker (222 core tests), new menus and simple screens on made-up data, dark mode (every color pair measured, 74 tests). The Swift (widget, live card, island, status bar) compiled 2026-12-22. **Not proven:** nothing has run on his phone. Next: his OK to push and build, then [docs/PHONE-TEST.md](docs/PHONE-TEST.md). Dark colors still need his OK. |
| 3 | Day sheet photos: send to Claude or Gemini, paste the answer, review, add + accuracy test on the real sheet | Opus | **Built 2026-12-21, local commits only.** Works in both apps on a made-up sheet, light and dark. **Waiting on Landon:** the accuracy test (double-click `Test sheet reading.cmd` in `C:\Users\lando\FieldbookData`). **Not proven:** the iPhone's share and paste (Swift, never compiled), and whether Claude's and Gemini's iPhone apps take a photo from the share list. Added people last only while the app is open until sync is set up |
| 4 | MCP connector + the AI changes list with Undo | Opus | **Built 2026-12-22, local commits only.** 17 shared tools, the online connector, the Claude Code connector, the approval page, and AI changes with Undo and Redo on both apps, light and dark. 480 tests pass. Claude Code was tested against the real Windows app. **Waiting on Landon:** the accounts, then parts 4 and 5 of [backend/SETUP.md](backend/SETUP.md). **Not proven:** the online connector on real Supabase, and signing in from the real Claude and Gemini (tested here with stand-ins). Changes last only while the app is open until sync is set up |
| 5 | Calls: callbacks, New call, virtual calls + reminders, scripts, two-day board, stats bar, printed sheet | Sonnet | **Built 2026-12-22, combined with Phase 4.** Works in both apps on made-up data: callbacks (due, later, after this week; add, finish, move; booking closes them), New call with script beside it and outcome keys, Do not call enforced, virtual list + booking, editable scripts picked by lead type, two-day board with Undo, stats from real records, printed Letter-landscape sheet (checked as a real PDF, one page, weekday/Saturday/blank). Tests: core 366, ui 84. **Not proven:** iPhone reminders (needs a real phone), iPhone print/Share PDF, a real printer. |
| 5b | His changes and Settings (see "Added 2026-12-22") | Sonnet | **Built 2026-12-22, local commits only.** All seven in both apps on made-up data, light and dark: edit a person, Field shows any day, add a complex or street, GroupMe page, every AI change undoable ("Undo anyway"), ChatGPT + Ask AI, and Settings (nine groups, one synced row per agent, Reset per group, schedule/menus/lists/outcomes/reminders/driving/look/printed sheet really take effect; the AI app cannot change settings). Tests: core 500, ui 155, connector 71, type check clean. **Not proven:** the iPhone (opening GroupMe, reminders with custom lead time, where-I-am start point; Swift not compiled this phase), real Claude/Gemini/ChatGPT sign-in, and settings syncing (sync is not set up yet, so they live on that device until it is). |
| 5c | Team: admin, invites, web version, backups, starter pack and the rest of the Team list | Opus | **Built 2026-12-24.** On made-up data, in all three versions, light and dark: profiles and one admin, invites (the admin sends the message himself; no secret key anywhere), remove and let back in, starter pack and walkthrough, the web version (opens with no signal, tested), PIN and auto-lock, signing out other devices, nightly backups on the PC with a previewed restore (tested in the real Windows app), spreadsheet export, confirmation texts, best times, the two teammate warnings, team numbers, goals and scoreboard, hand-off by count with 30 days to undo, and the Florida recording warning. AI apps are blocked from all of it in the database. Tests: core 546, ui 159, connector 71, desktop 4, type check clean. **Waiting on Landon:** [backend/SETUP.md](backend/SETUP.md), parts 1 to 6. **Not proven:** anything with real accounts (sign-in, emails, hosting, two real agents), and on the iPhone Face ID, backups and the hidden names (Swift not compiled). **Sync is still not connected in any version**, so changes last only while the app is open. That has to be its own step before real clients go in or anyone is invited |
| 5d | Sync: real accounts in all three apps | Opus | **Built 2026-12-24, local commits only.** With the three public values set, every version opens on an emailed code and its own database on the device; without them it stays on made-up people and says so. Changes go up in order and all or nothing, survive being closed, and never go in twice. Later edit wins per field, two people in one seat are shown, a change the account turns down waits with Try again or Let it go. Signing out, being removed, and another agent on the same device all clear the copy, after a warning about anything unsent. Day sheet photos sync and are deleted after 90 days. Claude Code, Undo, backups and the PIN work on real rows. Tested on pretend accounts (`npm run stand-in`) with the real database files, in Chrome and in the real Windows app. **Not proven:** anything on the real Supabase and PowerSync, the emails, and the iPhone. **Waiting on Landon:** [backend/SETUP.md](backend/SETUP.md) parts 1 to 5, then its first real run. |
| 6 | Field: the day list, map, time-window routing, outcomes, Closed + message, COD and OPAI | Opus | **Built 2026-12-24 on branch `phase6-field`, local commits only.** Both apps, made-up data, light and dark: the day list for any day with statuses worked out from records, the map (MapLibre + OpenFreeMap), addresses found by the US Census with a pin to drag when unsure, route order around booked times, Start route, leave-by, Directions, every outcome with Undo, Closed counts and message saved with the sale, COD and OPAI forms that stay until signed, day and week totals, live card fed from the real next stop. Checked in the real Windows shell: the map and a real address lookup. **Not proven:** real openrouteservice (no account yet; tested against a stand-in, times say "rough" until `docs/FIELD-SETUP.md` is done), the iPhone itself, real sign-in and sync. |
| 6b | Knock: houses, apartments, try-again list. Leads: clients, 1-year check-ins | Sonnet | **Built 2026-12-24** on made-up data (phone, PC and web). Houses (street + number from location, ± steps, odd/even, every result), apartments (buildings, units, fast marking that moves on, filters, progress), one Try again list, taking places/buildings/apartments off the list and back, Do not call / Do not contact / Don't knock on and off with a confirm, team warnings, week totals from a real knock log, Leads search/sort/duplicates with Join and Undo, 1-year Call/Book/Later, who sent whom. New migration `20261233000000_knock_history.sql` (SETUP.md item 12). **Unproven:** real iPhone location, the online street lookup against the live service, real sync of the new columns, Swift side never compiled |
| 6c | All 24 widgets, the live card and island, on/off settings (SwiftUI; use swiftui-expert-skill and swiftui-pro, copy Glovebox's pattern) | Opus | **Written 2026-12-24 on branch `phase6c-widgets`, combined with the rest. The Swift for the widgets, live card and island compiled on GitHub the first time.** 14 Home Screen, 6 Lock Screen and 4 Control Center widgets from one small file that holds four days, so they roll to the next stop without the app open. One live card that turns between route, knocking and virtual. Settings page with a picture of each widget. With a PIN on or names hidden, that file has no client in it. Tested on the PC: what goes in the file, which card is up, where each tap opens. **Who's calling** is in its own commit, so it can come out alone: a third part of the app (one more App ID) gives iPhone a list of numbers and names. Real apps need no paid permission for it. **Not proven:** everything the iPhone draws (`docs/PHONE-TEST.md` steps 10 to 18), and that iPhone names callers for an app installed with SideStore (steps 33 to 42). |
| 6d | Called before: the private call history, the card, Dials for everyone called (see "Added 2026-12-24"). Who's calling is built with 6c | Sonnet | **Built 2026-12-24** on made-up data. Calls to people who never booked are saved in the calls table with no lead (so Dials, week, team numbers and Best times count each once; migration `20261234000000_called_before.sql`, SETUP.md item 13). The card shows in New call, at a door in Knock and on a person's page; the Callback script is suggested; booking links earlier calls; Settings page "Numbers you called" (forget after, clear one number); calls spreadsheet on the Backup page. The iPhone caller list is `callerLabels` in `packages/core/src/called-before.ts` (Phase 6c builds the iPhone side). **Unproven:** real sync of the new columns, the PC and iPhone dial paths on real calls; 6e places the card in its new Calls screen |
| 6e | The simple version: Calls is the day sheet, one screen per call on the phone, Today opens on the stop with the counts on it, short menus, one search, Settings in two parts, one Ask AI page, taps counted by a test | Opus | **Built 2026-12-24** on made-up data. Design in `design/simple/DECISIONS.md`. Opening GroupMe after Closed, dialing and printing from a real iPhone are unproven |
| 7 | Windows app + the Call Review rebuild in the new design, with Good to know saved from calls | Sonnet | **Built 2026-12-24, local commits only (branch `phase7-review`; Call Review side on `fieldbook-api`).** Review screens (list, two-lane waveform, ledger transcript, Coach notes, numbers, script check, objections, highlights, route card, Good to know), the bridge to the Call Review server, Calls joined to Review, one-time import with Undo, phone More > Call Review (words only), connector `get_calls`, window memory, optional tray and Start with Windows (both off), installer config and an unpacked build run on this PC. Tested on made-up calls only. **Not proven:** a real Phone Link call, the real Windows installer run, real sync. **Switch-over:** see `phase7-handover.md` |
| 8 | Extras, polish, then make the repo private | Sonnet / Haiku | **Built 2026-12-24/25 on `main`, local commits (not pushed).** Extras: the morning line at the top of Today (counts only; also a morning notification) and the calling-hours check on every phone button ("Call anyway?"), both in Settings > Reminders, no new pages. Walked the day as admin, agent and new agent on phone and PC (light and dark, real touch and mouse). Fixed: pages open at the top and Back returns to where you were; every phone tap is at least 44 px; one blue drive button; PC pages use two columns from 1100 px wide; weekday chips; first-day agent no longer sees made-up calls on PC; big text no longer cuts words off. Speed: long People, Calls, Try again and street lists show their first rows and a Show more button (3,000 people: People opens in 0.14 s instead of 0.75 s; a phone slowed 4x with 5,000 people: about 1 s). Security pass: row rules, admin functions, AI limits, desktop shell, update path, spreadsheet export and logs reviewed; the update now only downloads from its own release address; production packages have 0 known problems, 8 remain inside build tools only. Docs: SETUP.md as one ordered list with all 13 migrations plus an update checklist, PHONE-TEST.md refreshed (steps 43-48 new), [HOW-TO-USE-FIELDBOOK.md](docs/HOW-TO-USE-FIELDBOOK.md) for agents, [GO-PRIVATE.md](docs/GO-PRIVATE.md). **Not done on purpose:** the repo is still public (see GO-PRIVATE.md first); nothing pushed or deployed. **Not built:** the "To read" inbox. **Unproven, needs a real device:** everything in PHONE-TEST.md, the first real sync run (SETUP.md part 5), the real Phone Link call. |

**v1 extras**
- Outcome buttons that set the next step.
- Missed callbacks join the try-again list in Knock, which fills gaps near appointments.
- Morning briefing. *(Built in Phase 8, as one line on Today.)*
- Calling-hours guard and Do Not Contact flag. *(Built; Phase 8 added the hours check.)*
- Nightly backup outside OneDrive.
- Sync status *(built: the pill at the top)* and a "To read" inbox *(not built: it would add a page, against the simple-version rule)*.

**v2**
- Offline territory map (PMTiles).
- Funnel stats.
- Neighborhood grouping.
- Voice notes.
- Google Calendar.
- Glovebox drive links.

**Not proven yet**
- Claude and Gemini signing in to the online connector, and the address Gemini signs in from (Phase 4).
- How well Claude and Gemini read his handwriting (Phase 3, his test).
- Reminders and Apple AI on his phone (Phase 2).
- Widgets, the live card and the island in a Capacitor app signed by SideStore (Phase 2b). Glovebox builds them the same way, but they haven't been confirmed on his phone.
- A real Phone Link call in Call Review (his first real call).

## Added 2026-12-26: after the first real use

- **What was agreed** (`core/agreed.ts`): the callback or visit settled on a recorded call, read by plain rules on the device and offered on Calls and on the call's page. One tap saves it; it never saves by itself, and stays quiet when he already set something.
- **Names to listen for** (`core/hearing.ts`): the person, sponsor, street and names in good-to-know go to Call Review with the recording. A second, slower listen to hard parts was measured and left out: on hopeless audio it read those names back as if they had been said.
- **Someone spoke, no words**: spots Call Review couldn't make out are listed and played with the marked words.
- **Calls to go** (`core/pace.ts`): from his last eight weeks and his weekly goal. Says nothing under 50 calls and 10 bookings.
- **SideStore**: a reminder the evening before the iPhone app expires and one three hours ahead (`apps/ios/src/expiry.ts`).
- **A second copy of recordings** on a USB drive he picks (More, This Windows app).
- **Driving times**: the `route` function is up. It waits for his openrouteservice key as the secret `ORS_KEY`.

## Added 2026-12-27: live rebuttals

While a call is being recorded on the PC, Fieldbook shows the line to say when the other person pushes back. No click needed.

- **Hearing** (`Call Review/live.py`): the caller's side of the recording is cut where they stop talking and written out on this PC with the same speech model that writes the calls. The sound and the words stay on this PC, apart from the AI line below. The words are kept in memory for the call and dropped after it. Paused means it hears nothing. It runs only while Fieldbook asks (`GET /api/fb/live`), so recording without Fieldbook is unchanged.
- **Understanding** (`core/rebuttals.ts`): plain rules sort what was said into kinds of pushback (time, money, spouse, already covered, and so on). Hesitation that fits no kind gets a general line. "Yes, Tuesday works" is never pushback. These rules need no language model, so the saved line is instant and works with no internet.
- **The words**: a bank of lines in the agent's own style, from the script book, one or two per kind. He edits them in Scripts, and can add things people say to him. They live in his settings, so they sync and each agent has their own.
- **Limits built in**: "stop calling" always wins, ends the rebuttals for that call and offers Do not call. A death or a hospital gets kindness and a callback, not a pitch. After three clear refusals the line is a polite goodbye.
- **On the phone**: an iPhone app can't hear a phone call. The same lines are one tap away under the script.
- **The AI line** (`apps/desktop/electron/gemini.cjs`, his choice 2026-12-27): under the saved line, one written for the moment by Gemini's free version. Off until an agent puts in their own free key on their own PC (kept encrypted by Windows, never synced, never shown to the page). Sent only when there is pushback: what they just said, with names, numbers and addresses taken out. Never sent: "stop calling", a death or hospital, or anything about health. The answer is thrown away if it has a price, a number, a promise or a coverage claim. Slow, over the limit or offline: the saved line is still there. Google may use what the free version is sent to improve its products, and the app says so where the key goes in.

## Settings in five parts (2026-12-27)

He asked for Settings to be organized better. Nothing is folded away now: **Your day**, **Calls**, **Messages and paper**, **How it looks**, then **You and this PC** (or phone), which holds sign in, lock, backup, widgets and the Windows options that used to sit in More. Calling hours has its own page under Calls; it is still saved with Reminders. The list is `packages/ui/src/screens/settingsList.ts`, and no saved setting changed.

## Moving, removing, and a sheet made for the phone (2026-12-27)

- **Move and ✕ on every row** of the day sheet, PC and phone. Move, then the new time, on that day or another. On the PC a row can also be dragged. Someone typed but not saved has **Add** and **✕**. Undo for all of it, no questions first. The buttons sit beside the paper and never print.
- **The phone's sheet** (`calls/PhoneSheet.tsx`) is no longer the paper shrunk: each time is a heading with its people under it, large type, nothing off the side. What prints is still his paper.
- **Print or share on the iPhone** (0.5.1) makes a PDF of that paper (`core/sheet-pdf.ts`) and opens iPhone's share list, because an app there has no print window. NOT proven on a real iPhone.
- **Booking someone who is already on a sheet** moves them there, with **Keep both times** beside Undo. Their booking shows as soon as they are on the line.
- **Text them the time**: after a booking or a move, one tap opens Messages with his own words for it (Settings, Texts for tomorrow). It never sends by itself.
- **They cancelled** on a stop takes them off the day. A person's page has what is booked at the top, with Move and Take off.

## Everything the critique found (0.6.0, 2026-12-28)

He asked for a critique of all of Fieldbook, then "Fix them all".

- **Today stays on the person he is with.** The clock alone used to move the card to the next booking, so a sale could be saved on the wrong client. `planDay` now has `here` (who today is about) and `couldBe` (two at the same time). He moves on by marking them, tapping someone under **Who are you with?**, typing their numbers, or driving on (`withStop`, `route_days.heading_id`). Drive is always in the bar, and whoever still needs an outcome is a button at the top.
- **Note for next time** after any outcome (`noteVisit`), health details refused. **Knock**: nothing covers the results any more.
- **Backups** have the call write-ups, and can have a password (`ui/src/backupLock.ts`: AES-GCM, key from the password by PBKDF2, kept on the device). Older copies still open.
- **Goals** also count presentations and referrals; booked counts doors too. They start on, at 8 booked, 10 presentations and 50 referrals. What is left shows at the bottom of Today. **Reminders** for visits and callbacks start on. A choice already saved is kept.
- **Settings** went from 24 rows to 18: GroupMe wording, texts, rebuttals and the printed sheet are set on their own pages (`ELSEWHERE` in `settingsList.ts`; Search still opens them).
- The PC sheet keeps what he typed when it can't be saved; a delete can be undone for a minute after leaving the page; bottom tabs stay on every phone page.
- Left out on purpose: door numbers per booking and per street. That was a new idea, not a fix.

## Call Review fixes (0.6.1, 2026-12-28)

- **Every call can be recorded**, not only people already saved (`packages/core/src/dialed.ts`). Someone new is known by what is on the call line. The recording joins the call he logs, and the person once they are booked, then or weeks later. Do not call, Do not contact and the Florida question work the same for new numbers.
- **A quiet stretch no longer ends a call that is still up.** Call Review reads the phone's own "Hands-Free HF" device live from Windows. While it is on, or he is talking, it waits up to two minutes. Not yet seen on a real Phone Link call.
- **Objections use the live rules** (`rebuttals.ts`, through `grade.ts`), so Review and the line on Calls never disagree. Call Review's own older lists are only in its old window.
- **Calls are graded on booking a visit**: the steps differ for referrals, policy owners and reschedules, and steps after a yes only count when there was one. The coach question is made in Fieldbook now and says the goal is a visit, not a sale.
- **Nothing is judged before the words are written out.**
- **Paste a script** on the Scripts page takes whole scripts. The company's wording is never put in this repo, which is public.
- **0.6.2**: Paste a script is on the empty Scripts page too, a space at the end of a script's name stays, and any other change ends the paste's Undo.
- **0.6.3, the iPhone stays connected and never zooms.** The connection drops each time the app leaves the screen. It is picked up again the moment the app is back (`account.ts`), a stuck try starts over after 20 seconds, and it says "Reconnecting" only after 15 seconds without one. "Offline" now means the device has no internet. The sync page says what went wrong. The page can't be zoomed, and typing boxes on a phone are never under 16px, whatever the text size. Not yet seen on his iPhone.

## Coaching and fewer taps (0.7.0, 2026-12-28)

- **One recording per call.** Dialing someone else, or logging the call, ends the recording that is running (`desk.tsx` tells Call Review, `bridge.py` decides). The hands-free signal that is always on no longer starts or holds a recording.
- **His own Claude coaches the calls.** The connector on the PC has one tool the online one doesn't: `save_coaching` (`packages/connector/src/coach.ts`). `get_calls` with `needs_coaching` lists what is waiting, with how to do it. A scheduled task in the Claude app runs it at night. Nothing about health is saved, and long numbers are taken out of the words before they are sent.
- **Where it is kept**: `coaching.json` next to the recording, and inside `call_reviews.numbers` for the phone, so the database did not change (`core/src/coaching.ts`). Notes he wrote himself are never written over.
- **Review opens on one page** (`review/coach.tsx`): one thing to fix, the best and hardest moment, what to put on a page, a winning answer to keep, and which pushback costs visits (`core/src/call-insights.ts`). Voicemails and no answers are hidden until asked for. Talk time and markers are put away.
- **Claude's reading wins** over the word rules for the booking steps, the pushbacks and what was agreed. The rules still cover calls it hasn't been to.
- **Calls** has the next person to dial above the line on the PC. **Today** shows the phone call before the knock, reads what he says after a visit (`visit-talk.ts`), and has a text with two open times after No show. **Knock** shows the closest doors when there is time before the next stop. **People** lists who is going cold (`going-cold.ts`).

## The redesign (asked for 2026-12-30)

**Built 2026-12-30 as 0.8.0, and put online the same night on his yes** (database, sync rules, functions, website, iPhone update). Landon went through every part one by one, approved the drawings (`design/redesign/index.html`) and said to build it. No paid Apple developer account.

**Not live yet, needs his OK:** the online part (`20261236000000_texts.sql`, the sync rules, the `texts` function), the web version and the iPhone build. Until the online part is up, texts still open one at a time, marks stay on the device, and the First draft date box is off. **Not tested:** the Shortcut on his iPhone.

**Changes**
- **Calls**: he types right on the day sheet. The line on top goes away. Around the sheet, on by default: the pushback buttons and Record. Off by default: the call list beside the sheet, and the script. Each has a switch in Settings. The call list opens from a button.
- **Recording** starts only when he presses Record on that call. This becomes the default, and Call Review must not record by itself either.
- **Phone sheet**: a row is too wide to type on, so tapping one opens it big enough to fill in.
- **Call scripts**: laid out so they are easy to read. The wording does not change.
- **People**: grouped by where they stand: Booked, Thinking, Closed, Going cold. 1 year stays.
- **Person page**: adds their texts and the first draft date.
- **Closed**: adds a First draft date box. The counts stay as they are.
- **GroupMe**: the page is hidden. The message is copied right after a visit.
- **Goals, stats, Best times**: the same, each can be turned off in Settings.
- **Look**: today's look stays the default, with extra styles to pick from in Settings.

**Texts**
- Reminder the day before and the day of: Reschedule, Confirm or Just remind. A usual one for each in Settings, changed per person before it goes.
- Thank you: an evening alert (8:30 pm to begin with) opens a list of everyone closed that day.
- First draft: a few days before (3 to begin with) and the day of.
- An alert when texts are ready. No texts for Do not call or Do not contact.
- Sending: one tap each in Messages. A Shortcut sends the ones he approved, from his own number. It gets the list from the online side through a private link he can replace, only the approved ones, and marks them sent so none goes twice. This works inside LiveContainer.

**The same**: Today, Knock, the after-visit buttons, Call Review, Ask AI, day sheet photos, Print, Team. For every agent.
