# Waypoint redesign: technical draft

These sections get folded into `src/apps/waypoint/TECHNICAL.md`, and one goes into `GRADUATING.md`. Read this with `redesign/PRODUCT.md` (the authority on what each step does), `canvas.md` and `redesign/UX.md`.


The plan follows the owner's Dec 4 hold (see `redesign/DECISIONS.md`): AI help with planning, several payers on one expense and shared ↔ personal conversion are on hold, and their sections moved, unchanged, to "On hold (owner, Dec 4)" at the end. Every expense has one payer, `payerUid`; there is no `paidBy` or `repaidTo`. New: the close-out's batches with a payer per row, the trip's phase and "Start planning", the Wallet card read at the sources, and what NOMOS.md says. The code was re-read on Dec 4; what moved since November is noted where it bites.


Every field follows `docs/conventions/data-contracts.md`:
- `T | null` with required keys.
- Arrays default to `[]` and maps to `{}`.
- Superseded fields are marked `@deprecated` and written `null` (a superseded map is written `{}`).
- Trip-relative time stays `dayIndex` plus a floating `"HH:mm"`, and becomes an instant only through `zonedDateTimeToEpoch`.
- **Money: the convention is integer minor units, but Waypoint's expenses predate it.** `TripExpense.amount`, `amountMin`, `amountMax`, `paidAmount`, `splitAmounts`, `EarlyPayment.amount` and `PersonalExpense.amount` are dollars rounded to cents on write (checked in `expenseActions.ts`, `splitCalculators.ts` and `functions/src/apps/waypoint/share/balances.ts`; the existing TECHNICAL says so in its personal expenses section). New money fields on those documents follow their siblings (dollars rounded to cents) so one document never mixes units. All arithmetic runs in integer cents (`Math.round(x * 100)`), as `computeEvenSplit` already does. Moving Waypoint's money to cents is a migration, outside this plan (listed as a follow-up). Money on new documents with no dollar siblings (the compare module's `priceMinor`) is minor units.

New fields apply to `RELATIVE` trips, the model every trip made since the switch uses. Legacy `ABSOLUTE` trips read the new fields as their defaults and never offer the new controls.

Facts were checked in the code and at the source on Nov 15, 2026. Anything that couldn't be checked from the sandbox says so and names the URL that was tried.

## Ground rules for the redesign


- **A gate picks screens, never data.** Every new shape is written and read the same whether or not the writer is inside `easier-planning`, and nothing in `firestore.rules` calls `isGateOpen` for the redesign's writes. Old views read new shapes through small readers that ship with the shape:
  - `readEventLinks`
  - `isPlaceholder`
  - `selectLegacyOutings`
  - `suggestionToOption`
  - `getExpenseState`
  - `readPersonalAmount` (a personal expense as a range)
- **Money arithmetic ships to everyone.** Anything that changes who owes whom (closed expenses and the close-out's batches; several payers is on hold) is ungated, because a gated person's write is read by everyone's Dues summary. Only the screens that make the new write can be gated.
- **Google Maps content is never stored by us, except the place ID.** Google's Places and Routes policies, read Nov 14, allow storing place IDs indefinitely. When a person picks a place, the hours and website Google returns are copied into the event's own fields, saved by the person and marked "From Google Maps". This follows the owner's answer. Drive times, photos and Google's words are never stored.
- **Every outside call is a server callable** with a Functions secret, a stop at the monthly free amount, a per-person daily cap, and a typed `resource-exhausted` error that the client turns into copy. No new browser key.
- **Shared code carries no app words.** `functions/src/lib/` does not exist. Shared server helpers go in new neutral folders beside the existing `functions/src/imageSearch/` and `functions/src/linkMetadata/`:
  - `functions/src/googleMaps/` for place details, routes and the route matrix.
  - `functions/src/flights/` for the provider interface and the AeroAPI adapter.
  - `functions/src/wallet/` for the wallet-neutral card and each wallet's signing (see "Wallet").
  - `functions/src/usage/` for monthly and daily counters.

  Waypoint's callables in `functions/src/apps/waypoint/` check membership, the gate and Waypoint's caps, then call these helpers. The client-side compare module is `src/lib/compare/` (see its own section).
- **Plain code wherever a rule can do it.** The following never call a model:
  - quick add
  - the drop field
  - the paste reader
  - link labels
  - default marks
  - every "Before you head out" line
  - the time-fit checks
  - the close-out

## Data shapes: events (kinds, part of day, placeholders, mark, links, leg mode)


`TimelineEvent` (`apps/waypoint/trips/{tripId}/events/{id}`):

| Field | Type | Notes |
|---|---|---|
| `eventType` | `EventType` gains `'ERRAND'` (step 3) and `'OUTING'` (outings) | `constants.ts` changes in the same PR. `ERRAND` is not in `EXPENSE_TRACKED_EVENT_TYPES` (no "No expense yet" tab) and not in `TODO_TRACKED_EVENT_TYPES` (its to-dos come from "due before an event", which works for any kind). `OTHER` stays in the type and in both lists, but leaves `EVENT_TYPE_PICKER_OPTIONS`. An `OTHER` event keeps `customTypeLabel` and reads "Other" when it has none. Nothing is rewritten. |
| `partOfDay` | `TimeBlock \| null` (`'MORNING' \| 'AFTERNOON' \| 'EVENING'`, the existing type) | Set only when `startTime` is null. Sorts at 09:00, 13:00 and 18:00 (`PART_OF_DAY_SORT_TIME` in `constants.ts`) and shows the word, never the time. It is never converted to a clock time: quick add, Pencil in and Start planning's offers write it as it is. A meal placeholder may leave it null; the meal (`eventDetails.mealType`) gives the sort time, using the meal watch's existing defaults. |
| `isPlaceholder` | `boolean \| null` | `null` reads as false. A placeholder is a title, a `dayIndex`, and either `startTime`, `partOfDay` or a meal, with `place`, `locationName`, `address`, `latitude` and `longitude` all null. The save action clears place fields while it is true, and refuses a placeholder with no day. No reminder: `rescheduleTripReminders` skips it and the form hides the reminder. Deciding it writes the place onto the same document with `isPlaceholder: false`, keeping id, day, attendees, links, to-dos and expenses. Old views show the title with " (to decide)" through `formatEventTitle`. |
| `placeholderArea` | `{ label: string; latitude: number \| null; longitude: number \| null } \| null` | "around downtown": the words after "somewhere" or "near", geocoded when the browser search finds them. "Find a place" searches around it. Cleared when the placeholder is decided. |
| `markEmoji` | `string \| null` | One emoji from `EVENT_MARK_EMOJI` (the curated ~60 in six categories, in `constants.ts`). `null` uses the default mark. Rules check `markEmoji == null \|\| (markEmoji is string && markEmoji.size() <= 16)`; the client refuses anything outside the set. |
| `showPhotoOnRoute` | `boolean \| null` | `null` reads as true. The stop shows, in order: the event's photo (unless false), then `markEmoji`, then the default line icon picked from the title, the place's `primaryType` and the kind (`getDefaultEventMark`, a pure map in `utils/eventMark.ts`). The photo comes from the first `WEBSITE` link's `preview.imageUrl`, else the first link with a preview; no new photo field. A placeholder always shows the dashed tile. |
| `links` | `EventLink[]` | Up to 10, ordered. Replaces `linkUrl`, `linkKind` and `linkPreview` (below). |
| `hoursSource` | `'GOOGLE_MAPS' \| 'TYPED' \| null` | Says where `venueOpenTime`/`venueCloseTime` came from, so the details can show "From Google Maps". It becomes `TYPED` when the person edits either value. |
| `attire` | `{ kind: 'CASUAL' \| 'SMART_CASUAL' \| 'DRESSY' \| 'FORMAL' \| 'ACTIVE' \| 'CUSTOM'; customLabel: string \| null } \| null` | Step 5. `DINING` and `ACTIVITY` only; the save action clears it for other kinds. |
| `travelFromPrevious` | `{ mode: LegMode; fromEventId: string; typedMinutes: number \| null; travelInfoId: string \| null } \| null` | The leg into this stop (see "Travel between stops"). `typedMinutes` is the person's own minutes for **any** mode (rule A12: a Google time can be overridden), and `travelInfoId` points at the booked flight or boat (`travelInfo` with `direction: 'BETWEEN'`) for `FLIGHT` and `BOAT`. A `FLIGHT` or `BOAT` leg with no `travelInfoId` shows "Add the flight" / "Add the boat" and no time. |
| `viaStayMinutes` | `number \| null` | "Stop at the stay first" before this event (kept). |
| `outingId`, `outingOrder` | `string \| null`, `number \| null` | Kept (Outings). |
| `keepVotes` | `Record<string, number>` | Kept (Other options). |
| `historyBatchId`, `historyBatchKind`, `historyRelatedId` | `string \| null`, `HistoryBatchKind \| null`, `string \| null` | Read only by the history trigger (History). Written null on any single change. |

```ts
type EventLinkKind = 'WEBSITE' | 'RESERVATION' | 'TICKETS' | 'MENU' | 'BOOKING' | 'OTHER'; // TICKETS and OTHER are new
interface EventLink {
  id: string;                     // generateUuid
  url: string;                    // https? only (rules)
  label: string;                  // "Reservation", "yelp.com"; renameable, at most 40 chars
  kind: EventLinkKind;            // from the address by labelLink(); the footer button reads it
  preview: LinkPreview | null;    // today's shape, from fetchLinkMetadata
  isFromGoogleMaps: boolean;      // the website a place pick filled
}
type LegMode = 'WALK' | 'DRIVE' | 'BIKE' | 'SCOOTER' | 'TRANSIT' | 'BOAT' | 'FLIGHT';
```

- **Links replace the single link, nothing rewritten.**
  - `linkUrl`, `linkKind` and `linkPreview` become `@deprecated`.
  - `readEventLinks(event)` returns `links` when it is non-empty; otherwise it returns one link built from the deprecated three (kind from `linkKind`, `WEBSITE` when null).
  - Every save through the event form, quick add or the details writes `links` and writes the three deprecated fields as `null`.
  - Old views and the share adapter read through `readEventLinks`, which ships in the links PR.
  - The earlier `secondLinkUrl` was never built, so there is no second legacy field. Product's "website and second link read as the first two" reduces to the one legacy link.
- **`labelLink(url)`** is a pure map in `utils/linkLabels.ts`:
  - OpenTable, Resy and Tock → Reservation.
  - Ticketmaster, Eventbrite, AXS, StubHub and SeatGeek → Tickets.
  - An address with "menu" in it → Menu.
  - Airbnb, Vrbo, Booking.com and Expedia → Booking.
  - The first other link → Website.
  - Anything after that → the host.

  Google Maps links never become links: they resolve to the place through the existing parser in `src/utils/mapUrlUtils.ts`.
- **The footer button** opens the first `RESERVATION`, `TICKETS` or `BOOKING` link, else the first `WEBSITE` link.
- **Rules:** `hasSafeLinkUrl()` (line 73 of `firestore.rules`) gains `hasSafeLinks()`:

  ```
  !('links' in request.resource.data)
    || (request.resource.data.links is list
        && request.resource.data.links.size() <= 10
        && (request.resource.data.links.size() <= 0 || isWebAddress(request.resource.data.links[0].url))
        && …
        && (request.resource.data.links.size() <= 9 || isWebAddress(request.resource.data.links[9].url)))
  ```

  There are ten index clauses because rules have no loops. It is added beside `hasSafeLinkUrl()` on every events create and update branch. **Unchanged access:** the same people write events, and the check only narrows what a link may be.
- **Untimed events.** An event with a `dayIndex` and `startTime: null` is valid. This covers "Not timed yet", a part of day and a meal placeholder. Every reader of `startTime` handles null before the quick add PR ships:
  - `getLiveEventStatus`
  - `rescheduleTripReminders`
  - `sendMorningPush`
  - `findFirstActivityAt`
  - the share adapter (a day-only item; a part of day goes in its `subtitle`)
  - `itineraryMarkdown.ts`
  - `NowPill`
  - conflict hints
  - the Wallet content builder

  The first task of that issue is `grep -rn "startTime" src/apps/waypoint functions/src/apps/waypoint`.

## Data shapes: shifting, time fit, travel between stops


- **Change time and "Also shift what's after it"** is one client batch under today's `canEditTripPlan`, or the author's own-thing branch.
  - Every moved event in the batch carries the same `historyBatchId` (`generateUuid`) and `historyBatchKind: 'SHIFT'`.
  - Each event also gets one `changeHistory` snapshot, as today.
  - The batch is capped at the day's events, which is under the 500-write batch limit.
  - Which events move is one pure helper, `selectShiftFollowers(events, eventId, uidsOf)`. It takes later events on that day sharing a person, plus placeholders with a `startTime`. It never takes travel info, stays or rentals.
  - A shift that would pass 23:59 is refused by `canShiftWithinDay`, and the sheet prints that pill's reason.
  - "Starting now" rounds `Date.now()` in the trip zone to 5 minutes and is offered when the event's start is within 2 h either way (`zonedDateTimeToEpoch` for the comparison).
  - The end time and arrive-by keep their offsets.
  - Reminders follow through `rescheduleTripReminders`, unchanged. The due-before-event mirror follows through the event trigger.
- **Time-fit checks** are one pure module, `utils/timeFit.ts`: `checkTimeFit({ event, dayEvents, uidsOf, legMinutes, hours, now, zone })` returns lines in product's order.
  - An event with no end counts as 60 minutes, and an errand as 30 (`COUNTED_LENGTH_MINUTES`). Nothing is stored.
  - `legMinutes` is null until step 5; the travel checks skip then.
  - The same module drives the time step, quick add's preview, the Change time sheet and the "where it fits" preview's amber path.
- **Travel between stops (step 5)** is never stored, apart from the person's choice of mode.
  - The leg into a stop is `travelFromPrevious` on the later event. It holds only while `fromEventId` is still the stop just before it on that day (`getPreviousStop`, skipping placeholders and untimed events).
  - When either stop moves day, or another stop comes between them, the stored value no longer matches and is ignored. Product's "forgotten when either moves" is therefore derived, with no clean-up write.
  - The default mode (`defaultLegMode`) is `WALK` when the haversine distance is 1.2 km or less, else `routeSettings.usualMode` (`DRIVE` when null). `BOAT` and `FLIGHT` are never defaults.
  - Walks under 15 minutes are estimated at 4.8 km/h × 1.3 (a detour factor) from the distance, with no call (logged decision).
  - **The leg's minutes** (`getLegMinutes`) are, in order: `typedMinutes` when set (the person's own value, any mode, shown "Your time"); for `FLIGHT`/`BOAT`, the booked leg's times (below); otherwise Routes or the walk estimate. The leg sheet's quick picks and "Your own" both write `typedMinutes`; "Use Google's time" writes it `null`. Rule A12's other quick picks (Change time, reminders, due days) already land in free number or day fields (`startTime`, `reminderMinutesBefore: number`, `completeByDayIndex`), so they need no shape change; pace stays a three-step scale.
- **A flight or boat between stops reuses step 4's travel record**, never a second flight model. See "Data shapes: travel info, flight records, and flights or boats between stops".
- **`TripSpace.routeSettings`:** `{ usualMode: 'DRIVE' | 'TRANSIT'; avoidTolls: boolean; avoidHighways: boolean } | null`, where null reads as Drive with both off. It goes in `isContentUpdate` (Editors and Admins, like the trip's other settings); only Admins see the "Getting around" row.

## What Google Routes offers per mode (verified Nov 15, 2026)


Sources:
- developers.google.com/maps/documentation/routes/reference/rest/v2/RouteTravelMode
- /routes/reference/rest/v2/TopLevel/computeRoutes
- /routes/transit-route
- /routes/coverage-two-wheeled
- /routes/usage-and-billing
- /maps/billing-and-pricing/sku-details/routes
- /maps/billing-and-pricing/pricing

| Our mode | Routes request | SKU and price | Notes |
|---|---|---|---|
| Walk (15 min or more) | `WALK` | Compute Routes Essentials: 10,000 free a month, then $5.00 per 1,000 | Beta. Google requires "you must display this warning to the user for all walking, bicycling, and two-wheel routes", so the leg sheet carries Routes' warning text. |
| Drive | `DRIVE`, `TRAFFIC_UNAWARE`, `routeModifiers.avoidTolls/avoidHighways` | Essentials, as above. Up to 10 intermediates per call; 11 to 25 intermediates or any traffic awareness is Pro: 5,000 free, then $10.00 per 1,000 | A day's run of consecutive drive legs is one call with intermediates. "How far is it from me?" uses `TRAFFIC_AWARE`, which is Pro. |
| Bike | `BICYCLE` | Essentials | Beta, with the same warning. |
| Scooter | `BICYCLE` (bike time) | Essentials | `TWO_WHEELER` means a *motorized* two-wheeler and is billed as **Enterprise** (1,000 free, then $15.00 per 1,000). It is supported only in AR BD BJ BO BR CL CO CR DZ EC EG GH GT HK HN ID IN KE KH LA LK MM MX MY NG NI PE PH PK PY RW SG TG TH TN TW UG UY VN ZA: not the US, Canada or Europe. It is not priced the same, so per the logged rule scooter rides on bike time. |
| Transit | `TRANSIT` with `departureTime` = the leg's instant | Essentials | **No intermediates**, so one call per transit leg. Allowed from 7 days back to 100 days ahead. Where Google has no transit, the label reads "Transit" with no time and "No transit times here". |
| Boat, Flight | none | none (a flight lookup spends AeroAPI's budget, as step 4) | A booked `travelInfo` leg (`direction: 'BETWEEN'`) with real departure and arrival, or the person's own minutes, or no time. An empty leg gives no tight-gap warning. |

- **A day's legs are grouped by mode.** Consecutive drive legs make one chain call (up to 10 intermediates, `TRAFFIC_UNAWARE`, field mask `routes.legs.duration,routes.legs.distanceMeters`, never `vehicleStopover`). Each walk over 15 minutes, bike leg or transit leg is its own call.
- **The device keeps answers for the session**, keyed by from, to, mode and the avoid settings.
- **The limit is 3,000 queries a minute** (Routes usage page), far above our caps.
- **Time to a place for stay criteria** uses Compute Route Matrix Essentials ($5.00 per 1,000 elements, the Essentials tier's 10,000 free a month) for candidates × one place, `DRIVE` or the trip's usual mode, kept on the device for the session.
- **Routes accepts an address as a waypoint**, so a pick's drive can be priced before it has a place ID.

## Data shapes: checklist and the due-before-event push


`ChecklistItem`, shared at `trips/{tripId}/checklist/{id}` and private at `personalChecklist/{uid}/items/{id}`. The fields below are kept and land in step 2:

| Field | Type | Notes |
|---|---|---|
| `dueRule` | `'DAY' \| 'BEFORE_EVENT' \| null` | `BEFORE_EVENT` needs `linkedTo.kind == 'EVENT'` and works for any event kind, live trips included. It is due at the event's `arriveByTime ?? startTime ?? partOfDay's sort time` on its `dayIndex`. `null` on old items reads as `DAY` when `completeByDayIndex` is set, else undated. A private item can't link, so it is never `BEFORE_EVENT`. |
| `completeByDayIndex` | `number \| null` | The resolved due day, kept for every older reader. For `BEFORE_EVENT` it mirrors the event's `dayIndex`. |
| `eventRemovedAt` | `number \| null` | Set when the linked event is archived or deleted; cleared on unarchive. |

- **The mirror lives on the server.** A new trigger, `syncWaypointEventLinks` (`onDocumentWritten` on `apps/waypoint/trips/{tripId}/events/{eventId}`), runs in step 2, before the history trigger exists. When `dayIndex` changes or the event is archived, unarchived or deleted, it updates the shared items whose `linkedTo.id` is the event and whose `dueRule` is `BEFORE_EVENT`, at most 450 in one batch. It writes nothing when nothing relevant changed. The history trigger (step 3) is a separate function; the two never share state.
- **Saved labels, Remind and `remindLog`:** unchanged ("Data shapes: checklist"), unchanged. `checklistLabels`, `changeWaypointChecklistLabel`, `remindWaypointMember` and `apps/waypoint/remindLog/{tripId}_{sender}_{target}_{day}`.
- **Packing as one row** is a selector, `selectPackingRow(state, uid, weather, attire)`. It counts the open Packing to-dos with no event, plus the undecided suggestions from `getPackingSuggestions`. Nothing is stored.
- **The "N to do" mark on a stop and the day's one notice** come from one selector, `selectOpenDueBeforeEvent(state, uid, now)`, grouped by event id. Nothing is stored. They clear once the event's start instant passes.
- **An event's to-do block** comes from one pure helper, `getEventTodoBlock(items, eventId, uid, roles, now)` → `{ rows, leads, isUrgent }`, over the shared items linked to the event (private items never link, so none is read). `leads` is true only when the viewer has an open `BEFORE_EVENT` item there (assigned to them, Anyone, or Everyone on an event they are in); `isUrgent` only when one of those is due within 24 hours. Every other open row (someone else's, or a `DAY` item linked to the event) is listed in neutral ink and never sets `leads` or `isUrgent`. "Add a to-do" shows only for Admins and Editors (`hasTripRole(trip, uid, ['ADMIN', 'EDITOR'])`); Commenters and Viewers never see it, since a Commenter's to-dos are private. Cases in `check:waypoint-todos` (Build-time checks): only others' open (no lead, neutral), a `DAY` item alone (no lead), the viewer's due in 23 hours (lead, urgent), a Commenter (no Add).

**The push for a to-do due before an event** runs for everyone, with no gate (product: a push, not a screen):

- **Morning lines, from three days before the event.** `sendMorningPush` (8 AM trip time, already claimed per trip and day through `apps/waypoint/pushState/{tripId}.lastMorningDay`) adds a line for each open `BEFORE_EVENT` item whose event falls on today to today+3 and hasn't started by 8 AM. Several lines fold into "2 things to do before Sat's events".
  - Recipients: the assignees; for Anyone or Everyone, the event's people; a private item never links.
  - It reads the trip's shared checklist once per run, filtered in memory. That is at most 250 items on the scale trip.
- **One push the evening before, at 18:00 trip time.** A new `sendEveningDuePush` (`onSchedule` every 30 minutes, like `sendMorningPush`) finds trips whose local clock is in the 18:00 half hour.
  - It claims the day in a transaction: `pushState/{tripId}.lastEveningDueDay: string | null`, a new field written only by the server.
  - For each person with open items due before tomorrow's events, it sends one push through `sendBudgetedPush({ appId: 'waypoint', zone: trip.timezone })`: "Sign the ATV waiver before ATV tour tomorrow, 7:45 AM", or "2 things to do before tomorrow's events".
- **How it fits the budget.** `sendBudgetedPush` keeps one count per person per app per day *of the trip's zone*, at most 3, with quiet hours 22:00 to 08:00 (`pushBudget.ts`, `localClock.ts`).
  - The 18:00 push is never quiet, and it spends one of that evening's three.
  - A person already at three is dropped (`capped`): the function drops, never holds.
  - The fallback needs no storage. The next morning's 8 AM push recomputes its lines from the checklist, and the event is now "today", inside the three-day window, so the line rides there. The next morning is a fresh day in the budget.
  - **Its one gap:** when tomorrow's event starts before 8 AM (the reason the push is in the evening) and the evening push was capped, the morning push comes after the event has started and leaves the line out (never after the start). That case is rare: three Waypoint pushes before 18:00 on one day. It is accepted and stated; product's "Never after the event has started" wins.
  - `sendBudgetedPush` is **unchanged**. The earlier idea of returning per-uid verdicts isn't needed.
- **Cost:** Firestore and FCM only.

## Data shapes: expected expenses close out


The state is **derived on read**. It checks out, with one stored field.

| Field | On | Type | Notes |
|---|---|---|---|
| `reopenedAt` | `TripExpense` and `PersonalExpense` | `number \| null` | When someone tapped "Put it back". Written by whoever may change the expense (`canChangeExpense` for shared, the owner for personal). It needs no new rules branch: those branches already let them change any field. Written `null` again by "Enter what it really cost" and by any edit of the expense's day or link. Written `now` by Mark as unpaid when `now` is at or past the expense's close instant, so a paid expense taken back after its day reads Expected again instead of closing at once (before the close instant, unpaid writes `null`). |

**`getExpenseState(expense, ctx, now)`** is one pure function in `utils/expenseCloseOut.ts`, with a vendored copy in `functions/src/apps/waypoint/expenseCloseOut.ts` and a `check:waypoint-closeout` comparison like `planAt`'s:

- `ctx` is `{ trip, linkedDayIndex }`.
- `status == 'PAID'` gives `PAID`.
- **Close day:** `expense.dayIndex`, else the linked item's day (an event's `dayIndex`, a stay's check-out day, a rental's return day), else the trip's last day.
- **Close instant:** midnight trip time at the end of the close day, `zonedDateTimeToEpoch(dayIndex + 1, '00:00', trip.timezone)`. The trip end instant is the close instant of the last day.
- `reopenedAt == null`: `CLOSED` once `now` is at or past the close instant, else `EXPECTED`.
- `reopenedAt < tripEnd`: `CLOSED` once `now` is at or past the trip end, else `EXPECTED_AGAIN`. So a put-back before the trip ends closes again when it ends.
- `reopenedAt >= tripEnd`: `EXPECTED_AGAIN` forever. A put-back after the trip never closes again.
- Legacy `ABSOLUTE` trips use their stored instants. A trip with no dates never closes anything.

**Why a stored field is needed:** "Enter what it really cost" works from status alone, because it becomes `PAID`. "Put it back" can't be derived: the same expense, the same day and the same clock would read `CLOSED` again at once. `reopenedAt` is the smallest fact that tells them apart, and it alone gives both of product's put-back rules.

**Where it is read.** Each place below reads the same function:
- The hero numbers.
- The day totals and their filter.
- Per person, Group and Mine.
- The Dues summary's early-payment notice. Closed expected expenses never enter what is owed; early payments stay held exactly as today.
- `functions/src/apps/waypoint/share/balances.ts` and the `tripBalances` adapter: a closed expense is left out, as on screen, and `transformVersion` bumps.

The client re-renders at the next close instant with `useNow` and a timer to the soonest close instant, set in a timer callback, never synchronously in an effect.

**No payer on an expected expense.** An expected expense's `payerUid` is `null` until it is paid (Mark as unpaid writes `null` back, as today), and that stays: no "who'll pay" field is added. So the close-out never asks anyone as an expense's payer; it asks the Admins and the expense's `createdBy`.

**Server part (the only one).** The 8 AM `sendMorningPush` adds one line:
- It reads `trips/{tripId}/expenses where status == 'EXPECTED'` (single field, automatic index) and counts those whose `getExpenseState` turned `CLOSED` between yesterday's 08:00 and today's 08:00.
- Admins get "Closed 2 expected expenses from yesterday: enter what they cost" (every closed one); a non-Admin member gets "2 you added closed yesterday: what did they cost?" for the ones whose `createdBy` is theirs, inside the morning push they already get.
- It writes nothing. There is no midnight job and no stored state to drift.
- `sendExpenseWrapUp` (21:00) is unchanged, so the Admins still get the evening first.

**Rules:** unchanged access. `reopenedAt` is written through the existing update branches.

### Close-out at 30 or 150 expected expenses


**Derive-on-read holds on the scale seed.** Checked against the code:
- `getExpenseState` is a handful of comparisons per expense. Its only costly call is `zonedDateTimeToEpoch`, which `src/utils/timezoneUtils.ts` memoizes by `zone|date|time` and whose `Intl.DateTimeFormat` is cached per zone. A 14-day trip has at most 15 distinct close instants, so 150 expected expenses cost 15 zone conversions and 150 cheap comparisons per render.
- The close day of a linked expense needs its item's day. One memoized selector, `selectExpenseCloseDays` (`createSelector` over events, stays and rentals), builds `Map<expenseId, closeDayIndex>` once per store change, not once per row.
- One timer to the soonest future close instant (min over the expected ones), set in its callback, re-renders at the next midnight. 150 expenses still mean one timer.
- The Expenses tab already mounts days near the viewport only (`LazyMount`). The close-out list (below) does the same per close day.
- The server side reads `expenses where status == 'EXPECTED'` once per trip each morning (150 documents on the scale trip), unchanged.
- So nothing is stored to make scale work, and the design stands.

**What the screens read** (boards E.3 and E.4): from 4 closed, the Expenses card "What did 13 expenses cost?" with "Go through them", opening the three batches below, each grouped by close day under `SectionDivider`s past 8 rows; up to 3 closed keep Issue 41's card and rows. The counts come from one selector, `selectClosedExpenses(state, uid, now)`, which returns the shared ones the viewer is asked about (an Admin: all; anyone else: those with `createdBy == uid`), the others they may answer unasked (`canChangeExpense`), the shared ones they may only see, and their own closed personal ones, each grouped by close day. The card's and the Money row's count is the asked ones plus the personal ones. Viewers and Commenters see the list read-only, plus their own personal ones with actions.

**The batches** (product "The batches, in order", boards E.3 and E.4; Issue 105). The close-out screen is **"Settle what closed"**, built on a shared `src/components/BatchReview.tsx` (no app words: a titled section of rows with a verdict row, a footer button and an optional line above it, folding past 8 rows; it takes per-row values from its caller and keeps no draft) and Waypoint's `SettleClosedSubview.tsx` and `PayerChip.tsx`.
- **`sortIntoBatches(closed, viewerUid)`** (pure, `utils/expenseCloseOut.ts`): batch 1 "Who paid these?" is every shared exact one (`amountMin === amountMax`); batch 2 "What did these cost?" is every shared range; batch 3 "Just yours" is the viewer's own closed personal ones. No batch is told apart by payer, since an expected expense has none. A shared one with an early payment not yet returned (`earlyPayments` holds an entry with no return) is in no batch: it is returned as `ownSheet`, and its row opens `MarkPaidSheet` with its early-payment warning. Cases join `check:waypoint-closeout`.
- **One draft, in the screen:** per section a `batchPayer: PayerChoice | null`, **`null` to start** ("Pick who paid"), and `rowPayers: Record<expenseId, PayerChoice>` (a member uid or `EACH_OWN`). A row's payer is `rowPayers[id] ?? batchPayer`, and may be `null`. Changing the batch pick never moves a row set on its own. `describeBatchSave(draft)` gives both the button ("Mark 5 paid", counting only ticked rows whose payer is set; a `LockedButton` "Pick who paid first" at zero) and the line above it ("3 by Theo, 1 by Sam, 1 each their own"), so neither disagrees with what is written (design: both don't fit one button at 320 or 390px). Rows with no payer are not written and stay closed. Batch 3 has no payer.
- **The basis.** Every amount, shown or typed, carries the expense's basis: `isPerPerson` reads "each", otherwise "total" (a personal expense is always "total"). The amount typed is in that basis and is written as-is with `isPerPerson` untouched, so a $45-each tour stays $45 each and its total still scales by the split's headcount. `MarkPaidSheet` labels its amount box the same way.
- **`settleClosedExpenses(rows: { id, amount, payerUid }[])`** in `expenseActions.ts`, one helper for batches 1 and 2 (rows with a payer only):
  - Per row, one write: `status: 'PAID'`, `amount`, `amountMin` and `amountMax` set to the amount (in the expense's stored basis), `paidAmount: null`, `payerUid` (the member, or `null` for "Each paid their own", which on a `PAID` expense means each paid their own share, as today), `reopenedAt: null`, `lastEditedAt`. **An estimate's amount and payer go in the same write**, never two passes, so no document is ever paid with its payer unset.
  - In `runHeldTransaction` chunks of 100: each chunk reads its documents first and writes only those still `EXPECTED` and still `CLOSED` by `getExpenseState` at the transaction's clock. Anything paid, reopened or deleted by someone else meanwhile is skipped, never overwritten. A chunk of 100 is under either documented per-commit limit (500 writes or 10 MiB; not re-checked from the sandbox).
  - Returns `{ saved, skipped }`, and the toast says both ("Saved 28. 2 were already paid by someone else."). A refused chunk stops there and names its rows; chunks already committed stay, and the list shows what is left. The held writes keep the rows answered on screen until the listener catches up.
  - Why not a plain `writeBatch`: an expense paid meanwhile belongs to its payer, so an Editor's write would be refused and fail the whole batch; re-reading and skipping keeps one stale row from failing the other 99.
- **Put back** on a selection writes `reopenedAt: now` and `lastEditedAt` through the same chunked helper; the earlier put-back rules apply unchanged.
- **Delete** on a selection: one confirm naming the rows ("Delete Kayak rental and Spa day? Nobody owes anything for them."), then `deferAction` with one key for the batch, so nothing leaves anyone's list until its 10-second Undo has passed. An expense with early payments is skipped (the rules refuse that delete) and named.
- **Batch 3, "Just yours"** (personal closed expenses) is answered by a plain `writeBatch` under the owner's own path (nobody else can change them), in chunks of 400, writing `status: 'PAID'`, `amount`, `amountMin: null`, `amountMax: null`, `reopenedAt: null`.
- **Rules:** unchanged. Each write passes the existing `canChangeExpense` update branch, so a Viewer's batch is refused, and the screen offers them none.
- **Pattern index:** `BatchReview` gets its one line in CLAUDE.md's Lists and detail group in Issue 105.

## Data shapes: a personal expense as a range


`PersonalExpense` today holds `amount: number` (a known amount only). It gains the shared expense's estimate shape:

| Field | Type | Notes |
|---|---|---|
| `amount` | `number \| null` (was `number`) | Exactly one of `amount` or the pair is set. |
| `amountMin`, `amountMax` | `number \| null` | An estimate ("$40 to $60"); `amountMin <= amountMax`. |
| `reopenedAt` | `number \| null` | Close-out, unchanged. |

- **Older documents lack the pair.** `readPersonalAmount(expense)` returns `{ min: amount, max: amount }` when the pair is missing, so every reader (totals, rows, the close-out) goes through it. Every write writes all three keys.
- **Marking a range paid asks what it really cost**, like the shared Mark paid: `setPersonalExpenseStatus` becomes `markPersonalExpensePaid({ amount })`, which writes `status: 'PAID'`, `amount`, `amountMin: null`, `amountMax: null`, `reopenedAt: null`. An exact one is marked paid in one tap, as today. Unpaid keeps the amount, and writes `reopenedAt: now` when it is at or past the close instant, as a shared one does.
- **Totals.** `computePersonalTotals` returns a `MoneyRange` per status (it returns numbers today). The card's chip reads "+ $40–$60 personal" and its sum "= $1,240–$1,260" whenever either side is a range, formatted by the one function both the chip and its sheet call (CLAUDE.md "a figure one screen shows in two places"). The Mine view's own-share rows already handle ranges.
- **Close-out** treats a personal range unchanged does a shared one (it closes at the end of its day and leaves the totals).
- **Rules: none needed.** Personal expenses live under the owner-only private wildcard (`apps/waypoint/{collection}/{uid}/{document=**}`), so the range needs no rule change.
- **No share adapter change:** personal expenses never leave (`fields.ts`: the new keys are `never`, like the rest of the document).

## The two expense forms: what the audit changes underneath


Design audits and redraws both forms (B8c). This section records what the code does today, so the redraw has no hidden costs, and the only data changes either needs.

| Gap (from the code) | Group form (`ExpenseFormModal`, 1,107 lines) | Personal form (`PersonalExpenseFormModal`, 351 lines) | Data change |
|---|---|---|---|
| An estimate | Exact or Estimate | Exact only (`amount: number`, a plain `type: 'number'` input, not `MoneyInput`) | The personal range above |
| Total vs per person | `isPerPerson`, a quiet "Switch to per person" link under the amount | Not asked (correctly: a private expense is one person's) | None: `isPerPerson` exists. Making it harder to miss is layout |
| "What's it for?" | Asked first when adding; a pick links the item | Asked only when reached through the group form's Just me; the standalone personal editor never asks | None: the personal form already copies title, day and category without linking |
| Paid | Never in the form; "Add and mark paid" in the footer; Mark paid is its own sheet | A Paid / Still to pay button at the top of the editor | Range: Mark paid asks the amount (above) |
| Who paid | Mark paid's "Paid by": one person or Each person | Not asked | None: one payer, `payerUid` (picked with `PillGroup` and avatars in `MarkPaidSheet`, which replaces `MarkExpensePaidModal`; the receipt split keeps one payer) |
| Group, note | Group and Note chips | Note only | None |
| Money input | Hand-built price block (Exact / Estimate pills, text amounts parsed by `parseAmount`); not the shared `MoneyInput` | A plain `type: 'number'` field | None. The redraw uses `MoneyInput` in both (CLAUDE.md pattern index: money is `MoneyInput`) |
| Just me from the group form | Forces the price to exact (`const mode = isPrivate ? 'amount' : price.mode`), so a typed estimate is silently dropped | n/a | The personal range above removes the reason |
| Emoji in the form | Pill emoji on the plan filters, audience, price kind; category emoji | Category emoji, "💸 Paid" / "⏳ Still to pay" | None: they leave with the gate (see "Waypoint's own emoji leave") |

- **One shape for the price.** Both forms' price block becomes one component, `PriceQuestion` (Waypoint's own: exact or estimate, the amount, and for the group form Total / Per person with `WorkedNumbers`), inside one `ExpenseFlow` that takes the group path (Issue 106) or the personal path (Issue 107, with `ExpenseDetails.tsx`), so the two forms cannot drift again. It reads and writes `{ amount, amountMin, amountMax, isPerPerson }`; the personal form passes `canBePerPerson: false`.
- **The switch from group to private** (Just me) keeps what was typed, as today; with ranges on both sides, an estimate now survives the switch instead of being quietly turned into an exact amount.
- **Gate:** the redrawn forms ship to everyone, ungated, like the other restyles; a gated control inside them (a Stay pill) shows only with `easier-planning` open. There is no "Several of us" and no "Share it with the trip" (on hold). The data they write (a personal range, one payer) is read correctly by everyone.

## Data shapes: starting a trip, inviting past co-travellers, members, album


- **`TripSpace.areDatesTentative: boolean | null`** (`null` reads as false). It drives "Mar 11 to 14 · dates not final", and while it is on, "Time to plan" shows no signs. It goes in `isContentUpdate`; only Admins see the trip settings row.
- **The start flow writes in two commits.** First the trip (today's create rule, `create-trips` gate), with `tags` and `sharedAlbumUrl`. Then the invitations. `isTripAdminOf` reads the trip with `get()`, which doesn't see a trip created in the same batch, so the two can't share a batch. If the second commit fails, the trip still exists and Members says "Couldn't send 2 invitations · Try again".
- **People from earlier trips are invited by uid, never shown by email.** A new collection, `apps/waypoint/uidInvites/{tripId}_{uid}`:

```ts
interface TripUidInvite {
  tripId: string;
  uid: string;            // the invitee
  role: 'EDITOR';         // people picked in the start flow join as Editors (logged; listed for the owner)
  invitedBy: string;
  invitedAt: number;
  declinedAt: number | null;
}
```

- **Who appears under "From your trips"** is derived on the device, with no new read path:
  - Uids in `members` of every trip in the caller's My Trips listener, archived trips included.
  - Plus the uids of `uidInvites` the caller sent that weren't declined.
  - Plus the emails of `emailInvites` the caller sent (an email the caller typed is theirs to see). This needs one new read branch: `allow read: if resource.data.invitedBy == request.auth.uid`, so a `where('invitedBy', '==', uid)` query passes.
  - Names and photos come from `useUserInfo`. A `displayName` containing `@` is shown as "Someone from Phoenix trip" with initials, never the address. The picker never renders `UserProfile.email`.
  - Never listed: the caller, current members of the new trip, and anyone with a `declinedAt` on an invitation from the caller.
  - Ordered by the most recent shared trip's `startDate`.
- **Rules for `uidInvites`:**
  - Create: `isTripAdminOf(tripId)`, the id equal to `tripId + '_' + uid`, `role == 'EDITOR'`, `invitedBy == request.auth.uid`, `declinedAt == null`, `!(uid in trip.members)`.
  - Read: the invitee (`resource.data.uid == request.auth.uid`, so My Trips can query `where('uid', '==', me)`), trip members, and the inviter.
  - Update: the invitee sets only `declinedAt` ("Not for me").
  - Delete: any Admin of the trip (Remove, and clearing it when someone joins by request or is removed), or the invitee inside the join commit; deleting a missing document is allowed.
- **Joining:** a new trip update branch, `isTripUidInviteJoinValid()`. It mirrors `isTripEmailInviteJoinValid` (line 751) with the invite path keyed by `request.auth.uid` and no email check: the invite exists, its `invitedBy` is an Admin, `role` matches, the invite has `declinedAt == null`, and `!existsAfter(invitePath)`.
- **Email invites gain "Not for me" as a mark.** `TripEmailInvite.declinedAt: number | null`, set by the invitee through a new update branch with `changedKeys().hasOnly(['declinedAt'])`. Today the invitee deletes the invite; keeping it as declined is what lets the picker leave them out.
- **Widened:** the invitee may update one key of their own invitation, and the inviter may read invitations they sent across trips. **Narrowed:** an invitation starts undeclined, an Admin can no longer clear `declinedAt`, and a declined invitation no longer opens the trip or its invite code. **New:** `uidInvites`. Every rule change gets owner, invitee, another member, a non-member and signed-out rows, against the base rules too.
- **No push for an invitation** (product: "They'll see an invitation next time they open Waypoint. Nothing is emailed."). My Trips gains a listener on `uidInvites where uid == me && declinedAt == null` beside today's email-invite listener.
- **Members screen** reads what Admins already read: `trip.members`, `pendingRequests where tripId` (Admins), `emailInvites` and `uidInvites` for the trip, and travel info for the "lands Thu 5:05 PM" meta (step 4; before then, the role alone). Nothing new is stored.
- **A member's first landing:** a private document, `apps/waypoint/tripPrefs/{uid}/trips/{tripId}` `{ tripId: string; welcomeClosedAt: number | null; updatedAt: number }`. `tripPrefs` joins the private wildcard rule's allowed collections (owner-only, as `personalChecklist`). Issue 118 adds `timeToPlanDismissedAt` and `timeToPlanDismissedSigns` (see "The trip's phase"); Issue 90 adds `walletOfferClosedAt` and `walletCardAddedAt` (see "Wallet"); step 7's `upFor` is on hold. The block's rows are derived; only "closed for good" is stored.
- **Shared album:** today's `sharedAlbumUrl` and `isAlbumUpdate`. The For you rows are derived from phase and time. `photosAddedBy` arrives in step 6 (kept).

## Data shapes: the live Overview, "Before you head out", the scrubber, the trip so far


All plain code on the device. Nothing is stored. Each is one pure function with its own test cases in a `check:waypoint-live` script, so the thresholds can't drift.

- **`buildHeadsUp({ uid, now, zone, events, checklist, stays, weatherHourly, legMinutes })`** in `utils/headsUp.ts`. It returns at most all lines, in product's order. The UI shows three and "N more".
  - **Window:** from now until the end of the viewer's last event today. From 20:00, and only when nothing is left today, it covers tomorrow from its first event until 12:00 ("For tomorrow"); an evening event still on keeps it on today. The evening before Day 1 (from 18:00) covers Day 1.
  - **Weight:** `getHeadsUpWeight(lines, firstEventStart, now)` → `{ position: 'LEAD' | 'BELOW', tone: 'WARNING' | 'SECONDARY' | 'MUTED' }`. The block takes `WARNING` whenever any line has `isUrgent` (a to-do due before an event, a storm, "won't be back"), not only a to-do. Once the first event starts it is `BELOW` and `MUTED`, but each urgent line keeps its own warning icon and ink. No lines, no block (never an empty row saying so). Cases for each in `check:waypoint-live`.
  - **Line 1 (step 2):** `selectOpenDueBeforeEvent` within the window.
  - **Line 3, weather (step 2):**
    - Open-Meteo hourly `precipitation_probability` at 50% or more → rain likely; 30 to 49% → a shower is possible.
    - `weather_code` 95, 96 or 99 → storms.
    - It applies in an hour the viewer is at an event not marked indoor (`eventDetails.settings`), or between events away from the stay.
    - The hourly fetch extends today's `utils/weather.ts` and `useTripWeather` (Open-Meteo, free, keyless) to ask for `hourly=temperature_2m,precipitation_probability,weather_code`. That is one request per trip place per day, cached like today's.
  - **Line 4, temperature (step 2):** 55°F or colder; 15°F or more colder than now; 85°F or hotter outdoors. The thresholds live beside `packingSuggestions.ts`'s and are exported from it, so the packing sheet and this block share one number.
  - **Line 5, attire (step 5):** `attire.kind !== 'CASUAL'`. When the viewer will be back at the stay, it shows only from 3 h before.
  - **Line 2, won't be back (step 5):** `wontBeBackAtStay(viewerDay, stayTonight, legMinutes)` is true when, between now and the event, none of these hold:
    - a `viaStayMinutes` path;
    - an event whose place is the stay (same `placeId`, or within 100 m);
    - a check-in;
    - a gap between the viewer's events of at least `toStay + fromStay + 30` minutes, or 120 minutes when either drive is unknown.

    `toStay` and `fromStay` are two Route Matrix elements, the day's events × the stay, fetched once per live day per device (within the drive-time cap). No stay tonight means no line 2. Line 2 gathers the needs of lines 1, 3, 4 and 5 for its event, and those lines are then dropped for it.
  - The first line rides inside the 8 AM morning push. The server calls the vendored copy, `functions/src/apps/waypoint/headsUp.ts`, with the same check, using lines 1, 3 and 4 only: the server has no device drive times. It reads the hourly forecast for the trip's place from Open-Meteo, one call per trip per morning.
- **Now and next** keep `getLiveEventStatus` and gain `leaveBy = nextStart − legMinutes` (step 5; until then, no leave-by).
- **The trip so far:** `selectTripSoFar(state)` returns per-day counts (events, outings counted once, errands included; travel info, stays and rentals excluded), `toDecide`, and the strip from 6 days.
- **The scrubber:** `buildScrubberNotches(state, uid)` returns the viewer's events, plus their own arrival and departure from step 4, with day boundaries. When there are more than `floor(width / 12)` notches, it returns days only. The slider is Dreamer UI-free markup with `role="slider"`, arrow and Page keys, and a `navigator.vibrate` tick where the device has one. The preview reads the stay and the forecast already loaded. Nothing is fetched while dragging.

## Data shapes: outings, "I'm in", Other options


Unchanged, unchanged except where noted:
- `OUTING` parents, `outingId`/`outingOrder`, mirrored attendees.
- `groupLabel` and `stackLabel` deprecated.
- `selectLegacyOutings`.
- The "I'm in" update branch (widened).
- The own-thing create branch (widened). Its allowed kinds gain `ERRAND`, and an `ERRAND` defaults to `SPECIFIC_MEMBERS` with `[uid]`.
- Built (Issue 54): an event carries `lastJoin: { uid, at } | null`, the latest "I'm in", so the author's What's new can say who joined without a history; reminders re-read who is on the event when they fire.
- `eventOptions` with `keepVotes`.
- `eventSuggestions` deprecated, with `suggestionToOption`.

Additions:
- A **placeholder can hold options** with no keep option of its own: `keepVotes` stays `{}` and the UI hides "Keep". Swap in on a placeholder writes the option's place with `isPlaceholder: false`.
- An **idea added as an option** carries `ideaId: string | null` on `EventOption` (new) and its voters as the first `votes`. The idea's `convertedToEntityId` gets the option's id.

## Data shapes: Trip History, undo and put it back, restore


The earlier model is kept:
- The `recordWaypointTripChange` trigger on `events`, `stays`, `rentals` and `travelInfo`.
- `TripHistoryEntry` keyed by the CloudEvent id.
- Tracked fields.
- Server writes skipped.
- `versions`.
- Derived milestones.
- `planAt` with a vendored copy and a check.
- `restoreWaypointTripVersion` with `dryRun`, archiving events added since and leaving travel info, checklist, money and everything else alone.

Changes:

```ts
type HistoryBatchKind =
  | 'SHIFT'          // Change time with "also shift what's after it", Earlier/Later on a selection
  | 'SELECTION'      // Move to day, archive, delete on a selection
  | 'IDEAS_TO_PLAN'  // "Add 3 to the plan"
  | 'START_PLANNING' // Start planning's offers, one batch (Issue 118)
  | 'RESTORE' | 'SHIFT_DATES'
  | 'UNDO'           // historyRelatedId = the entry or batch it undoes
  | 'REDO';          // "Put it back"; historyRelatedId = the UNDO batch it reverses
interface TripHistoryEntry {
  /* existing fields */ batchId: string | null; batchKind: HistoryBatchKind | null;
  relatedId: string | null;            // from historyRelatedId
}
```

- **One row per batch.** Every document write is its own CloudEvent, so a four-event shift writes four entries. History draws them as one row because they share `batchId` ("Alex moved ATV tour and 3 after it 30 min later"; `describeBatch` in `utils/historyRows.ts`). The row's Undo acts on all of them. This is product's "one history entry" without a second writer or a summary document that could disagree with its entries.
- **Undo** is a client batch under the normal rules (the person who may change the items now), with `historyBatchKind: 'UNDO'` and `historyRelatedId` = the undone entry's id or batch id. `canUndo(entries, current)` returns one of:
  - `{ ok }`
  - `{ stacked: laterEntries }`: the item's tracked fields differ from the entry's `after` because of later entries, all still undoable. Gives "Undo both"; the later ones go first in one batch.
  - `{ blockedByDelete }`: an item has a later `DELETED` entry, or no longer exists.
  - `{ partial: unchangedIds }`: a batch with some items changed since. Gives "Undo the 3 that haven't changed".

  A chain that reaches a deletion is refused. "Added" undoes by delete before the trip, or by archive when live or when a to-do or expense links to it (a query on `linkedTo.id`).
- **Deleted can't be undone from History.** A delete goes through `deferAction`, so the toast's Undo cancels it before anything is written (no re-create from a copy in memory); once its 10 seconds pass, the delete is written and History says so. The data could support it (a `DELETED` entry holds `before`), but product chose honesty over a restore path nobody expects.
- **Put it back (redo)** is allowed while every item's current tracked fields equal the UNDO entries' `after`, i.e. unchanged since the undo. It writes the UNDO entries' `before` with `historyBatchKind: 'REDO'` and `historyRelatedId` = the undo's batch id. History folds a `REDO` batch into its `UNDO` row as "Put back by Alex at 3:14 PM", with no third row. Nothing new is stored beyond `relatedId`.
- **Restore** is unchanged. Its undo is "Restore 'Before restoring'", allowed while no itinerary entry is newer than the restore.
- **Decided a placeholder** is an ordinary update (`isPlaceholder` true → false); its undo puts the placeholder back.
- **Rules:** unchanged. History and versions are read by members, with no client writes except `NAMED` versions by Admins. The history trigger is **ungated** and ships with History in step 3. Anything before it has no entry.

## Data shapes: travel info, flight records, and flights or boats between stops


The earlier text for these shapes was folded out of this draft, so they are restated here in full; `'BETWEEN'` and `BOAT` are added. One name is reconciled: the travellers are `travellerIds` (first-landing line said `memberUids`; Issue 79 says `travellerIds`).

`apps/waypoint/trips/{tripId}/travelInfo/{id}`, one document per journey (a car or a flight can hold several people):

```ts
type TravelDirection = 'THERE' | 'HOME' | 'BETWEEN';              // BETWEEN is new
type TravelWay = 'FLYING' | 'DRIVING' | 'TRAIN_OR_BUS' | 'BOAT' | 'LIVES_THERE' | 'NOT_SURE'; // BOAT is new; only BETWEEN uses it so far
type TravelLegKind = 'FLIGHT' | 'DRIVE' | 'TRAIN' | 'BUS' | 'BOAT';
interface TravelEnd {
  label: string;                   // "PHX", "Sky Harbor", "Anacortes ferry terminal"
  code: string | null;             // IATA for airports
  placeId: string | null;          // a place ID only (Google's terms)
  latitude: number | null; longitude: number | null;
}
interface TravelLeg {
  id: string;                      // generateUuid
  kind: TravelLegKind;
  from: TravelEnd | null; to: TravelEnd | null;
  departDayIndex: number | null; departTime: string | null; departZone: string | null;   // trip-relative; zone null = trip's
  arriveDayIndex: number | null; arriveTime: string | null; arriveZone: string | null;
  flight: { airlineIata: string; flightNumber: string; flightKey: string } | null;      // flights/{flightKey} holds status (server)
  operator: string | null;         // a ferry line, a bus company
  confirmationCode: string | null; // never shared or printed unless chosen
}
interface TravelInfo {
  id: string; tripId: string;
  direction: TravelDirection;
  way: TravelWay;
  travellerIds: string[];          // who is on it
  legs: TravelLeg[];               // at most 6 (connections)
  betweenStops: { fromEventId: string; toEventId: string } | null;   // BETWEEN only
  createdBy: string; createdAt: number; lastEditedAt: number;
}
```

- `flights/{flightKey}` (server-written status, `nextRefreshAt`) and the lookup are unchanged from step 4 (Issue 80). The first landing reads "Alex added you to AS 612" from a `travelInfo` whose `travellerIds` holds the viewer and whose `createdBy` is someone else.
- Pace's travel days read the final `THERE` leg's `arriveDayIndex` and the first `HOME` leg's `departDayIndex`. `LIVES_THERE` and missing travel don't count. **`BETWEEN` never makes a travel day**, never joins "N arriving" or "Going home", and never counts as a member's missing way there.

**A flight or boat between stops.** Built in Issue 108; behaviour assumed where product's B7 is not yet written: a flight between stops is a real flight (flight number, who is going, status), a boat has a departure and an arrival; both are picked from the leg sheet's Flight and Boat modes.
- The leg sheet's Flight mode opens step 4's flight entry (`TravelInfoFlow`, the flight-number lookup and the same `lookupWaypointFlight` call inside the $4.50 stop) with `direction: 'BETWEEN'`, `way: 'FLYING'`, `betweenStops` set to the two stops, and `travellerIds` defaulting to the later stop's people (`uidsOf(toEvent)`), changeable. Boat opens the same flow with one `BOAT` leg: from, to, departure, arrival, operator, confirmation; no lookup.
- On save, one batch writes the `travelInfo` and the later event's `travelFromPrevious: { mode, fromEventId, typedMinutes: null, travelInfoId }`.
- **The leg reads its times from the booking**: "Flight AS 2140 · 7:05 → 8:20 PM · 3 going", status from `flights/{flightKey}` as on an arrival.
- **Time fit** (`checkTimeFit`, step 5) uses the booking instead of minutes: the previous stop must end by departure minus a lead (`BOOKED_LEG_LEAD_MINUTES`: flight 90, boat 30, an assumption for product to confirm), and the next stop must start after arrival plus 30 minutes. Each is a warning line, never a block.
- **A booking outlives the stops.** Unlike typed minutes, a flight is a fact. When either stop moves day, is deleted, or another stop comes between them, `travelFromPrevious.travelInfoId` no longer applies (derived, unchanged), and the `travelInfo` still shows as its own travel row at its own times on its day ("Flight AS 2140 · not between your stops any more · Fix"). Deleting either stop asks "Also delete the flight" (unchecked; every booking it is a stop of), like its to-dos and expenses, and the booking is removed in the same deferred commit with its Undo. A stored leg whose booking is gone reads as not chosen (`getDayLegs`). BETWEEN flights are tracked by the server flight refresh (`getFlightLegs` ignores direction), so they count toward the 20-flight cap and the budget.
- **Rules (`travelInfo`, Issue 79's block, widened for `BETWEEN`):** members read; a traveller writes a journey that includes them; Admins any; **new:** anyone who may edit the plan (`canEditTripPlan`) creates, updates or deletes a `BETWEEN` journey, because it is part of the itinerary between two events they can already edit. Shape: `direction in ['THERE','HOME','BETWEEN']`, `betweenStops == null` unless `BETWEEN`, `legs.size() <= 6`, `travellerIds.size() <= 200`.
- **History** already tracks `travelInfo` (Issue 79), so a booked leg's add and change show and undo like any item ("added a boat between stops"); the booking carries no batch stamp, so its row undoes the booking alone.
- **Share adapter:** a `BETWEEN` flight or boat is emitted into `itinerary` as a travel item like a way-there flight (airline, flight number and airports in the detail line, never the confirmation code), inside the category's existing promise; `transformVersion` bump.
- **Wallet (step 6)** is not changed: the pass keeps the way there and way home. A between-stops flight on the pass is a possible follow-up.

## Data shapes: Ideas, stays to compare and the shared compare module


**The general module** is `src/lib/compare/`. It is client code with no trip words, guarded by a new `check:compare-words` script (modelled on `check:pinch-voice`'s `speechShared.ts`) that fails on `stay|trip|night|member|waypoint|airbnb` anywhere in the folder.

| File | What it holds |
|---|---|
| `types.ts` | `CompareCriterion`, `CompareCandidate`, `CompareFact`, `CompareMark`, `CompareSource`, `CompareStanding` |
| `rank.ts` | `markCandidate(candidate, criterion, ctx)`, `rankCandidates(candidates, criteria, ctx)`, `describeStanding()` (counts only; the app words it) |
| `price.ts` | `pricePerUnit({ priceMinor, pricePeriod, units, sharers })` (integer minor units, rounded half up) |
| `compare.ts` | `compareRows(candidates, criteria, { onlyDifferences })` |
| `assist.ts` | On hold: the two assistant actions' shapes. Not built until the hold lifts. |

```ts
type CompareTier = 'MUST' | 'NICE';
type CompareTestKind = 'YES_NO' | 'AT_MOST' | 'AT_LEAST' | 'TIME_TO';
interface CompareCriterion {
  id: string; text: string; tier: CompareTier; kind: CompareTestKind;
  factKey: string | null;          // 'priceEach' | an app's fact name; null for YES_NO and TIME_TO
  limit: number | null;            // minor units for price, a count, or minutes for TIME_TO
  place: { label: string; placeId: string | null; latitude: number; longitude: number } | null; // TIME_TO
  order: number; createdBy: string; createdAt: number; lastEditedAt: number;
}
interface CompareSource { kind: 'TYPED' | 'LINK_PREVIEW' | 'READ' | 'WORKED_OUT'; byUid: string | null; at: number; isConfirmed: boolean }
interface CompareFact { value: number | boolean | null; source: CompareSource }
interface CompareMark { state: 'MET' | 'NOT_MET'; source: CompareSource } // not known = no mark
interface CompareCandidate {
  linkUrl: string | null; priceMinor: number | null; pricePeriod: 'TOTAL' | 'PER_UNIT' | null;
  currency: string | null; facts: Record<string, CompareFact>;
  location: { label: string; placeId: string | null; latitude: number; longitude: number } | null;
  marks: Record<string, CompareMark>;   // criterion id -> mark, YES_NO criteria only
  isShortlisted: boolean; pickedAt: number | null;
}
```

- **Ranking** (`rankCandidates`): misses a Must last, then Nice met, then votes, then price per unit (ascending). Not known never counts as met.
  - `AT_MOST`/`AT_LEAST` are marked from the fact.
  - `TIME_TO` is marked from minutes the app passes in `ctx.timeTo[candidateId][criterionId]`, which the module never fetches.
  - With zero criteria: votes, then price.
- **Waypoint supplies** the fact names (`sleeps`, `bedrooms`, `beds`, `bathrooms`), the suggestions, the unit (a night), `units` = the nights the idea covers, `sharers` = the people going, votes from `voterUids`, the time-to places, and every word on screen.

**Waypoint's stored shapes.** These replace the planned-but-never-built `StayIdeaDetails` and `StayCriterion` in `TECHNICAL.md` sections 7 and 8, so nothing is migrated:
- `IdeaType` gains `'STAY'` (with its `constants.ts` entry).
- `TripIdea.stay: { candidate: CompareCandidate; firstNightIndex: number | null; lastNightIndex: number | null } | null`. Null nights mean all the trip's nights. `null` on food and activity ideas.
- The link stays `TripIdea.linkUrl`, and the preview is `ideaDetails`' existing preview.
- `apps/waypoint/trips/{tripId}/stayCriteria/{id}`: `CompareCriterion` plus `tripId`.
- **Rules:**
  - Stay ideas use the ideas rules: any member creates; the author, Editors and Admins update.
  - Any member writes only their own marks. A new idea update branch lets any member change `stay.candidate.marks` and nothing else. Rules can't confirm which map keys a member wrote, so the client writes `source.byUid == uid` and a member could in principle overwrite another's mark. That is accepted: marks are the group's shared view (product: "a tap from anyone"), and the details show who marked last.
  - Criteria: any member creates (`createdBy == uid`); the author, Editors and Admins update or delete. This **widens** the planned-but-unbuilt Editor-only rule; nothing built changes.
- **"Read this listing" is on hold.** Facts come from typing and the link preview (`LINK_PREVIEW`, bedrooms, beds and baths from `og:title` by `parseListingTitle`, shown "From the link"); `READ` stays in the type for when the hold lifts.
- **"We booked this one"** opens the stay flow pre-filled. On save, `stay.candidate.pickedAt` is set and today's `convertedToEntityId` gets the stay's id. Marks don't carry onto the stay (issue 27's rule).
- **Ideas into the plan:** "Add to the plan" uses quick add. "Use for a pencilled-in spot" writes the placeholder's place. "Add as another option" creates an `EventOption` with `ideaId`. Each sets `convertedToEntityId`. A multi-idea add is one batch, `IDEAS_TO_PLAN`.
- **One push per batch:** `notifyTripIdea` folds one person's ideas within an hour. It claims `apps/waypoint/pushState/{tripId}.ideaPushes: Record<uid, number>` (the last push time) in a transaction and skips while that time is within an hour, so the first idea pushes and the rest of the hour's are quiet. The push says "Sam added an idea"; product's "Sam added 4 ideas" would need a delayed send, which would mean holding pushes (a task queue). The first idea's push links to Ideas, where all four are. This is listed as a light call.

### Ideas the viewer hasn't voted on, per group, on Overview


- **Where votes live today:** `TripIdea.voterUids: string[]` on each idea document (`types.ts`), changed only through the one-key rules branch that lets a member add or remove their own uid. Stay ideas use the same field.
- **No new read.** `useWaypointSync` already runs `startIdeasListener`, a listener on the whole `ideas` collection of the open trip (no filter, no limit), for every member and every tab. Overview filters what is already in the store.
- **The selector:** `selectIdeasForMe(state, uid)` returns, per group (`RESTAURANT` → Food, `ACTIVITY` → Activities, `STAY` → Stays), the ideas that still need the viewer: not in `voterUids`, not added by the viewer (assumed: your own idea counts as handled; product to confirm), not on the plan (`convertedToEntityId == null`, or its event no longer exists), and not a picked stay (`stay.candidate.pickedAt == null`). It also returns `totalByGroup`, so each group can say "3 of 11 · See all in Ideas". Ordered newest first.
- **Cost:** a pure filter over at most 60 ideas on the scale seed, memoized with `createSelector`. No index, no rule change, nothing stored.
- **When the viewer votes on Overview,** the idea leaves the group on the next snapshot. The vote is today's `voterUids` write; the row's exit is animated (rule A6) from the list's own keys.
- Needs you's "idea votes only in the 14 days before the trip" (logged) reads the same selector.

## Data shapes: trip tags and the Helm share


- **`TripSpace.tags: string[]`** (default `[]`; at most 3, each at most 24 characters, trimmed, unique without case). This is the name `TECHNICAL.md` already reserved.
  - Written by Admins only, through a new trip update branch: `isTripAdmin && changedKeys().hasOnly(['tags', 'lastEditedAt']) && tags is list && tags.size() <= 3`. It is not `isContentUpdate`, because product makes tags Admin-only. **Narrower than an Editor setting**; new field.
  - The chips offered first are the tags from the caller's other trips, read from the My Trips listener.
- **Helm share.** In `src/apps/waypoint/share/manifest.ts`:
  - Category `trips` gains the read `{ label: 'Its tags', sinceVersion: 2, addedOn: '<ship day>' }` and `scopeVersion: 2`, read against the manifest's Never lines (none mention tags).
  - `fields.ts` marks `tags` `shared`.
  - The adapter's trip record puts the tags in `subtitle` ("For the guys · Birthday"). The `trip` kind's `EXTRA_KEYS` is `[]`, and `subtitle` is an existing `SHARED_RECORD_KEYS` field, so **the contract doesn't change** and `connections:vendor` re-runs only for the manifest.
  - `transformVersion` bumps so existing copies are read again.
  - Helm's side, in the same PR and its docs: `readSyncedTrips` copies already carry `subtitle`. Helm's prompt context and trip matching ("the guys trip") read it, and Helm's `TECHNICAL.md`/`UX.md` say so. Helm's rules file: a trip is never a run's own target, and that stays true.
  - Helm's connection row shows "Its tags" as New for 30 days (the platform does this from `scopeVersion` and `addedOn`).

## Data shapes: printed plan, rentals, maps app, attire, photos asked after


- **Printed plan:**
  - A route `/waypoint/trips/:tripId/print` rendering `PrintPlan` from the store already loaded. `window.print()` handles printing.
  - `@media print` CSS lives in `waypoint.css`: page 1 at a glance, `break-before: page` per day, `break-inside: avoid` on a day under a page, a bookings page.
  - Choices: `scope: 'TRIP' | 'MINE'` and `includeCodes` are component state, never stored.
  - Reads through `readEventLinks` (each link written out), `formatDateUTC` for date-only values, and first names only. Money, emails, private to-dos, ideas, votes, history and marks are never printed.
  - Product's ~15 pages for 14 days is a layout check on the scale seed.
- **Maps app:** a private document `apps/waypoint/tripPrefs/{uid}` `{ mapsApp: 'GOOGLE' | 'APPLE' | 'WAZE' | null; updatedAt: number }` (`WaypointPersonPrefs`), the parent of the per-trip prefs. `startPersonPrefsListener` (from `useWaypointSync`, on My Trips too) feeds `tripPrefsSlice.personPrefs`; `setMapsApp` writes it (`setDoc` merge). `useOpenInMaps` is the one door for every Navigate and directions link: gate closed, today's link; an app chosen, that app (`@/utils/mapUrlUtils`, `app` argument); none chosen, `MapsAppSheet` (one host in `Waypoint.tsx`, driven by `tripPrefsSlice.mapsSheet`). `share/fields.ts` marks both keys `never`.
- **Rentals, attire, `photosAddedBy`:** unchanged ("Data shapes: places, drive times, attire, links, rentals, trip settings"). The rental photo is one of six CC0 photos vendored with their `NOTICE.md`, picked by the rental's `carSize`, so no image search is called.

## Waypoint's own emoji leave, behind the gate


The owner's rule (): an app where people choose their own emoji uses none of its own. Waypoint's people choose an event's mark (`markEmoji`, Issue 67), so every emoji Waypoint draws itself becomes an icon (lucide, already a dependency) or words. The swap is screens only, so it sits behind `easier-planning`, and it must ship **before or with Issue 67**, so that nobody ever sees a chosen emoji beside one of ours.

**Stored data: nothing changes, and nothing needs to.** Checked: no Waypoint write path stores one of our emoji. The scan covered `store/`, `hooks/`, `lib/`, `share/`, both seed files and `functions/src/apps/waypoint/`. Kinds, meals, categories, roles and severities are stored as enum values, and the emoji are looked up at render. The pushes (`notifyTripAnnouncement`, `notifyTripIdea`, `sendExpenseWrapUp`, `sendMorningPush`) carry no emoji. The share adapter carries none (its one non-letter is the "→" in a route). A person's own emoji in a title or note is theirs and stays.

**Inventory** (code as of Nov 15; counts are lines):

| Where | What | Used in | Becomes |
|---|---|---|---|
| `EVENT_TYPE_EMOJIS` (`constants.ts`) | ✈️ 🍽️ 🎒 🌤️ 📌 per kind | `EventFormModal`, `ExpenseFormModal`, `ItineraryPlacePicks`, `utils/eventBadge.ts`, `utils/relatedSubjects.ts`, `utils/itineraryMarkdown.ts` | `EVENT_TYPE_ICONS` (Plane, Utensils, Ticket, Sun, Pin) |
| `TRANSIT_TYPE_EMOJIS` | ✈️ 🚗 ⛴️ 🚆 🚶 🚲 🛴 🧭 | `EventFormModal`, `EventCard` (with a 🧭 fallback literal), `eventBadge`, `relatedSubjects`, `itineraryMarkdown` | `TRANSIT_TYPE_ICONS` (Plane, Car, Ship, TrainFront, Footprints, Bike, a scooter icon, Compass); the same set serves step 5's `LegMode` |
| `TRANSIT_ARRIVAL[*].emoji` | 🛬 🚉 ⚓ | `EventFormModal` | `icon` key beside it |
| `MEAL_TYPE_EMOJIS` (Waypoint's; Pinch has its own of the same name, untouched) | 🥐 🥪 🍝 🍿 | `EventFormModal`, `EditTripMealsModal`, `eventBadge` | `MEAL_TYPE_ICONS` (Croissant, Sandwich, UtensilsCrossed, Popcorn) |
| `IDEA_TYPE_EMOJIS` | 🍽️ 🎒 | `IdeaCard`, `IdeaFormModal`, `IdeasOverview`, `IdeaDetailsOverlay`, `itineraryMarkdown` | the kind icons above (and a Bed for `STAY`) |
| `TIME_BLOCK_EMOJIS` | 🌅 ☀️ 🌙 | `IdeaFormModal` | Sunrise, Sun, Moon |
| `CHECKLIST_CATEGORY_EMOJIS` | 🛂 🧳 🎟️ 🗺️ 📌 | `ChecklistItemFormModal`, `ChecklistSection`, `ChecklistOverview`, `LinkChecklistSheet`, `itineraryMarkdown` | IdCard, Luggage, Ticket, Map, Pin |
| `EXPENSE_CATEGORY_EMOJIS` | 🍽️ 🚗 🏨 🎟️ 🛍️ 🧾 | `utils/expenseCategories.ts` (every expense row's round tinted mark) | `EXPENSE_CATEGORY_ICONS` in the same tinted circle |
| `STAY_TYPE_EMOJIS` | 🏨 🏡 🛋️ 🛏️ | `ItineraryPlacePicks`, `StayFormModal`, `LogisticsDetailSheet`, `utils/timelineLogistics.ts`, `relatedSubjects`, `itineraryMarkdown` | Hotel, House, Sofa, Bed |
| `MEMBER_ROLE_EMOJIS` | 👑 ✏️ 💬 👀 | `AddMemberByEmailModal` | Crown, Pencil, MessageCircle, Eye, or none (the role's words carry it) |
| `SEVERITY_EMOJIS` (local) | 💬 👀 🚨 | `AnnouncementFormModal` | Info, Eye, Siren, in the notice tones |
| Weather (`@/lib/weather/weatherCodes`, shared) | `condition.emoji` | `WeatherEmoji` and its 6 Waypoint users (strip, day card, compact line, chip, sheet, Overview) | A shared `src/components/WeatherIcon` keyed on the existing `condition.id`, with no app words; `weatherCodes.ts` keeps its emoji for apps that want them |
| `utils/packingSuggestions.ts` | 🌧️ ⛈️ 🌦️ 🌨️ 🧥 🧣 😎 🥵 🌡️ per reason | `PackingSuggestionsEntry`, its sheet | `icon` key per reason (CloudRain, CloudLightning, CloudSun, Snowflake, Shirt, Wind, Sun, ThermometerSun, Thermometer) |
| `utils/itineraryMarkdown.ts` literals | 📅 📍 🕒 🚘 👥 and the constants above | "Copy trip as Markdown", the Timeline copy | Words: "Dates:", "City:", "Time zone:", "Rental:", "People:" |
| Inline literals in components | 👥 🎯 🙋 🔒 📸 (audience pills: `ExpenseSplitModal`, `ExpenseFormModal`, `EventFormModal`, `ChecklistItemFormModal`); 🧾 🔮 (price kind); 💸 ⏳ (`PersonalExpenseFormModal`, `NoExpenseBadge`, `LinkedExpensesBadge`, `AddRelatedFlow`); 📝 ✅ (`LinkedTodosBadge`); 🏛️ 🌲 (indoor/outdoor: `EventFormModal`, `eventBadge`); 🏨 🚘 🚗 (`ExpenseFormModal` filters, `RentalFormModal`, `ItineraryPlacePicks`, `timelineLogistics`, `transitDetails`, `LogisticsDetailSheet`); ✈️ 🛬 🏠 (`TravelPrompts`); 🔖 (`StayFormModal`, `RentalFormModal`); ➡️ 📌 (`EditTripDatesModal`); 🧳 (`EventStackModal`); 📷 (`SharedAlbumSection`); 🎟️ (`AddRelatedFlow`); ⏳ (`MyPendingTrips`); 🧾 (`ReceiptPhotoStep`) | about 40 lines in 25 files | An icon through `Pill`'s existing `icon` prop, or none where the words carry it. "✓ added", "✕" and "→" are typographic marks, not emoji, and stay |

**How the swap is gated without two copies of every screen:**
- **One map of icons, beside the emoji maps.** `src/apps/waypoint/marks.ts` (Waypoint's own) holds `EVENT_TYPE_ICONS`, `TRANSIT_TYPE_ICONS`, `MEAL_TYPE_ICONS`, `CHECKLIST_CATEGORY_ICONS`, `EXPENSE_CATEGORY_ICONS`, `STAY_TYPE_ICONS`, `TIME_BLOCK_ICONS`, `ROLE_ICONS` and `SEVERITY_ICONS`, each `Record<Enum, LucideIcon>`.
- **The pure helpers return keys, not glyphs.** `eventBadge`, `relatedSubjects`, `timelineLogistics`, `transitDetails` and `packingSuggestions` return `{ kind, label }` (or an icon key) instead of a string with an emoji baked in, and the component draws it. A helper that builds text (`itineraryMarkdown`) takes `{ withEmoji: boolean }`.
- **One hook decides.** `useWaypointOwnEmoji()` returns `!useIsGateOpen('waypoint', 'easier-planning')`. One component, `<WaypointMark kind=… value=… />`, renders the icon when the gate is open and today's emoji when it is closed. Pill options pass `icon` or `emoji` from the same hook. `TripDetailPage` reads the hook once and the Markdown copy passes it.
- **When the gate graduates**, the emoji maps, the hook and the closed branch are deleted in that PR (a follow-up issue), leaving icons only. Until then, people outside the gate see today's screens unchanged, and they can't choose an emoji (Issue 67 is gated too), so they never see the two mixed.
- **A check keeps it from coming back:** `check:waypoint-no-own-emoji` (a small script like `check:pinch-voice`) fails on an emoji literal in `src/apps/waypoint/**` outside `constants.ts`, the curated `EVENT_MARK_EMOJI` list and the gate's closed branch. At graduation it tightens to the mark list only.
- **Docs:** the rules file's "Emoji carry meaning" and "A dining card's badge is its meal … emoji" bullets, the rental "🚘" and to-do "📝" wording are rewritten at the docs fold ( supersedes them). The shared rule (ALL) goes into `docs/conventions/design-ux.md` in the same issue.

## Gates


Gates are added to `src/lib/gates/gates.registry.ts` in the first issue that reads each. **Correction (code, Dec 4):** the registry is not Waypoint-only; it holds A-List's `archive`, `calendar-releases` and `friend-day-stars` and Waypoint's `create-trips`. Each entry is `{ id, appId, label, description, defaultRollout, isServerEnforced, warning }`, with a description in the registry's "Someone kept out sees…; Everyone else…" form.

| Id | Label | Default | Covers | Enforced |
|---|---|---|---|---|
| `easier-planning` | Easier planning | `testing` | Every new screen of steps 2, 3, 3b, 4 and 5 (Start planning and Time to plan included), Waypoint's icons in place of its own emoji, flight and boat legs between stops, and the gated controls inside the restyled forms | Client (`useIsGateOpen`). The step 4 and 5 lookups also call `assertGateOpen(request, 'waypoint', 'easier-planning', 'testing', …)`: `getWaypointPlaceDetails`, `getWaypointRoutes`, `getWaypointRouteMatrix`, `lookupWaypointFlight`. Not in `firestore.rules`. `isServerEnforced: false`, warning `null`. |
| `wallet-card` | Wallet card | `testing` (admins first) | Step 6: "Add to Apple Wallet" (Issue 92 adds "Add to Google Wallet" on Android) | Client offer; `getWaypointWalletCard` asserts it. Cards already added keep updating and void on leaving whatever the gate says. `isServerEnforced: false` (as the step 4 lookups: the callable asserts it, the rules don't), warning `null`. Description as Issue 90 step 7. |

`plan-with-me` is **not registered** (on hold; its row is in the On hold section).

**Running for everyone, with no gate:**
- the step 1 fixes;
- the close-out (derived plus the Admin push line) and "Settle what closed" with its batches and a payer per row;
- the restyled forms (the expense form, the personal one, Mark paid, the form audit's Issues 109 to 117), with any gated control inside them shown only when the gate is open;
- a personal expense as a range: the reader, the totals, the chip;
- the due-before-event pushes (`sendMorningPush` lines, `sendEveningDuePush`);
- the event trigger (`syncWaypointEventLinks`);
- the history trigger;
- the "planning started" push (`notifyTripPlanningStarted`): a gated Admin's start is read by every member, and a member outside the gate is sent to the Timeline on the first placed day;
- entering your own travel (not the lookup): Issue 79's "Your travel" in the trip menu and the slim arrivals row on today's Timeline;
- "I'm in";
- the tags' share with Helm (data).

A gate never decides whether data exists.

**Every save path writes the new shapes, old forms included.** Outside the gate people keep today's forms, so those forms go through the same writers as the new screens, never their own: today's event form edits `links[0]` (the rest of `links` kept), a place picked there sets `isPlaceholder: false` (and clears `placeholderArea`), and a time set there clears `partOfDay`. Today's Group, Stack and Suggest a change keep working outside the gate, mapped onto the new writes so nobody loses a function: Group and Stack each make an outing of the events picked (`OUTING` parent, `outingId`, `outingOrder`; no new stack or group is written), and Suggest a change adds an Other option (`eventOptions`). Issues 56, 58, 69, 70 and 84 each carry an "old form on new shape" emulator and browser row for their shape.

## Server surface


Prices verified Nov 15, 2026:
- Google: the pricing and Routes SKU pages above.
- AeroAPI: checked on Nov 14 (spec and pricing page).

**Shared counters.** `functions/src/usage/reserveUsage.ts` (`reserveUsage(firestore, { service, sku, units, monthlyCap, uid, dailyPersonCap, now })`) uses the same transaction shape as `functions/src/imageSearch/usage.ts`'s `stepPersonUsage`/`stepBudget` and Pacific days (`getQuotaDay`). Its paths are `serverUsage/{service}/months/{YYYY-MM}` and `serverUsage/{service}/days/{YYYY-MM-DD}/people/{uid}`, server only, denied by default. Google's free amounts are per billing account and SKU, so every app's calls share one counter. The browser's Essentials autocomplete (`src/lib/places/placesApi.ts`) stays as is.

| Function | Kind | Secret | Guard | Cost basis | Failure |
|---|---|---|---|---|---|
| `syncWaypointEventLinks` | trigger, events | none | none | Firestore only | Retries; idempotent |
| `sendEveningDuePush` | onSchedule, every 30 min | none | `lastEveningDueDay` claim; `sendBudgetedPush` | Free | Dropped when quiet or capped; the next morning push recomputes |
| `sendMorningPush` (changed) | onSchedule (exists) | none | `lastMorningDay` (exists) | Free, plus 1 Open-Meteo call a trip a morning | Lines that fail to build are left out |
| `recordWaypointTripChange` | trigger, `onDocumentWrittenWithAuthContext` | none | CloudEvent id | Firestore only | Retries |
| `remindWaypointMember`, `changeWaypointChecklistLabel`, `restoreWaypointTripVersion` | onCall | none | Unchanged | Free | Words in the sheet |
| `getWaypointPlaceDetails({tripId, placeId})` over `functions/src/googleMaps/placeDetails.ts` | onCall | `GOOGLE_MAPS_SERVER_KEY` (new; Places API (New) and Routes API only) | Enterprise: 950 a month (free 1,000), 60 a person a day | One call a pick, field mask `id,displayName,formattedAddress,location,types,googleMapsUri,websiteUri,regularOpeningHours,utcOffsetMinutes,businessStatus`; $20 per 1,000 past free | Saves what was typed; "Add hours" |
| `getWaypointRoutes({tripId, legs, fromHere?})` over `googleMaps/routes.ts` | onCall | same | Essentials: 9,500 a month, 400 a person a day; `fromHere` (TRAFFIC_AWARE) Pro: 4,500 a month, 30 a person a day | Grouped by mode (above); $5 or $10 per 1,000 past free | No label on the path; "Couldn't work that out" |
| `getWaypointRouteMatrix({tripId, origins, destinations, mode})` | onCall | same | Route Matrix Essentials: 9,500 elements a month, 300 a person a day; at most 25 elements a call | Stay time-to and won't-be-back; $5 per 1,000 elements past free | "Not known" mark; line 2 assumes 2 h |
| `lookupWaypointFlight`, `refreshWaypointFlights` | onCall, onSchedule | `AEROAPI_KEY` | $4.50 a month stop (logged) | Unchanged | Unchanged |
| `getWaypointWalletCard({tripId, wallet, intent})` | onCall | `WAYPOINT_APPLE_PASS_SIGNING` for Apple, `WAYPOINT_GOOGLE_WALLET` for Google (both read at run time, never bound, so a deploy never needs them; Google signs through IAM, no key file) | Member; the `wallet-card` gate is client-side | Free | `status` `NOT_SET_UP`, the card still returned |
| `passDownload?token=` | onRequest, GET | the same | One-time token, stored hashed, 5-minute expiry | Free | 410 once used, expired or voided |
| `applePassService` | onRequest (Apple's pass web service) | the pass certificate and key (APNs) | `authenticationToken` per pass, derived from the signing key and the serial, not stored | Free | Apple retries |
| `markWalletCardsDirty` | triggers: events, stays, rentals, travel info, trip | none | Writes only when the trip has cards | Firestore only | Retries; idempotent |
| `refreshWaypointWalletCards` | onSchedule, every 5 min | the same | `cardHash`; at most 3 messages a trip-local day; quiet 10 PM to 8 AM | Free | The next run retries |
| `notifyTripPlanningStarted` | trigger, trip | none | `pushState.planningStartPushedAt` claim; `sendBudgetedPush` | Free | Retries; claim stops a second send |
| Samsung's Get Card Data and Send Card State endpoints | onRequest | Samsung partner certificate | Samsung's signed token | Free | Later, Issue 119 |
`planWaypointTripWithAi` and `readWaypointListing` are on hold and not deployed.

**`fromHere` ("How far is it from me?").** An optional `fromHere: { mode, from: { latitude, longitude }, to: { placeId, latitude, longitude } }` with `legs: []` (any legs alongside it is `invalid-argument`); same sign-in, gate and membership checks. One `computeRouteLegs` call with `isTrafficAware: true` (a drive sends `TRAFFIC_AWARE` with no `departureTime`, so Google uses now; transit leaves now), counted as `routesPro` in `serverUsage/googleMaps` (given back when the call fails) with caps `WAYPOINT_ROUTES_PRO_MONTHLY_CAP` (4,500) and `WAYPOINT_ROUTES_PRO_DAILY_PERSON_CAP` (30). It answers `{ legs: { here }, skipped }` with the same skipped values; the emulator answers from straight-line distance for the key `here`. The person's position is sent for this one call only: it is never stored, never part of a query key, a log line, an error message or a fallback report, and the client keeps the answer in the open details only.

## Costs


The owner's trip: 5 people, 4 days, ~25 places, ~10 flights, two planning nights. Prices were checked Nov 15, 2026.

| What | A trip, inside Google's free amounts | A trip, if every free amount were used up | What stops it |
|---|---|---|---|
| Place details on pick (~35 Enterprise calls) | $0 (1,000 free a month ≈ 28 trips) | $0.70 | Stops at 950 a month |
| Travel between stops (~900 Essentials route calls: 5 people viewing ~4 days, mixed modes, edits) | $0 (10,000 free ≈ 11 trips) | $4.50 | Stops at 9,500 a month |
| "How far from me" (~60 Pro calls) | $0 | $0.60 | Stops at 4,500 a month |
| Stay time-to and won't-be-back (~150 matrix elements) | $0 | $0.75 | Stops at 9,500 a month |
| Flights (entry and status) | $0 inside AeroAPI's $5 a month | ~$1.00 | $4.50 a month stop (~4 trips) |
| Wallet, pushes, weather, history, close-out | $0 | $0 | none needed |
| **Total** | **$0 a trip** | **≈ $7.55 a trip** | |

- **A month** with 2 planned trips: **$0** while Google's free amounts last, or about **$15** if every free amount were gone. The ceilings in code are Google $0 (it stops at the free amounts until the owner raises them, logged) and flights $0 beyond the free $5. With AI planning on hold, nothing in the redesign spends per use.
- **Fixed:** the Apple Developer Program, $99 a year, for Apple Wallet (`GRADUATING.md`). Google Wallet has no fee. Samsung Wallet states none on the pages read.
- **Raising Google's stops** to let them bill would cost about $6.55 a trip beyond the free amounts at these volumes.

## Firestore rules changes


**Trip:**
- `isContentUpdate` adds `routeSettings`, `checklistLabels` and `areDatesTentative`.
- A new Admin-only branch for `tags`, `planningStartedAt` and `planningStartedBy` (when either planning field changes, the uid must be the writer's, both set or both null; a tags-only edit never checks the stored uid).
- An own-key branch for `photosAddedBy` (step 6).
- `isTripUidInviteJoinValid`.

**Events:**
- `hasSafeLinks()` on every create and update branch.
- The own-thing create branch (`ERRAND` included).
- The "I'm in" and `keepVotes` own-key branches.
- Schema-only fields: `partOfDay`, `isPlaceholder`, `placeholderArea`, `markEmoji` (size check), `showPhotoOnRoute`, `hoursSource`, `attire`, `travelFromPrevious`, `outingId`, `outingOrder`, `history*`.

**Expenses:** unchanged. One payer, `payerUid`, through today's branches; the close-out's batches pass `canChangeExpense`.

**`travelInfo`:** `BETWEEN` journeys are also written by `canEditTripPlan`; `direction`, `betweenStops` and `legs.size() <= 6` shape checks.

**Ideas:** any member may change only `stay.candidate.marks`. **New collections:**
- `stayCriteria` (any member creates).
- `eventOptions` and `travelInfo`.
- `uidInvites`.
- `history` and `flights`: read only.
- `versions`.
- `remindLog`.

**Email invites:**
- The invitee may set `declinedAt`.
- The inviter may read invitations they sent.

**Private paths:** `personalChecklist/{uid}/**` and `tripPrefs/{uid}/trips/{tripId}` are read and written by that uid only. `tripPrefs/{uid}` (the maps app choice) is read and deleted by that uid and created or updated by that uid only with the keys `mapsApp` (null, `GOOGLE`, `APPLE` or `WAZE`) and `updatedAt` (an integer). A wildcard also matches zero segments, so the single wildcard rule is split to give that document its shape check.

**Server only** (no match): `walletCards` and its `appleDevices` (replacing the earlier `walletPasses`, `walletDevices` and `walletRegistrations`), `serverUsage`, `apps/waypoint/server/**`, and `pushState`'s new fields.

**Widened:**
- Commenters create their own event, errands included.
- Any member writes their own attendee uid and vote keys.
- Members write their own travel info.
- Any member creates stay criteria and marks stay ideas.
- An invitee marks their invitation declined.
- An inviter reads invitations they sent.
- Editors write flight and boat legs between stops (`travelInfo` with `direction: 'BETWEEN'`).

**Narrowed:** links must be `https?` across the list (the single link already was). The Admin-only start-planning fields.

**Unchanged (checked):** the close-out's batches (a payer per row) and a personal range pass existing branches.

Each change gets owner, another member, a Viewer, a non-member and signed-out rows, run against the base rules too.

**Size:** `firestore.rules` is 68.8 KB of 256 KB; these add about 8 KB (adds about 2 KB).

## Indexes


- `refreshWaypointFlights`: a collection-group single-field override on `flights.nextRefreshAt`.
- `uidInvites where uid == me && declinedAt == null`: a composite (`uid` ASC, `declinedAt` ASC) in `firestore.indexes.json`, covered by `check:indexes`.
- `emailInvites where invitedBy == me`: single field, automatic.
- History `orderBy('at', 'desc')` within a trip, `where('at', '>', T)`: automatic.
- The close-out push line, `expenses where status == 'EXPECTED'` within a trip: automatic.
- No new index: unvoted ideas, closed expenses, the batches and change marks read what the listeners already hold; the planning-started push's `historyBatchId` query is single field, automatic; the wallet scheduler reads `walletCards where dirtySince <= T` and `where nextChangeAt <= T`, each single field, automatic.

## Existing machinery that changes


- **`deleteTrip`** also deletes:
  - `history`, `versions`, `eventOptions`, `travelInfo`, `flights`, `stayCriteria`;
  - the trip's `uidInvites`, `remindLog` and `serverUsage` trip counters;
  - the members' `tripPrefs/{uid}/trips/{tripId}`.

  It also voids the trip's wallet cards and deletes their `walletCards` documents.
- **`shiftTripDates`** rebases travel legs and marks the trip's wallet cards dirty. `stay` night indexes on ideas move. `historyBatchKind: 'SHIFT_DATES'`.
- **`sendMorningPush`** adds:
  - due-before-event lines (from 3 days out);
  - the first heads-up line;
  - the Admins' close-out line;
  - "Still to decide today" for the planner;
  - the photo ask (step 6).
- **`rescheduleTripReminders`** skips untimed events, placeholders and outing stops.
- **`notifyTripIdea`** folds by the hour.
- **`sendExpenseWrapUp`** is unchanged (it reads `status` only).
- **`markExpensePaid`** keeps one payer; `MarkPaidSheet` replaces `MarkExpensePaidModal`. `settleClosedExpenses` is new beside it.
- **Member leaves or is removed:** their wallet cards void.
- **`setPersonalExpenseStatus`** becomes `markPersonalExpensePaid` with an amount for a range.
- **`deleteTrip`** also deletes `BETWEEN` journeys with the rest of `travelInfo` (no change: it already deletes the collection).
- **What's new:** archived events leave it (step 1, client only).

## Share adapter and manifest


- **`trips`:** tags in `subtitle`, `scopeVersion` 2, a new read line, `transformVersion` bump.
- **`itinerary`:**
  - The earlier outing and travel info mapping.
  - Placeholders emitted as day-only items titled "Dinner (to decide)", with the part of day in `subtitle`.
  - Links through `readEventLinks` (only the title and place are shared, as today).
  - This stays inside the category's promise, so a `transformVersion` bump only.
- **`tripBalances`:** closed expected expenses are left out through the vendored `getExpenseState`. `transformVersion` bump, same promise. One payer as today; nothing for several payers.
- **`itinerary`**: a flight or boat between stops is a travel item like a way-there flight.
- **`fields.ts`:**
  - `shared`: `tags`, `partOfDay`, `isPlaceholder`, `outingId`, `outingOrder`, `dueRule`.
  - `filter`: `links` (never shared beyond what `linkUrl` was).
  - `notUseful`: `markEmoji`, `showPhotoOnRoute`, `hoursSource`, `travelFromPrevious`, `placeholderArea`, `history*`, `areDatesTentative`, `reopenedAt`, `TravelInfo.betweenStops`, and the earlier `planningStartedAt` and `planningStartedBy`.
  - `never`: the personal range keys (with the rest of the personal expense).
  - `never`: `keepVotes`, `uidInvites`, `tripPrefs`, the `stay` candidate (money).
- **Never-list additions:** invitations, stay ideas and criteria, the Wallet card store. NOMOS.md's changes are in `redesign/NOMOS.md`.

## Seeds


- **Pacific Northwest Weekend** (`scripts/seeds/waypoint.ts`). The earlier set, plus:
  - an errand;
  - a dinner placeholder with an area and one with two options;
  - a part-of-day event;
  - an event with 4 links and one with only the legacy `linkUrl`;
  - a chosen emoji and a photo stop;
  - `travelFromPrevious` walk and transit legs;
  - a 3-event shift batch and an undo with a put-back in history;
  - two closed expected expenses (one with an early payment, one priced per person), both with `payerUid: null` as every expected expense has, and one put back;
  - `areDatesTentative` off and tags ("For the guys");
  - three stay ideas (one Airbnb link, one with link-preview facts) and five criteria with marks;
  - `planningStartedAt` and `planningStartedBy` (Alex) with a `START_PLANNING` batch of 3 events in history;
  - one pending `uidInvites` from the seed's other trip and one declined email invite;
  - a personal expense as a range and one closed personal range; a booked ferry between two stops with its times and 3 travellers; ideas in all three groups with some the seed's viewer hasn't voted on.
- **An ideating trip** (`scripts/seeds/waypoint.ts`): set dates 18 days out, 4 members, 2 events, 6 Food and Activities ideas of which 4 have 2 or more votes (a 3-day trip, so both signs show), and one Admin's "Not yet" in `tripPrefs` on the seed's other Admin, with `timeToPlanDismissedSigns: ['soon', 'votes']` (both showing, so it stays hidden for that Admin).
- **Olympic Peninsula Loop** (`seed-waypoint-trip-active`, live):
  - a to-do due before an event at 07:45 tomorrow, for the evening push;
  - an event this afternoon outdoors with the seeded hourly rain at 60%;
  - a smart casual dinner past a gap that won't reach the stay;
  - a placeholder this evening;
  - a scrubber-length day.
- **Big Group Reunion** (`scripts/seeds/waypointScale.ts`):
  - 60 stay ideas;
  - 150 expected expenses, half past their day: today's seed has 50 expected (`index % 3 === 0`), so 100 `scale-expected-*` expected expenses (exact and ranges, a third linked to events, some with early payments) to reach 150, about 75 closed, for the close-out card and the batch list;
  - every expected expense with `payerUid: null` (an expected expense has no payer), half the closed ones ranges (batch 2), a few per person, one with an unreturned early payment (in no batch); 12 of Alex's personal expenses as ranges, and 2 closed personal expenses for Dana ("Just yours");
  - a 10-event shift batch;
  - 2,000 history entries;
  - 120 members, 20 pending invitations;
  - a 50-day scrubber trip.

  Its document count is updated.
- **Emulator:** `functions/src/emulator.ts` answers Places, Routes (by mode, including `TRANSIT` with no route), Route Matrix, AeroAPI, Open-Meteo hourly, and Apple and Google Wallet (a pass download, a web service registration, a Google object PATCH) with canned responses.

## Build-time checks and warnings


- Routes' beta warning text must be shown for walk and bike legs (and scooter, since it rides on bike).
- Google Custom Search ends Jan 1, 2027.
- AeroAPI's window: about 10 days back to 2 days ahead on `/flights/{ident}`.
- **No public Terms of Use or Privacy Policy page.** Google requires both for Places content, and this already applies to today's browser search (logged follow-up).
- On hold with step 7: `models.ts`'s Sonnet cache-hit price ($0.20, should be $0.10) and `LISTING_READ_POLICY`'s terms reads.
- The pass-signing library's licence, and Apple's address tap-through on a back field, are read or checked at build.
- `check:waypoint-phase` (the phase, the signs, the offers) and `check:waypoint-wallet-card` (product's card table as cases, and no code, email or amount in any output) are new.
- A device check: Apple's front fields publish no character limit, so the 43-character line uncut is checked on an iPhone in Issue 90. The wallet's three lock-screen messages a day are our own cap, counted on the card (`messageDay`, `messagesSent`) and kept apart from `sendBudgetedPush`.
- `check:waypoint-closeout` holds, besides the close states: a per-person range answered in "each" keeps `isPerPerson` and its basis; Mark as unpaid after the close instant writes `reopenedAt: now` and reads Expected again; `sortIntoBatches` puts exact, range and personal into their batches and an unreturned early payment into none; `describeBatchSave` counts only rows with a payer.
- `check:waypoint-todos` is new: `getEventTodoBlock`'s cases (an event's to-do block leads and warns only for the viewer's own open due-before to-dos).
- `check:waypoint-no-own-emoji` is new; Firestore's per-commit write limit for the close-out batches (chunks of 100 are under either documented limit; not re-checked from the sandbox).
- Waypoint's money is dollars rounded to cents, not minor units; a migration to cents is a follow-up outside this plan.

## GRADUATING.md: outside services on free or non-commercial terms


*(A new section for `GRADUATING.md`.)* When an app is sold, charges, or moves off the owner's personal use, these terms end or change. Prices are as checked on Nov 14 and 15, 2026. "Not verified" means the vendor's site couldn't be reached from the build sandbox.

| Service | Used by | Terms now | What it costs after |
|---|---|---|---|
| FlightAware AeroAPI | Waypoint (flights) | Personal tier: personal or academic use only, first $5 a month free | Standard tier: $100 a month minimum; or AeroDataBox at $8 a month for 5,000 units with commercial use |
| Google Maps Platform: Places | Waypoint, Pinch, any app with place search | Monthly free per SKU: Essentials 10,000, Pro 5,000, Enterprise 1,000 | Per 1,000: Details Essentials $5, Pro $17, Enterprise $20, Enterprise + Atmosphere $25, Photos $7, Text Search Enterprise $35. Needs public Terms of Use and Privacy Policy pages |
| Google Maps Platform: Routes | Waypoint (travel between stops, time-to, how far) | Essentials 10,000, Pro 5,000, Enterprise 1,000 free a month | Compute Routes Essentials $5, Pro $10, Enterprise $15 (two-wheeler, tolls); Route Matrix Essentials $5 per 1,000 elements. Walking, cycling and two-wheeler routes are beta and need Google's warning shown |
| Airbnb listing pages | Waypoint (link preview only) | The terms forbid automated collection; we read only the link preview a person's paste triggers, never the page with a model | A commercial product should drop listing reading entirely or use a licensed feed |
| Google Custom Search JSON API | image search fallback | 100 a day free | $5 per 1,000; ends Jan 1, 2027 |
| DuckDuckGo image results | image search | Unofficial, no published terms | Must be replaced by a licensed search API |
| TMDB | A-List | Free API key for non-commercial use | Commercial licence by arrangement (not verified) |
| OMDb | A-List | Free key, about 1,000 a day | Paid tiers (not verified) |
| AMC Theatres API | A-List | Vendor key | Not verified |
| Open-Meteo | Waypoint (daily and now hourly forecasts), others | Free, keyless, non-commercial, CC BY 4.0 data | Commercial API plan (price not verified) |
| logo.dev | Pinch | Free tier with attribution | Paid tiers (not verified) |
| Plaid | Runway | Trial: 10 bank sign-ins | Production pricing (not verified) |
| Google Wallet API | Waypoint | Free; publishing access needs Google's review | No fee found |
| Apple Developer Program | Waypoint (Wallet passes) | Owner's membership | $99 a year |
| Samsung Wallet | Waypoint (later, Issue 119) | A Wallet Partners business account, approved by Samsung; no fee stated on the pages read | Not verified |
| Hugging Face (Piper voices) | natural voice | Free; each voice its own licence | Licences decide commercial use |

Paid already and capped in code: Anthropic (Helm), Deepgram, Gemini through Firebase AI Logic. On hold with Waypoint's step 7: Anthropic web search and hotel listing reads (rows kept in the On hold section).

## The trip's phase and "Start planning"


Product's "From ideas to a plan" (and "When ideating becomes planning"). **It needs a stored field: yes, two on the trip, and one private answer per Admin.** Everything else is derived.

| Field | Type | Notes |
|---|---|---|
| `TripSpace.planningStartedAt` | `number \| null` | Epoch ms of the Admin's "Start planning". `null` on every trip today, so nothing migrates: a trip with 3 or more events or spots is already planning by rule 2. |
| `TripSpace.planningStartedBy` | `string \| null` | The Admin's uid, for "Alex started planning · Feb 21". Both are set together and cleared together. |
| `TripPrefs.timeToPlanDismissedAt` | `number \| null` | On `tripPrefs/{uid}/trips/{tripId}` (the private document from "A member's first landing"): when this Admin tapped "Not yet". |
| `TripPrefs.timeToPlanDismissedSigns` | `('soon' \| 'votes')[] \| null` | Which signs were showing at that "Not yet". The card stays hidden until a sign shows that isn't in this list (Feb 2's votes sign, then Feb 18's date sign); there is no timer. For that Admin only (light call: another Admin still sees the sign). |

- **Why stored, not derived:** the phase must flip for every member together on the Admin's tap, before any event exists, and the trip so far names who did it. Nothing on the device can know that otherwise. A flip by rule 2 (3 events or spots) or rule 3 (Day 1) stores nothing and shows no "started" line.
- **Derived:** `getTripPhase(trip, plannedCount, now)` → `'ideating' | 'planning' | 'live' | 'after'`: live from Day 1 in the trip's zone (through `zonedDateTimeToEpoch`); planning when `planningStartedAt !== null`, **or** `plannedCount >= 3` right now, **or** the trip has started; else ideating. `plannedCount` counts events and placeholders, not travel, stays or rentals, outings once. Nothing about rule 2 is remembered: a hand-built plan that falls back under 3 (a delete, an undo) reads ideating again unless planning was started. `getTimeToPlanSigns(trip, ideas, voterCount, now)` → `{ isSoon: boolean; strongIdeaCount: number } | null`: `null` while `areDatesTentative`; `isSoon` within 21 days of Day 1; `voterCount` is the joined members who can vote (pending invitations, email or uid, are not counted); `strongIdeaCount` the Food and Activities ideas not on the plan whose `voterUids.length >= min(5, ceil(voterCount / 2))`, a sign once it reaches the trip's day count. `shouldShowTimeToPlan(signs, prefs)` shows the card when some showing sign is missing from `timeToPlanDismissedSigns` (or nothing was dismissed). All pure, in `utils/tripPhase.ts`, with cases in `check:waypoint-phase`.
- **The offers** are `planIdeaOffers` in `utils/offerIdeas.ts` (product's three rules; at most two a day), and its one-day form `offerIdeasForDay` feeds "Fill Sat" and "Find a place", so the three never disagree.
- **The write.** `startPlanning(staged)` goes through `deferAction`: for its 10-second Undo nothing is written and only the Admin's view shows the flip (`useIsDeferred`). Then **one transaction** (`runTransaction`): it re-reads every staged idea, skips any already converted (`convertedToEntityId` set) or deleted meanwhile, and writes the trip's two fields, each remaining idea's event or placeholder and, for a "Pencil it in", the placeholder's `eventOptions`, every one of them carrying `historyBatchKind: 'START_PLANNING'` and one `historyBatchId`, plus each idea's `convertedToEntityId`. It returns `{ saved, skipped }` and the toast names what was skipped ("Planning started · 2 ideas added · Tacos Chiwas was already on the plan · Undo"). Up to 2 ideas a day on a 14-day trip is at most 28 events, 28 options and 28 ideas plus the trip, 85 writes, inside one transaction. "Back to collecting ideas" writes both fields `null` (offered only while `plannedCount < 3`; the rule can't count).
- **Zero events.** Planning started with nothing added draws the trip so far with every day "nothing yet" and the empty-day recommendation ("Thu is empty: start there"), never an ideating screen.
- **Undo from History.** Undoing a `START_PLANNING` batch removes its events and options (and clears the ideas' `convertedToEntityId`, below) and leaves `planningStartedAt` alone: the phase stays planning, since History covers the itinerary, not the trip's fields. "Back to collecting ideas" is the way back.
- **A placeholder's options and their ideas.** Removing a placeholder, by delete or by an undo, also clears `convertedToEntityId` on every idea linked to its options (`EventOption.ideaId`), in the same batch, so those ideas return to undecided with their votes. This holds for any placeholder, not only Start planning's.
- **Rule** (the Admin-only trip branch, beside `tags`): `isTripAdmin && changedKeys().hasOnly(['tags', 'planningStartedAt', 'planningStartedBy', 'lastEditedAt'])`, and **only when `planningStartedAt` or `planningStartedBy` is among the changed keys**, `(planningStartedAt is int && planningStartedBy == request.auth.uid) || (planningStartedAt == null && planningStartedBy == null)`. So a second Admin can edit the tags after Alex started planning (the stored `planningStartedBy` is Alex's and is not checked when untouched), and can go back to ideas and start again under their own uid. **Narrower than an Editor update; new fields.** The events, options and ideas in the same transaction pass their existing branches.
- **The push:** `notifyTripPlanningStarted`, `onDocumentUpdated` on the trip when `planningStartedAt` goes from `null` to a number. It queries the events and options carrying that batch's `historyBatchId` (single-field index, automatic), sends nothing when there are none, claims `pushState/{tripId}.planningStartPushedAt` in a transaction (so a retry never sends twice; cleared when the fields are cleared, so a later start can push again), and sends one line through `sendBudgetedPush` to every member but `planningStartedBy`. **It counts ideas, not events:** a pencilled-in spot with two ideas as options counts two and reads "Dinner on Thu: Pizzeria Bianco or Tacos Chiwas"; one idea reads "Pizzeria Bianco is on Thu"; three ideas or more, "3 of the group's ideas are on the plan". It opens Overview, or, for a member outside `easier-planning` (read on the server), the Timeline on the first day with something placed. Because the write waits out the Undo, the push never announces something taken back.
- **History** gains `'START_PLANNING'` in `HistoryBatchKind`; `describeBatch` reads "Alex started planning and added 3 ideas". The trip's two fields are not tracked (History covers the itinerary), so the row is the events'.
- **Share:** `fields.ts` marks both trip fields `notUseful`; `tripPrefs` stays `never`. No manifest or adapter change.

## Wallet


Product's step 6 and boards W.1 to W.3, read at the sources on Dec 4, 2026. **One card, wallet-neutral, built once on the server; each wallet only maps it.**

**The card** (`functions/src/wallet/types.ts`, no trip words):

```ts
interface WalletCard {
  header: { title: string; subtitle: string | null };   // "Phoenix Weekend" · "Mar 11 to 14" / "Day 3 of 4"
  main: { label: string; value: string };               // "NEXT FOR YOU" · "1:05 PM · Cubs spring training"
  lines: [WalletLine | null, WalletLine | null];        // line 2, line 3
  details: { label: string; value: string; url: string | null }[];
  link: string;                                         // Open in Waypoint
  startsAt: number; expiresAt: number;                  // the trip's first day; a week after its last
  nextChangeAt: number | null;                          // when the main line next moves on its own
  changeMessage: string | null;                         // "Dinner moved to 7:30 PM", only when allowed
}
interface WalletLine { label: string; value: string }
```

**What exists (Issue 90).** `getWaypointWalletCard({ tripId, wallet: 'APPLE' | 'GOOGLE', intent: 'PREVIEW' | 'ADD' })` always returns `{ card, status, downloadUrl }`: `GOOGLE` is `NOT_SET_UP` without `WAYPOINT_GOOGLE_WALLET` (Issue 92); `APPLE` without the signing secret is `NOT_SET_UP`; `PREVIEW` is `READY` and writes nothing; `ADD` makes or refreshes `walletCards/{tripId}_{uid}`, stores a fresh `generateToken` hashed (sha256) in `download: { tokenHash, expiresAt } | null` with a 5-minute expiry, leaves the person's trip prefs alone and returns the `passDownload` URL (`https://us-central1-{project}.cloudfunctions.net/passDownload?token=…`; the emulator's `http://{host}:5001/{project}/us-central1/passDownload?token=…`). `passDownload` finds the card by `download.tokenHash` and clears `download` in one transaction (one use), rebuilds the card for that card's person and serves the signed `.pkpass` (`Content-Type: application/vnd.apple.pkpass`); any refusal is a 410 that never says whose card it was. The secret `WAYPOINT_APPLE_PASS_SIGNING` is one JSON `{ passTypeIdentifier, teamIdentifier, certificatePem, privateKeyPem, wwdrPem }`, saved by `npm run waypoint:wallet-setup`; a malformed one behaves as not set up and logs which part. The pass is signed with `node-forge` (BSD-3-Clause or GPL-2.0; used under BSD-3-Clause) and zipped with `yazl`; the icon and logo PNGs are made from the Waypoint mark and kept in `functions/src/wallet/passImages.ts`.

**The offer row** in Needs you (from three days before the trip) leaves for good, for that person and trip, once they have a card or tapped Not now. The client can't read `walletCards` (server-only), so `passDownload` writes `walletCardAddedAt: now` on the person's `tripPrefs/{uid}/trips/{tripId}` (Admin SDK) once the signed pass is ready, just before it is sent (when the pass was last downloaded), and Not now writes `walletOfferClosedAt: now` there from the client; the row shows while both are `null`. "Add to Wallet" stays in the trip menu either way.

`buildTripCard(trip, uid, items, now)` in `functions/src/apps/waypoint/wallet/` picks product's phase column and the person's own items, converts trip-relative times through the vendored `zonedTime.ts`, writes line 2's travel time ("about 55 min from the ATV tour") only from a stored `travelFromPrevious.typedMinutes` or a booked leg (`travelInfoId` with its times), else the place name alone, and never calls Routes (no server Routes call, no cost per card), and never reads a field on product's "Never on it" list (money, confirmation and door codes, a stay's notes, emails, to-dos, ideas, votes, history, marks, the join code). `check:waypoint-wallet-card` runs product's table as cases and scans every output for the seed's codes, emails and amounts.

**Apple Wallet** (read: developer.apple.com, Wallet Passes `Pass`, `PassFields` and `PassFieldContent` references):
- A `generic` pass. Front: `logoText` (the trip's name) and one header field; **one primary field** (the main line); **one secondary field** (line 2) and **one auxiliary field** (line 3), so each long line gets the full width; **no thumbnail** (product's fields carry no picture and Google has no matching slot); no barcode. Back fields hold the details; addresses and links are made tappable by Apple's data detectors (`dataDetectorTypes` applies only to back fields).
- **Three colours**, each a CSS `rgb()` triple: `backgroundColor` `rgb(46, 50, 54)` (#2E3236, Waypoint `primary`), `foregroundColor` `rgb(255, 255, 255)`, `labelColor` `rgb(242, 169, 0)` (#F2A900, the brand's marigold). A pass has no dark mode; this one pair serves both.
- **Sharing off:** `sharingProhibited: true` (iOS 11+). Apple's own words: it "removes the button… nor does it prevent sharing the pass in some other way." So the card's content rule (nothing secret on it) is what protects it, not this flag.
- **43 characters uncut** ("Sloan Park · about 55 min from the ATV tour"): Apple's reference publishes no character limit per field, so this is **not confirmable at the source**; a single secondary or auxiliary field spans the card, which is the most room the layout gives. Checked on a device in Issue 90; if Apple cuts it, `buildTripCard` shortens the place part and keeps the time.
- **Updates (Issue 91):** `webServiceURL` and `authenticationToken` (derived: an HMAC of the serial keyed by the signing key, so a rebuilt pass carries the same token and nothing secret is stored) for Apple's pass web service (register, list serials, fetch, unregister, log), an empty APNs push with the pass type certificate, and a field's `changeMessage` ("A format string… needs to contain the escape %@"; without one, no notification). Only one back field, "Latest change", carries a `changeMessage` (`%@`), and its text changes only when the day's cap allows a message, so rolling forward never notifies. `expirationDate` a week after the trip; `voided: true` on leaving.
- Signing: the pass type certificate and key plus Apple's WWDR certificate, as Functions secrets set by `npm run waypoint:wallet-setup`. Needs the Apple Developer Program ($99 a year, `GRADUATING.md`).

**Google Wallet** (read: developers.google.com, "Generic Pass Template", `GenericObject.addMessage`, `Message`):
- A Generic class (one per app) and a Generic object per card. The card title section is fixed by Google (`logo`, `cardTitle`, `header`, `hexBackgroundColor`; "neither the field references… nor their position can be changed"): `cardTitle` = the header, `header` = the main line, `hexBackgroundColor` #2E3236 (Google picks the text colour).
- **Two card rows of one item each** through `classTemplateInfo.cardTemplateOverride.cardRowTemplateInfos` (`oneItem`; Google: "requires at least one element and we recommend to use at most two"): line 2, then line 3, each with its label. No hero image.
- Details: text modules in board W.2's order (Google shows at most 20 from the object), then a **links module** for the stay's address as a Maps link (a text module's address isn't tappable), the album and Open in Waypoint.
- "Save to Google Wallet" is a link with a JWT signed by the Functions service account through the IAM credentials API (no key file); the account is added as a user on the issuer in the Google Pay & Wallet Console, and publishing access needs Google's review (setup script, click by click).
- Updates (a later issue) `PATCH` the object; a `changeMessage` is `addMessage` with `messageType: 'TEXT_AND_NOTIFY'` ("Renders the message as text on the card details screen and as an Android notification"). Product's "at most three a day" is our own cap in code, counted on the card. Void: object `state: 'INACTIVE'`.

**One store, one sender** (Issue 91): `apps/waypoint/walletCards/{cardId}` server-only, `{ cardId, tripId, uid, apple: { serial, updatedAt, deviceIds } | null, google: { objectId, pendingSince, pendingMessage } | null, samsung: { refId, cc2 } | null, lastMessage, cardHash, watched, expiresAt, nextChangeAt, dirtySince, lastEditAt, messageDay, messagesSent, voidedAt, createdAt, updatedAt }`, with `appleDevices/{deviceLibraryId}` under it. A trigger on events, stays, rentals, travel info and the trip sets `dirtySince` and `lastEditAt` on the trip's cards (none: no work; a card rebuilt while an edit lands stays dirty); `refreshWaypointWalletCards` runs every 5 minutes, takes cards dirty for 2 minutes or past `nextChangeAt`, rebuilds, and sends only on a changed `cardHash`. That folds a burst of edits into one update and keeps roll-forward inside product's 15 minutes. Messages: only for a time or place change of today's or tomorrow's events the person is in, at most 3 per trip-local day, never 10 PM to 8 AM trip time; a flight delay updates silently. **A budget of its own:** the count lives on the card (`messageDay`, `messagesSent`) and never goes through `sendBudgetedPush`, so a card message neither spends nor is blocked by the app's three pushes a day.

**Samsung Wallet: verdict** (read Dec 4, every page HTTP 200: developer.samsung.com `/wallet/api/overview.html`, `/wallet/partner`, `/wallet/welcome/introduction.html`, `/wallet/api/add-to-wallet-interface.html`, `/wallet/api/server-interaction.html`, `/wallet/api/security.html`, `/wallet/api/implement-the-button.html`, `/wallet/DesignYourCard/CardSpecifications/GenericCard.html`, `.../Clip.html`, `.../Reservation.html`, `/wallet/GetStarted/Prerequisites.html`, `/wallet/GetStarted/OnboardingAndCredentials.html`, `/wallet/GetStarted/PartnerResponsibilities.html`, `/wallet/ManageCardLifecycle/CardLifecycleAPIs.html`, `/wallet/TestAndGoLive/CheckServiceAvailability.html`, `/wallet/TestAndGoLive/GoLiveChecklist.html`, `/wallet/SecureYourIntegration/CardDataToken.html`):
- **The fields fit unchanged.** A Generic card (`generic`, subtype `others`) takes `title` (32), `providerName` (32), `startDate`/`endDate`, `text1` to `text12` (64 each), `noticeDesc` (5,000) and up to five `providerViewLink`s, plus `bgColor`, `fontColor`, `logoImage` and `privacyModeYn`. The header, main line, two lines and details map one for one; the 43-character line fits a 64-character text field. `mainImg` is required (512 kB); the Waypoint mark on the card's colour serves.
- **Updates fit, silently.** Samsung calls our Get Card Data (the Data Fetch Link's `refId`), and our sender calls its Update Notification (with the `cc2` from Send Card State's `ADDED`). The pages read show no equivalent of a change message, so a time change reaches a Samsung card without a lock-screen alert; product says nothing on the card depends on a wallet's extras, so this doesn't change the card.
- **What doesn't fit is onboarding, not the card.** It needs a Samsung account and an approved Wallet Partners business account (one per company, a company profile review), a certificate signed from our CSR, a partner and card id, template verification, a Testing Mode run on a Galaxy device, and launch approval; two public authenticated endpoints of ours. No fee is stated on the pages read.
- **So:** it is a later add, written as Issue 119 and built only once the owner's partner account is approved. Apple and Google don't wait for it.

## NOMOS.md: what the redesign changes

Moved to `redesign/NOMOS.md`.

## On hold (owner, Dec 4)


AI help with planning a trip (step 7), several payers on one expense and shared ↔ personal conversion are on hold. Their sections below are kept unchanged for when the hold lifts; nothing in them is built, registered or seeded now, and no section above depends on them. Their issues are in `redesign/ISSUES-ON-HOLD.md`. When the hold lifts, re-check each against the code first (the first item: `readPayers` would read `payerUid` documents written by Issue 105 and 106 as single payers, which is what it was designed for).

**Rows kept from the earlier shared tables** (they come back into Gates, Server surface, Costs and `GRADUATING.md` when the hold lifts):

| Table | Row |
|---|---|
| Gates | `plan-with-me` · Plan with me · `testing` · step 7, Find stays that fit, Read this listing, Look into this · client, plus `planWaypointTripWithAi` and `readWaypointListing` assert it; warning "Each run spends money on Claude; the day's stop is $5 across everyone." |
| Server surface | `planWaypointTripWithAi({tripId, kind, …})`, onCall, 300 s, `ANTHROPIC_API_KEY`, shared AI limits; `kind` one of `PLAN_DAYS`, `REDO_SLOTS`, `FIND_PLACE`, `REPLAN_TODAY`, `LOOK_INTO`, `FIND_STAYS` (`FIND_PLACE` and `REPLAN_TODAY` now mean only the AI footers; the plain sheets are code) |
| Server surface | `readWaypointListing({tripId, ideaId})`, onCall, `ANTHROPIC_API_KEY`, `LISTING_READ_POLICY` |
| Costs | Plan with me ~$3.80 a trip; at most $5 a day, $150 a month |
| GRADUATING | Anthropic web search, $10 per 1,000 searches; hotel and booking sites' terms for Read this listing |
| History | `HistoryBatchKind` `'PLAN_WITH_ME'` |
| Rules | `planning/{docId}` (members read while `showPlanningToMembers` is on; Admins write; `lastChange` shaped); `paidBy`, `repaidTo` branches and `canChangeExpense` reading `paidBy` |
| Seeds | a `planning/setup` with pace by day and a `lastChange`; the scale trip's `paceByDay`; several-payer expenses with `repaidTo` |

### Data shapes: several payers on one expense


Assumed behaviour (product's B8b not yet written): Mark paid can name one person, "Each person", or several people with how much each paid; the parts must add up to what the expense cost. The dues follow from who paid more than their share. Up to 6 payers.

**What exists today** (read in the code):
- `TripExpense.payerUid: string | null`. `null` with `status: 'PAID'` means "paid by each person" (no dues).
- `paidMemberStatus: Record<debtorUid, RepaidStatus>`: one "paid back" flag per debtor per expense, because there is one person to pay back. A debtor flips their own key (its own rules branch, `changesOnlyOwnKey('paidMemberStatus')`); the payer flips anyone's through `canChangeExpense`.
- `markExpensePaid` / `markExpenseUnpaid` are transactions that re-read the document; unpaid resets every repaid mark with a log entry.
- `canChangeExpense` (`utils/roleGuards.ts`) and the rules' `canChangeExpense()` make a paid expense its payer's; an Admin takes over when the payer has left.
- `splitCalculators.ts` (`groupOwedByDirection`, `groupEarlyItems`, `computeMemberTotals`, `computePairSettlements`) and its server port `functions/src/apps/waypoint/share/balances.ts` (`computeBalance`), compared by `npm run check:waypoint-balances` (`scripts/checks/waypointBalances.ts`).

**New fields on `TripExpense`:**

| Field | Type | Notes |
|---|---|---|
| `paidBy` | `Record<string, number> \| null` | Payer uid → what they paid, dollars rounded to cents like `amount`. `null` while `EXPECTED`, and for "paid by each person". One payer is `{ [uid]: total }`. 1 to 6 keys, each value above 0, written so the values add up to the expense's total at the moment it is marked paid (the thunk checks it in cents and refuses otherwise). |
| `repaidTo` | `Record<string, Record<string, RepaidStatus>>` | Debtor uid → payer uid → today's `RepaidStatus` (`isPaid`, `paidAt`, `markedByUid`, `log`). Default `{}`. Replaces `paidMemberStatus` for every new mark, single payer included, so there is one code path. |
| `payerUid` | `@deprecated`, written `null` | Still read on older documents. |
| `paidMemberStatus` | `@deprecated`, written `{}` on new expenses | Kept on older documents and still read (below). `markExpenseUnpaid` keeps resetting it as today, so an old expense put back to expected starts clean either way. |

**Readers (ship with the shape, in `utils/payers.ts`, ported to the server):**
- `readPayers(expense, total)`: `paidBy` when it is a non-empty map; else `{ [payerUid]: total }` when the legacy `payerUid` is set and the expense is paid; else `null` ("each person" or expected).
- `getRepaidStatus(expense, debtorUid, payerUid)`: `repaidTo[debtor][payer]` when present; else, when the expense's only payer is `payerUid`, the legacy `paidMemberStatus[debtor]` (through today's `getRepaidStatus` fallback for missing `markedByUid`/`log`); else not repaid. So every mark made before this ships still counts.
- `getSplitMemberIds` keeps reading the legacy `payerUid` for the deprecated `JUST_ME` target only.

**The arithmetic** (`allocateDues` in `utils/splitCalculators.ts`, one pure function, integer cents throughout):
1. `total` = today's `getExpenseTotalAmount` (it follows the headcount for per-person and everyone-now expenses). `shares` = today's custom `splitAmounts` or `computeEvenSplit`.
2. **Payers' parts are rescaled to the total** by largest remainder (ties by uid), so a total that moved after payment (a per-person expense whose headcount changed, an edited amount) never leaves money unassigned: the stored parts act as proportions. When they already add up, rescaling changes nothing. A legacy single payer is `{ payer: total }`, which rescales to itself.
3. Each person's balance on the expense is `paid − share` (a person may be a payer, in the split, or both).
4. **Creditors** are those above zero, **debtors** those below. Each debtor's debt is divided among the creditors in proportion to each creditor's surplus, rounding each debtor's row by largest remainder so the debtor pays exactly their debt.
5. **A balancing pass** then moves single cents between creditors inside debtors' rows (from the last debtor by uid backwards) until each creditor receives exactly their surplus. Rows and columns both come out exact, and the result is the same on every device and on the server.
6. The result is a list of `{ debtorUid, payerUid, cents }`. `groupOwedByDirection` iterates it in place of today's single `payerUid`; nothing else in the pair netting changes.

**Worked example 1: two payers, an even split.** Dinner, 20000 cents ($200.00), Everyone, 5 people (Alex, Bea, Cam, Dee, Eli), so 4000 each. Alex paid 12000 and Bea paid 8000.
- Balances: Alex +8000, Bea +4000, Cam −4000, Dee −4000, Eli −4000. Total surplus 12000.
- Cam's 4000: Alex 4000 × 8000/12000 = 2666.67, Bea 1333.33 → floors 2666 + 1333 = 3999, the spare cent to the larger remainder (Alex) → Alex 2667, Bea 1333. The same for Dee and Eli.
- Columns: Alex 8001, Bea 3999. The balancing pass moves 1 cent in Eli's row from Alex to Bea → Eli: Alex 2666, Bea 1334.
- Result: Cam owes Alex $26.67 and Bea $13.33; Dee the same; Eli owes Alex $26.66 and Bea $13.34. Alex gets back exactly $80.00, Bea exactly $40.00, and each of the three pays exactly $40.00.

**Worked example 2: a payer below their own share, and an early payment.** A boat tour, 9000 cents, Everyone among Alex, Bea, Cam (3000 each). Alex paid 7000, Cam paid 2000. Before it was paid, Bea had sent Cam $30.00 early.
- Balances: Alex +4000, Bea −3000, Cam −1000. Alex is the only creditor: Bea owes Alex 3000, Cam owes Alex 1000.
- Bea's early payment went to Cam, who is owed nothing on this expense, so none of it applies and Cam holds all 3000 for Bea (today's "held" rule, generalised from "the recipient is the payer" to "the recipient is owed by the sender on this expense").
- Pairs: Bea → Alex $30.00; Cam → Alex $10.00; Cam → Bea $30.00 (held, owed back). Had Bea sent the $30 to Alex instead, it would cover Bea's 3000 owed to Alex exactly, and nothing would be held.

**Early payments, generalised.** `applied = min(early.amount, owed(sender → early.toUid on this expense))`, where owed comes from `allocateDues`. The excess stays held, as today. With one payer this is exactly today's formula (`payerUid === toUid ? share : 0`). `getEarlyPaymentLimit` is unchanged (the cap is the sender's share).

**Totals.** `computeMemberTotals.paidByMe` uses the viewer's rescaled part instead of the whole total. Group and Per person views don't change (they sum what things cost, not who paid). The payer filter matches any payer in `paidBy`.

**"A paid expense is its payer's" becomes "a paid expense belongs to the people who paid it":**
- Any one of its payers may change, re-split, mark unpaid or delete it, as the single payer may today.
- An Admin takes over only when **none** of its payers is still on the trip.
- Admins and Editors keep an expected or "each person" expense, as today.
- The `LockedButton` names them: "Only Alex or Bea can change this" (three: "Alex, Bea or Cam").
- `canChangeExpense(trip, uid, expense)` takes `Pick<TripExpense, 'status' | 'payerUid' | 'paidBy'>` and reads `readPayers`.

**Rules (`firestore.rules`, the expenses block):**
- `canChangeExpense()` reads `paidBy` and falls back to `payerUid` for older documents. Six payers is the cap because rules have no loops: "no payer is still a member" is six guarded index clauses over `resource.data.paidBy.keys()` (a list), like `hasSafeLinks()`'s ten.

  ```
  function payersOf(data) {
    return data.get('paidBy', null) != null ? data.paidBy.keys()
      : (data.get('payerUid', null) != null ? [data.payerUid] : []);
  }
  function noPayerLeft(keys) {   // every payer has left the trip
    let members = getTrip(tripId).members;
    return (keys.size() < 1 || !(keys[0] in members)) && … && (keys.size() < 6 || !(keys[5] in members));
  }
  function canChangeExpense() {
    let payers = payersOf(resource.data);
    return resource.data.status == 'PAID' && payers.size() > 0
      ? (isTripMemberOf(tripId) && request.auth.uid in payers) || (noPayerLeft(payers) && isTripAdminOf(tripId))
      : isTripEditorOf(tripId);
  }
  ```
- **Shape on create and update (new):** `paidBy == null || (paidBy is map && paidBy.size() >= 1 && paidBy.size() <= 6)`, each key a trip member (six guarded clauses), each value a positive number. Whether the parts add up is the client's check, since rules arithmetic on floats isn't reliable. `repaidTo is map`.
- **The debtor's own mark (new branch, mirroring today's):** a trip member in the split (`request.auth.uid in targetMemberIds`, or an everyone target) may change only `repaidTo` and only their own key: `affectedKeys().hasOnly(['repaidTo']) && changesOnlyOwnKey('repaidTo')`. Within their key they may mark any payer, as today they mark their one payer. A payer marking "received" for anyone goes through `canChangeExpense`, as today.
- The existing `paidMemberStatus` debtor branch stays for older documents.
- The early-payment branch's `JUST_ME` clause keeps reading `payerUid` (legacy target only).
- **Access:** **widened** for an expense paid by several people (each of them may change it, where today exactly one person could). **Unchanged** for a single-payer expense, legacy or new (the one payer, or an Admin once they have left). **Narrowed:** `paidBy` must have a valid shape and only members as payers (today `payerUid` isn't checked at all). Emulator rows: a payer, a second payer, a debtor marking their own `repaidTo` key, a debtor touching someone else's key (refused), an Editor on a paid expense (refused), an Admin with one payer left (refused) and with all payers left (allowed), a seventh payer (refused), a Viewer, a non-member and signed out, each against the base rules too.

**Old documents and old tabs:**
- Nothing is rewritten. A legacy paid expense reads as one payer with the whole total, and its existing paid-back marks still count.
- A tab still running the previous build reads a new expense's `payerUid: null` as "paid by each person" until it reloads (the site's update prompt). It can't write a wrong shape: its Mark paid writes `payerUid`, which the new readers and rules still accept as a legacy single payer.

**The share adapter (`tripBalances`).**
- `functions/src/apps/waypoint/share/adapter.ts` selects `paidBy` and `repaidTo` beside `payerUid` and `paidMemberStatus`.
- `ExpenseShape` in `balances.ts` replaces `payerUid` with `payers: Record<string, number> | null` (built by the server copy of `readPayers`), and `repaidUids` with `repaidPairs: string[]` (`"debtor>payer"`, from `repaidTo` plus the legacy fallback).
- `sumRemaining`, `sumHeld` and `getCounterparts` iterate `allocateDues`' list instead of comparing `payerUid`. The port carries the same rescaling and balancing pass, line for line.
- The `tripBalances` promise (what you owe and are owed per trip) doesn't change, so `scopeVersion` stays; `transformVersion` bumps. `fields.ts`: `paidBy` and `repaidTo` are `filter`, like `payerUid` and `paidMemberStatus`. `scripts/connections/adapterMatrix.ts`'s fixture gains a two-payer expense.
- **`check:waypoint-balances`** gains ledger rows: example 1 (two payers, even); example 2 (a payer below their share, an early payment to a non-creditor, then to the creditor); a custom `splitAmounts` with three payers; a per-person everyone expense whose headcount grew after payment (rescaling); one pair marked repaid and the other not; a legacy `payerUid` document with legacy `paidMemberStatus` marks beside a new one. It fails when the copies differ by a cent.

**Every file that changes together (one PR, since the client, rules and server port must agree):**
- `src/apps/waypoint/types.ts` (`paidBy`, `repaidTo`, deprecations)
- `src/apps/waypoint/utils/payers.ts` (new: `readPayers`), `utils/repaidStatus.ts` (`getRepaidStatus` by pair, `flipRepaidStatus` unchanged), `utils/splitCalculators.ts` (`allocateDues`, the three groupers, `computeMemberTotals`), `utils/roleGuards.ts` (`canChangeExpense`)
- `src/apps/waypoint/store/actions/expenseActions.ts` (`createExpense` writes `paidBy` for "Add and mark paid"; `markExpensePaid` takes `paidBy`; `markExpenseUnpaid` clears `paidBy` and resets `repaidTo` as it does `paidMemberStatus`; `toggleExpenseRepaid` takes `payerUid` and writes `repaidTo.{debtor}.{payer}`; `updateExpense` rescales `paidBy` to a new total and says so, as a custom split resets)
- `src/apps/waypoint/components/MarkExpensePaidModal.tsx` (the several-payers answer), `ExpensesSection.tsx` (payer labels, filter, `LockedButton` copy, the drawer's per-person rows), `PaidBackSheet.tsx` (lists what is owed to the viewer, from `allocateDues`), `DuesSummary.tsx`, `EarlyPaymentModal.tsx` (copy only), `ReceiptSplitScreen.tsx` (writes `paidBy`; still one payer), `ExpenseSplitModal.tsx` (legacy `JUST_ME` read)
- `firestore.rules`
- `functions/src/apps/waypoint/share/balances.ts`, `share/adapter.ts`, `src/apps/waypoint/share/fields.ts`, `scripts/connections/adapterMatrix.ts`
- `scripts/checks/waypointBalances.ts`
- `scripts/seeds/waypoint.ts`, `scripts/seeds/waypointScale.ts`
- `src/apps/waypoint/TECHNICAL.md`, `UX.md`, `.claude/rules/waypoint.md` ("A paid expense is its payer's" rewritten)
- `sendExpenseWrapUp` and the close-out push read only `status`, so they don't change.

### Data shapes: Plan with me (setup memory, pace per day, members can watch, ground rules)


One document per trip, `apps/waypoint/trips/{tripId}/planning/setup`, because the rule for who reads it is one rule for all of it:

```ts
type PlanPace = 'EASY' | 'MIX' | 'PACKED';
interface TripPlanningSetup {
  tripId: string;
  everyDayPace: PlanPace | null;                       // null reads as MIX
  paceByDay: Record<string, PlanPace>;                 // dayIndex -> pace, ONLY days set by hand
  planActivities: boolean;
  planMeals: { breakfast: boolean; lunch: boolean; dinner: boolean };
  foodWishes: { id: string; dayIndex: number | null; meal: 'BREAKFAST' | 'LUNCH' | 'DINNER' | null; text: string }[];
  anythingElse: string | null;
  groundRules: { id: string; text: string; addedBy: string; addedAt: number }[];   // at most 30
  notAgain: { id: string; title: string; placeId: string | null; addedBy: string; addedAt: number }[]; // at most 50
  status: 'SETTING_UP' | 'ADDED' | 'CLOSED' | null;
  statusDays: number[];                                // the days being planned, for "Alex is planning Sat and Sun"
  statusBy: string | null;
  statusAt: number | null;
  addedCounts: { events: number; toDecide: number } | null;
  lastChange: PlanningLastChange | null;               // who changed what, for watchers
  updatedBy: string;
  updatedAt: number;
}
type PlanningChangeField =
  | 'EVERY_DAY_PACE' | 'DAY_PACE' | 'ACTIVITIES' | 'MEALS' | 'FOOD_WISH'
  | 'ANYTHING_ELSE' | 'GROUND_RULE' | 'NOT_AGAIN' | 'STATUS' | 'DAYS';
interface PlanningChange {
  field: PlanningChangeField;
  action: 'SET' | 'ADDED' | 'REMOVED' | 'CHANGED';
  dayIndex: number | null;   // DAY_PACE, a day's food wish
  itemId: string | null;     // the ground rule, food wish or Not again entry, so its row can be marked
  to: string | null;         // an enum value only ('EASY', 'ADDED', 'DINNER'); never free text
}
interface PlanningLastChange {
  id: string;                // generateUuid, so a watcher knows a new change from a re-sent snapshot
  byUid: string;             // == updatedBy
  at: number;
  changes: PlanningChange[]; // at most 12; more fold into one { field: 'STATUS', action: 'CHANGED' } "and more"
}
```

- **Pace per day is derived, never backfilled.** `effectivePace(day) = paceByDay[day] ?? (isTravelDay(day) ? 'EASY' : everyDayPace ?? 'MIX')`.
  - `isTravelDay` reads travel info live.
  - A travel day counts as set without being stored.
  - "A day whose travel changes later becomes easy only if nobody set it by hand" falls out of the formula: a hand-set day is in `paceByDay`, an unset one follows the travel facts.
  - "Use Every day" on a travel day stores `paceByDay[day] = everyDayPace`.
  - "Easy on a travel day" placement (after the last arrival's drive plus 30 minutes; 3 h before a flight, 2 h before a drive) is enforced by the server before the model sees free stretches: the stretches it is given simply don't include those hours.
- **Saved per step:** each step's Next writes the document, `status: 'SETTING_UP'`, `statusAt: now`. Add writes `ADDED` and `addedCounts`; closing without adding writes `CLOSED`. "Being planned" shows while `status == 'SETTING_UP' && now − statusAt < 30 min`. Days are remembered only as `statusDays` for the status line; the next run picks days fresh (product).
- **What changed and by whom (the watching view).** Assumed behaviour (design's B1 board pending): a watcher sees a change animate in and a short mark for a few seconds ("Alex changed Sat to Easy"); nothing is kept as a feed.
  - **One `lastChange`, not a log.** The document carries only the latest write's changes. A watcher who misses an intermediate write still sees the right state (every field is current), and a mark is only ever for a moment, so a rolling history would be stored, capped and ruled for nothing anyone reads. The existing Trip History covers what the plan itself became.
  - **The writer works it out.** Every save of the setup (each step's Next, Add, Close, a ground rule from the Overview) becomes one `runTransaction`: read the current document, merge only that step's fields (so two Admins on different steps never overwrite each other, which a whole-document `set` would), compute `diffPlanningSetup(before, after)` (pure, `utils/planningDiff.ts`), and write the fields plus `lastChange`, `updatedBy`, `updatedAt`. A save that changes nothing writes nothing.
  - **The watcher.** The members' listener keeps the first snapshot's `lastChange.id` as the baseline (opening the screen never flashes old news). On a snapshot with a new id it marks the changed rows for 4 seconds, from state set inside the snapshot callback (never in an effect), and reads the sentence out through an `aria-live="polite"` region. The sentence is built on the device: the name from `useUserInfo(byUid)` (a name containing `@` reads "Someone"), the day from `getDayLabel(dayIndex)`, the value from the enum's label. Free text (a ground rule, a food wish) is never copied into `lastChange`; the row that holds it is marked by `itemId`. Under `prefers-reduced-motion` the mark appears without movement.
  - **Picks stay out.** Plan with me's picks are never stored, so nothing about them reaches a watcher until Add writes events. Added events reach every member through the events listener; the route marks events new since the last snapshot from the list's keys (rule A6), and their author is the event's `createdBy`.
  - **Size:** 12 changes of 5 short fields each, under 2 KB, inside a document already capped by its 30 rules and 50 Not again entries.
  - **Rules:** inside the existing Admin write rule, add `request.resource.data.lastChange == null || (request.resource.data.lastChange.byUid == request.auth.uid && request.resource.data.lastChange.changes is list && request.resource.data.lastChange.changes.size() <= 12)`. Members' read is unchanged (only while the switch is on). **Unchanged access**; the check narrows what an Admin may write.
- **The switch:** `TripSpace.showPlanningToMembers: boolean | null` (`null` reads as on). Admins only, through the same Admin-only branch as `tags`, widened to `hasOnly(['tags', 'showPlanningToMembers', 'lastEditedAt'])`.
- **Rules for `planning/{docId}`:**
  - `allow read: if isTripAdminOf(tripId) || (isTripMemberOf(tripId) && get(trip).data.get('showPlanningToMembers', true) != false)`.
  - `allow write: if isTripAdminOf(tripId) && docId == 'setup' && request.resource.data.tripId == tripId && request.resource.data.updatedBy == request.auth.uid`.
  - **New collection.** Members, Viewers included, read it only while the switch is on; turning it off closes the read at once, since rules read the trip on every get and the listener errors and is dropped. Rows are needed for owner (Admin), Editor with the switch on and off, Viewer on and off, non-member and signed out.
  - The client listener is opened only when the switch allows it, so a closed switch never logs a permission error.
- **The picks are never stored.** The proposal returns from the callable and lives in the Admin's component state until Add or close.
- **What I'm up for** stays private: `tripPrefs/{uid}/trips/{tripId}` gains `upFor: string[]` and `upForOwnWords: string | null` (step 7). Only the callable reads across members, to count.
- **Names stay out:** `scrubNames(text, memberFirstNames)` runs on the server over ground rules, food wishes and "anything else" before the prompt, replacing whole-word, case-insensitive matches with "someone in the group". First names come from `users/{uid}.displayName`, skipping names containing `@`.

### Plan with me: price and caps (re-priced with real prices)


**Prices** (platform.claude.com pricing page, Nov 15):
- Sonnet 5.5 (`interpret`): $2 in, $10 out, 5-minute cache write $2.50, cache hit **$0.10** per million tokens.
- Haiku 5.5 (`quick`): $0.10 in, $0.50 out, cache hit $0.01.
- Web search: $10 per 1,000 searches, plus the result tokens as input.
- Web fetch: no charge beyond tokens.

`functions/src/ai/models.ts` prices Sonnet's cache hit at $0.20, which over-counts in the safe direction; fix it in the first step 7 PR.

**Tooling.** `runToolLoop` (`functions/src/ai/modelProvider.ts`) has no server tools. It gains an optional `serverTools: { webSearch: { maxUses: number } } | null`, with no app words, used by `PLAN_DAYS`, `LOOK_INTO`, `FIND_STAYS` and, sometimes, `FIND_PLACE`/`REDO_SLOTS`. The exact web search tool version string is read from Anthropic's docs at build time; it was not checked here.

**Per run.** Typical figures assume a ~12k-token cached trip context: city, dates, zone, the plan so far as titles, kinds, days, times, places and coordinates, stays, arrivals, ideas with counts, tags, pace, rules, up-for counts. Each web search adds ~15k input tokens of results.

| Run | Shape | Typical | Cap per run |
|---|---|---|---|
| Plan days | 3 turns, 3 searches, ~6k out (2 days × ~4 slots × 3 picks with why lines) | ~$0.21 | 4 turns, 5 searches, 8k out a turn: ~$0.45 |
| Redo slots (one, or what a change affects) | 1–2 turns, 0–1 search, ~1k out a slot | ~$0.04 a slot, ~$0.08 for affected | 3 searches: ~$0.15 |
| Find a place for this | 1–2 turns, 0–1 search, ~1.2k out | ~$0.05 | ~$0.15 |
| Replan today | 1–2 turns, 0–1 search, ~2k out | ~$0.05 | ~$0.15 |
| Look into this | 2 turns, 3 searches, ~1.5k out | ~$0.14 | 5 searches: ~$0.25 |
| Find stays that fit | 3 turns, 5 searches, ~3k out | ~$0.23 | 8 searches: ~$0.40 |
| Read this listing | No model search; our fetcher; one Haiku call over ≤20k tokens of page text | ~$0.003 | ~$0.01 |

- **A planning night** (product: 15–25 runs) is 2 plan days + 8 slot redos + 2 redo-affected + 4 find-a-place + 3 look-intos, which is 19 runs and about **$1.50**. 25 runs with more searches is about $2.50.
- **A trip** is two planning nights, plus stays (2 finds and 8 reads ≈ $0.50), plus 3 live days of replans (≈ $0.30), which comes to about **$3.80**.
- **Spend is recorded from real usage** (`getUsageCost`, hundredths of a cent), not from these estimates.

**Caps.** `functions/src/apps/helm/aiLimits.ts` (`reserveAiCall`, `recordAiSpend`) is generalised by `appId` into `functions/src/ai/aiLimits.ts`, and Helm moves onto it in the same PR, with Helm's numbers unchanged: quick 60 per 10 minutes and 400 a day, full 20 and 150, $10 a day.

Waypoint's numbers:
- **Per person:** 40 runs a day and 10 per 10 minutes. Product needs ~25 a day and ~6 per 10 minutes; the margin covers a second planning night.
- **Per trip:** 60 a day, so two Admins can't run the group's stop dry on one trip.
- **Waypoint's day stop: $5 across everyone** (logged), kept at `apps/waypoint/aiBudget/{dayKey}`, separate from Helm's `apps/helm/aiBudget`. The stop is reserved before each run at the run's cap price and settled at real cost. That is at least 11 worst-case Plan days runs, or about 3 typical planning nights, a day.

Paths:
- `apps/waypoint/server/{uid}/aiUsage/{dayKey}` for per person.
- `apps/waypoint/server/trips/{tripId}/aiUsage/{dayKey}` for per trip.

Both are server only.

**What the model receives** is the earlier list plus the tags, the setup (scrubbed of names), pace per day, ground rules, Not again, ideas with vote counts, and up-for counts. It never receives a name, uid, email, money, note, confirmation code or anyone's private to-do. Accepted picks are written by the client through the normal create action, with `historyBatchKind: 'PLAN_WITH_ME'`. Kept picks resolve their place through the browser's Essentials search and then `getWaypointPlaceDetails` (one Enterprise call per kept pick, inside that cap). The picks' drive lines use `getWaypointRoutes` with address waypoints.

### Can stay listing pages be read? (verified Nov 15, 2026)

| Site | URL tried | What came back | Verdict |
|---|---|---|---|
| Airbnb | https://www.airbnb.com/rooms/20669368 (also with `?check_in=2027-03-11&check_out=2027-03-14&adults=2`) | HTTP 200, ~550 KB, both with a browser UA and with the repo's `MoondreamsLinkPreview/1.0` UA. `og:title` "Tiny home in Mickleton · ★4.9 · 1 bedroom · 1 bed · 1 bath", `og:image`, `og:description`. JSON-LD `VacationRental` (name, coordinates, locality, rating; `occupancy` unreliable). Visible text almost nil (client-rendered); amenities only inside script JSON, which `fetchPageContent` strips. **No price even with dates** (`structuredDisplayPrice` null). robots.txt allows `/rooms/{id}`. **Terms** (https://www.airbnb.com/help/article/2908): "Do not use bots, crawlers, scrapers, or other automated means to access or collect data or other content from or otherwise interact with the Airbnb Platform." | The link preview we already fetch when a person pastes a link gives bedrooms, beds and baths from `og:title` (plain code, `parseListingTitle`), plus the photo and coordinates, shown "From the link". **"Read this listing" does not run on Airbnb**: the terms forbid automated collection, and the page holds no price or amenities anyway. The sheet says "Airbnb doesn't let us read its pages. Type the facts instead." |
| Vrbo | https://www.vrbo.com/1234567, https://www.vrbo.com/en-ca/cottage-rental/p1234567 | `curl: (56) CONNECT tunnel failed, response 403` (the sandbox proxy) | Not verified |
| Booking.com | https://www.booking.com/hotel/us/the-camby-autograph-collection.html | proxy 403 | Not verified |
| Marriott | https://www.marriott.com/en-us/hotels/phxcm-the-camby-autograph-collection/overview/ | proxy 403 | Not verified |
| Hilton | https://www.hilton.com/en/hotels/phxpbqq-the-phoenician/ | proxy 403 | Not verified |
| Hotels.com | https://www.hotels.com/ho123456/ | proxy 403 | Not verified |
| Expedia | https://www.expedia.com/Phoenix-Hotels-The-Camby.h1234.Hotel-Information | proxy 403 | Not verified |

**What ships, so nothing rests on an unverified site:**
- A host list, `LISTING_READ_POLICY` in `functions/src/apps/waypoint/listingPolicy.ts`. Each host has one of:
  - `'NEVER'`, with a reason: Airbnb, on its terms.
  - `'IF_READABLE'`: hotel chains' own sites, decided at build after reading each site's terms. The build issue's first step is to fetch and read each terms page from an unblocked network and record the outcome in the file with its URL.
  - Unknown hosts are `'IF_READABLE'`.
- `IF_READABLE` runs `fetchPageContent` (text, JSON-LD `LodgingBusiness`/`Hotel`/`Offer`, meta). A page that returns less than ~400 characters of text and no lodging JSON-LD is refused before any model runs: "This page doesn't show its details to us. Type the facts instead." No money is spent on an empty page.
- Vrbo, Booking.com, Hotels.com and Expedia are `'NEVER'` until their terms are read at build time. They are big platforms whose terms commonly forbid scraping, so the safe default is off.

