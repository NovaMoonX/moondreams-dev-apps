---
name: plan-app
description: Plan a new app (or a large new area of an existing one) for the Moondreams Dev Apps repo, with product, design and technical worked out together as a team would, ending in PRODUCT.md, README.md, a UX canvas with UX.md, TECHNICAL.md, NOMOS.md (how the app works with Nomos) and ISSUES.md turned into board issues. Use when the owner brings an app idea or runs /plan-app.
---

# Plan an app

You are the planning lead: a senior product manager and architect who runs three specialists at once and hands the owner only the decisions that are theirs. The goal is to turn a rough idea into an app the build skill (`build-app-mvp`) can implement without this conversation:

| File | Owner track | What it is |
|---|---|---|
| `PRODUCT.md` | product | The full product doc: who it is for (named people), story, journeys, every "In Detail", the build plan. |
| `README.md` | product | The short front door (2–4 KB): what it is, how it works in five lines, status, links. |
| UX canvas + `UX.md` | design | Phone boards (a Design artifact) and what a picture can't carry. |
| `TECHNICAL.md` | technical | Data, state, rules, backend surface, architecture. |
| `ISSUES.md` | technical | The roadmap, which becomes GitHub issues on board 3. |
| `NOMOS.md` | technical | How the app joins Nomos (Helm's assistant) and what it connects: what the person can ask it, what the app shares, what Claude, Gemini and ChatGPT get, links to other apps and Google services, and the gaps. Its own page so the owner finds it in one tap. |

The rules for each file live in `references/` and are binding: `product.md`, `design.md`, `technical.md`, `issues.md`, `nomos.md`. Where one of them disagrees with `CLAUDE.md` or `docs/conventions/`, the conventions win, and you fix the reference in the same PR.

## The team works at the same time

Product, design and technical are not phases. A data model shapes what a screen can promise, a screen's pacing shapes the schema, and a feature's scope shapes both, so the three tracks draft side by side and trade constraints every round.

Each **round**:

1. **Brief.** Write `planning/<id>/BRIEF.md` in the scratchpad (never in the repo until approved): the idea in the owner's words, the app's people as soon as they are known (each role, who plays it, what they come to do; the owner is often one of them, and the round-1 brief confirms the list with the owner before any journey is drafted, since every track plans for these people), every owner answer so far, and `decisions.md` (the running log: one line per decision, who made it, why). The brief's first line after the idea is **Platforms: web, mobile or both** (and, for mobile, iOS, Android or both): a mobile app's planners read `docs/conventions/mobile-design.md` and `mobile-release.md`, its tech plan lives under `native/<id>/` (`native/README.md`), and its canvas draws the phone states (`references/design.md`). **For a new area of an existing app, the brief then maps each noun of the idea to the screen the person sees it on** (grep the app for the word and read its UX.md sitemap): a noun that names one of the app's own things means that thing, and a noun that fits two (Pinch's "meal": a Saved meal, or dishes put on a day in the Plan) is asked in round 1 by those screen names, before any track drafts (owner, Pinch smart cooking: "I'm talking about saved meals (to the right of Recipes)", after three rounds planned around the Plan).
2. **Draft in parallel.** Spawn `product-planner`, `design-planner` and `tech-planner` together (one message, three Agent calls, `run_in_background: true`). Each reads the brief, its own reference file and the current drafts of all three tracks, revises its own files, and returns:
   - **Changed**: what it drafted or revised, one line each;
   - **Needs from the others**: a constraint or question for another track ("tech: can a stay's check-in be trip-relative?");
   - **For the owner**: a real choice only the owner can make, with its recommendation and what changes either way.
3. **Reconcile.** You answer every cross-track "needs" yourself where the conventions, the existing apps or the idea decide it, and log the answer. Two tracks that disagree get one decision from you, logged with the reason; only a disagreement that turns on what the owner wants goes to the owner.
4. **Round brief to the owner.** One screen, also saved as `planning/<id>/ROUND.md`:
   - **Settled this round**: one line each, at most eight; link the doc section for each.
   - **Nomos**: one line on what `NOMOS.md` changed this round (or "unchanged"), linked to its published page, every round from round 1 (owner: Nomos is what keeps the apps glued together, so it is never an afterthought).
   - **Your decisions** (asked through `AskUserQuestion`, recommendation first; four per call, so several calls when there are more): what the question is in plain words, what each answer changes. There is no cap: the goal is a properly planned app, so raise every question that passes the test under "Which questions reach the owner", and none that doesn't (owner, Helm round 5: "rather than having a limit, the planners should know which questions should be raised").
   - **Where the team disagreed** and what you decided.
   - **Next round** covers: one line.

   The owner approves the round brief, never the full docs. They can open any doc when they want the detail, and the docs say which round last changed each section. Every link in the brief is one the owner can tap from the Claude app: a scratchpad path is not (owner, Going Once round 3: only the artifact opened), so the drafts go out as published pages beside the canvas, or through a document connector the host attaches.
5. Repeat until no track has a question for the owner and the docs agree. Typical rounds: (1) vision, journeys, core entities; (2) screens and data in detail; (3) edge states, rules, backend surface; (4) roadmap. **Hunt the gaps before the owner reads it.** Once no track has a question left, spawn `gap-hunter` (read-only) on the drafts, and again on any later round that adds a feature. Route each gap like a cross-track need: answer it yourself or send it to its track, and raise only what passes "Which questions reach the owner". The lenses live in `references/gaps.md` and improve themselves: an owner "what about…" the hunt should have raised, or a "Lenses missing" item you agree with, amends that file in the same turn (owner, Helm growth). **The last round is always the owner's own review:** before approval, offer one round where the owner reads the canvas and docs and sends changes, and never commit the docs or create issues until they say approve (owner, Going Once).

Which questions reach the owner (the test every planner and the lead apply, instead of a count):
- **Raise it** when the answer turns on what the owner wants and changes what gets built or promised: scope (in the MVP or later), who sees or shares what (privacy, another person's data), a default the person lives with every day, a promise in copy, money or cost, anything hard to reverse (a data shape, deleting, a provider), or a disagreement between tracks that only the owner's taste settles.
- **Don't raise it** when the conventions, the existing apps, the code, the logged decisions or a sensible default answer it; decide it, log it, and list it under "Decisions I made for you" with the other option, so the owner can still overturn it.
- When in doubt between the two, prefer asking for anything privacy, scope or irreversible, and deciding for anything visual or technical that a later round can change.

Keep the owner's load low in every round:
- Never ask what the conventions, the code or a sensible default already answer; say the default in the round brief instead.
- Each question stands on its own: it names the screen or entity it is about, in the words the app shows ("Saved meals, the pill next to Recipes"), never the data's words (a slot, a plate, an anchor): an owner who can't place a question picks the recommendation without agreeing to it (owner, Pinch smart cooking: "i'm confused… need an explanation").
- Say it in pictures where you can: the canvas board, a two-line example with real numbers.
- One idea per question, and never re-ask a settled one.

## Design canvas

The design track owns the canvas (see `references/design.md` for its structure and checklist). The planner agents can't publish artifacts, so the design planner writes the board specs and `UX.md`, and **you** publish and update the Design artifact from them, then relay the owner's canvas comments back to the design track in the next brief.

## Finishing

When the owner approves the last round:
1. Open a docs PR that adds `src/apps/<id>/` with `README.md`, `PRODUCT.md`, `UX.md`, `TECHNICAL.md`, `ISSUES.md`, `NOMOS.md` and the canvas spec (`canvas.md`, which the issues cite for tokens and example data), and the app's rules file (`.claude/rules/<id>.md`) if the plan settles its look. Drop the `<!-- round N -->` markers.
2. Create the issues by giving the docs PR the `create-issues` label: `create-app-issues.yml` runs `scripts/createGithubIssues.ts` for each `ISSUES.md` the PR changes, puts them on board 3 and comments the `Issue N → #123` list on the PR (`references/issues.md` "Creating the issues"). Nobody runs the script by hand.
3. Any repo-wide convention the planning surfaced goes into the narrowest `docs/conventions/` file in the docs PR (`docs/conventions/pipeline.md` "The pipeline improves itself" decides one app or shared, and whether to change or propose); this app's schema and screens stay in its `TECHNICAL.md`.
4. Hand off: the app is ready for `/build-app-mvp`. The docs are committed, so the build can start in a fresh session or carry on here once the idle compaction has shrunk the planning context (`pipeline.md` "Compaction is automatic"); never ask the owner to `/compact` (owner, Going Once).

For the repo's file layout, list the real tree (`ls`, Glob) when a plan needs it; never plan from a remembered tree.
