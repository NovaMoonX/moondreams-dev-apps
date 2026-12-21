# An outside assistant can take back any change in a recipe's history

## The question

Pinch keeps a history of every change to a recipe (the person's, Pepper's and outside assistants'). When the person tells an outside assistant "undo that", which changes may it go back to, and behind which switch?

## What we considered

- **Only the assistants' own changes.** Narrowest, but the person's "undo that" is often about an edit made in Pinch itself, and Pinch's own Go back already undoes any change. It would make the assistant refuse what the person can do in two taps.
- **Any change, behind a new permission.** Clear to read, but a second switch beside Edit recipes adds a step for an act that is reversible and already needs Edit recipes to be on.
- **Any change, behind the existing Edit recipes permission.** Chosen.

## What we chose

- `take_back_change` is a `changesExisting: true` action in Pinch's manifest, behind Edit recipes.
- The assistant confirms with the person first, then goes back to before any change in the history, the person's own included.
- The take-back is itself a new entry in the history and can be undone in Pinch or Helm like any other recipe update.
- Existing grants with Edit recipes gain it at once (stated in PR #1625).

## Why

The owner chose it in the approved plan (2026-12-20). Pinch's own Go back undoes any change, so the assistant gets no power the person lacks, and the act is recorded and reversible, so a separate switch would only add a step.

## How it is held

`docs/conventions/connections.md` "Every app's assistant tools follow the same rules" (4); the manifest's `take_back_change` with `changesExisting: true`; `check:helm-undo`.

## When to revisit

If people report an assistant undoing their edits without being asked, move it behind its own permission or limit it to the assistants' own changes.
