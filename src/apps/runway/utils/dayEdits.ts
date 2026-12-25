import { getChangedKeys, isSameValue } from '@apps/runway/engine/resolve';
import type { DayOverrideSealed, DayPlanEdit } from '@apps/runway/types';
import { takeOnDay, rebaseChange, withDayPayload } from './startFields.ts';

type Payload = DayPlanEdit['before'];
type DayChoices = Pick<DayOverrideSealed, 'payloads' | 'planEdits'>;

/** How many changes a day remembers for one item; cancelling one older than that leaves the day. */
export const MAX_DAY_EDITS = 10;

/** Whether a day holds anything for an item: a payload of its own, or a change's part in it. */
export const keepsForItem = (choices: DayChoices, itemId: string) =>
  !!choices.payloads[itemId] ||
  !!choices.planEdits?.some((edit) => edit.itemId === itemId);

/** The day back on the plan for one item: its own payload and what changes took on it both go. */
export const clearDayItem = <D extends DayChoices>(
  choices: D,
  itemId: string,
): D => ({
  ...choices,
  payloads: withDayPayload(choices.payloads, itemId, null),
  planEdits: choices.planEdits?.filter((edit) => edit.itemId !== itemId),
});

/**
 * The day once a change from that day on is saved, with what it took noted; null when the day has
 * neither its own payload for the item nor an earlier change's part in it.
 */
export function editDay<D extends DayChoices>(
  choices: D,
  {
    changeId,
    itemId,
    current,
    candidate,
    planned,
  }: {
    changeId: string;
    itemId: string;
    current: Payload;
    candidate: Payload;
    planned: Payload;
  },
): D | null {
  const edits = choices.planEdits ?? [];
  const own = choices.payloads[itemId];
  const before =
    own ?? edits.filter((edit) => edit.itemId === itemId).at(-1)?.after;
  if (!before) return null;
  const after = rebaseChange(before, current, candidate).candidate;
  const kept = own ? takeOnDay(own, current, candidate, planned) : null;
  return {
    ...choices,
    payloads: withDayPayload(choices.payloads, itemId, kept),
    planEdits: [
      ...edits.filter(
        (edit) =>
          edit.itemId !== itemId ||
          edits
            .filter((other) => other.itemId === itemId)
            .slice(1 - MAX_DAY_EDITS)
            .includes(edit),
      ),
      {
        changeId,
        itemId,
        before,
        after,
        isBeforeOwn: !!own,
        isAfterOwn: kept !== null,
      },
    ],
  };
}

/** A field, or one part of the funding. */
type Path = readonly string[];

const getAt = (payload: Payload, [key, part]: Path): unknown => {
  const value = (payload as unknown as Record<string, unknown>)[key];
  return part === undefined
    ? value
    : (value as Record<string, unknown> | undefined)?.[part];
};

const setAt = (payload: Payload, path: Path, from: Payload): Payload => {
  const [key, part] = path;
  const fields = payload as unknown as Record<string, object>;
  return {
    ...payload,
    [key]:
      part === undefined
        ? getAt(from, path)
        : { ...fields[key], [part]: getAt(from, path) },
  };
};

const getPaths = (before: Payload, after: Payload): Path[] =>
  getChangedKeys(before, after).flatMap((key) => {
    const [was, is] = [before[key], after[key]];
    return key === 'funding' && was && is
      ? getChangedKeys(was as object, is as object).map((part) => [key, part])
      : [[key]];
  });

const isSameAt = (left: Payload, right: Payload, path: Path) =>
  isSameValue(getAt(left, path), getAt(right, path));

/**
 * The day with one cancelled change's part taken out: what a later change also set stays, and that
 * change now goes back to what was there before the cancelled one. The same object when untouched.
 */
export function cancelDayEdit<D extends DayChoices>(
  choices: D,
  changeId: string,
): D {
  const edits = choices.planEdits ?? [];
  const index = edits.findIndex((edit) => edit.changeId === changeId);
  if (index < 0) return choices;
  const gone = edits[index];
  const { itemId } = gone;
  const later = edits.slice(index + 1).filter((edit) => edit.itemId === itemId);
  const latest = later.at(-1);
  const start = choices.payloads[itemId] ?? (latest ?? gone).after;
  const { current, rest, isRestored } = getPaths(
    gone.before,
    gone.after,
  ).reduce(
    (state, path) => {
      const owner = state.rest.findIndex(
        (edit) => !isSameAt(edit.before, edit.after, path),
      );
      const isMine = owner < 0 && isSameAt(state.current, gone.after, path);
      if (owner < 0 && !isMine) return state;
      return {
        current: isMine
          ? setAt(state.current, path, gone.before)
          : state.current,
        rest: state.rest.map((edit, position) => {
          if (owner >= 0 && position > owner) return edit;
          return {
            ...edit,
            before: setAt(edit.before, path, gone.before),
            after:
              position === owner
                ? edit.after
                : setAt(edit.after, path, gone.before),
          };
        }),
        isRestored: state.isRestored || isMine,
      };
    },
    { current: start, rest: later, isRestored: false },
  );
  const isOwn = latest
    ? latest.isAfterOwn || (isRestored && gone.isBeforeOwn)
    : gone.isBeforeOwn || !isSameValue(current, gone.before);
  const updated = rest.map((edit, position) => ({
    ...edit,
    isBeforeOwn: position === 0 ? gone.isBeforeOwn : edit.isBeforeOwn,
    isAfterOwn: position === rest.length - 1 ? isOwn : edit.isAfterOwn,
  }));
  return {
    ...choices,
    payloads: withDayPayload(choices.payloads, itemId, isOwn ? current : null),
    planEdits: edits.flatMap((edit, position) => {
      if (position === index) return [];
      if (position < index || edit.itemId !== itemId) return [edit];
      return [updated[later.indexOf(edit)]];
    }),
  };
}

/**
 * The pays a change from a day on also takes on their own payloads: the one it starts on, and the
 * one whose screen opened the form when the change covers it.
 */
export const listTakenDays = <D extends { on: number; dayKey: string }>(
  days: readonly D[],
  span: { effectiveFrom: number; effectiveUntil: number | null },
  presetDayKey: string | null,
): D[] =>
  days.filter(
    ({ on, dayKey }) =>
      on === span.effectiveFrom ||
      (dayKey === presetDayKey && isWithin(span, on)),
  );

export const isWithin = (
  {
    effectiveFrom,
    effectiveUntil,
  }: { effectiveFrom: number; effectiveUntil: number | null },
  on: number,
) => effectiveFrom <= on && (effectiveUntil === null || on < effectiveUntil);

/** Whether a save reads the server first, so it can't queue: only a change written as a plain batch can. */
export const needsConnection = ({
  isOneDay,
  isEvent,
  isLinked,
  hasFollowUp,
  carried,
  takenDays,
}: {
  isOneDay: boolean;
  isEvent: boolean;
  isLinked: boolean;
  /** Something else is written once the change is, by a transaction of its own. */
  hasFollowUp: boolean;
  /** Day choices that move with a payday. */
  carried: number;
  /** Pays that hold something of their own for the item, read before they are written. */
  takenDays: number;
}) =>
  isOneDay ||
  isEvent ||
  isLinked ||
  hasFollowUp ||
  carried > 0 ||
  takenDays > 0;
