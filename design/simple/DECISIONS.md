# Phase 6e (the simple version) running hand-over
Worktree ~\fieldbook-phase6e, branch phase6e-simple (from fc37a84). npm install done. Drawings committed.
Impeccable + vercel skills read; craft-floor read. All of calls/*, field/*, DesktopApp, PhoneApp, PhoneMore, sections, settings, core booking/calls/notes/slots/printsheet/person-edit/settings/scripts/messages read.
Other branches: 6b (main in OneDrive folder, d2697a2) moved PC Knock/Leads out of DesktopApp into screens/DesktopKnock.tsx + DesktopLeads.tsx (take a `header` prop), added `onGap`/`onTry` to FieldList/PhoneField, `start` to PhoneKnock. 6c changed PhoneApp, PhoneCalls (34 lines), PhoneField(4), DesktopApp(2), groupme.ts(2), added widgets/useOpens.ts (where each widget tap opens). KEEP EDITS TO DesktopApp Knock/Leads SMALL; keep section ids (calls, field, knock, leads...) so opens still work.
Uses PhoneBoard/BookingBoard/CallbackPicker/Legend/AnyTime from my files: knocking/LeadsPieces (PhoneBoard), PhoneKnock (PhoneBoard), field/Reschedule (AnyTime, CallbackPicker, Legend, BookingBoard), StopParts (CallbackPicker). Keep these exports alive.

## Decisions (choices to report)
CORE new `call-line.ts` (pure, tested):
- Line = {time,name,address,phone,sponsor,notes,leadId,callbackId,as,mode:'book'|'callback',scriptId,step,startedAt}
- readWhen(text,{today,now,days shown,active day,schedule}): "fri 5:30","5:30"(active day),"sat 9","530","tomorrow 4","12/28 3pm","dec 28 3","fri 5-6"(slot, no exact time),"now"(virtual). "cb mon 4" typed in Time = callback. Weekday prefers a shown day, else next one.
- landing(line) -> {day,slot,seat,exact} or a plain problem. Time typed in Notes ("fri 5:30") counts when Time is empty.
- finishLine -> ChangeSet for book / callback / outcome. For someone saved: edited details also go through editPerson; typed notes go on the appointment, spot-it/possible/DNC on the person (before: dropped). Health words refused.
- liveRows(day,...,landing) same rows as sheetRows (test parity) + the landing row; 3rd row when slot has 2; own hour outside slots.
- editSheetCell(appt,lead,field,text) for every column; Sponsor "x · Pos" = possible; Notes "DNC"; time moves; address "Virtual" switches kind. takeOff(appt) = cancel.
- openTimes(day...) one suggested time per open slot, near ones first, then in order (phone buttons). openOn(...) where the app opens.
UI PC Calls: no title header. Global top strip on every PC page: search (Ctrl+K) left, recorder/saved light right. Left list 250px: callbacks due, later, virtuals, 1-year check-ins due. Main: the line (6 boxes = sheet columns, sticky), status row (called n times, last, ask about / people you already have / DNC / recording note; right: No time? 1-5), SAY row (script line, name, step, Next; opens picker+steps, Edit scripts goes to Scripts page), toolbar (day tabs with counts, Other day, Visit/Virtual, stats, Print), then the sheet: fluid width, same columns/borders/fonts, always white paper (.fb-print) also in dark, role=grid with arrow keys, cells edit on click/Enter, side by side when main >= ~1500px else tabs.
- Blank row tap: with a name on the line books there at once; without, fills Time ("fri 5-6") and goes to Name. "+" on a full pair for the 3rd person.
- Keys when no box is focused: empty line: letters -> Name, digits/paste number -> Phone. Someone loaded: 1-5 = outcome, other typing -> Time. Alt+1..5 works inside boxes. Esc leaves a box. Tab from Notes goes to Time when Time is empty. Enter anywhere books. 3 turns Time into "Call back" (mon 4); if notes say "cb mon" it saves at once.
- One notice beside the line with Undo (undo of a booking also puts the typed line back). Clearing or switching person offers "Put it back".
- line kept in localStorage `fieldbook.line.<ownerId>` on every keystroke; notice in memory.
- CalledBefore spot: status row, component BeforeSpot in calls/CallLine.tsx (6d joins there + phone CallScreen).
- Print: one button prints shown days with people + days booked today; one page each; host portal rendered on demand. PrintPage (any day, blank, name/why) stays in More.
UI phone Calls: home = result card (Undo, Fix time) + Next to call card with Call + list + bar [New person][See the sheet]. Call screen: name, last line, 5 fields, SAY, Visit/Virtual, both days' open times as buttons (tap = booked), No answer/Voicemail/Call back + Not interested/Wrong number. Virtual shows "Now" first. Sheet screen = same editable sheet, sideways scroll, Print/Share.
Today (rename Field->Today label only if widgets don't say Field; ids stay): stop inline on top (counts + outcomes), Closed = save+copy+open GroupMe in 1 tap, stays on that stop until drive to next; TextsLine as evening card; rows below.
Menus: PC Calls, Today, Knock, People, Review, More. Default-hidden scripts/groupme/ask/settings (in More, still can be shown). Phone Today, Calls, Knock, People, More. menus.first 'auto' default. Call Clinic hours in Settings Schedule (Mon+Thu default). Re-check opening place after 30+ min away on the phone, only if no half-filled line.
More on phone ~9 rows with sub pages (Team, Tools, This phone). Search box (people, numbers, pages, settings).
Settings first five: Schedule, GroupMe messages, Driving, Reminders, Look; rest under More settings.
Ask AI + AI changes one page (id 'ask'; 'ai' is an alias).
PhoneScreen/SheetFrame scroll to top when title changes. Review opens on the newest call.
TESTS: jsdom + @testing-library/user-event in packages/ui (dev deps) render the real DesktopApp/PhoneApp and count taps; headless Chrome via CDP for pictures (see older scratchpad cdp.mjs / shoot.mjs under AppData\Local\Temp\claude\s\*). BEFORE pictures: take from main-state with git worktree/stash-free: run dev server before UI changes on 5213/5214, or from fieldbook-phase7 checkout.

## Progress
Built 2026-12-24 on `main`: core line rules, PC Calls, phone Calls, Today, menus + search + opening page + Settings + Ask AI + Call links, tap test, docs.

Different from the design above:
- PC Calls has no strip of its own: stats, the notice with Undo, Search and the recording light share the normal header.
- "Not them" frees a wrongly matched number for this call, then offers "Every time from now on".
- Calling hours are in Settings, Menus, beside "Opens first" (Mon and Thu, 12 to 9 to begin with), not in Schedule.
- The PC stays on Calls in calling hours even when a visit is near. The phone goes to Today.
- Call works from any person's row and opens them on the line.
- Closed: the counts sit above the button and are kept by stop (`fieldbook.sale.<id>`) until it is marked, and come back after Undo.

Unproven: a real iPhone (dial, copy + GroupMe, print or share), a real printer, a screen reader by ear.
