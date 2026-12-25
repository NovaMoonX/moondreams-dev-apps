---
name: orchestrate
description: Run large or multi-issue work as an orchestrator. You (the session model) plan, brief, integrate and verify, and cheaper agents (implementer, validator, reviewers) do the building, checking and reviewing, with the review sized to the PR. Also keeps each PR's status comment. Use without being asked whenever a task spans more than one issue, will likely change about 1,000 lines or more, was planned in plan mode, a plan was just approved, or several issues are assigned to be worked in order.
---

# Orchestrate

You are the one who knows everything: the request, the plan, the conventions, what each agent did. Agents know only their brief. So you keep the decisions and the final read, and you hand out work whose outcome you can check by reading a diff or a report.

## Who does what

| Work | Who | Why |
|---|---|---|
| The plan, the decisions, the briefs, cross-file integration, the final read of every diff, the PR body and status | **you** | Needs the whole context. |
| A planned chunk with named files and a clear "done when" (a component, a thunk and its callers, a migration of N call sites, a doc rewrite) | `implementer` (sonnet) | Long edit loops are cheaper on Sonnet; the brief carries what it needs. |
| Typecheck, eslint, `check:*`, the repo-rule greps | `validator` (haiku) | Mechanical; a long output reduced to failures. |
| A search across many files when you need only the answer | `Explore` | Keeps file dumps out of your context. |
| Keeping several PRs current with their bases at once | `pr-syncer` (haiku) over `scripts/prSync.sh` | Git answers it exactly; for one PR, run the command yourself. |
| Review | sized, below | |
| Planning a new app | `plan-app` | |

**An agent added in this session** (a new `.claude/agents/*.md`) can't be spawned by name until the next session; until then spawn `general-purpose` with `model` from that file's frontmatter and a prompt that starts "Read `.claude/agents/<name>.md` and follow it as your instructions", then the brief.

**Do it yourself** when it is a few tool calls, when the change needs this conversation's context to get right, or when writing the brief would take as long as the change. Each agent starts a fresh context (the system prompt, `CLAUDE.md`, the files it reads), so a one-step task costs more delegated than done; delegation pays on a long loop. Model choice: an agent's frontmatter decides; pass `model` only when the owner asked for one. You plan on the session's model unless the owner says otherwise.

## Briefing an agent

Every brief has: the goal in one line; the files to touch (and not to touch); what is already decided or ruled out; the `docs/conventions/` files and the app rules file that apply; "done when" as checks it can run (the repo's full `npm run typecheck`, never a narrower tsconfig, since CI's covers scripts, seeds and checks too); the report shape. Independent chunks go out together in one message, each implementer with `isolation: "worktree"` when two might touch nearby code. That worktree starts from `main`, not your branch, so work that builds on unmerged commits (a stacked PR, a PR waiting to merge) gets a `git worktree add <path> -b <local> <your head>` you make first, named in the brief, instead. Then:

1. Read every diff an agent returns (`git diff` in its worktree) before it lands. You own each line; an agent's "done" is a claim.
2. Bring it into the branch, run `validator`, fix or send back what fails.
3. Commit in coherent steps. Agents never commit or push (the one exception is `stack-pr-reviewer`, which commits its fix and syncs the stack it was handed), and an agent that needs another revision works in its own `git worktree`, never a checkout in yours. A worktree you run the app from first gets the main checkout's untracked `.env.local` and `node_modules` linked in: without the env file the page throws `auth/invalid-api-key`, and a design and a product review came back from code alone (Helm 103).
4. **Prove each push landed.** Read `git push`'s own output (never piped through `tail` or `-q`) and check `git status -sb` names your branch, not `HEAD (no branch)`. Before a review starts, check the SHA it reads contains every fix commit (`git merge-base --is-ancestor <fix> origin/<branch>`). A detached checkout once turned two pushes into silent no-ops and a whole fix round went unreviewed.

## Writing a plan

The plan is for the owner, and its job is to lighten their mental load (owner: "the plan is so dense"). Keep it to a short page with plain bullets:

- **Platforms:** one line in every plan, web, mobile or both, and for mobile which of iOS and Android (`plan-check.sh` sends back a plan without it). A mobile plan also covers the phone states it touches (`mobile-design.md` "Phone states") and how it ships (`mobile-release.md`: pooled, an `ota` update or a version bump).
- **The idea** in a line or two, and **what the person will see or be able to do**. When the app has people (`PRODUCT.md` "Who It Is For"), name the one it serves.
- **What counts** (the criteria) when the request has them, with any change you made to them in a clause.
- **A layout said phone first.** Any arrangement the plan describes (a direction, columns, what sits beside what) says how it looks on a phone, then how it changes on wider screens (owner, Runway money routes: "left to right" was written with no screen size).
- **Under the hood**, a few short one-line bullets on how the thing works where that is worth the owner knowing (owner, Runway fresh balances: "the technical section lately hasn't been too helpful… treat it like noise"; an under-the-hood section "for things that are worth raising"): how a figure is worked out (pending is the balance less what is available), how often something is asked and why that often (a limit, a cost), what happens when an outside service fails or refuses, a new cloud function or stored data in a few words, and whether a behaviour is shared or app-specific when that is a choice. Write it in the person's terms, not the code's, and never list plumbing (a new prop, a selector, a transaction). Anything not named is unchanged, so never write "no new functions". Leave the section out when nothing qualifies. Tune it from the owner's feedback.
- **Nomos**, one line whenever the plan changes what an app stores or what a person does in it: what Nomos, Helm's assistant, can now read, answer or do there, what the outside assistants and connected apps or services gain, any gap it opens or closes, or that none is affected and why (`connections.md` "Every app is planned and changed with Nomos in mind").
- **The way back**, one line whenever the plan adds an action or capability that changes the person's things: how the person takes it back (an Undo where they made it, by asking the assistant, in part when the act did several things), or what can't come back and how the plan asks first (product "Every action can be undone").
- **Where a notification lands**, a line or two whenever the plan sends one: what the tap opens (exists, to build, or an existing screen narrowed to it), what the person does there, how they reach it without the notification, and what it shows late, done or gone, with its words tried on many items (product "A notification opens what it is about").
- **Debug view**, one line in every plan: what a debug viewer will see (the raw answer, why it did or didn't, a trail, Copy report) or "nothing" and why (`docs/conventions/debug.md`).
- **Decisions for the owner**, only the ones that are uncertain or risky, each a 🚩 question with your recommendation and, right under it, a link to a screenshot of each option or of the current state (CLAUDE.md "Every work round ends with the same card"). When none are left, say "No open decisions." **Before a question goes in, ask: would I bet on my recommendation, and can a later PR change it cheaply?** If both are yes, it is a call, not a question: make it and name it under the plan's "I'll decide" line. That covers which items a list or setting includes, where a setting is kept when the app already keeps one like it (synced like its neighbours), a wording window or cap, a threshold the owner's own words suggest, and any choice a convention or an earlier decision already answers. A question is left only for what is hard to undo (data, money, anything published), truly a matter of the owner's taste with no lean either way, or a trade-off the owner must weigh (owner, Runway Home sections: "these are things which you could have decided for me… it's time we start loosening this").
- **Built past the owner's words, and pushed back on.** Before drafting from the owner's idea, list what it implies beyond what they said: the other kinds of thing it touches (a tip for alerts implies tips for receipts and deposits), each level or setting the person may be on, the first visit and the repeat one, and how reliably the app can detect what the idea depends on; a plan that changes how money, items or records move between places first traces each story start to finish with its branches (a refund, a payment scheduled, a move, the wrong source) following where the money or item physically sits after each step and what each place's own screen says about it then (money passing through an account on its way elsewhere included), and publishes the trace beside the plan (owner, Runway accounts and cards: "trace all the user stories from start to finish"). Put the useful ones in. Where the idea has a gap or a risk, say so with a reason and a better path, as an adviser would; the owner decides (owner, Runway forward anything: "build upon my ideas… you can be adversarial, helpful in adversarial, guiding"). A 🚩 question carries a plain example of what the person sees under each answer, since a bare "should X stop counting?" was unreadable. A plan given in chat rather than through ExitPlanMode is still checked: pipe it as `{"tool_input":{"plan":…}}` into `.claude/hooks/plan-check.sh` before sending (owner, Runway start level: a 🚩 sent in chat skipped the hook and arrived with no example).
- **One record from many sources.** When the plan brings the same thing in from more than one source (a store's receipt and a bank's alert for one purchase, an import and a link), say how duplicates become one record, how a later update (an order that changed) reaches it, and where the person sees the sources together.
- **Leaving partway**, a line or two whenever the plan adds a flow of several steps (a setup, a walkthrough, a sequence): what the person finds when they leave midway and come back, on this device and another, what ticks itself, and what is left half-done in the meantime (owner, Runway email setup: "a product, design, and technical consideration, always").
- **The journey**, one line per moment, whenever the plan adds or changes a feature a person uses over time: first setup, each later edit, changing their mind, removing the thing, partial amounts, what happens to what is left and what a skip means (owner, Runway: "what happens if a user changes their mind afterwards? What if a user removes the pay?"). It counts toward the plan's length like any other bullet.
- **How we'll catch this next time**, last, in every plan and every follow-up that answers the owner's feedback: each change to the pipeline the feedback showed (a review that now checks for something, a new convention, a template line), one line each, each marked **site-wide** or **this app** so the owner sees its reach (owner, Runway email setup), and each led by the general lesson, with this case as its example and what a search of the other apps found (`pipeline.md`, same bullet, "Each lesson is written for the general case"). It comes from the miss review every feedback round starts with (`pipeline.md` "Every round of the owner's feedback starts with a miss review"): every item the owner raised that a step could have caught gets its line, and `plan-check.sh` sends back a plan without the section. Leave it out only when nothing about the process changes, and say so in one line.

Leave out the files, selectors, data paths, verification steps, docs to update and review sizing (Under the hood says how it works, never where in the code it lives). They are yours to get right, and they belong in the PR's How it works and evidence blocks. Keep paragraphs and nested bullets out of the plan. These rules replace plan mode's default template, whose Context, Files and Verification sections never appear; in plan mode the prompt hook states them, and `.claude/hooks/plan-check.sh` (before ExitPlanMode) sends back a plan with paths, code spans, nested bullets, those sections or more than 350 words (owner: "it should not have been missed").

**A plan that leans on an outside service is grounded in that service's own docs before the owner sees it.** Read the provider's official pages (its docs, API reference, pricing and help pages; `llms.txt` and `.md` versions when it offers them) for every fact the plan rests on: what it supports (including each thing the plan asks the person to do there, such as typing a memo, checked for every case the plan covers, one provider and between two), what it costs, the steps the owner will click, and, when the plan draws or fills that service's own surface (a pass, a notification, an email), its template pages and real examples of how it renders. Search results and third-party guides only point to those pages; a fact you could only find there is marked unconfirmed in the plan. A fetch tool that fails on a host the network allows (a lookup error rather than the proxy's refusal) is not a block: read the page with `curl` through Bash and save it in the scratchpad, so the record can quote it later. When the session's network blocks the provider, ask for the exact hosts with the environment tools at once, without asking in chat first, and wait for the read rather than planning around it (owner, Helm MCP: "read docs, so our information is grounded. That's the standard going forward"). The same holds for a planning agent's brief (`plan-app`'s tech planner included). A decision the grounding settles is written up in `docs/decisions/` with those pages quoted and linked (`CLAUDE.md` "Record how a key or non-obvious decision was reached").

**Before the owner sees a draft that changes what a person sees, it gets a lens pass.** Spawn one `product-reviewer` (read-only, no app run) with the draft, the app's rules file and `docs/conventions/design-ux.md`, `product.md`; it answers only: does a screen already show this figure or idea (fold it in rather than add a parallel row), what each screen, row or figure the plan touches opens when tapped and shows at zero, where the person learns why when the app decides something on its own, how the person moves each status the plan adds on to the next (a "Start by" with nothing that marks it started is stuck), each shape every input the plan brings in can arrive in (none, one, several, over the cap, mixed kinds, a repeat) and what the plan does with each, which gesture a phone person already expects for the act (press and hold to pick up, swipe to dismiss) and whether the plan offers it, which shared design or product rule each touched screen must meet, whether a screen made of several summary cards lets the person arrange and hide them (owner, Runway Home), what happens when the person does less than an ask, or does it in two goes, whether a flow the person starts (a cook, a session, a draft) can be started a second time while the first is still going and what that second start does (owner, Pinch cooking: a second recipe meant a second browser tab), and which other asks on the same screen an answer changes (owner, Runway card moves). Fold its answers into the draft; a plan with no visible change skips it (owner, Runway bills cover: four rounds of product and design catches the first plan should have had).

**A plan that took more than one round ends in a plan retro.** When the owner approves it, compare the first draft with the approved one: each change the owner asked for gets a lens (product, design or technical) and why the first draft missed it. Sort each lesson before writing it: one that holds in any app is written as a general, checkable rule in the narrowest shared convention (folded into the rule it widens, worded with no app's nouns, naming what to look at so a reviewer can apply it), one tied to one app's data or words goes in that app's rules file, and one you aren't sure generalises is proposed to the owner instead; a miss the lens pass should have caught also sharpens its questions above. Say the lessons in three lines at most and log them in `pipeline-log.md`.

**A staged plan places every issue.** Each issue has a stage, and no stage ends on a screen a later stage rebuilds. An idea the owner saves for later gets its own issue the same day, so it is never only in the chat.

**Back in plan mode with nothing new to plan.** A restarted session can come back in plan mode after the owner approved the plan and switched to Auto, though nobody switched it. When nothing new needs a decision, the plan is one line ("Nothing new: PR #N is built and waiting on you."), never a repeat of what was already agreed (owner: "there's nothing new for me to look at").

**Iterating on owner feedback.** When the owner answers a review or adds follow-ups (in plan mode or not), the plan covers only that message: each answer and what it changes, and the questions they asked. Never re-output the earlier plan or what is already built (owner: "the plan should be focused on my last message").

## Several issues in order

When the owner assigns a list of issues, work them in order, one PR each (stacked when one builds on the last), and for each: plan it from the issue's checklists, build it through the table above, validate, size and run the review, fix, push, and refresh that PR's **status comment** before starting the next. The owner opens any PR and reads where it stands without scrolling the conversation.

**A run never goes quiet.** Finishing one issue is not the end of the round: start the next in the same turn, and close with the card only when the run is finished or waits on the owner (owner, Helm MVP: a session finished Issue 9, posted its wrap-up and sat idle until asked "Still working?"). A turn may end mid-run only while something will wake the session: a background agent or task still working (its completion wakes you), or a `send_later` check-in for what lives outside (CI, a deploy, the merge line). `npm run -s run:state` records it, and the `run-keepalive.sh` Stop hook holds a turn that would end with nothing in flight and names the next step:

- `start "<the run>"` when the run begins, `next "<step>"` as each issue closes;
- `wait "<what wakes you>"` after scheduling a check-in (it lapses after 110 minutes, since background tasks stop at two hours);
- `block "<what the owner must do>"` when only the owner can move it, and `done` when the last PR is wrapped up.

## Keeping your PRs current

"Current" means one thing: the PR's own base (main, or the PR beneath it in a stack) is merged into its branch. Its diff against that base stays exactly its own changes; nothing from another open PR ever enters it, and unrelated PRs are never stacked on each other. The session that opened a PR keeps it current for as long as it watches it, so the owner never has to ask.

1. **Watch every PR you open.** Subscribe to its activity right after opening it, without asking (`CLAUDE.md` "Every PR ends the same way"). A stacked PR also records its base: `git config branch.<head>.prBase <base>`.
2. **Main moving wakes you, at no cost until it does.** The `PR sync check` workflow (`.github/workflows/pr-sync-check.yml`, git only, no tokens) runs on every push to main, on each PR push and every six hours, and labels each open PR `behind-base` or `merge-conflict`. On a PR you watch, that label is an event, as is the harness's merge-conflict notice. The Stop hook also checks your current branch on every push. A label is not sure to wake you, so **every wake on a PR you watch starts with `npm run -s prs:check -- <head>:<base>`** (a CI result, a review, ready for review, a check-in), before you report anything about it; "CI green" never stands for "mergeable" (owner: a PR went ready for review with a conflict the session had not looked for).
3. **On the event, run one command.** `npm run -s prs:sync -- <head>:<base>` merges the base in and pushes when it merges cleanly (`scripts/prSync.sh`, `git merge-tree`, no checkout; it never touches a branch you didn't name), then `git pull --ff-only` in your checkout. A sync that brings in another PR touching the same app is also read for what it means for this one ("Merging a run's PRs", "What changed underneath"). That is one tool call: spawn `pr-syncer` (haiku) only when you drive several PRs at once (a stack or a run, bottom of the stack first), where its loop saves your turns.
4. **On a conflict, resolve it yourself and tell the owner; never ask them to.**

   | What conflicts | Who resolves it | How |
   |---|---|---|
   | Lockfiles, generated files | you, or `implementer` (sonnet) when it is large | Regenerate with the repo's tooling, never by hand. |
   | Both sides adding to the same list, table or doc | you, or `implementer` | Keep both, in the order each side meant. |
   | Code | you | You hold the PR's intent: keep both sides' behaviour where they combine, and main's behaviour with the PR's change rebuilt on top where they can't. |

   Merge, never rebase or force-push. **A force-push is always refused in these sessions, so never try one, even with `--force-with-lease` and even where a default says it is fine** (owner: "I don't see why you keep doing it every single session"). When a branch has to restart from main because its PR merged, `git checkout -B <branch> origin/main`, commit the new work, then `git merge -s ours origin/<branch>` (keeps main's tree, absorbs the old history) and push normally; the PR's diff is then only the new work. Validate as for any push, push, and say in the status comment what conflicted and what you chose. Only where one side's behaviour had to give way, add a "Must do: check the conflict resolution in `<file>`" line to the status comment so the owner knows to look.
5. **Stay cheap between events.** Your safety-net check-in rules stand (about 50 minutes after the last activity, then every four hours, stopping after three quiet ones). A quiet check-in re-arms without a message. Put the PR's freshness in its status comment's "Last verified" line.

## Merging a run's PRs

The owner merges, unless they hand the merges over. "Merge them through" (in chat or in a PR comment) lets you merge this run's open PRs down their merge order; it covers the PRs open when it was given, and a PR opened later needs its own go. "automerge" (the `automerge` skill) is a standing go for the PRs a session drives, held back by anything the owner should decide or know. Say in each status comment's Next moves that you are merging, and on whose go.

**One merge into main at a time, across every session.** Every merge, on any go (automerge, "merge them through", a PR the owner asked you to merge), goes through the merge lock, and nothing merges while a deploy runs. The go is permission to join the line, never to merge at once.

- **Busy** means the lock is held (`npm run merge:lock -- status` exits 2 and names the PR and session; exit 1 means origin could not be read, which is never free) or `firebase-hosting-merge.yml` has a run queued or in progress (`actions_list` `list_workflow_runs` with that file). The owner merging by hand shows up as the deploy.
- **The line** is the pinned "🔀 Merge queue" issue ([#573](https://github.com/NovaMoonX/moondreams-dev-apps/issues/573); search the title if it moves). A PR that is ready (every gate below holds but the conflict and the lock) gets one comment there from its session: the PR link, the session link, what it builds on, the areas it touches, and the time it became ready; the session edits that comment's time each time it checks, and once its PR merges or leaves the line edits it to one line, "Merged" or "Left the line" (a session may not be able to delete a comment). It edits its comment by the id it got when posting (`gh api -X PATCH …/issues/comments/<id>`), never `gh issue comment --edit-last`, which picks the account's newest-updated comment and can rewrite another session's. Order: a PR goes after anything it is stacked on; otherwise the oldest ready time goes first. A comment whose time is over 30 minutes old is a session that stopped checking, and is skipped (and named in your status comment), never deleted by another session.
- **Waiting** is said where the owner looks: the status comment's Next moves reads "Waiting to merge: behind [#N](link) (its session's link), lock held since 16:05" or "behind the deploy of [#N](link)", and so does your reply. Check again every 10 minutes (`send_later`) and on every event from your PR; never poll with `sleep`. Reading another session's queue comment, lock or deploy is the one place this session looks at another's PRs, and it is only to wait its turn.
- **Your turn:** the lock is free, nothing is deploying, and no live comment is ahead of yours. Take it (`npm run merge:lock -- take <pr> <your session link>`; exit 2 means someone took it first, so wait again), then merge the base into your branch and wait for CI on that head. Right before merging, fetch main again: if it moved (a merge by hand takes no lock), merge it in and wait for CI again. Merge, mark your queue comment merged, and keep the lock until the deploy has finished, checking with `send_later`; release it (`npm run merge:lock -- release <pr>`) when the deploy succeeds or fails. A run that stops anywhere between taking and releasing releases before it hands back: a failed gate, a conflict that needs the owner, the owner saying stop.
- **Free the lock yourself, every time,** as soon as the deploy after your merge ends, and before handing back from any stop. **A lock left behind frees itself** (`scripts/mergeLock.sh`): once its PR is merged or closed and main isn't deploying, or once it is 60 minutes old whatever its PR says. `status` then reports it free and `take` takes it, writing which lock lapsed. That's a safety net for a session that stopped, not a reason to hold the lock longer. To clear a lock sooner (its session idle and the lock over 90 minutes old), message that session first (`send_message`), and break it only when that gets no answer (`npm run merge:lock -- break <pr> "<why>"`), saying so in your status comment.

For each PR, in order:

1. **Gate it.** Merge only when every one holds on the current head, and never with admin rights or past a failing check:
   - CI is green: the required runs exist on the current head and passed. A head with no runs at all (GitHub dropped the push event) is not green; the next real commit brings them, never an empty one.
   - There is no conflict with the base.
   - Claude Approvals passes, where the repo runs it.
   - Every `(who: owner)` item on it, in its body and its status comment, is ticked with her answer quoted under it ("Her answer in chat settles the item"), and whatever that answer asks for is done on this head. An unticked one, or a tick with no answer under it, is open. Answers she gave on the dashboard before Dec 25 still count: a tick with an `(owner: …)` note, or her pick in the PR comment the dashboard posted (it carries `<!-- pipeline-answer:… -->`). A PR with an open item is skipped, along with those after it that depend on it, and the rest go on.
   - No owner comment or review on it is left unanswered.
   - The last review and screenshots covered this head; otherwise run what the push needed first.
   - What landed on main since the branch was cut has been read, not only merged: for each merged PR touching the same app (`git log <merge-base>..origin/main -- src/apps/<app> functions/src/apps/<app>`), decide whether this PR's work now needs changing, adding to or removing (a screen it redesigned, a helper it replaced, a flow it moved), do it, and say what was found in the status comment, "nothing to change" included (owner: "not only to address merge conflicts, but to see if anything that's been done needs to be changed").
   - **What changed underneath was weighed, not only merged.** Before the merge (and whenever main brings in another PR that touches the same app), read what landed on main in that app since the PR's base (`git log <old-base>..origin/main -- src/apps/<id> functions/src/apps/<id>` and each PR's overview) and ask of each: does this PR now need to change, add or remove something to fit it (a screen it redraws, a write path it should stamp, a copy rule, a helper it duplicates, a flow it replaced)? Make those changes in the PR, re-run the review for what they touch, and say in the status comment what landed and what it changed, or that it changed nothing. A clean `git merge` proves only that the text fits (owner: "not only to address merge conflicts, but to see if anything that's been done needs to be changed, added to, or removed").
   - A stacked PR's base has merged.
   - You hold the merge lock and nothing is deploying (above). A run of several PRs takes it once per PR, so another session's PR can go between them.
2. **Merge it.** Mark it ready for review, then merge it the way the repo's history does (squash, the PR's title as the commit title, its number appended).
3. **Wait for its deploy.** `firebase-hosting-merge.yml` must succeed on the merge commit before the lock is released. A failed deploy stops the run: release the lock, report it, and fix it if it is yours.
4. **Keep the rest current.** Merge the new base into the remaining PRs (above), and wait for their CI on the new heads before the next merge.

Stop and tell the owner when:
- a gate can't be made to pass within the PR's own scope;
- a conflict needs one side's behaviour to give way;
- a deploy fails;
- the owner says stop.

After the last merge, check that each `Resolves` issue closed and that the workflows finished, then unsubscribe from the merged PRs and say what shipped in one line each.

## Improving as you go

Every task feeds `docs/conventions/pipeline.md` "The pipeline improves itself": change a step when you are confident, propose it to the owner when you are not, log both, and end an orchestrated run with its short retro.

## Sizing the review

Measure the PR against its base with `git diff --shortstat <base>...HEAD -- . ':(exclude)*.md'` (lines of code: Markdown and lockfiles never raise the size, since a doc moved between files counts twice) and the areas it touches, and record the size and why in the PR body's Review block. A change to the convention docs or agent files is checked by reading it against what it replaces (a line check that nothing was lost, and the moved rules read in their new place), not by its line count.

| Size | When | Review |
|---|---|---|
| **S** | ≤300 changed lines, and no rules, indexes, functions, public page or shared component (`src/components`, `src/ui`, `src/hooks`, `src/index.css`) | `validator`, then one `technical-reviewer`. |
| **M** | ≤1,500 lines, or any visible change | `validator`; `technical-reviewer`, plus `product-reviewer` and `design-reviewer` when anything visible changed (two separate agents: a product brief never also asks for the design pass, which measures what a product walk only glances at). |
| **L** | >1,500 lines, or touches rules, indexes, functions, a public page or a shared component | `validator`; split the diff into **shards** by area (rules and data, functions, each app's UI, shared components, docs) of about 1,500 lines at most; one reviewer of the fitting kind per shard in parallel (technical for code and rules; product and design per app with visible changes); then `lead-reviewer` (opus) gets the shard map and every report, verifies each finding against the code, drops noise and does the cross-shard pass, and you fix what it confirms. Skip `lead-reviewer` when every shard came back with no findings and the PR changes no rules or indexes; you still do its cross-shard pass yourself (both ends of each assumed contract, files two shards touched), and say so in the Review block. |

**Reviewers ask each other through you, and the one that already looked answers.** Keep every reviewer's agent id. When findings or improvements carry `questionFor` (`technical`, `product` or `design`), send each role's questions to that role's reviewer from this review (`SendMessage`, one message per reviewer, its context kept), never tracing them yourself or spawning a fresh one: the technical reviewer answers with the cause at file:line and the smallest fix there (fix at that cause, never by patching the screen), the product reviewer with whether the person needs it and must act on it, the design reviewer with the pattern that shows it. An improvement is weighed like a finding: make it when it serves the journey, or list it as a follow-up with why not. When nothing carries a question, nothing extra runs. In an L review, send each question to the technical shard reviewer that owns the cited code.

Reviewers that run at the same time against one emulator never share a seeded account they may write to: give each its own account (or tell all but one to only read), and tell each to list what it wrote. A read-only brief names the controls that write on the first tap (a take-back row, a one-tap Mark paid, a toggle), since "stop before the final save" doesn't cover a row with no save step (Runway Issue 85: a design pass took a seeded payment back while the product pass was writing). Two Runway passes on one account reported each other's saves as bugs (a cut line that "moved", a group count that changed). A state that one tap uses up (an offer, an invite, a first-run card) needs one untouched copy per reviewer that walks it, and a reseed after your own test of it before the reviewers start; check the briefed screen is really there before sending them (Helm Issue 120: the session's own send test took the only offer, and both visual passes came back partial). An app that won't start (the emulators fail in the sandbox) never skips the product and design reviewers: give them the harness page's URL and fixtures (`pr-wrap-up` "An environment failure is not a reason to skip"); A-List release days shipped two misses the reviewers would have caught. A reviewer drives the pushed head and its brief names that commit; a fix made while a review runs is named to it (or the finding re-checked on the head before it is reported), since a walk of an older build reports what is already fixed (Runway tabs: a product pass on the build before the overlay fix reported that bug as a blocker). A docs-only or comment-only change needs no review agents; `validator` is enough. A follow-up push reviews only what changed since the last review, at the size of that delta, unless it touches an area the last review didn't cover. When the owner says a review should have caught something, fix the agent per `docs/conventions/agents.md`.

## The PR status comment

Each PR you drive has one comment that starts with `<!-- pr-status -->`, which you rewrite in place (never a new comment) after every push, review round and decision. It is the record of where the PR stands, for the owner and for the next session; nothing collects it anywhere else (the admin board and the "📥 Owner inbox" issue are off: `docs/decisions/2026-12-25-answers-in-chat.md`), so **every item for the owner is also asked in the chat.** An item is an unchecked `- [ ]` line carrying `(who: owner)`, written as a question a person can answer without opening the PR, with each option on a line indented under it, its screenshot on that line and `(Recommended)` on your pick. **A step the owner does, rather than a question they answer** (create a secret, check a setting, a device check only where the emulated phone cannot show it: CLAUDE.md "What you need to do"), is a statement with no question mark and no options, tagged `(to do)`, that names the command to run or the exact clicks (CLAUDE.md "Every step the owner must do is something to run"), never a bare step; write a question with a `?`, so it is never mistaken for a step. **The heading's state decides when the owner is asked:** it stays `in progress`, with nothing asked yet, until the review sized to the PR has come back, its findings are fixed and the screenshots are retaken; then `ready when you are`, or `blocked` when an answer is needed before you can go on (a blocking question is asked at once under `blocked`, never held). Don't end a round with 🚩 lines about work a running review may change. Notes go under **Good to know**, the light calls you made on the owner's behalf under **Decisions I made for you**, and images under **New screenshots**. What she says in chat about a decision or a follow-up is new work on that PR (change it, and say so in "Since last update"), or a new issue when the PR is already merged; drop the lines she has dealt with, so a rewritten status never brings one back. A decision or follow-up never holds a merge. The PR body's first line under the `Resolves` lines links to it: `📋 Status: <one line>`. Its shape:

```markdown
<!-- pr-status -->
<!-- session: <this session's URL, from the Claude-Session line> -->
## 📋 Status · <ready to merge | blocked | in progress> · <short sha>
**Session:** <a two-to-four-word name for what this session is doing, the same on every PR it drives ("Runway cards")>

**Must do before merge**
- [ ] <red CI, conflicts, a blocking finding, an owner decision, a secret to create> (who: you / owner)
- [ ] <an item for Nova: a key decision, something that doesn't work as expected or could mislead, a possible concern; never a bug that is being fixed and needs nothing from her> (who: owner)

**Should do**
- [ ] <optional findings carried, a follow-up worth doing in this PR>
- [ ] <a decision, asked as a question with its options: "History's header: A, B or C?"> (who: owner)
  - A, <what it is> (Recommended): <screenshot URL>
  - B, <what it is>: <screenshot URL>
- [ ] <a choice of several: "Which cards show the count? Pick any."> (who: owner)
  - Bills
  - Envelopes

**Next moves**
- <what you would do next, or suggest the owner does: a decision to make, the next issue>

**Where this sits**
| Merge | Issue | PR | State |
|---|---|---|---|
| – | <App> 3: … (#123) | #456 | ✅ merged |
| 1st | <App> 4: … (#124) | this PR | ✅ ready |
| 2nd | <App> 5: … (#125) | #457 | ✅ ready |
| – | <App> 6: … (#126) | – | ⏭ next |

**Merge order:** <one line on why this order: smallest and least shared first; a PR whose code another builds on before it; the one touching shared files last; or "stacked: bottom first">

**Pipeline proposals** (only when there are any; `docs/conventions/pipeline.md` "The pipeline improves itself")
- <a change to a skill, hook, agent or convention you aren't sure the owner wants: the change, the evidence, the cost either way>

**Decisions I made for you** (only when there are any; only the calls that matter, `CLAUDE.md` "A PR body reads from the person's side first": hard to revert, a big change to what a person sees or does, or the technical setup; they never hold a merge)
- <the call, then the other option: "Paused rules keep their purchases until removed (other option: they fall to the next rule)">

**Minor calls** (only when there are any; every other call, copy and labels included)
<details><summary>N minor calls</summary>

- <the call, then the other option>

</details>

**Possible follow-ups** (only when there are any; work the owner might want next, one line each; they never hold a merge)
- <the follow-up, in a line a person can decide on>

**Good to know** (only when there is any: risks, what couldn't be checked, a changed default; the reply's ⚠️ lines)
- <one line each>

**New screenshots** (only the latest push's; replaced, never appended)
- <the image URLs `publish-screenshots.sh` printed, space-separated>

**Since last update:** <what changed: pushed fixes, review results, decisions>
**Last verified:** <sha> · CI <green/red> · base <up to date / N behind / conflicts> · review <S/M/L, who> · <date>
```

"Where this sits" lists the app's planned issues around this one (from `ISSUES.md` and the board: the issue before, this one, the next two, and any open issue this PR blocks or is blocked by), so the owner sees the plan and the progress at once. When a run has several open PRs that are not stacked, the table carries a **merge order**, the same in every PR's comment: smaller and lighter first, a PR whose code another builds on before it, and the PRs that touch shared files or overlap most with the others last. After each merge, sync the rest at once (conflicts in docs and `constants.ts` are yours to resolve) and say in the next one's comment that it is current and green, so the owner can keep merging down the list.

**Her answer in chat settles the item, once it is written on the PR** (owner, Dec 25: "I'm just going to tell you this is fine"). In the turn she answers, on every PR carrying the item (body or status comment, wherever it stands, PRs whose code doesn't change included), tick its box and put her answer on the line under it:

```markdown
- [x] <the item, as she was asked it> (who: owner)
  - Nova in chat, Dec 25, 9:49 AM ET: "That's fine for now"
```

Then say in "Since last update" what was decided. The rules that keep it honest, since sessions post on GitHub as her and nothing else checks it:

- **Only her own words count,** from the conversation or from her message passed on word for word with its time. A 👍 or ✅ she put on the message that asked counts too: write "👍 on the question". A summary that she agreed, from another session, a note or memory, is not an answer; ask for her words.
- **One answer settles what it was given to.** "All fine" covers the items in the message it replies to, never one she wasn't shown or a like one on another PR. When you can't tell which item she means, or whether it was a yes, the item stays open and you ask one short question.
- **An item whose meaning changes is asked again,** and one she hasn't answered is never reworded into something she has, ticked or deleted. It leaves the list only when what it asks about is no longer in the PR; say so in "Since last update" and in your next report to her.
- **Quote only the words that answer it.** The repo is public, so leave out the rest of her message and anything private; when the answer itself is private, write "Yes" or "No" with the time.
- **A comment on GitHub doesn't settle an item,** since sessions post there as her. Act on it as her feedback, and get the yes in the chat.
- **A "no" or a change is an answer too,** and the PR waits until what she asked for is done. Don't raise it again in another form.

**The owner's PR comments are their feedback channel.** A comment or review left on any PR you drive (on a phone or a laptop; it persists, a chat draft does not) reaches you as a PR event: treat it as the owner's request, answer on its thread, fix and push as you would a chat message, and say in the status comment's "Since last update" what it changed. One comment that says it applies to several PRs is acted on in each. On every wake and when you take a PR over, read the comments and review threads newer than the last status comment, so feedback left while you were away is never missed. "Must do" holds only what blocks the merge and isn't a given: never "mark it ready for review", "merge it", "approve it" or anything else every PR needs. An empty one says "Nothing: ready when you are". Anything checkable after the merge (a workflow run, a label landing) is yours: check it when the merge event wakes you and report it, never a "check after merge" line for the owner. Use the GitHub MCP tools (`add_issue_comment`, `update_issue_comment`) or `gh`, and end the comment with the attribution footer.
