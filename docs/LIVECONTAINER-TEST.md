# Phone test: reminders and Apple Intelligence inside LiveContainer

> **Changed 2026-12-21:** install Fieldbook with **SideStore directly**, not into LiveContainer. Widgets and the Dynamic Island don't work inside LiveContainer. In step 2, open the file in SideStore, and wherever the steps say LiveContainer, use the Fieldbook app itself.

This answers the two "not proven yet" items from Phase 2. About 10 minutes. You need the Fieldbook IPA from the GitHub release **latest** (it exists after you OK the repo and the first push).

## Before you start

- iPhone 17 on iOS 26, **Apple Intelligence on** (Settings > Apple Intelligence & Siri) and finished downloading.
- SideStore and LiveContainer working (same setup as Glovebox).

## Install

1. On the iPhone, open the release page in Safari and download **Fieldbook.ipa**.
2. Install it **into LiveContainer** (LiveContainer > + > pick Fieldbook.ipa).
3. Open Fieldbook from LiveContainer. You should see **Call Clinic** with made-up callbacks (Dana Whitfield, Terrence Boyd, Keisha Monroe).

## Test 1: reminder in 1 minute

4. Tap **More > Device tests**.
5. Tap **Schedule test reminder**. Allow notifications if asked.
6. Note what the green or red box says, then **lock the phone** right away.
7. Wait 1 minute. Write down: did a "Fieldbook test reminder" banner show up? On the lock screen? With sound?
8. Do it once more, but this time **close LiveContainer completely** (swipe it away) after tapping. Did it still show up?

## Test 2: Apple's on-device model

9. Back in **Device tests**, tap **Ask Apple's model**.
10. Write down exactly what the box says: an answer with a time ("Answered in 1.2 s"), or "Not available: …" with the reason, or an error.
11. Try once with **Airplane Mode on**. Same result?

## Test 3: updates (optional)

12. Tap **Check for an update**. Write down what it says.

## Report back

Send a screenshot of the Device tests screen after each test, plus your notes for steps 7, 8, 10 and 11. If a test fails, that is still useful: the PC is the fallback for reminders, and the other three sheet readers cover Apple's model.
