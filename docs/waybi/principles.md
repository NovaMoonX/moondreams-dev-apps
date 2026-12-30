# Waybi's principles

Waybi is **location sharing that feels right**. Three principles are how it lives up to that: **Intuitive**, **Transparent** and **Trustworthy** (the owner's pick, Dec 25). In her words when she first set them (Dec 23): "when Waybi is simple, transparent and trustworthy, that's how it lives up to 'location sharing that feels right' and that makes sense." Intuitive took Simple's place on Dec 25, and covers being clear too: she found Simple and Clear overlapped, and that "as principles they sound too mundane."

Location is sensitive and private. Every new feature and every change is weighed against all three before it is built and again before it merges.

## Intuitive

Easy to use and hard to misread. In the owner's words: "Things are already complicated enough" (Dec 23), and being clear means "little to no chance of being misunderstood, confused, misleading, etc." (Dec 24). A person should understand a screen at a glance and do what they came to do in as few steps as it takes.

- One clear job per screen, with the main action easy to find.
- Plain words at about a 5th grade reading level (the shared copy guide, `docs/conventions/copy.md`), and effects described for the person rather than settings named.
- A choice already made collapses to a summary row; nothing asks twice.
- Fewer options beat more. A new setting has to earn its place.
- Words and pictures can only be read one way: a person never has to guess what a label, a pin or a line means.

## Transparent

You always know what happens with your location and who can see it. Make clear what Waybi does with a person's location and what the people in their circles see of each other.

- Each circle's level says, in words and pictures, what that circle sees and how often it updates.
- Nothing that looks real-time is slower than it says ("real-time" that isn't would mislead).
- A person can always find who sees them right now (the **Sharing** tab) and why.
- Anything the app needs to work, such as location all the time, that was skipped or turned off is shown where it matters, with what it changes.

## Trustworthy

What it shows is true, and it keeps working. Waybi does what it says, every time, and never more than the person chose.

- Nobody sees a person's location unless that person chose to share it with them, and the rules enforce it on the server, not only the screen.
- Breaks, Hidden and Delete account take effect at once.
- Kept data has a stated limit (points last 30 days, who looked at you lasts the day), and the privacy policy matches what the app does.
- Failures are honest: if something didn't send or didn't save, the app says so plainly.
- An old spot never passes as a current one.

## In every PR

Every Waybi PR that changes what people get (the app, its server functions, its web pages or the copy they share; not tests, CI flows, scripts or docs) has a section **`## How this meets Waybi's principles`** with one line each for **Intuitive**, **Transparent** and **Trustworthy**: what the change does for that principle, or "No change" and why. A change that pulls against a principle says so there and becomes an item for the owner before merge. The product and design reviewers check each line against the diff, and the `Waybi PR sections` check fails a Waybi PR without the section. A PR opened before Dec 25 may still have a **Simple** line, and the check takes it as the Intuitive line.
