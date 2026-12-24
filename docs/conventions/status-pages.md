# Status pages

A status page tells the owner where an app stands, in about a minute on a phone. Every app's status page follows this, now and later (owner, Dec 24, 2026: "can we rewrite the status page to only mention what matters and for it to be written in a way that's easily readable? Should be a given for all status pages going forward. As of now, too much scrolling, too many blocks of text, too many points that don't matter beyond the moment of it's writing, updates only append rather than considering rewrites for cohesion.").

## What goes on it

Only what matters now, in this order:

1. **Waiting on her:** each decision or step that's hers, with a link to what she needs to act on it. The ones that hold a release come first.
2. **The next release:** what's left before it ships, then what's already in it, said as what people get.
3. **Progress:** what's done and what's being built, at a glance.
4. **What comes next.**

## What stays off it

- Merge times, check runs, retries and reruns.
- Bugs already fixed, and how something was built.
- Anything she has already answered.
- Dated log lines. History lives elsewhere: decisions in the app's decisions file, test runs in their own doc, lane detail in the lane notes.

## How it's written

- **Rewrite, don't append.** When something changes, change the line that's now wrong, or take it off. Read the whole section and keep it reading as one piece.
- **One plain line per item,** about 20 words, at the copy guide's reading level. No paragraphs. Every PR or issue named is a link.
- **Seven items at most** in a list that's always open; the rest go behind a closed **More** row. Take an item off once it's finished.
- **If it grows, cut before you add.** The page should still read in about a minute on a phone.
- **Read the live page before every edit,** and never publish from an older copy, so a change someone else made isn't lost.
- Each page carries these rules in a comment at its top, so every session that edits it sees them.

Most merges change one line on the page, or nothing.
