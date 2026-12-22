# A-List journeys

The flows tracked so far, with the person each serves and its steps. Ids match [journeys.json](journeys.json), which `npm run check:journeys` reads. It starts with the openings notification; a PR that changes another flow adds that flow here.

There are no levels or roles: every member sees the same screens.

## `offer-yes` Ask to hear about openings

- **For:** The member who waits for a few big ones. Anyone with a movie on their watchlist who hasn't answered yet.

1. The Watchlist has one small row above the search: Hear when your movies open.
2. A sheet says when the notification comes and what it leaves out.
3. The browser asks, then the sheet says you're set. The row is gone.

## `offer-no` Say no, and find it again later

- **For:** The member who goes most weeks. Anyone who doesn't want it, now or ever, also on a device that can't get notifications.

1. The same row on the Watchlist.
2. The sheet explains it and holds both answers.
3. The row is gone for good, and a message says it can be turned on in Membership, under Notifications.
4. Membership opens with Notifications in view. Back returns to where you were.
5. One switch turns it on or off.

## `one-opens` One movie is about to open

- **For:** The member who waits for a few big ones. The Thursday notification names a single movie.

1. The notification says Opening Friday and the movie's name.
2. The movie's sheet opens over the Watchlist, with what is true now: planned, seen or moved to another day.

## `several-open` Several movies are about to open

- **For:** The member who goes most weeks. The Thursday notification names two movies, then how many more.

1. The notification says Opening soon and lists the movies.
2. The Watchlist shows only those movies, with a way back to the whole list.
3. Its sheet opens. Back returns to those movies.
