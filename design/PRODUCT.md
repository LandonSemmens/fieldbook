# Product

<!-- impeccable:product-schema 1 -->

Facts below come from `fieldbook/PLAN.md` (approved 2026-12-20) and the design Landon approved on 2026-12-21. No interview was held; nothing here is inferred beyond those two sources.

## Platform

web

Fieldbook ships as a Capacitor iPhone app (sideloaded straight through SideStore, with a SwiftUI widget extension), an Electron Windows app and, since Phase 5c, a web version for any phone or computer. The first two are web-wrapped shells, so the platform stays `web`. One design covers iPhone, Windows and the Call Review screens.

## Users

Landon, a life insurance sales agent. He books appointments by phone at Call Clinic (Mondays and Thursdays), then drives to those appointments and knocks doors in between (2 to 5 counties around area code 251). He works alone, in a car and on porches, often in bright sun, usually with one hand free. He keeps a paper day sheet and wants the app to match it exactly.

Since 2026-12-22 it is for a team of 1 to 20 agents like him. Each keeps their own clients, and nobody else sees them, the admin included, while that agent is on the team. He is the admin, and can take over the clients of someone he removed (his call, 2026-12-24). Agents share only what they choose to (their own numbers), two yes-or-no warnings (this door was worked, this number asked not to be called), and his starter pack.

## Product Purpose

Fieldbook replaces the paper day sheet and the loose notes around it. It has five parts:
- **Calls:** he fills out the day sheet while he talks, from a list of callbacks, and prints it at the end. Virtual presentations by phone start here too. The fewest taps wins over everything else on this screen.
- **Field:** the whole day in one list, a map, time-window routes, running late, visit outcomes, and the Closed message he copies to his group.
- **Knock:** house to house or a whole apartment complex.
- **Leads:** clients, personal notes from calls, 1-year check-ins.
- **Call Review:** the existing call recorder, rebuilt to match, with transcripts and coaching.

Success: he can book a person while still on the line, print a sheet that looks like his paper, and see every call, visit and note for a person in one place.

## Positioning

A sales tool built around one person's real paper sheet: the same columns, the same slots, the same two-and-three-per-hour double booking. Nothing in it is a lead database. It costs $0 to run.

## Operating Context

- He fills a paper day sheet during calls, then photographs it. Every row is an appointment, because he writes someone down only when they pick a time.
- Weekday slots: 12 to 3, then hourly to 9 pm. Saturday: 8 am to 4 pm, hourly. Three seats per slot.
- Leads come from his company's own lead app. Fieldbook never imports or lists them.
- Sync runs between iPhone and Windows. Call audio stays on the PC; metadata and transcript text sync.
- Assistants (Claude, Gemini, Claude Code) read and write through Fieldbook's own connector. Every change they make lands in an "AI changes" list with Undo.

## Capabilities and Constraints

- **$0 to run.** Free tiers only, no card on file.
- **Decisions that are final:** no new-leads list; nobody goes on a sheet until they pick a time; no SSN button; several scripts (Referral, POS, Callback, Reschedule).
- A lead exists only after a booking, a callback request, or sitting down at the door. A knocked door with a name is still just a door.
- No health information in notes.
- Prospect data never goes in git. Mockups and seed data are fictional (251-555-01xx numbers, made-up names).
- Not available under SideStore: push notifications, iCloud, Sign in with Apple, universal links. Reminders are scheduled on the phone.
- **Open:** whether anything is printed above "Your why:" on his sheet. Ask him.

## Brand Commitments

- Name: Fieldbook. Logo: the field notebook (a blue cover with a dark spine, a white label and a red band). Landon picked it on 2026-12-24. `design/logo/make.mjs` draws every size.
- Type: IBM Plex Sans and IBM Plex Mono.
- Landon approved the "Your mix" look: paper ground, ink text, blue action, red for time pressure, green for booked.

## Evidence on Hand

- Approved boards in `design/canvas/` (`Mix`, `MixReview`, `PrintSheet`, `PrintSheetSat`).
- A real photographed day sheet exists. It stays in `C:\Users\lando\FieldbookData\test-sheets\` and never enters the repo or the design files.

## Product Principles

1. **Match the paper.** When the screen and his paper disagree, his paper is right.
2. **One tap while a person is talking.** Booking, outcome keys and notes must work without looking away from the call.
3. **Show what the app guessed.** Anything an assistant or a photo reader filled in is marked, can be undone, and is never final until he confirms it.
4. **Quiet by default.** Color is for state (late, booked, close to a stop), not decoration.
5. **Works in a car in the sun, one-handed.** Large targets, high contrast, thumb-reach actions at the bottom.

## Accessibility & Inclusion

- WCAG 2.2 AA: text 4.5:1 (3:1 at 24 px and up), controls and their edges 3:1.
- Phone targets at least 44 pt.
- State is never carried by color alone: it also has a word, an icon or a border style.
- Readable in bright sun: ink on paper (14.6:1) for anything he must read at a glance.
