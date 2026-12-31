# Guides: how each part works, kept current

A guide explains one part of an app from end to end, so the owner can read how it works without the code, and a session can learn it without reading the whole repo. Every part that needs one has one, and it's kept up to date.

The owner, Dec 31: "Going forward, we should outline procedures and everything should be outlined, kept up to date. That way I can go in and I can read how things are currently working, and you can more so easily gauge these without having to do a complete read of the repo." And: "make sure it's very parsable and understandable, explaining things from end to end from different perspectives as needed, in a way that's understandable and doesn't miss critical technical considerations or decisions."

**Every guide is on one list: [`docs/README.md`](../README.md).** A session reads that list, then the guide, before it changes or explains how something works.

## When a part needs a guide

Any one of these is enough:

- It has several paths, steps or conditions (a calculation, an intake such as email, a sync, a sharing level).
- Something happens by itself (a scheduled job, a notification, a clean-up).
- More than one side takes part (the person, the owner, the server, a session).
- The owner has asked how it works, or has steps of his own in it.

A single screen, a small setting or a one-step action needs none.

## Keeping it true

- **Same pull request.** A PR that changes how something works changes its guide too. A PR that builds a new part that needs a guide writes it.
- **Now, not history.** A guide says how things work on main today. When something changes, rewrite the line that's wrong; never add "since December" or "this used to". Why it was decided goes in a [decision record](../decisions/README.md), and the guide links it.
- **Not built yet** is said in one line at most, with its issue, and never described as if it worked.
- **Say what you checked.** Every number, time and "who can see it" comes from the code on main, not from a plan or a PR's text.

## What a guide looks like

One file, read in about five minutes. A part that needs longer is two guides. Leave out a section that has nothing in it.

1. **Title and opening.** `# How problem reports work`, then one or two sentences: what it does and who it's for.
2. **`## At a glance`.** The whole path in 4 to 9 numbered steps. Each says who does it: the person, the phone, the server, the owner or a session.
3. **One section for each side that takes part**, named for that side:
   - **The person using it:** what they see, tap and are told.
   - **The owner:** what he can see and do himself, with the exact steps, and what waits for his yes.
   - **The server:** what happens by itself, and when.
   - **A session:** what Claude does, what it may never do, and what still works when no session is running.
4. **`## What's saved`.** What, who can read it, what deletes it and when.
5. **`## When something goes wrong`.** No signal, a failed job, a limit reached: what happens, and who finds out.
6. **`## Good to know`.** The limits, costs and decisions someone could trip over, each with its reason in a line and a link to its record.
7. **`## The code`.** Always last. One line for each file or folder: a link, then what it does. This is also the list the check reads (below).

**How it's written:** the [copy guide](copy.md)'s plain words. Short sections, a table when things are compared, a real example with made-up names. No code names before **The code**, except in a page written for sessions. This repo is public, so no real people, places or reports.

## Where it lives

- **A web app:** `src/apps/<app>/how-it-works/<name>.md`, with its line in that folder's `README.md`.
- **A phone app:** `docs/<app>/<name>.md`.
- **Shared by several apps:** `docs/<name>.md`.

Then add its line to [`docs/README.md`](../README.md), as the question it answers.

## The check

`scripts/checks/guides.ts` runs on every PR in this repo. A guide with **The code** is matched to the files and folders it links there (a folder covers everything in it).

**It fails when** a PR changes that code and leaves the guide as it was. Do one of these:

- change the guide, or
- say why it's still right, in the PR's description: `**Guides:** [How voice works](docs/voice.md) is still right: the retry moved to its own file and waits just as long.`

A group PR carries the **Guides:** lines of the PRs in it.

**It stays quiet for** tests, pictures, docs, comments, imports, formatting and files that only moved. A small change still counts: one number, such as 30 days, can make a guide wrong.

It also fails when a guide isn't on the list, when the list or **The code** links something that isn't there, and when a guide loses its **The code** section.

It can't tell whether a guide is true, or that a new part has none. The technical reviewer looks for both.

**Link the code that decides how it works,** not every file it touches. A guide that covers a whole app is asked about on every PR, and people stop reading it.
