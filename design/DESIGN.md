---
name: Fieldbook
description: A ruled-paper sales tool for calls and doors. Paper ground, ink text, one blue, and state shown in red, green and amber.
colors:
  paper: "#F7F5F0"
  surface: "#FFFFFF"
  ink: "#1C2230"
  muted: "#5E6573"
  blue: "#2F4FB3"
  blue-deep: "#1F3A8C"
  blue-tint: "#E9EEFB"
  red: "#B83A2B"
  red-deep: "#8F2A1E"
  red-tint: "#FBECE9"
  booked-green: "#2B774B"
  green-deep: "#1F5C39"
  green-tint: "#EAF4EE"
  green-line: "#B9DCC6"
  amber: "#B07A0A"
  amber-ink: "#7A5208"
  amber-tint: "#FFF6D6"
  amber-line: "#EAD9A0"
  sand: "#EFECE4"
  rule: "#E3DFD5"
  line: "#D6D1C4"
  edge: "#8C8678"
  map-land: "#ECE8DC"
  map-water: "#D3E0EA"
  print-ink: "#111111"
typography:
  stat:
    fontFamily: "IBM Plex Mono, ui-monospace, monospace"
    fontSize: "26px"
    fontWeight: 600
    lineHeight: 1
  title:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 700
    lineHeight: 1.25
  headline:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "26px"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.01em"
  body:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
  body-phone:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.4
  label:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.06em"
  label-phone:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.06em"
  time:
    fontFamily: "IBM Plex Mono, ui-monospace, monospace"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.2
  sheet-head:
    fontFamily: "Georgia, Times New Roman, serif"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: 1.15
  sheet-body:
    fontFamily: "Arial, Helvetica, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.3
rounded:
  chip: "4px"
  control: "6px"
  card: "8px"
  panel: "10px"
  sheet: "20px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
    height: "44px"
    padding: "0 16px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "44px"
    padding: "0 16px"
  button-action:
    backgroundColor: "{colors.blue}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
    height: "48px"
    padding: "0 16px"
  chip-time:
    backgroundColor: "{colors.blue-tint}"
    textColor: "{colors.blue-deep}"
    rounded: "{rounded.chip}"
    padding: "3px 8px"
  chip-spot:
    backgroundColor: "{colors.green-tint}"
    textColor: "{colors.green-deep}"
    rounded: "{rounded.chip}"
    padding: "3px 8px"
  chip-note:
    backgroundColor: "{colors.sand}"
    textColor: "{colors.ink}"
    rounded: "{rounded.chip}"
    padding: "3px 8px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "14px 16px"
  seat-open:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.muted}"
    rounded: "{rounded.control}"
    height: "44px"
  seat-booked:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "44px"
  seat-near:
    backgroundColor: "{colors.green-tint}"
    textColor: "{colors.green-deep}"
    rounded: "{rounded.control}"
    height: "44px"
  seat-match:
    backgroundColor: "{colors.blue-tint}"
    textColor: "{colors.blue-deep}"
    rounded: "{rounded.control}"
    height: "44px"
  nav-item-active:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.surface}"
    rounded: "{rounded.card}"
  tab-item:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.muted}"
    height: "49px"
---

# Design System: Fieldbook

Source of truth: the approved "Your mix" boards in `design/canvas/` (`Mix`, `MixReview`, `PrintSheet`, `PrintSheetSat`). The phone boards in the canvas (rows titled "Phone") use these tokens unchanged, with the phone rules at the end of Layout.

## Overview

**Creative North Star: "The Ruled Sheet"**

Fieldbook looks like the paper it replaces: a warm paper ground, ink-dark type, ruled lines between rows, and one blue that means "act here." Color is reserved for state. Red means time pressure or a missing piece, green means booked or close to a stop, amber means "the app guessed, check it," and blue means selected or matching what he typed. Nothing is decorative.

The look is quiet and dense, like a ledger. Numbers (times, counts, phone numbers) are set in IBM Plex Mono so they line up in columns. Words are in IBM Plex Sans. Surfaces are flat, separated by one-pixel rules instead of shadows. The one place the app shows off is the two-day booking board, because it is the tool he uses while a person is on the line.

Light is the default because he works in bright sun. Dark is a setting (see "Dark" under Colors).

Rejected on purpose: gradient or glass surfaces, left-border accent bars on cards, hero-number dashboards, emoji or glyph icons, a new-leads list, and an SSN button.

**Key Characteristics:**
- Paper ground (`#F7F5F0`), white cards, rules `#E3DFD5`.
- Ink `#1C2230` for text and for the selected state; blue `#2F4FB3` only for action and selection.
- Mono for every time, count and phone number.
- Flat: borders and tint, no drop shadows except the phone bottom sheet.
- State always has a word or a border style next to its color.

## Colors

A warm-neutral paper palette with one blue and three state colors. Contrast figures are WCAG ratios, measured 2026-12-21.

### Primary
- **Ink** (`#1C2230`): body text, headings, selected nav item, primary buttons. 15.9:1 on white, 14.6:1 on paper.
- **Action Blue** (`#2F4FB3`): links, the time-picked seat edge, the step underline, "You" in the transcript, the route line on the map. 7.3:1 on white. White on blue is 7.3:1.
- **Blue Deep** (`#1F3A8C`): text on blue-tint chips and seats ("Possible", "Matches your notes"). 8.9:1 on `#E9EEFB`.

### State
- **Late Red** (`#B83A2B`): overdue callbacks, missing script steps, the recording dot. 5.7:1 on white, 4.8:1 on sand. White on red is 5.7:1.
- **Booked Green** (`#2B774B`): booked counts, the booked stat, check marks. 5.5:1 on white, 4.6:1 on sand. Changed from the approved `#2E7D4F`, which measured 4.27 to 4.49 on tinted surfaces and fails AA there.
- **Green Deep** (`#1F5C39`): text on green-tint (close to a stop, spot-it chips, "On Thursday's route"). 7.1:1.
- **Amber** (`#B07A0A`, fill only, 3.7:1 on white) and **Amber Ink** (`#7A5208`, text, 6.4:1 on amber-tint): "Them" lane in Call Review, and every field a reader or assistant is unsure about.

### Neutral
- **Paper** (`#F7F5F0`): app ground. **Surface** (`#FFFFFF`): cards, header, menu. **Sand** (`#EFECE4`): note chips, quiet fills. **Muted** (`#5E6573`): secondary text, 5.4:1 on paper, 5.0:1 on sand; never on rule gray (4.4:1 fails).
- **Rule** (`#E3DFD5`): row dividers and card borders (decoration, exempt from contrast). **Line** (`#D6D1C4`): card edges that carry no meaning on their own.
- **Edge** (`#8C8678`): the border of any control that is only a border (inputs, open seats, secondary buttons). 3.6:1 on white, 3.3:1 on paper. The approved boards used `#D6D1C4` (1.5:1) here, which fails the 3:1 rule for control boundaries.
- **Map land** `#ECE8DC`, **map water** `#D3E0EA`, **print ink** `#111111`.
- **Illustration-only values** (never used for UI or text that carries meaning): map park `#E1E9D9`, photo-crop paper `#FBF8EE` with edge `#E0DBC9` (the handwriting crop on the photo-review screen), and `#444444` for the tiny scaled print preview. If a real map or photo replaces them, they go away.

### Named Rules
**The Word-Beside-Color Rule.** Red, green, amber and blue never stand alone. A late stop says "Late" or shows a clock; a booked seat shows a name; an unsure field shows "Check."

**The Mono Numbers Rule.** Times, counts and phone numbers use Plex Mono. Prose never does.

### Contrast check (text)
| Pair | Ratio | AA |
|---|---|---|
| Ink on paper / white | 14.6 / 15.9 | pass |
| Muted on paper / white / sand | 5.4 / 5.9 / 5.0 | pass |
| Blue on white / paper / sand | 7.3 / 6.7 / 6.2 | pass |
| Blue deep on blue-tint | 8.9 | pass |
| Red on white / paper / red-tint | 5.7 / 5.2 / 5.0 | pass |
| Booked green on white / paper / sand / blue-tint | 5.5 / 5.0 / 4.6 / 4.7 | pass (after fix) |
| Green deep on green-tint | 7.1 | pass |
| Amber ink on amber-tint | 6.4 | pass |
| White on ink / blue / red / booked green | 15.9 / 7.3 / 5.7 / 5.5 | pass |

Failures found in the approved boards and fixed at the token level (the boards themselves are untouched): green `#2E7D4F` on tints (4.27 to 4.49); `#9A6A0E` on amber-tint (4.37; use Amber Ink); muted on rule gray (4.40); control edges `#D6D1C4` and `#C9C3B4` (1.5 to 1.6, need 3.0); amber `#C98A12` as a fill (2.95, need 3.0; use `#B07A0A`).

### Dark
A setting, saved on each device: Light, Dark, Match my phone (Match my PC on Windows). Light is the default. Same token names, same meanings, so no screen knows which one is on. The values live in `packages/ui/src/fieldbook.css`, and `packages/ui/test/contrast.test.ts` fails if any pair below drops under 4.5:1 for text or 3:1 for control edges, or if a component uses a color that isn't a token.

- **Ground:** warm brown-black `#1B1916`, never pure black. Cards `#27241F`, sand `#35312A`, rules `#3B372F`.
- **Text:** warm white `#F1ECE2`, muted `#B5AE9F`.
- **State:** blue `#9DB3F7`, red `#F08B7C`, booked green `#7FCA9A`, amber `#D8A238`. A word still sits beside every one.
- **Selected** flips with the ink: a cream fill with dark words, the strongest thing on the screen, as ink is in light.
- **Action buttons** keep white words on a lighter blue, `#4A6AD6`.
- **Print** never goes dark. Anything inside `.fb-print`, and anything sent to a printer, uses the light values.
- **iPhone:** the widget and the Lock Screen card follow the same setting. The island stays black. The launch picture follows the phone, because iPhone draws it before the app runs.

| Text | Light | Dark |
|---|---|---|
| Ink on paper / surface / sand | 14.6 / 15.9 / 13.5 | 14.9 / 13.1 / 11.0 |
| Muted on paper / surface / sand | 5.4 / 5.9 / 5.0 | 8.0 / 7.0 / 5.9 |
| Selected (surface on ink) | 15.9 | 13.1 |
| Blue on paper / surface | 6.7 / 7.3 | 8.5 / 7.5 |
| Blue deep on blue-tint | 8.9 | 8.9 |
| Red on paper / surface | 5.2 / 5.7 | 7.3 / 6.4 |
| Red deep on red-tint / surface | 7.3 / 8.3 | 8.0 / 9.1 |
| Booked green on paper / surface | 5.0 / 5.5 | 9.0 / 8.0 |
| Green deep on green-tint / paper | 7.1 / 7.3 | 8.8 / 11.9 |
| Amber ink on amber-tint / surface | 6.4 / 6.9 | 8.3 / 10.4 |
| White on action blue / closed green | 7.3 / 5.5 | 4.9 / 4.7 |

| Edges and fills (3:1) | Light | Dark |
|---|---|---|
| Edge on paper / surface | 3.3 / 3.6 | 5.0 / 4.4 |
| Action blue on paper / surface | 6.7 / 7.3 | 3.6 / 3.2 |
| Closed green on paper / surface | 5.0 / 5.5 | 3.8 / 3.3 |
| Blue on blue-tint | 6.3 | 6.4 |
| Booked green on green-tint | 4.9 | 6.7 |
| Red on red-tint | 5.0 | 5.6 |
| Amber on surface | 3.7 | 6.7 |
| Switch knob, on / off | 5.5 / 3.6 | 4.7 / 3.5 |

## Typography

**Sans:** IBM Plex Sans (400, 500, 600, 700), fallback `system-ui, sans-serif`. **Mono:** IBM Plex Mono (400, 500, 600), fallback `ui-monospace, monospace`. **Print only:** Georgia bold for headings and times, Arial for cells, to match his paper.

### Hierarchy
- **Stat** (Mono 600, 26 px desktop, 22 px phone): Dials, Talked, Booked. Booked is `booked-green`; the others are ink.
- **Headline** (Sans 700, 26 px, -0.01em): the person's name on the call card. Phone: 24 px.
- **Title** (Sans 700, 18 px): screen and section titles. Phone: 22 px for the screen title, 17 px for row titles.
- **Body** (Sans 400, 13 px, 1.45): desktop default. **Body-phone** (16 px, 1.4): phone default; the script line is 17 px.
- **Label** (Sans 600, 11 px, uppercase, +0.06em): section labels such as "Callbacks due". Phone: 12 px. Never smaller than 12 px on a phone.
- **Time** (Mono 600, 12 px desktop, 13 px phone): slot labels, times of day, phone numbers.

Measure: running copy stays under 65 characters. Scale steps are 11, 12, 13, 16, 18, 22, 26. Do not add sizes between them.

## Layout

**Desktop (1440 px):** an 84 px left menu, a stats bar across the top, then up to three columns (list 250 px, main, right rail 300 px). Wide areas wrap rather than scroll.

**Spacing scale:** 4, 8, 12, 16, 24. Group items inside a card at 8; separate cards at 12; page gutters are 24 on desktop and 16 on phone.

**Slots:** weekdays 12 to 3 (one slot), then 3 to 4 through 8 to 9 (hourly to 9 pm). Saturday 8 to 9 am through 3 to 4 pm (eight hourly slots, closes at 4). Every slot has 3 seats.

### Phone rules (iPhone 17, 402 x 874)
- **Safe area:** 62 px top, 34 px bottom. Content scrolls; the tab bar and the primary action do not.
- **Touch targets:** at least 44 x 44 pt, with 8 pt between targets. Seats, tab items, chips that act, and outcome buttons all meet this. Text-only links get 44 pt of height from padding.
- **Bright sun:** ink on paper or white only for anything he must read at a glance. Muted is for secondary text (5.4:1 or better). No text under 12 pt. No pale-on-pale pairs. Borders on controls use Edge (3:1), not Line.
- **One hand:** primary actions sit in the lower half, within thumb reach: the action bar above the tab bar, bottom sheets for confirm steps, and outcome buttons in a 2 x 2 grid. Nothing that commits sits in the top third.
- **Left menu becomes a bottom tab bar:** Today, Calls, Knock, People, then **More** (Phase 6e, below). Active tab is an ink pill with white text, like the desktop menu. The ruled-square logo moves to the top-left of the screen title row.
- **Stats bar:** three numbers in the header: Dials, Talked, Booked on Calls; Left, Driving, Done on Field; Doors, Talked, Booked on Knock. The recording light sits at the right on Calls, and "Saved on this phone" on the rest. The stats are text with numbers; no charts.
- **Keyboard:** the notes box stays visible above the keyboard; outcome keys 1 to 5 become the outcome buttons.
- **Offline:** every screen works from the local copy; a "Saved on this phone" line replaces a spinner.

## Elevation & Depth

Flat. Surfaces are told apart by the paper-to-white step and one-pixel rules. Focus is a 3 px ring in `rgba(47,79,179,.2)` with a blue border.

**Shadow Vocabulary:** one only, for the phone bottom sheet: `0 -6px 24px rgba(28,34,48,.14)`.

## Shapes

Radii: chip 4, control 6, card 8, panel 10, phone sheet 20, pill 999. Borders are 1 px (rule, line or edge). The selected state is a filled ink or blue border; a dashed border means "open" or "empty" (an open seat, a close-to-a-stop seat). The ruled-square logo is a 19 px rounded square with three blue rules and a red margin line.

## Components

### Side menu (desktop) and tab bar (phone)
84 px rail on desktop: logo, then six items (Calls, Today, Knock, People, Review, More), each a 68 px wide tile with a 20 px line icon over an 11 px label. Active: ink fill, white text, 8 px radius. Phone: 5 items in a white bar (49 pt) over a 34 pt safe area, 24 px icons, 11 pt labels, 1 px rule above.

### Stats bar
Three stats with a mono number and a sans label. Dials and Talked in ink, Booked in booked-green. Beside them the recorder pill.

### Recorder pill
A 999 px pill with a 1 px rule border. Recording: red dot, "Recording", mono time, and two 38 px "You" (blue) and "Them" (amber) level bars. Idle: grey dot and "Not recording".

### Person card
Name (headline), then chips: **Possible** (blue-tint), sponsor (sand), "2nd call" (sand). Phone number in mono, address, and "Last time" line in muted. On a phone the card sits at the top of the call screen and does not scroll away.

### Script picker and steps
A row of script buttons (Referral, POS, Callback, Reschedule); the auto-picked one is labeled "(auto)" and is filled ink. Below, numbered steps with a 2 px blue underline on the current one. The current step's line appears in a paper-tinted box, 14 px desktop, 17 px phone.

### Notes box with chips
A single-line input (type it how you'd write it). Under it, the app's reading as chips: **Time** (blue-tint, "Thu 5:30 pm"), **Interest** (blue-tint, "Possible"), **Spot it** (green-tint, "red Nissan"), **Note** (sand). Each chip has a 10 px uppercase kind label at 75% opacity. Nothing is saved from a chip until a seat is picked.

### Two-day booking board seats
Three seats per slot, two days side by side. States:
- **Booked:** white, Edge border, name and place in ink.
- **Open:** transparent, dashed Edge border, "Open" in muted.
- **Close to a stop:** green-tint, dashed `booked-green` border, "3 min from Hollis".
- **Matches your notes:** blue-tint, solid blue border, "Matches your notes".
- **Just added:** ink fill, white text, with an Undo bar beneath ("Exact time", "Address", Undo).
Desktop seats show name over place. On a phone, seats show initials in mono (open shows a plus) and the full name is read from the detail line when tapped.

### Outcome buttons
"No time picked?" then five buttons with a mono key cap: **1 No answer, 2 Voicemail, 3 Callback, 4 Not interested, 5 Wrong number**. Selected = ink fill. The status line to the right says what will happen next ("Trying again tomorrow, same time"). Phone Field mode uses four: **Sold, Seen / thinking, Not home, Reschedule**.

### Ledger transcript
A white card of rows: 52 px mono time, 50 px speaker (YOU in blue, THEM in amber-ink), text. Rows are separated by one rule. A key moment has an amber-tint row.

### Printed-sheet table rules
Letter landscape (11 x 8.5 in). Black 1.5 px borders on every cell, `print-ink` text on white, no color. Header row: Georgia bold 20 px, columns Time | Name | Address | Phone | Sponsor | Notes at 12 / 16.5 / 18.5 / 14.5 / 15 / 23.5 percent. Above the table: the date line at the left, **"Your why:"** (Georgia bold 18 px) with a ruled blank. Two rows per slot, plus a third when a slot is triple-booked. Weekday time cells: 12pm-3pm, 3pm-4pm ... 8pm-9pm. Saturday: 8am-9am ... 3pm-4pm. Time cells are Georgia bold 17 px with the exact time under it in 12 px Arial ("at 5:30"). Filled or blank.

## Do's and Don'ts

### Do:
- **Do** keep every time, count and phone number in IBM Plex Mono.
- **Do** put a word beside every state color ("Late", "Booked", "Check").
- **Do** use Edge `#8C8678` for the border of any control that has no fill.
- **Do** keep 44 pt targets with 8 pt gaps on the phone.
- **Do** keep a one-job page (day sheet photos) over the whole phone, tab bar included, with one way back and one blue action. On the PC it sits beside the menu, and the photo row runs over its six fields.
- **Do** show what an assistant or the photo reader changed in the AI changes list, with Undo.
- **Do** use only fictional names and 251-555-01xx numbers in mockups.

### Don't:
- **Don't** add a new-leads list, a lead import, or an SSN button.
- **Don't** put anyone on a sheet before they pick a time.
- **Don't** put muted text on rule gray or amber text on amber-tint without Amber Ink.
- **Don't** use drop shadows, gradients, glass or emoji; the bottom sheet's single shadow is the exception.
- **Don't** use red and green as the only difference between two states.
- **Don't** change the approved boards; add new boards in new rows.

## Additions 2026-12-21 (approved)

Boards: rows "New 1" to "New 4" at the top of the canvas. Tokens are unchanged. Where a new board and an older one show the same screen, the new one wins.

- **Phone tabs:** Calls, Field, Knock, Leads, More. Call Review sits first in More. **Desktop menu:** Calls, Field, Knock, Leads, Review, Scripts, Settings.
- **Segments** (`.seg`) split a tab in two or three: Callbacks / Virtual, Houses / Apartments, All / Clients / 1 year. Never more than three.
- **Day list row:** time, name, place, then a kind chip with an icon (Visit, Virtual, Knock, COD form to sign) and one state chip. A gap to knock is a dashed row on paper.
- **Apartment tile:** 4 across, at least 58 px tall, unit number in mono over a status word. Not home sand, Booked green-tint, Closed solid green, Come back blue-tint, No white, Don't knock red-tint, Open dashed. The word is always there. The chosen tile has a 3 px ink border.
- **Door sheet:** name and phone, four door results in a 2 x 2 grid, then Book another day (ink) and Sit down now (blue).
- **Closed screen:** full names on the counters, each amount a box he can type in between − and +, his short words only in the message. The message box updates with every change. No time slot or Virtual button. Copy message is the blue button.
- **Outcomes (replaces the four):** Closed (blue, first), No show, Thinking, Reschedule, COD signed, OPAI signed.
- **Good to know:** a plain list with a small kind line over each fact. Shown elsewhere as one line that starts with "Ask about". New ones from a call carry Undo.
- **Switch:** 52 x 32, booked-green when on, edge when off, knob on the matching side, with the state in words on the main one.
- **Widgets:** paper ground, one job each, number or time in mono, and the whole widget opens that screen. At most four buttons, on the Quick buttons widget only.
- **Live card:** paper on the Lock Screen. The island is black because iPhone makes it black; text is white, `#A9BCF5` for time and `#8FD3A8` for booked and virtual. These two colors are for the island only.

## Additions 2026-12-22 (Phase 5b)

These extend the same `.fb-*` system. No new fonts, no new status colors.

- **Person page (edit):** name, phone, address, sponsor, look-for and notes each have an Edit button. Saving shows a small Undo line. A person is never deleted from here.
- **Field day switch:** a date field with − and + arrows, then one chip per day that has stops ("Mon 1"). Today is the default. A day with no stops says so in words.
- **Add a complex or street:** a short form (name, kind, address, notes) on the Knock tab. One button, ink. The new place shows at once in the list.
- **GroupMe page:** the finished message in a mono box, one blue "Copy message" button, then the other messages each with their own Copy. The app never sends anything; Copy only fills the clipboard. "ottn" is its own line and is asked about each time unless the setting says otherwise.
- **AI changes + Undo anyway:** each AI change is a row with Undo. If something else has changed the same thing since, the row says so in words and offers "Undo anyway" as a second, outlined button. Nothing is hidden.
- **Ask AI:** a text box, a "Write the question" button, and three example lines. It writes a question for his own AI app; it never sends it.
- **ChatGPT notice:** ChatGPT cannot be used with the free plan for apps that call tools; the page says that in one line and does not hide the option.
- **Settings:** a list of nine groups (Schedule, GroupMe messages, Reminders, Look, Menus, Lists and stats, Outcomes, Driving, Printed sheet), each a title and one plain line. On the phone each group is its own page with a back link; on the PC it opens in the main area. Inside a group, each setting is a block: bold title, one muted sentence, then the control. Blocks are separated by a hairline. The page ends with "Put back the usual {group}", an outlined button that needs a second tap ("Tap again to put it back"). Resetting one group never touches another.
- **Stepper** (`.fb-stepper`): − value +, 44 px targets, value in mono with its unit in words ("3 seats", "45 min", "None"). Disabled ends are dimmed, not hidden.
- **Choices** (`.fb-choices`): 2 across, 52 px tall, chosen = ink fill. Used for text size and color. **Segments** stay for two or three short options.
- **Day toggles** (`.fb-days`): seven chips, Mon to Sun, chosen = ink fill; the word is always there.
- **Hour rows** (`.fb-hours`): start time, "to", end time, then a − button; "Add a slot" is a dashed button, "1-hour slots" fills the day.
- **Menu rows** (`.fb-menurow`): name, up arrow, down arrow, switch. The first row's up and the last row's down are dimmed. Settings on the PC and More on the phone cannot be switched off and say "Always".
- **Text size:** Small, Usual, Large, Larger. `--fb-text` (0.9 / 1 / 1.12 / 1.25) multiplies every font size (`calc(Npx * var(--fb-text))`). The printed sheet resets it to 1 and never scales.
- **Color (accent):** Blue (the approved one), Teal, Purple, Graphite. Set with `data-accent` on the page. Each has a light and a dark set of link, button fill and selected tint, all measured in `contrast.test.ts` (text 4.5:1 on its ground, white on button fill 4.5:1, button fill against the surface 3:1). Red, green and yellow never change; they keep their meaning. Swatch dots use `--fb-sw-*` tokens.
- **Spacing (density):** Roomy (today) or Compact (`data-density`). Compact tightens list rows and gaps only; touch targets stay at least 44 px on the phone.
- **Light or dark** is kept on each device, not synced, and is picked inside Look.

## Additions 2026-12-24 (Phase 5c)

Same `.fb-*` system. No new fonts, colors or boards. Styles are in `packages/ui/src/team/team.css`.

- **Team pages** (`.fb-team`): one column, at most 680 px on the PC. Parts are split by a hairline and a bold title, not by cards.
- **Two taps for anything big** (`SureButton`): the first tap changes the words on the button ("Tap again to remove Nia"), the second does it. It goes back by itself after a few seconds. Used for removing, handing off, signing out devices and bringing a backup back.
- **PIN screen** (`.fb-lock`): the logo, one box, one button, on plain paper. No names, no counts, nothing of the day behind it. Face ID is asked for by itself where there is one, and the PIN always works.
- **First-time walkthrough** (`.fb-welcome`): one question a page, "Step 2 of 8" above the title, and Back, Skip all this and Next fixed at the bottom.
- **Warnings about a teammate** (door already worked, do not call): amber tint, one sentence, a day and never a person.
- **Too little to say:** a number from a few visits says how many it comes from, and below the limit the page says "not enough yet" in words. Never a percentage from a handful.
- **Scoreboard:** a plain list, most signed first, never a podium or a color for first and last. Only people who opted in, and it says so.
- **What a version can't do** is written on the page where someone would look for it, never a dead button.
- **Web version:** phone layout under 960 px wide, PC layout above. Picked once, when it opens. The browser's own bar takes the color of the app's top edge.
- **Widgets and live card with a PIN on, or names hidden:** the time stays and the name becomes what it is (Visit, Virtual, COD form). The live card with only names hidden still shows the street, without its number.
- **Who's calling:** a name, a comma and one word: Client, Lead, Door, Do not call. With a PIN on it says only "Fieldbook contact".
- **Tinted or clear Home Screen (6c):** iPhone picks the color, so widgets use solid and faded shapes only. Without its paper (StandBy) a widget uses the dark colors. A time with "~" is about right; "From Tue" means Fieldbook hasn't been opened since.
## Additions 2026-12-24 (Phase 6, Field)

- **Top card:** one card says the one thing to do now: Leave by, Leave now (red words, how late, and one button that moves the booked time after a second tap), Now, Next, or "That's the day done". Never two at once.
- **Stop row:** the whole row opens the stop. A 24 px circle carries the number that is also on the map. Virtuals and gaps have no number. Past stops lose the white fill; the next one has a blue edge. An address that isn't on the map yet has a yellow chip that says so.
- **Bottom bar:** Map, then the one blue button: Start route, Directions with "I'm there" beside it, or "How did it go?".
- **Outcome buttons:** 2 across, 76 px tall, icon, name, and one short line on what it sets off. The main one is blue. A tap saves. What was saved, what it set off and Undo show in one green line on top.
- **After an outcome:** the message or the callback comes first and has the blue button. "Next: name, time" stays in thumb reach, in ink.
- **Map:** the streets are recolored from `--fb-map-*` and the paper tokens, light and dark. Pins are white circles with an ink ring, 30 px in a 44 px target; the next stop is 38 px, blue. The drive is a 6 px blue line on a 12 px edge: solid along real roads, dashed when it is only straight lines.
- **No signal on the map:** plain land, the same pins in order, and a small box that says why there are no streets.
- **Address trouble** (`.fb-f-check`): a yellow card with a bold line on what is wrong and two buttons: put the pin, or fix the address.
- **PC:** the list is on the left (up to 520 px) and the map is always on the right. Under 1000 px the map goes below the list.
- **Rough:** any driving time worked out from distance says "rough" wherever it shows.

## Additions 2026-12-24 (Phase 6e, the simple version)

These replace anything above that says otherwise. The colors, type and components did not change.

- **Judge every screen by taps.** `packages/ui/test/taps.test.tsx` does each job on the real screens and fails when it takes more clicks than agreed. A change that adds a tap has to change that test on purpose.
- **Calls on the PC is the day sheet.** The paper fills the page and is edited in place. Above it one line has the sheet's own columns (Time, Name, Address, Phone, Sponsor, Notes). Enter puts them on the sheet. Keys 1 to 5 are the calls with no time. The two-day booking board is gone from Calls; it is still used to book from a door, a check-in and a reschedule.
- **Two sheets side by side from 1420 px,** tabs with counts under that.
- **No confirm steps.** An action happens on the tap. One notice says what happened, with Undo in it.
- **The page that prints is always black on white.** The sheet he types on goes dark in Dark, and stays paper in Navy. Only the row about to be filled is tinted blue, and a row just added is tinted green.
- **Calls on the phone:** the next person with one blue Call button, then one screen for the call. Open times are 52 px buttons, four across. A time close to another stop comes first, is green, and says the minutes.
- **Today (id `field`):** the stop he is at or going to is on the page: who, the counts, Closed, the other outcomes. The one blue button in reach drives to the next stop.
- **Menus:** PC has Calls, Today, Knock, People, Review, More. Phone has Today, Calls, Knock, People, More. What isn't in the menu is a row on More, so nothing is ever out of reach. His own order and hiding win.
- **One search box** (Ctrl+K on the PC, the magnifier on the phone) finds people, numbers, pages and settings.
- **Settings:** Schedule, GroupMe messages, Driving, Reminders and Look first; the rest fold out under More settings.
- **Every page opens at its top.** `PhoneScreen` and `SheetFrame` do it when the title changes.
- **Calling from anywhere** goes through `calls/CallLink.tsx`: it dials, and Calls opens with them on the line.

## Additions 2026-12-30 (0.8.0, the redesign)

These replace anything above that says otherwise. Colors, type and components did not change. Drawings: `design/redesign/index.html`.

- **He writes on the sheet itself.** There is no line above it. A blank row opens where he clicked, tinted blue, with bare inputs in the paper's own columns. Moving on to another row saves it, like paper, with Undo.
- **Around the sheet, only what he picked** (`callScreen` in settings): pushback buttons and Record are on, the script is off. "What shows here" has the same switches as Settings. The call list is a drawer over the sheet, never beside it.
- **Recording is one call, on his press.** The Record button is the light, the clock and Stop.
- **Calls on the phone** is the day as a list. A tapped row opens in place with 52 px boxes. Call list and They said are the two buttons at the bottom; They said and Call back are bottom sheets.
- **People are in groups** (`core/src/standing.ts`): each person once, with one short reason in ink and where they live in muted. Four per group, then "Show all 20".
- **Scripts are for reading:** 22 px lines on the PC, 20 px on the phone, 34em wide, step names in muted 15 px. Words that were filled in are marked in blue tint. The boxes are behind Edit.
- **Texts** are plain rows, not cards: name, when, the words, Send this one. The words he sees are the words that go.
- **Styles** (`data-style`): Paper, Clean, Navy (always dark), Bright sun (strongest contrast). Every one is measured in `contrast.test.ts`.
