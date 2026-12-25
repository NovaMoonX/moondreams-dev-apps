import { fromDateInputValue, toDateInputValue } from '@/utils/dateInputUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { CHANGE_WORDS, MAX_CHANGE_DAYS_AHEAD } from '@apps/runway/constants';
import type { ComingDay } from '@apps/runway/engine/comingDays';
import { addUtcDays, DAY_MS } from '@apps/runway/engine/dates';
import { getStretchEnd } from '@apps/runway/engine/stretch';
import type { ItemKind } from '@apps/runway/types';

export type FromWhenChoice = 'now' | 'date' | 'fromDay' | 'dayOnly' | 'stretch';

export interface FromWhenValue {
  choice: FromWhenChoice;
  /** A date input's text; the start when `choice` is `date`, and the optional later start of a stretch. */
  date: string;
  /** The income day for `dayOnly`, chosen in the picker or fixed by the screen that opened the form. */
  dayKey: string;
  stretch: 'count' | 'until';
  /** Income days a stretch lasts, as typed. */
  count: string;
  /** The last day of a stretch, as a date input's text. */
  until: string;
}

export const INITIAL_FROM_WHEN: FromWhenValue = {
  choice: 'now',
  date: '',
  dayKey: '',
  stretch: 'count',
  count: '',
  until: '',
};

/** A change planned for later starts on the question that asks for the date (or for how long it lasts). */
export const getPlanAheadFrom = (
  planAhead: 'date' | 'stretch' | null | undefined,
): FromWhenValue =>
  planAhead ? { ...INITIAL_FROM_WHEN, choice: planAhead } : INITIAL_FROM_WHEN;

/** What a "from when" answer comes to: a version over a span of days, or a change to one income day. */
export type ChangeSpan =
  | { kind: 'version'; effectiveFrom: number; effectiveUntil: number | null }
  | { kind: 'day'; day: ComingDay };

export interface ChangeSpanResult {
  span: ChangeSpan | null;
  /** Why the answer is not complete yet, in words for the footer. */
  blocker: string | null;
}

interface SpanContext {
  today: number;
  /** The income days ahead that can still be changed. */
  days: readonly ComingDay[];
  /** The income day the screen opened the form for, if any. */
  presetDayKey: string | null;
}

const none = (blocker: string): ChangeSpanResult => ({ span: null, blocker });

/** A stretch begins today unless a later start was picked (the date a "plan a change" asks first). */
const getStretchStart = (value: FromWhenValue, today: number) => {
  const date = fromDateInputValue(value.date);
  return date !== undefined &&
    date > today &&
    date <= addUtcDays(today, MAX_CHANGE_DAYS_AHEAD)
    ? date
    : today;
};

const getStretch = (
  value: FromWhenValue,
  { today, days }: SpanContext,
): ChangeSpanResult => {
  const start = getStretchStart(value, today);
  if (value.stretch === 'until') {
    const last = fromDateInputValue(value.until);
    if (
      last === undefined ||
      last < start ||
      last > addUtcDays(today, MAX_CHANGE_DAYS_AHEAD)
    )
      return none(CHANGE_WORDS.stretchDateBlocker);
    return {
      span: {
        kind: 'version',
        effectiveFrom: start,
        effectiveUntil: last + DAY_MS,
      },
      blocker: null,
    };
  }
  const count = Number.parseInt(value.count, 10);
  if (!Number.isInteger(count) || count < 1)
    return none(CHANGE_WORDS.stretchCountBlocker);
  const end = getStretchEnd(days, start, count);
  if (end === null) {
    const planned = days.filter((day) => day.on >= start).length;
    return none(CHANGE_WORDS.stretchTooFar(planned));
  }
  return {
    span: { kind: 'version', effectiveFrom: start, effectiveUntil: end },
    blocker: null,
  };
};

/** The span a "from when" answer means, or why it does not mean one yet. */
export function getChangeSpan(
  value: FromWhenValue,
  context: SpanContext,
): ChangeSpanResult {
  const { today, days, presetDayKey } = context;
  if (value.choice === 'now') {
    return {
      span: { kind: 'version', effectiveFrom: today, effectiveUntil: null },
      blocker: null,
    };
  }
  if (value.choice === 'date') {
    const date = fromDateInputValue(value.date);
    if (
      date === undefined ||
      date <= today ||
      date > addUtcDays(today, MAX_CHANGE_DAYS_AHEAD)
    )
      return none(CHANGE_WORDS.dateBlocker);
    return {
      span: { kind: 'version', effectiveFrom: date, effectiveUntil: null },
      blocker: null,
    };
  }
  if (value.choice === 'stretch') return getStretch(value, context);
  const dayKey = presetDayKey ?? value.dayKey;
  const day = days.find(
    (entry) => entry.dayKey === dayKey && entry.on >= today,
  );
  if (!day) return none(CHANGE_WORDS.dayBlocker);
  if (value.choice === 'fromDay') {
    return {
      span: { kind: 'version', effectiveFrom: day.on, effectiveUntil: null },
      blocker: null,
    };
  }
  return { span: { kind: 'day', day }, blocker: null };
}

/**
 * The day whose figures a change starts from. Before a start is picked, a form opened from a pay
 * day means that day; an unfinished answer means today.
 */
export function getStartOn(
  value: FromWhenValue,
  {
    today,
    days,
    presetDayKey,
    hasPickedWhen,
  }: SpanContext & { hasPickedWhen: boolean },
): number {
  const findDay = (dayKey: string) =>
    days.find((day) => day.dayKey === dayKey)?.on;
  if (value.choice === 'date' || value.choice === 'stretch') {
    const picked = fromDateInputValue(value.date);
    return picked !== undefined && picked > today ? picked : today;
  }
  if (value.choice === 'now')
    return (hasPickedWhen ? undefined : findDay(presetDayKey ?? '')) ?? today;
  return findDay(presetDayKey ?? value.dayKey) ?? today;
}

export interface FromWhenOption {
  value: FromWhenChoice;
  label: string;
}

/** The starts a change can be given: later ones when it is planned ahead, else from now on, with an income day's own choices when that day's screen opened the form. */
export function getFromWhenOptions({
  kind,
  days,
  presetDayKey,
  today,
  isPlanning,
}: {
  kind: ItemKind;
  days: readonly ComingDay[];
  presetDayKey: string | null;
  today: number;
  isPlanning: boolean;
}): FromWhenOption[] {
  if (isPlanning)
    return [
      { value: 'date', label: CHANGE_WORDS.fromDate },
      ...(kind !== 'source'
        ? [{ value: 'stretch' as const, label: CHANGE_WORDS.stretch }]
        : []),
    ];
  const now = { value: 'now' as const, label: CHANGE_WORDS.fromNow };
  const preset = days.find((day) => day.dayKey === presetDayKey) ?? null;
  if (preset === null) return [now];
  if (kind === 'payLine') {
    const [next] = days;
    const on = (day: ComingDay) =>
      CHANGE_WORDS.payFrom(formatDateOrdinalUTC(day.on));
    return [
      ...(preset.on > today
        ? [{ value: 'fromDay' as const, label: on(preset) }]
        : []),
      ...(next.dayKey === preset.dayKey && preset.on > today
        ? []
        : [{ value: 'now' as const, label: on(next) }]),
    ];
  }
  const isRepeating = days.some(
    (day) => day.payLineId === preset.payLineId && day.dayKey !== preset.dayKey,
  );
  return [
    ...(preset.on > today
      ? [
          {
            value: 'fromDay' as const,
            label: isRepeating
              ? CHANGE_WORDS.fromDay
              : CHANGE_WORDS.fromOneTime,
          },
        ]
      : []),
    ...(kind === 'envelope' || kind === 'goal'
      ? [
          {
            value: 'dayOnly' as const,
            label: isRepeating
              ? CHANGE_WORDS.dayOnly
              : CHANGE_WORDS.oneTimeOnly,
          },
        ]
      : []),
    now,
  ];
}

export interface PayStartOption {
  value: 'stretch' | 'fromDay';
  label: string;
  from: FromWhenValue;
}

/** A pay's starts when its amount changes: the tapped pay, else the next one, alone or with every pay after. Each label says the date `from` really means. */
export function getPayStartOptions({
  days,
  from,
  presetDayKey,
  today,
  isOnce,
}: {
  /** The coming days of this one pay. */
  days: readonly ComingDay[];
  from: FromWhenValue;
  presetDayKey: string | null;
  today: number;
  isOnce: boolean;
}): { options: PayStartOption[]; chosen: PayStartOption['value'] | null } {
  const anchorKey = presetDayKey ?? from.dayKey;
  const anchor = days.find((day) => day.dayKey === anchorKey) ?? days[0];
  if (!anchor) return { options: [], chosen: null };
  const base = { ...INITIAL_FROM_WHEN, dayKey: anchor.dayKey };
  const onDate = formatDateOrdinalUTC(anchor.on);
  const onward: FromWhenValue = { ...base, choice: 'fromDay' };
  const just: FromWhenValue = {
    ...base,
    choice: 'stretch',
    date: anchor.on > today ? toDateInputValue(anchor.on) : '',
    count: '1',
  };
  // The review can move the start to a later date, which the words then follow.
  const moved =
    from.choice === 'date' ? fromDateInputValue(from.date) : undefined;
  const onwardOption: PayStartOption = {
    value: 'fromDay',
    label: CHANGE_WORDS.payFrom(
      moved === undefined ? onDate : formatDateOrdinalUTC(moved),
    ),
    from: moved === undefined ? onward : from,
  };
  const options: PayStartOption[] = isOnce
    ? [
        {
          value: 'fromDay',
          label: CHANGE_WORDS.payJust(onDate),
          from: onward,
        },
      ]
    : [
        { value: 'stretch', label: CHANGE_WORDS.payJust(onDate), from: just },
        onwardOption,
      ];
  const isAnchored = from.dayKey === anchor.dayKey;
  if (moved !== undefined) return { options, chosen: 'fromDay' };
  return {
    options,
    chosen:
      isAnchored && (from.choice === 'fromDay' || from.choice === 'stretch')
        ? from.choice
        : null,
  };
}
