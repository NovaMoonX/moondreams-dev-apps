// Generated from src/apps/waypoint/utils/expenseCloseOut.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { zonedDateTimeToEpoch } from '../../notifications/zonedTime.js';

const DAY_MS = 86_400_000;

export type ExpenseState = 'EXPECTED' | 'CLOSED' | 'PAID' | 'EXPECTED_AGAIN';

export interface CloseOutTrip {
  /** UTC midnight of day 0; a non-finite value means the trip has no dates. */
  startDate: number | null;
  endDate: number | null;
  /** `null` on legacy `ABSOLUTE` trips. */
  timezone: string | null;
}

export interface CloseOutExpense {
  dayIndex: number | null;
  status: string;
  reopenedAt: number | null;
}

export interface CloseOutLink {
  kind: 'EVENT' | 'STAY' | 'RENTAL';
  id: string;
}

export interface CloseOutLinkTargets {
  events: ReadonlyArray<{ id: string; dayIndex: number | null }>;
  stays: ReadonlyArray<{
    id: string;
    checkOutDayIndex?: number | null;
    checkOutAt?: number | null;
  }>;
  rentals: ReadonlyArray<{ id: string; returnDayIndex: number }>;
}

function hasDates(
  trip: CloseOutTrip,
): trip is CloseOutTrip & { startDate: number; endDate: number } {
  return Number.isFinite(trip.startDate) && Number.isFinite(trip.endDate);
}

function getLastDayIndex(
  trip: CloseOutTrip & { startDate: number; endDate: number },
) {
  return (
    Math.max(1, Math.floor((trip.endDate - trip.startDate) / DAY_MS) + 1) - 1
  );
}

/** The day of the event, stay (check-out) or rental (return) an expense is linked to; `null` when unlinked or the target is gone. */
export function getLinkedDayIndex(
  link: CloseOutLink | null | undefined,
  targets: CloseOutLinkTargets,
  trip: CloseOutTrip,
): number | null {
  if (!link) {
    return null;
  }
  if (link.kind === 'EVENT') {
    return (
      targets.events.find((event) => event.id === link.id)?.dayIndex ?? null
    );
  }
  if (link.kind === 'RENTAL') {
    return (
      targets.rentals.find((rental) => rental.id === link.id)?.returnDayIndex ??
      null
    );
  }
  const stay = targets.stays.find((item) => item.id === link.id);
  if (!stay) {
    return null;
  }
  if (stay.checkOutDayIndex != null) {
    return stay.checkOutDayIndex;
  }
  return stay.checkOutAt != null && hasDates(trip)
    ? Math.floor((stay.checkOutAt - trip.startDate) / DAY_MS)
    : null;
}

/** Its own day, else its linked item's day, else the trip's last day; `null` when the trip has no dates. */
export function getExpenseCloseDay(
  expense: Pick<CloseOutExpense, 'dayIndex'>,
  linkedDayIndex: number | null,
  trip: CloseOutTrip,
): number | null {
  if (!hasDates(trip)) {
    return null;
  }
  return expense.dayIndex ?? linkedDayIndex ?? getLastDayIndex(trip);
}

/** Midnight trip time at the end of `dayIndex`; UTC midnight when the trip has no zone. `null` without trip dates. */
export function getCloseInstant(
  dayIndex: number,
  trip: CloseOutTrip,
): number | null {
  if (!hasDates(trip)) {
    return null;
  }
  const nextDay = new Date(trip.startDate + (dayIndex + 1) * DAY_MS)
    .toISOString()
    .slice(0, 10);
  if (!trip.timezone) {
    return trip.startDate + (dayIndex + 1) * DAY_MS;
  }
  try {
    return zonedDateTimeToEpoch(nextDay, '00:00', trip.timezone);
  } catch {
    // Zones are validated when saved; a bad stored zone reads as UTC rather than breaking totals.
    return trip.startDate + (dayIndex + 1) * DAY_MS;
  }
}

/** The close instant of the trip's last day; `null` without trip dates. */
export function getTripEndInstant(trip: CloseOutTrip): number | null {
  return hasDates(trip) ? getCloseInstant(getLastDayIndex(trip), trip) : null;
}

export function getExpenseState(
  expense: CloseOutExpense,
  context: { trip: CloseOutTrip; linkedDayIndex: number | null },
  now: number,
): ExpenseState {
  if (expense.status === 'PAID') {
    return 'PAID';
  }
  const closeDay = getExpenseCloseDay(
    expense,
    context.linkedDayIndex,
    context.trip,
  );
  const closeInstant =
    closeDay === null ? null : getCloseInstant(closeDay, context.trip);
  const tripEnd = getTripEndInstant(context.trip);
  if (closeInstant === null || tripEnd === null) {
    return 'EXPECTED';
  }
  const reopenedAt = expense.reopenedAt;
  if (reopenedAt === null) {
    return now >= closeInstant ? 'CLOSED' : 'EXPECTED';
  }
  if (reopenedAt < tripEnd) {
    return now >= tripEnd ? 'CLOSED' : 'EXPECTED_AGAIN';
  }
  return 'EXPECTED_AGAIN';
}

/** A closed expense leaves every total; the other three states count. */
export function isExpenseCounted(state: ExpenseState): boolean {
  return state !== 'CLOSED';
}

/** The soonest future instant at which an expected expense closes, for the client's re-render timer; `null` when none will. */
export function getNextCloseInstant(
  items: ReadonlyArray<{
    expense: CloseOutExpense;
    linkedDayIndex: number | null;
  }>,
  trip: CloseOutTrip,
  now: number,
): number | null {
  const tripEnd = getTripEndInstant(trip);
  const instants = items.flatMap(({ expense, linkedDayIndex }) => {
    const state = getExpenseState(expense, { trip, linkedDayIndex }, now);
    if (state !== 'EXPECTED' && state !== 'EXPECTED_AGAIN') {
      return [];
    }
    const closeDay = getExpenseCloseDay(expense, linkedDayIndex, trip);
    const own = closeDay === null ? null : getCloseInstant(closeDay, trip);
    const reopenedAt = expense.reopenedAt;
    if (reopenedAt !== null && tripEnd !== null && reopenedAt >= tripEnd) {
      return [];
    }
    const next = reopenedAt === null ? own : tripEnd;
    return next !== null && next > now ? [next] : [];
  });
  return instants.length === 0 ? null : Math.min(...instants);
}

/** What Mark as unpaid writes to `reopenedAt`: `now` once the close instant has passed, so the expense reads Expected again. */
export function getReopenedAtForUnpaid(
  closeInstant: number | null,
  now: number,
): number | null {
  return closeInstant !== null && now >= closeInstant ? now : null;
}
