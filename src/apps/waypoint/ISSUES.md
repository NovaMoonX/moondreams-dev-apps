# Waypoint — Issue Roadmap

Tiers mirror the README's Core MVP / Next Steps / Stretch Goals. Within a tier, issues are ordered strictly by prerequisite. Per the skill's field-level No Isolated Setup rule: **every issue below only adds the fields, types, and rules clauses its own tier actually uses** — even where `TECHNICAL.md` already documents a field's eventual home in a later tier. Where a field is introduced by a later issue (e.g. `TransitDetails`, `sharedAlbumUrl`, `tags`), that's called out explicitly so nothing gets pre-added by mistake.

"Realtime Sync" and "Multi-Destination Itineraries" from the README's Core MVP list don't get their own issues: Realtime Sync is inherent to using Firestore listeners throughout (every issue below satisfies it by construction), and Multi-Destination is inherent to events already carrying their own `locationName`/`address` (Issue 9) plus Stays being their own entity (Issue 11) — there's no separate "Leg" concept to build per `TECHNICAL.md`'s Stay/Leg Segmentation.

**Every entity's Update/Delete follow-up is scheduled in the same tier as its Create+Read issue, sequenced right after it** — per Create+Read Pairing, deferring Update/Delete doesn't mean deferring it to a later *tier*. Each entity below gets exactly one Create+Read issue and one Edit/Delete issue.

**Prerequisites below list only the immediate dependency, not the full chain** — if Issue C depends on Issue B and Issue B already depends on Issue A, C's Prerequisites says just "Issue B." The three graphs below make the full chain visible at a glance: any two issues with no path between them (direct or through a shared ancestor) can be worked in parallel; anything connected by an arrow (however many hops) can't start until its upstream side lands.

## Dependency Graphs

**MVP Tier**
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
flowchart TD
    I1["1: Branding"]
    I2["2: Route & Store"]
    I3["3: Trip Create/View"]
    I4["4: Trip Edit/Archive"]
    I5["5: Join Requests"]
    I6["6: Role Mgmt"]
    I7["7: Checklist C/R"]
    I8["8: Checklist Edit/Del"]
    I9["9: Timeline Core"]
    I10["10: Event Edit/Del"]
    I11["11: Stays C/R"]
    I12["12: Stay Edit/Del"]
    I13["13: Visible Changes"]
    I14["14: Expense Add"]
    I15["15: Expense Split"]
    I16["16: Expense Edit/Del"]

    I2 --> I3
    I3 --> I4
    I3 --> I5
    I5 --> I6
    I3 --> I7
    I7 --> I8
    I3 --> I9
    I9 --> I10
    I9 --> I11
    I11 --> I12
    I6 --> I13
    I10 --> I13
    I3 --> I14
    I14 --> I15
    I14 --> I16
```
Issue 1 has no edges — it can run any time, in parallel with everything. Once Issue 3 lands, Issues 4/5/7/9/14 can all start in parallel.

**Next Steps Tier** (nodes marked MVP are prerequisites from the tier above, shown for context — not redrawn in full)
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
flowchart TD
    I1["1 (MVP)"]
    I3["3 (MVP)"]
    I4["4 (MVP)"]
    I8["8 (MVP)"]
    I9["9 (MVP)"]
    I11["11 (MVP)"]
    I12["12 (MVP)"]
    I13["13 (MVP)"]
    I14["14 (MVP)"]
    I15["15 (MVP)"]
    I16["16 (MVP)"]

    I17["17: Comments/Proposals"]
    I18["18: Delete Comment"]
    I19["19: Active Trip HUD"]
    I20["20: Transit Details"]
    I21["21: Live Status"]
    I22["22: Album Link"]
    I23["23: Idea Board Core"]
    I24["24: Idea Edit/Del"]
    I25["25: Stay Ideas & Criteria"]
    I26["26: Stay Idea Edit/Del"]
    I27["27: Idea Conversion"]
    I28["28: Batch Plan"]
    I29["29: Search/Filter/Sort"]
    I30["30: Trip Tags"]
    I31["31: Auto Transit"]
    I32["32: Offline Support"]

    I11 --> I17
    I13 --> I17
    I14 --> I17
    I17 --> I18
    I11 --> I19
    I9 --> I20
    I3 --> I21
    I3 --> I22
    I3 --> I23
    I23 --> I24
    I23 --> I25
    I11 --> I25
    I25 --> I26
    I25 --> I27
    I20 --> I27
    I27 --> I28
    I3 --> I29
    I3 --> I30
    I20 --> I31
    I1 --> I32
    I4 --> I32
    I8 --> I32
    I12 --> I32
    I13 --> I32
    I15 --> I32
    I16 --> I32
```
Issues 21, 22, 23, 29, and 30 all only need Issue 3 — they can proceed in parallel with each other and with most of the rest of this tier.

**Beyond Tier**
```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': 'transparent', 'primaryBorderColor': '#888888', 'primaryTextColor': '#333333', 'lineColor': '#888888'}}}%%
flowchart TD
    I7["7 (MVP)"]
    I9["9 (MVP)"]
    I11["11 (MVP)"]
    I15["15 (MVP)"]
    I23["23 (Next Steps)"]
    I25["25 (Next Steps)"]
    I31["31 (Next Steps)"]

    I33["33: Calendar Export"]
    I34["34: Maps Link Parser"]
    I35["35: Booking Link Metadata"]
    I36["36: Printable Summary"]
    I37["37: Covered-By & Multi-Currency"]
    I38["38: Weather"]
    I39["39: Travel Effort Summary"]

    I9 --> I33
    I23 --> I34
    I25 --> I35
    I9 --> I36
    I11 --> I36
    I7 --> I36
    I15 --> I37
    I9 --> I38
    I31 --> I39
```

---

## MVP Tier

### Issue 1: App Registration, Branding & Manifest

**Prerequisites:** None

**Target PR Size:** ~200 lines

**Files:**
- `public/manifest-waypoint.json`
- `public/logos/by-app/logo-waypoint.svg`
- `public/banners/by-app/banner-waypoint.png`
- `cloudflare-worker.js`
- `src/lib/app/app.constants.ts`
- `src/lib/app/app.registry.ts`

### Description
Register Waypoint in the platform's app catalog with placeholder branding and social-preview metadata.

### Possible Approach
1. Add `manifest-waypoint.json` (name, colors, icons) and placeholder `logo-waypoint.svg`/`banner-waypoint.png`.
2. Add `WAYPOINT = 'waypoint'` to `app.constants.ts`.
3. Register Waypoint's metadata and `/apps/waypoint` route in `app.registry.ts`.
4. Update `cloudflare-worker.js` to inject OG tags for `/apps/waypoint` paths.

### Success Criteria
- [ ] Waypoint appears in the app switcher catalog.
- [ ] `/manifest-waypoint.json` loads successfully.
- [ ] Cloudflare worker injects correct OG meta tags for `/apps/waypoint`.

---

### Issue 2: Route, Placeholder Screen & Store Foundation Check

**Prerequisites:** None (parallel to Issue 1)

**Target PR Size:** ~250 lines (smaller if `src/store/` already exists)

**Files:**
- `src/routes/AppRoutes.tsx`
- `src/apps/waypoint/Waypoint.tsx`
- `src/store/index.ts`, `src/store/actions/globalActions.ts`, `src/store/listeners/createFirestoreCollectionListener.ts`, `src/store/utils/createOptimisticCollectionSlice.ts` (only if not already present from an earlier app — check before creating)

### Description
Wire up Waypoint's route to a placeholder screen so every subsequent issue has something real to render into, per the "route before any other UI work" rule. Verify the central Redux store foundation exists; build it only if it genuinely doesn't.

### Possible Approach
1. Check whether `src/store/` already exists (another app may have built it already, per `TECHNICAL.md`'s Client State Management note) — if so, skip straight to step 4.
2. If it doesn't exist: add `configureStore`/`RootState`/typed hooks, the central `user` slice, `resetAllState`, `createFirestoreCollectionListener`, and `createOptimisticCollectionSlice` to `src/store/`.
3. Wrap `App.tsx` in `<Provider store={store}>` if not already done.
4. Add `/apps/waypoint` to `AppRoutes.tsx`, rendering a minimal `Waypoint.tsx` placeholder (just a loading/coming-soon state — no auth gate or trip logic yet, that's Issue 3).

### Success Criteria
- [ ] `/apps/waypoint` is reachable and renders the placeholder without errors.
- [ ] Central store foundation exists and is used (confirmed either newly built here, or verified already present).
- [ ] No trip-specific types, fields, or logic were added in this issue — that starts in Issue 3.

---

### Issue 3: Trip Space — Create & View (My Trips)

**Prerequisites:** Issue 2

**Target PR Size:** ~400 lines

**Files:**
- `src/apps/waypoint/types.ts`
- `src/apps/waypoint/security.ts`
- `src/apps/waypoint/utils/roleGuards.ts`
- `src/apps/waypoint/store/slices/tripSlice.ts`
- `src/apps/waypoint/store/listeners/tripListeners.ts`
- `src/apps/waypoint/store/index.ts`, `src/apps/waypoint/store/selectors.ts`
- `src/apps/waypoint/components/CreateTripModal.tsx`
- `src/apps/waypoint/Waypoint.tsx`
- `firestore.rules`
- `scripts/seeds/waypoint.ts`

### Description
The first real vertical slice: define `TripSpace`/`TripMember`/`UserRole` (MVP fields only — no `destinationLabels`, `tags`, or `sharedAlbumUrl*`, all added by their own later issues), let a user create a trip with just a title and estimated dates, and see their trips listed. This is Create+Read for `TripSpace`.

### Possible Approach
1. Define `TripSpace` (`id`, `title`, `coverImageUrl`, `startDate`, `endDate`, `defaultCurrency`, `members`, `inviteCode`, `createdBy`, `createdAt`, `lastEditedAt`) and `TripMember` (`uid`, `role`, `joinedAt`) in `types.ts`, plus `UserRole`.
2. Write `firestore.rules` for `apps/waypoint/trips/{tripId}`: read/write gated on `request.auth.uid` being a key in `members`; creation sets `createdBy` to the caller and seeds `members` with that uid as `ADMIN`.
3. Build `tripSlice.ts` (holds the list of trips the user belongs to) and `tripListeners.ts` (a `where('members.' + uid + ...)`-style membership query — confirm the exact query shape against `TECHNICAL.md` before writing the index, since `members` is a map, not an array).
4. Build `CreateTripModal.tsx` (DreamerUI `Form`, no grouping needed — two fields) and wire it into `Waypoint.tsx`'s "My Trips" list view (cards showing title + date range only — no destination/tag badges yet).
5. Seed one sample trip in `scripts/seeds/waypoint.ts`.

### CRUD & Entry-Point Requirements
- [ ] Create: a trip is created with a title and estimated start/end dates; the creator becomes `ADMIN`.
- [ ] Read: the My Trips list renders every trip the user belongs to, reachable as soon as `/apps/waypoint` loads past the placeholder — not a component that exists but is never rendered anywhere.
- [ ] Update: not covered by this issue — see Issue 4.
- [ ] Delete: not covered by this issue — see Issue 4.

### Success Criteria
- [ ] `firestore.rules` updated and seed data added, per Security Rules Design Criteria #6.
- [ ] No fields beyond the MVP list above exist on `TripSpace` yet.

---

### Issue 4: Trip Edit & Archive

**Prerequisites:** Issue 3

**Target PR Size:** ~300 lines

**Files:**
- `src/apps/waypoint/types.ts`
- `src/apps/waypoint/components/EditTripModal.tsx`
- `src/apps/waypoint/Waypoint.tsx`
- `firestore.rules`

### Description
Editing a trip's title/dates/cover photo/currency after creation, and archiving one. This is also where "Changing Trip Dates" (`TECHNICAL.md` State Machine 4a) actually gets built — the batched shift of every existing event's/stay's timestamps when the trip's dates move.

### Possible Approach
1. Build `EditTripModal.tsx` (DreamerUI `Form`, same fields as create — `destinationLabels`/`tags` aren't in this form yet, those arrive with Issues 29/30).
2. Add `isArchived: boolean` (default `false`) to `TripSpace` — a soft delete, not a hard one; a genuine hard-delete (cascading through every subcollection) is deliberately out of scope here and would need its own dedicated design pass.
3. Implement the trip-dates-change batch: when `startDate`/`endDate` change, shift every existing event's `startAt`/`endAt` and every stay's `checkInAt`/`checkOutAt`/`plannedArrivalAt`/`plannedDepartureAt` by the same delta, in one atomic batch, per State Machine 4a.
4. Add Edit (Editor/Admin) and Archive (Admin-only) affordances to `Waypoint.tsx`'s trip header; add a "show archived" toggle to My Trips so archived trips aren't silently lost.
5. `firestore.rules`: general field updates open to `EDITOR`/`ADMIN`; `isArchived` write `ADMIN`-only.

### CRUD & Entry-Point Requirements
- [ ] Create: not applicable — this issue only modifies existing trips.
- [ ] Read: archived trips stay visible via an explicit toggle on My Trips, not silently hidden forever.
- [ ] Update: title/dates/cover photo/currency are all editable after creation, reachable from the trip header.
- [ ] Delete: implemented as archive (soft-delete) and reversible — a true hard-delete is explicitly out of scope, not silently assumed to be covered.

### Success Criteria
- [ ] Editing dates after events/stays already exist correctly shifts every affected timestamp by the same delta, preserving `dayIndex` — confirmed against State Machine 4a.
- [ ] Archiving is reversible (un-archive exists).
- [ ] `firestore.rules` updated.

---

### Issue 5: Join Request Flow

**Prerequisites:** Issue 3

**Target PR Size:** ~400 lines

**Files:**
- `src/apps/waypoint/types.ts`
- `src/apps/waypoint/store/slices/pendingRequestsSlice.ts`
- `src/apps/waypoint/store/actions/membershipActions.ts`
- `src/apps/waypoint/hooks/useMyPendingRequests.ts`
- `src/apps/waypoint/components/MyPendingTrips.tsx`
- `src/apps/waypoint/components/MembersSection.tsx`
- `src/apps/waypoint/components/PendingMembersPanel.tsx`
- `firestore.rules`

### Description
The full invite/pending-request flow per `TECHNICAL.md`'s flat-collection pattern: requesting to join, seeing your own pending requests, and an Admin approving/declining. Per Flow Completeness, all three sides ship together.

### Possible Approach
1. Add `TripJoinRequest` to `types.ts`; add the exact three-branch rules block from `TECHNICAL.md` for `apps/waypoint/pendingRequests/{requestId}` (composite ID `{uid}_{tripId}`).
2. Build `useMyPendingRequests.ts` (`where('uid', '==', myUid)`) — key its effect on a stable derived string, not array identity, and resolve `loading` to `false` immediately on zero results (Known Footguns).
3. Build `MyPendingTrips.tsx`, rendered by `Waypoint.tsx` in the My Trips view, with a follow-up fetch per result to resolve `tripId` to a trip title.
4. Build `MembersSection.tsx` (new tab, added to `Waypoint.tsx`'s trip shell for the first time in this issue) containing `PendingMembersPanel.tsx` (`where('tripId', '==', id)` query, visible to `ADMIN` only) with approve (role picker + atomic batch add-to-members/delete-request) and decline (delete request) actions in `membershipActions.ts`.
5. Wire "Request to Join" into the invite-link landing state.

### CRUD & Entry-Point Requirements
- [ ] Create: a user sends a join request by following an invite link, writing to their own `{uid}_{tripId}` doc.
- [ ] Read: both sides are covered — the requester sees their own pending requests (My Trips), and a trip Admin sees incoming requests for their own trip (Members tab) — both reachable, not just queryable.
- [ ] Update: not applicable — a request is never patched (`allow update: if false`), matching the skill's pending-requests pattern exactly.
- [ ] Delete: covered both ways — declining (Admin) and approving (which deletes the request as part of the atomic batch) both remove the doc. A requester-initiated cancel is not covered by this issue — needs its own follow-up if wanted.

### Success Criteria
- [ ] Sending a request, viewing it as the sender, viewing it as the trip's Admin, and resolving it (approve/decline) all ship in this one issue — Flow Completeness.
- [ ] Approval is a single atomic `writeBatch`, never two separate writes.
- [ ] A pending requester's read access is exactly their own request document (Security Rules Design Criteria #8) — verified against `trips/{tripId}`'s rule having no pending-related exception.
- [ ] `firestore.rules` updated; no manual index added for `pendingRequests` (a `collectionGroup` scope creeping back in would need one).

---

### Issue 6: Role Management

**Prerequisites:** Issue 5

**Target PR Size:** ~250 lines

**Files:**
- `src/apps/waypoint/components/MembersSection.tsx`
- `src/apps/waypoint/components/MemberRoleBadge.tsx`
- `src/apps/waypoint/store/actions/membershipActions.ts`
- `src/apps/waypoint/utils/roleGuards.ts`
- `firestore.rules`

### Description
Lets an Admin change another member's role (including promoting to Admin) or remove a member, from the roster already visible in `MembersSection`.

### Possible Approach
1. Add `changeRole`/`removeMember` to `membershipActions.ts`.
2. Add `canChangeRole`/`canRemoveMembers` to `roleGuards.ts` — both explicitly block a user from targeting their own uid, per State Machine 13.
3. Add role-change/remove affordances to `MembersSection.tsx`'s roster (inline per member, Admin-only), using `MemberRoleBadge.tsx`.
4. Update `firestore.rules` so role/removal writes on `trips/{tripId}.members` are Admin-only and reject a caller targeting their own uid.

### Success Criteria
- [ ] An Admin can promote another member to Admin, change any other role, or remove a member.
- [ ] No member, Admin included, can change their own role — enforced in both the rule and the UI guard.
- [ ] Removing a member revokes access immediately without touching their historical assignments (nothing to migrate, since those live on other entities' `assignedMemberIds`/`payerUid`, not on the member record).

---

### Issue 7: Before the Road Checklist

**Prerequisites:** Issue 3

**Target PR Size:** ~350 lines

**Files:**
- `src/apps/waypoint/types.ts`
- `src/apps/waypoint/store/slices/checklistSlice.ts`
- `src/apps/waypoint/components/ChecklistSection.tsx`
- `src/apps/waypoint/components/ChecklistItemFormModal.tsx`
- `src/ui/FormSection.tsx` (only if no earlier app has built this yet)
- `firestore.rules`

### Description
Create+Read for `ChecklistItem`, grouped by category via stacked `Disclosure`.

### Possible Approach
1. Add `ChecklistItem` (incl. `category: ChecklistCategory` with `'OTHER'`, `customCategoryLabel`, `assignedToUids`, `markedCompletedByUid`/`markedCompletedAt`) to `types.ts`.
2. Build `ChecklistItemFormModal.tsx` (DreamerUI `Form`, no Steps — title/category/assignees is a short flat list) with a text field for `customCategoryLabel` that only shows once `category` is `'OTHER'`.
3. Build `ChecklistSection.tsx` (new tab in `Waypoint.tsx`) using `FormSection.tsx` for the `Disclosure`-per-category grouping, plus the completion-progress bar.
4. `firestore.rules`: membership-based read; write open to `EDITOR`/`ADMIN`; `COMMENTER` may only toggle `isCompleted` on items assigned to them.

### CRUD & Entry-Point Requirements
- [ ] Create: a checklist item is added with title/category/assignees.
- [ ] Read: items render grouped by category (`Disclosure`), reachable via the Checklist tab.
- [ ] Update: toggling `isCompleted` is covered here, since it's core to the checklist's purpose — see Issue 8 for general field editing.
- [ ] Delete: not covered by this issue — see Issue 8.

### Success Criteria
- [ ] `firestore.rules` and seed data updated.
- [ ] The "assigned to me" filter and the multi-assignee (👤👤) display are both present, matching `UX.md`.

---

### Issue 8: Checklist Edit & Delete

**Prerequisites:** Issue 7

**Target PR Size:** ~250 lines

**Files:**
- `src/apps/waypoint/components/ChecklistItemFormModal.tsx`
- `src/apps/waypoint/components/ChecklistSection.tsx`
- `firestore.rules`

### Description
Editing an existing checklist item's fields, and removing one.

### Possible Approach
1. Extend `ChecklistItemFormModal.tsx` with an edit mode, pre-filled from the existing item.
2. Add edit/delete affordances per item in `ChecklistSection.tsx`, gated `EDITOR`/`ADMIN` (matching create).
3. Add a guarded delete confirmation, not a bare single-tap delete.
4. `firestore.rules`: update/delete open to `EDITOR`/`ADMIN` — confirm no change is actually needed if the collection's rule is already scoped that broadly.

### CRUD & Entry-Point Requirements
- [ ] Create/Read: not applicable — covered by Issue 7.
- [ ] Update: an item's title/category/assignees can be edited after creation, reachable per item.
- [ ] Delete: an item can be removed, with a guarded confirmation, reachable per item.

### Success Criteria
- [ ] Delete requires confirmation, not a single accidental tap.
- [ ] Progress bar and per-category counts recalculate correctly after an edit or delete.

---

### Issue 9: Day-by-Day Timeline Core

**Prerequisites:** Issue 3

**Target PR Size:** ~400 lines (candidate to split further if it runs long — see note)

**Files:**
- `src/apps/waypoint/types.ts`
- `src/apps/waypoint/store/slices/eventsSlice.ts`
- `src/apps/waypoint/components/TimelineSection.tsx`
- `src/apps/waypoint/components/EventCard.tsx`
- `src/apps/waypoint/components/EventFormModal.tsx`
- `src/apps/waypoint/components/MapNavigationButton.tsx`
- `src/apps/waypoint/utils/mapUrlHelpers.ts`
- `src/apps/waypoint/utils/dateUtils.ts`
- `firestore.rules`

### Description
Create+Read for `TimelineEvent`, MVP-scope fields only: `eventType`'s four-way split with each type's one quick field (`transitType` bare — no `transitDetails` sub-object yet, that's Issue 20), `mealType`, `settings`, or nothing for Free Time — plus day-tabbed grouping and 1-tap map navigation.

### Possible Approach
1. Add `TimelineEvent`, `EventType`, and minimal `EventDetails` variants to `types.ts` — `TravelEventDetails` here is just `{ transitType: TransitType }`, no `transitDetails`/`isAutoGenerated` yet.
2. Build `EventFormModal.tsx` as a two-step flow (local step-index state, no DreamerUI stepper): Step 1 (type/title/day/start time), Step 2 (the type's one quick field + location + assignees).
3. Build `mapUrlHelpers.ts` (platform-detected deep link, coordinates if available else a text query) and `MapNavigationButton.tsx`.
4. Build `TimelineSection.tsx`: day tabs including "All", `EventCard.tsx` per event, "+ Add Event" placed under the tabs (not after the list).
5. `firestore.rules`: membership read; `EDITOR`/`ADMIN` write for new events.

### CRUD & Entry-Point Requirements
- [ ] Create: an event is added via the two-step flow (type/title/day/time, then the type's quick field + location + assignees).
- [ ] Read: events render on the day-tabbed Timeline (incl. "All"), each with a working Navigate button — reachable directly, not a hidden component.
- [ ] Update: not covered by this issue — see Issue 10.
- [ ] Delete: not covered by this issue — see Issue 10.

### Success Criteria
- [ ] Navigate opens the correct native map app with coordinates when available, a text query otherwise — confirmed against the Navigate journey in `UX.md`.
- [ ] No `transitDetails`, `changeHistory`, `cuisines`, `menuLink`, or `isAutoGenerated` fields exist yet — those belong to Issues 13 and 20.
- [ ] `firestore.rules` and seed data updated.

---

### Issue 10: Timeline Event Edit & Delete

**Prerequisites:** Issue 9

**Target PR Size:** ~350 lines

**Files:**
- `src/apps/waypoint/components/EventFormModal.tsx`
- `src/apps/waypoint/components/EventCard.tsx`
- `src/apps/waypoint/components/TimelineSection.tsx`
- `firestore.rules`

### Description
Editing an existing event (same two-step flow, pre-filled) and removing one. This is a real prerequisite for Issue 13, not just a nice-to-have: Visible Itinerary Changes narrows *this* edit path once the trip has started, and has nothing to narrow until this issue exists.

### Possible Approach
1. Extend `EventFormModal.tsx` with an edit mode — same two-step flow, pre-filled from the existing event.
2. Add edit/delete affordances to `EventCard.tsx`, gated `EDITOR`/`ADMIN`.
3. Add a guarded delete confirmation.
4. `firestore.rules`: update/delete open to `EDITOR`/`ADMIN` for now — Issue 13 narrows this further (Admin-only once the trip has started), it doesn't replace it.

### CRUD & Entry-Point Requirements
- [ ] Create/Read: not applicable — covered by Issue 9.
- [ ] Update: an event's fields can be edited after creation, pre-filled into the same Steps flow used to create it.
- [ ] Delete: an event can be removed, with a guarded confirmation.

### Success Criteria
- [ ] Editing a multi-day event's span correctly updates `endDayIndex`.
- [ ] Delete requires confirmation.
- [ ] `firestore.rules` updated — documented as the rule Issue 13 will narrow, not replace.

---

### Issue 11: Stays

**Prerequisites:** Issue 9

**Target PR Size:** ~400 lines

**Files:**
- `src/apps/waypoint/types.ts`
- `src/apps/waypoint/store/slices/staysSlice.ts`
- `src/apps/waypoint/components/StaysSection.tsx`
- `src/apps/waypoint/components/StayCard.tsx`
- `src/apps/waypoint/components/StayFormModal.tsx`
- `src/apps/waypoint/components/TimelineSection.tsx` (adding the stay-banner strip)
- `src/apps/waypoint/store/selectors.ts` (Stay/Leg Segmentation derivation)
- `firestore.rules`

### Description
Create+Read for `Stay`. This is what actually satisfies the README's Multi-Destination Itineraries line, alongside Issue 9 — there's no separate "Leg" entity per `TECHNICAL.md`.

### Possible Approach
1. Add `Stay` to `types.ts` (`checkInAt`/`checkOutAt`/`checkInTimezone`, `plannedArrivalAt`/`plannedDepartureAt` defaulting from the official times at creation).
2. Build `StayFormModal.tsx` (flat form, no grouping) and `StaysSection.tsx` (new tab) with `StayCard.tsx`.
3. Add a `selectActiveStaysForDay(dayIndex)` selector implementing Stay/Leg Segmentation (matching `plannedArrivalAt`/`plannedDepartureAt` against the day, returning every match — a transition day can have more than one).
4. Render the resulting Stay banner(s) at the top of `TimelineSection.tsx` for the currently viewed day, stacking when there's more than one.
5. `firestore.rules`: same membership/`EDITOR`+`ADMIN` pattern as events.

### CRUD & Entry-Point Requirements
- [ ] Create: a stay is added with name/address/official check-in-out and planned arrival/departure.
- [ ] Read: stays render on the Stays tab, and the derived banner(s) render at the top of Timeline for the matching day(s) — reachable, not just computable.
- [ ] Update: not covered by this issue — see Issue 12.
- [ ] Delete: not covered by this issue — see Issue 12.

### Success Criteria
- [ ] A transition day (two overlapping Stays) renders both banners, not just one — verified against `TECHNICAL.md`'s explicit "not just one" note.
- [ ] `firestore.rules` and seed data updated.

---

### Issue 12: Stay Edit & Delete

**Prerequisites:** Issue 11

**Target PR Size:** ~300 lines

**Files:**
- `src/apps/waypoint/components/StayFormModal.tsx`
- `src/apps/waypoint/components/StayCard.tsx`
- `src/apps/waypoint/components/TimelineSection.tsx`
- `firestore.rules`

### Description
Editing an existing stay and removing one.

### Possible Approach
1. Extend `StayFormModal.tsx` with an edit mode, pre-filled.
2. Add edit/delete affordances to `StayCard.tsx`, gated `EDITOR`/`ADMIN`, with a guarded delete confirmation.
3. Verify `TimelineSection.tsx`'s stay banner correctly stops showing a deleted stay and reflects an edited one immediately.

### CRUD & Entry-Point Requirements
- [ ] Create/Read: not applicable — covered by Issue 11.
- [ ] Update: a stay's details (including planned vs. official times) can be edited after creation.
- [ ] Delete: a stay can be removed, with a guarded confirmation.

### Success Criteria
- [ ] Editing or deleting a stay is reflected on Timeline's banner without a page refresh.

---

### Issue 13: Visible Itinerary Changes

**Prerequisites:** Issue 6, Issue 10

**Target PR Size:** ~300 lines

**Files:**
- `src/apps/waypoint/types.ts`
- `src/apps/waypoint/components/EventCard.tsx`
- `src/apps/waypoint/components/ChangeBadge.tsx`
- `src/apps/waypoint/utils/roleGuards.ts`
- `firestore.rules`

### Description
Adds `changeHistory` to `TimelineEvent` and narrows Issue 10's edit path to Admin-only once the trip has started.

### Possible Approach
1. Add `EventFieldChange` (with its own `changedBy`/`changedAt`) and `EventChangeSnapshot` (`changes[]` plus denormalized `latestChangedBy`/`latestChangedAt`) to `types.ts`, and `changeHistory: EventChangeSnapshot[]` to `TimelineEvent`.
2. In Issue 10's event-update path, diff against the previous doc, build one `EventChangeSnapshot` covering every changed field, and append (never overwrite) — gated to only run once `now >= trip.startDate`.
3. Build `ChangeBadge.tsx` (latest entry shown, expandable to the full array) and render it on `EventCard.tsx`.
4. `firestore.rules`: narrow Issue 10's update/delete rule so it's `ADMIN`-only once `now >= trip.startDate`; creating new events (Issue 9) stays open to `EDITOR`s throughout.

### Success Criteria
- [ ] `changeHistory` accumulates only post-trip-start, and only ever appends.
- [ ] Editing an existing event post-start is rejected by `firestore.rules` for a non-Admin `EDITOR`.
- [ ] `ChangeBadge` reachable directly on each event card — no extra navigation needed.

---

### Issue 14: Expense Add & Totals

**Prerequisites:** Issue 3

**Target PR Size:** ~350 lines

**Files:**
- `src/apps/waypoint/types.ts`
- `src/apps/waypoint/store/slices/expensesSlice.ts`
- `src/apps/waypoint/components/ExpensesSection.tsx`
- `src/apps/waypoint/components/ExpenseFormModal.tsx`
- `src/apps/waypoint/store/selectors.ts` (totals rollup)
- `firestore.rules`

### Description
Create+Read for `TripExpense`, Add-only: title, amount-or-range, payer, day (or "Other"). Saved with `targetType: 'EVERYONE_CURRENT'` and a snapshot of current members by default — Split (Issue 15) is what lets that be reconsidered.

### Possible Approach
1. Add `TripExpense` to `types.ts` with the full field list from `TECHNICAL.md` (Add-relevant fields are populated by this issue; `splitAmounts` stays `null` until Issue 15 touches it, `targetType` defaults to `'EVERYONE_CURRENT'`).
2. Build `ExpenseFormModal.tsx`: title, amount (with a toggle to a min/max range instead), currency (defaulted from... note `defaultCurrency` may be `null` this early — fall back to a hardcoded default like `"USD"` if so, since Trip Space's currency-setting isn't built until Issue 4), payer, day.
3. Build `ExpensesSection.tsx` (new tab): day tabs incl. "All"/"Other", and a Totals block (Paid so far / Expected / combined Total, each a sum filtered by `status`, ranges summed as min/max).
4. `firestore.rules`: membership read; `EDITOR`/`ADMIN` write, `VIEWER` limited to their own `paidMemberStatus` toggle.

### CRUD & Entry-Point Requirements
- [ ] Create: an expense is added with title/amount-or-range/payer/day, defaulting to `EVERYONE_CURRENT` and an even split snapshot.
- [ ] Read: expenses render grouped by day (incl. "All"/"Other"), with the three Totals figures — reachable via the Expenses tab.
- [ ] Update: not covered by this issue — see Issue 16 for general editing; Issue 15's Split is a distinct, narrower update (target/split only).
- [ ] Delete: not covered by this issue — see Issue 16.

### Success Criteria
- [ ] An `EXPECTED` range expense correctly contributes to Expected/Total as a range, not a single number.
- [ ] No `targetType` other than `'EVERYONE_CURRENT'` is reachable from the UI yet — Split is a distinct, later issue.
- [ ] `firestore.rules` and seed data updated.

---

### Issue 15: Expense Split & Dues Summary

**Prerequisites:** Issue 14

**Target PR Size:** ~350 lines

**Files:**
- `src/apps/waypoint/components/ExpenseSplitModal.tsx`
- `src/apps/waypoint/components/ExpensesSection.tsx`
- `src/apps/waypoint/utils/splitCalculators.ts`
- `src/apps/waypoint/store/selectors.ts` (dues calculation)

### Description
The distinct Split action (per-expense target reconsideration) and the "who owes who" Dues Summary this makes possible — this is what satisfies the README's "assigned to everyone, specific members, or individuals" line.

### Possible Approach
1. Build `ExpenseSplitModal.tsx`: the four `ExpenseTargetType` options, member picker for `SPECIFIC_MEMBERS`, an auto-suggested even split shown immediately, adjustable per person into `splitAmounts` or resettable to `null`.
2. Build `splitCalculators.ts`: even-split math, and net-balance/debt-simplification for the Dues Summary — only over `status: 'PAID'` expenses with a resolved `amount` (never a range, never `EXPECTED`), and computing `EVERYONE_INCLUDING_FUTURE` live off current `trip.members` rather than a stored snapshot.
3. Add the Dues Summary block to `ExpensesSection.tsx`, above the expense list.
4. Wire "Split" onto each expense card, alongside the Add button already in `ExpensesSection.tsx`.

### CRUD & Entry-Point Requirements
- [ ] Create: not applicable — this issue only modifies existing expenses.
- [ ] Read: the Dues Summary is visible on the Expenses tab, above the expense list, reachable without opening an individual expense.
- [ ] Update: an expense's target type and per-person split amounts can be reconsidered via the Split action, reachable per expense card.
- [ ] Delete: not applicable to this issue.

### Success Criteria
- [ ] Everyone and Pick people are selectable and produce a correct even split by default (the older “just the payer” type is still read, never offered).
- [ ] Dues Summary excludes `EXPECTED`/range expenses from its calculation, and computes `EVERYONE_INCLUDING_FUTURE` live, not from a snapshot — both confirmed against State Machine 5.

---

### Issue 16: Expense Edit & Delete

**Prerequisites:** Issue 14

**Target PR Size:** ~300 lines

**Files:**
- `src/apps/waypoint/components/ExpenseFormModal.tsx`
- `src/apps/waypoint/components/ExpensesSection.tsx`
- `firestore.rules`

### Description
Editing an expense's title/amount/payer/day after creation, and removing one — deliberately not touching `targetType`/`splitAmounts`, which stay Issue 15's Split action.

### Possible Approach
1. Extend `ExpenseFormModal.tsx` with an edit mode, pre-filled, same fields as Add only.
2. Add edit/delete affordances per expense card, gated `EDITOR`/`ADMIN`, with a guarded delete confirmation.
3. Verify Totals and Dues Summary recalculate correctly after an edit or delete.

### CRUD & Entry-Point Requirements
- [ ] Create/Read: not applicable — covered by Issue 14.
- [ ] Update: title/amount/payer/day are editable after creation — target/split configuration stays exclusively Issue 15's Split action, not duplicated here.
- [ ] Delete: an expense can be removed, with a guarded confirmation.

### Success Criteria
- [ ] Totals and Dues Summary (if Issue 15 has landed) both recalculate correctly after an edit or delete.
- [ ] Delete requires confirmation.

---

## Next Steps Tier

### Issue 17: Comment & Proposal Workflow

**Prerequisites:** Issue 11, Issue 13, Issue 14

**Target PR Size:** ~400 lines

**Files:**
- `src/apps/waypoint/types.ts`
- `src/apps/waypoint/store/slices/commentsSlice.ts`
- `src/apps/waypoint/store/actions/proposalActions.ts`
- `src/apps/waypoint/components/ProposalReviewModal.tsx`
- `src/apps/waypoint/components/EventCard.tsx` (comment/proposal entry point)
- `firestore.rules`

### Description
Create+Read for `TripComment`, plus the proposal approve/decline action.

### Possible Approach
1. Add `TripComment`/`CommentTargetType`/`ProposalStatus` to `types.ts`.
2. Build a comment box on `EventCard.tsx` (Read: existing comments; Create: post one, or flag it as a proposal with a suggested field/value).
3. Build `ProposalReviewModal.tsx` and `proposalActions.ts` (atomic: apply the suggested change + set `APPROVED`, or just set `DECLINED`).
4. `firestore.rules`: posting covered by general membership; approving is `ADMIN`/`EDITOR`, but `ADMIN`-only once the trip has started for event-targeted proposals (reuses Issue 13's guard).

### CRUD & Entry-Point Requirements
- [ ] Create: a comment or proposal is posted, targeting an event/stay/expense/trip.
- [ ] Read: comments render wherever their target is shown — starting with `EventCard.tsx` in this issue, reachable directly on the card.
- [ ] Update: not applicable to a plain comment; a proposal's resolution (approve/decline) is itself the update this issue covers, via `proposalActions.ts`.
- [ ] Delete: not covered by this issue — see Issue 18.

### Success Criteria
- [ ] Approving an event-targeted proposal post-trip-start is rejected for a non-Admin Editor.
- [ ] `firestore.rules` updated.

---

### Issue 18: Delete Comment

**Prerequisites:** Issue 17

**Target PR Size:** ~200 lines

**Files:**
- `src/apps/waypoint/components/EventCard.tsx`
- `firestore.rules`

### Description
Removing a posted comment.

### Possible Approach
1. Add a delete affordance to each comment, visible to its author or an `ADMIN`, with a guarded confirmation.
2. `firestore.rules`: delete allowed for the comment's own `authorUid` or an `ADMIN`.

### CRUD & Entry-Point Requirements
- [ ] Create/Read/Update: not applicable — covered by Issue 17.
- [ ] Delete: a comment can be removed by its author or an Admin, with a guarded confirmation.

### Success Criteria
- [ ] `firestore.rules` updated; a non-author, non-Admin member cannot delete another member's comment.

---

### Issue 19: Active Trip HUD

**Prerequisites:** Issue 11

**Target PR Size:** ~300 lines

**Files:**
- `src/apps/waypoint/components/OverviewSection.tsx`
- `src/apps/waypoint/store/selectors.ts` (Active Now / Up Next derivation)

### Description
The Overview tab's live-mode state: Active Now / Up Next, derived from `startAt`/`endAt` against the current time.

### Possible Approach
1. Add `selectActiveEvent`/`selectUpNextEvent` selectors, using the Event Active Status Machine (`UPCOMING`/`ACTIVE`/`COMPLETED`).
2. Build the live-mode branch of `OverviewSection.tsx` (pre-trip branch, if not already stubbed, stays a simple placeholder until Issue 23).
3. Add `MapNavigationButton` to both HUD cards.

### Success Criteria
- [ ] Overview automatically shows the live HUD once `now >= trip.startDate`, and the pre-trip view otherwise.
- [ ] Active Now / Up Next update without a refresh as time passes.

---

### Issue 20: Transit Detail Cards

**Prerequisites:** Issue 9

**Target PR Size:** ~400 lines

**Files:**
- `src/apps/waypoint/types.ts`
- `src/apps/waypoint/components/TransitDetailsFields.tsx`
- `src/apps/waypoint/components/EventFormModal.tsx`
- `src/apps/waypoint/components/EventCard.tsx`

### Description
Adds the full `TransitDetails` union (per-type fields, `estimatedTravelTimeMs`) and `cuisines`/`menuLink` for Dining — the richer detail layer Issue 9 deliberately left out.

### Possible Approach
1. Add `TransitDetailsBase`, `PointToPointTransitDetails`, and all eight per-type variants to `types.ts`; add `transitDetails: TransitDetails | null` to `TravelEventDetails`; add `cuisines`/`menuLink` to `DiningEventDetails`.
2. Build `TransitDetailsFields.tsx` — a sub-form keyed by `transitType`, rendered inside `EventFormModal.tsx`'s Step 2 for Travel events, plus custom fields for `OTHER`.
3. Surface flight number / confirmation code / estimated travel time on `EventCard.tsx` for Travel events.

### Success Criteria
- [ ] Every `TransitType` has its correct predefined fields, matching `TECHNICAL.md`'s union exactly.
- [ ] `firestore.rules` needs no change (type/shape-only fields, per Security Rules Design Criteria #4) — confirmed, not just assumed.

---

### Issue 21: Live Travel Status

**Prerequisites:** Issue 3

**Target PR Size:** ~250 lines

**Files:**
- `src/apps/waypoint/hooks/useTravelStatus.ts`
- `src/apps/waypoint/components/TravelStatusPicker.tsx`
- `src/apps/waypoint/components/OverviewSection.tsx`
- `database.rules.json`

### Description
RTDB-backed, ephemeral status updates — deliberately outside Firestore/Redux.

### Possible Approach
1. Build `useTravelStatus.ts` (read/write `/waypointStatus/{tripId}/{uid}`), capped at 50 characters for `status`, optional `note`.
2. Build `TravelStatusPicker.tsx` as a popover/inline control, not a modal — the one named exception to the forms-in-modal default, per `UX.md`.
3. Add the collapsed status feed to `OverviewSection.tsx`'s live-mode HUD (Issue 19).
4. Add `database.rules.json` entries: writable only by the uid it belongs to, readable by any trip member, length-validated.

### Success Criteria
- [ ] Posting a status is a single lightweight interaction, not a full modal flow.
- [ ] `database.rules.json` enforces the 50-character cap and the self-only write rule.

---

### Issue 22: Shared Trip Album Link

**Prerequisites:** Issue 3

**Target PR Size:** ~250 lines

**Files:**
- `src/apps/waypoint/types.ts`
- `src/apps/waypoint/components/SharedAlbumLinkCard.tsx`
- `src/apps/waypoint/components/OverviewSection.tsx`
- `src/apps/waypoint/store/selectors.ts` (reminder visibility)
- `firestore.rules`

### Description
Adds `sharedAlbumUrl`/`sharedAlbumSetByUid`/`sharedAlbumSetAt` to `TripSpace`, plus the end-of-day/end-of-trip reminder banner.

### Possible Approach
1. Add the three fields to `TripSpace` in `types.ts`.
2. Build `SharedAlbumLinkCard.tsx` (set if unset by any member; change requires `EDITOR`/`ADMIN`) and place it on `OverviewSection.tsx`.
3. Add a `selectShouldShowAlbumReminder` selector (plain time-based check, no notification infra) and render the banner it drives.
4. `firestore.rules`: the any-member-if-unset / Editor-or-Admin-if-set write rule for these three fields specifically.

### Success Criteria
- [ ] Setting the link for the first time works for any member; changing an existing one is rejected for a `COMMENTER`/`VIEWER`.
- [ ] The reminder is a plain selector — no device tokens, no Cloud Function, confirmed against State Machine 8.

---

### Issue 23: Idea Board Core (Restaurant & Activity)

**Prerequisites:** Issue 3

**Target PR Size:** ~400 lines

**Files:**
- `src/apps/waypoint/types.ts`
- `src/apps/waypoint/store/slices/ideasSlice.ts`
- `src/apps/waypoint/components/IdeasSection.tsx`
- `src/apps/waypoint/components/IdeaCard.tsx`
- `src/apps/waypoint/components/IdeaFormModal.tsx`
- `src/apps/waypoint/components/IdeasOverview.tsx` (Overview's pre-trip Ideas card, and prominence toggle)
- `firestore.rules`

### Description
Create+Read for `TripIdea`, Restaurant and Activity types only (Stay ideas are Issue 25) — posting, voting, and the pre-trip-prominent / post-start-discoverable display split.

### Possible Approach
1. Add `TripIdea`, `IdeaType`, `IdeaDetailsBase`, `SingleOccasionIdeaDetails` (`suggestedDays`, `suggestedTimeBlocks`), `RestaurantIdeaDetails`, `ActivityIdeaDetails` to `types.ts`.
2. Build `IdeaFormModal.tsx` (fields branch by `ideaType`) and `IdeaCard.tsx` (vote count/button, link, Restaurant/Activity-specific chips).
3. Build `IdeasSection.tsx` (a desktop tab, and a nested screen reached from Overview on phones): type filter (Restaurant/Activity for now), voting wired to `voterUids` (a member can only toggle their own uid).
4. Build `IdeasOverview.tsx`: a prominent pre-trip card on Overview (top undecided ideas with inline voting, "Add an idea", "See all"), a quiet row once the trip starts, driven by `!hasTripStarted` (Idea Board Prominence, State Machine 10).
5. `firestore.rules`: read open to any member; create open to any member only before the trip starts; voting narrow (own uid only) and always open.

### CRUD & Entry-Point Requirements
- [ ] Create: a Restaurant or Activity idea is posted with its type-specific fields, and only before the trip starts.
- [ ] Read: ideas render on the Ideas screen (type-filtered), reachable from Overview before and after the trip starts; one already on the itinerary is clearly marked.
- [ ] Update: voting (`voterUids`) is covered here since it's core to the board's purpose — see Issue 24 for general field editing.
- [ ] Delete: not covered by this issue — see Issue 24.

### Success Criteria
- [ ] Overview shows a prominent pre-trip Ideas card (top ideas, inline voting, add) that becomes a quiet row after the trip starts.
- [ ] `firestore.rules` updated; the voting rule specifically rejects a member modifying another uid's presence in `voterUids`.

---

### Issue 24: Idea Edit & Delete (Restaurant & Activity)

**Prerequisites:** Issue 23

**Target PR Size:** ~250 lines

**Files:**
- `src/apps/waypoint/components/IdeaFormModal.tsx`
- `src/apps/waypoint/components/IdeaCard.tsx`
- `firestore.rules`

### Description
Editing a Restaurant/Activity idea's fields after posting, and removing one.

### Possible Approach
1. Extend `IdeaFormModal.tsx` with an edit mode, pre-filled.
2. Add edit/delete affordances to `IdeaCard.tsx`, gated to the idea's own `addedByUid` or `EDITOR`/`ADMIN`, with a guarded delete confirmation.

### CRUD & Entry-Point Requirements
- [ ] Create/Read: not applicable — covered by Issue 23.
- [ ] Update: an idea's fields are editable after posting by its author or an Editor/Admin — votes stay untouched by this action.
- [ ] Delete: an idea can be removed, with a guarded confirmation.

### Success Criteria
- [ ] Deleting an already-converted idea (`convertedToEntityId` set) is either blocked or clearly warns that the converted event/stay isn't affected — the two aren't re-linked.

---

### Issue 25: Stay Ideas & Stay Criteria

**Prerequisites:** Issue 23, Issue 11

**Target PR Size:** ~400 lines

**Files:**
- `src/apps/waypoint/types.ts`
- `src/apps/waypoint/store/slices/stayCriteriaSlice.ts`
- `src/apps/waypoint/components/StayCriteriaPanel.tsx`
- `src/apps/waypoint/components/IdeaCard.tsx`
- `src/apps/waypoint/components/IdeaFormModal.tsx`
- `src/apps/waypoint/store/selectors.ts` (grouping by location)
- `firestore.rules`

### Description
Adds the Stay `IdeaType`, `StayIdeaDetails`, and the shared `StayCriterion` list.

### Possible Approach
1. Add `StayIdeaDetails` (`location`, `matchedCriteriaIds`, `perks`) and `StayCriterion`/`StayCriterionTier` to `types.ts`.
2. Build `StayCriteriaPanel.tsx` (Editor/Admin-managed must-have/nice-to-have list).
3. Extend `IdeaFormModal.tsx`/`IdeaCard.tsx` for the Stay type: location tag, criteria multi-select from the shared list, free-form perks.
4. Add the `groupBy(ideaDetails.location)` selector for the Stay filter view in `IdeasSection.tsx`.
5. `firestore.rules`: `stayCriteria` read open to members, write `EDITOR`/`ADMIN`.

### CRUD & Entry-Point Requirements
- [ ] Create: a Stay idea is posted (location/criteria/perks), and a `StayCriterion` can be added to the shared list.
- [ ] Read: Stay ideas render grouped by location within the Stay filter; criteria render on `StayCriteriaPanel.tsx`.
- [ ] Update: not covered by this issue — see Issue 26.
- [ ] Delete: not covered by this issue — see Issue 26.

### Success Criteria
- [ ] Stay ideas group by location within the Stay filter.
- [ ] Criteria list is shared across the whole trip, not per-idea.
- [ ] `firestore.rules` and seed data updated.

---

### Issue 26: Stay Idea & Criterion Edit & Delete

**Prerequisites:** Issue 25

**Target PR Size:** ~300 lines

**Files:**
- `src/apps/waypoint/components/IdeaFormModal.tsx`
- `src/apps/waypoint/components/IdeaCard.tsx`
- `src/apps/waypoint/components/StayCriteriaPanel.tsx`
- `firestore.rules`

### Description
Editing/removing a Stay idea, and editing/removing a shared `StayCriterion`.

### Possible Approach
1. Extend the Stay branch of `IdeaFormModal.tsx`/`IdeaCard.tsx` with edit/delete, same permission pattern as Issue 24.
2. Add edit/delete to `StayCriteriaPanel.tsx`, gated `EDITOR`/`ADMIN`.
3. Removing a `StayCriterion` that's still referenced in some idea's `matchedCriteriaIds` — decide and implement: either strip the dangling reference on delete, or block deletion while referenced. Document whichever is chosen.

### CRUD & Entry-Point Requirements
- [ ] Create/Read: not applicable — covered by Issue 25.
- [ ] Update: both a Stay idea's fields and a criterion's label/tier are editable.
- [ ] Delete: both are removable, with guarded confirmation.

### Success Criteria
- [ ] Deleting a referenced `StayCriterion` behaves per whichever policy (strip vs. block) was chosen, not left undefined.

---

### Issue 27: Idea → Itinerary Conversion (Single)

**Prerequisites:** Issue 25, Issue 20

**Target PR Size:** ~350 lines

**Files:**
- `src/apps/waypoint/store/actions/ideaActions.ts`
- `src/apps/waypoint/components/IdeaCard.tsx`
- `src/apps/waypoint/components/EventFormModal.tsx` / `StayFormModal.tsx` (pre-fill support)

### Description
"Add to Itinerary" / "Select as Stay" — one atomic batch converting a single idea into a real `TimelineEvent` or `Stay`, pre-filling every known field.

### Possible Approach
1. Build `convertIdeaToEvent`/`convertIdeaToStay` in `ideaActions.ts`: create the target doc pre-filled from the idea's fields, set `convertedToEntityId` on the idea, both in one batch.
2. Add pre-fill support to `EventFormModal`/`StayFormModal` so they can open already populated, needing only day/time or check-in/out.
3. Wire the conversion buttons onto `IdeaCard.tsx`, following the same permission as creating that target type directly (`EDITOR`/`ADMIN`).

### Success Criteria
- [ ] Conversion is one atomic batch — the idea and the new entity can never end up out of sync.
- [ ] Restaurant/Activity `cuisines`/`settings` and Stay's fields all carry across correctly; `matchedCriteriaIds`/`perks` do *not* carry onto the created `Stay`.

---

### Issue 28: Batch Plan Itinerary from Ideas

**Prerequisites:** Issue 27

**Target PR Size:** ~350 lines

**Files:**
- `src/apps/waypoint/components/IdeasSection.tsx`
- `src/apps/waypoint/store/actions/ideaActions.ts`

### Description
The streamlined "select several winning ideas, schedule them all in one pass" flow, starting with Stay ideas first.

### Possible Approach
1. Add multi-select mode to `IdeasSection.tsx`.
2. Build the batch-assign UI: Stay first, then Restaurant/Activity, each pre-filled from `suggestedDays`/`suggestedTimeBlocks` and vote count, confirmed or adjusted one at a time — never auto-committed.
3. Reuse `ideaActions.ts`'s per-idea conversion under the hood, sequenced through the batch.

### Success Criteria
- [ ] Stay ideas are handled before Restaurant/Activity in the batch flow, matching the "everything else hangs off where you're staying" reasoning in `UX.md`.
- [ ] Every suggestion is a pre-fill the user confirms, never an automatic commit.

---

### Issue 29: My Trips Search, Filter & Sort

**Prerequisites:** Issue 3

**Target PR Size:** ~350 lines

**Files:**
- `src/apps/waypoint/types.ts`
- `src/apps/waypoint/Waypoint.tsx`
- `src/apps/waypoint/store/selectors.ts`

### Description
Adds `destinationLabels` to `TripSpace` and the search/filter/sort controls on My Trips.

### Possible Approach
1. Add `destinationLabels: string[]` to `TripSpace` (edit-only for now — no create-flow change).
2. Add search (name), filter (status: live/pending/past; destination), and sort (alphabetical/start/end date, each direction) to the My Trips list in `Waypoint.tsx`.
3. Add a small edit affordance for `destinationLabels` (deferred field, per Form Field Organization).

### Success Criteria
- [ ] Filtering by destination works against the new array field.
- [ ] `firestore.rules` needs no change (a new nullable/array field, per Security Rules Design Criteria #4) — confirmed.

---

### Issue 30: Trip Tags

**Prerequisites:** Issue 3

**Target PR Size:** ~250 lines

**Files:**
- `src/apps/waypoint/types.ts`
- `src/apps/waypoint/Waypoint.tsx`

### Description
Adds `tags` to `TripSpace`, displayed as its own line, separate from destination badges.

### Possible Approach
1. Add `tags: string[]` to `TripSpace`.
2. Add a tag-editing affordance and render tags on My Trips cards and the trip header, on their own line below/apart from destination badges — never merged into one row, per `UX.md`'s Design Principles.

### Success Criteria
- [ ] Tags render visually distinct from destination badges everywhere both appear.

---

### Issue 31: Auto-Suggested Transit Between Events

**Prerequisites:** Issue 20

**Target PR Size:** ~350 lines

**Files:**
- `src/apps/waypoint/types.ts`
- `src/apps/waypoint/store/actions/` (event-creation side effect)
- `src/apps/waypoint/components/EventFormModal.tsx`
- `src/apps/waypoint/components/EventCard.tsx`

### Description
Adds `isAutoGenerated` to `TravelEventDetails` and the propose-a-commute-leg behavior.

### Possible Approach
1. Add `isAutoGenerated: boolean` to `TravelEventDetails`.
2. On adding an event, check for a prior event that day (or lack thereof) and propose a `DRIVE` `TimelineEvent` with `isAutoGenerated: true` before/between as appropriate.
3. Give the user three explicit outcomes: customize it (`isAutoGenerated: false`), convert it straight to a `FREE_TIME` event, or delete it — all equally easy, per State Machine 14.
4. Render auto-generated legs visually thinner on `EventCard.tsx` where the platform allows it.

### Success Criteria
- [ ] Converting a proposed leg to Free Time is exactly as easy as accepting it — not a buried option behind delete-then-recreate.
- [ ] `isAutoGenerated` correctly flips to `false` once a user customizes the leg.

---

### Issue 32: Offline Support

**Prerequisites:** Issue 1, Issue 4, Issue 8, Issue 12, Issue 13, Issue 15, Issue 16

**Target PR Size:** ~300 lines

**Files:**
- `src/apps/waypoint/store/index.ts` (persistence config)
- `src/lib/firebase/firestore.ts` (offline persistence, if not already enabled centrally)

### Description
Trip data cached locally so it's viewable without signal.

### Possible Approach
1. Enable Firestore offline persistence if not already on centrally.
2. Verify Waypoint's existing listeners degrade gracefully (cached reads, queued writes) rather than erroring when offline.
3. Add a lightweight "offline" indicator somewhere in the trip shell header.

### Success Criteria
- [ ] Opening an already-loaded trip with no connection still renders its data.
- [ ] Writes made offline sync once connectivity returns, without duplicating.

---

### Issue 113: Adding an idea by hand, with Stay as a kind


**Prerequisites:** Issue 75
**Target PR Size:** ~200 lines
**Files:**
- `src/apps/waypoint/components/IdeaFormModal.tsx`
- `src/apps/waypoint/components/StayIdeaForm.tsx` (Issue 75's; its price question is reused)
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Every other form" (Idea: restyle, Stay kind added); board F.7 "Adding an idea by hand".

### Description
The drop field's `+` "Add by hand" opens a `FormSheet`: kind as icon pills (Food & drink, Activity, Stay), a name, `LinkAttachField` with its preview, and for a Stay the price question (one `MoneyInput`, "Total" | "A night" above it, the worked line as rows). "Add idea". The restyle ships to everyone; the Stay pill shows only with `easier-planning` open, like the rest of stay ideas.

### Possible Approach
1. A Stay writes Issue 75's `stay` shape through the same action as the stay idea form.

### CRUD & Entry-Point Requirements
- [ ] **Create:** an idea of each kind by hand.
- [ ] **Update:** Modify from an idea's details opens the same sheet.

### Success Criteria
- [ ] A stay idea added by hand shows in Stays with its nightly price.
- [ ] No new rules or fields beyond Issue 75's (checked). No seeds. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 114: An idea onto the plan through quick add


**Prerequisites:** Issue 74
**Target PR Size:** ~200 lines
**Files:**
- `src/apps/waypoint/components/IdeaToEventModal.tsx` (deleted inside the gate's reach; see below), `IdeaDetailsOverlay.tsx`, `IdeaCard.tsx`
- `src/apps/waypoint/components/QuickAdd.tsx` (Issue 56's; opened with a preset draft)
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Every other form" (Idea to event: redesign); board F.8 "An idea onto the plan", board 3.2 "Quick add".

### Description
"Add to the plan" on one idea opens quick add's drawer with its preview filled ("Dinner at Tacos Chiwas · Pick a day · 7:00 PM · Tacos Chiwas · Everyone"), the day chip pulsing once because it is the one missing answer, and "Pencil it in instead" under it. "Add" writes the event and marks the idea "On the plan · Thu 7:00 PM". Replaces the second form that retyped the idea.

### Possible Approach
1. Quick add takes a `presetDraft` (title, place, links, photo, kind, the meal time for food) built from the idea; nothing is retyped.
2. The save links the idea through today's `convertedToEntityId`; "Pencil it in instead" makes Issue 58's placeholder with the idea as its first option.
3. Behind `easier-planning`; outside, `IdeaToEventModal` stays until graduation removes it.

### CRUD & Entry-Point Requirements
- [ ] **Create:** an event or a pencilled-in spot from an idea's "Add to the plan".
- [ ] **Read:** the idea's "On the plan" line.

### Success Criteria
- [ ] The event carries the idea's title, place, links and photo; the idea stays with its votes.
- [ ] No rules, fields or seeds (checked). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

## Beyond Tier (Stretch Goals)

### Issue 33: Calendar Export

**Prerequisites:** Issue 9

**Target PR Size:** ~250 lines

**Files:** `src/apps/waypoint/utils/calendarExport.ts`, `src/apps/waypoint/components/TimelineSection.tsx`

### Description
Export the itinerary as a downloadable `.ics` file.

### Possible Approach
1. Build an ICS generator from the trip's `TimelineEvent` list.
2. Add an export button to `TimelineSection.tsx`.

### Success Criteria
- [ ] Exported file opens correctly in a standard calendar app with correct times/timezones.

---

### Issue 34: Google Maps Link Parser & Metadata

> **Status:** shipped ahead of the Idea Board (Issue 23), scoped to Places (New) type-ahead
> search on `EventFormModal`/`StayFormModal` instead of a pasted-link parser — see
> "Enrichment: place search and link previews" in TECHNICAL.md. Revisit for `IdeaFormModal`
> once Issue 23 lands.

**Prerequisites:** Issue 23

**Target PR Size:** ~350 lines

**Files:** `src/apps/waypoint/utils/googleMapsParser.ts`, `src/apps/waypoint/components/IdeaFormModal.tsx`

### Description
Paste a Google Maps link into an idea and auto-extract place name/photo/address.

### Possible Approach
1. Build a parser/fetch utility against a pasted Google Maps URL.
2. Wire it into `IdeaFormModal.tsx` as an optional quick-fill.

### Success Criteria
- [ ] Pasting a valid link correctly pre-fills title/address; an invalid link fails gracefully, not silently.

---

### Issue 35: General Booking Link Metadata

> **Status:** shipped ahead of the Idea Board (Issue 25), scoped to `TimelineEvent`
> (DINING/ACTIVITY) and `Stay` via `fetchLinkMetadata` instead of `IdeaCard` — see
> "Enrichment: place search and link previews" in TECHNICAL.md. Revisit for `IdeaCard`
> once Issue 25 lands.

**Prerequisites:** Issue 25

**Target PR Size:** ~300 lines

**Files:** `src/apps/waypoint/utils/linkMetadata.ts`, `src/apps/waypoint/components/IdeaCard.tsx`

### Description
Rich preview cards for hotel/activity booking links.

### Possible Approach
1. Build a link-preview fetch utility (title/image/description).
2. Render the preview on `IdeaCard.tsx` when `linkUrl` is set.

### Success Criteria
- [ ] A booking link renders a rich preview; a non-preview-able link falls back to the plain link display already in place.

---

### Issue 36: Printable Trip Summary

**Prerequisites:** Issue 9, Issue 11, Issue 7

**Target PR Size:** ~300 lines

**Files:** `src/apps/waypoint/components/PrintableSummary.tsx`

### Description
A clean, printable version of the itinerary.

### Possible Approach
1. Build a print-optimized layout pulling from events/stays/checklist.
2. Add a print/export entry point from `Waypoint.tsx`'s trip header.

### Success Criteria
- [ ] Print preview renders cleanly without app chrome (nav, tabs, buttons).

---

### Issue 37: Covered-By Toggle & Multi-Currency

**Prerequisites:** Issue 15

**Target PR Size:** ~400 lines

**Files:** `src/apps/waypoint/types.ts`, `src/apps/waypoint/components/ExpenseFormModal.tsx`, `src/apps/waypoint/components/ExpenseSplitModal.tsx`

### Description
Adds `isCoveredByOther`/`coveredByUid` (dropped from the MVP schema per `TECHNICAL.md`) and live currency conversion.

### Possible Approach
1. Add the two fields to `TripExpense`, plus a currency-conversion rate source.
2. Add the covered-by toggle to the expense forms and conversion display to totals when currencies mix.

### Success Criteria
- [ ] Totals correctly convert and combine mixed-currency expenses.
- [ ] `firestore.rules` needs no change (nullable fields, Criteria #4) — confirmed.

---

### Issue 38: Weather Forecast Integration

**Prerequisites:** Issue 9

**Target PR Size:** ~300 lines

**Files:** `src/apps/waypoint/utils/weatherApi.ts`, `src/apps/waypoint/components/TimelineSection.tsx`

### Description
Pull a weather forecast per day/leg from a weather API.

### Possible Approach
1. Build a weather-API client keyed by a day's Stay/event location.
2. Render forecast inline on `TimelineSection.tsx`'s day view.

### Success Criteria
- [x] Forecast renders per day without blocking the rest of the Timeline from loading if the API call fails.

---

### Issue 39: Daily Travel Effort Summary

**Prerequisites:** Issue 31

**Target PR Size:** ~300 lines

**Files:** `src/apps/waypoint/components/TimelineSection.tsx`, `src/apps/waypoint/store/selectors.ts`

### Description
The collapsible total-travel-time (and eventually broader effort) summary at the top of each day, explicitly deferred out of MVP/Next Steps per the earlier design discussion.

### Possible Approach
1. Add a `selectDailyTravelTime` selector summing `estimatedTravelTimeMs` across a day's transit legs.
2. Render as a collapsed entry at the top of `TimelineSection.tsx`'s day view, expandable to a full breakdown, with an icon reflecting the day's dominant transit method.

### Success Criteria
- [ ] Collapsed by default, expandable on tap — matches the "requires interaction to be fully visible" pattern already used for Overview's live-mode Ideas/Status row.
- [ ] Only counts legs with a resolved `estimatedTravelTimeMs`; doesn't error on legs missing one.
---

# The redesign (issues 40 onward)

**Where these issues point.** In every issue below, "PRODUCT", "UX", "TECHNICAL" and a board name (3.7, E.3, J.2) in a **Context** line mean the redesign's docs in [`redesign/`](redesign/): `redesign/PRODUCT.md`, `redesign/UX.md`, `redesign/TECHNICAL.md` and `redesign/canvas.md`. The app's own `PRODUCT.md`, `UX.md` and `TECHNICAL.md` describe what is built today, and each issue moves what it ships into them ("Docs current"). Issues on hold are in [`redesign/ISSUES-ON-HOLD.md`](redesign/ISSUES-ON-HOLD.md) and are never created from here.


These issues are appended to `src/apps/waypoint/ISSUES.md`. Numbering continues from the file's last issue (39), so each GitHub title reads `Waypoint 40: …` and never clashes with an earlier one.

**Docs these issues rely on.** They assume the docs PR that files them has folded these drafts into the app's docs:
- `redesign/PRODUCT.md` into `src/apps/waypoint/PRODUCT.md` (cited as **PRODUCT "section"**).
- `redesign/TECHNICAL.md` into `TECHNICAL.md` (cited as **TECHNICAL "section"**).
- `canvas.md`/`redesign/UX.md` into `UX.md` (cited as **board N.N, "title"**).

**Superseded issues.** These redesign issues replace the older, never-built issues 25 and 26 (stay ideas and criteria), 30 (trip tags), 31 (transit between events), 36 (printable summary) and 39 (daily travel effort, cut). The docs PR closes those as superseded.

**On hold (owner, Dec 4).** AI help with planning (94 to 101), several payers on one expense (103) and shared ↔ personal conversion are on hold. Their bodies moved unchanged to `redesign/ISSUES-ON-HOLD.md`, which `npm run issues:create` doesn't read, and their numbers stay reserved so nothing here is renumbered. No issue below needs one of them: every issue that leaned on a held one says what it does without it. `plan-with-me` is not registered.

**What gets created: 71 issues** (40 to 93, 102, 104 to 119). `npm run issues:create waypoint -- --dry-run` lists exactly these.

**Each issue adds only the fields, types and rules clauses it uses.** TECHNICAL documents every shape, but a field lands in `types.ts`, `constants.ts` and `firestore.rules` only in the issue whose screens or functions use it. An enum case and its `constants.ts` option list land together. Each gate is added to `src/lib/gates/gates.registry.ts` by the first issue that reads it, with its full entry.

**Every issue ends with the same two checks.** They are repeated verbatim as each issue's last two Success Criteria:
1. **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
2. **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

**Build order, with each step's gate and what lets the next one start.** A gate changes screens, never data or who can read it (TECHNICAL "Gates"). Money that everyone's Dues summary reads never depends on who is inside a gate.

| Step | Issues, in order | Gate | Next step starts when |
|---|---|---|---|
| 1. Fixes and money | 40 → 41 → 104 → 105; 106 → 107 → 117 | **None** (the close-out, the payer per row, estimates and every money form ship to everyone) | 41 and 105 are merged: the close-out is what everyone's totals read |
| 2. Start and Overview | 102 (icons, before 67); 42 → 43 → 44 → (45, 46) → 47 → 48 → 49 → 50 → 51 → 52 → 53; forms 116 → 109, 110, 111, 112 (needs 51), 115 (needs 47) | **`easier-planning`** (`testing`, registered by 42 or 102, whichever is first). Restyled forms ship to everyone; a gated control inside one shows only with the gate open | 42 and 47 are merged (the start flow and the trip so far that steps 3 and 3b build on) |
| 3. The fast itinerary | 54 → 55 → 56 → 57 → 58; 59 → 60 → 61; 62 → 63 → 64; 65; 66; 67; 68; 69; 70; 71; 72 | `easier-planning` | 56, 58 and 59 are merged (quick add, pencil in, the history batches) |
| 3b. Ideas, stays, from ideas to a plan | 73 → 74 → 75 → 76 → 77; 118 (needs 47, 48, 58, 59, 70, 74); 113 (needs 75); 114 (needs 74); 78 (tags, needs 42) | `easier-planning`; 118's push and its two trip fields are data and ungated | the MVP tier (steps 1 to 3) is on for the owner's next real trip |
| 4. Travel | 79 → 80 → 81 → 82 → 89 | `easier-planning`; entering your own travel is ungated, only the flight lookup is gated | 79 is merged (the Wallet card reads a person's way there and home) |
| 5. Places and travel between stops | 83 → 84 → 85 → 86 → 87 → 88; 108 (needs 79, 80, 85) | `easier-planning` | — |
| 6. The Wallet card | 90 → 91 → 92; 119 only once the owner has a Samsung partner account; 93 (album ask, ungated, here by order) | **`wallet-card`** (`everyone`, registered by 90) | — |
| 7. AI help with planning | on hold (`redesign/ISSUES-ON-HOLD.md`) | `plan-with-me`, not registered | the owner lifts the hold |

**How the tiers map to PRODUCT's Build Plan (redesign):** **MVP** is steps 1 to 3, **Next Steps** steps 3b to 5, **Beyond** step 6. The form audit's issues sit in the last section, "MVP: the form audit" (109 to 112 and 115 to 117), except 113 and 114, which end Next Steps; each is built in the step the table names. Within a tier, issues follow prerequisites, then PRODUCT's step order.

## MVP

### Issue 40: Fixes: the meal notice, a day's total on phones, the day filter, archived events out of What's new

**Prerequisites:** None
**Target PR Size:** ~200 lines
**Files:**
- `src/apps/waypoint/components/TimelineSection.tsx`
- `src/apps/waypoint/utils/missingMeals.ts`
- `src/apps/waypoint/components/ExpensesSection.tsx`
- `src/apps/waypoint/components/NotificationsIndicator.tsx` (What's new)
- `src/apps/waypoint/constants.ts`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Step 1: Fixes, In Detail"; board F.1 "The meal notice", board F.2 "Expenses: a day's total on its own line".

### Description
These are four small fixes, with no gate:
- **Meal notice.** "+ No lunch planned" becomes a soft notice line, "No lunch planned for Sat", with an "Add lunch" chip (rounded, with an icon). Two missing meals on one day share one line. It stays Editors-only.
- **Day total on phones.** In the Expenses day divider, the day's total sits on its own line below `sm`.
- **Day filter.** "Each day's total" (Paid, Expected, Total) also filters the rows. A day left empty says "Nothing paid yet this day" or "Nothing expected this day".
- **What's new.** Archived events leave the panel and its count.

### Possible Approach
1. `missingMeals.ts` already finds missing meals. Group them by day and render one line with a chip per meal, using `ActionRow`-style chips or `Button` `variant='tertiary'` with a lucide icon, never a text link.
2. Put the day divider's total under the label with `max-sm:` classes, and check a range ("$120–$180") at 320px.
3. The filter is a selector over the rows already loaded. No new state beyond the existing filter value.
4. In What's new's selector, filter out `isArchived` events.

### CRUD & Entry-Point Requirements
- [ ] **Read:** the notice shows on a day of the Timeline; the filtered rows show on the Expenses tab; What's new shows from the header bell.
- [ ] **Create:** "Add lunch" opens today's dining form at 12:30, as today.

### Success Criteria
- [ ] Zero, one and two missing meals render as PRODUCT states. The chip is never a text link.
- [ ] At 320, 360 and 390px a range total never squeezes the day label.
- [ ] Paid, Expected and Total filter the rows and show the empty lines.
- [ ] An archived event leaves What's new and its count; unarchiving brings it back within the window.
- [ ] No fields, types or rules added; `firestore.rules` unchanged (checked). Seeds unchanged (checked). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 41: Expected expenses close out at the end of their day


**Prerequisites:** None
**Target PR Size:** ~400 lines
**Files:**
- `src/apps/waypoint/types.ts` (`reopenedAt` on `TripExpense`, `PersonalExpense`)
- `src/apps/waypoint/utils/expenseCloseOut.ts` (new)
- `functions/src/apps/waypoint/expenseCloseOut.ts` (written by `npm run connections:vendor`, never by hand)
- `scripts/checks/serverCopies.ts` (a new entry: `src/apps/waypoint/utils/expenseCloseOut.ts` to that copy, its time import rewritten to `functions/src/notifications/zonedTime.ts`), `scripts/checks/waypointCloseOut.ts` (new, the case table; `check:waypoint-closeout` in `package.json`)
- `src/apps/waypoint/components/ExpensesSection.tsx`, `DuesSummary.tsx`, `MarkExpensePaidModal.tsx`
- `src/apps/waypoint/store/actions/expenseActions.ts`
- `functions/src/apps/waypoint/share/balances.ts`, `functions/src/apps/waypoint/share/adapter.ts`
- `functions/src/apps/waypoint/sendMorningPush.ts`, `functions/src/apps/waypoint/morningPushes.ts`
- `scripts/seeds/waypoint.ts`, `scripts/seeds/waypointScale.ts`
- `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "Expected expenses close out"; TECHNICAL "Data shapes: expected expenses close out" (why the state is derived and why `reopenedAt` must be stored); board E.1 "The Expenses tab", board E.2 "An expected expense closes out".

### Description
An expected expense, exact or a range, shared or personal, closes at midnight trip time at the end of its day. Its day is its own; failing that, its linked item's day; failing that, the trip's last day.

Once closed:
- It leaves every total.
- It shows folded as "2 closed · Show" in its day and "Closed · N" at the end.
- It offers "Enter what it really cost" (today's Mark paid sheet, the range as a hint, the amount box labelled "each" or "total" from the expense and saved in that basis) and "Put it back".
- A put-back before the trip ends closes again when the trip ends; after the trip, it never closes again.
- Early payments stay held and are named.
- A paid expense marked unpaid after its day reads Expected again, not closed.

The Admins' 8 AM push gains "Closed 2 expected expenses from yesterday: enter what they cost", and an expense's creator who is not an Admin gets "1 you added closed yesterday: what did it cost?" for theirs. An expected expense has no payer, so nobody is asked as its payer. There is no gate.

### Possible Approach
1. Add `reopenedAt: number | null` to both expense types. Every create writes `null`.
2. Write `getExpenseState(expense, { trip, linkedDayIndex }, now)` exactly as TECHNICAL states, using `zonedDateTimeToEpoch` from `utils/tripTime.ts`. The server copy is a `serverCopies.ts` entry, so `check:server-copies` (already in CI) fails when the two differ; `check:waypoint-closeout` runs a table of cases over it (no day, linked stay, put back before and after the end, marked unpaid after the close instant, a per-person range answered in "each", `ABSOLUTE` trip, no dates).
3. Route every total through it: the hero, day totals and filter, Per person, Group and Mine, and the Dues notice.
4. Re-render at the next close instant: `useNow` plus a timer to the soonest close instant, setting state in the timer callback only.
5. Actions:
   - `putExpenseBack` writes `reopenedAt: Date.now()` through `runHeldTransaction` (`store/actions/heldTransaction.ts`), so the row moves at once and a stalled listener can't show it closed again; its toast Undo writes at once and reverts (others see a put-back, so it is not deferred: `deferAction` is for an act whose Undo should keep others from seeing it).
   - Mark paid writes `reopenedAt: null`; its amount box carries the expense's basis ("each" when `isPerPerson`, else "total") and the write keeps `isPerPerson`.
   - Mark as unpaid (shared and personal) writes `reopenedAt: now` when `now` is at or past the close instant, else `null`.
   - An edit of the day or the link writes `reopenedAt: null`.
6. Server:
   - `balances.ts` and the `tripBalances` adapter skip closed expenses; bump `transformVersion`.
   - `sendMorningPush` adds the Admins' line and each non-Admin creator's line (`createdBy`) from `expenses where status == 'EXPECTED'`, filtered in memory, with no writes.
7. `fields.ts`: `reopenedAt` is `notUseful`.

### CRUD & Entry-Point Requirements
- [ ] **Read:** the closed rows and the "Closed · N" fold on the Expenses tab; a closed personal expense on Mine.
- [ ] **Update:** "Enter what it really cost" (becomes Paid) and "Put it back" (becomes Expected again) from a closed row's details, for `canChangeExpense` people; read-only for others.
- [ ] **Delete:** unchanged (the expense's own Delete).

### Success Criteria
- [ ] Each of the four states (Expected, Closed, Paid, Expected again) renders and counts as PRODUCT's table says, in every total view.
- [ ] `check:server-copies` fails when the server copy differs; `check:waypoint-closeout` passes its cases. `check:waypoint-held-lists` passes with the put-back added to the held lists.
- [ ] The morning push line names yesterday's count for Admins, and for a non-Admin creator their own count, and writes nothing; nobody is asked as a payer; `sendExpenseWrapUp` unchanged.
- [ ] Mark as unpaid after the close instant writes `reopenedAt: now` and the row reads Expected again (a `check:waypoint-closeout` case and a browser check).
- [ ] Mark paid's amount box reads "each" on a per-person expense and "total" otherwise, and a per-person amount is saved per person.
- [ ] `tripBalances` leaves closed expenses out.
- [ ] Flow: close (automatic) → seen on the row and, after Issue 45, in Needs you's Money row (deferred there) → resolved by Enter what it cost, Put it back or Delete (all here).
- [ ] `firestore.rules`: no new clause; `reopenedAt` passes the existing expense update branches. Emulator rows: owner, Editor, the author, a Viewer (refused), a non-member and signed out.
- [ ] Seed: two closed expected expenses (one with an early payment) and one put back on the main seed; 150 expected on the scale seed, half past their day.
- [ ] `reopenedAt` is read and written by this issue's code.
- [ ] TECHNICAL's close-out section and `fields.ts` updated. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 42: Starting a trip: where, dates that might change, a name, people by email, an album


**Prerequisites:** None
**Target PR Size:** ~350 lines
**Files:**
- `src/lib/gates/gates.registry.ts` (`easier-planning`)
- `src/apps/waypoint/components/StartTripFlow.tsx` (new)
- `src/apps/waypoint/components/CreateTripModal.tsx` (kept for the closed gate)
- `src/apps/waypoint/components/TripCard.tsx`, `TripDetailPage.tsx`
- `src/apps/waypoint/types.ts` (`areDatesTentative`)
- `src/apps/waypoint/store/actions/tripActions.ts`, `emailInviteActions.ts`
- `firestore.rules`
- `scripts/seeds/waypoint.ts`
- `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "Starting a trip", "Who sees the redesign: the gates"; TECHNICAL "Data shapes: starting a trip, inviting past co-travellers, members, album" (two commits: trip, then invitations); board N.1 "Starting a trip: five short questions", board T.1 "Trip settings".

### Description
Inside `easier-planning`, "New trip" on My Trips opens a `QuestionFlow` in a drawer:
1. "Where to?" (`CitySelect`, which sets the city and zone).
2. "When are you thinking?" (`Calendar mode='range'` with "Tap the first and last day", and the "These dates might change" switch).
3. "What should we call it?" (pre-filled).
4. "Who's coming?" ("Add by email" only here; "From your trips" is Issue 44).
5. "Got a shared album?"

Every step but the dates is skippable with `SkipQuestionButton`. The last step reads "Start the trip". With the switch on, the card and header read "dates not final", and trip settings gets "These are the dates" for Admins. Outside the gate, today's `CreateTripModal` stays.

### Possible Approach
1. Register `easier-planning` in `FEATURE_GATES` with the registry's full `FeatureGateEntry` shape: `id: 'easier-planning'`, `appId: 'waypoint'`, `label: 'Easier planning'`, a `description` of what someone kept out sees ("Someone kept out sees today's trip screens and forms…"), `defaultRollout: 'testing'`, `isServerEnforced: false`, `warning: null`. `check:gates` passes.
2. Build `StartTripFlow` with `QuestionFlow`, `CitySelect` and Dreamer UI `Calendar` (the A-List "Pick dates" pattern for a range that is its own question).
3. Commits: the first writes the trip, with `areDatesTentative` and `sharedAlbumUrl`, through today's create rule. The second writes `emailInvites` with role `EDITOR` (Members can change it). On failure, a toast with Try again; the trip stays.
4. `isContentUpdate` gains `areDatesTentative`.
5. `fields.ts`: `areDatesTentative` is `notUseful`.

### CRUD & Entry-Point Requirements
- [ ] **Create:** a trip with city, dates, name, album and email invitations from "New trip" on My Trips.
- [ ] **Read:** the new trip opens on Overview; the card shows "dates not final" when set; the invitations show on the invitee's My Trips (today's `MyEmailInvites`).
- [ ] **Update:** "These are the dates" in trip settings turns the switch off (Admins).

### Success Criteria
- [ ] Every step but the dates skips. With no city, the device zone applies and the name is "My trip".
- [ ] One email typed twice makes one invitation.
- [ ] The flow is reachable from My Trips with the gate open; with it closed, the old modal shows.
- [ ] Flow: invite sent (here) → seen by the invitee on My Trips (existing) → joined or declined (existing join; "Not for me" as a mark is Issue 44) → seen by the sender in Members (Issue 43).
- [ ] `firestore.rules`: `areDatesTentative` in `isContentUpdate`, with emulator rows for owner, Editor, Viewer (refused), non-member and signed out, against the base rules.
- [ ] Seed: `areDatesTentative: false` on every seeded trip; one trip with `true`.
- [ ] `areDatesTentative` and the gate are used by this issue.
- [ ] `docs/conventions/` unchanged (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 43: Members as a full screen, with requests to let in and invitations

**Prerequisites:** Issue 42
**Target PR Size:** ~350 lines
**Files:**
- `src/apps/waypoint/components/MembersScreen.tsx` (new, a `Subview`)
- `src/apps/waypoint/components/MemberSheet.tsx` (new)
- `src/apps/waypoint/components/MembersSection.tsx`, `PendingMembersPanel.tsx`, `AddMemberByEmailModal.tsx`
- `src/apps/waypoint/components/TripEntryPoints.tsx`
- `src/apps/waypoint/store/listeners/emailInviteListeners.ts`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Members"; board M.1 "Members, a full screen", board M.2 "A join request".

### Description
Inside the gate, Members is a full screen (`Subview`), opened from the doors row and the trip menu. It shows:
- **"Waiting to join"** cards with "Let in" (Admins); Decline is in the card's sheet.
- **"Invited"** rows (email invitations, with Remove in the row's sheet).
- **"Going"** rows (role; how they're getting there arrives with Issue 79), each opening a member sheet: role pills (Admins), Remove.
- **"Add people"** (the email step from Issue 42) and **"Share invite link"**.

Search appears from 8 people. Outside the gate, the drawer stays.

### Possible Approach
1. Reuse `PendingMembersPanel`'s approve and decline actions and `membershipActions.ts`'s role and remove actions. No new writes.
2. Read `emailInvites` for the trip through the existing listener.
3. Use `SearchInput` from `LIST_SEARCH_THRESHOLD`, and `LazyMount` for the scale trip's 120 members.

### CRUD & Entry-Point Requirements
- [ ] **Read:** members, requests and invitations on the Members screen from the doors row and the trip menu.
- [ ] **Update:** let in, decline, change role, through existing actions.
- [ ] **Delete:** remove a member, remove an invitation (existing rules).

### Success Criteria
- [ ] The one-member, many and 120-member states render as PRODUCT says.
- [ ] Only Admins see actions.
- [ ] Flow: a request is sent (existing) → seen here and, from Issue 46, as Waiting on's row → resolved here.
- [ ] `firestore.rules` unchanged (checked). Seeds unchanged (checked). No new fields.
- [ ] `docs/conventions/` unchanged (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 44: People from your earlier trips, invited without showing their email

**Prerequisites:** Issue 43
**Target PR Size:** ~400 lines
**Files:**
- `src/apps/waypoint/types.ts` (`TripUidInvite`, `TripEmailInvite.declinedAt`)
- `src/apps/waypoint/components/PeoplePicker.tsx` (new; used by `StartTripFlow` and Members' "Add people")
- `src/apps/waypoint/components/MyEmailInvites.tsx` (renders both kinds)
- `src/apps/waypoint/components/MembersScreen.tsx`
- `src/apps/waypoint/store/actions/uidInviteActions.ts` (new), `emailInviteActions.ts`
- `src/apps/waypoint/store/listeners/uidInviteListeners.ts` (new)
- `firestore.rules`, `firestore.indexes.json`
- `functions/src/apps/waypoint/deleteTrip.ts`
- `scripts/seeds/waypoint.ts`
- `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** TECHNICAL "Data shapes: starting a trip, inviting past co-travellers, members, album" (the derived list, the `@` rule); PRODUCT "Starting a trip" step 4; board N.1.

### Description
"Who's coming?" and Members' "Add people" gain **"From your trips"**:
- **Who is listed:** people you've shared a trip with, plus people you invited earlier, most recent trip first, as avatars with their names. Past 12, a search.
- **Picking:** each pick becomes an invitation to join as an Editor. The person sees it on My Trips and chooses Join or Not for me.
- **"Not for me"** marks the invitation declined, and the person is never offered to that inviter again.
- **No email is ever drawn.** A name containing `@` shows as "Someone from <trip>".

### Possible Approach
1. Derive the list on the device:
   - uids from `members` of the My Trips listener's trips (archived included);
   - plus the caller's non-declined `uidInvites`;
   - plus the caller's sent `emailInvites` (a new `where('invitedBy', '==', uid)` listener);
   - names and photos through `useUserInfo`.
2. `uidInvites/{tripId}_{uid}`: write in the second commit of the start flow, or from Members.
3. Rules, as TECHNICAL states:
   - create, read, update (`declinedAt` only, by the invitee) and delete;
   - `isTripUidInviteJoinValid` on the trip;
   - `emailInvites` gains the invitee's `declinedAt` update and the inviter's read.
4. Join commit: add self to `members` with role `EDITOR` and delete the invite in one batch.
5. Index: `uidInvites` (`uid` ASC, `declinedAt` ASC).
6. `deleteTrip` deletes the trip's `uidInvites`.
7. `fields.ts`: `TripUidInvite` and `declinedAt` are `never`.

### CRUD & Entry-Point Requirements
- [ ] **Create:** a uid invitation from the start flow's "From your trips" and from Members' "Add people".
- [ ] **Read:** the invitee sees it on My Trips; the sender sees it under Members' "Invited".
- [ ] **Update:** the invitee taps Not for me (`declinedAt`); email invitations get the same.
- [ ] **Delete:** Admins remove it from Members; joining consumes it.

### Success Criteria
- [ ] No screen renders `UserProfile.email` for a picked person (checked by searching the rendered DOM for the seeded emails).
- [ ] A declined person is no longer listed for that inviter.
- [ ] A person both picked and typed as an email becomes one invitation.
- [ ] Flow complete in this issue: send, see as sender, see as recipient, join, decline, remove.
- [ ] `firestore.rules`:
  - new `uidInvites` rules and the join branch;
  - the `emailInvites` widenings.
  - Emulator rows for owner, invitee, another member, a non-member and signed out, against the base rules, showing only the intended differences.
- [ ] `firestore.indexes.json` composite added; `check:indexes` passes.
- [ ] Seed: a pending `uidInvites` from the seed's other trip and one declined email invite.
- [ ] Every field added is used here.
- [ ] TECHNICAL's invitations section updated. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 45: Needs you: For you and Money, packing as one row, the close-out row


**Prerequisites:** Issue 42, Issue 41
**Target PR Size:** ~400 lines
**Files:**
- `src/apps/waypoint/components/NeedsYou.tsx` (new)
- `src/apps/waypoint/store/needsYouSelectors.ts` (new; `selectNeedsYou`, `selectPackingRow`)
- `src/apps/waypoint/components/OverviewSection.tsx`, `ChecklistOverview.tsx`, `PackingSuggestionsEntry.tsx`, `TravelPrompts.tsx`, `DuesSummary.tsx`
- `src/apps/waypoint/utils/packingSuggestions.ts`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Needs you" (For you order, Money, states); board 1.1 "Overview, the friend", board 1.1b "Overview, the planner", board 1.3 "Owed to you", board 1.7 "Packing: one row, one sheet".

### Description
Inside the gate, the top of Overview is Needs you, with two sections here:
- **For you**, in PRODUCT's order:
  - announcements;
  - to-dos due before an event (from Issue 51; until then, none);
  - way there or home;
  - other to-dos;
  - **packing as one row**: "Pack 4 things" with the items in its meta;
  - votes (from Issue 70);
  - the album (Issue 47);
  - the Wallet offer (Issue 90 adds the row; until then, none).

  ("What I'm up for" is on hold with AI planning help, so For you has no row for it.)

  Four rows show, then "See all N".
- **Money**: "Pay Alex $240" per person, "Owed to you · $120 from 3 people" as one row, and "What did 2 expenses cost?" for closed expected expenses, shown to the Admins (every closed one) and to an expense's creator (the ones they added), counting the person's own closed personal expenses too; never to anyone as an expense's payer, since an expected expense has none.

This replaces the pre-trip surfaces it absorbs (the checklist card, packing entry, travel prompts and dues card on Overview) inside the gate.

### Possible Approach
1. Write one selector, `selectNeedsYou(state, uid, now)`, over the listeners already open.
2. `selectPackingRow` folds the open Packing to-dos with no event and the undecided `getPackingSuggestions`.
3. Rows: the box ticks and the words open; a chevron opens.
4. "See all" opens a `DetailSheet`.

### CRUD & Entry-Point Requirements
- [ ] **Read:** Needs you at the top of Overview for every member.
- [ ] **Update:** ticking a to-do from its row (with Undo in a toast), using existing checklist actions.

### Success Criteria
- [ ] The zero ("You're all set" before the trip; not drawn live), one and many states render as PRODUCT says.
- [ ] Packing is never more than one row.
- [ ] The close-out row opens the Closed fold (from 4, Settle what closed once Issue 105 lands); it shows for an Admin and for the creator of a closed expense, and not for another Editor.
- [ ] Flow: the close-out from Issue 41 is now seen in Needs you.
- [ ] `firestore.rules` unchanged (checked). No fields. Seeds unchanged (checked).
- [ ] `docs/conventions/` unchanged (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 46: Waiting on (Admins) and Remind

**Prerequisites:** Issue 45
**Target PR Size:** ~350 lines
**Files:**
- `src/apps/waypoint/components/WaitingOnSheet.tsx` (new)
- `src/apps/waypoint/components/NeedsYou.tsx`, `DuesSummary.tsx`, `PaidBackSheet.tsx`
- `functions/src/apps/waypoint/remindWaypointMember.ts` (new)
- `functions/src/index.ts`
- `firestore.rules` (`remindLog`)
- `functions/src/apps/waypoint/deleteTrip.ts`
- `scripts/seeds/waypoint.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "Needs you" (Waiting on), "Remind"; TECHNICAL "Data shapes: checklist and the due-before-event push" (Remind and `remindLog`, from the earlier section); board 1.2 "Waiting on (sheet, money separate)", board 1.3.

### Description
Admins get a Waiting on section with three rows:
- **Join requests**, opening Members.
- **"Sat and Sun have nothing planned"** and **"2 still to decide"** (the second from Issue 58).
- **"4 people have things left"**, opening a person sheet with "Remind Jordan".

"Remind Jordan" also sits in a Dues pair sheet where Jordan owes you. Each sends one push through `sendBudgetedPush`, at most once per sender, person and day, after which every button reads "Reminded today".

### Possible Approach
1. Callable `remindWaypointMember({ tripId, targetUid, from: 'PEOPLE' | 'DUES' | 'TODO' })`:
   - who may send: an Admin, or a to-do's creator;
   - what is waiting is worked out on the server (travel, to-dos due within 7 days, money owed through `balances.ts`);
   - it writes `apps/waypoint/remindLog/{tripId}_{sender}_{target}_{day}` and returns `already-exists` on a repeat.
2. Rule: `remindLog` is readable by `senderUid == auth.uid`, with no client writes.
3. `deleteTrip` removes the trip's logs.

### CRUD & Entry-Point Requirements
- [ ] **Create:** a remind from the Waiting on person sheet and from a Dues pair sheet.
- [ ] **Read:** "Reminded today" on every Remind button for that person.

### Success Criteria
- [ ] One push per sender, person and day, from any of the places it is sent.
- [ ] The push copy names what is waiting.
- [ ] Money never appears in the people sheet.
- [ ] `firestore.rules`: `remindLog` read by its sender only. Emulator rows for sender, target, another member, non-member and signed out.
- [ ] Seed: one person with a missing way home and two due to-dos.
- [ ] Every field is used here.
- [ ] TECHNICAL's server surface updated. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 47: The trip so far, the doors row and the shared album in every phase

**Prerequisites:** Issue 45
**Target PR Size:** ~300 lines
**Files:**
- `src/apps/waypoint/components/TripSoFar.tsx` (new)
- `src/apps/waypoint/components/TripDoors.tsx` (new; Album as the fifth door)
- `src/apps/waypoint/components/OverviewSection.tsx`, `SharedAlbumSection.tsx`, `SharedAlbumLinkModal.tsx`, `DayWeather.tsx`
- `src/apps/waypoint/store/tripSoFarSelectors.ts` (new)
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "The trip so far", "The shared album"; board 1.1c "'The trip so far', and at 10 days", board 1.8 "The shared album: before, during and after".

### Description
- **The trip so far** (while planning):
  - Up to 5 days, one line a day ("Fri, Mar 12 · 4 things · 1 to decide").
  - From 6 days, a summary line, a strip of day tiles and at most three lines for days that need something, then "See all 10 days".
  - Never the word "plans" for one item.
- **The doors row** gains Album.
- **The shared album** shows in every phase as PRODUCT's table says:
  - an Admins' "Set up a shared album" row from 14 days before;
  - "Add today's photos" from 6 PM each live day;
  - "Add your photos" after.
- The weather card moves below the day.

### Possible Approach
1. `selectTripSoFar` counts events (outings once, errands included), placeholders as "to decide" (from Issue 58; 0 until then), and leaves out travel info, stays and rentals.
2. The album rows are derived from phase and the clock, and use today's `sharedAlbumUrl`/`isAlbumUpdate`.

### CRUD & Entry-Point Requirements
- [ ] **Read:** the trip so far on Overview before the trip; the Album door in the doors row.
- [ ] **Update:** set the album link from the Admins' row or the door (existing `isAlbumUpdate`).

### Success Criteria
- [ ] 4-day and 10-day trips render as board 1.1c.
- [ ] A tile opens its day.
- [ ] The zero state draws nothing.
- [ ] `firestore.rules` unchanged (checked). No new fields. Seeds unchanged (checked); the scale trip covers 14 days.
- [ ] `docs/conventions/` unchanged (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 48: A member's first landing


**Prerequisites:** Issue 45
**Target PR Size:** ~200 lines
**Files:**
- `src/apps/waypoint/components/WelcomeBlock.tsx` (new)
- `src/apps/waypoint/types.ts` (`TripMemberPrefs`)
- `src/apps/waypoint/store/actions/tripPrefsActions.ts` (new)
- `src/apps/waypoint/store/listeners/tripPrefsListeners.ts` (new)
- `firestore.rules` (private wildcard allows `tripPrefs`)
- `functions/src/apps/waypoint/deleteTrip.ts`
- `scripts/seeds/waypoint.ts`
- `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "A member's first landing"; TECHNICAL "Data shapes: starting a trip…" (the `tripPrefs` private document); board N.2 "A member's first landing" (each step's button is a 40-tall `Button` at natural width under its words, never a full-width bar; only the next step's is filled).

### Description
The first time a member opens a trip after joining, Overview leads with "Welcome, Jordan" and up to two rows:
- **Their travel:** "How are you getting there?", or "Alex added you to AS 612 · That's right / Change" once step 4 exists. Until then, the row opens today's travel prompt.
- **Ideas,** before the trip.

"Not now" closes it for good, on every device. On a live trip only the way home is asked.

### Possible Approach
1. Write the private document `apps/waypoint/tripPrefs/{uid}/trips/{tripId}` `{ tripId, welcomeClosedAt, updatedAt }`.
2. Add `tripPrefs` to the private wildcard rule's allowed collections.
3. The rows are derived.
4. `deleteTrip` deletes the members' docs for the trip.
5. Both step buttons are `Button` `size='md'` at natural width, left-aligned on the step's text column; the filled one moves to step 2 in place once step 1 is done, with no change of size.

### CRUD & Entry-Point Requirements
- [ ] **Create/Update:** "Not now" (or answering both rows) writes `welcomeClosedAt`.
- [ ] **Read:** the block on Overview for a member who hasn't closed it.

### Success Criteria
- [ ] The zero, one and two row states render.
- [ ] At 320 and 390px each step's button hugs its label (about 214 wide for "Add how I'm getting there" at 390), never spans the card, and its label never wraps.
- [ ] Closing on one device hides it on another.
- [ ] `firestore.rules`: `tripPrefs` owner-only. Emulator rows for owner, another member, non-member and signed out.
- [ ] Seed: one member with the block open, the rest closed.
- [ ] `welcomeClosedAt` is used here; nothing else is added to `tripPrefs` (the "up for" keys are on hold).
- [ ] `fields.ts`: `TripMemberPrefs` is `never`. TECHNICAL updated. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 49: The checklist: soonest first, done hidden, Mine, edit in place, add several

**Prerequisites:** Issue 42
**Target PR Size:** ~350 lines
**Files:**
- `src/apps/waypoint/components/ChecklistSection.tsx`, `ChecklistItemFormModal.tsx`
- `src/apps/waypoint/utils/checklistDue.ts`
- `src/apps/waypoint/utils/pasteList.ts` (new)
- `src/apps/waypoint/store/actions/checklistActions.ts`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "The checklist"; board 1.4 "The checklist", board 1.5 "A to-do's sheet", board 1.6 "Adding several to-dos".

### Description
- **Order:** one list, soonest first (overdue, today, dated, undated).
- **Done:** done items fold into "Done · 12".
- **Pills:** the category pills start with Mine.
- **Editing:** a tap opens the sheet already editable.
- **Adding several:** the add sheet stays open after Add, with "Added: Sunscreen, Hat" and Undo. Pasting several lines offers "Add 6 to-dos" and skips lines already on the list.
- **Size:** search from 8 rows; `LazyMount` at 250.

### Possible Approach
1. `pasteList.ts` is a pure splitter: bullets and boxes dropped, empty lines skipped, duplicates matched with `createOptionMatcher` from `@/utils/optionMatchUtils`, with no new normalizer.
2. Back-to-back adding keeps category, who and due in the sheet's own state.

### CRUD & Entry-Point Requirements
- [ ] **Create:** one or several to-dos from the add sheet; pasted lists.
- [ ] **Read:** the ordered list on the checklist tab.
- [ ] **Update:** edit in the sheet; tick with a short hold before collapsing.
- [ ] **Delete:** unchanged.

### Success Criteria
- [ ] PRODUCT's zero, one and many states.
- [ ] Paste with duplicates marks "Already on your list".
- [ ] `firestore.rules` unchanged (checked). No new fields. Seeds unchanged (checked).
- [ ] No second normalizer added (checked with grep). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 50: Custom checklist labels saved to the trip, renamed everywhere

**Prerequisites:** Issue 49
**Target PR Size:** ~300 lines
**Files:**
- `src/apps/waypoint/types.ts` (`TripSpace.checklistLabels`)
- `src/apps/waypoint/components/ChecklistItemFormModal.tsx`
- `functions/src/apps/waypoint/changeWaypointChecklistLabel.ts` (new)
- `functions/src/index.ts`
- `firestore.rules`
- `scripts/seeds/waypoint.ts`, `scripts/seeds/waypointScale.ts`
- `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/TECHNICAL.md`, `UX.md`

**Context:** TECHNICAL "Data shapes: checklist…" (saved labels); PRODUCT "The checklist" (custom labels stay as pills).

### Description
A custom label typed on a shared to-do is saved to the trip and offered as a pill to everyone. It can be renamed, which renames it everywhere, or removed, but only while unused. A private to-do's label is not saved (logged).

### Possible Approach
1. Add `checklistLabels: string[]` (default `[]`), appended in the shared add's batch through `isContentUpdate`.
2. Callable `changeWaypointChecklistLabel({ tripId, from, to })`: one transaction of at most 450 writes over the trip, its shared items and the members' private items; it refuses removal while the label is in use.

### CRUD & Entry-Point Requirements
- [ ] **Create:** a new label on a shared add.
- [ ] **Read:** the pills on the add sheet.
- [ ] **Update:** rename from the label pill's sheet.
- [ ] **Delete:** remove while unused.

### Success Criteria
- [ ] A rename reaches shared and private items.
- [ ] Over 450 writes is refused in words.
- [ ] `firestore.rules`: `checklistLabels` in `isContentUpdate`. Rows for Editor, Commenter (refused), non-member and signed out.
- [ ] Seed: a saved label "Gifts"; labels on the scale seed's 250 items.
- [ ] The field is used here. `fields.ts` decision recorded. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 51: To-dos due before an event

**Prerequisites:** Issue 49
**Target PR Size:** ~350 lines
**Files:**
- `src/apps/waypoint/types.ts` (`dueRule`, `eventRemovedAt`)
- `src/apps/waypoint/constants.ts`
- `src/apps/waypoint/components/ChecklistItemFormModal.tsx`, `ChecklistSection.tsx`, `NeedsYou.tsx`
- `src/apps/waypoint/utils/checklistDue.ts`
- `src/apps/waypoint/store/dueBeforeEventSelectors.ts` (new; `selectOpenDueBeforeEvent`)
- `functions/src/apps/waypoint/syncWaypointEventLinks.ts` (new trigger)
- `functions/src/index.ts`
- `functions/src/apps/waypoint/share/adapter.ts` (test only)
- `scripts/seeds/waypoint.ts`
- `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/TECHNICAL.md`, `PRODUCT.md`, `UX.md`

**Context:** PRODUCT "The checklist" (due before an event), "Needs you" (row 2); TECHNICAL "Data shapes: checklist and the due-before-event push" (the mirror trigger); board 1.5.

### Description
"Complete by" offers a day or "Before an event", searchable past 12 events. The to-do is due at the event's arrive-by, else its start. It moves when the event moves; if the event is archived or deleted it says "Event removed". These to-dos lead For you, with warning ink within 24 hours. "To do on Fri" keeps only to-dos with no event.

### Possible Approach
1. Add `dueRule` and `eventRemovedAt`. `completeByDayIndex` mirrors the event's day.
2. Trigger `syncWaypointEventLinks`, `onDocumentWritten` on events: it updates linked `BEFORE_EVENT` items on a day change, archive, unarchive or delete, in batches of at most 450, and writes nothing otherwise.
3. Older readers (the morning push, the adapter) keep reading `completeByDayIndex`.

### CRUD & Entry-Point Requirements
- [ ] **Create/Update:** set "Before an event" in the to-do sheet.
- [ ] **Read:** "Before ATV tour · Sat 7:45 AM" in the checklist and For you.

### Success Criteria
- [ ] Moving the event moves the due; archiving shows "Event removed" and keeps the last day.
- [ ] The trigger is idempotent and skips writes when nothing relevant changed.
- [ ] `firestore.rules`: no new clause (schema only within existing checklist branches; checked).
- [ ] Seed: a `BEFORE_EVENT` to-do on the main seed and one at 07:45 tomorrow on the live trip.
- [ ] Both fields are used here. `fields.ts`: `dueRule` `shared`, `eventRemovedAt` `notUseful`.
- [ ] TECHNICAL updated. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 52: The push for a to-do due before an event

**Prerequisites:** Issue 51
**Target PR Size:** ~300 lines
**Files:**
- `functions/src/apps/waypoint/sendEveningDuePush.ts` (new)
- `functions/src/apps/waypoint/sendMorningPush.ts`, `morningPushes.ts`, `tripPushes.ts`
- `functions/src/index.ts`
- `functions/src/emulator.ts`
- `src/apps/waypoint/TECHNICAL.md`
- `.claude/rules/waypoint.md` (pushes line)

**Context:** PRODUCT "A to-do due before an event is pushed"; TECHNICAL "Data shapes: checklist and the due-before-event push" (budget fit, the morning fallback, the before-8 AM gap).

### Description
This runs for everyone, with no gate:
- **Morning pushes,** from three days before the event, carry "Before ATV tour on Sat: Sign the ATV waiver", folded when there are several.
- **One push of its own at 18:00 trip time** the evening before, for to-dos still open: "Sign the ATV waiver before ATV tour tomorrow, 7:45 AM", folded per person.

Both go through `sendBudgetedPush`. Nothing is sent after the event starts.

### Possible Approach
1. `sendEveningDuePush` is an `onSchedule` every 30 minutes. It picks trips in their 18:00 half hour, claims `pushState/{tripId}.lastEveningDueDay` in a transaction, builds per-person lines and sends with `zone: trip.timezone`.
2. `sendMorningPush` adds lines for open `BEFORE_EVENT` items whose event is today to today+3 and hasn't started.
3. There is no per-uid verdict and no storage for the fallback: the next morning's lines recompute.

### CRUD & Entry-Point Requirements
- [ ] **Read:** the push opens the to-do (deep link `?todo=<id>`); this is the reachable surface.

### Success Criteria
- [ ] In the emulator with the live seed, the 18:00 run sends once per trip-day. A second run is a no-op.
- [ ] A person at three pushes that day is dropped, and the next morning's push carries the line.
- [ ] No push for a done to-do or after the event starts.
- [ ] `firestore.rules` unchanged (`pushState` is server-only; checked).
- [ ] Seed: the live trip's 07:45 to-do (Issue 51) exercises it.
- [ ] `lastEveningDueDay` is used here.
- [ ] TECHNICAL and the rules file's pushes line updated.
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 53: The live Overview and "Before you head out"


**Prerequisites:** Issue 51
**Target PR Size:** ~400 lines
**Files:**
- `src/apps/waypoint/components/LiveOverview.tsx` (new)
- `src/apps/waypoint/components/BeforeYouHeadOut.tsx` (new; the name Issues 86 and 87 extend)
- `src/apps/waypoint/utils/headsUp.ts` (new)
- `src/apps/waypoint/utils/weather.ts`
- `src/apps/waypoint/hooks/useTripWeather.ts`
- `src/apps/waypoint/utils/packingSuggestions.ts` (export thresholds)
- `src/apps/waypoint/components/OverviewSection.tsx`, `TodayAgenda.tsx`, `NowPill.tsx`
- `functions/src/apps/waypoint/headsUp.ts` (written by `npm run connections:vendor` from a new `scripts/checks/serverCopies.ts` entry)
- `functions/src/apps/waypoint/sendMorningPush.ts`
- `scripts/checks/waypointLive.ts` (new, `check:waypoint-live`)
- `scripts/seeds/waypoint.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "The live Overview", "Before you head out" (the line table, window, "For tomorrow", order and size; "Why it matters, and how much weight it gets"); TECHNICAL "Data shapes: the live Overview, 'Before you head out'…"; board L.1 "Today: the live Overview, morning…", board L.1b "Today, later…"; canvas's component table, "Before you head out [Waypoint]".

### Description
During the trip, Overview is about now:
- The title with "Day 3 of 4 · 81° and sunny".
- **Before you head out** leads, above now and next, until the viewer's first event of the day starts (owner: "Before you head out is important; its UI must show that"): lines 1 (to-dos), 3 (rain or storms by hour) and 4 (cold or hot), at most three, then "N more". It is a toned block (radius 20, never raised): `warning-tint` while it holds any urgent line, `secondary` while it holds only ordinary lines, and no block at all when there is nothing (never an empty row saying so). Once the first event starts it steps down below now and next as the `muted` quiet block, and an urgent line keeps its warning tone there. It becomes "For tomorrow" from 20:00, only when nothing is left today (the evening before Day 1, from 18:00). **Urgent lines** (worked out on read, never stored: an open to-do due before an event, a storm, and from Issue 87 "You won't be back at the stay") come first with the warning icon and give the heading the attention tone; rain, cold and heat are ordinary. A to-do line carries its own tick and **ticks in place** (`AppCheckbox` with a 40px hit area: the line strikes, folds after a moment with Undo in the toast, and the count under the heading moves), without opening the to-do.
- Now and next. Leave-by arrives with Issue 87.
- Rest of today, with every row opening what it names (a check-in opens the stay, a pick-up the rental).
- For you, Money and the weather.

The first line rides in the 8 AM push.

### Possible Approach
1. `useTripWeather` asks Open-Meteo for `hourly=temperature_2m,precipitation_probability,weather_code`, cached as today.
2. `buildHeadsUp` is pure, and its thresholds are imported from `packingSuggestions.ts`. The vendored server copy uses lines 1, 3 and 4.
3. `check:waypoint-live` runs a case table for each line and the window; `check:server-copies` keeps the server copy identical.
4. `buildHeadsUp` marks each line `isUrgent` (kinds `TODO_BEFORE_EVENT` and `STORM` here; `NOT_BACK_AT_STAY` joins in Issue 87). Ticking a to-do line writes through the checklist's existing toggle (a quick action: only its own tick waits on the write).
5. Its tone and position come from one pure reader, `getHeadsUpWeight(lines, firstEventStart, now)` → `{ position: 'LEAD' | 'BELOW', tone: 'WARNING' | 'SECONDARY' | 'MUTED' }`, with cases in the same check, so the block can never look like ordinary rows while it holds an urgent line. The tone is `WARNING` when any line has `isUrgent`; after the step down the block is `MUTED` but urgent lines keep their warning ink. Cases: a storm alone (warning), a to-do alone (warning), rain alone (secondary), an urgent line after the first event (below, muted, the line still warning), no lines (no block), 19:59 and 20:00 with nothing left, 20:30 with an event still on.

### CRUD & Entry-Point Requirements
- [ ] **Read:** the live Overview on any trip day; each line opens its to-do, event or weather sheet.

### Success Criteria
- [ ] The live seed shows a rain line at 60% and a to-do line.
- [ ] Zero lines draws no block, before or after the first event (never an empty row saying so).
- [ ] A storm line alone gives the block the warning tint; after the first event starts the block is muted and the storm line keeps its warning icon and ink.
- [ ] Ticking the waiver's line on the live seed marks the to-do done without leaving Overview, and the warning tone clears when it was the only urgent line.
- [ ] On the live seed at 7:00 AM the block sits above Next up in `warning-tint` (the waiver is due before the ATV tour); after 8:00 it sits below the Now row in `muted`; at 320px its header and rows never wrap past two lines; checked in dark too.
- [ ] "For tomorrow" appears from 20:00 only when nothing is left today (not at 20:30 while an evening event is still on), and from 18:00 the evening before Day 1; `getHeadsUpWeight` has a case for each.
- [ ] Rest of today's check-in and pick-up rows open the stay and rental.
- [ ] `check:waypoint-live` passes and fails when either copy drifts.
- [ ] `firestore.rules` unchanged (checked).
- [ ] Seed: the live trip's afternoon outdoor event at 60% rain.
- [ ] No stored fields.
- [ ] `docs/conventions/` unchanged (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 54: Your own thing on a live trip, and "I'm in"

**Prerequisites:** Issue 42
**Target PR Size:** ~300 lines
**Files:**
- `src/apps/waypoint/components/EventCard.tsx`, `EventAttendeeAvatars.tsx`, `EventFormModal.tsx`
- `src/apps/waypoint/store/actions/eventActions.ts`
- `src/apps/waypoint/utils/roleGuards.ts`
- `functions/src/apps/waypoint/rescheduleTripReminders.ts`
- `firestore.rules`
- `scripts/seeds/waypoint.ts`
- `src/apps/waypoint/TECHNICAL.md`, `PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Your own thing and 'I'm in'"; TECHNICAL "Data shapes: outings, 'I'm in', Other options" (two branches, both widened); board 5.4 "I'm in".

### Description
- **Your own thing.** Any member but a Viewer adds an event that is only theirs, before or during the trip. Its author and Admins may change it.
- **"I'm in" / "I'm out".** These on any event add or remove only the tapping member. The author sees "Sam is in" in What's new.
- **Reminders** follow the joiner.

### Possible Approach
1. Events create branch: a non-Viewer member, `createdBy == uid`, `SPECIFIC_MEMBERS`, `assignedMemberIds == [uid]`, kind in `ACTIVITY`, `DINING`, `FREE_TIME`, `OTHER`, `outingId == null`, safe link. Update and delete: the author (type and `createdBy` kept) or an Admin.
2. "I'm in" update branch: `hasOnly(['assignedMemberIds', 'lastEditedAt'])`, `SPECIFIC_MEMBERS` before and after, and the symmetric difference equals `[uid]`.
3. Reminders: `rescheduleTripReminders` already fires on update. Check that it reschedules on an `assignedMemberIds` change. The history trigger could do it, but this issue does it in the existing trigger, so it ships before history.

### CRUD & Entry-Point Requirements
- [ ] **Create:** "Just me" in the event form and quick add (later).
- [ ] **Read:** the event shows to everyone, with "only Jo".
- [ ] **Update:** "I'm in" / "I'm out" in event details; the author edits their own.
- [ ] **Delete:** the author or an Admin.

### Success Criteria
- [ ] A Commenter can add their own thing on a live trip but cannot edit another's event.
- [ ] A Viewer can tap "I'm in" (one key only).
- [ ] `firestore.rules`: two widening branches. Emulator rows for owner, author, another member, Viewer, non-member and signed out, against the base rules, showing only the intended differences.
- [ ] Seed: one own thing with one "I'm in" on the live trip.
- [ ] No new fields. TECHNICAL's rules section updated. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 55: Event kinds: Errand added, Other out of the picker

**Prerequisites:** Issue 54
**Target PR Size:** ~250 lines
**Files:**
- `src/apps/waypoint/types.ts` (`'ERRAND'`)
- `src/apps/waypoint/constants.ts` (`EVENT_TYPE_PICKER_OPTIONS`, icons; tracked-type lists unchanged for `ERRAND`)
- `src/apps/waypoint/components/EventFormModal.tsx`, `EventCard.tsx`
- `src/apps/waypoint/utils/eventBadge.ts`, `missingMeals.ts`
- `functions/src/apps/waypoint/share/adapter.ts`
- `firestore.rules` (own-thing kinds)
- `scripts/seeds/waypoint.ts`
- `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "Event kinds"; TECHNICAL "Data shapes: events…" (`eventType` row); board 3.5 "The add menu and the kind picker".

### Description
The picker offers Activity, Food & drink, Errand, Free time and Travel, with "Several stops? Make it an outing" under it.

An Errand:
- defaults to just the adder (their own thing);
- has no "No expense yet" tab, booking question, meal watch, attire or weather chip;
- doesn't make a day count as planned;
- counts as 30 minutes for gap checks.

`OTHER` leaves the picker; old ones keep it and can be changed.

### Possible Approach
1. Add `ERRAND` to `EventType` and to the picker list (not to the tracked-type lists).
2. Add `ERRAND` to the own-thing create branch's kinds.
3. Picker default for Errand: `SPECIFIC_MEMBERS` with `[uid]`.

### CRUD & Entry-Point Requirements
- [ ] **Create:** an Errand from the kind picker.
- [ ] **Read:** on the route with its icon.
- [ ] **Update:** change kind in the form (an old Other included).
- [ ] **Delete:** unchanged.

### Success Criteria
- [ ] A day with only errands still shows as empty.
- [ ] Old `OTHER` events render "Other" with a neutral icon.
- [ ] `firestore.rules`: own-thing kinds gain `ERRAND`; emulator rows for a Commenter creating an errand.
- [ ] Seed: an errand.
- [ ] Every addition is used here. `fields.ts` unchanged for the kind (checked). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 56: Quick add by typing, with parts of day and untimed events

**Prerequisites:** Issue 55
**Target PR Size:** ~400 lines
**Files:**
- `src/apps/waypoint/components/QuickAdd.tsx` (new)
- `src/apps/waypoint/utils/quickAddReader.ts` (new)
- `src/apps/waypoint/types.ts` (`partOfDay`)
- `src/apps/waypoint/constants.ts` (`PART_OF_DAY_SORT_TIME`)
- `src/apps/waypoint/components/TimelineSection.tsx`, `NowPill.tsx`, `TodayAgenda.tsx`
- `src/apps/waypoint/utils/tripTime.ts`, `itineraryMarkdown.ts`
- `functions/src/apps/waypoint/rescheduleTripReminders.ts`, `sendMorningPush.ts`, `findFirstActivityAt.ts`, `share/adapter.ts`
- `scripts/seeds/waypoint.ts`
- `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "Quick add"; TECHNICAL "Data shapes: events…" (`partOfDay`, the untimed-events reader audit); board 3.2 "Quick add".

### Description
A field at the top of the Timeline reads "dinner Fri 7 Pizzeria Bianco" or "lunch sat" with plain code. Its help line says "Read on your device, no AI".

Before anything lands, a preview line per event shows its chips, plus "Save as an idea instead". Several lines split into several events. Saving gives a toast with Undo.

A part of day is kept as words, never turned into a clock time. An event with a day and no time shows under "Not timed yet". Every save path writes the same shape, today's event form included (it stays for people outside `easier-planning`): setting a time there clears `partOfDay`.

### Possible Approach
1. Write `quickAddReader.ts`, which is pure:
   - days and times through `parseNaturalDate` from `@/utils/naturalDateUtils`;
   - kinds from PRODUCT's word lists;
   - places through `src/lib/places/placesApi.ts`;
   - Google Maps links through `src/utils/mapUrlUtils.ts`.
2. Run the audit first: `grep -rn "startTime" src/apps/waypoint functions/src/apps/waypoint`. Make every reader null-safe, and sort with `PART_OF_DAY_SORT_TIME`.
3. Role rules: Editors before the trip, Admins live, own-thing lines for any non-Viewer (existing rules).
4. "Pencil it in instead" arrives with Issue 58.

### CRUD & Entry-Point Requirements
- [ ] **Create:** events from the quick add field on the Timeline.
- [ ] **Read:** the route at the part of day's time showing the word; "Not timed yet" at the top of the day.
- [ ] **Update/Delete:** existing details.

### Success Criteria
- [ ] PRODUCT's reading examples pass as cases in a check script (`check:waypoint-quickadd`).
- [ ] No part of day ever becomes a clock time in storage.
- [ ] Old form on new shape: today's event form (outside the gate) setting a time on a part-of-day event clears `partOfDay` and the stop shows the time (emulator write and a browser check).
- [ ] Untimed events don't break reminders, the morning push, the Now pill or the adapter.
- [ ] `firestore.rules` unchanged (schema only; checked).
- [ ] Seed: a part-of-day event and a not-timed event.
- [ ] `partOfDay` is used here. `fields.ts`: `partOfDay` `shared`.
- [ ] TECHNICAL updated. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 57: Quick add by voice, and a field that grows


**Prerequisites:** Issue 56
**Target PR Size:** ~200 lines
**Files:**
- `src/apps/waypoint/components/QuickAdd.tsx`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Quick add" (mic, growing field); `CLAUDE.md` "Voice for any app…" and the pattern index's "speaking into a text box … is `DictationField` over `useDictation`" (added since November; Pepper's change box is its first use); board 3.2.

### Description
- **The field grows.** On a phone it opens as a drawer whose box grows up to about eight lines, then scrolls; it never scrolls sideways.
- **A mic** fills it: while the person speaks a live `VoiceWave` shows (no words as they come in), then the words land in the box after what is typed, caret at the end, to read, fix and send; they are never sent by themselves. It is hidden where the browser can't listen.

### Possible Approach
1. The box is `DictationField` (`@/components/DictationField`) over `useDictation` (`@/hooks/useDictation`), which already grows with `useGrowingTextarea`, shows the mic whenever the box is idle, and handles a blocked microphone through `MicrophoneAccess`. No Waypoint code calls `useSpeechCommands` (that is command voice, not dictation).
2. Waypoint passes only its placeholder and, optionally, name hints (`buildNameHints` from the trip's place and event titles; never member names or emails, the `exclude` refusing anything private).

### CRUD & Entry-Point Requirements
- [ ] **Create:** a spoken line lands in the field, then the preview from Issue 56.

### Success Criteria
- [ ] A long link wraps at 320px.
- [ ] The mic is hidden without speech support.
- [ ] `check:pinch-voice` still passes (no Waypoint words reach `src/lib/speech` or the shared hooks).
- [ ] Dictated words never send the line on their own; a tap on Add does.
- [ ] No rules, fields or seeds (checked). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 58: Pencilled in: placeholders and "Find a place" by search


**Prerequisites:** Issue 56
**Target PR Size:** ~400 lines
**Files:**
- `src/apps/waypoint/types.ts` (`isPlaceholder`, `placeholderArea`)
- `src/apps/waypoint/components/PencilInFlow.tsx` (new), `FindPlaceSheet.tsx` (new)
- `src/apps/waypoint/components/TimelineSection.tsx`, `EventCard.tsx`, `NowPill.tsx`
- `src/apps/waypoint/utils/quickAddReader.ts`, `missingMeals.ts`
- `src/apps/waypoint/utils/eventTitle.ts` (new, `formatEventTitle`)
- `src/apps/waypoint/store/actions/eventActions.ts`
- `functions/src/apps/waypoint/rescheduleTripReminders.ts`, `sendMorningPush.ts`, `share/adapter.ts`
- `scripts/seeds/waypoint.ts`
- `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "Pencilled in (placeholders…)"; TECHNICAL "Data shapes: events…" (`isPlaceholder`, `placeholderArea`); board 3.3 "Pencil in (was 'Hold a spot')", board 3.4 "A pencilled-in stop's sheet: Find a place".

### Description
"Pencil in · A time now, the place later" asks What? and When? (a part of day or "Pick a time"; a meal needs neither).

Quick add reads "dinner fri", "something sat afternoon" and "dinner somewhere downtown fri 7" as placeholders, and its preview gains "Pencil it in instead".

On the route a placeholder is a hollow, dashed stop with "Find a place". Find a place searches near the area, and under the search offers **"From your ideas"** (the top ideas not yet on the plan that fit, food ideas for a meal, at most three, by votes, through the same `offerIdeasForDay` helper as Issue 65's "Fill Sat"); picking a place or an idea decides it in place, keeping the same id (an idea is marked "On the plan" through its `convertedToEntityId`). "Suggest some" (held issue 98) is on hold, so the sheet is search and ideas only.

A placeholder:
- sends no reminder;
- counts as a planned meal;
- appears in the planner's morning line "Still to decide today" and as Waiting on's "2 still to decide";
- reads "Dinner (to decide)" in old views and the adapter.

### Possible Approach
1. Add `isPlaceholder` and `placeholderArea`. The save action clears place fields while it is true.
2. Deciding is one update: place fields set, `isPlaceholder: false`, area cleared. Every save path does it through the same writer, today's event form included (outside the gate a place picked there decides the spot).
3. Removing a placeholder, by delete or undo, clears `convertedToEntityId` on the ideas linked to its options (`EventOption.ideaId`, once Issue 70 adds options) in the same batch, so they return to undecided.
4. `formatEventTitle` adds " (to decide)" for old views.

### CRUD & Entry-Point Requirements
- [ ] **Create:** from the add menu's "Pencil something in", the meal notice's "Pencil in lunch" and quick add.
- [ ] **Read:** the dashed stop on the route; "to decide" on the trip so far and Waiting on.
- [ ] **Update:** decide by Find a place search; change its time.
- [ ] **Delete:** existing.

### Success Criteria
- [ ] Decided keeps id, attendees, links, to-dos and expenses, whether by a search result or an idea from "From your ideas".
- [ ] No reminder is scheduled for a placeholder.
- [ ] Old form on new shape: a place picked in today's event form (outside the gate) sets `isPlaceholder: false` and clears `placeholderArea` (emulator write and a browser check).
- [ ] Deleting or undoing a placeholder whose options came from ideas puts those ideas back to undecided.
- [ ] Drive paths skip it (from Issue 85).
- [ ] `firestore.rules` unchanged (schema only; checked).
- [ ] Seed: a dinner placeholder with an area.
- [ ] Both fields are used here. `fields.ts`: `isPlaceholder` `shared`, `placeholderArea` `notUseful`.
- [ ] TECHNICAL and adapter mapping updated; `transformVersion` bumped. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 59: Trip History with milestones and named versions


**Prerequisites:** Issue 42
**Target PR Size:** ~400 lines
**Files:**
- `functions/src/apps/waypoint/history/recordWaypointTripChange.ts` (new)
- `functions/src/apps/waypoint/history/planAt.ts` (written by `npm run connections:vendor`)
- `functions/src/index.ts`
- `src/apps/waypoint/types.ts` (`TripHistoryEntry`, `TripVersion`, `history*` event fields)
- `src/apps/waypoint/utils/planAt.ts`, `historyRows.ts` (new)
- `src/apps/waypoint/components/HistoryScreen.tsx` (new), `HistoryRowSheet.tsx` (new)
- `src/apps/waypoint/store/listeners/historyListeners.ts` (new)
- `firestore.rules`
- `functions/src/apps/waypoint/deleteTrip.ts`
- `scripts/checks/serverCopies.ts` (a new entry for `planAt`), `scripts/checks/waypointPlanAt.ts` (new, the case table; `check:waypoint-planat` in `package.json`)
- `scripts/seeds/waypoint.ts`, `scripts/seeds/waypointScale.ts`
- `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "Trip History"; TECHNICAL "Data shapes: Trip History, undo and put it back, restore" (trigger, tracked fields, one row per batch, versions, derived milestones); board 3.10 "History: milestones stand out", board 3.10b "Naming a version".

### Description
"History" in the trip menu lists changes to events, travel info, stays and rentals, newest first and grouped by day:
- Milestones ("Before the trip started", "Morning of Day N") and named versions stand out as markers.
- Batches show as one row.
- A row opens a sheet; Undo arrives in Issue 60.
- Admins "Save this version" with a name.

The trigger runs for everyone.

### Possible Approach
1. The trigger is `onDocumentWrittenWithAuthContext` on `trips/{tripId}/{events|stays|rentals}/{id}`; `travelInfo` joins in Issue 79.
   - It writes `history/{cloudEventId}`.
   - It skips service-account writes.
   - It skips writes that change only untracked fields.
   - It copies `historyBatchId`, `historyBatchKind` and `historyRelatedId` from the written document.
2. Event actions write `history*: null` on a single change.
3. Versions: Admins create `NAMED`.
4. `planAt`'s server copy is a `serverCopies.ts` entry (`check:server-copies` fails on drift); `check:waypoint-planat` runs its cases. The history batch kinds are `SHIFT`, `SELECTION`, `IDEAS_TO_PLAN`, `RESTORE`, `SHIFT_DATES`, `UNDO`, `REDO` (`PLAN_WITH_ME` waits with the hold, so it is not in the union).
5. History pages a week at a time with `LazyMount`.

### CRUD & Entry-Point Requirements
- [ ] **Create:** entries by the trigger; named versions by Admins from History.
- [ ] **Read:** History from the trip menu; "How the plan looked" on a version.
- [ ] **Update/Delete:** versions are not edited; `deleteTrip` removes both collections.

### Success Criteria
- [ ] A vote or a view writes no entry.
- [ ] A retried trigger writes once.
- [ ] A 4-event batch shows as one row.
- [ ] `firestore.rules`: `history` read-only for members; `versions` read by members, create `NAMED` by Admins. Rows for Admin, Editor (refused create), non-member and signed out.
- [ ] Seed: ~20 entries, a 3-event shift batch and a named version on the main seed; 2,000 entries on the scale seed.
- [ ] Every field is used here. `fields.ts`: history `never`, `history*` event fields `notUseful`.
- [ ] TECHNICAL updated. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 60: Undo, honestly, and Put it back


**Prerequisites:** Issue 59
**Target PR Size:** ~400 lines
**Files:**
- `src/apps/waypoint/utils/undo.ts` (new; `canUndo`, `buildUndo`, `canPutBack`)
- `src/apps/waypoint/components/HistoryRowSheet.tsx`, `HistoryScreen.tsx`
- `src/apps/waypoint/store/actions/eventActions.ts`, `stayActions.ts`, `rentalActions.ts`
- `scripts/seeds/waypoint.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "Undo and put it back" (the table, stacked changes, redo); TECHNICAL "Data shapes: Trip History, undo and put it back, restore"; board 3.10a "Undo, honestly: what can be undone, what can't and why".

### Description
Every History row's sheet says whether the change can be undone, and why not when it can't (deleted, or deleted since):
- **A stacked change** offers "Undo both", naming the later change.
- **A batch with some items changed since** offers "Undo the 3 that haven't changed".
- **After an undo,** "Put it back" stays while nothing has changed, and the undo row reads "Put back by Alex at 3:14 PM".
- **Deleted items** are undone only by the toast's Undo, which lasts `UNDO_WINDOW_MS` (10 s) and is a held write, not a re-create: nobody else sees the delete until it has passed.

### Possible Approach
1. `canUndo` returns `ok`, `stacked`, `blockedByDelete` or `partial`.
2. Undo writes `before` values with `historyBatchKind: 'UNDO'` and `historyRelatedId`.
3. Put back writes `REDO` pointing at the undo batch, and History folds it into the undo row.
4. "Added" is undone by delete before the trip, or by archive when live or linked (query `linkedTo.id`).
5. Permissions are the normal ones; people without them see the sheet with no button.
6. Today's conventions: deleting an event, stay or rental (and archiving one) goes through `deferAction` (`@/lib/undo/deferredUndo`) with the site's `DeferredUndoHost` bar; Timeline, Overview and details hide it while `useIsDeferred(key)`, and the write (with its history entry) happens only once the 10 s pass. This replaces re-creating the document with the same id from a copy in memory. A History row's Undo and Put it back are acts the person sees confirmed, so they write at once through `runHeldTransaction` (re-reading the items, as `canUndo` needs) with their own Undo where the person tapped.

### CRUD & Entry-Point Requirements
- [ ] **Update:** undo, undo both, partial undo and put back from a History row's sheet.

### Success Criteria
- [ ] Every row of PRODUCT's table behaves and is worded as written.
- [ ] A put-back adds no third row.
- [ ] A deleted event undone within 10 s leaves no history entry and never disappears from a second browser; `check:undo-window` and `check:waypoint-held-lists` pass.
- [ ] `firestore.rules` unchanged (writes go through existing branches; checked).
- [ ] Seed: an undo with a put-back.
- [ ] No new stored fields beyond Issue 59's. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 61: Restore a version (the itinerary only)

**Prerequisites:** Issue 60
**Target PR Size:** ~350 lines
**Files:**
- `functions/src/apps/waypoint/history/restoreWaypointTripVersion.ts` (new)
- `functions/src/index.ts`
- `src/apps/waypoint/components/HistoryScreen.tsx`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`

**Context:** TECHNICAL "Data shapes: Trip History…" (restore steps and what a restore never touches); PRODUCT "Trip History" (Versions).

### Description
An Admin taps "Restore this version". It states its effect first ("3 events move back, 1 comes back, 2 added since will be archived (1 has an expense)"), saves "Before restoring", then restores events, stays and rentals. It never touches travel info, the checklist or money. Its undo restores "Before restoring".

### Possible Approach
1. The callable takes `{ tripId, at, dryRun }`: one transaction of at most 450 writes, refused above that in words.
2. Events added since are archived, never deleted.
3. After the commit it reschedules reminders.

### CRUD & Entry-Point Requirements
- [ ] **Update:** restore from a version marker in History (Admins).

### Success Criteria
- [ ] The dry run writes nothing.
- [ ] A restore archives rather than deletes.
- [ ] Its undo works while nothing has changed since.
- [ ] `firestore.rules`: `versions` create of `BEFORE_RESTORE` is server-only (checked).
- [ ] Seed unchanged (checked).
- [ ] TECHNICAL updated. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 62: Change time: quick shifts, any time, "Starting now", and what's after it

**Prerequisites:** Issue 59
**Target PR Size:** ~350 lines
**Files:**
- `src/apps/waypoint/components/ChangeTimeSheet.tsx` (new)
- `src/apps/waypoint/utils/shift.ts` (new; `selectShiftFollowers`, `canShiftWithinDay`, `startingNow`)
- `src/apps/waypoint/store/actions/eventActions.ts`
- `src/apps/waypoint/hooks/useEventEditor.tsx`
- `scripts/seeds/waypoint.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "Change time: shifting an event"; TECHNICAL "Data shapes: shifting, time fit, travel between stops"; board 3.7b "Change time: quick shifts, any time, what's after it, starting now".

### Description
An event's details get "Change time", which opens a sheet with:
- quick pills;
- "Pick a new time" (any minute);
- "Starting now" (live, within 2 h);
- "Also shift what's after it on Sat", with ticks.

The footer says what will happen ("Move 4 events 25 min later"). The toast offers Undo, and History shows one row.

A shift past midnight prints its reason in the pill.

### Possible Approach
1. One batch, every event with the same `historyBatchId` and `historyBatchKind: 'SHIFT'`.
2. End and arrive-by offsets are kept; reminders and the to-do mirror follow through the triggers.
3. `PillGroup` for the quick shifts, the native time input, `AppToggle` for "Also shift…", and a locked option with its reason in place for past midnight.

### CRUD & Entry-Point Requirements
- [ ] **Update:** one or several events from Change time in event details.

### Success Criteria
- [ ] Followers share a person; an unrelated person's own thing stays.
- [ ] Placeholders with a part of day stay put.
- [ ] One History row for the batch, and its Undo moves all back.
- [ ] `firestore.rules` unchanged (checked).
- [ ] Seed: a 3-event shift batch (shared with Issue 59's seed).
- [ ] No new fields. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 63: When a time doesn't fit, and editing shows where it moves from and to

**Prerequisites:** Issue 62
**Target PR Size:** ~350 lines
**Files:**
- `src/apps/waypoint/utils/timeFit.ts` (new)
- `src/apps/waypoint/components/WhereItFits.tsx` (new or the existing preview)
- `src/apps/waypoint/components/EventFormModal.tsx`, `ChangeTimeSheet.tsx`, `QuickAdd.tsx`
- `scripts/checks/waypointLive.ts` (time-fit cases)
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "When a time doesn't fit"; TECHNICAL "Data shapes: shifting, time fit…" (`checkTimeFit`, counted lengths); board 3.6 "The event form: one question, one button", board 3.12 "Editing an event: the full form and the moving preview".

### Description
The time step, quick add's preview and Change time show amber lines for overlap, too little time there and already past. The travel and hours checks arrive with Issues 85 and 83.

An event with no end counts as 1 hour, and an errand as 30 minutes.

Editing a timed event shows "Was 7:30 PM" faintly. A move to another day shows "Leaving Sat" and "Moving to Fri".

### Possible Approach
1. `checkTimeFit` is pure, with `legMinutes` and `hours` null until steps 5's issues.
2. Its cases go in `check:waypoint-live`.

### CRUD & Entry-Point Requirements
- [ ] **Read:** warnings on the event form's time step, quick add's preview and Change time.

### Success Criteria
- [ ] Each check's line matches PRODUCT's table.
- [ ] Nothing blocks saving.
- [ ] Only events sharing a person are compared.
- [ ] No rules, fields or seeds (checked). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 64: Move to another day, hold to select, drag on desktop, Replan today


**Prerequisites:** Issue 62
**Target PR Size:** ~400 lines
**Files:**
- `src/apps/waypoint/components/TimelineSection.tsx`, `EventCard.tsx`
- `src/apps/waypoint/components/ReplanToday.tsx` (new)
- `src/apps/waypoint/store/actions/eventActions.ts`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Moving and selecting"; board 3.8 "Press and hold to select", board L.3 "Replan the rest of today".

### Description
- **Move to another day** is in event details' `⋯`.
- **Press and hold** selects (`useLongPress` into `useSelection`), with a "Select" chip in the Timeline's header at rest as the visible way in (CLAUDE.md pattern index: a hold alone shows nothing). The pinned `SelectionBar` holds Earlier, Later (through Change time for all, one history batch), Move to day, Make an outing (Issue 69), Archive when live, and Delete before the trip; its labels are measured at 320 and 360px and never wrap (Delete drops to its icon with `isIconOnPhone` if it must).
- **Drag** from `md`, snapped to 15 minutes, with Undo.
- **Replan today** (live, Admins; plain code): a `Subview` "Replan the rest of today", meta "From now · 4 left today", today's remaining events with Change time, Move and Archive; quick add at the bottom; a quiet row "Find something nearby" · "Your ideas within 20 min first, then places near the ATV tour" (ideas near the group from Issue 74's list, then a place search biased to the current event's place, else the stay). Its door is on today's Timeline header and the live Overview's "Rest of today" heading.

### Possible Approach
1. Selection batches use `historyBatchKind: 'SELECTION'`, or `SHIFT` for Earlier and Later.
2. Replan today opens from today's day header (the door is named "Replan the rest of today", dropping to "Replan today" below 360px). Only its AI footer ("Ask Plan with me", held issue 99) is held; everything else here ships. "Find something nearby" reuses Issue 58's `FindPlaceSheet` with the bias point passed in.
3. Delete and Archive on a selection go through `deferAction` (one key for the batch), so the rows hide at once and nobody else sees them go and come back if the person taps Undo; Earlier, Later and Move to day write at once in one `runHeldTransaction` (the person sees them land) with an Undo that reverts the batch.

### CRUD & Entry-Point Requirements
- [ ] **Update:** move, shift and archive many from the selection bar; drag on desktop.
- [ ] **Delete:** many before the trip.
- [ ] **Read:** Replan today from today's header.

### Success Criteria
- [ ] A scroll or swipe cancels a hold; the "Select" chip enters the same mode.
- [ ] Each multi-item action is one History row.
- [ ] No rules, fields or seeds (checked). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 65: The empty day: one quiet row and the "Fill Sat" sheet


**Prerequisites:** Issue 58
**Target PR Size:** ~200 lines
**Files:**
- `src/apps/waypoint/components/EmptyDayRow.tsx` (new), `FillDaySheet.tsx` (new, with its "From your ideas" rows)
- `src/apps/waypoint/utils/offerIdeas.ts` (new: `offerIdeasForDay`)
- `src/apps/waypoint/components/TimelineSection.tsx`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "The empty day"; board 3.9 "An empty day: one quiet row".

### Description
An empty day (no events; errands, arrivals and stays don't count; placeholders do) shows one row: "Nothing on Sat yet". It opens "Fill Sat" with:
- "From your ideas": the top ideas not yet on the plan, at most three, those naming Sat first, then by votes, each with "Add to Sat" (the same per-day offer as Issue 118's "Start planning", from the one pure helper `offerIdeasForDay` in `utils/offerIdeas.ts`, which this issue adds; shown only when such ideas exist);
- Pencil something in;
- Keep it free (an all-day Free time event).

"Plan Sat with me" is on hold with AI planning help, so the sheet has no assistant row.

Runs of empty days in All are one row. People who can't add see the row with no chevron.

### Possible Approach
1. A selector for empty days.
2. Keep it free writes a `FREE_TIME` event titled "Free day".
3. "Add to Sat" opens quick add on its time step with the idea, the day and the kind's default time filled (Issue 74's "Add to the plan" path, so the idea's `convertedToEntityId` is set the same way).

### CRUD & Entry-Point Requirements
- [ ] **Create:** a placeholder or a free day from the Fill sheet.
- [ ] **Read:** the row on the route.

### Success Criteria
- [ ] Never three buttons per day. "From your ideas" never offers an idea already on the plan.
- [ ] Consecutive empty days fold.
- [ ] No rules, fields or seeds (checked). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 66: To-dos on the route, and what comes first in an event's details


**Prerequisites:** Issue 51
**Target PR Size:** ~300 lines
**Files:**
- `src/apps/waypoint/components/EventCard.tsx`, `TimelineSection.tsx`
- `src/apps/waypoint/components/EventDetails.tsx` (new: today the details are the `Drawer` body inside `EventCard.tsx`, 538 lines; this moves it out so Issues 83 to 88 have one file to extend)
- `src/apps/waypoint/components/DayTodoNotice.tsx` (new)
- `src/apps/waypoint/utils/eventTodoBlock.ts` (new, `getEventTodoBlock`), `scripts/checks/waypointTodos.ts` (new), `package.json` (`check:waypoint-todos`)
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "To-dos on the route", "An event's details: what comes first"; board 3.7 "An event's details" (to-dos open the details, above the time), board 3.7c "A stop's to-dos (from its pill)", board 3.11 and 3.11b "The night before: the stop pills and the day's one notice" (the warning dot sits inside the date pill), canvas rule W-4 and Board 0 (the nav's warning mark is a badge on the icon's corner).

### Description
- **On the stop:** an event the viewer is in, with their open due-before to-dos (assigned to them, Anyone or Everyone; a private to-do never links to an event), carries "2 to do" in the attention tone.
- **On the day:** at most one notice: "3 things still to do before today's events", opening a sheet grouped by event.
- **The date pill's mark** (owner: the dot above the pill was odd): a day with an open due-before to-do carries a 6px dot **inside** its date pill, after the date, never above it where the selected day's mark sits; it turns warning tone with the stop pill and the notice when the first is due within 24 hours (W-4). The bottom nav's warning mark is an 8px badge with a 2px ring on the Overview icon's top-right corner, and its accessible name gains ", 1 overdue"; the selected tab's dot stays above the icon and the two never meet.
- **No event:** "To do on Fri" keeps only to-dos with no event.
- **Event details order** (owner: the To-dos container goes to the top): the title with its meta (no mark when the large photo shows); then **the viewer's open to-dos** (`EventToDoBlock`: open first, "Show done · 2"); then the large photo, shown **once** (never again as a thumbnail); then the time row with Change time; place; links; options; who; notes. With no open to-dos the photo stays the hero at the top.
- **The block leads only for the viewer's own:** it sits on top, and takes the attention tone (within 24 hours), only when the viewer has an open due-before to-do there. Other people's open to-dos show inside it in neutral ink. A to-do linked to the event but due on a day (`DAY`) is listed, never makes it lead. With none of the viewer's open, the block sits at the bottom: others' open ones in neutral ink, `EventToDosDoneRow` ("To-dos · all 3 done") when all are done, or `AddToDoRow` when there are none.
- **No private to-dos here:** a private to-do never links to an event, so nothing in the details says "Only you".
- **"Add a to-do"** (the block's chip and the bottom row) shows for Admins and Editors only; Commenters and Viewers never see it (a Commenter's to-dos are private and can't link).

### Possible Approach
1. `selectOpenDueBeforeEvent` from Issue 51, grouped by event.
2. `getEventTodoBlock(items, eventId, uid, roles, now)` → `{ rows, leads, isUrgent }`: `leads` only for the viewer's open `BEFORE_EVENT` items, `isUrgent` only when one of those is due within 24 hours; others' and `DAY` rows neutral. Its cases go in `check:waypoint-todos`: only others' open, a `DAY` item alone, the viewer's due in 23 hours, a Commenter.
3. The checkboxes are `ChecklistGroup`/`AppCheckbox` (CLAUDE.md names a `TICK_HIT_CLASS`, but no such export exists in the tree; give each 20px tick a 40px hit area from a pseudo-element, measured with `elementFromPoint`, and the PR fixes the stale CLAUDE.md line).
4. One pure reader, `getDayMarkTone(day, now)`, feeds the date pill's dot, the stop pill, the notice and the nav badge, so the five can't disagree (W-4).

### CRUD & Entry-Point Requirements
- [ ] **Read:** the pill on the stop and the to-dos in event details.
- [ ] **Update:** tick from either.
- [ ] **Create:** "Add a to-do" in details (pre-linked, `BEFORE_EVENT`), Admins and Editors only.

### Success Criteria
- [ ] Opened by someone with no open to-do of their own, the block sits at the bottom in neutral ink, even inside 24 hours; a `DAY` to-do linked to the event never brings it to the top; a Commenter sees no "Add a to-do"; `check:waypoint-todos` passes.
- [ ] The pill clears when the to-dos are done or the event starts.
- [ ] The date pill's dot is inside the pill on both the selected and unselected day, at 320px and in dark; the nav badge never overlaps the selected tab's dot (screenshot of Timeline selected with an overdue to-do); event details open with the title and its meta, then the viewer's open to-dos, then the photo, then the time, and the photo appears once.
- [ ] One notice per day at most.
- [ ] No rules, fields or seeds (checked). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 67: An event's mark: default icons from the words, a chosen emoji, its photo


**Prerequisites:** Issue 56, Issue 102 (Waypoint's own emoji must be gone inside the gate before anyone can choose one)
**Target PR Size:** ~300 lines
**Files:**
- `src/apps/waypoint/types.ts` (`markEmoji`, `showPhotoOnRoute`)
- `src/apps/waypoint/constants.ts` (`EVENT_MARK_EMOJI`)
- `src/apps/waypoint/utils/eventMark.ts` (new; `getDefaultEventMark`, `getEventPhoto`)
- `src/apps/waypoint/components/EventMark.tsx` (new), `ChooseMarkSheet.tsx` (new)
- `src/apps/waypoint/components/EventCard.tsx`
- `firestore.rules` (`markEmoji` size check)
- `scripts/seeds/waypoint.ts`
- `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "An event's mark: a chosen emoji, or its photo"; TECHNICAL "Data shapes: events…" (mark fields and order); design language board 10 "A thing's mark…", board 3.13 "Choosing an event's mark".

### Description
A stop shows, in order:
1. the event's photo (from its link preview; cropped to the square);
2. the chosen emoji;
3. the default line icon picked from its words and kind.

Tapping the mark in details (for editors) opens "Choose a mark": six categories, "Use the default" first, and "Show the photo on the route" when there is a photo. It is never a step when adding.

### Possible Approach
1. `getEventPhoto` reads `linkPreview.imageUrl` until Issue 84 brings `links`, then `readEventLinks`.
2. `FallbackImage` for the photo.
3. Rules: `markEmoji == null || (markEmoji is string && markEmoji.size() <= 16)`.

### CRUD & Entry-Point Requirements
- [ ] **Update:** choose, clear, and switch the photo off from event details.
- [ ] **Read:** the mark on the route, Overview and the scrubber.

### Success Criteria
- [ ] The order holds; a placeholder is always dashed; the printed plan prints no marks.
- [ ] `EVENT_MARK_EMOJI` is the only emoji list `check:waypoint-no-own-emoji` allows besides the closed-gate branch, and with the gate open no screen shows a chosen emoji beside one of Waypoint's own.
- [ ] `firestore.rules`: the size check, with rows for an Editor (allowed) and an oversized string (refused).
- [ ] Seed: a chosen emoji and a photo stop.
- [ ] Both fields are used here. `fields.ts`: `notUseful`.
- [ ] TECHNICAL updated. Design language board 10's "all apps" rule is folded into `docs/conventions/design-ux.md` (a thing's mark: image, else chosen emoji, else icon).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 68: The trip scrubber on the live Overview

**Prerequisites:** Issue 53
**Target PR Size:** ~350 lines
**Files:**
- `src/apps/waypoint/components/TripScrubber.tsx` (new; replaces `TripProgressBar.tsx` on the live Overview)
- `src/apps/waypoint/utils/scrubber.ts` (new; `buildScrubberNotches`)
- `src/apps/waypoint/components/LiveOverview.tsx`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`, `.claude/rules/waypoint.md`

**Context:** PRODUCT "The trip scrubber"; TECHNICAL "Data shapes: the live Overview…" (scrubber); design language board 11 "The trip strip…", board S.1 "The trip strip at rest", board S.2 "Scrubbing: the preview".

### Description
At rest it reads "Day 3 of 4". Dragging snaps event by event, with a stronger tick at each day; past about 23 notches it uses days only.

A preview card shows the day, the event at the thumb, the next one, and that night's stay and weather. It stays 4 seconds, and a tap opens the event. Letting go never navigates.

It works as a slider for keys and screen readers.

### Possible Approach
1. Markup with `role="slider"`, `aria-valuetext` from the preview's first two lines, arrow keys and Page Up/Down.
2. `navigator.vibrate` where available.
3. Mark it `data-no-swipe` so `SwipeArea` doesn't take the drag.

### CRUD & Entry-Point Requirements
- [ ] **Read:** the scrubber at the bottom of the live Overview; the preview opens event details.

### Success Criteria
- [ ] A 50-day scale trip switches to day notches.
- [ ] The preview fetches nothing while dragging.
- [ ] Keyboard and screen reader behaviour work.
- [ ] No rules, fields or seeds beyond the live seed's scrubber-length day (checked).
- [ ] The rules file records the scrubber pattern (Waypoint-only).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 69: Outings replace groups


**Prerequisites:** Issue 59
**Target PR Size:** ~400 lines
**Files:**
- `src/apps/waypoint/types.ts` (`'OUTING'`, `outingId`, `outingOrder`; `groupLabel` and `stackLabel` `@deprecated`)
- `src/apps/waypoint/constants.ts`
- `src/apps/waypoint/utils/eventGroups.ts` (`selectLegacyOutings`)
- `src/apps/waypoint/components/OutingSheet.tsx` (new)
- `src/apps/waypoint/components/EventGroupCard.tsx`, `EventGroupModal.tsx` (replaced by `MakeOutingFlow.tsx`, new), `EventStackCard.tsx`, `EventStackModal.tsx` (read-only), `TimelineSection.tsx`, `NowPill.tsx`
- `src/apps/waypoint/store/actions/eventActions.ts`
- `functions/src/apps/waypoint/rescheduleTripReminders.ts`, `share/adapter.ts`
- `scripts/seeds/waypoint.ts`, `scripts/seeds/waypointScale.ts`
- `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "Outings (replace groups)"; TECHNICAL "Data shapes: outings, 'I'm in', Other options" (shapes); board 5.2 "An outing", board F.12 "Making an outing".

### Description
An outing is one row with a name and span, opening its stops.

Ways to make one: quick add's "exploring downtown 1-5", "Make an outing" in the selection bar (only the name is asked), or the add menu's "Make an outing" (board F.12: two questions in a drawer, "What's it called?" and "When?" with day pills and From and To times, then the outing's sheet opens empty with "Add a stop" as its one filled button; it replaces `EventGroupModal`). "Split into events" undoes it.

An old stack opens read-only (board "The form audit": `EventStackModal` folds; no new stacks), its events listed with a line saying they show as separate events now.

Legacy non-travel groups read as outings and are converted on first edit. Inside `easier-planning` the Group and Stack buttons go. Outside it nobody loses a function: today's Group and Stack each make an outing of the events picked through the same writer (parent and stops), so no new group or stack is written. Old views show stops as plain events.

### Possible Approach
1. Parent `OUTING` event; stops carry `outingId`/`outingOrder` and mirror the parent's attendees in one batch. The stops' order in the outing's sheet is `ReorderList` (one group, a grip with a 40px hit area and `data-no-swipe`; a long press picks a row up on touch), with `MoveChoices` (Move up / Move down) in a stop's editor as the tap route; `onMove` rewrites `outingOrder` for the stops that moved in one `runHeldTransaction`.
2. Reminders: the parent's only.
3. The adapter emits one plan per outing; bump `transformVersion`.

### CRUD & Entry-Point Requirements
- [ ] **Create:** from the selection bar and quick add.
- [ ] **Read:** the outing row and its sheet.
- [ ] **Update:** rename, reorder stops (hold and drag in the sheet), add a stop.
- [ ] **Delete:** Split into events, or delete the outing.

### Success Criteria
- [ ] A legacy group converts on first edit in one batch.
- [ ] Old form on new shape: today's Group (outside the gate) creates an `OUTING` parent with `outingId`/`outingOrder` on its stops, which reads as an outing inside the gate, and today's Stack does the same (emulator write and a browser check).
- [ ] Travel groups and stacks keep their look until Issue 79.
- [ ] `firestore.rules`: kinds allowed for `OUTING` under `canEditTripPlan` (checked); the own-thing branch excludes `OUTING`.
- [ ] Seed: an outing with three stops (one untimed); a 10-stop outing on the scale seed.
- [ ] Every field is used here. `fields.ts`: `shared`.
- [ ] TECHNICAL updated. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 70: Other options replace "Suggest a change"

**Prerequisites:** Issue 58
**Target PR Size:** ~400 lines
**Files:**
- `src/apps/waypoint/types.ts` (`EventOption`, `keepVotes`)
- `src/apps/waypoint/components/OtherOptions.tsx` (new)
- `src/apps/waypoint/components/EventSuggestionsList.tsx`, `EventSuggestionHost.tsx`
- `src/apps/waypoint/store/actions/eventOptionActions.ts` (new)
- `src/apps/waypoint/store/listeners/eventOptionListeners.ts` (new)
- `src/apps/waypoint/utils/suggestionToOption.ts` (new)
- `firestore.rules`
- `functions/src/apps/waypoint/deleteTrip.ts`
- `scripts/seeds/waypoint.ts`, `scripts/seeds/waypointScale.ts`
- `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "Other options (replace 'Suggest a change')", "Pencilled in" ("Let the group pick"); TECHNICAL "Data shapes: outings, 'I'm in', Other options" (additions for placeholders); board 5.3 "Other options".

### Description
In event details, "Other options" lists each option, with "Add another option" for any member and one vote per person. The event itself is "Keep Postino", except on a placeholder.

"Swap in" (Admins, or Editors before the trip) swaps place, title and time, keeping id, attendees, to-dos, expenses and reminder. Pending suggestions show as options. Needs you asks attendees to vote. Outside `easier-planning`, today's "Suggest a change" keeps working and writes an Other option (`eventOptions`) through the same action. Removing a placeholder (delete or undo) clears `convertedToEntityId` on the ideas behind its options.

### Possible Approach
1. Rules, unchanged: member read and create; the author edits text; any member edits their own `votes` key; `canEditTripPlan` swaps; the author or an Admin deletes.
2. `keepVotes` through `changesOnlyOwnKey`.
3. Swap is a client transaction.

### CRUD & Entry-Point Requirements
- [ ] **Create:** an option from event details.
- [ ] **Read:** options in details and "2 other options" on the card.
- [ ] **Update:** vote, edit your own option, swap in.
- [ ] **Delete:** the author or an Admin.

### Success Criteria
- [ ] Swapping a placeholder's option decides it.
- [ ] A pending suggestion swaps in by first becoming an option.
- [ ] Old form on new shape: today's Suggest a change (outside the gate) writes an `eventOptions` document that shows as an Other option inside the gate (emulator write and a browser check).
- [ ] Deleting a placeholder whose options carry `ideaId` clears those ideas' `convertedToEntityId` in the same batch.
- [ ] `firestore.rules`: `eventOptions` plus the `keepVotes` branch. Rows for owner, author, another member, Viewer, non-member and signed out.
- [ ] Seed: two options with votes on Dinner at Pike Place; 40 on the scale seed.
- [ ] Every field is used here. `fields.ts`: `never`.
- [ ] TECHNICAL updated. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 71: Timeline view options down to three, search from 25 events, desktop controls into details


**Prerequisites:** Issue 56
**Target PR Size:** ~200 lines
**Files:**
- `src/apps/waypoint/components/TimelineViewOptions.tsx`, `TimelineSection.tsx`, `EventCard.tsx`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "The Build Plan (redesign)", step 3's line; board 3.1 "A day on the route", board F.14 "Timeline view options".

### Description
- View options drop to three (board F.14): the date strip's `SlidersHorizontal` icon, pinned at its right end outside the scroll like "All" (a 40px hit area), opens a `Drawer` "Show on the Timeline" with three `AppToggle` rows: "Only what I'm in", "Hide travel, stays and rentals", "Show archived", and a quiet "Reset" once any is on; a switch that is on shows as a 6px dot on the icon. "No expense yet" moves to Expenses.
- A `SearchInput` appears from 25 events.
- The desktop card's inline controls move into details.

### Possible Approach
1. Trim `TimelineViewOptions` to the three switches (the others' stored preferences are ignored, not migrated) and add `SearchInput` under the day tabs.
2. At 320px the strip shows All, Thu 11 and Fri 12 whole with Sat peeking, and the icon whole.

### CRUD & Entry-Point Requirements
- [ ] **Read:** the Timeline with three view options and search.

### Success Criteria
- [ ] Search appears from 25 events.
- [ ] No inline edit controls remain on desktop cards.
- [ ] No rules, fields or seeds (checked). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 72: The printed plan

**Prerequisites:** Issue 58
**Target PR Size:** ~400 lines
**Files:**
- `src/apps/waypoint/components/PrintPlan.tsx` (new), `PrintPreview.tsx` (new)
- `src/routes/AppRoutes.tsx` (the `/waypoint/trips/:tripId/print` child route)
- `src/apps/waypoint/waypoint.css` (`@media print`)
- `src/apps/waypoint/components/TripDetailPage.tsx` (trip menu item)
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "The printed plan"; TECHNICAL "Data shapes: printed plan…"; board P.1 "Print preview", board P.2 "The pages".

### Description
"Print the plan" in the trip menu opens a preview with:
- Whole trip / Just mine;
- "Include confirmation codes" (off);
- Print.

The pages are page 1 at a glance (stays with addresses, arrivals, the rental), a page per day, and bookings. Money, emails, private to-dos, ideas, votes, history and marks are never printed.

### Possible Approach
1. Render from the loaded store; `window.print()`.
2. Dates with `formatDateUTC`; first names only, with a name containing `@` left unnamed.
3. Travel info lines arrive with Issue 79; until then, travel events.

### CRUD & Entry-Point Requirements
- [ ] **Read:** the preview from the trip menu for any member.

### Success Criteria
- [ ] The scale trip prints about 15 pages with no day split under a page.
- [ ] Codes appear only with the switch.
- [ ] A placeholder reads "Dinner · Evening · not decided yet".
- [ ] No rules, fields or seeds (checked).
- [ ] TECHNICAL updated. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 102: Waypoint's own emoji become icons


**Prerequisites:** Issue 40 (the gate registry entry for `easier-planning` lands with the first gated issue; if this ships first, it adds the gate)
**Target PR Size:** ~400 lines
**Files:**
- `src/apps/waypoint/marks.ts` (new: icon maps per enum)
- `src/apps/waypoint/components/WaypointMark.tsx` (new), `src/apps/waypoint/hooks/useWaypointOwnEmoji.ts` (new)
- `src/components/WeatherIcon.tsx` (new, shared, keyed on `WeatherCondition.id`), `src/apps/waypoint/components/WeatherEmoji.tsx` and its six users
- `src/apps/waypoint/utils/eventBadge.ts`, `relatedSubjects.ts`, `timelineLogistics.ts`, `transitDetails.ts`, `packingSuggestions.ts`, `itineraryMarkdown.ts`, `expenseCategories.ts` (return keys, not glyphs; Markdown takes `withEmoji`)
- The components holding emoji literals or emoji constants: `EventFormModal`, `EventCard`, `ExpenseFormModal`, `ExpenseSplitModal`, `PersonalExpenseFormModal`, `ExpensesSection`, `ChecklistItemFormModal`, `ChecklistSection`, `ChecklistOverview`, `LinkChecklistSheet`, `IdeaCard`, `IdeaFormModal`, `IdeasOverview`, `IdeaDetailsOverlay`, `StayFormModal`, `RentalFormModal`, `LogisticsDetailSheet`, `ItineraryPlacePicks`, `TravelPrompts`, `NoExpenseBadge`, `LinkedExpensesBadge`, `LinkedTodosBadge`, `AddRelatedFlow`, `AddMemberByEmailModal`, `AnnouncementFormModal`, `EditTripDatesModal`, `EditTripMealsModal`, `EventStackModal`, `SharedAlbumSection`, `MyPendingTrips`, `ReceiptPhotoStep`, `PackingSuggestionsEntry`
- `scripts/checks/waypointNoOwnEmoji.ts` (new), `package.json` (`check:waypoint-no-own-emoji`)
- `src/apps/waypoint/components/StepThroughModal.tsx` (deleted: no file imports it, so the sweep doesn't redraw dead code)
- `src/lib/gates/gates.registry.ts` (only if `easier-planning` isn't there yet)
- `docs/conventions/design-ux.md` (the ALL emoji rule), `.claude/rules/waypoint.md`, `src/apps/waypoint/UX.md`, `TECHNICAL.md`

**Context:** TECHNICAL "Waypoint's own emoji leave, behind the gate" (the full inventory and the mechanism); canvas boards tagged WAYPOINT for icons.

### Description
Inside `easier-planning`, every mark Waypoint draws itself (event kinds, transit, meals, idea kinds, parts of day, checklist and expense categories, stay types, roles, announcement tones, weather, packing reasons, the pills' audience and price marks, the badges' 💸 📝 ✅) becomes an icon or words, so that once people can choose an event's emoji (Issue 67) the app's marks and theirs never mix. People outside the gate see today's screens unchanged. "Copy trip as Markdown" uses words instead of emoji for people inside the gate. Nothing stored changes.

### Possible Approach
1. Add `marks.ts` with one `Record<Enum, LucideIcon>` per enum, next to the emoji maps in `constants.ts`. Icons are lucide (already a dependency).
2. Change the pure helpers to return a kind or icon key plus the label, and draw it in the component. A helper that builds text takes `{ withEmoji }`.
3. `useWaypointOwnEmoji()` returns `!useIsGateOpen('waypoint', 'easier-planning')`. `WaypointMark` renders the icon or today's emoji from it. Pills pass `icon` or `emoji` (both are existing `Pill` props). `TripDetailPage` reads the hook once for the Markdown copy.
4. Weather: a shared `WeatherIcon` keyed on the existing `condition.id`. It is shared because weather icons are general and other apps show forecasts; it has no app words. `weatherCodes.ts` keeps its emoji for apps that use them.
5. The check script fails on an emoji literal under `src/apps/waypoint/**` outside `constants.ts`, the closed branch of `WaypointMark` and (from Issue 67) `EVENT_MARK_EMOJI`. Typographic marks (✓ ✕ →) are allowed.
6. Re-check the tint pairings (`EVENT_TYPE_*` badge classes were chosen around emoji colours) against icons in light and dark.

### CRUD & Entry-Point Requirements
- [ ] **Read:** every screen listed in TECHNICAL's inventory shows icons with the gate open and today's emoji with it closed (Timeline, Overview, Expenses, Checklist, Ideas, Members, forms, weather, packing, the badges).
- [ ] **Create/Update/Delete:** none (no data).

### Success Criteria
- [ ] With the gate open, a screen census at 390px (light and dark) on the main seed finds no emoji of Waypoint's own on any screen in the inventory; with it closed, the screens match `main`'s.
- [ ] "Copy trip as Markdown" inside the gate has no emoji and reads with words ("Dates:", "Rental:").
- [ ] `check:waypoint-no-own-emoji` passes, and fails when an emoji literal is added to a Waypoint component.
- [ ] No stored data changes, no `firestore.rules` change and no seed change (checked: no write path stores our emoji).
- [ ] Each new map and hook is used by this issue's screens.
- [ ] `docs/conventions/design-ux.md` gains the ALL rule (an app where people choose their own emoji uses none of its own). The rules file's "Emoji carry meaning" bullet and the emoji wording in the meal badge, rental row and to-do tab bullets are rewritten for the gated look, and the old wording is marked as the closed-gate look until graduation.
- [ ] Graduation follow-up noted in the PR: when `easier-planning` graduates, the emoji maps, the hook and the closed branch are deleted and the check tightens.
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 104: A personal expense can be an estimate


**Prerequisites:** Issue 41
**Target PR Size:** ~250 lines
**Files:**
- `src/apps/waypoint/types.ts` (`PersonalExpense.amount: number | null`, `amountMin`, `amountMax`)
- `src/apps/waypoint/utils/personalAmount.ts` (new: `readPersonalAmount`), `store/selectors.ts` (`computePersonalTotals` returns ranges)
- `src/apps/waypoint/store/actions/expenseActions.ts` (`createPersonalExpense`, `updatePersonalExpense`, `markPersonalExpensePaid` replacing `setPersonalExpenseStatus`)
- `src/apps/waypoint/components/ExpensesSection.tsx` (the chip and the sum), `PersonalExpenseFormModal.tsx` (reads a range; the Paid button asks the amount for a range), `utils/expenseCloseOut.ts` (reads through `readPersonalAmount`)
- `scripts/seeds/waypoint.ts`, `scripts/seeds/waypointScale.ts`
- `src/apps/waypoint/TECHNICAL.md`, `UX.md`

**Context:** TECHNICAL "Data shapes: a personal expense as a range"; PRODUCT "Personal expenses".

### Description
A personal expense can hold "$40 to $60". Totals and the "+ $X personal" chip show a range whenever one is in them ("+ $40–$60 personal", "= $1,240–$1,260"). Marking an estimate paid asks what it really cost. A range closes out like any expected expense. Older personal expenses read exactly as before. The data and totals ship ungated; the estimate control in the form arrives here only as the existing form's Exact / Estimate pair for a private expense (the group form's Just me path stops forcing exact), and the redrawn form follows in Issue 107.

### Possible Approach
1. `readPersonalAmount` returns `{ min, max }`, treating a missing pair as `amount`. Every reader goes through it; every write writes all three keys.
2. `computePersonalTotals` returns a `MoneyRange` per status; the chip and its sheet format through one function.
3. `markPersonalExpensePaid({ amount })` for a range; an exact one stays one tap. Marking a personal expense unpaid after its close instant writes `reopenedAt: now`, as Issue 41 does for a shared one.
4. In `ExpenseFormModal`, remove `isPrivate ? 'amount' : price.mode` so an estimate survives Just me; `onSubmitPersonal` passes the pair.

### CRUD & Entry-Point Requirements
- [ ] **Create:** a personal estimate from the group form's Just me and from the "Just for me" Add.
- [ ] **Read:** the range on its row in "Just for me", in the chip and the sum on every totals card, in Mine.
- [ ] **Update:** edit the range; mark it paid with the real amount; mark unpaid.
- [ ] **Delete:** unchanged (the editor's delete).

### Success Criteria
- [ ] A legacy personal expense (no pair keys) reads and totals as before.
- [ ] The chip and its sheet show the same figure in every view (Per person, Group, Mine).
- [ ] `firestore.rules`: the personal-expense shape check (Issue 41) takes `amountMin` and `amountMax`, each a number of at least zero or null, `amount` may be null, and a paid expense must hold a number `amount`. Emulator rows: owner writes a range, another member can't read it, signed out refused.
- [ ] Seed: one personal range and one closed personal range on the main seed; 12 of Alex's scale-seed personal expenses become ranges.
- [ ] Each new field is used here. `fields.ts`: personal expenses stay `never`.
- [ ] No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 105: Settle what closed: the batches, a payer per row


**Prerequisites:** Issue 41, Issue 104
**Target PR Size:** ~450 lines
**Files:**
- `src/apps/waypoint/store/selectors.ts` (`selectClosedExpenses`, `selectCloseOutBatches`)
- `src/apps/waypoint/utils/closeOutBatches.ts` (new: `sortIntoBatches`, `describeBatchSave`)
- `src/apps/waypoint/store/actions/expenseActions.ts` (`settleClosedExpenses`, `putBackClosedExpenses`, `deleteClosedExpenses`)
- `src/components/BatchReview.tsx` (new, shared, no app words: a page of sections each answered in one go, progress, a `SelectionBar`, a "leave the rest" end; a section can carry a batch value with per-row overrides, the caller supplying the value and its picker)
- `src/apps/waypoint/components/CloseOutCard.tsx` (new), `SettleClosedSubview.tsx` (new, over `BatchReview`), `PayerChip.tsx` (new: a row's payer, its 16 avatar and a chevron, opening the payer pills for that row; a row set by hand shows in the `secondary` tint), `ExpensesSection.tsx`
- `CLAUDE.md` pattern index (`BatchReview`, one line)
- `scripts/checks/waypointCloseOut.ts` (from Issue 41: the batch cases join its table)
- `scripts/seeds/waypointScale.ts` (100 more expected expenses)
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "Expected expenses close out" ("The batches, in order", "One payer per expense", "The basis is always named"); TECHNICAL "Close-out at 30 or 150 expected expenses"; board E.3 "Settle what closed: 13 at once", board E.4 "Settle what closed: 77 at once".

### Description
From 4 closed expenses, the Expenses card reads "What did 13 expenses cost?" with "Go through them", opening **"Settle what closed"**: progress ("8 of 13 answered") and three sections, least typing first, each disappearing once answered. An expected expense has no payer until it is paid, so no section starts with one:
1. **Who paid these?** (exact amounts): each row shows its amount with its basis ("$164 total", "$45 each"). The pills at the top set the batch's payer and **start unset** ("Pick who paid": each member, "Each paid their own"); any row can take its own (its payer chip at the row's end, "Pick" while unset; a tap opens the same pills for that row only, and a row set this way keeps its payer when the batch pick changes). The button reads **"Mark 5 paid"**, counting only rows that have a payer, with the split in a line just above it ("3 by Theo, 1 by Sam, 1 each their own": both would not fit one button at 320 or 390); a row with no payer stays closed, and with none set the button is locked with "Pick who paid first".
2. **What did these cost?** (estimates): each row holds the amount box (labelled "each" or "total", the range as its hint) and its payer chip side by side, the section with its own "Pick who paid" pills, unset to start. "Save 4" saves the rows with both an amount and a payer.
3. **Just yours** (the viewer's own closed personal expenses): an amount box each, no payer. "Save 2". These count in the person's own number on the card and the Money row.

A closed expense with an early payment not yet returned is never in a section: its row opens its own Mark paid sheet with today's early-payment warning. Every amount is saved in the expense's own basis (a per-person one stays per person). Put back and Delete work on a selection in any section. "Leave the rest closed" ends it. One payer per expense, or "Each paid their own" (several payers on one bill are on hold). Ungated, like the close-out. Someone else's change in the meantime is never overwritten: the toast says what was saved and what was skipped. Up to 3 closed keep Issue 41's card and rows.

### Possible Approach
1. `sortIntoBatches(closed, viewerUid)` is pure: batch 1 is every shared `amountMin === amountMax`; batch 2 is every shared range; batch 3 is the viewer's closed personal expenses; a shared one with an early payment not yet returned is in none (`ownSheet`). No batch reads `payerUid`: on an expected expense it is always `null`. Cases go into `check:waypoint-closeout`.
2. Sections 1 and 2 each keep one draft in the screen: `batchPayer: PayerChoice | null`, **`null` to start**, and `rowPayers: Record<expenseId, PayerChoice>` for rows set on their own, where `PayerChoice` is a member uid or `EACH_OWN`; a row's payer is `rowPayers[id] ?? batchPayer`, possibly `null`. `describeBatchSave` builds the button's count (ticked rows with a payer only; a `LockedButton` at zero) and the split line from the same draft, so neither disagrees with what is written. `BatchReview` takes the per-row values from the caller and keeps no draft of its own.
3. Every amount, shown or in a box, carries its basis (`isPerPerson`: "each", else "total"); the amount is written in that basis and `isPerPerson` is never changed.
4. `settleClosedExpenses(rows: { id, amount, payerUid }[])`, rows with a payer only: one write per row (`status: 'PAID'`, `paidAmount: null`, `amount`/`amountMin`/`amountMax` set to the amount, `payerUid`, `null` for each their own, `reopenedAt: null`), in `runHeldTransaction` chunks of 100, each re-reading its rows and skipping what is no longer expected-and-closed; returns `{ saved, skipped }`. An estimate's amount and payer are written in the same row write, never as two passes. "Just yours" saves through a `writeBatch` under the owner's path.
5. Put back writes `reopenedAt: now` (put-back rules, so it reads Expected again) through the same chunked helper. Delete is a selection with one confirm naming the rows ("Delete Kayak rental and Spa day? Nobody owes anything for them.") and goes through `deferAction` (one key for the batch), so nothing leaves anyone's list until its Undo has passed.
6. Each section past 8 rows folds to its verdict row with "Show the 55" (mounted under `LazyMount`, `SearchInput` from 8, grouped by day under `SectionDivider`s). Press and hold or the section's "Select" chip starts a selection; the `SelectionBar` holds Put back and Delete, measured at 320 and 360px.
7. Seed: add 100 `scale-expected-*` expenses so the scale trip carries 150 expected, about 75 closed, half ranges, every one with `payerUid: null`, a few per-person and one with an unreturned early payment; and 2 closed personal expenses for Dana.

### CRUD & Entry-Point Requirements
- [ ] **Read:** the card on Expenses, the screen's three sections ("Just yours" only to its owner), and Needs you's Money row count (Issue 45) on the scale trip.
- [ ] **Update:** set a batch payer and any row's own and mark them paid; enter estimates with their payers; enter "Just yours" amounts; put a selection back. For the people the close-out asks and every `canChangeExpense` person.
- [ ] **Delete:** a selection, with a confirm naming it and Undo.

### Success Criteria
- [ ] On the scale trip the card and the screen open in under a second at 390px; each section's first screen is the same height at 77 as at 13.
- [ ] The batch payer starts unset and nothing is marked without a pick: with no payer set the button is locked; setting one row's chip alone gives "Mark 1 paid" and the rest stay closed.
- [ ] Batch 1 with two payers is one pass: set the batch to Sam, change one row to Alex, the button reads "Mark 2 paid" with "1 by Sam, 1 by Alex" above it, the button whole at 320px, and the two expenses save with those payers; changing the batch pick afterwards leaves Alex's row alone.
- [ ] Every amount reads "each" or "total"; a per-person estimate answered "$40 each" saves `amount: 40` with `isPerPerson: true` (a `check:waypoint-closeout` case).
- [ ] A closed expense with an unreturned early payment is in no section and opens its own Mark paid sheet with the warning.
- [ ] "Just yours" shows only the viewer's own closed personal expenses, with no payer, and they count in the card's number.
- [ ] Batch 2 writes each estimate's amount and payer in the same write (emulator: one document version per row, never paid with `payerUid` unset).
- [ ] "Each paid their own" writes `payerUid: null` with `status: 'PAID'`, and Dues show nothing owed for it.
- [ ] A row paid meanwhile by someone else is skipped and named; a refused chunk stops with its rows named, and committed chunks stay.
- [ ] Put back on 75 rows returns them to Expected again, and they close again at the trip's end (rules). Delete hides the rows at once and writes only after the 10-second Undo.
- [ ] A Viewer sees the screen read-only with no answers offered.
- [ ] `firestore.rules`: no change (checked). Emulator rows: an Editor's batch on an expected expense (allowed), on one paid meanwhile (refused, skipped by the helper), a Viewer (refused).
- [ ] Seed updated as above, with the document count. No new fields. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 106: The expense form, redrawn


**Prerequisites:** Issue 102, Issue 104
**Target PR Size:** ~400 lines
**Files:**
- `src/apps/waypoint/components/ExpenseFormModal.tsx` (1,107 lines today; its add path becomes `ExpenseFlow.tsx`, new, one component for group and personal)
- `src/apps/waypoint/components/PriceQuestion.tsx` (new: exact or estimate, the amount in `MoneyInput`, Total / Per person as two answer cards), `WorkedNumbers.tsx` (new: the worked rows)
- `src/apps/waypoint/components/ExpensesSection.tsx` (opening it), `AddRelatedFlow.tsx`, `LinkExpenseSheet.tsx` ("Add a new expense")
- `src/apps/waypoint/components/MarkPaidSheet.tsx` (new, one payer: replaces `MarkExpensePaidModal`; an estimate asks its amount first), `ReceiptSplitScreen.tsx` (ends on the same one-payer "Who paid?")
- `src/apps/waypoint/PRODUCT.md`, `UX.md`, `.claude/rules/waypoint.md` ("A price says who pays it", "An expense asks what it is for first")

**Context:** PRODUCT "Paying, and the expense forms" ("Marking it paid", the group form and its gap list); board E.5 "The group expense flow, question by question"; TECHNICAL "The two expense forms: what the audit changes underneath".

### Description
The group expense form, redrawn to board E.5 **for everyone** (decision: two expense forms kept side by side behind a gate would drift): what it's for, who it's for, the price with total versus per person made hard to miss, "Paid yet?" ("Not yet", "I paid it", "Someone else paid", which opens the members as pills plus "Each paid their own"), and the extras, with the gaps product's audit lists closed. **One payer per expense**: there is no "Several of us" (on hold). Mark paid is restyled with it (an estimate first asks "What did it come to?"; its amount box says "each" or "total" from the expense and saves in that basis), and the receipt split ends on the same one-payer "Who paid?" in place of its paid toggle. The same writes as today (`createExpense`, `updateExpense`, mark paid, Just me to a personal expense), so nothing outside the forms changes.

### Possible Approach
1. Build `PriceQuestion` and `WorkedNumbers` once (Waypoint's own: they speak of a split's people). `ExpenseFlow` serves both forms (Issue 107 for the personal path).
2. Keep every behaviour the rules file lists unless the board changes it: the plan question first, the link summary, "Choose from your itinerary", Just me keeping what was typed, the custom split reset warning.
3. Use `MoneyInput` (the pattern index's money field) in place of the hand-built amount boxes.
4. Replace today's form outright; no gate read. "Paid yet?" writes `status` and `payerUid` together (`null` for each their own), as "Add and mark paid" does today.
5. "Who paid?" is `PillGroup` with avatars (the members, "I paid it" preselected, "Each paid their own") and one meaning line, inside `MarkPaidSheet`; the form's "Someone else paid", the receipt split's last step and Issue 105's `PayerChip` open the same pills. `PayersField` (several payers) is not built (on hold).

### CRUD & Entry-Point Requirements
- [ ] **Create:** a group expense from the Expenses Add, "No expense yet", the link sheet's "Add a new expense" and the after-save sheet.
- [ ] **Read:** the saved expense on its row and drawer.
- [ ] **Update:** Modify from the expense's details opens the redrawn form with its fields shown.
- [ ] **Delete:** the form's `DeleteIconButton` (existing confirm and rules).

### Success Criteria
- [ ] Every gap on product's group-form list is closed or explicitly left with a reason.
- [ ] Total vs per person: at 320px and 390px the chosen basis and the worked line are visible without scrolling below the amount.
- [ ] An estimate survives switching to Just me (from Issue 104).
- [ ] No data or `firestore.rules` change (checked). No seed change.
- [ ] Every entry point listed above opens the new form, for a member outside `easier-planning` too.
- [ ] No "Several of us" anywhere; a receipt split saves with one payer.
- [ ] `MarkPaidSheet`'s amount box reads "each" on a per-person expense and "total" otherwise, and a per-person estimate is saved per person.
- [ ] The rules file's expense form bullets are rewritten to the redrawn form. No `docs/conventions/` change unless the board establishes a shared pattern (then the pattern index line).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 107: The personal expense form, redrawn


**Prerequisites:** Issue 106
**Target PR Size:** ~250 lines
**Files:**
- `src/apps/waypoint/components/PersonalExpenseFormModal.tsx`
- `src/apps/waypoint/components/ExpenseFlow.tsx` (the personal path), `PriceQuestion.tsx` (`canBePerPerson: false`), `ExpenseDetails.tsx` (new: a personal expense's details)
- `src/apps/waypoint/components/ExpensesSection.tsx` ("Just for me" rows and Add)
- `src/apps/waypoint/PRODUCT.md`, `UX.md`, `.claude/rules/waypoint.md` ("Personal expenses are private")

**Context:** PRODUCT "Paying, and the expense forms" (the personal form and its gap list against the group form); board E.6 "The personal expense flow: the same flow, with a range"; TECHNICAL "Data shapes: a personal expense as a range", "The two expense forms".

### Description
The personal expense form matches the group form, **for everyone** (ungated, like Issue 106): the same price field (exact or estimate, `MoneyInput`), "What's this for?" offered in the standalone editor too (it copies title, day and category and links nothing), and paid shown as its own step rather than a button at the top of the editor, per design's board. A Commenter's form stays private-only. Its details' `⋯` holds Modify and Delete only; board E.6's "Share it with the trip" is on hold with shared ↔ personal conversion.

### Possible Approach
1. Reuse `ExpenseFlow` and `PriceQuestion` with `canBePerPerson: false`; `PersonalExpenseFormModal` is retired into it.
2. Reuse the group form's plan question component in copy-only mode (today it lives inside `ExpenseFormModal`; it moves to its own component in Issue 106 if not already).
3. Same writes as Issue 104.

### CRUD & Entry-Point Requirements
- [ ] **Create:** from "Just for me" Add and a Commenter's Add.
- [ ] **Read:** the row in "Just for me", the chip.
- [ ] **Update:** opening a row opens the redrawn editor; mark paid asks the amount for an estimate.
- [ ] **Delete:** the editor's delete.

### Success Criteria
- [ ] Every gap on product's personal-form list is closed or left with a reason.
- [ ] No data or `firestore.rules` change (checked). No seed change.
- [ ] The new form from every entry point, for every member; no "Share it with the trip" or "Make it just mine" anywhere.
- [ ] The rules file's personal expense bullet matches. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

## Next Steps


Steps 3b (Ideas and stays), 4 (travel) and 5 (places and drive times). Everything is behind `easier-planning` unless an issue says otherwise.

### Issue 73: The drop field in Ideas

**Prerequisites:** Issue 57
**Target PR Size:** ~250 lines
**Files:**
- `src/apps/waypoint/components/IdeaDropField.tsx` (new), `IdeasSection.tsx`
- `src/apps/waypoint/utils/quickAddReader.ts` (idea mode)
- `src/apps/waypoint/store/actions/ideaActions.ts`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Ideas: the drop field"; board I.2 "The drop field opens a sheet".

### Description
At the top of Ideas, "Drop a link or an idea" opens a sheet with a growing box. Pasted links show `LinkPreviewCard` through `useLinkPreview`. Several lines become several ideas, each previewed with its group (Food, Activities, Stays) before saving. The toast offers Undo.

### Possible Approach
1. Reuse `quickAddReader` in idea mode: no day needed, kind maps to the group.
2. `useGrowingTextarea`; the mic from Issue 57.

### CRUD & Entry-Point Requirements
- [ ] **Create:** ideas from the drop field.
- [ ] **Read:** the new ideas in their group.

### Success Criteria
- [ ] A link plus three lines never scrolls sideways at 320px.
- [ ] Several lines make several ideas in one batch.
- [ ] No rules, fields or seeds (checked). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 74: Ideas in three groups, ideating on the Overview, ideas into the plan


**Prerequisites:** Issue 73, Issue 58
**Target PR Size:** ~450 lines
**Files:**
- `src/apps/waypoint/components/IdeasSection.tsx`, `IdeaCard.tsx`, `IdeasOverview.tsx`, `IdeaToEventModal.tsx` (kept here; Issue 114 replaces it for one idea), `OverviewSection.tsx`
- `src/apps/waypoint/components/IdeasToPlanSheet.tsx` (new)
- `src/apps/waypoint/store/selectors.ts` (`selectIdeasForMe`)
- `src/apps/waypoint/store/actions/ideaActions.ts`, `eventActions.ts`
- `functions/src/apps/waypoint/notifyTripIdea.ts` (fold within the hour)
- `scripts/seeds/waypoint.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "Ideas" (which ideas show on Overview); TECHNICAL "Data shapes: ideas, stays and the compare module" and its "Ideas the viewer hasn't voted on" subsection; board I.0 "Ideas is a door", board I.1 "Three groups", board I.3 "From ideas to the plan".

### Description
- Ideas opens on Food, with Activities and Stays beside it as tabs (no All).
- While nothing is on the route, the Overview leads with ideating: the drop field and, per group (Food, Activities, and Stays once Issue 75 lands), the ideas the viewer hasn't voted on yet, newest first, with "3 of 11 · See all in Ideas" so it is clear these are not all of them. An idea the viewer voted on, added, or that is already on the plan leaves the Overview (rule A9).
- "Add to the plan" turns one or several picked ideas into events or placeholders in one batch (`historyBatchKind: 'IDEAS_TO_PLAN'`), keeping the idea linked.
- The idea push sends on the first idea and stays quiet for the next hour for that adder.

### Possible Approach
1. The push: `notifyTripIdea` checks the adder's last idea push time on the trip doc's push log before sending.
2. Picked ideas go through Issue 64's selection bar.

### CRUD & Entry-Point Requirements
- [ ] **Create:** events from ideas.
- [ ] **Read:** three groups; ideating on the Overview.
- [ ] **Update/Delete:** existing idea edit and delete.

### Success Criteria
- [ ] Four ideas in ten minutes send one push.
- [ ] An idea made into an event shows "On the plan · Fri".
- [ ] On the Overview, voting on an idea removes it from its group (animated) and the group's "N of M" updates; an idea the viewer added never shows there; food and activities never share one list. No new read or index: the selector filters the existing ideas listener (checked).
- [ ] `firestore.rules` unchanged (checked).
- [ ] Seed: ideas in all three groups, one already on the plan.
- [ ] No new fields. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 75: Stay ideas, the compare module's candidate and price, and the Stays list


**Prerequisites:** Issue 74
**Target PR Size:** ~400 lines
**Files:**
- `src/lib/compare/types.ts`, `price.ts` (new)
- `scripts/checks/compareWords.ts` (new), `package.json` (`check:compare-words`)
- `src/apps/waypoint/types.ts` (`TripIdea.stay`)
- `src/apps/waypoint/components/StayIdeaForm.tsx` (new), `StaysSection.tsx`, `IdeaCard.tsx`
- `src/apps/waypoint/utils/stayCandidate.ts` (new; trip words to the module's words)
- `firestore.rules` (`stay` shape on ideas)
- `scripts/seeds/waypoint.ts`
- `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "Stay ideas"; TECHNICAL "Data shapes: ideas, stays and the compare module" (module files, `Candidate`, nights by index, price per night and total); board I.4 "A stay idea", board I.9 "Stays in Ideas".

### Description
A stay idea holds a link with its preview, the nights it covers, the price (total or per night, the other worked out), and facts (bedrooms, beds, baths, typed). The Stays tab lists them with nightly price and nights covered. Facts are typed by the person. "Read this listing" is on hold with AI planning help, so nothing here calls a model.

### Possible Approach
1. `src/lib/compare/` carries no trip words: `check:compare-words` greps it for trip, stay, night, Airbnb, Waypoint and fails on a hit.
2. Money in minor units; `price.ts` divides with rounding to the cent.

### CRUD & Entry-Point Requirements
- [ ] **Create:** a stay idea from the Stays tab and from a dropped listing link.
- [ ] **Read:** the Stays list.
- [ ] **Update/Delete:** from the idea's sheet.

### Success Criteria
- [ ] `check:compare-words` (`scripts/checks/compareWords.ts`, beside the other `check:*` scripts) passes and runs in CI with the other checks.
- [ ] `firestore.rules`: the `stay` map shape (fields typed, nights within the trip's length, `priceCents` integers); rows for a member, a Viewer (refused), non-member.
- [ ] Seed: three stay ideas, one with only a total.
- [ ] Every field is used here. `fields.ts`: `stay` `never`.
- [ ] TECHNICAL updated. `docs/conventions/code.md` gains the line that `src/lib/compare` is shared and wordless.
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 76: What matters to us: criteria, marks, ranking and time to places


**Prerequisites:** Issue 75
**Target PR Size:** ~400 lines
**Files:**
- `src/lib/compare/rank.ts` (new)
- `src/apps/waypoint/types.ts` (`TripSpace.stayCriteria`, marks on `TripIdea.stay`)
- `src/apps/waypoint/components/StayCriteriaSheet.tsx` (new), `StaysSection.tsx`
- `functions/src/apps/waypoint/getWaypointRouteMatrix.ts` (new), `functions/src/googleMaps/routeMatrix.ts` (new), `functions/src/index.ts`
- `functions/src/usage/` (the Google spend counter, shared with Issue 83 and 85)
- `firestore.rules`
- `scripts/seeds/waypoint.ts`
- `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "What matters to us"; TECHNICAL "Data shapes: ideas, stays…" (`CompareCriterion`, marks, `rank.ts`), "Server surface" (`getWaypointRouteMatrix`), "Costs"; board I.6 "What matters to us · 6".

### Description
"What matters to us · 6" is one tappable row opening the criteria: price, size, a fact, or time to a place (picked with place search). Any member adds or changes criteria and marks (yes, no, unsure). Time to a place is filled by the server. The Stays list sorts by fit, and each row says how its rank was built.

### Possible Approach
1. Route Matrix Essentials, origins = stay ideas with places, destinations = time-to criteria; cached on the idea as minutes with the place id only.
2. The callable is member-only, at most 25 elements a call, and stops at the monthly free amount through the shared counter.

### CRUD & Entry-Point Requirements
- [ ] **Create/Update/Delete:** criteria from the row's sheet; marks on each stay.
- [ ] **Read:** the ranked list with its reason line.

### Success Criteria
- [ ] Ranking is pure and covered by cases in `check:compare-rank` (`scripts/checks/compareRank.ts`, added to `package.json` and the PR checks here).
- [ ] The matrix stops at the free amount with a line saying so.
- [ ] `firestore.rules`: `stayCriteria` writable by any non-Viewer member (a list of at most 12, typed); marks through the idea's existing member branch. Rows for member, Viewer, non-member.
- [ ] Seed: six criteria and marks on the seeded stays.
- [ ] Every field is used here. `fields.ts`: `never`.
- [ ] TECHNICAL updated. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 77: Compare side by side, the shortlist, and "We booked this one"

**Prerequisites:** Issue 76
**Target PR Size:** ~350 lines
**Files:**
- `src/lib/compare/compare.ts` (new)
- `src/apps/waypoint/components/StayCompareScreen.tsx` (new), `StaysSection.tsx`
- `src/apps/waypoint/store/actions/ideaActions.ts`, `stayActions.ts`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Compare and book"; board I.5 "Compare".

### Description
Pick two to four stays to compare in a table whose rows are the group's criteria. A line above it says how it is built: "Rows are what matters to us; each stay's facts were typed in" (or read from the listing). "We booked this one" turns the idea into a stay for its nights, prefilled, and marks the others as not chosen.

### Possible Approach
1. `compare.ts` builds rows from criteria and candidates (pure).
2. Booking opens `StayFormModal` prefilled; one batch writes the stay and the idea's state.

### CRUD & Entry-Point Requirements
- [ ] **Read:** the compare screen.
- [ ] **Create:** a stay from "We booked this one".

### Success Criteria
- [ ] The explanation line always shows.
- [ ] A booked stay keeps the link and price.
- [ ] No rules, fields or seeds (checked). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 118: From ideas to a plan: "Time to plan?" and "Start planning"


**Prerequisites:** Issue 47, Issue 48, Issue 58, Issue 59, Issue 70, Issue 74
**Target PR Size:** ~500 lines
**Files:**
- `src/apps/waypoint/types.ts` (`TripSpace.planningStartedAt`, `planningStartedBy`; `TripPrefs.timeToPlanDismissedAt`, `timeToPlanDismissedSigns`; `'START_PLANNING'` in `HistoryBatchKind`)
- `src/apps/waypoint/utils/tripPhase.ts` (new: `getTripPhase`, `getTimeToPlanSigns`), `utils/offerIdeas.ts` (Issue 65's `offerIdeasForDay`, grown into `planIdeaOffers` for every day)
- `src/apps/waypoint/components/StartPlanningCard.tsx` (new: J.1's card and its quiet row), `StartPlanningSubview.tsx` (new: J.2, staged ticks, one write), `OverviewSection.tsx`, `TripSoFar.tsx` (the "started" meta and `⋯` "Back to collecting ideas"), `IdeaCard.tsx` ("On the plan · Thu 7:00 PM")
- `src/apps/waypoint/store/actions/tripActions.ts` (`startPlanning`, `stopPlanning`), `ideaActions.ts`, `eventActions.ts` (removing a placeholder clears its options' ideas), `utils/historyUndo.ts` (undoing a `START_PLANNING` batch)
- `functions/src/apps/waypoint/notifyTripPlanningStarted.ts` (new trigger), `functions/src/index.ts`
- `firestore.rules` (the Admin-only trip branch), `scripts/checks/waypointPhase.ts` (new), `package.json` (`check:waypoint-phase`)
- `scripts/seeds/waypoint.ts`, `src/apps/waypoint/share/fields.ts`, `share/manifest.ts` (checked: no new read line)
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "From ideas to a plan", "The phases on Overview" ("When ideating becomes planning"), journey "From ideas to a plan"; TECHNICAL "The trip's phase and 'Start planning'"; boards J.1 to J.3.

### Description
The trip is planning while any of these holds: an Admin started planning (stored); the plan holds 3 events or pencilled-in spots right now (travel, stays and rentals not counted); the trip has started. A hand-built plan that falls back under 3 returns to ideating unless planning was started. Two signs only **ask** the Admins (they never flip the phase), and both need set dates: the trip starts within 21 days, or at least as many ideas as the trip has days each have votes from half the joined members who can vote (invitations not counted), at most 5 votes needed. While ideating, an Admin sees "Time to plan?" leading the Ideas block, with "Start planning" and a quiet "Not yet" ("We'll ask again when there's a new reason"), which hides the card until a sign shows that wasn't showing at the tap (no timer); whenever the card isn't showing, a quiet "Start planning" row ends the Ideas block. Members never see either.

"Start planning" opens a screen of the trip's days, each with what's already on it and at most two offered ideas ("Add to Thu", staged; "Other day"; "Not this time"; on food, "Pencil it in" with the next food idea as a second option), then "Still in Ideas · 3". The footer reads "Start planning" or "Start planning with 3 ideas". The tap is one history entry ("Alex started planning and added 3 ideas"), with "Planning started · 1 idea added · Undo"; an idea someone else added or deleted while the screen was open is skipped and named in the toast. Started with nothing added, the trip so far shows every day "nothing yet" and the empty-day recommendation. Everyone's Overview flips to the trip so far, its meta "Alex started planning · Feb 21" for three days. One push, only when at least one idea was added, to every member but the Admin; it counts ideas, not events ("Dinner on Thu: Pizzeria Bianco or Tacos Chiwas" for a pencilled-in spot), and for a member outside the gate it opens the Timeline on the first day with something placed. "Back to collecting ideas" in the trip so far's `⋯` takes it back while the plan holds fewer than 3 events or spots. Undoing the batch from History removes its events and options and leaves the phase in planning. Removing a pencilled-in spot (delete or undo) sends the ideas behind its options back to undecided.

### Possible Approach
1. **Stored:** `TripSpace.planningStartedAt: number | null` and `planningStartedBy: string | null` (both `null` on every trip today, so nothing migrates: a trip with 3 events is already planning by rule 2). The "Not yet" is per Admin, `tripPrefs/{uid}/trips/{tripId}.timeToPlanDismissedAt: number | null` and `timeToPlanDismissedSigns: ('soon' | 'votes')[] | null`, the signs showing at the tap (Issue 48's private document). Nothing else is stored: the phase and the signs are worked out on read.
2. **`getTripPhase(trip, plannedCount, now)`** returns `'ideating' | 'planning' | 'live' | 'after'` (live from Day 1 in the trip's zone; planning when `planningStartedAt !== null`, or `plannedCount >= 3` right now, or the trip has started). `getTimeToPlanSigns(trip, ideas, voterCount, now)` returns `{ isSoon, strongIdeaCount }` or `null` while `areDatesTentative`; `voterCount` is the joined members who can vote, and an idea is strong at `min(5, ceil(voterCount / 2))` votes. `shouldShowTimeToPlan(signs, prefs)` shows the card when a showing sign is missing from `timeToPlanDismissedSigns`. All pure, with cases in `check:waypoint-phase` (the 3-event flip, a hand-built plan falling back to 2 and returning to ideating, the tap, the undo, tentative dates, a 1-day trip, pending invitations not counted, the 5-vote cap on the 120-member scale trip, "Not yet" staying hidden on the same sign and returning on a new one).
3. **`planIdeaOffers(days, ideas, events, trip)`** is the product's three rules (most votes then newest; a named day wins; food to a day with a watched meal not yet planned, after arrivals and before departures; at most two a day). Issue 65's "Fill Sat" and Issue 58's "Find a place" call its one-day form, so the three offers never disagree.
4. **`startPlanning`** goes through `deferAction` (CLAUDE.md "An Undo stays long enough to reach"): for 10 seconds nothing is written and only the Admin's own view shows the flip (`useIsDeferred`); then one transaction re-reads the staged ideas, skips any converted or deleted meanwhile, and writes the trip's two fields, each remaining idea's event or placeholder and a pencilled-in spot's `eventOptions` (all with `historyBatchKind: 'START_PLANNING'` and one `historyBatchId`) and each idea's `convertedToEntityId`; it returns `{ saved, skipped }` and the toast names the skipped. So the toast's Undo never reaches anyone else, and the push never announces something taken back.
5. **Placeholders and History:** removing a placeholder, by delete or by undo, clears `convertedToEntityId` on the ideas linked to its options (`EventOption.ideaId`) in the same batch. Undoing a `START_PLANNING` batch from History removes its events and options and leaves `planningStartedAt` as it is; with zero events the trip so far draws every day "nothing yet" with the empty-day recommendation.
6. **`stopPlanning`** ("Back to collecting ideas") writes both fields `null`; it is offered only while `plannedCount < 3` (the rule can't count events, so the client holds this; with 3 or more the phase stays planning by rule 2 anyway). Events already added stay.
7. **Rule:** the Admin-only trip branch (Issue 78's, added here if this lands first) widens to `hasOnly(['tags', 'planningStartedAt', 'planningStartedBy', 'lastEditedAt'])`, and, only when `planningStartedAt` or `planningStartedBy` is among the changed keys, `(planningStartedAt is int && planningStartedBy == request.auth.uid) || (planningStartedAt == null && planningStartedBy == null)`, so a second Admin's tags edit after the start passes. Narrower than an Editor update; new fields.
8. **The push:** `notifyTripPlanningStarted`, `onDocumentUpdated` on the trip when `planningStartedAt` goes from `null` to a number; it reads the events and options with that batch's `historyBatchId`, sends nothing when there are none, and claims the trip once on `pushState/{tripId}.planningStartPushedAt` (a transaction) before sending through `sendBudgetedPush` to every member but `planningStartedBy`. It counts ideas, not events. Words: one idea "Alex started planning Phoenix Weekend: Pizzeria Bianco is on Thu"; two names both; a pencilled-in spot "Dinner on Thu: Pizzeria Bianco or Tacos Chiwas"; three ideas or more "3 of the group's ideas are on the plan". Opens Overview, or for a member outside `easier-planning` (read on the server) the Timeline on the first day with something placed. Ungated (a push, not a screen).
9. **Gate:** the card, the row and the screen are `easier-planning`. The two fields are data: outside the gate, Overview is today's and the placed ideas show as ordinary events.
10. **Share and Helm:** `fields.ts` marks both fields `notUseful` (who started planning tells a reader nothing it needs); no adapter or manifest change.

### CRUD & Entry-Point Requirements
- [ ] **Create:** events and pencilled-in spots from "Start planning", in one batch.
- [ ] **Read:** "Time to plan?" for an Admin; the trip so far's "Alex started planning · Feb 21" for everyone; each placed idea's "On the plan" line.
- [ ] **Update:** start planning (with or without ideas); "Not yet"; "Back to collecting ideas"; undo the batch from History.
- [ ] **Delete:** the toast's Undo (nothing was written) and "Back to collecting ideas" (fields cleared; events stay).

### Success Criteria
- [ ] The phase flips for every member together on the tap, at the third event added by hand (no push, no card), and on Day 1; deleting back to 2 hand-built events returns to ideating, while a started trip stays planning.
- [ ] Started with nothing added, the trip so far shows every day "nothing yet" with the empty-day recommendation.
- [ ] Two Admins: an idea Sam added to the plan while Alex's screen was open is skipped and named in the toast, never added twice.
- [ ] Undoing the `START_PLANNING` batch in History removes its events and options and the trip stays planning; deleting a pencilled-in spot puts the ideas behind its options back to undecided.
- [ ] "Not yet" with the votes sign showing keeps the card hidden while only that sign holds and brings it back when the date sign appears; the "Start planning" row shows whenever the card doesn't.
- [ ] The votes sign ignores pending invitations and needs at most 5 votes on the scale trip.
- [ ] Neither sign shows while "These dates might change" is on; the Admin can still start by hand.
- [ ] Undo within 10 seconds leaves Firestore untouched (emulator: no trip or event write, no push).
- [ ] One push with ideas, none without; never one per idea; the starting Admin gets none; a pencilled-in spot of two ideas reads "Dinner on Thu: Pizzeria Bianco or Tacos Chiwas" and counts as two; a member outside the gate is taken to the Timeline on the first placed day.
- [ ] On the scale trip (60 ideas, 14 days) the screen offers at most two a day, "Still in Ideas · 32" has a search and mounts lazily, and it opens in under a second at 390px.
- [ ] `firestore.rules`: Admin sets and clears the fields (allowed); a second Admin edits tags after the start (allowed); a second Admin goes back to ideas and starts again under their own uid (allowed); an Editor (refused); an Admin setting `planningStartedBy` to someone else (refused); signed out (refused). Proven against the base rules too, so only these outcomes differ.
- [ ] Seed: the main trip has `planningStartedAt` set by Alex on Feb 21 with Pizzeria Bianco placed; a second seeded trip is still ideating with a "Time to plan?" sign.
- [ ] Each new field is used here; `fields.ts` updated; `transformVersion` unchanged (checked). `check:waypoint-phase` runs in CI. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 78: Trip tags, shown in Helm

**Prerequisites:** Issue 42
**Target PR Size:** ~250 lines
**Files:**
- `src/apps/waypoint/components/TripCard.tsx`, `TripSettings` sheet
- `src/apps/waypoint/share/manifest.ts` (`trips` scopeVersion 2, "Its tags")
- `functions/src/apps/waypoint/share/adapter.ts` (`subtitle`; `transformVersion` bump)
- `firestore.rules` (tags already allowed in Issue 42; checked)
- `scripts/seeds/waypoint.ts`
- `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "Trip tags"; TECHNICAL "Trip tags and the Helm share"; `docs/conventions/connections.md`; board N.1 (start flow's tags step), board T.1 "Trip settings".

### Description
Up to three tags per trip, set in the start flow and trip settings by Admins, shown on My Trips. Helm shows them on the trip's record once the person agrees to the wider read.

### Possible Approach
1. Tags travel in the trip record's `subtitle`; no contract change.
2. The scope bump asks existing grants again, per `connections.md`.

### CRUD & Entry-Point Requirements
- [ ] **Create/Update/Delete:** tags in trip settings.
- [ ] **Read:** My Trips cards; Helm's trip record.

### Success Criteria
- [ ] An old grant doesn't show tags until re-agreed.
- [ ] Emulator rows: a non-Admin can't change tags.
- [ ] Seed: two tags on the main trip.
- [ ] `fields.ts`: `tags` `shared`. TECHNICAL updated. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 79: Travel info: way there and way home, markers, "N arriving"


**Prerequisites:** Issue 59
**Target PR Size:** ~400 lines
**Files:**
- `src/apps/waypoint/types.ts` (`TravelInfo`)
- `src/apps/waypoint/components/TravelInfoFlow.tsx` (new), `ArrivalsRow.tsx` (new), `TimelineSection.tsx` (and today's Timeline's slim arrivals row, ungated), `TravelPrompts.tsx`, the trip menu ("Your travel", ungated)
- `src/apps/waypoint/store/actions/travelInfoActions.ts` (new), `store/listeners/travelInfoListeners.ts` (new)
- `functions/src/apps/waypoint/history/recordWaypointTripChange.ts` (adds `travelInfo`)
- `firestore.rules`
- `functions/src/apps/waypoint/deleteTrip.ts`
- `scripts/seeds/waypoint.ts`, `scripts/seeds/waypointScale.ts`
- `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "Travel info"; TECHNICAL "Data shapes: travel info"; decisions "A traveller's way there and way home", "Stacks fold into arrival rows"; board 4.1 "Your travel", board 4.2 "On the route", board 4.5 "N arriving".

### Description
Each traveller's way there and way home: Flying, Driving, Train or bus, "I live there", "Not sure yet". A car or flight can hold several people. Arrivals show on the route; three or more on a day are one "N arriving" row that unfolds in place. Travel-leg groups read as a person's travel. Needs you's missing-travel row and the member welcome (Issue 48) now land here. Two ways in run for everyone, outside `easier-planning` too, so anyone can fill the travel the Wallet card (on for everyone) shows: **"Your travel"** in the trip menu opens the flow, and today's Timeline gains a slim arrivals row on a travel day ("Sam lands 3:40 PM", a tap opens that person's travel).

### Possible Approach
1. Unchanged TECHNICAL: one doc per journey with `travellerIds`.
2. Arrivals, "Going home" and Needs you's missing travel read from this. (pace, which would also read it, is on hold.)

### CRUD & Entry-Point Requirements
- [x] **Create:** from Needs you, the welcome, the arrivals row and the trip menu's "Your travel" (for everyone).
- [x] **Read:** markers on the route; the arrivals sheet.
- [x] **Update/Delete:** own travel; Admins for anyone.

### Success Criteria
- [x] A member outside `easier-planning` adds their way there from "Your travel" in the trip menu, sees the slim arrivals row on today's Timeline, and their Wallet card shows it (the card reads it once its own issue lands).
- [x] Old travel events still show until converted; nothing is rewritten.
- [x] `firestore.rules`: `travelInfo` member read; a traveller writes a journey that includes them; Admins any. Rows for traveller, another member, Admin, Viewer, non-member, signed out.
- [x] Seed: four travellers, a shared car and one "Not sure yet".
- [x] Every field is used here. `fields.ts` set per field.
- [x] TECHNICAL updated. No `docs/conventions/` change (checked).
- [x] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [x] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 80: Flight lookup and status refresh (AeroAPI)

**Prerequisites:** Issue 79
**Target PR Size:** ~400 lines
**Files:**
- `functions/src/flights/aeroApi.ts` (new), `functions/src/flights/flightProvider.ts` (new)
- `functions/src/apps/waypoint/lookupWaypointFlight.ts` (new), `refreshWaypointFlights.ts` (new, scheduled)
- `functions/src/usage/` (the $4.50 monthly stop)
- `functions/src/index.ts`
- `scripts/waypoint/setupAeroApi.sh` (new), `package.json` (`waypoint:aeroapi-secret`)
- `src/apps/waypoint/components/TravelInfoFlow.tsx`
- `GRADUATING.md`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`

**Context:** TECHNICAL "Travel info" (lookup, refresh schedule, budget); decisions "Flights: FlightAware AeroAPI Personal…", "Flight lookup budget…"; board 4.3 "Flight lookup".

### Description
Typing a flight number and date fills times and airports. Status refreshes once the day before, then every 30 minutes from 3 hours before departure, at most 16 checks a flight. No delay push. Lookups stop at the monthly budget with a line saying times can be typed.

### Possible Approach
1. One provider interface so the vendor can be swapped.
2. The secret is created by one repo script that checks it works before saving.

### CRUD & Entry-Point Requirements
- [ ] **Create/Update:** a flight's times from the lookup.
- [ ] **Read:** status on the arrival.

### Success Criteria
- [ ] The stop holds at $4.50 in an emulator test with a fake counter.
- [ ] The function fails closed without the secret.
- [ ] No rule change (server writes; checked). Seed: one flight with status.
- [ ] GRADUATING.md's free-terms section names AeroAPI Personal.
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 81: Same flight, change just mine, Admin adds for others, Going home

**Prerequisites:** Issue 80
**Target PR Size:** ~300 lines
**Files:**
- `src/apps/waypoint/components/TravelInfoFlow.tsx`, `ArrivalsRow.tsx`
- `src/apps/waypoint/store/actions/travelInfoActions.ts`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Travel info" (joining a journey, splitting off); board 4.4 "Same flight / just mine".

### Description
"I'm on this one too" joins a journey; "Change just mine" splits the person into a copy. Admins add travel for someone who hasn't. The last day's "Going home" mirrors the arrivals.

### Possible Approach
1. Join and split are one batch each.

### CRUD & Entry-Point Requirements
- [ ] **Update:** join, split, Admin add.
- [ ] **Read:** Going home on the last day.

### Success Criteria
- [ ] A split leaves the others' journey untouched.
- [ ] No rule change beyond Issue 79's (checked). No fields or seeds. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 82: Stays and rentals as question flows


**Prerequisites:** Issue 42
**Target PR Size:** ~350 lines
**Files:**
- `src/apps/waypoint/components/StayFormModal.tsx`, `RentalFormModal.tsx`
- `src/apps/waypoint/hooks/useStayEditor.tsx`, `useRentalEditor.tsx`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Stays and rentals"; board 5.5 "Adding a stay", board F.9 "A stay: a short question flow", board F.10 "A rental: the car you'll see".

### Description
Adding a stay is a `QuestionFlow` in a `FormSheet`, filled from the stay idea where it can be (name, address, link, nights, price), each step skipped when the idea answered it: "What kind of place?" (icon pills), "Which nights?" (the range calendar, preset to every night), "Check in and out?" (two time figures with "3 PM", "4 PM", "Other…"), "Already booked?" (a confirmation code field and `UploadAutofill`'s "Fill from the confirmation", or "Not yet"), then the summary with `AddFieldChips` (time zone when the trip's zones differ, planned arrival, note). "Add the stay"; a price given lands as an expected expense, with a line saying so. A rental asks "Who's it with?" (company and pick-up place), "When?" (pick-up and return, "Return somewhere else?"), "Already booked?"; "What car?" arrives with Issue 89. Editing is the same steps as one `FormScreen`. Rows naming a check-in or pick-up open the stay's or rental's details. Behind `easier-planning`; outside, today's forms without emoji.

### Possible Approach
1. Same writes and fields; only the entry changes. The kind pills map onto today's `StayType` with no new case: "A house or flat" `RENTAL`, "Hotel" `HOTEL`, "A friend's or family's home" `FRIEND_FAMILY` (kept: the Wallet card hides that address from the front), "Somewhere else" `OTHER` (board F.9's "Camping" is drawn as "Somewhere else" until a case is worth adding).
2. The price writes today's linked expected expense through the existing stay-expense path.

### CRUD & Entry-Point Requirements
- [ ] **Create:** stays and rentals from the flows.
- [ ] **Read:** rows open details.

### Success Criteria
- [ ] Each question is skippable where PRODUCT says; a stay from an idea asks only what the idea didn't answer.
- [ ] No rules, fields or seeds (checked). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 83: A place's details filled in, the photo on the stop, the closed warning

**Prerequisites:** Issue 67
**Target PR Size:** ~350 lines
**Files:**
- `functions/src/googleMaps/placeDetails.ts` (new), `functions/src/apps/waypoint/getWaypointPlaceDetails.ts` (new), `functions/src/index.ts`
- `functions/src/usage/`
- `src/apps/waypoint/types.ts` (`hoursSource`)
- `src/apps/waypoint/components/PlaceDetailsDrawer.tsx`, `EventFormModal.tsx`
- `src/apps/waypoint/utils/timeFit.ts` (hours check)
- `scripts/seeds/waypoint.ts`
- `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** decisions "Google place details: fill the event's hours and website…", "From Google Maps sits beside…"; TECHNICAL "Server surface", "Costs"; board 3.7.

### Description
Picking a place fills the event's hours and website once, saved with the event, labelled "From Google Maps". The time step warns "Closed at 7 PM on Fri". Only the place id is kept from Google beyond what the person saved.

### Possible Approach
1. Place Details with a field mask for hours and website; the monthly stop through the shared counter.

### CRUD & Entry-Point Requirements
- [ ] **Update:** hours and website on picking a place.
- [ ] **Read:** the closed warning.

### Success Criteria
- [ ] Nothing from Google beyond the saved fields and place id is cached.
- [ ] The stop holds at the free amount.
- [ ] No rule change (schema only; checked). Seed: an event with filled hours.
- [ ] `hoursSource` used here; `fields.ts` `notUseful`. TECHNICAL updated. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 84: Several links on an event

**Prerequisites:** Issue 67
**Target PR Size:** ~350 lines
**Files:**
- `src/apps/waypoint/types.ts` (`links: EventLink[]`; `linkUrl`, `linkKind`, `linkPreview` `@deprecated`)
- `src/apps/waypoint/utils/eventLinks.ts` (new; `readEventLinks`)
- `src/apps/waypoint/components/EventLinks.tsx` (new), `EventFormModal.tsx`, `EventCard.tsx`
- `src/apps/waypoint/utils/eventMark.ts`, `itineraryMarkdown.ts`
- `functions/src/apps/waypoint/share/adapter.ts`
- `firestore.rules` (`hasSafeLinks()`)
- `scripts/seeds/waypoint.ts`
- `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "Links on an event"; TECHNICAL "Data shapes: events…" (`links`, `hasSafeLinks`); board 3.14 "Links".

### Description
Up to ten links (Website, Reservation, Tickets, Menu, Booking, Other), shown quietly in details and added through `LinkAttachField`. Old single links read as the first one. Today's event form, kept outside `easier-planning`, edits `links[0]` through the same writer and keeps the rest.

### Possible Approach
1. `readEventLinks` merges the deprecated fields; new writes put `null` there.
2. `hasSafeLinks()` checks ten index clauses with `hasSafeLinkUrl`.

### CRUD & Entry-Point Requirements
- [ ] **Create/Update/Delete:** links in the event form.
- [ ] **Read:** links in details; the mark's photo from the first preview.

### Success Criteria
- [ ] An eleventh link is refused by the rules and hidden in the form.
- [ ] Old form on new shape: editing the link in today's event form (outside the gate) on an event with three links changes `links[0]` only and keeps the other two (emulator write and a browser check).
- [ ] `firestore.rules` rows: a `javascript:` URL refused at any index.
- [ ] Seed: an event with three links and an old single-link event.
- [ ] `fields.ts`: `links` `shared`. TECHNICAL and adapter updated; `transformVersion` bumped.
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 85: Travel between stops, a mode per leg, Getting around


**Prerequisites:** Issue 83, Issue 69
**Target PR Size:** ~400 lines
**Files:**
- `functions/src/googleMaps/routes.ts` (new), `functions/src/apps/waypoint/getWaypointRoutes.ts` (new), `functions/src/index.ts`
- `src/apps/waypoint/types.ts` (`travelFromPrevious`, `viaStayMinutes`, `TripSpace.avoidTolls`)
- `src/apps/waypoint/utils/legs.ts` (new; default mode from distance, walks under 15 min from distance)
- `src/apps/waypoint/components/LegRow.tsx` (new), `LegModeSheet.tsx` (new), `TimelineSection.tsx`
- `firestore.rules` (`travelFromPrevious` shape)
- `scripts/seeds/waypoint.ts`
- `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "Travel between stops"; TECHNICAL "What Google Routes offers per mode (verified)", "Data shapes: shifting, time fit, travel between stops"; decisions "Drive times between events automatic…", "Walks under 15 min…"; board 5.1 "Getting around".

### Description
Between stops a leg reads "12 min walk" with its icon. The mode defaults from distance; the person changes it per leg: walk, drive, bike, scooter (bike times), transit, boat or flight. Any leg takes the person's own minutes beside Google's (quick picks plus "Your own", rule A12); Boat and Flight show "Add the boat" / "Add the flight" with no time here, and become real bookings in Issue 108. Walk, bike and scooter legs carry Google's beta note. Legs stop at the stay when the day passes it. "Avoid tolls" is a trip setting. Time-fit gains the travel check.

### Possible Approach
1. Routes Essentials only (no traffic) for leg times; Pro is not used.
2. The stored `typedMinutes` (the person's own minutes, any mode) is forgotten when the stops change (`fromEventId` no longer matches). `travelInfoId` is added by Issue 108, not here.

### CRUD & Entry-Point Requirements
- [ ] **Update:** a leg's mode, or the person's own minutes ("Use Google's time" clears them).
- [ ] **Read:** legs on the route.

### Success Criteria
- [ ] Placeholders are skipped.
- [ ] The stop holds at the free amount; legs then show distance only.
- [ ] `firestore.rules`: the leg shape; rows for Editor and Viewer.
- [ ] Seed: a walk, a drive, and a drive with the person's own minutes (the booked boat is Issue 108's).
- [ ] Every field is used here. `fields.ts` set. TECHNICAL updated. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 86: What to wear, and "Before you head out" line 5

**Prerequisites:** Issue 53
**Target PR Size:** ~200 lines
**Files:**
- `src/apps/waypoint/types.ts` (`attire`)
- `src/apps/waypoint/components/EventFormModal.tsx`, `EventDetails.tsx`, `BeforeYouHeadOut.tsx`
- `src/apps/waypoint/utils/headsUp.ts`
- `scripts/checks/waypointLive.ts`, `scripts/seeds/waypoint.ts`
- `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "What to wear"; TECHNICAL "Live Overview, Before you head out…" (line 5); decisions "Attire… in the plan".

### Description
An event can say what to wear ("Smart casual", typed). "Before you head out" names it in the morning for a later event the person is in.

### Possible Approach
1. Plain text, at most 60 characters; the heads-up line is pure.

### CRUD & Entry-Point Requirements
- [ ] **Create/Update:** in the event form. **Read:** details and the heads-up.

### Success Criteria
- [ ] The line shows only for the person's events. Rules: size check. Seed: one event with attire. `fields.ts`: `shared`.
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 87: Travel in the time check, "You won't be back", leave by


**Prerequisites:** Issue 85, Issue 86
**Target PR Size:** ~250 lines
**Files:**
- `src/apps/waypoint/utils/timeFit.ts`, `headsUp.ts`
- `src/apps/waypoint/components/BeforeYouHeadOut.tsx`, `EventDetails.tsx`
- `scripts/checks/waypointLive.ts`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Before you head out" (line 2), "When a time doesn't fit" (travel); decisions "You won't be back at the stay line shows until…".

### Description
- The time step warns "Only 10 min to get there; it's a 25 min drive".
- Line 2: "You won't be back at the stay before dinner, so bring a jacket": shown until **the day's first leave-by** (: once the person has had to leave, it can't be acted on), or the first event's start when it has no leave-by. It is an **urgent** line (`NOT_BACK_AT_STAY`, `isUrgent: true`), leading the block in the warning tone; true when, between now and the event, the viewer's day has no stop at the stay and no gap of at least the drive there and back plus 30 minutes (2 hours when the drive isn't known); never for a viewer with no stay that night.
- Event details show "Leave by 6:35 PM".

### Possible Approach
1. All pure over legs, attire, weather and due-before to-dos; no location read.

### CRUD & Entry-Point Requirements
- [ ] **Read:** the warnings and lines.

### Success Criteria
- [ ] Cases in `check:waypoint-live` cover each line, including line 2 dropping at the first leave-by. No rules, fields or seeds (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 88: How far from me, and which maps app

**Prerequisites:** Issue 85
**Target PR Size:** ~250 lines
**Files:**
- `src/apps/waypoint/components/MapNavigationButton.tsx`, `EventDetails.tsx`
- `src/apps/waypoint/store/` (`tripPrefs.mapsApp`)
- `functions/src/apps/waypoint/getWaypointRoutes.ts` (from-here mode with traffic)
- `firestore.rules` (`tripPrefs` key)
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** decisions "live traffic only for 'from where I am'", "maps app choice… in the plan"; TECHNICAL "What Google Routes offers per mode" (Pro for traffic).

### Description
"How far from me" in event details reads the location only on that tap and asks Routes with traffic. Navigate opens the person's chosen maps app (Google, Apple, Waze), kept per person.

### Possible Approach
1. Location is never stored. Traffic is a Pro request counted against its own free amount.

### CRUD & Entry-Point Requirements
- [ ] **Read:** the from-here time. **Update:** the maps app in Navigate's sheet.

### Success Criteria
- [ ] No location leaves the callable or is logged. Rules: `mapsApp` on own `tripPrefs`; rows for self and another member.
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 89: A rental's car photo, mileage and gas


**Prerequisites:** Issue 82
**Target PR Size:** ~300 lines
**Files:**
- `src/apps/waypoint/types.ts` (rental `carPhotoKey`, `mileageLimit`, `fuelPolicy`)
- `src/apps/waypoint/components/RentalFormModal.tsx`, `RentalsSection.tsx`, `CarPhotoPicker.tsx` (new)
- `src/apps/waypoint/assets/cars/` with `NOTICE`
- `firestore.rules`, `scripts/seeds/waypoint.ts`, `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** decisions "Rental photo picker (#184) STAYS"; board 5.6 "A rental". Resolves #184.

### Description
A rental shows a subtle real photo of that kind of car, picked from a small set. It also notes the mileage limit and gas policy. This adds board F.10's step 3 to Issue 82's rental flow, "What car?" (a field "Toyota Sienna or similar", the matched photo with "Looks like this · Change", and its size as pills with "Other…" for the gas estimate; "Not sure yet" skips it).

### Possible Approach
1. A vendored, licensed photo set with its `NOTICE`; the licence is confirmed before commit.

### CRUD & Entry-Point Requirements
- [ ] **Create/Update:** in the rental flow. **Read:** the rental row and details.

### Success Criteria
- [ ] Licence confirmed and stated in the PR. Rules: field shapes. Seed: a rental with a photo. `fields.ts` set.
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 108: A flight or a boat between two stops


**Prerequisites:** Issue 79, Issue 80, Issue 85
**Target PR Size:** ~350 lines
**Files:**
- `src/apps/waypoint/types.ts` (`TravelDirection` gains `'BETWEEN'`, `TravelWay` gains `'BOAT'`, `TravelInfo.betweenStops`, `travelFromPrevious.travelInfoId`), `src/apps/waypoint/constants.ts` (their labels and icons, `BOOKED_LEG_LEAD_MINUTES`)
- `src/apps/waypoint/components/LegModeSheet.tsx`, `LegRow.tsx`, `TravelInfoFlow.tsx` (a `BETWEEN` mode), `DeleteEventChoices.tsx` ("Also delete the flight")
- `src/apps/waypoint/utils/legs.ts` (`getLegMinutes`), `utils/timeFit.ts` (the booked-leg checks), `utils/headsUp.ts` (arrivals skip `BETWEEN`)
- `src/apps/waypoint/store/actions/travelInfoActions.ts`, `eventActions.ts` (one batch)
- `firestore.rules` (`travelInfo`: `BETWEEN` by `canEditTripPlan`; shape)
- `functions/src/apps/waypoint/share/adapter.ts` (a travel item; `transformVersion`)
- `scripts/seeds/waypoint.ts`
- `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** TECHNICAL "Data shapes: travel info, flight records, and flights or boats between stops" (why a booking outlives its stops, the rules widening); TECHNICAL "Data shapes: shifting, time fit, travel between stops" (`getLegMinutes`, the person's own minutes); PRODUCT "Travel between stops" (B7); board 5.1 "Getting around" and the leg sheet's board.

### Description
Between two stops, Flight and Boat are real bookings rather than typed minutes. Flight opens the same flight entry as the way there (flight number lookup, airports, times, who is going, defaulting to the later stop's people) and shows its status on the leg. Boat takes a departure, an arrival and the operator. The leg reads "Flight AS 2140 · 7:05 → 8:20 PM · 3 going". The time check warns when the stop before ends too close to departure, or the stop after starts too soon after arrival. If the stops move, the booking stays as its own travel row on its day with a way to fix it. Every other mode's leg takes the person's own minutes beside Google's (rule A12). Inside `easier-planning`.

### Possible Approach
1. Reuse `TravelInfoFlow` with `direction: 'BETWEEN'` and `betweenStops`; the lookup is Issue 80's `lookupWaypointFlight`, inside its $4.50 stop. No second flight model.
2. Save writes the journey and the later event's `travelFromPrevious` in one batch.
3. `getLegMinutes`: typed minutes, else the booking, else Routes or the walk estimate.
4. `checkTimeFit` gains the two booked-leg lines (lead before departure, 30 minutes after arrival).
5. "N arriving", "Going home", the Wallet card's way there and home, and Needs you's missing travel skip `BETWEEN` (one filter in each selector). Pace is on hold, so it has no filter to add.
6. Rules as TECHNICAL.

### CRUD & Entry-Point Requirements
- [ ] **Create:** Flight or Boat from a leg's mode sheet between two stops.
- [ ] **Read:** the leg row with times, travellers and status; the orphaned booking's own row after its stops move.
- [ ] **Update:** edit the booking, change who is going, "Fix" re-attaches it to two stops, switch the leg back to another mode (keeps or deletes the booking, asked).
- [ ] **Delete:** from the booking's details; "Also delete the flight" when the later event is deleted.

### Success Criteria
- [ ] Moving the later event to another day leaves the booking on its own day as a travel row; nothing is rewritten.
- [ ] Arrivals and missing travel ignore `BETWEEN` (a seeded ferry doesn't make an arrival).
- [ ] A typed time on a drive leg overrides Google's and reads "Your time"; "Use Google's time" clears it.
- [ ] `firestore.rules`: an Editor creates a `BETWEEN` journey (allowed), a Commenter not in it (refused), a traveller edits theirs, `betweenStops` on a `THERE` journey (refused), seven legs (refused), Viewer, non-member, signed out; against the base rules too.
- [ ] Seed: a booked ferry between two stops with 3 travellers on the main seed.
- [ ] Every field and enum case is used here, with its `constants.ts` entries. `fields.ts`: `betweenStops` `notUseful`. `transformVersion` bumped.
- [ ] Flow: create → the leg and its row (here) → status updates (Issue 80) → resolved by edit, Fix or delete (here).
- [ ] No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

## Beyond



Step 6, the Wallet card (gate `wallet-card`, on for everyone): Apple (90), updates (91), Google (92), and Samsung (119) only once a partner account exists. Step 7 (AI help with planning) is on hold (owner, Dec 4) and lives in `redesign/ISSUES-ON-HOLD.md`; its gate is not registered. The album ask (Issue 93) is ungated by the new screens and sits here only by order.

### Issue 90: The Wallet card: its fields, and Apple Wallet


**Prerequisites:** Issue 79
**Target PR Size:** ~500 lines
**Files:**
- `functions/src/wallet/types.ts` (new: `WalletCard`, wallet-neutral), `functions/src/wallet/applePass.ts` (new: a `WalletCard` into a signed `.pkpass`), `functions/src/wallet/passDownload.ts` (new: the one-time download endpoint)
- `functions/src/apps/waypoint/wallet/buildTripCard.ts` (new: a trip into a `WalletCard` for one person), `functions/src/apps/waypoint/wallet/getWaypointWalletCard.ts` (new callable), `functions/src/index.ts`
- `scripts/waypoint/setupWallet.sh` (new), `package.json` (`waypoint:wallet-setup`)
- `scripts/checks/waypointWalletCard.ts` (new), `package.json` (`check:waypoint-wallet-card`)
- `firestore.rules` (`walletCards`, server-only)
- `src/lib/gates/gates.registry.ts` (`wallet-card`)
- `src/apps/waypoint/types.ts` (`TripPrefs.walletOfferClosedAt`, `walletCardAddedAt`)
- `src/apps/waypoint/components/AddToWallet.tsx` (new), `WalletPassPreview.tsx` (new: board 6.1, the pass drawn as the phone will show it, from the same `WalletCard` the server builds), `NeedsYou.tsx` (the offer row, Issue 45's slot), the trip menu
- `GRADUATING.md` (Apple Developer Program), `src/apps/waypoint/PRODUCT.md`, `TECHNICAL.md`, `UX.md`

**Context:** PRODUCT "Step 6: The Wallet card, In Detail" (one field set every wallet can show, contents by phase, "Never on it"); TECHNICAL "Wallet"; decisions "Apple Wallet is possible", "Wallet card shows a stored estimate and tappable address"; boards W.1 to W.3.

### Description
Needs you offers the card from three days before the trip ("Keep what's next on your lock screen", with Not now); the row leaves for that trip once the person has a card or tapped Not now; the trip menu has "Add to Wallet" any time; on a computer it says "Add it from your phone". This issue builds the card's fields once, for every wallet, and Apple Wallet's pass from them. One card per person per trip, from that person's own trip: header (trip name, dates or "Day 3 of 4"), main line (what's next for you: "In 3 days", your way there on a travel day, "1:05 PM · Cubs spring training", "Nothing else today", "Thanks for coming"), two short lines, and the details (rest of today and tomorrow's first thing, your way there and home, where you sleep with its address tappable to Maps, the rental, the album, "Open in Waypoint"). Never on it: money, confirmation, door or lockbox codes, a stay's notes, emails, to-dos, ideas, votes, history, other people's private things or things you're not in, the join code. Apple's pass sharing is turned off.

### Possible Approach
1. **`WalletCard`** (no trip words): `{ header: { title, subtitle }, main: string, lines: [string | null, string | null], details: { label, value, url: string | null }[], link: string, startsAt: number, expiresAt: number, nextChangeAt: number | null, changeMessage: string | null }`. Each wallet's builder maps it; nothing on the card depends on one wallet's extras.
2. **`buildTripCard(trip, uid, items, now)`** is pure: it picks the phase column (before, travel day until arrival, during, nothing left today, after) and the person's own items (their events and ones they're in, a pencilled-in spot as "Dinner · this evening · place not decided yet", check-in and out, pick-up and return, their own arrival and departure; `BETWEEN` legs skipped), converting trip-relative times through the vendored `zonedTime.ts`. Line 2's travel time comes only from a stored `travelFromPrevious.typedMinutes` or a booked leg; with neither it shows the place name alone, and the builder never calls Routes. It returns `nextChangeAt`, the next moment the main line would move (an event ending, the day ending). Cases in `check:waypoint-wallet-card` include a test that no field ever holds a confirmation code, a door code, an email, an amount or the join code, on the seed's own values.
3. **Apple** (board W.1, W.2; TECHNICAL "Wallet"): `applePass.ts` writes a `generic` pass: `logoText` the trip's name and one header field (the dates or "Day 3 of 4"), one primary field (the main line), **one** secondary field (line 2) and **one** auxiliary field (line 3), each a single field across the card so a 43-character line ("Sloan Park · about 55 min from the ATV tour") has the full width; no thumbnail, no barcode; back fields from the details (addresses and links tappable by Apple's data detectors). The three colours are `backgroundColor` `rgb(62, 95, 134)` (Waypoint `primary`, #3E5F86), `foregroundColor` `rgb(255, 255, 255)` and `labelColor` `rgb(207, 224, 242)` (#CFE0F2). `sharingProhibited: true` (it removes the Share button; Apple notes it doesn't stop every other way of sharing), `expirationDate` a week after the trip, `relevantDate` and the stay's `locations` as bonuses. Signed with the pass type certificate and Apple's WWDR certificate (Functions secrets, set by `npm run waypoint:wallet-setup`).
4. `WalletPassPreview` shows the card in the Add sheet before the tap, so the person sees what goes on their lock screen; it reads the callable's returned `WalletCard`, never a second builder.
5. **Getting it onto the phone:** the callable `getWaypointWalletCard({ tripId, wallet })` checks sign-in and membership, creates or refreshes the person's `walletCards/{cardId}` writes `walletCardAddedAt` on the person's `tripPrefs/{uid}/trips/{tripId}` (the client can't read `walletCards`, and the offer row reads this), and, for Apple, returns a download URL carrying a `generateToken` token stored hashed with a 5-minute expiry and one use; `passDownload` serves the `.pkpass` for it. The browser opens the URL in the tap, so iPhone Safari shows Add to Wallet.
6. **`walletCards/{cardId}`** (server-only, every client refused): `{ cardId, tripId, uid, apple: { serial, updatedAt, deviceIds, lastMessage } | null, google: null, samsung: null, cardHash: string | null, nextChangeAt: number | null, dirtySince: number | null, messageDay: string | null, messagesSent: number, voidedAt: number | null, createdAt, updatedAt }` (the later wallets fill their own key in Issues 92 and 119).
7. **Gate:** `{ id: 'wallet-card', appId: 'waypoint', label: 'Wallet card', description: 'Someone kept out sees no Wallet offer and no Add to Wallet in the trip menu. Everyone else can keep their trip on the phone\'s lock screen in Apple or Google Wallet.', defaultRollout: 'everyone', isServerEnforced: false, warning: null }`.
8. **The offer row** shows while `tripPrefs.walletCardAddedAt` and `walletOfferClosedAt` are both `null`; Not now writes `walletOfferClosedAt` from the client (the owner-only private document, no rule change).
9. Apple or Google is offered by the device (iPhone and iPad Apple, Android Google, both where it can't tell).

### CRUD & Entry-Point Requirements
- [ ] **Create:** the card from Needs you's offer and the trip menu.
- [ ] **Read:** the pass on an iPhone, front and back.
- [ ] **Delete:** removing it in Wallet (nothing in the app needs to change).

### Success Criteria
- [ ] The pass opens and adds on an iPhone, Share is not offered on it, and the longest seeded line 2 and line 3 (43 characters) show uncut (a device check the emulator can't do, named in the PR with what it covers; if Apple cuts it, the builder shortens the place part, never the time).
- [ ] Jordan's seeded card reads as product's table in each phase column (check cases).
- [ ] No field holds money, a confirmation or door code, an email, a to-do or the join code (check, on seed values).
- [ ] Line 2 shows a travel time only from stored typed minutes or a booked leg, else the place name alone; no Routes call from the builder (check case).
- [ ] The offer row leaves for that trip after the card is added (on another device too) or after Not now, and "Add to Wallet" stays in the trip menu.
- [ ] A download URL works once and expires after 5 minutes; another member's card can't be fetched.
- [ ] `firestore.rules`: `walletCards` refused to owner, other member and signed out; proven against the base rules.
- [ ] `GRADUATING.md` gains the Apple Developer Program row. No seed change (checked). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 91: The Wallet card keeps itself current


**Prerequisites:** Issue 90
**Target PR Size:** ~450 lines
**Files:**
- `functions/src/wallet/applePassService.ts` (new: Apple's pass web service: register, list, fetch, unregister, log), `functions/src/wallet/apns.ts` (new: the empty update push)
- `functions/src/apps/waypoint/wallet/markWalletCardsDirty.ts` (new trigger), `refreshWaypointWalletCards.ts` (new, every 5 minutes), `functions/src/index.ts`
- `functions/src/apps/waypoint/wallet/buildTripCard.ts` (the change message)
- `firestore.rules` (`walletCards/{cardId}/appleDevices`, server-only)
- `scripts/checks/waypointWalletCard.ts` (message cases)
- `src/apps/waypoint/TECHNICAL.md`

**Context:** PRODUCT "Step 6" ("What updates it, and when", "Ends"); TECHNICAL "Wallet" (updates, roll forward, messages); board W.3.

### Description
The card follows the trip by itself: a change to one of the person's events today or tomorrow (time, place, title, added or removed, "I'm in" / "I'm out"), their travel or its flight status, the stay or rental, the trip's name or dates, or the album link updates it, with changes a few minutes apart sent as one. It rolls forward on the clock within 15 minutes: when the main line's event ends it moves to the next, and at the end of the day to "Nothing else today". A lock-screen message is sent only for a change to the time or place of today's or tomorrow's events the person is in ("Dinner moved to 7:30 PM"), at most three a day (the card's own budget, apart from the app's three pushes a day), never from 10 PM to 8 AM trip time; a flight delay changes the card silently. A week after the trip it ends; leaving or being removed voids it.

### Possible Approach
1. **Dirty, not sent:** `markWalletCardsDirty`, `onDocumentWritten` on `events`, `stays`, `rentals`, `travelInfo` and the trip, finds the trip's cards (a query on `tripId`; none means no work) and sets `dirtySince` on the affected people's, writing nothing when no card exists. A removed member's card gets `voidedAt`.
2. **One sender:** `refreshWaypointWalletCards` (every 5 minutes) takes cards with `dirtySince` older than 2 minutes or `nextChangeAt <= now`, rebuilds each, and sends only when `cardHash` changed: for Apple an empty APNs push to each registered device (the pass type certificate, HTTP/2), and the device fetches the pass from `applePassService`. Five minutes plus the device's fetch keeps the roll-forward inside the 15-minute bar; the batch window folds rapid edits into one update.
3. **Messages:** `buildTripCard` sets `changeMessage` only when a time or place of the person's today or tomorrow event changed; the sender drops it once `messagesSent` reaches 3 for `messageDay` (the trip's local day) or inside 10 PM to 8 AM, and the card still updates silently. The count is the card's own and never goes through `sendBudgetedPush`. On Apple it rides a back field whose `changeMessage` is `%@`, so rolling forward never notifies.
4. **Ending:** the pass's `expirationDate` handles the week after; `voidedAt` sends `voided: true`.

### CRUD & Entry-Point Requirements
- [ ] **Update:** the card changes on its own; messages as above.
- [ ] **Delete:** voided on leaving or removal.

### Success Criteria
- [ ] Emulator: five edits within a minute produce one update; an event ending moves the main line within 15 minutes of fake clock.
- [ ] Message cases: a time change today messages; a fourth in one day doesn't; 11 PM doesn't; a title change and a flight delay don't; three pushes already sent that day don't stop a card message.
- [ ] Rules: `walletCards` and `appleDevices` refused to every client. A device check on an iPhone named in the PR (update and message).
- [ ] No seed change (checked). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 92: Google Wallet


**Prerequisites:** Issue 91
**Target PR Size:** ~300 lines
**Files:**
- `functions/src/wallet/googleWallet.ts` (new: a `WalletCard` into a Generic object, the save link, patch, add message)
- `functions/src/apps/waypoint/wallet/getWaypointWalletCard.ts` (`wallet: 'google'`), `refreshWaypointWalletCards.ts` (the Google sender)
- `scripts/waypoint/setupWallet.sh` (Google's issuer), `GRADUATING.md` (Google Wallet API)
- `src/apps/waypoint/components/AddToWallet.tsx`
- `src/apps/waypoint/TECHNICAL.md`

**Context:** PRODUCT "Step 6"; TECHNICAL "Wallet" (Google); boards W.1 to W.3.

### Description
The same card for Android through Google Wallet, from the same fields and kept current by the same sender.

### Possible Approach
1. A Generic class per app and a Generic object per card (board W.3): `cardTitle` the header ("Phoenix Weekend · Day 3 of 4"), `header` the main line, and the class's `cardTemplateOverride` with **two card rows of one item each** (`oneItem`: line 2 "Where", line 3 "Tonight"; Google recommends at most two); `hexBackgroundColor` #3E5F86 (Google picks the text colour); no hero image. The details are text modules in board W.2's order, then a **links module**: the stay's address as a Maps link (Google doesn't make a text module's address tappable), the album, "Open in Waypoint". `validTimeInterval` ends a week after the trip.
2. "Save to Google Wallet" is a link carrying a JWT signed by the Functions service account through the IAM credentials API (no key file): the account is added to the issuer in the Google Pay & Wallet Console, which the setup script prints click by click.
3. Updates `PATCH` the object; a `changeMessage` that passes Issue 91's cap is an `addMessage` with `TEXT_AND_NOTIFY`. The cap is our own, counted on the card, outside `sendBudgetedPush`. Voiding sets the object `INACTIVE`.

### CRUD & Entry-Point Requirements
- [ ] **Create / Read:** "Add to Google Wallet" on Android.
- [ ] **Update / Delete:** as Issue 91.

### Success Criteria
- [ ] Device check on Android named in the PR. No rules or seeds (checked). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 119: Samsung Wallet, once a partner account exists


**Prerequisites:** Issue 92, and an approved Samsung Wallet Partners account (the owner's; TECHNICAL "Wallet", "Samsung Wallet: verdict")
**Target PR Size:** ~350 lines
**Files:**
- `functions/src/wallet/samsungWallet.ts` (new: a `WalletCard` into a Generic card; the Add to Wallet link; the two partner endpoints; Update Notification)
- `functions/src/apps/waypoint/wallet/getWaypointWalletCard.ts` (`wallet: 'samsung'`), `refreshWaypointWalletCards.ts` (the Samsung sender), `functions/src/index.ts`
- `scripts/waypoint/setupWallet.sh` (the partner certificate and ids), `GRADUATING.md` (Samsung Wallet)
- `src/apps/waypoint/components/AddToWallet.tsx`
- `src/apps/waypoint/TECHNICAL.md`

**Context:** PRODUCT "Step 6" ("Samsung Wallet only if…"); TECHNICAL "Wallet" ("Samsung Wallet: verdict").

### Description
On a Galaxy phone, "Add to Samsung Wallet" beside Google's, from the same fields. Shown only when the server has the Samsung secrets; until then nothing about Samsung appears.

### Possible Approach
1. Card type `generic` (subtype `others`): `title` the header's title, `providerName` "Waypoint", `startDate`/`endDate` the trip's days, `text1` to `text3` the main line and two lines, `text4` onward and `noticeDesc` the details, `providerViewLink` the Maps and Open in Waypoint links, `privacyModeYn` on.
2. The Data Fetch Link: the Add link carries an unguessable `refId` (`generateToken`) for the card, and Samsung calls our `GET /cards/{cardId}/{refId}` for the card data, authenticated by Samsung's signed request; Send Card State records `ADDED` (with its `cc2`) and `DELETED` on `walletCards.samsung`.
3. Updates: the Issue 91 sender calls Samsung's Update Notification, and Samsung pulls the card again. Samsung shows no change message on the pages read, so a time change updates the card silently there.

### CRUD & Entry-Point Requirements
- [ ] **Create / Read:** "Add to Samsung Wallet" on a Galaxy phone.
- [ ] **Update / Delete:** as Issue 91.

### Success Criteria
- [ ] With no Samsung secrets, nothing about Samsung renders and the endpoints refuse.
- [ ] Device check on a Galaxy phone named in the PR. No rules or seeds (checked). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 93: Ask for photos after the trip

**Prerequisites:** Issue 47
**Target PR Size:** ~200 lines
**Files:**
- `src/apps/waypoint/types.ts` (`photosAddedBy`)
- `src/apps/waypoint/components/SharedAlbumSection.tsx`, `OverviewSection.tsx`
- `functions/src/apps/waypoint/sendMorningPush.ts` (the day after)
- `firestore.rules` (own key), `scripts/seeds/waypoint.ts`, `src/apps/waypoint/share/fields.ts`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "The album"; board A.1 "After the trip".

### Description
The day after the trip, members who haven't said so are asked to add their photos; "I added mine" clears it for them.

### Possible Approach
1. `photosAddedBy` map, each member writing their own key (`changesOnlyOwnKey`).

### CRUD & Entry-Point Requirements
- [ ] **Update:** "I added mine". **Read:** the ask on the Overview and in one push.

### Success Criteria
- [ ] Rules rows: own key only. Seed: one member marked. `fields.ts`: `never`.
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

## MVP: the form audit


Board "The form audit (B8d)" and product's "Every other form", as issues. Folded where an issue already owns the form: the stay and rental flows (F.9, F.10) into Issues 82 and 89, making an outing (F.12) and the stack's read-only fold into Issue 69, the view options (F.14) into Issue 71, the dead `StepThroughModal` into Issue 102. **Gating:** a restyle that changes no data ships to everyone (one form, never two looks kept side by side); a control inside it that belongs to a gated step shows only with that gate open. The money sheets (Issue 117) are ungated like Issues 106 and 107.

### Issue 109: Trip dates on a range calendar, with "These dates might change"


**Prerequisites:** Issue 42
**Target PR Size:** ~200 lines
**Files:**
- `src/apps/waypoint/components/EditTripDatesModal.tsx`
- `src/apps/waypoint/components/TripRangeCalendar.tsx` (new: Dreamer UI `Calendar mode='range'` with a preset range drawn in `renderCell`; Issue 42's start flow uses it too)
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Every other form" (Trip dates: restyle, one row added); board F.3 "Trip dates"; CLAUDE.md "When the date range is what the person is acting on, show a calendar".

### Description
"Dates" (from the trip menu today, from trip settings once Issue 116 lands) opens a `FormSheet` with the range calendar, preset to the trip's days, and the line under it ("Thu, Mar 11 to Sun, Mar 14 · 4 days", "Tap the first and last day" until both). Under it, for Admins with `easier-planning` open, an `AppToggle` row "These dates might change", which saves at once. When the new range drops days that have things, today's "What happens to your plans?" answers follow as two answer cards. Footer "Save dates".

### Possible Approach
1. Dreamer UI's `Calendar` can't start with a range selected: keep the range in the sheet's state, clear the calendar's selection styles and draw the range in `renderCell`, applying `onRangeSelect` in a microtask (A-List's "Pick dates" is the reference).
2. The save keeps today's `updateTripDates`/`shiftTripDates` path; the switch writes `areDatesTentative` alone (Issue 42's field and rule).

### CRUD & Entry-Point Requirements
- [ ] **Read:** the trip's dates on the calendar and in the line.
- [ ] **Update:** change the range (with the move-or-keep answer when days drop); flip the switch.

### Success Criteria
- [ ] A second tap on one day is a single day; checked at 320px and in dark.
- [ ] The switch saves on its own without the Save button; outside the gate it isn't shown.
- [ ] No rules, fields or seeds (checked). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 110: Joining: one trip card for a request and an invitation


**Prerequisites:** Issue 102
**Target PR Size:** ~200 lines
**Files:**
- `src/apps/waypoint/components/JoinTripModal.tsx`, `EmailInviteJoinModal.tsx`, `MyEmailInvites.tsx`, `MyPendingTrips.tsx`
- `src/apps/waypoint/components/TripJoinCard.tsx` (new: cover, name, dates and city, `AvatarStack`)
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Every other form" (Join request / invitation: restyle); board F.4 "Joining: a request, an invitation".

### Description
Opening a share link shows the trip as a card (cover, "Phoenix Weekend", "Thu, Mar 11 to Sun, Mar 14 · Phoenix", "Alex, Sam and 3 others"), one line "Alex will be asked to let you in." and "Ask to join"; after, "Asked · Alex will let you in" with a quiet "Cancel request". An invitation on My Trips is the same card with "Join" and a quiet "Not for me" ("Alex invited you"). The role is never shown as an emoji.

### Possible Approach
1. One `TripJoinCard` both use; the request and invitation writes are today's.
2. The card reads only what today's join preview already reads (no member emails).

### CRUD & Entry-Point Requirements
- [ ] **Create:** a join request from the link.
- [ ] **Read:** the card on the link and on My Trips.
- [ ] **Update:** accept an invitation.
- [ ] **Delete:** cancel a request; decline an invitation.

### Success Criteria
- [ ] Signed out, the link still leads through sign-in to the same card.
- [ ] No rules, fields or seeds (checked); the preview reads no more of the trip than today's. No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 111: An announcement, restyled


**Prerequisites:** Issue 102
**Target PR Size:** ~120 lines
**Files:**
- `src/apps/waypoint/components/AnnouncementFormModal.tsx`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Every other form" (Announcement: restyle); board F.5 "An announcement".

### Description
"Tell everyone": "What's it about?", a growing "Anything else?" box, an `AppToggle` "Send a push too" (on), and "Post". It shows at the top of each person's Needs you until dismissed. Severity emoji leave (Issue 102's icons).

### Possible Approach
1. The body uses `useGrowingTextarea`; the writes and `notifyTripAnnouncement` are today's.

### CRUD & Entry-Point Requirements
- [ ] **Create:** from the trip menu.
- [ ] **Read:** at the top of Needs you.
- [ ] **Update:** edit from the announcement's sheet.
- [ ] **Delete:** dismiss (per person) and delete (author or Admin), as today.

### Success Criteria
- [ ] The push switch maps to today's push field; off sends nothing.
- [ ] No rules, fields or seeds (checked). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 112: A to-do's due day: quick picks and any day


**Prerequisites:** Issue 51
**Target PR Size:** ~180 lines
**Files:**
- `src/apps/waypoint/components/ChecklistItemFormModal.tsx` (the due row), `DueDayStep.tsx` (new)
- `src/apps/waypoint/utils/checklistDue.ts`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "The checklist"; board F.6 "A to-do's due: quick picks and any day", board 1.5 "A to-do's sheet"; canvas "Every quick pick ends in Other" (ALL-12).

### Description
In a to-do's sheet, "Complete by" opens "When does it need doing?" in place: thin pills "The day before the trip", "On the first day", "Before an event…" (Issue 51's searchable list) and "Pick a date…", which opens a `Calendar` sheet for any day and then reads as the day picked ("Wed, Mar 10"). `SkipQuestionButton` "No due day". It saves on the pick with a toast and Undo.

### Possible Approach
1. The pills map to today's `completeByDayIndex` (a day index; a day before the trip is a negative index as today) or Issue 51's `dueRule`.
2. The calendar returns a date-only value turned into a day index against the trip's first day.

### CRUD & Entry-Point Requirements
- [ ] **Update:** set, change and clear a to-do's due day from its sheet.

### Success Criteria
- [ ] A day picked outside the trip saves and reads correctly in Needs you and the checklist order.
- [ ] No rules, fields or seeds (checked). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 115: The shared album link, restyled


**Prerequisites:** Issue 47
**Target PR Size:** ~120 lines
**Files:**
- `src/apps/waypoint/components/SharedAlbumLinkModal.tsx`, `SharedAlbumSection.tsx`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Every other form" (Shared album link: restyle); board F.11 "The shared album link".

### Description
"Paste a Google Photos or iCloud link" with its preview once read (`useLinkPreview` and `LinkPreviewCard`, with a Clear control), an action chip "Make one in Google Photos", and "Save link". Once saved, the album sheet leads with "Open album" and "Change link" sits in its `⋯`.

### Possible Approach
1. The preview's page request is the app's existing link read; no debounce or parser of its own.

### CRUD & Entry-Point Requirements
- [ ] **Create / Update:** set and change the link.
- [ ] **Delete:** remove the link from `⋯`.

### Success Criteria
- [ ] A failed read shows no card, and the link still saves.
- [ ] No rules, fields or seeds (checked). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 116: Trip settings: one screen, with name, city, cover and meals as rows


**Prerequisites:** Issue 42, Issue 102
**Target PR Size:** ~250 lines
**Files:**
- `src/apps/waypoint/components/EditTripTitleModal.tsx`, `EditTripCityModal.tsx`, `EditTripCoverModal.tsx`, `EditTripMealsModal.tsx`
- `src/apps/waypoint/components/TripSettings.tsx` (new: board T.1's `Subview`, "Admins can change these", sections The trip, Planning, Getting around; the trip menu's separate edit entries become this one "Trip settings"; Issue 78 adds its Tags row, and its held AI switch is not drawn), `TripDetailPage.tsx`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Every other form" (trip title, city, cover, meals: restyle); board F.13 "Trip name, city, cover and meals", board T.1 "Trip settings".

### Description
Trip settings becomes one screen (board T.1) whose rows each open a small `FormSheet`; Dates opens Issue 109's sheet, Shared album Issue 115's. Name (one field); City (`CitySelect`, with "Times in Phoenix time (MST)" under it and a quiet "Change time zone"); Cover (a 16:9 preview, `PhotoPicker`, "Use a photo from the album" when one exists, "Remove cover"); Meals to watch (three `AppToggle` rows with icons, saving at once). The others save on their button.

### Possible Approach
1. Same writes as today's four modals; only the look and the doors change.

### CRUD & Entry-Point Requirements
- [ ] **Read:** each row's summary in trip settings.
- [ ] **Update:** each of the four.

### Success Criteria
- [ ] Meals toggles save on their own (a quick action that locks only its own switch).
- [ ] No rules, fields or seeds (checked). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.

### Issue 117: Edit split, Paid early and a receipt's tip, restyled


**Prerequisites:** Issue 106
**Target PR Size:** ~250 lines
**Files:**
- `src/apps/waypoint/components/ExpenseSplitModal.tsx`, `EarlyPaymentModal.tsx`, `ReceiptSplitEditor.tsx`
- `src/apps/waypoint/PRODUCT.md`, `UX.md`

**Context:** PRODUCT "Every other form" (Split, Paid early, Receipt split: restyle); board E.8 "Edit split", board E.9 "Paid early", board E.10 "Split a receipt: the tip takes any value".

### Description
- **Edit split:** "Who's sharing ATV tour deposit?", "Evenly" / "Set amounts" as icon pills, people as `AppCheckbox` rows; with set amounts, a `MoneyInput` per row and a running line ("$410 of $410" with a check, or "$20 still to place" with "Split the rest evenly between them"); presets as `SuggestionChips`.
- **Paid early:** `AmountHero` preset to the share, thin pills "Your share", "Half", "Other…", the line on who holds it, and "Mark $116 sent to Theo". With one payer per expense, board E.9's several-payers line is not drawn (on hold).
- **Receipt tip:** pills 15, 18, 20, 22% and "Other…", which opens a field with "%" | "$" beside it; the receipt split ends on Issue 106's one-payer "Who paid?".

Ungated, like the other money forms.

### Possible Approach
1. Same writes as today; the running line is one pure function the split editor and its tests share.

### CRUD & Entry-Point Requirements
- [ ] **Update:** edit a split; record an early payment; set a receipt tip by percent or amount.

### Success Criteria
- [ ] A set-amounts split can't save while the line says something is still to place.
- [ ] A tip typed as an amount and as a percent give the same split.
- [ ] No rules, fields or seeds (checked). No `docs/conventions/` change (checked).
- [ ] **Release and validation**: the PR carries the repo's release label (`minor` for a feature, `patch` for a fix; CLAUDE.md "Release hygiene", never a `SITE_VERSION` edit), `npm run typecheck` and `npx eslint .` pass, and the feature was driven in a real browser at phone width in light and dark.
- [ ] **Docs current**: the PRODUCT.md Build Plan lines the issue delivers are checked off (and the README's Status list), and `UX.md`, `TECHNICAL.md` and the app's rules files still match what shipped.
