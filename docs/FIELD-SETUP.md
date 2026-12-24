# Field: turning on real driving times

Field works without any of this. Until it is done, driving times are worked out from distance and the app calls them "rough". The map, finding addresses, Directions, outcomes and messages need no setup.

Do this after the Supabase project exists and the database steps in `backend/SETUP.md` are done. It is free and takes no card.

## 1. The database change

Phase 6 adds one file: `backend/supabase/migrations/20261230000000_field.sql`. Run it the same way as the others, in number order. **Run it before putting up the new copy of the `fieldbook` function**, because that function now reads the columns it adds.

## 2. A free openrouteservice key (one time, one person)

1. Go to openrouteservice.org and make a free account. One account covers the whole team. Only one is allowed per person.
2. In its dashboard, copy the key. Treat it like a password. It never goes in the app, in the code or in a chat.

The free plan allowed this on 2026-12-24: 500 time tables and 2,000 drawn roads a day, 40 a minute. A normal day uses a handful per agent. Fieldbook also stops any one agent at 40 an hour.

## 3. Put the function up in Supabase

1. Supabase, **Edge Functions**, **Secrets**: add `ORS_KEY` with the key from step 2.
2. **Edge Functions**, **Deploy a new function**, in the browser. Name it exactly `route`.
3. Paste in all of `backend/supabase/functions/route/index.ts`. It is one file on purpose.
4. Turn **Verify JWT** off for it. The function checks the sign-in itself, and turns away anybody who isn't on the team and any AI app.

## 4. Check it

Sign in, open Field on a day with two or more addresses on the map. "Rough drive" on top changes to "Driving" within a few seconds, and the dashed lines on the map become roads.

If it stays rough, the small line under the list says why:

| It says | What to do |
|---|---|
| isn't set up yet | Step 3 isn't done, or `ORS_KEY` is missing or wrong |
| has had enough for now | A limit was reached. It starts again by itself |
| come with a signal | No internet. Nothing to do |

## What leaves the device

| Service | What it gets | What it is for |
|---|---|---|
| US Census address lookup | The street address, city and state. Never a name, phone or note | Putting a stop on the map |
| OpenFreeMap | Which part of the map is on the screen | The streets |
| openrouteservice, through our own function | Points on the map, with no names or addresses | Driving times and the road line |
| Apple Maps, Google Maps or Waze | The one address, when Directions is tapped | Directions |

## Not there yet

- The web version can't look up addresses by itself, because the Census service doesn't answer web pages. Addresses found on the phone or the PC arrive there once sync is on, and a pin can always be put by hand.
- openrouteservice as a second address lookup (an idea in the plan) wasn't built. An address the Census doesn't know gets a pin by hand.
