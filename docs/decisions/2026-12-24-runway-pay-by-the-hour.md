# How Runway keeps the hours behind a paycheck

## The question

A pay that changes with the hours worked can be typed as a rate and the fewest and most hours a week. Everything that plans (the engine, the server's copy of it, shares, history, totals) reads a paycheck as an amount, a low and a high end. Where do the hours live, and which of the two wins when they disagree?

## What we considered

**Store only the amount.** Nothing new to seal and nothing can disagree. It lost because the person could not reopen what they typed: a raise or a new shift pattern meant working the range out again, and the row could not say "28 to 40 hours a week at $22.50".

**Store only the hours and work the amount out on every read.** One source of truth. It lost because every reader would have to learn the rule, the server's copy and shares included, and an installed older version would find no amount at all.

**A third kind of amount (hourly) beside exact and range.** Clean in new code. It lost for the same reason: an older version would not know the shape, and every consumer of an amount would need a new branch.

**Store both: the amount as before, and the hours that made it beside it.** Chosen.

## What we chose

- A pay line has `hourly: { rateCents, minutesLow, minutesHigh, keepPercent } | null`, sealed with the rest of the line. How often is the line's own schedule, so it is never stored twice.
- The amount is derived from the hours when they are typed (`getHourlyRange`, whole dollars, integer arithmetic) and written to the amount field.
- Hours are kept only while they still give exactly that amount (`settleHourly`), on write and again on read.

## Why

The amount stays the figure everything reads, so the engine, the server, shares and older versions needed no change, and no figure in an existing plan moved. The hours only explain the amount, so dropping them loses an explanation and never changes the plan.

An older version of the app does not know `hourly`. When it saves a new version of the pay it either leaves the field out or carries it over while changing only the amount or the schedule. Left out, the pay reads as a typed amount. Carried over and stale, `settleHourly` sees that the hours no longer give the amount and drops them, so the person never reads hours that contradict their paycheck. The one case that survives is an older version writing the very same amount, where the hours are still true.

A consequence to know: changing how the hours round or how many paychecks a year a schedule has would drop the hours on every stored pay. Such a change needs the old rule kept for reading.

## How it is held

`scripts/checks/runwayHourlyPay.ts` (in `check:runway-engine`): the rounding, `settleHourly` dropping a mismatch, and setup keeping the calculator's hours. The server's vendored engine is kept current by `check:server-copies`.

## When to revisit

If a reader needs the hours themselves (predicting pay from a shift calendar, overtime rates), or if the amount stops being stored for some other reason.
