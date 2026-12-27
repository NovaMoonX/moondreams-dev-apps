# How a Pinch recipe always says how it keeps

## The question

A recipe's "Keeping it" section (days in the fridge, days in the freezer, reheating, a tip) was filled in only when the source said so, and the rule was "never an estimate". Most recipes don't say, so most recipes had none. The owner asked for the opposite: "Just always fill it in. If our source doesn't provide the information, then we should fill it in."

## What we considered

- **Keep the old rule and only add a button.** The most cautious, but every new recipe would still arrive empty and need a tap. Lost to the owner's ask.
- **A fixed table by kind of dish** (soup 4 days, seafood 2). Predictable and free, but it can't tell a cream soup from a broth, says nothing about reheating, and a wrong category gives a wrong figure with full confidence.
- **Ask the assistant that adds a recipe, and stop there.** It costs nothing, since the assistant has the recipe in hand, but an assistant can leave a field out, and an older client doesn't know the field.
- **Make the field required for assistants.** It would always be sent, but an add that leaves it out would fail, over a detail Pinch can work out itself.
- **Store that a figure is an estimate.** It would let every screen label it, at the cost of one more field per part to keep true through edits, shares and undo. The form says it once, at the moment the person reviews; the edit history names Claude for a fill the person asked for.

## What we chose

- Every way in where something reads or sends the recipe fills it: the reader's prompt and schema, the assistant's `add_recipe`, and a server helper for what an assistant leaves out.
- The source comes first, then a cautious estimate, by one shared text, `RECIPE_CARE_GUIDE`.
- A recipe already saved is never changed on its own: it offers "Fill in with Claude", which fills only what is missing and can be undone.
- A recipe typed by hand, or saved from someone's share link, isn't filled on its own; it offers the same button. The person typing knows their dish, and a fill just after a share import would count as an edit and break that import's own Undo.
- An estimated freezer time is no sign of a make-ahead dish, so asking about leftovers and suggesting Freezer-friendly go by the batch (five or more servings) instead of by the time being there.
- A box of a dish that doesn't freeze well starts at a month in the freezer, not three.
- "Doesn't freeze well" is stored as its own answer (`doesNotFreeze`), because an empty freezer time had to mean "nobody has said".
- An assistant is told not to list the details while the person looks a recipe over, unless they ask.

## Why

The figures are advice the person can change, not a promise: the guide asks for the cautious end, a range uses its shorter end, and no copy says food is safe. Filling gaps only (`fillCareGaps`) means an estimate can never replace something the person or the source said. An assistant's client decides what it shows, so "don't list it" is a request, not something Pinch can enforce.

## How it is held

`.claude/rules/pinch.md` "A recipe's care is one optional row, one drawer section and one line"; `check:pinch-math` and `check:pinch-ingest` (the pure helpers and the reader's answer) and `check:pinch-outside` (an add with full, partial and no care, and a failing helper).

## When to revisit

If people correct the figures often, if a reading's estimate proves less cautious than the guide asks, or if Pinch starts sending these figures somewhere the person can't see and change them.
