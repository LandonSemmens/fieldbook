# Phone test: install, reminder, Apple's model, widgets and live card

About 40 minutes. It answers what a PC can't: does the iPhone app run, and do reminders, Apple's on-device model, the widget, the live card and the Dynamic Island work when SideStore installs it.

You need the Fieldbook IPA from the GitHub release named **latest**. It exists after the first iPhone build finishes.

## Before you start

- iPhone 17 on iOS 26, with **Apple Intelligence on** (Settings > Apple Intelligence & Siri) and finished downloading.
- SideStore working, with a free app spot. A free Apple ID holds 3 apps at once: LiveContainer with SideStore built in, Glovebox, and Fieldbook. That's full.
- Fieldbook uses 3 of the 10 app IDs Apple gives you per week (the app, its widgets and its caller names). If SideStore says you're out, wait a few days.

## 1. Install

1. On the iPhone, open the release page in Safari and download **Fieldbook.ipa**.
2. Open **SideStore**, tap **+**, and pick Fieldbook.ipa. Do **not** install it into LiveContainer: widgets and the island can't work there.
3. If SideStore asks about app extensions, choose **keep** them. That's the widgets, the live card and the caller names. If SideStore can't install it with all of them, write down what it says and stop: that answers step 33.
4. Open Fieldbook. You should see five tabs (Today, Calls, Knock, People, More) and made-up people (Dana Whitfield, Terrence Boyd, Keisha Monroe) under **Calls**.

## 2. Reminder in 1 minute

5. Tap **More > Settings > Device tests > Schedule test reminder**. Allow notifications if asked.
6. Lock the phone right away and wait 1 minute. Did "Fieldbook test reminder" show up on the Lock Screen? With sound?
7. Do it once more, but swipe Fieldbook away before you lock the phone. Did it still show up?

## 3. Apple's on-device model

8. In **Device tests**, tap **Ask Apple's model**. Write down what the box says: an answer with a time, "Not available" with a reason, or an error.
9. Turn on **Airplane Mode** and try again. Same result?

## 4. The widgets

The app starts with **Hide names when locked** on, so widgets show times and counts, not people. Turn it off in **More > Settings > Widgets and live card** to see names.

10. Tap **More > Settings > Widgets and live card**. A red box at the top means something is blocked: send a screenshot. Then tap **See all 24 widgets** to see what each one should look like right now.
11. Go to the Home Screen, hold an empty spot, tap **Edit > Add Widget**, and find **Fieldbook**. There should be 8 small, 4 medium and 2 large. Add **Next stop**, **Quick buttons** and **Whole day**. Do they match the pictures in the app?
12. Tap **Next stop**. Does that stop open? Tap each of the four **Quick buttons**. Closed opens the visit you are in (or your message), Knock opens the next door, New call opens a blank card, Start route starts it and puts up the live card.
12a. Hold the Lock Screen, tap **Customize**, and add a few under the clock. Then try the one line over the clock.
12b. Swipe down from the top right, tap **+ > Add a Control**, and search for Fieldbook. Try all four. **Copy last message** should open GroupMe with your last message ready to paste. It never sends anything.
12c. Leave the phone alone until a stop's leave-by time passes. **Next stop** should count down in the last hour, then say **Leave now**, then move to the stop after it, all without opening Fieldbook.
12d. Try a **Tinted** and a **Clear** Home Screen (hold the Home Screen, **Edit > Customize**). Can you still read every widget and see the four buttons?
12e. After you refresh Fieldbook in SideStore, tap **I refreshed it just now** on this page. **SideStore days left** should say 7.

## 5. The live card and the island, on

13. In **Widgets and live card**, under **Try the live card**, tap **My route**. If iPhone asks to allow Live Activities, allow them.
14. Go to the Home Screen. The island should show a small car and a countdown. Hold the island: it should open up with the name, address, and two buttons (Directions and I'm here).
15. Lock the phone. With **Hide names when locked** on, the Lock Screen card should show **the street, not the name**.
16. After 2 minutes the card should change from the countdown to **Leave now** by itself.
16a. Do the same with **Knocking** (doors and booked, no countdown on the card) and **Virtual calls** (a countdown, then a timer that counts up).
16b. The real ones: tap **Start route** on Today, then **Directions** on the card. Do your maps open on the right place? Mark a door in Knock: the card should turn into the knocking one.
16c. Swipe the card away. It should stay away until you tap Start route or Directions, or start something new.

## 6. The live card and the island, off

17. Turn **Live card and Dynamic Island** off. The card and the island should both disappear right away, and the try-it buttons should turn gray. iPhone has one switch for the two, so one can't show without the other.
18. Turn it back on. Turn off only **Knocking**, mark a door, and check that no knocking card comes up.

## 7. Light and dark

19. In **More > Settings**, tap **Dark**. The app, the widget and a running live card should all turn dark, and the clock at the top of the screen should turn white.
20. Close Fieldbook completely and open it again. After the short launch picture, does it come up dark with no white flash? (The launch picture itself follows the phone's own setting. iPhone doesn't let an app change that.)
21. Try **Match my phone**, then go back to the one you like.

## 8. Day sheet photo

22. Tap **More > Day sheet photos > Take or pick a photo**. Try the camera. Does it open without the app closing?
23. Tap **Claude**. Is Claude in the share list? If it isn't, tap **Save the photo**, then **Open Claude**, and add the photo there.
24. In Claude, hold the message box and tap **Paste**. Is the question there? Send it, copy the answer, come back, and tap **Paste the answer**. Allow the paste.
25. Do the rows show up next to the photo? Try it once with **Gemini** too.

## 9. Find a new place

26. In **Knock**, search for an apartment complex you know and tap **Look online**. Does it come up? Tap it, add an apartment number, and mark it.

## 10. PIN, Face ID and backups

27. In **More > Settings > Lock and devices**, set a PIN. Is **Face ID** offered? Turn it on. The first time, iPhone asks if Fieldbook may use it.
28. Go to the Home Screen and open the app switcher. The Fieldbook picture should be blank, with no names in it.
29. Look at your widgets and try the live card again, even with **Hide names when locked** off. With a PIN on they should all show times and counts only: no name, no street, nothing to ask about.
30. Close Fieldbook, wait past the auto-lock time, and open it. Does Face ID open it? Cancel Face ID once. Does the PIN work?
31. In **More > Settings > Backup and spreadsheet**, tap **Save a copy now**, then **Send a copy somewhere else**. Does the share list open? Then pick another folder in Files and save again. Is the file there?
32. Take the PIN off when you're done, if you don't want it yet.

## 11. Who's calling

This is the one part nobody could check ahead of time: whether iPhone lets an app installed with SideStore name callers.

33. Tap **More > Settings > Who's calling** and turn on **Show who's calling**. A red box should say there is one switch to go. If it says the part was left out, stop here and send a screenshot.
34. Tap **Open iPhone Settings**. Is **Fieldbook** in the list? Turn it on, then come back. The box should turn green and say how many numbers iPhone knows.
35. Pick someone with a second phone who is **not in your Contacts**. Add them in Fieldbook with that number (**Calls > New person**, then set a callback). Wait a few seconds and have them call you. Does the name show, with **Lead** after it (that is the word iPhone shows for someone who isn't a client yet)? Send a screenshot.
36. Lock the phone and have them call again. Same name?
37. Set a PIN in **More > Settings > Lock and devices** and have them call. It should say **Fieldbook contact**. Turn on **Names with a PIN on** and try once more: the name should be back.
38. Turn on **Do not call** on their page and have them call. It should say **Do not call** after the name, and the phone should still ring.
39. Save them in your Contacts under another name and have them call. Your Contacts name should win. Take them out again.
40. Turn **Show who's calling** off and have them call. Only the number should show.
41. If you use iPhone's **Screen Unknown Callers**, does it still stop people whose name Fieldbook shows? Nobody could tell from the PC.
42. A day after the next SideStore refresh, have them call once more. Is the name still there, and is Fieldbook still on in iPhone Settings?

## 12. Added in the last polish (Phase 8)

43. **Today**, early in the morning, before you mark any stop done: the first line says "This morning" with the counts (stops, callbacks, virtuals, forms, check-ins). Mark one stop done: the line goes away.
44. **More > Settings > Reminders**: turn on **Morning briefing** and pick a time two minutes from now. Lock the phone. Does the notification arrive with counts only, no names?
45. **More > Settings > Calling hours**: set "Don't call after" to a time that has already passed. In **Calls**, tap a phone button. It should ask **Call anyway?** with **Call anyway** and **Not now**. Does **Not now** keep the phone from dialing? Put the hours back.
46. Open **More**, scroll down, open **Settings**: it starts at the top, not partway down. Tap **Back**: More is where you left it.
47. **People**: scroll down a long way, open someone, tap **Back**. You are where you were. Tap the People tab again: it jumps to the top.
48. **Settings > Look**: choose the biggest text. Check **Today**, **Calls**, **Knock** and **People**: no words are cut off with "...", and every button still reads.

## Report back

Send a screenshot of each green or red box, one of the widget, one of the Lock Screen card, and one of the open island. Add your notes for steps 6 to 9, 11 to 18, 20, 22 to 42 and 43 to 48. A failed test still helps: the PC can send reminders, and sheet photos can be read from the PC.
