# When a view stays built while hidden (React's `Activity`)

## The question

Going back to a Runway tab rebuilt the whole screen each time: Home took 74 to 263 ms to paint at 4× CPU, and Spend 0.5 to 1.2 s. React 19.2's `<Activity mode="hidden">` keeps a view built while it is off screen, so going back shows it at once. The owner asked whether that should be every app's default for its tabs and views, or a fix kept for when a switch is slow, depending on what it costs ("I'm not sure if this comes with its own trade-offs, so I'm not sure if it should be a default").

## What we considered

- **Keep rebuilding views, and make each one cheaper.** Every app works this way today, and it costs nothing in memory. It lost as the only answer. A screen built from a year of figures stays slow to build however well it is memoized, and a rebuilt view loses what the person left there: its scroll, a half-typed search, an open group.
- **`Activity` around every view swap in every app.** This is the simplest rule. It lost because the cost grows with the number of views. Each kept view stays in the page, still re-renders when the store changes and is pre-rendered at load, so a view opened per record (a recipe, a trip, a cat) would pile up for the whole visit.
- **The default for an app's top-level tabs, and a tool for views inside a screen (chosen).** An app has a few tabs, at most five, and people go back and forth between them all the time. That is where keeping views wins most and costs least. Views inside a screen (Runway's Plan views, a list and its calendar) get it when the responsive check measures their switch slow, or when the person would expect to find their place again.

## What we chose

- An app's tabs are drawn with `KeptViews` (`@/components/KeptViews`). A page-sized screen opened over them hides them in one more `KeptView`, so they are not unmounted.
- Sibling views inside a screen get `KeptView` when their switch fails the responsive check (`state-data.md` "Every tap feels instant"), or when losing their place on return would annoy. Profile first: `Activity` speeds up the return to a view, never its first visit.
- Nothing opened per record is kept: a record's sheet or screen, a row's detail, a form meant to start fresh.
- Every time a view is considered for `Activity`, the PR answers each of the seven costs below for that view, and the session and the reviewer look for costs the seven miss. A new one is added to this list and to the convention.

## Why

The trade-offs, from React's own page ([react.dev/reference/react/Activity](https://react.dev/reference/react/Activity)) and what Runway's move found:

1. **Hidden views keep working in the background.** "While hidden, children still re-render in response to new props, albeit at a lower priority than the rest of the content." A store change re-renders every kept tab at low priority, so a heavy one still needs memoized inputs.
2. **Every kept view is built at load.** "When an Activity boundary is hidden during its initial render, its children won't be visible on the page — but they will _still be rendered_, albeit at a lower priority than the visible content, and without mounting their Effects."
   - What we measured, on the production build:

     | | Alex (3 tabs) | Morgan (4 tabs, 25,000 purchases) |
     |---|---|---|
     | Page elements, main | 406 | 449 |
     | Page elements, kept | 818 | about 1,420 |
     | Memory after garbage collection | 17–20 MB on both | 58–66 MB on both |
     | Time to first show Home | 0.9–1.4 s on both | 4.4–5.6 s on both |

   - Event listeners fell from about 720 to 410, since a hidden view's effects are cleaned up.
3. **The DOM stays, so DOM side effects keep running.** React: "since a hidden component's DOM is not destroyed, any side effects from that DOM will persist, even after the component is hidden." Its example is a `<video>` that keeps playing, and the fix it gives is to pause in a `useLayoutEffect` cleanup ("conceptually the clean-up code is tied to the component's UI being visually hidden"). The same holds for audio, a camera or microphone stream, and an iframe.
4. **Portals are not hidden with their view.** Dreamer UI's sheets draw into a portal and remove a closed sheet from an effect timer, which never runs while hidden. A sheet open on a hidden tab would stay over the shown one. The shared overlays (`FormSheet`, `DetailSheet`, `Drawer`, `Subview`, `FormScreen`, `SideSheet`, `ImageViewer`, `HelpTip`, `LockedButton`) draw nothing while `useIsViewShown()` is false.
5. **A lookup across the page finds hidden copies.** `querySelector`, a scroll-into-view or a test's `getByText` can land on a hidden tab's element. Runway's `revealItem` takes only a drawn match (`getClientRects().length`).
6. **Effects stop while hidden.** "When an `<Activity>` is 'hidden', all its children's Effects are cleaned up." A listener, timer or poll started in a view's effect stops and starts again on each visit. Anything that must keep running lives in the app's store or a provider above the views. Runway's Spend listener rewrote every Home figure on each visit until it was held.
7. **State is kept, which is the point, and sometimes not wanted.** Drafts, open groups and inner scroll come back. A view meant to start fresh is keyed or not kept. The window's scroll is one per page, so each kept tab saves its own (Runway's `tabScrolls`).

The default stays narrow because items 1 and 2 grow with every view kept, and items 3 to 6 are traps a new view can walk into. A handful of tabs is cheap and well covered. A view per record is neither.

Plan's own views already miss the bar on main and on this branch alike: Bills 400 to 670 ms, Envelopes 140 to 390 ms, Goals 115 to 280 ms at 4×. They are the first candidates for this rule's second half.

On a phone app, Expo Router's tabs already keep a visited tab mounted, so this record is about the web.

## How it is held

- `docs/conventions/state-data.md` "Keep the tap instant": when to keep a view, and the checks every kept view needs.
- The responsive check in the same file, `timeTap` in `pw.mjs`, and the technical, product and design reviewers, which time every tab switch a PR touches.
- The shared overlays' `useIsViewShown` gate.

## When to revisit

- When an app keeps more than about five views, or memory after visiting every view grows past what main used by more than a few MB on its scale fixture.
- If React adds a way to hide portals with their boundary, or Dreamer UI removes a closed sheet without an effect: the overlay gate can go.
- If hidden re-renders show up in a profile (a tap that is slow only while other tabs are kept): consider pausing kept views' store reads.

## Changes

- 2026-12-20: the seven costs became a checklist each PR that keeps a view answers, one line per cost, with a search for costs they miss (owner: "at a minimum, we should evaluate against each 7 before we consider").
