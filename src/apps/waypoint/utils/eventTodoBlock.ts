import type { ChecklistItem } from '@apps/waypoint/types';

const DAY_MS = 86_400_000;

export interface EventTodoRow {
  item: ChecklistItem;
  /** Picked for the viewer, or Anyone's. */
  isMine: boolean;
  /** Due before the event, rather than on a day. */
  isDueBefore: boolean;
  /** The viewer may tick it: a trip planner, or someone it is picked for (the rules refuse anyone else). */
  canTick: boolean;
}

export interface EventTodoBlock {
  open: EventTodoRow[];
  done: EventTodoRow[];
  /** The block goes first in the event's details: the viewer has an open to-do due before it, and it hasn't started. */
  leads: boolean;
  /** Leads, and the first of the viewer's is due within 24 hours or overdue. */
  isUrgent: boolean;
}

interface EventTodoInput {
  items: readonly ChecklistItem[];
  eventId: string;
  uid: string;
  /** The event's due instant for its to-dos: arrive-by, else start, else the start of its day. */
  dueAt: number | null;
  /** When the event starts; `null` when it has no time. */
  startsAt: number | null;
  /** The viewer may tick any shared to-do (`canEditExistingItem`). */
  canTickAll: boolean;
  /** The viewer is in the event and it isn't archived; otherwise the block never leads. */
  isInEvent: boolean;
  now: number;
}

const isMineOpenBefore = (row: EventTodoRow) => row.isMine && row.canTick && row.isDueBefore && !row.item.isCompleted;

/** The to-dos linked to one event, split open and done (the viewer's own first), and whether the block leads its details. */
export function getEventTodoBlock({ items, eventId, uid, dueAt, startsAt, canTickAll, isInEvent, now }: EventTodoInput): EventTodoBlock {
  const rows = items
    .filter((item) => item.linkedTo?.kind === 'EVENT' && item.linkedTo.id === eventId)
    .map((item) => ({
      item,
      isMine: item.assignedToUids.length === 0 || item.assignedToUids.includes(uid),
      isDueBefore: item.dueRule === 'BEFORE_EVENT' && (item.eventRemovedAt ?? null) === null,
      canTick: canTickAll || item.assignedToUids.includes(uid),
    }))
    .sort((a, b) => Number(b.isMine) - Number(a.isMine) || a.item.createdAt - b.item.createdAt);
  const startOrDue = startsAt ?? dueAt;
  const hasStarted = startOrDue !== null && startOrDue <= now;
  const leads = isInEvent && !hasStarted && rows.some(isMineOpenBefore);
  return {
    open: rows.filter((row) => !row.item.isCompleted),
    done: rows.filter((row) => row.item.isCompleted),
    leads,
    isUrgent: leads && dueAt !== null && dueAt - now <= DAY_MS,
  };
}

export type DayMarkTone = 'none' | 'open' | 'warning';

interface DueRowLike {
  dayIndex: number | null;
  dueAt: number | null;
}

/** One reading for a day's to-do marks (its date pill dot, its stops' pills, its notice): none, open, or warning within 24 hours. */
export function getDayMarkTone(rows: readonly DueRowLike[], dayIndex: number, now: number): DayMarkTone {
  const onDay = rows.filter((row) => row.dayIndex === dayIndex);
  if (onDay.length === 0) {
    return 'none';
  }
  return onDay.some((row) => row.dueAt !== null && row.dueAt - now <= DAY_MS) ? 'warning' : 'open';
}

/** How many of the viewer's open to-dos are past their due time while their event hasn't started. */
export const countOverdue = (rows: readonly DueRowLike[], now: number) =>
  rows.filter((row) => row.dueAt !== null && row.dueAt < now).length;
