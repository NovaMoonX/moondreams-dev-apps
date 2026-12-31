# The openings notification

A Thursday-morning note about movies on your watchlist that are about to open.

## When it comes

- Thursday, between 10 and 11 AM, in your time zone: the one you turned it on in, until one of your devices moves to another.
- At most once a week.
- Only after you turn it on, from the row on the Watchlist or in Membership settings.

## Which movies count

A movie counts when its release day falls in the seven days starting that Friday. It is left out when:

- you archived it
- you have already seen it
- you have already planned a showing of it

Studios move dates, so A-List first asks again for the dates close to that week and saves any that changed. A movie that moved later drops out. If a date can't be checked, or you added the movie by hand, the date A-List already had is used.

## What it says

| What opens                       | Title                        | Text                        |
| -------------------------------- | ---------------------------- | --------------------------- |
| One movie on Friday              | Opening Friday               | Movie A                     |
| Two movies on Friday             | Opening Friday               | Movie A and Movie B         |
| Everything on another single day | Opening Wednesday (that day) | the same as for Friday      |
| Movies on different days         | Opening soon                 | Movie A, Movie B            |
| More than two                    | as above                     | the first two, "and N more" |
| None                             | nothing is sent              |                             |

## What a tap opens

- **One movie:** that movie, ready to plan.
- **Several:** the Watchlist showing only those movies.

Tapped days later, it still shows the same movies as they are now: planned, seen, moved to a new date, or no longer on your watchlist.

## Why it might not come

- Nothing on your watchlist opens in those days, or you have seen or planned all of it.
- No device of yours can get notifications from the site any more, or none ever could.
- The sending itself failed. That week is skipped, so you never get the same note twice.

Debug viewers can see which of these it was: Membership settings, Opening soon, Behind the scenes.

## The code

- [`openingNotice.ts`](../../../../functions/src/apps/a-list/openingNotice.ts): which movies count, and the words.
- [`sendOpeningNotice.ts`](../../../../functions/src/apps/a-list/sendOpeningNotice.ts): when it runs, and who it goes to.
