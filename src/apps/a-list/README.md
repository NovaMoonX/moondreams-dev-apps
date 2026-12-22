# A-List Tracker 🎟️

A-List Tracker is a phone-first companion for an AMC Stubs A-List membership. The membership is a flat monthly fee, so its value only shows up over time, and only if you remember what each ticket would have cost, including the upcharge for IMAX or Dolby. The app answers the question every member eventually asks: is this membership paying for itself? Each movie night shows as a poster on a calendar, and your savings and break-even status sit one glance away.

## How it works

1. Set up your membership: your monthly cost, the total on your bill with tax, and the day you started.
2. Add the movies you have already seen, so your savings start accurate.
3. Keep a watchlist with a priority and a preferred format for each movie.
4. Put movies on the calendar, watched or planned, and tag the theater.
5. Mark a movie paid with its ticket price, fee and tax, and see what you saved against a standard ticket.
6. After a planned showing ends, say whether you saw it and leave a star rating.
7. Share a week, a month or any dates with a friend through a link they can open without an account.

## Status

Built:
- [x] Membership setup, backfilling past movies, and weekly and monthly watch goals
- [x] Poster calendar with day details and counters at the top
- [x] Watchlist with search, priorities, formats and an Opening tab for new releases
- [x] An optional Thursday notification when movies on your watchlist are about to open
- [x] Marking viewings paid, editing them, and marking them seen with a rating
- [x] Saved AMC theaters, trailer picks around a showing, and a prototype for finding showtimes and buying tickets
- [x] Savings summary, break-even status and a what-if projection
- [x] Share links for a frozen copy of your calendar, with an optional PIN
- [x] Tickets from forwarded AMC emails: reservations add showings and tickets, cancellations take them off, each undoable

Next:
- [ ] Dashboard views for formats, activity over time, ratings and spend, and premium formats
- [ ] Showtime reminders before and after a planned movie
- [ ] Monthly recap card to share
- [ ] Membership price history, so break-even stays right after a price change
- [ ] Offline viewing of the calendar and watchlist

## Docs

- [PRODUCT.md](PRODUCT.md): the full product doc (story, how each part works in detail, build plan)
- [UX.md](UX.md): screens and journeys
- [JOURNEYS.md](JOURNEYS.md): who takes each flow and its steps
- [how-it-works/](how-it-works/README.md): in plain words, how each A-List process works (the openings notification), for reading without the code
- [TECHNICAL.md](TECHNICAL.md): data model, rules, architecture
- [ISSUES.md](ISSUES.md): known issues and open work
