# Phone test: install, reminder, Apple's model, widget and live card

About 20 minutes. It answers what a PC can't: does the iPhone app run, and do reminders, Apple's on-device model, the widget, the live card and the Dynamic Island work when SideStore installs it.

You need the Fieldbook IPA from the GitHub release named **latest**. It exists after the first iPhone build finishes.

## Before you start

- iPhone 17 on iOS 26, with **Apple Intelligence on** (Settings > Apple Intelligence & Siri) and finished downloading.
- SideStore working, with a free app spot. A free Apple ID holds 3 apps at once: LiveContainer with SideStore built in, Glovebox, and Fieldbook. That's full.
- Fieldbook uses 2 of the 10 app IDs Apple gives you per week (the app and its widgets). If SideStore says you're out, wait a few days.

## 1. Install

1. On the iPhone, open the release page in Safari and download **Fieldbook.ipa**.
2. Open **SideStore**, tap **+**, and pick Fieldbook.ipa. Do **not** install it into LiveContainer: widgets and the island can't work there.
3. If SideStore asks about app extensions, choose **keep** them. That's the widget and the live card.
4. Open Fieldbook. You should see **Calls** with made-up callbacks (Dana Whitfield, Terrence Boyd, Keisha Monroe) and five tabs: Calls, Field, Knock, Leads, More.

## 2. Reminder in 1 minute

5. Tap **More > Device tests > Schedule test reminder**. Allow notifications if asked.
6. Lock the phone right away and wait 1 minute. Did "Fieldbook test reminder" show up on the Lock Screen? With sound?
7. Do it once more, but swipe Fieldbook away before you lock the phone. Did it still show up?

## 3. Apple's on-device model

8. In **Device tests**, tap **Ask Apple's model**. Write down what the box says: an answer with a time, "Not available" with a reason, or an error.
9. Turn on **Airplane Mode** and try again. Same result?

## 4. The test widget

10. Tap **More > Widgets and live card > Fill the test widget**. The box should turn green. If it says there is no shared folder, stop here and send a screenshot.
11. Go to the Home Screen, hold an empty spot, tap **Edit > Add Widget**, find **Fieldbook**, and add **Next stop**.
12. It should show a time, Andrea Fuller, 908 Magnolia Ct, and when to leave. Tap it. Does Fieldbook open?

## 5. The live card and the island, on

13. Back in **Widgets and live card**, make sure **Live card and Dynamic Island** is on, then tap **Start the test card**. If iPhone asks to allow Live Activities, allow them.
14. Go to the Home Screen. The island should show a small car and a countdown. Hold the island: it should open up with the name, address, and two buttons (Directions and I'm here).
15. Lock the phone. The Lock Screen card should show **the street, not the name**. The buttons only open Fieldbook for now.
16. Turn off **Hide names when locked**, start the test card again, and lock the phone. Now it should show the name.

## 6. The live card and the island, off

17. Turn **Live card and Dynamic Island** off. The card and the island should both disappear right away, and **Start the test card** should turn gray.
18. Turn it back on.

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

27. In **More > Lock and devices**, set a PIN. Is **Face ID** offered? Turn it on. The first time, iPhone asks if Fieldbook may use it.
28. Go to the Home Screen and open the app switcher. The Fieldbook picture should be blank, with no names in it.
29. Fill the test widget and start the test card again. Both should say **Locked** or **Open Fieldbook for who**, with the time but no name and no street.
30. Close Fieldbook, wait past the auto-lock time, and open it. Does Face ID open it? Cancel Face ID once. Does the PIN work?
31. In **More > Backup and spreadsheet**, tap **Save a copy now**, then **Send a copy somewhere else**. Does the share list open? Then pick another folder in Files and save again. Is the file there?
32. Take the PIN off when you're done, if you don't want it yet.

## Report back

Send a screenshot of each green or red box, one of the widget, one of the Lock Screen card, and one of the open island. Add your notes for steps 6, 7, 8, 9, 17, 20 and 22 to 31. A failed test still helps: the PC can send reminders, and sheet photos can be read from the PC.
