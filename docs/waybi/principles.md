# Waybi's principles

Waybi is **location sharing that feels right**. Three principles are how it lives up to that, in the owner's words (Dec 23): "when Waybi is simple, transparent and trustworthy, that's how it lives up to 'location sharing that feels right' and that makes sense."

Location is sensitive and private. Every new feature and every change is weighed against all three before it is built and again before it merges.

## Simple

"Things are already complicated enough." A person should understand a screen at a glance and do what they came to do in as few steps as it takes.

- One clear job per screen, with the main action easy to find.
- Plain words at about a 5th grade reading level (the shared copy guide, `docs/conventions/copy.md`), and effects described for the person rather than settings named.
- A choice already made collapses to a summary row; nothing asks twice.
- Fewer options beat more. A new setting has to earn its place.

## Transparent

Make clear what Waybi does with a person's location and what the people in their circles see of each other.

- Each circle's level says, in words and pictures, what that circle sees and how often it updates.
- Nothing that looks real-time is slower than it says ("real-time" that isn't would mislead).
- A person can always find who sees them right now (the **Sharing** tab) and why.
- Anything the app needs to work, such as location all the time, that was skipped or turned off is shown where it matters, with what it changes.

## Trustworthy

Waybi does what it says, every time, and never more than the person chose.

- Nobody sees a person's location unless that person chose to share it with them, and the rules enforce it on the server, not only the screen.
- Breaks, Hidden and Delete account take effect at once.
- Kept data has a stated limit (points last 30 days), and the privacy policy matches what the app does.
- Failures are honest: if something didn't send or didn't save, the app says so plainly.

## In every PR

Every Waybi PR that changes what people get (the app, its server functions, its web pages or the copy they share; not tests, CI flows, scripts or docs) has a section **`## How this meets Waybi's principles`** with one line each for **Simple**, **Transparent** and **Trustworthy**: what the change does for that principle, or "No change" and why. A change that pulls against a principle says so there and becomes an item for the owner before merge. The product and design reviewers check each line against the diff, and the `Waybi principles` check fails a Waybi PR without the section.
