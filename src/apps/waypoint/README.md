# Waypoint 🗺️

> Redesign in progress: a planned redesign is drafted in [redesign/README.md](redesign/README.md). This doc describes the app as built today.

Waypoint is an itinerary-first travel planner for groups. Planning a trip in a shared document starts well, then turns into a wall of text, buried links and hidden costs, and on the day it is hard to find today's schedule or start navigation. Waypoint is a shared planner while you prepare, and a focused view of today once the trip starts.

## How it works

1. Create a trip with a title and dates, and share an invite link or code. An Admin approves each person and picks their role.
2. Fill in the Before the Road checklist and the expected expenses, and split costs among the people involved.
3. Build the timeline: activities, flights, drives, stays and car rentals, grouped by day, each with one-tap directions.
4. Let others suggest changes. Time and place changes are flagged so nobody misses them.
5. When the trip starts, a small Now and Up next pill floats over the main screens, and Overview shows today.
6. Settle up with a running summary of who owes whom.

## Status

Built:
- [x] Trips with roles (Admin, Editor, Commenter, Viewer), invite codes, and adding people by email
- [x] Day-by-day timeline with transit details, multiple stays and car rentals
- [x] Before the Road checklist, with private tasks and to-dos linked to events
- [x] Expense splitting, early payments, a private Just for me list, and expected expenses that close out once their day has passed
- [x] Adding an expense as a short run of questions (what it's for, who, one price or each, how much, paid yet), with one payer per expense
- [x] The same questions for a personal expense, with a rough amount, a receipt that fills it in, and details that open from its row
- [x] Live trip mode with the Now pill, arrive-by times and weather by day
- [x] Filling in a flight, stay or rental from a photo or PDF of the confirmation
- [x] Ideas board, shared album link, copying the trip as Markdown, and packing suggestions for the weather
- [x] Each person's way there and way home, shown on the Timeline as arrivals and departures
- [x] Looking a flight up by its number, with its status on the day
- [x] Joining someone's flight or car, changing just your own copy, and an Admin adding travel for someone
- [x] Adding a stay or a rental one question at a time
- [x] A photo of the kind of car for a rental, with its mileage allowance and gas policy
- [x] Picking a place fills in its opening hours and website, and warns when a time falls while it is closed
- [x] Up to ten links on an event, each named from its address, shown quietly in its details

Next:
- [ ] Live travel status updates from members
- [ ] Offline viewing of trip data
- [ ] Search, filter and tags on My Trips
- [ ] Adding the itinerary to a phone calendar
- [ ] Printable trip summary

## Docs

- [PRODUCT.md](PRODUCT.md): the full product doc (story, how each part works in detail, build plan)
- [UX.md](UX.md): screens and journeys
- [TECHNICAL.md](TECHNICAL.md): data model, rules, architecture
- [ISSUES.md](ISSUES.md): known issues and open work
