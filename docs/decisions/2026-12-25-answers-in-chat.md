# The owner answers in chat, and the admin board is off

## The question

Where does the owner answer what a PR needs from her, and what counts as her answer? Until Dec 25 it was the admin dashboard's Pipeline: sessions raised questions on it, she picked an option or ticked a box, and a planned check ([#1734](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1734)) would have held every merge until she did. She had stopped using it: "I'm done using the admin board … I'm just mostly using Claude UI interfaces and terminals. And so I don't want to have to manually click options to say this is fine, this is fine. I'm just going to tell you this is fine."

## What we considered

- **The dashboard as the only proof** ([#1734](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1734)). The strongest: an answer is tied to her own sign-in, which no session can use. But every "this is fine" said in chat has to be said again with a tap.
- **Chat answers confirmed in one tap** ([#1829](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1829)). Sessions propose what she said and she confirms the list. Fewer taps, but still a second place to go.
- **Her words in chat, quoted on the PR** (chosen). Nothing for her to click, and anyone can read on the PR what she said, when and about which item. What it gives up: sessions post as her GitHub account, so nothing but the rule stops one writing a false quote.
- **Deleting the board.** She said "for now", so the code, the functions and the stored data all stay.

## What we chose

- Items for her still go on the PR and still hold its merge. She answers in the chat, the session writes her words under the item with the date, and that settles it. The rule is `orchestrate` "Her answer in chat settles the item".
- **Off:** the `Owner inbox` workflow's automatic runs (the pinned issue [#536](https://github.com/NovaMoonX/moondreams-dev-apps/issues/536) and the PR list sent to the dashboard), the `pipeline-pulse.sh` hook (session states, 🚩 lines and token use), and the Pipeline on the admin dashboard, its phone tiles and its listeners included.
- **Still on:** the rest of the admin dashboard (apps with their Usage, Settings and Features, Members, Firebase usage), each PR's status comment, the merge queue and lock, and every other check.
- **Kept from the two closed PRs**, as rules in place of a check: the quote carries her exact words and when she said them; an answer never moves to a question she wasn't asked; an item whose meaning changes is asked again; an unanswered item stays while what it asks about is in the PR.

## How it is held

`CLAUDE.md` "Items for the owner block the merge", `orchestrate` "Her answer in chat settles the item" and the merge gate in "Merging a run's PRs", and `automerge`. No check enforces it.

## Turning the board back on

1. Set `IS_PIPELINE_ON` in `src/screens/admin/constants.ts` to `true`.
2. Put the three `pipeline-pulse.sh` entries back in `.claude/settings.json`: `working` on UserPromptSubmit, `tool` on PostToolUse, `stop` on Stop.
3. Put the triggers back in `.github/workflows/owner-inbox.yml`: `issue_comment`, `pull_request`, `workflow_run` and the six-hourly schedule. `git log -p` on the file has them.
4. Undo the rule changes above. For the check that holds merges, start from the branches `owner-review-check` and `owner-review-confirm-all`.

## When to revisit

- The owner asks for one place that lists everything waiting on her.
- A merge goes through on an answer she didn't give. A separate GitHub account for sessions, which she said "not yet" to on Dec 22, is what would let a check prove who answered.
