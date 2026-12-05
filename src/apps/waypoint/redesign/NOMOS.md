# Waypoint redesign: what changes in NOMOS.md

The app's own [`NOMOS.md`](../NOMOS.md) describes what Nomos reads today and stays as it is. This page lists what the redesign changes in it, in the template's order; each issue that ships a change moves it into that file.

## In one line

Ask Nomos what's on tomorrow, where you're sleeping, what's still to decide, and what you owe the group.

## What the person asks

"What's on Saturday?" (the itinerary: "1:05 PM Cubs spring training, 7:00 PM Dinner (to decide)"); "Where are we staying in Phoenix?" (Arcadia house, check-in Thu 4:00 PM); "When does Theo land?" (travel info, through the travelers category: "Thu 3:40 PM on AS 613"); "What do I owe for the Phoenix trip?" (tripBalances); "What are our Phoenix trips tagged?" (tags in the trip's subtitle).

## What Nomos can read (changes only)

The `trips` category gains "Its tags" (`scopeVersion` 2, in `subtitle`); `itinerary` carries outings as their stops and pencilled-in spots as "Dinner (to decide)", and a person's way there and home and a flight or boat between stops as travel items (`transformVersion` bumps, same promise); `travelers` (person, Off) is unchanged in shape, and travel info stays out of it: who travels with whom is read from the itinerary's travel items; `tripBalances` leaves out closed expected expenses until someone answers them. The phase, "started planning", the Wallet card and stay ideas add nothing Nomos reads.

## Not shared (additions)

Stay ideas, their prices and criteria (money, and a group's wish list); invitations (`uidInvites`, email invites); `tripPrefs`; the Wallet card store; personal estimates (personal expenses stay never).

## What Nomos could do later

Add an idea to a trip ("add Tacos Chiwas to Phoenix ideas") and tick a to-do, each asked and approved, Next Steps after the redesign ships; no issue now. Starting planning or placing ideas stays the Admin's tap.

## Outside assistants

Claude, ChatGPT and Gemini through Helm get the same reads as Nomos under Helm's existing permission for this app; nothing new is Nomos-only.

## Other apps and connected services

Helm reads the trip's tags (this plan). Later: a placed event to Google Calendar through Helm's calendar connection (Later: Waypoint has its own reminders); Runway reading what you owe (Not: Runway reads banks, not group ledgers).

## Gaps and opportunities

None new from the redesign.

## Keeping it current

A new stored record of a person or business is a category and a `BRING_IN_SOURCES` entry; a new trip-level field shown to members is a `fields.ts` decision and, if a reader would ask about it, a read line.
