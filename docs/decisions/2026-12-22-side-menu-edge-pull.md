# How the side menu opens from the edge

## The question

The side menu (Home and every app) followed the finger when it was pushed away, but opened only from the menu button. The owner asked for a pull from the very edge of the left side that opens it just as fluidly, "allowing for a little bit of distance", and never mistaken "for any other type of action". Until then the convention said "never an edge swipe (the system's back gesture)", with a swipe right on the header strip as the only gesture.

## What we considered

- **Keep the header strip swipe.** It never meets another gesture, but it is a 56px strip at the top of a tall phone, it opened the menu only once the finger lifted, and nobody found it. It lost and was removed: two gestures for one thing, one of them hidden, is worse than one that works everywhere.
- **An invisible strip down the left edge that takes the touch.** The simplest to write, and the usual library answer. It lost because everything under it stops working: taps, holds and scrolls that start in the left 44px land on the strip, and rows, checkboxes and Back chips sit there in every app.
- **The page allows only vertical panning (`touch-action: pan-y` on the page), with a listener that never blocks.** Scrolling would keep its full speed. It lost because the page could then not be moved sideways once zoomed in, and any box that scrolls on its own resets the rule, so the pull would stutter over some screens and not others.
- **One listener on the whole page that watches a touch from the left 44px and claims it only once it is clearly a pull (chosen).**

## What we chose

- `useEdgePull` (`src/hooks`) watches one finger that lands within 44px of the left edge. It claims the touch only when the finger sets off within 400 ms, passes 8px, and goes at least 1.5 times as far sideways as up or down. Until then the touch is the page's, so taps, holds and scrolls work as before.
- It never starts over something with its own sideways drag: a field, a slider, anything `touch-none` (maps, zoomed photos, drag handles), a sideways row that is scrolled along, or anything marked `data-no-swipe`. Nor while a sheet, menu or subview is open, or the page is zoomed in.
- On claiming, it tells whatever was following the finger to let go (a `pointercancel`), so a swipe between views or a press and hold never fires as well.
- `SideSheet` moves the panel straight on the page rather than through a render, and carries on at the finger's speed when it is let go. Past 40% or a flick opens it.

## Why

- **The outermost sliver belongs to the phone.** Android's gesture navigation reads Back as "an inward swipe from either the left or the right edge" ([Android's gesture navigation guide](https://developer.android.com/training/gestures/gesturenav)), and only a native app can ask for an exception. A website has no such call. So the strip is 44px wide: a thumb that lands just inside the phone's sliver still opens the menu, and the button stays for everyone else.
- **The cost is about 22 ms at the start of a scroll.** To claim a sideways pull, the browser has to ask the page before it starts scrolling. Measured on the production build in Going Once, the median time from touch to first scroll went from 30 to 52 ms, and from about 37 to 63 ms on a phone slowed 4 times. Once a scroll is moving it costs nothing. Runway's pull-down already worked this way.
- **It holds 60 frames a second.** On the production build, signed in, slowed 4 times, the median frame during a pull is 16.7 ms on Home, Runway and Pinch, with one longer frame (50 to 83 ms) as the menu is first drawn, about 18px in.

## How it is held

- Convention: `docs/conventions/design-ux.md` "Moving between apps is the header's menu".
- Check: `npm run check:side-pull`, real touches over each kind of neighbour, run on every PR that touches the sheet, the hook or the gestures it meets.
- Review: `design-reviewer` check 1 ("What closes with a drag opens with one").

## When to revisit

- The site gets a native shell, which can reserve the edge from the phone's Back.
- A browser lets a page reserve an edge, or claim a sideways drag without being asked first.
- Someone reports that Back fires instead of the menu often enough to matter. That can only be judged on a real phone: the emulated one has no system Back swipe.
