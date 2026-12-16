---
paths:
  - "src/apps/waypoint/**"
---

# Waypoint rules

Applies on top of `CLAUDE.md` and `docs/conventions/` to everything under `src/apps/waypoint/`. This file holds only what an agent would get wrong, forget or not find in the code; how the app works is in `src/apps/waypoint/TECHNICAL.md`, `UX.md` and `PRODUCT.md`.

## The redesign (in progress)

- The plan and its issues live in `src/apps/waypoint/redesign/` (`canvas.md`, `PRODUCT.md`, `TECHNICAL.md`, `UX.md`, `DECISIONS.md`) and `ISSUES.md` (issues 40 onward). It is not built yet: what is below describes the app today, and a redesign rule is never stated as how it works now.
- Redesigned screens sit behind the `easier-planning` gate. A gate changes screens, never data or access.
- A redesign issue is built to its board in `redesign/canvas.md`; the W-rules and "Rules for the next agent" there bind while building it. Top-level docs describe what is built, and each issue moves its part into them.
- On hold until the owner says otherwise (`redesign/ISSUES-ON-HOLD.md`), never built, stubbed or planned unprompted: any AI help with planning a trip (Plan with me, Find stays that fit, Read this listing, Copy for an assistant), several payers on one bill, turning a shared expense into a personal one or back.
- Each expense has one payer: no `paidBy` map, no "Several of us".
- Waypoint's own screens carry no emoji, because people choose their event marks (icons instead). Today's `*_EMOJIS` maps and `Pill`'s `emoji` prop go with the redesign; until an issue removes one, do not add new emoji of the app's own.

## Look and forms

- **Business casual theme:** utility with a little style, never cute or corporate. The look is tokens in `waypoint.css` on `html.waypoint-theme` (`useWaypointTheme()`); change it there, use semantic tokens, never hand-roll radii or input padding. The primary stays quiet (it is on every card button); the one loud exception is the live "now" signal.
- **Pills** are for options a person picks among (never a `Select` of three to six, radio buttons or a tab strip); `Select` stays for long lists (days, time zones, airlines). A tertiary button's text is the normal text colour, so only real links (a URL, a place) are blue.
- **A tappable row lines up with the header above it** on a phone: title at the header's left edge, chevron at the right edge (`px-0!`, since a plain `px-0` loses to the theme). Measure `row title x == header x` before calling a list done.
- **Forms ask little up front.** A short form is a `Modal`; anything that can scroll on a phone is a `FormSheet`; the event form alone is a `FormScreen`; read-only detail of unknown length is a `DetailSheet`. A details drawer closes before its editor opens. Details the journey depends on are visible `Pill` questions, optional extras are `AddFieldChips`. Footers are `ModalFooterActions`: Cancel left, `DeleteIconButton` beside it, the primary alone on the right.
- **"Plan" means the whole itinerary, never one item.** Copy about one event, stay or rental says "event", "stay", "rental" or "this item"; check toasts, hints, errors and aria labels too.
- **No "Back home" in the page:** the header menu gives Home; only the landing/fallback page says it.

## Time and dates

- **Time is trip-relative** (day offset + floating `HH:mm`, the item's zone or the trip's). A day may sit up to 3 days outside the trip (`MAX_DAYS_OUTSIDE_TRIP`); a checklist item's due day stays relative to the trip's start when dates move. A start and end may be in different zones (`endTimezone`); never assume a fixed UTC offset.
- **A trip's stack range** and the span on its header read in the trip's own zone and calendar (`toTripDayTime`); each card keeps its event's zone.
- **"Now" ends when the next plan starts.** A plan with no end time is over once a later plan the viewer is part of has started (`getLiveEventStatus`); one with an end time stays live until then.
- **Arriving is its own time** (`arriveByTime`, `arriveByNote`), never a travel leg's arrival. It must be strictly before the start, same day, in the start's zone; the form, the save action and the rules all say so. The start stays the event's time everywhere, and moving the start moves a chosen arrival with it.
- **A day's weather follows its own plans:** plans within 35 km are one place; a day split between places shows the main place (most plans, the later one on a tie). The trip's city fills only days with no located plan. A weather tap opens its sheet, whose button only closes it.
- **A map link names a place only when it is one** (a place picked from search, or a hotel); anything else is found by address (`utils/navigationLocation.ts`).

## Who sees what

- **Overview is about me:** today, the Now / Up next pill and the agenda list only events the viewer is part of (`isEventForMember`); the Timeline shows everything.
- **Personal expenses are private:** they live under `apps/waypoint/personalExpenses/{uid}/items`, so no one else's list, totals or dues include them, and a Commenter can keep them. Totals keep showing what everyone sees; a personal amount is an added `+ $X personal` chip, never mixed in. A personal expense is exact or a range like a shared one, is added and edited in `ExpenseFlow` (never a second form, every step under the line "Only you can see this…"), and its row opens `ExpenseDetails` (Mark paid, Mark as unpaid, the close-out's two offers, a ⋯ with Modify and Delete only), never the editor.
- **A private checklist item** (chosen when adding, never changed later) lives under the member's own uid, reaches Overview only as a count in its owner's category rows, and never links to an event. A Commenter's form is always private.
- **Packing suggestions** are private Packing to-dos under the member's uid, one record per thing; the card's dismissed, skipped and added choices are per person and trip in `localStorage` (`waypoint:<uid>:packing:<tripId>`), on this device only, kept after sign-out.
- **The Markdown copy** (`utils/itineraryMarkdown.ts`) ignores view options and filters, never includes expenses or dues (money, some private) or member emails (a member with no name reads "Trip member"), and cuts long name lists after ten.
- **Pushes come from the server** (announcement, idea, 9 PM expense wrap-up, 8 AM morning push), all through `sendBudgetedPush` (quiet 22:00 to 08:00, 3 a day per person per app); none has its own switch.
- **Anyone on the trip can add an idea, any time;** only the itinerary narrows to Admins.
- **Sharing with other apps** is `share/manifest.ts` and `functions/src/apps/waypoint/share/adapter.ts`, and only what the manifest lists. Each read selects only the fields it uses, so another member's private to-do, a contact, a suggestion, an expense line, a receipt or an album item never leaves; a flight's confirmation code and notes never leave; a new private field stays out of the adapter. Owed arithmetic is a port of `splitCalculators` (`functions/src/apps/waypoint/share/balances.ts`): a change to the Dues rules changes both (`npm run check:waypoint-balances`). `npm run connections:vendor` writes the server copy of the manifest.

## Expenses and money

- **A paid expense is its payer's.** Once one person paid it, only they change, re-split, mark unpaid or delete it (any role); an Admin takes over when the payer has left. Firestore rules enforce it and `canChangeExpense` (`utils/roleGuards.ts`) mirrors it; anyone else sees a `LockedButton` Modify naming the payer. Linking to a plan stays open to editors.
- **Details and payment are separate matters once it exists.** Adding asks "Paid yet?" (status and payer written together, as Add as paid always did); editing never asks or shows whether it is paid. Mark paid and Mark as unpaid are transactions that re-read the expense, so a stale screen never overwrites someone else's change; unpaid clears everyone's repaid marks.
- **A new expense asks what it is for first, then one question at a time** (`ExpenseFlow`: for, what, who, priced, know, amount, paid; the answers fold into tappable rows and the last screen is the rows, the chips and Add). A pick fills title, day and category but never overwrites what the person typed; a personal expense can pick from the whole itinerary, or fill itself from a receipt, but links nothing (personal expenses are private; "Filled in from" is only shown while adding). A link whose target was deleted reads as none. "Just me" keeps what was typed, an estimate included. It ships to everyone with no gate read, adding and editing are one component, and a draft survives the phone closing the app.
- **A price says who pays it, as its own question.** When two or more share an expense, "One price for all of us" or "A price for each person" is asked on two cards with an example and is never preselected (a linked stay or rental starts on one price); the amount question carries it ("Each person pays · Change", there only) and the sum is rows at body size (`WorkedNumbers`), never a small line. Money is typed in `MoneyInput`. Mark paid's amount box says "each" or "total" from the expense and saves in that basis.
- **One payer, asked the same way everywhere.** "Who paid?" is `PayerPills` (members with pictures, "Each paid their own") in Mark paid (`MarkPaidSheet`), the form's "Someone else paid" and the receipt split's last step, with one line saying who owes whom.
- **The split editor has two answers:** Everyone or Pick people (at least one), never "Just me". Changing the amount or the total / per-person switch resets a custom split to even (the form says so first), because custom shares add up to the old price. Saving a split writes only the split.
- **Paid early** (`EarlyPaymentModal`): the recipient is picked, never typed; the amount can't pass the sender's share (an estimate caps at its share of the maximum and defaults to its share of the minimum); it nets out of Dues until returned. Copy that says who owes whom after an early payment follows the Dues direction (the recipient holds what wasn't applied: "{recipient} still owes {sender} $X back" when the recipient didn't pay, only the excess over the sender's share when they did) and is built from the calculator's own share (`getMemberShareRange`), never a second formula.
- **A receipt splits item by item, then adds one paid expense** (`ReceiptSplitScreen`; only the reader `@/lib/receipts` is shared). Said before the picker opens that an AI reads it; the file isn't kept and nothing saves until Add. Shares always add up to the bill to the cent (`splitAmounts`); the tip is a percent of the items before tax. Admins and Editors only, never a personal expense.
- **Paying back is marked by either side and says who marked it** (`paidMemberStatus[debtorUid]` = `{ isPaid, paidAt, markedByUid, log }`, last 20 flips, `utils/repaidStatus.ts`; older documents read as none). The actor is written by the client and no rule enforces it: a courtesy record. **The payer never gets a control per person** ("Paid back by 3 of 12" opens `PaidBackSheet`), because a button per member did not scale to 12 or 20 members (owner, paying back). The hint flags are per device and direction (`waypoint:<uid>:repaidHintSeen`, `receivedHintSeen`), set by the first mark, never by an Undo.
- **A totals view labels its basis on the rows beneath it** (Mine shows "Mine $18.00" under the full price); never leave rows on a different basis with no label.
- **"No expense yet" says what is missing, not what is unpaid** ("Not paid for yet" is wrong: a linked expense can still be unpaid). "No expense needed" is `noExpenseKeys`.
- **An event's to-dos** are checklist items linked by `linkedTo`, always called to-dos, never "to book". Deleting an event with linked to-dos or expenses asks in the same confirm, with "Also delete…" unchecked and only what the person may delete offered (an expense with early payments stays, and the dialog says so). A suggested booking to-do is created at once, due the day before (never before today on a live trip or before the trip).
- **An idea becomes a place, not a title:** converting one looks it up in Places first (`ideaPlaceQueryOptions`); only a miss makes the idea's title the custom title.
- **A document fills a form** (`extractBookingFromFile` through `UploadAutofill`): flights, stays and rentals only, when creating; unread fields are named and the person saves as usual. No general upload button.

## Fixtures and docs

- **Scale fixture:** "Big Group Reunion (scale test)" (`seed-waypoint-trip-scale`, code `BIGGROUP`, `scripts/seeds/waypointScale.ts`). When a feature adds a list, section or per-member field, extend it with an oversized version in the same PR (and its document count), open the feature on it at phone width and check tab switches stay snappy; a new long list mounts lazily (`LazyMount`). A door that opens and scrolls to part of a lazily mounted list ("Go through them") is driven on it and lands with its target near the top, since rows mounting late move the page under a scroll started too soon.
- **Main seed:** a new feature's example lives first in `seed-waypoint-trip` (`scripts/seeds/waypoint.ts`); a feature that changes the live trip also gets one on `seed-waypoint-trip-active`, timed from the seed's own clock so the live pill and today's agenda always have one; other seeded trips get `null` unless their purpose needs an example.
