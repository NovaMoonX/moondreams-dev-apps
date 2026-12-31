# How a recipe gets its keeping details

"Keeping it" says how many days a dish lasts in the fridge and the freezer, whether it freezes well at all, how to reheat it, and a tip.

## Who fills it in

| How the recipe arrives                   | What happens                                                                                                                                                                                                                                |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A link, photo, video, PDF or pasted text | The AI that reads the recipe fills it in: what the source says first, then a cautious guess for the rest. The form says when some of it was a guess, and you can change it before you save.                                                 |
| An assistant (Claude, ChatGPT) adds it   | The assistant is asked to send it. If it leaves some out, Pinch asks Claude for only the missing parts before saving. The assistant is asked not to read these details out unless you want them; whether it listens is up to the assistant. |
| You type it yourself                     | Nothing is filled in for you. The saved recipe offers **Fill in with Claude**.                                                                                                                                                              |
| You save it from someone's share link    | It keeps what they had. If something is missing, the recipe offers the same button.                                                                                                                                                         |
| It was saved before this existed         | Nothing changes until you tap the button.                                                                                                                                                                                                   |

## What the button does

It fills only what is missing and never changes what is there. It says what it did, with **Undo** beside it, and the recipe's history names Claude. If something can't be worked out, it says so and leaves it for you.

## When it can't

- **Claude doesn't answer in time while an assistant is adding a recipe** (eight seconds): the recipe is saved without the missing parts and offers the button.
- **The day's limit is reached:** Pepper and these fills share one daily limit per person. The button says to try again tomorrow; an assistant's add still saves.

## What else uses it

- The put-away buttons after cooking, and the date a new fridge or freezer box starts with. A dish that doesn't freeze well can still be frozen, but its date starts at a month instead of three.
- The page you share, if the recipe has any of it.
- **Not** whether you're asked about leftovers, and not "Freezer-friendly" on its own: both go by how much the recipe makes (five or more servings), since nearly every recipe now has a freezer time.

## The code

- [`functions/src/apps/pinch/care/`](../../../../functions/src/apps/pinch/care/): asks Claude for the missing parts, and saves only those.
- [`fillRecipeCare.ts`](../lib/fillRecipeCare.ts): the **Fill in with Claude** button.
